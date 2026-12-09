import 'package:flutter_test/flutter_test.dart';
import 'package:quizspace_mobile/services/native_release_policy.dart';

NativeReleaseRow row(int run, {bool mandatory = false}) => NativeReleaseRow(
      run: run,
      tag: 'native-uat-$run',
      seq: run,
      mandatory: mandatory,
      apkUrl: 'https://github.com/a.apk',
      checksumUrl: 'https://github.com/a.sha256',
    );

void main() {
  test('nothing newer means no update', () {
    final d = decideUpdate(installedRun: 10, releases: [row(8), row(10)]);
    expect(d.kind, UpdateKind.none);
  });

  test('one or two newer optional releases stay optional', () {
    expect(decideUpdate(installedRun: 10, releases: [row(11)]).kind, UpdateKind.optional);
    final two = decideUpdate(installedRun: 10, releases: [row(11), row(12)]);
    expect(two.kind, UpdateKind.optional);
    expect(two.latest!.run, 12);
  });

  test('the third newer release forces the update', () {
    final d = decideUpdate(installedRun: 10, releases: [row(11), row(12), row(13)]);
    expect(d.kind, UpdateKind.mandatory);
    expect(d.behind, 3);
  });

  test('after the third, every newer release stays mandatory until the user updates', () {
    final rows = [row(11), row(12), row(13, mandatory: true), row(14), row(15)];
    expect(decideUpdate(installedRun: 10, releases: rows).kind, UpdateKind.mandatory);
    // skipping the forced release does not dodge it: three or more behind is forced even if the rows are optional
    expect(decideUpdate(installedRun: 10, releases: [row(11), row(12), row(13), row(14)]).kind, UpdateKind.mandatory);
    // after updating to the forced release the counter is back to zero and the next two are optional
    expect(decideUpdate(installedRun: 13, releases: rows).kind, UpdateKind.optional);
    expect(decideUpdate(installedRun: 14, releases: rows).kind, UpdateKind.optional);
    expect(decideUpdate(installedRun: 15, releases: rows).kind, UpdateKind.none);
  });

  test('an admin-marked mandatory release forces even a single optional step', () {
    expect(decideUpdate(installedRun: 10, releases: [row(11, mandatory: true)]).kind, UpdateKind.mandatory);
  });

  test('an admin can make a mandatory row optional again', () {
    expect(decideUpdate(installedRun: 10, releases: [row(11), row(12, mandatory: false)]).kind, UpdateKind.optional);
  });

  test('a dev build without a run number is never prompted', () {
    expect(decideUpdate(installedRun: 0, releases: [row(11, mandatory: true)]).kind, UpdateKind.none);
  });

  test('a row without its files is rejected', () {
    expect(() => NativeReleaseRow.fromJson({'run': 5}), throwsFormatException);
  });
}
