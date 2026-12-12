// Who may act on a card, and what they are offered.
//
// The gate is the web's: a signed-in account may act on a quiz it made, an admin on
// any. Nothing is drawn for anyone who would be refused, and the delete itself is
// the server's decision, not the card's.
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:quizspace_mobile/data/quizspace_repository.dart';
import 'package:quizspace_mobile/design/qs_tokens.dart';
import 'package:quizspace_mobile/models/profile_models.dart';
import 'package:quizspace_mobile/screens/discover_screen.dart';

QuizModel _quiz(String id, String title, String creatorId) => QuizModel.fromMap({
      'id': id,
      'title': title,
      'creator_id': creatorId,
      'category': 'علوم',
      'created_at': '2026-12-01T10:00:00Z',
      'questions_count': 5,
    });

ProfileModel _viewer({required String id, required bool admin}) => ProfileModel.fromMaps(
      id: id,
      user: {'name': 'يوسف', 'is_admin': admin},
      quizzes: const [],
      completions: const [],
    );

class _Stub extends QuizSpaceRepository {
  _Stub({required this.viewer, required this.rows})
      : super(supabaseUrl: 'https://offline.invalid', supabaseAnonKey: 'offline');

  final ProfileModel viewer;
  final List<QuizModel> rows;
  final List<String> deleted = [];

  @override
  Future<ProfileModel?> cachedOwnProfile() async => viewer;

  @override
  Future<ProfileModel> loadOwnProfile() async => viewer;

  @override
  Future<List<QuizModel>> loadPublicQuizzes(
          {String search = '', String category = '', int limit = 20}) async =>
      rows;

  @override
  Future<bool> deleteQuiz(String quizId) async {
    deleted.add(quizId);
    return true;
  }
}

Future<void> _loadFonts() async {
  Future<void> load(String family, List<String> files) async {
    final loader = FontLoader(family);
    for (final file in files) {
      loader.addFont(rootBundle.load(file));
    }
    await loader.load();
  }

  await load('QsGameBody', [
    'assets/fonts/IBMPlexSansArabic-Regular.ttf',
    'assets/fonts/IBMPlexSansArabic-Medium.ttf',
    'assets/fonts/IBMPlexSansArabic-SemiBold.ttf',
    'assets/fonts/IBMPlexSansArabic-Bold.ttf',
  ]);
  await load('QsGameDisplay', ['assets/fonts/BalooBhaijaan2.ttf']);
  await load('QsAppFont', [
    'assets/fonts/QsApp-SemiBold.ttf',
    'assets/fonts/QsApp-Heavy.ttf',
  ]);
}

Future<void> _pump(WidgetTester tester, _Stub stub) async {
  tester.view.physicalSize = const Size(390 * 3, 1200 * 3);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  await tester.pumpWidget(MaterialApp(
    theme: QsTheme.light(),
    home: Scaffold(body: DiscoverScreen(repository: stub)),
  ));
  await tester.pump(const Duration(milliseconds: 300));
  await tester.pump(const Duration(milliseconds: 300));
}

void main() {
  setUpAll(_loadFonts);

  final rows = [
    _quiz('mine', 'اختباري', 'uid-me'),
    _quiz('other', 'اختبار حد تاني', 'uid-someone'),
  ];

  testWidgets('an admin may edit and see takers on any card, and delete only his own',
      (tester) async {
    await _pump(tester, _Stub(viewer: _viewer(id: 'uid-admin', admin: true), rows: rows));

    expect(find.byIcon(Icons.edit_outlined), findsNWidgets(2));
    expect(find.byIcon(Icons.people_alt_outlined), findsNWidgets(2));
    // Delete is the server's: delete_owned_quiz deletes only the caller's rows, so
    // the card does not offer it on someone else's quiz.
    expect(find.byIcon(Icons.delete_outline_rounded), findsNothing);
  });

  testWidgets('a maker may see takers and delete on his own card, and not edit it',
      (tester) async {
    await _pump(tester, _Stub(viewer: _viewer(id: 'uid-me', admin: false), rows: rows));

    expect(find.byIcon(Icons.people_alt_outlined), findsOneWidget);
    expect(find.byIcon(Icons.delete_outline_rounded), findsOneWidget);
    // The app has no editor for a maker yet, so it offers none rather than a
    // button that cannot open anything.
    expect(find.byIcon(Icons.edit_outlined), findsNothing);
  });

  testWidgets('someone else\'s quiz offers nothing to a plain account', (tester) async {
    await _pump(tester, _Stub(viewer: _viewer(id: 'uid-me', admin: false),
        rows: [_quiz('other', 'اختبار حد تاني', 'uid-someone')]));

    expect(find.byIcon(Icons.people_alt_outlined), findsNothing);
    expect(find.byIcon(Icons.delete_outline_rounded), findsNothing);
    expect(find.byIcon(Icons.edit_outlined), findsNothing);
  });

  testWidgets('delete asks first, then the server is called and the card goes',
      (tester) async {
    final stub = _Stub(viewer: _viewer(id: 'uid-me', admin: false), rows: rows);
    await _pump(tester, stub);

    await tester.tap(find.byIcon(Icons.delete_outline_rounded));
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.text('تحذف الاختبار؟'), findsOneWidget);
    expect(stub.deleted, isEmpty, reason: 'the quiz was deleted before asking');

    await tester.tap(find.text('احذف'));
    await tester.pump(const Duration(milliseconds: 400));
    expect(stub.deleted, ['mine']);
    expect(find.text('اختباري'), findsNothing);
    expect(find.text('اختبار حد تاني'), findsOneWidget);
  });
}
