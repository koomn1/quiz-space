import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

import 'package:quizspace_mobile/security/pinned_http.dart';
import 'package:quizspace_mobile/security/pinned_roots.dart';

void main() {
  test('the pinned bundle holds certificates', () {
    final begin = '-----BEGIN CERTIFICATE-----'.allMatches(pinnedCertificateAuthorities).length;
    final end = '-----END CERTIFICATE-----'.allMatches(pinnedCertificateAuthorities).length;
    expect(begin, greaterThanOrEqualTo(3));
    expect(begin, end);
  });

  test('the bundle parses as a trust store', () {
    // Real parse by the TLS stack, not a string check: a malformed certificate
    // here would leave the app unable to reach its own backend.
    final context = SecurityContext(withTrustedRoots: false)
      ..setTrustedCertificatesBytes(utf8.encode(pinnedCertificateAuthorities));
    expect(context, isNotNull);
    expect(pinningDegraded, isFalse);
  });

  test('a pinned client is built on the pinned context', () {
    final client = createPinnedHttpClient(userAgent: 'QuizSpace-Test', connectionTimeout: const Duration(seconds: 3));
    expect(client.userAgent, 'QuizSpace-Test');
    expect(client.connectionTimeout, const Duration(seconds: 3));
    client.close(force: true);
  });

  test('a refused handshake is recognised as a pin failure, a dead network is not', () {
    expect(isPinnedTransportFailure(const HandshakeException('refused')), isTrue);
    expect(isPinnedTransportFailure(const SocketException('no route')), isFalse);
    expect(isPinnedTransportFailure(const FormatException('bad body')), isFalse);
  });
}
