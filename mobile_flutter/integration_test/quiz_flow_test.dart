// The path that matters most, on a real device: a learner opens a quiz, picks
// an answer, moves on, submits, and sees the verdict.
//
// The quiz and the save are served by an in-memory repository, so the real
// solver screen, its state machine, its Arabic layout and its result screen all
// run, while nothing is fetched from or written to the live database. That
// keeps the check repeatable and leaves no test completions on the site.

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:quizspace_mobile/data/quizspace_repository.dart';
import 'package:quizspace_mobile/design/qs_tokens.dart';
import 'package:quizspace_mobile/models/quiz_models.dart';
import 'package:quizspace_mobile/screens/quiz_solve_screen.dart';

/// Answers from memory: no account, no network, no writes.
class OfflineRepository extends QuizSpaceRepository {
  OfflineRepository() : super(supabaseUrl: 'https://offline.invalid', supabaseAnonKey: 'offline');

  @override
  Future<QuizDetailModel> loadQuizDetails(String quizId) async => QuizDetailModel.fromMap({
        'id': quizId,
        'title': 'اختبار تجريبي على المحاكي',
        'description': 'بيت شغّل الواجهة من غير ما يلمس بيانات الموقع.',
        'category': 'عام',
        'time_limit': 0,
        'creator_name': 'Quiz Space',
        'total_plays': 12,
        'avg_rating': 4.6,
        'questions': [
          {
            'question': 'إيه عاصمة مصر؟',
            'options': ['القاهرة', 'الإسكندرية', 'أسوان', 'بورسعيد'],
            'correctIndex': 0,
            'correctAnswer': 'القاهرة',
            'explanation': 'القاهرة هي العاصمة.',
          },
          {
            'question': 'كام ضلع في المثلث؟',
            'options': ['٣', '٤', '٥'],
            'correctIndex': 0,
            'correctAnswer': '٣',
          },
        ],
      });

  /// The screen asks the server for the verdict on each committed answer, so
  /// offline this stands in for it, answering from the same fixture the save
  /// scores with. Without it the call cannot land and the question stays
  /// unmarked, which is what the drive exists to catch.
  @override
  Future<bool?> checkAnswer({
    required String quizId,
    required int questionIndex,
    required int selectedIndex,
  }) async {
    final quiz = await loadQuizDetails(quizId);
    if (questionIndex < 0 || questionIndex >= quiz.questions.length) return null;
    return quiz.questions[questionIndex].isCorrectOption(selectedIndex);
  }

  @override
  Future<Map<String, dynamic>> submitQuizAttempt({
    required String quizId,
    required List<String?> answers,
    int? rating,
    String feedback = '',
    String? clientAttemptKey,
  }) async {
    final quiz = await loadQuizDetails(quizId);
    var score = 0;
    for (var i = 0; i < quiz.questions.length && i < answers.length; i++) {
      final answer = answers[i];
      if (answer == null) continue;
      final index = quiz.questions[i].options.indexOf(answer);
      if (index >= 0 && quiz.questions[i].isCorrectOption(index)) score += 1;
    }
    return {'score': score, 'total_questions': quiz.questions.length};
  }
}

Future<bool> pumpUntil(
  WidgetTester tester,
  Finder finder, {
  Duration timeout = const Duration(seconds: 60),
}) async {
  final deadline = DateTime.now().add(timeout);
  while (DateTime.now().isBefore(deadline)) {
    await tester.pump(const Duration(milliseconds: 200));
    if (finder.evaluate().isNotEmpty) return true;
  }
  return false;
}

Future<void> tapVisible(WidgetTester tester, Finder finder) async {
  await tester.ensureVisible(finder);
  await tester.pump(const Duration(milliseconds: 300));
  await tester.tap(finder);
  await tester.pump(const Duration(milliseconds: 700));
}

void main() {
  final binding = IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  binding.framePolicy = LiveTestWidgetsFlutterBindingFramePolicy.fullyLive;

  testWidgets('open a quiz, answer its questions, see the verdict', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        debugShowCheckedModeBanner: false,
        theme: QsTheme.light(),
        home: QuizSolveScreen(repository: OfflineRepository(), quizId: 'uat-local-1'),
      ),
    );

    // The first question is on screen.
    expect(await pumpUntil(tester, find.text('السؤال 1 من 2')), isTrue, reason: 'the first question never rendered');
    expect(find.text('إيه عاصمة مصر؟'), findsWidgets);
    await tester.pump(const Duration(seconds: 1));
    // Android cannot read the Flutter surface for a screenshot until it has been
    // converted to an image view, and the conversion needs a pumped frame: the
    // binding throws on the first takeScreenshot without it.
    await binding.convertFlutterSurfaceToImage();
    await tester.pump(const Duration(milliseconds: 400));
    await binding.takeScreenshot('10-quiz-question');

    // One tap commits the answer and the screen says whether it was right.
    await tapVisible(tester, find.text('القاهرة'));
    expect(await pumpUntil(tester, find.text('الإجابة صحيحة')), isTrue, reason: 'the answer was not marked correct');
    await binding.takeScreenshot('11-quiz-answered');

    // On to the second question and submit.
    await tapVisible(tester, find.text('التالي'));
    expect(await pumpUntil(tester, find.text('السؤال 2 من 2')), isTrue, reason: 'the second question never rendered');
    await tapVisible(tester, find.text('٣'));
    await binding.takeScreenshot('12-quiz-second-question');

    await tapVisible(tester, find.text('إنهاء وحفظ'));

    // The verdict screen, with the score the repository returned.
    expect(
      await pumpUntil(tester, find.text('تهانينا! لقد أكملت الاختبار بنجاح'), timeout: const Duration(seconds: 90)),
      isTrue,
      reason: 'the verdict screen never rendered',
    );
    expect(find.text('2 من أصل 2 صحيح'), findsWidgets);
    await tester.pump(const Duration(seconds: 1));
    await binding.takeScreenshot('13-quiz-verdict');
  });
}
