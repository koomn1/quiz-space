import 'package:flutter_test/flutter_test.dart';

import 'package:quizspace_mobile/security/app_integrity.dart';

void main() {
  const release = '46cbd900618d6e387630bcf26d95229b9322e87d19e960b49138925c36995200';

  group('decideIntegrityVerdict', () {
    test('a release certificate on the release package is genuine', () {
      expect(
        decideIntegrityVerdict(packageName: expectedPackageName, signatureSha256: [release]),
        IntegrityVerdict.genuine,
      );
    });

    test('digests compare case-insensitively', () {
      expect(
        decideIntegrityVerdict(packageName: expectedPackageName, signatureSha256: [release.toUpperCase()]),
        IntegrityVerdict.genuine,
      );
    });

    test('a repackaged APK reports its own certificate and is refused', () {
      expect(
        decideIntegrityVerdict(
          packageName: expectedPackageName,
          signatureSha256: ['00' * 32],
        ),
        IntegrityVerdict.modified,
      );
    });

    test('one wrong signer among several is refused', () {
      expect(
        decideIntegrityVerdict(packageName: expectedPackageName, signatureSha256: [release, 'ab' * 32]),
        IntegrityVerdict.modified,
      );
    });

    test('another package is refused even with the same certificate', () {
      expect(
        decideIntegrityVerdict(packageName: 'com.quizspace.mobile', signatureSha256: [release]),
        IntegrityVerdict.modified,
      );
    });

    test('no reported certificate is unknown, never a block', () {
      expect(
        decideIntegrityVerdict(packageName: expectedPackageName, signatureSha256: const []),
        IntegrityVerdict.unverifiable,
      );
      expect(
        decideIntegrityVerdict(packageName: '', signatureSha256: const []),
        IntegrityVerdict.unverifiable,
      );
    });

    test('an empty package name with the release certificate is still genuine', () {
      expect(
        decideIntegrityVerdict(packageName: '', signatureSha256: [release]),
        IntegrityVerdict.genuine,
      );
    });
  });

  test('the pinned certificate constant is a lowercase sha256 digest', () {
    expect(releaseSigningCertificateSha256, matches(RegExp(r'^[0-9a-f]{64}$')));
    expect(releaseSigningCertificateSha256, release);
  });

  test('only a modified build blocks the app', () {
    AppIntegrityGuard.record(const IntegrityReport(verdict: IntegrityVerdict.genuine));
    expect(AppIntegrityGuard.isBlocked, isFalse);
    AppIntegrityGuard.ensureGenuine();

    AppIntegrityGuard.record(const IntegrityReport(verdict: IntegrityVerdict.unverifiable));
    expect(AppIntegrityGuard.isBlocked, isFalse);

    AppIntegrityGuard.record(const IntegrityReport(verdict: IntegrityVerdict.debugBuild));
    expect(AppIntegrityGuard.isBlocked, isFalse);

    AppIntegrityGuard.record(const IntegrityReport(verdict: IntegrityVerdict.modified));
    expect(AppIntegrityGuard.isBlocked, isTrue);
    expect(() => AppIntegrityGuard.ensureGenuine(), throwsA(isA<TamperedBuildException>()));

    AppIntegrityGuard.record(const IntegrityReport(verdict: IntegrityVerdict.genuine));
  });
}
