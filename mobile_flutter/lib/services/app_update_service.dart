import 'dart:convert';
import 'dart:io';

import 'package:apk_sideload/install_apk.dart';
import 'package:crypto/crypto.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../security/pinned_http.dart';
import 'background_download_service.dart';
import 'native_release_policy.dart';
import 'permissions_service.dart';

class AppUpdateInfo {
  const AppUpdateInfo({
    required this.version,
    required this.tagName,
    required this.apkUrl,
    required this.checksumUrl,
    required this.releaseUrl,
    required this.notes,
    required this.buildNumber,
    this.mandatory = true,
  });

  /// True when the app must be updated before it can be used. A release read
  /// without its stored state (the GitHub fallback) is treated as mandatory.
  final bool mandatory;

  factory AppUpdateInfo.fromRow(NativeReleaseRow row, {required bool mandatory}) => AppUpdateInfo(
        version: '${row.run}',
        tagName: row.tag,
        apkUrl: row.apkUrl,
        checksumUrl: row.checksumUrl,
        releaseUrl: row.releaseUrl,
        notes: row.notes,
        buildNumber: row.run,
        mandatory: mandatory,
      );

  Map<String, dynamic> toCacheJson() => {
        'run': buildNumber,
        'tag': tagName,
        'apk_url': apkUrl,
        'checksum_url': checksumUrl,
        'release_url': releaseUrl,
        'notes': notes,
      };

  final String version;
  final String tagName;
  final String apkUrl;
  final String checksumUrl;
  final String releaseUrl;
  final String notes;

  /// Native CI run number this release was built from; the APK's Android
  /// versionCode is 3000000 + run (see mobile-native-ci.yml), so installs
  /// compare channels without any wrapper version ever matching.
  final int buildNumber;

  /// The native app updates ONLY from native releases: tags native-uat-RUN
  /// carrying quizspace-native-uat-RUN.apk + its .sha256. Wrapper releases
  /// (mobile-vX.Y.Z on /releases/latest) are a different channel and are
  /// never considered here.
  factory AppUpdateInfo.fromNativeRelease(Map<String, dynamic> json) {
    final assets = (json['assets'] as List<dynamic>? ?? const [])
        .whereType<Map<String, dynamic>>()
        .toList(growable: false);
    String? assetUrl(String name) {
      for (final asset in assets) {
        if (asset['name'] == name && asset['browser_download_url'] is String) {
          return asset['browser_download_url'] as String;
        }
      }
      return null;
    }

    final tagName = json['tag_name'] as String? ?? '';
    final run = parseRunFromTag(tagName);
    final apkUrl = run == null ? null : assetUrl('quizspace-native-uat-$run.apk');
    final checksumUrl = run == null ? null : assetUrl('quizspace-native-uat-$run.apk.sha256');
    if (run == null || apkUrl == null || checksumUrl == null) {
      throw const FormatException('Invalid native release metadata');
    }

    return AppUpdateInfo(
      version: '$run',
      tagName: tagName,
      apkUrl: apkUrl,
      checksumUrl: checksumUrl,
      releaseUrl: json['html_url'] as String? ?? '',
      notes: json['body'] as String? ?? '',
      buildNumber: run,
    );
  }

  static int? parseRunFromTag(String tag) {
    final match = RegExp(r'^native-uat-(\d+)$').firstMatch(tag.trim());
    return match == null ? null : int.tryParse(match.group(1)!);
  }
}

class AppUpdateService {
  // Native channel only: tags native-uat-<run>. The web wrapper's channel (mobile-vX.Y.Z)
  // is never consulted, and its releases are never offered to this app.
  final _background = BackgroundUpdateDownloadService();

  /// Run number baked into the installed APK's Android versionCode
  /// (3000000 + CI run number; see mobile-native-ci.yml). 0 for dev builds.
  ///
  /// The flutter preview channel builds with 3001000 + its own run number, so a
  /// preview always reads as newer than every native release and is never pushed
  /// by the update check. Its number is not a native run; it only has to sort above.
  Future<int> currentNativeRun() async {
    final packageInfo = await PackageInfo.fromPlatform();
    final code = int.tryParse(packageInfo.buildNumber) ?? 0;
    final run = code - 3000000;
    return run > 0 ? run : 0;
  }

  static const _cacheKey = 'native_update_pending_mandatory_v1';

  /// Decides what the user is told. Order of sources:
  /// 1. the release table (it carries each release's stored mandatory state);
  /// 2. if the table cannot be read, GitHub's native tags, every one treated as
  ///    mandatory because their stored state is unknown;
  /// 3. if neither answers, the last mandatory update this device was shown, so a
  ///    network failure never lets a forced build through. With nothing cached the
  ///    app opens: no source has said an update is waiting.
  /// Returns null only when a source positively says nothing newer exists, or when
  /// no source answered and no forced update is known.
  Future<AppUpdateInfo?> checkForUpdate() async {
    if (!Platform.isAndroid) return null;
    final current = await currentNativeRun();
    if (current <= 0) return null;

    List<NativeReleaseRow>? rows = await _readReleaseTable();
    if (rows != null) {
      final decision = decideUpdate(installedRun: current, releases: rows);
      return _finish(decision.latest, decision.kind, current);
    }

    final fromGithub = await _readGithubNativeReleases(current);
    if (fromGithub != null) {
      final newer = fromGithub.where((row) => row.run > current).toList();
      if (newer.isEmpty) return _finish(null, UpdateKind.none, current);
      newer.sort((a, b) => a.run.compareTo(b.run));
      return _finish(newer.last, UpdateKind.mandatory, current);
    }

    return _cachedMandatory(current);
  }

  Future<AppUpdateInfo?> _finish(NativeReleaseRow? latest, UpdateKind kind, int current) async {
    final prefs = await SharedPreferences.getInstance();
    if (latest == null || kind == UpdateKind.none) {
      await prefs.remove(_cacheKey);
      return null;
    }
    final info = AppUpdateInfo.fromRow(latest, mandatory: kind == UpdateKind.mandatory);
    if (info.mandatory) {
      await prefs.setString(_cacheKey, jsonEncode(info.toCacheJson()));
    } else {
      await prefs.remove(_cacheKey);
    }
    return info;
  }

  Future<AppUpdateInfo?> _cachedMandatory(int current) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_cacheKey);
      if (raw == null) return null;
      final row = NativeReleaseRow.fromJson(jsonDecode(raw) as Map<String, dynamic>);
      if (row.run <= current) {
        await prefs.remove(_cacheKey);
        return null;
      }
      return AppUpdateInfo.fromRow(row, mandatory: true);
    } catch (_) {
      return null;
    }
  }

  /// Asks the sync function to register any release GitHub has that the table
  /// lacks (best effort, a failure only means the table may be a little behind),
  /// then reads the table. Null means the table could not be read.
  Future<List<NativeReleaseRow>?> _readReleaseTable() async {
    try {
      final client = Supabase.instance.client;
      try {
        await client.functions.invoke('sync-native-releases').timeout(const Duration(seconds: 8));
      } catch (_) {}
      final data = await client
          .from('app_releases')
          .select('run,tag,seq,mandatory,apk_url,checksum_url,release_url,notes')
          .order('run', ascending: false)
          .limit(200)
          .timeout(const Duration(seconds: 10));
      final rows = <NativeReleaseRow>[];
      for (final entry in data) {
        try {
          rows.add(NativeReleaseRow.fromJson(Map<String, dynamic>.from(entry)));
        } on FormatException {
          continue;
        }
      }
      return rows;
    } catch (_) {
      return null;
    }
  }

  /// GitHub fallback. Uses the tag list, not the releases list: the releases
  /// list is newest-first by date and the web wrapper's releases push every
  /// native one off its first page. Returns null when GitHub cannot be read.
  Future<List<NativeReleaseRow>?> _readGithubNativeReleases(int current) async {
    try {
      final refs = await _getJsonList('https://api.github.com/repos/koomn1/quiz-space/git/matching-refs/tags/native-uat-');
      if (refs == null) return null;
      final out = <NativeReleaseRow>[];
      for (final ref in refs) {
        if (ref is! Map<String, dynamic>) continue;
        final tag = (ref['ref'] as String? ?? '').replaceFirst('refs/tags/', '');
        final run = AppUpdateInfo.parseRunFromTag(tag);
        if (run == null || run <= current) continue;
        final release = await _getJsonObject('https://api.github.com/repos/koomn1/quiz-space/releases/tags/$tag');
        if (release == null || release['draft'] == true) continue;
        try {
          final info = AppUpdateInfo.fromNativeRelease(release);
          out.add(NativeReleaseRow(run: run, tag: tag, seq: 0, mandatory: true, apkUrl: info.apkUrl, checksumUrl: info.checksumUrl, releaseUrl: info.releaseUrl, notes: info.notes));
        } on FormatException {
          continue;
        }
      }
      return out;
    } catch (_) {
      return null;
    }
  }

  Future<CachedUpdateDownload?> cachedDownload(AppUpdateInfo update) {
    return _background.status(update);
  }

  /// Queues an app-specific Android DownloadManager job. The job survives
  /// Flutter process death and is resumed/reported when the app opens again.
  Future<CachedUpdateDownload> startBackgroundDownload(AppUpdateInfo update) async {
    _validateDownloadUrl(update.apkUrl);
    return _background.enqueue(update);
  }

  Future<CachedUpdateDownload?> refreshBackgroundDownload(AppUpdateInfo update) {
    return _background.status(update);
  }

  /// Verifies the cached APK before opening Android's installer. Downloading
  /// and installing are deliberately separate user actions.
  Future<void> installCachedUpdate(AppUpdateInfo update) async {
    final cached = await _background.status(update);
    if (cached == null || !cached.isReady || cached.filePath == null) {
      throw StateError('UPDATE_DOWNLOAD_NOT_READY');
    }

    final apkFile = File(cached.filePath!);
    if (!await apkFile.exists()) {
      await _background.clear(update);
      throw StateError('UPDATE_DOWNLOAD_NOT_READY');
    }

    final expected = await _fetchExpectedChecksum(update.checksumUrl);
    final actual = (await sha256.bind(apkFile.openRead()).last).toString().toLowerCase();
    if (actual != expected) {
      await _background.clear(update);
      throw const FormatException('APK checksum mismatch');
    }

    final permissions = AppPermissionsService();
    if (!await permissions.requestInstallPackages()) {
      throw StateError('INSTALL_PERMISSION_REQUIRED');
    }
    await InstallApk().installApk(apkFile.path);
  }

  /// Kept for callers from older builds. New UI uses the two-step background
  /// API so closing the app never cancels the download.
  Future<void> downloadAndInstall(
    AppUpdateInfo update, {
    required void Function(int received, int total) onProgress,
  }) async {
    final state = await startBackgroundDownload(update);
    onProgress(state.received, state.total);
    if (!state.isReady) throw StateError('DOWNLOAD_STARTED_IN_BACKGROUND');
    await installCachedUpdate(update);
  }

  Future<String> _fetchExpectedChecksum(String url) async {
    final httpClient = createPinnedHttpClient(userAgent: 'QuizSpace-Mobile-Updater');
    try {
      final request = await httpClient.getUrl(Uri.parse(url));
      request.headers.set(HttpHeaders.acceptHeader, 'text/plain');
      final response = await request.close();
      if (response.statusCode != HttpStatus.ok) {
        throw const FormatException('Checksum download failed');
      }
      final checksumText = await response.transform(utf8.decoder).join();
      final expected = RegExp(r'\b[a-fA-F0-9]{64}\b').firstMatch(checksumText)?.group(0)?.toLowerCase();
      if (expected == null) throw const FormatException('Checksum format is invalid');
      return expected;
    } finally {
      httpClient.close(force: true);
    }
  }

  void _validateDownloadUrl(String rawUrl) {
    final uri = Uri.tryParse(rawUrl);
    final host = uri?.host.toLowerCase() ?? '';
    final allowedHost = host == 'github.com' || host.endsWith('.github.com') || host.endsWith('.githubusercontent.com');
    if (uri == null || uri.scheme != 'https' || !allowedHost) {
      throw const FormatException('Update URL is not trusted');
    }
  }

  Future<Map<String, dynamic>?> _getJsonObject(String url) async {
    final httpClient = createPinnedHttpClient(userAgent: 'QuizSpace-Mobile-Updater');
    try {
      final request = await httpClient.getUrl(Uri.parse(url));
      request.headers.set(HttpHeaders.acceptHeader, 'application/vnd.github+json');
      final response = await request.close();
      if (response.statusCode != HttpStatus.ok) return null;
      final decoded = jsonDecode(await response.transform(utf8.decoder).join());
      return decoded is Map<String, dynamic> ? decoded : null;
    } finally {
      httpClient.close(force: true);
    }
  }

  Future<List<dynamic>?> _getJsonList(String url) async {
    final httpClient = createPinnedHttpClient(userAgent: 'QuizSpace-Mobile-Updater');
    try {
      final request = await httpClient.getUrl(Uri.parse(url));
      request.headers.set(HttpHeaders.acceptHeader, 'application/vnd.github+json');
      request.headers.set('X-GitHub-Api-Version', '2022-11-28');
      final response = await request.close();
      if (response.statusCode != HttpStatus.ok) return null;
      final body = await response.transform(utf8.decoder).join();
      final decoded = jsonDecode(body);
      return decoded is List<dynamic> ? decoded : null;
    } finally {
      httpClient.close(force: true);
    }
  }
}

int compareVersions(String left, String right) {
  final a = left.split('.').map((part) => int.tryParse(part) ?? 0).toList();
  final b = right.split('.').map((part) => int.tryParse(part) ?? 0).toList();
  for (var index = 0; index < 3; index++) {
    final comparison = (a.length > index ? a[index] : 0).compareTo(b.length > index ? b[index] : 0);
    if (comparison != 0) return comparison;
  }
  return 0;
}
