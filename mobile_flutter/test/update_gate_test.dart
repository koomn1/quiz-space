import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:quizspace_mobile/services/app_update_service.dart';
import 'package:quizspace_mobile/services/background_download_service.dart';
import 'package:quizspace_mobile/widgets/update_gate.dart';

class FakeService extends AppUpdateService {
  FakeService(this.info);
  final AppUpdateInfo? info;

  @override
  Future<AppUpdateInfo?> checkForUpdate() async => info;

  @override
  Future<CachedUpdateDownload?> cachedDownload(AppUpdateInfo update) async => null;
}

AppUpdateInfo update({required bool mandatory}) => AppUpdateInfo(
      version: '200',
      tagName: 'native-uat-200',
      apkUrl: 'https://github.com/koomn1/quiz-space/releases/download/native-uat-200/a.apk',
      checksumUrl: 'https://github.com/x.sha256',
      releaseUrl: 'https://github.com/koomn1/quiz-space/releases/tag/native-uat-200',
      notes: '',
      buildNumber: 200,
      mandatory: mandatory,
    );

Widget host(AppUpdateInfo? info) => MaterialApp(
      home: UpdateGate(service: FakeService(info), child: const Scaffold(body: Text('APP-CONTENT'))),
    );

void main() {
  testWidgets('mandatory update blocks the app: no content, no dismiss, back does nothing, install and browser actions present', (tester) async {
    await tester.pumpWidget(host(update(mandatory: true)));
    await tester.pumpAndSettle();

    expect(find.text('APP-CONTENT'), findsNothing);
    expect(find.byKey(const ValueKey('update-title')), findsOneWidget);
    expect(find.text('تحديث مهم متاح'), findsOneWidget);
    expect(find.byKey(const ValueKey('update-dismiss')), findsNothing);
    expect(find.byKey(const ValueKey('optional-update-later')), findsNothing);
    expect(find.text('تحميل التحديث في الخلفية'), findsOneWidget);
    expect(find.byKey(const ValueKey('update-open-release')), findsOneWidget);

    // system back and tapping outside do nothing
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(find.text('APP-CONTENT'), findsNothing);
    await tester.tapAt(const Offset(2, 2));
    await tester.pumpAndSettle();
    expect(find.text('APP-CONTENT'), findsNothing);
    expect(find.text('تحديث مهم متاح'), findsOneWidget);
  });

  testWidgets('optional update shows a dismissible banner over a working app', (tester) async {
    await tester.pumpWidget(host(update(mandatory: false)));
    await tester.pumpAndSettle();

    expect(find.text('APP-CONTENT'), findsOneWidget);
    expect(find.byKey(const ValueKey('optional-update-banner')), findsOneWidget);

    await tester.tap(find.byKey(const ValueKey('optional-update-later')));
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('optional-update-banner')), findsNothing);
    expect(find.text('APP-CONTENT'), findsOneWidget);
  });

  testWidgets('optional update can be opened, then put away from the full screen', (tester) async {
    await tester.pumpWidget(host(update(mandatory: false)));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const ValueKey('optional-update-now')));
    await tester.pumpAndSettle();
    expect(find.text('APP-CONTENT'), findsNothing);
    expect(find.byKey(const ValueKey('update-dismiss')), findsOneWidget);
    await tester.tap(find.byKey(const ValueKey('update-dismiss')));
    await tester.pumpAndSettle();
    expect(find.text('APP-CONTENT'), findsOneWidget);
  });

  testWidgets('no update leaves the app untouched', (tester) async {
    await tester.pumpWidget(host(null));
    await tester.pumpAndSettle();
    expect(find.text('APP-CONTENT'), findsOneWidget);
    expect(find.byKey(const ValueKey('optional-update-banner')), findsNothing);
  });
}
