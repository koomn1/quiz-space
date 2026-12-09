import 'dart:async';
import 'dart:convert';
import 'dart:io';

/// The switch that can turn transport pinning off without shipping a build.
///
/// A pinned app that meets a certificate it does not trust refuses to connect.
/// If a host ever moves to another authority, that refusal would take the app
/// down for everyone until a new APK reached them. This flag is read at launch
/// so that can be undone by editing one file in the repository.
///
/// It is deliberately read with a plain client: a check that depends on pinning
/// could never report that pinning should be off.
///
/// The honest cost: someone who can intercept traffic can also block this one
/// request, and the app then runs unpinned for that session. Pinning is a
/// defence against a proxy or a rogue authority on the phone; it is not a
/// defence against an attacker who controls the network path, and this flag
/// trades a little of that for never being able to brick the app from here.
const String securityFlagsUrl =
    'https://raw.githubusercontent.com/koomn1/quiz-space/main/mobile_flutter/config/security.json';

class SecurityFlags {
  const SecurityFlags({required this.pinningEnabled, required this.source});

  final bool pinningEnabled;

  /// Where the answer came from: `remote`, or `unreadable` for the fallback.
  final String source;

  /// What the app does when it cannot read the flag: it connects. A theoretical
  /// man in the middle is a smaller loss than the product being dead.
  static const SecurityFlags failOpen = SecurityFlags(pinningEnabled: false, source: 'unreadable');
}

/// The whole rule, free of I/O, so it can be tested.
///
/// A body that is not a JSON object, or is missing the key, leaves pinning on
/// only when the object parsed: a missing `pinning` key is not a reason to stop
/// pinning, an unreadable answer is.
SecurityFlags parseSecurityFlags(String? body) {
  if (body == null) return SecurityFlags.failOpen;
  try {
    final decoded = jsonDecode(body);
    if (decoded is! Map) return SecurityFlags.failOpen;
    return SecurityFlags(pinningEnabled: decoded['pinning'] != false, source: 'remote');
  } catch (_) {
    return SecurityFlags.failOpen;
  }
}

/// Reads the remote switch at launch. Never throws.
Future<SecurityFlags> loadSecurityFlags({HttpClient? client}) async {
  final ownsClient = client == null;
  final httpClient = client ?? HttpClient();
  if (ownsClient) httpClient.connectionTimeout = const Duration(seconds: 4);
  try {
    final request = await httpClient.getUrl(Uri.parse(securityFlagsUrl)).timeout(const Duration(seconds: 4));
    request.headers.set(HttpHeaders.cacheControlHeader, 'no-cache');
    final response = await request.close().timeout(const Duration(seconds: 6));
    if (response.statusCode != HttpStatus.ok) {
      await response.drain<void>();
      return SecurityFlags.failOpen;
    }
    final body = await response.transform(utf8.decoder).join().timeout(const Duration(seconds: 4));
    return parseSecurityFlags(body);
  } catch (_) {
    return SecurityFlags.failOpen;
  } finally {
    if (ownsClient) httpClient.close(force: true);
  }
}
