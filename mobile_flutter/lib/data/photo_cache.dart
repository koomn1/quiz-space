import 'dart:async';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart';
import 'package:flutter/painting.dart';
import 'package:http/http.dart' as http;
import 'package:package_info_plus/package_info_plus.dart';
import 'package:path_provider/path_provider.dart';

import '../security/pinned_http.dart';

/// A photo that is fetched once and kept on disk.
///
/// [NetworkImage] only holds decoded bytes in memory, so every cold start
/// downloaded every avatar again. That is the data he was paying for without
/// asking. A URL seen once is now read from the cache directory on the next
/// launch, and the network is only touched when the file is missing.
///
/// The cache is bounded: [PhotoCache.maxBytes] caps it, oldest files go first,
/// and a different app version starts from an empty directory so a release can
/// never inherit files written by an older build.
class CachedPhoto extends ImageProvider<CachedPhoto> {
  const CachedPhoto(this.url, {this.scale = 1.0});

  final String url;
  final double scale;

  @override
  Future<CachedPhoto> obtainKey(ImageConfiguration configuration) => SynchronousFuture<CachedPhoto>(this);

  @override
  ImageStreamCompleter loadImage(CachedPhoto key, ImageDecoderCallback decode) {
    return MultiFrameImageStreamCompleter(
      codec: _load(key, decode),
      scale: key.scale,
      debugLabel: key.url,
      informationCollector: () => <DiagnosticsNode>[DiagnosticsProperty<String>('URL', key.url)],
    );
  }

  Future<ui.Codec> _load(CachedPhoto key, ImageDecoderCallback decode) async {
    final bytes = await PhotoCache.instance.read(key.url);
    if (bytes != null) {
      try {
        return await decode(await ui.ImmutableBuffer.fromUint8List(bytes));
      } catch (_) {
        // A truncated or half-written file is not an image: drop it and fetch.
        await PhotoCache.instance.discard(key.url);
      }
    }
    final fetched = await PhotoCache.instance.fetch(key.url);
    return decode(await ui.ImmutableBuffer.fromUint8List(fetched));
  }

  @override
  bool operator ==(Object other) => other is CachedPhoto && other.url == url && other.scale == scale;

  @override
  int get hashCode => Object.hash(url, scale);

  @override
  String toString() => 'CachedPhoto("$url")';
}

/// Disk cache behind [CachedPhoto].
class PhotoCache {
  PhotoCache._();

  static final PhotoCache instance = PhotoCache._();

  /// Cap on the whole directory. Avatars are small, so this holds thousands.
  static const int maxBytes = 40 * 1024 * 1024;

  /// Files older than this are dropped even when the cap is not reached.
  static const Duration maxAge = Duration(days: 60);

  static const String _versionFile = '.app-version';

  final Map<String, Future<Uint8List>> _inFlight = <String, Future<Uint8List>>{};
  Directory? _dir;

  Future<Directory> _directory() async {
    final ready = _dir;
    if (ready != null) return ready;
    final base = await getApplicationCacheDirectory();
    final dir = Directory('${base.path}/photos');
    if (!dir.existsSync()) await dir.create(recursive: true);
    await _resetForVersion(dir);
    _dir = dir;
    return dir;
  }

  /// A new build starts clean, so nothing written by an older app version can
  /// outlive it.
  Future<void> _resetForVersion(Directory dir) async {
    String stamp;
    try {
      final info = await PackageInfo.fromPlatform();
      stamp = '${info.version}+${info.buildNumber}';
    } catch (_) {
      stamp = 'unknown';
    }
    final marker = File('${dir.path}/$_versionFile');
    String? current;
    try {
      if (marker.existsSync()) current = marker.readAsStringSync().trim();
    } catch (_) {
      current = null;
    }
    if (current == stamp) return;
    await for (final entity in dir.list(followLinks: false)) {
      if (entity.path.endsWith(_versionFile)) continue;
      try {
        await entity.delete(recursive: true);
      } catch (_) {
        // A file in use is not worth failing the launch over.
      }
    }
    try {
      await marker.writeAsString(stamp, flush: false);
    } catch (_) {
      // Best effort: without the marker the next launch just trims again.
    }
  }

  File _fileFor(Directory dir, String url) => File('${dir.path}/${_keyFor(url)}.img');

  /// FNV-1a over the URL plus its length: stable across runs and platforms,
  /// unlike String.hashCode, and short enough for a file name.
  static String _keyFor(String url) {
    var hash = 0x811c9dc5;
    for (final unit in url.codeUnits) {
      hash = (hash ^ unit) & 0xffffffff;
      hash = (hash * 0x01000193) & 0xffffffff;
    }
    return '${hash.toRadixString(16).padLeft(8, '0')}_${url.length}';
  }

  /// The cached bytes for [url], or null when it has never been stored.
  Future<Uint8List?> read(String url) async {
    try {
      final dir = await _directory();
      final file = _fileFor(dir, url);
      if (!file.existsSync()) return null;
      final bytes = await file.readAsBytes();
      if (bytes.isEmpty) {
        await file.delete();
        return null;
      }
      return bytes;
    } catch (_) {
      return null;
    }
  }

  Future<void> discard(String url) async {
    try {
      final dir = await _directory();
      final file = _fileFor(dir, url);
      if (file.existsSync()) await file.delete();
    } catch (_) {
      // Nothing to do: a stale file is dropped by the trim.
    }
  }

  /// Fetches [url] once even when several widgets ask at the same time.
  Future<Uint8List> fetch(String url) {
    final existing = _inFlight[url];
    if (existing != null) return existing;
    final future = _download(url);
    _inFlight[url] = future;
    future.whenComplete(() => _inFlight.remove(url));
    return future;
  }

  Future<Uint8List> _download(String url) async {
    final uri = Uri.tryParse(url);
    if (uri == null || !uri.hasScheme) {
      throw ArgumentError.value(url, 'url', 'not an absolute URL');
    }
    Uint8List? bytes;
    Object? failure;
    for (final client in <http.Client>[createPinnedHttpPackageClient(), http.Client()]) {
      try {
        final response = await client.get(uri).timeout(const Duration(seconds: 20));
        if (response.statusCode == 200 && response.bodyBytes.isNotEmpty) {
          bytes = response.bodyBytes;
          break;
        }
        failure = NetworkImageLoadException(statusCode: response.statusCode, uri: uri);
      } catch (error) {
        failure = error;
      } finally {
        client.close();
      }
    }
    if (bytes == null) {
      throw failure ?? NetworkImageLoadException(statusCode: 0, uri: uri);
    }
    await _store(url, bytes);
    return bytes;
  }

  Future<void> _store(String url, Uint8List bytes) async {
    try {
      final dir = await _directory();
      await _fileFor(dir, url).writeAsBytes(bytes, flush: false);
      await _trim(dir);
    } catch (_) {
      // The photo is already in memory; a failed write only costs a refetch.
    }
  }

  Future<void> _trim(Directory dir) async {
    final files = <FileSystemEntity>[];
    var total = 0;
    await for (final entity in dir.list(followLinks: false)) {
      if (entity is! File) continue;
      if (entity.path.endsWith(_versionFile)) continue;
      try {
        final stat = await entity.stat();
        total += stat.size;
        if (DateTime.now().difference(stat.modified) > maxAge) {
          await entity.delete();
          continue;
        }
        files.add(entity);
      } catch (_) {
        // Vanished mid-listing: nothing to trim.
      }
    }
    if (total <= maxBytes) return;
    files.sort((a, b) => a.statSync().modified.compareTo(b.statSync().modified));
    for (final entity in files) {
      if (total <= maxBytes * 0.8) break;
      try {
        total -= await entity.stat().then((s) => s.size);
        await entity.delete();
      } catch (_) {
        // Already gone.
      }
    }
  }

  /// Drops everything. Exposed for tests and for a "free up space" action.
  @visibleForTesting
  Future<void> clear() async {
    try {
      final dir = await _directory();
      await for (final entity in dir.list(followLinks: false)) {
        if (entity.path.endsWith(_versionFile)) continue;
        try {
          await entity.delete(recursive: true);
        } catch (_) {
          // Keep going: one locked file must not stop the rest.
        }
      }
    } catch (_) {
      // Nothing cached.
    }
  }
}
