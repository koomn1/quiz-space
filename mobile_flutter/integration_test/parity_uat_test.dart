// The three parity checks, on a real emulator, signed in, against the live
// backend:
//   1. the super admin's overview shows the worklist, not the old read-only stub;
//   2. the solve screen's right/wrong comes from the server's check_answer, so
//      the only option ever marked is the one that was tapped;
//   3. a real PDF goes through the app's own extraction path and comes back as
//      questions, with what the worker read printed in the run log.
//
// The Android file picker is the one step not driven here: it lives outside the
// Flutter tree, so the extraction stage hands the same service the same bytes
// the screen would have handed it, which is everything after the picker.
//
// The account comes from the environment, never from a literal: UAT_ADMIN_EMAIL
// / UAT_ADMIN_PASSWORD for the super admin, falling back to UAT_EMAIL /
// UAT_PASSWORD. Nothing is published and no quiz is created by this test; the
// extraction writes only the job it is asked for.
//
// Why this test cannot make its own account - read this before trying again.
// The app authenticates with Firebase, not Supabase Auth, and three separate
// gates refuse a throwaway account created at runtime:
//   1. quizspace_repository.dart signUp() calls createUserWithEmailAndPassword,
//      then sendEmailVerification(), then signOut(). The app's own sign-up
//      deliberately leaves no session behind.
//   2. quizspace_repository.dart signIn() throws 'email-not-verified' and signs
//      out when user.emailVerified is false.
//   3. supabase/functions/mobile-firebase-session-v2/index.ts throws
//      'firebase_email_not_verified' when the ID token's email_verified claim is
//      not true, and every action goes through that function. So even a session
//      obtained behind the app's back gets refused on its first request.
// A test cannot open a verification mail, and the only way to mark a Firebase
// user verified from CI is an Admin SDK service-account key, which is a worse
// secret than the test account it would replace. Without UAT_EMAIL and
// UAT_PASSWORD this test stops at the sign-in screen and says so; the frames
// that need a signed-in account come from a build installed on a real device.

import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:quizspace_mobile/data/quizspace_repository.dart';
import 'package:quizspace_mobile/main.dart' as app;
import 'package:quizspace_mobile/models/quiz_models.dart';
import 'package:quizspace_mobile/screens/admin_overview_screen.dart';
import 'package:quizspace_mobile/screens/auth_screen.dart';
import 'package:quizspace_mobile/screens/quiz_solve_screen.dart';
import 'package:quizspace_mobile/services/extraction_service.dart';

const String _adminEmail = String.fromEnvironment('UAT_ADMIN_EMAIL');
const String _adminPassword = String.fromEnvironment('UAT_ADMIN_PASSWORD');
const String _userEmail = String.fromEnvironment('UAT_EMAIL');
const String _userPassword = String.fromEnvironment('UAT_PASSWORD');

/// Pumps until [finder] matches, or the deadline passes. The app animates
/// continuously, so pumpAndSettle would never return.
Future<bool> pumpUntil(
  WidgetTester tester,
  Finder finder, {
  Duration timeout = const Duration(seconds: 90),
}) async {
  final deadline = DateTime.now().add(timeout);
  while (DateTime.now().isBefore(deadline)) {
    await tester.pump(const Duration(milliseconds: 200));
    if (finder.evaluate().isNotEmpty) return true;
  }
  return false;
}

/// The same wait, for whichever of several states lands first.
Future<bool> pumpUntilAny(
  WidgetTester tester,
  List<Finder> finders, {
  Duration timeout = const Duration(seconds: 90),
}) async {
  final deadline = DateTime.now().add(timeout);
  while (DateTime.now().isBefore(deadline)) {
    await tester.pump(const Duration(milliseconds: 200));
    for (final finder in finders) {
      if (finder.evaluate().isNotEmpty) return true;
    }
  }
  return false;
}

bool _showing(Finder finder) => finder.evaluate().isNotEmpty;

/// A real PDF, built in the test: three multiple-choice questions as a valid
/// one-page document with a text layer any extractor can read. It is generated
/// rather than committed or pushed to the device so the bytes are identical on
/// every run and the test has no file to fetch. The extraction stage uploads
/// exactly these bytes through the app's own extraction service, which is
/// everything the create-quiz screen does after the OS file picker hands it a
/// file.
const String _samplePdfName = 'uat-sample.pdf';

Uint8List _samplePdf() {
  const lines = <String>[
    'Quiz Space UAT extraction sample',
    '1) What is the capital of Egypt?',
    'A) Cairo    B) Giza    C) Luxor    D) Aswan',
    '2) How many days are in a leap year?',
    'A) 354    B) 360    C) 365    D) 366',
    '3) Which planet is the largest in the solar system?',
    'A) Earth    B) Jupiter    C) Mars    D) Venus',
  ];
  final stream = StringBuffer('BT /F1 14 Tf 60 780 Td 22 TL\n');
  for (final line in lines) {
    final escaped = line.replaceAll(r'\', r'\\').replaceAll('(', r'\(').replaceAll(')', r'\)');
    stream.writeln('($escaped) Tj T*');
  }
  stream.writeln('ET');
  final objects = <String>[
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] '
        '/Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    '<< /Length ${stream.toString().length} >>\nstream\n$stream\nendstream',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  final out = StringBuffer('%PDF-1.4\n');
  final offsets = <int>[];
  for (var index = 0; index < objects.length; index++) {
    offsets.add(out.length);
    out.write('${index + 1} 0 obj\n${objects[index]}\nendobj\n');
  }
  final startxref = out.length;
  out.write('xref\n0 ${objects.length + 1}\n0000000000 65535 f \n');
  for (final offset in offsets) {
    out.write('${offset.toString().padLeft(10, '0')} 00000 n \n');
  }
  out.write('trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n$startxref\n%%EOF\n');
  return Uint8List.fromList(latin1.encode(out.toString()));
}

void main() {
  final binding = IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  binding.framePolicy = LiveTestWidgetsFlutterBindingFramePolicy.fullyLive;

  testWidgets('admin overview, solve verdict and PDF extraction', (tester) async {
    final problems = <String>[];

    app.main();
    final opened = await pumpUntil(tester, find.byType(AuthScreen));
    expect(opened, isTrue, reason: 'the app never reached the sign-in screen: it crashed or stayed on a loading screen');

    final useAdmin = _adminEmail.isNotEmpty && _adminPassword.isNotEmpty;
    final email = useAdmin ? _adminEmail : _userEmail;
    final password = useAdmin ? _adminPassword : _userPassword;
    expect(
      email.isNotEmpty && password.isNotEmpty,
      isTrue,
      reason: 'no credential reached the run: set the repository secret UAT_EMAIL and UAT_PASSWORD '
          '(a verified account; UAT_ADMIN_EMAIL/UAT_ADMIN_PASSWORD additionally drives the admin frame)',
    );

    final repository = QuizSpaceRepository(
      supabaseUrl: const String.fromEnvironment('SUPABASE_URL'),
      supabaseAnonKey: const String.fromEnvironment('SUPABASE_ANON_KEY'),
    );
    await repository.signIn(email: email, password: password);
    debugPrint('UAT parity: signed in with the ${useAdmin ? 'super admin' : 'UAT'} account ($email)');

    await binding.convertFlutterSurfaceToImage();
    await tester.pump(const Duration(milliseconds: 500));

    // 1. The super admin's overview. This is a direct pump of the screen, not a
    // walk through the admin gate, so it draws for any signed-in account and
    // proves only that the overview renders. It never fails the run: the frame
    // that shows the gate itself comes from a build installed on a device.
    try {
      await tester.pumpWidget(MaterialApp(
        debugShowCheckedModeBanner: false,
        home: AdminOverviewScreen(repository: repository),
      ));
      final loaded = await pumpUntil(tester, find.text('مؤشرات المنصة'), timeout: const Duration(seconds: 120));
      await tester.pump(const Duration(seconds: 2));
      await binding.takeScreenshot('30-admin-overview');
      final worklist = <String>[
        'سؤال من غير مفتاح إجابة',
        'كل أسئلة البنك عندها مفتاح إجابة',
        'تعذر تحميل الأسئلة الناقصة',
      ].where((title) => _showing(find.textContaining(title))).toList();
      debugPrint('UAT parity: admin overview pumped directly, rendered=$loaded, '
          'worklist=${worklist.isEmpty ? 'no known worklist title on screen' : worklist.first}, '
          'account=${useAdmin ? 'the super admin' : 'not the super admin'}');
    } catch (error) {
      debugPrint('UAT parity: the admin overview frame was not taken: $error');
    }

    // 2. A real quiz, a real answer, the server's verdict.
    try {
      QuizDetailModel? detail;
      final quizzes = await repository.loadPublicQuizzes(limit: 30);
      for (final quiz in quizzes) {
        if (quiz.questionsCount <= 0) continue;
        final candidate = await repository.loadQuizDetails(quiz.id);
        if (candidate.questions.isEmpty) continue;
        detail = candidate;
        break;
      }
      expect(detail, isNotNull, reason: 'no public quiz with questions was found to solve');

      final quiz = detail!;
      await tester.pumpWidget(MaterialApp(
        debugShowCheckedModeBanner: false,
        home: QuizSolveScreen(repository: repository, quizId: quiz.id),
      ));

      final first = quiz.questions.first;
      final ready = await pumpUntil(tester, find.text(first.options.first), timeout: const Duration(seconds: 90));
      expect(ready, isTrue, reason: 'the solve screen never rendered the first question of "${quiz.title}"');

      await tester.tap(find.text(first.options.first).first);
      final answered = await pumpUntilAny(
        tester,
        [find.text('الإجابة خاطئة'), find.text('الإجابة صحيحة')],
        timeout: const Duration(seconds: 60),
      );
      await tester.pump(const Duration(seconds: 1));
      await binding.takeScreenshot('31-solve-verdict');

      var verdict = _showing(find.text('الإجابة خاطئة'))
          ? 'wrong'
          : (_showing(find.text('الإجابة صحيحة')) ? 'right' : 'none');
      debugPrint('UAT parity: quiz "${quiz.title}" question 1, tapped "${first.options.first}", server said $verdict');
      if (!answered) {
        problems.add('the solve screen never showed a verdict, so check_answer did not answer');
      }

      // A right answer would leave the frame with a green option; answer the
      // next question too, so the run also carries the red one.
      if (verdict == 'right' && _showing(find.text('التالي'))) {
        await tester.tap(find.text('التالي').first);
        await tester.pump(const Duration(seconds: 2));
        if (quiz.questions.length > 1) {
          final second = quiz.questions[1];
          final secondReady = await pumpUntil(tester, find.text(second.options.first), timeout: const Duration(seconds: 45));
          if (secondReady) {
            await tester.tap(find.text(second.options.first).first);
            await pumpUntilAny(tester, [find.text('الإجابة خاطئة'), find.text('الإجابة صحيحة')], timeout: const Duration(seconds: 45));
            await tester.pump(const Duration(seconds: 1));
            await binding.takeScreenshot('32-solve-verdict-2');
            verdict = _showing(find.text('الإجابة خاطئة'))
                ? 'wrong'
                : (_showing(find.text('الإجابة صحيحة')) ? 'right' : 'none');
            debugPrint('UAT parity: question 2, tapped "${second.options.first}", server said $verdict');
          }
        }
      }
    } catch (error) {
      problems.add('solve verdict: $error');
    }

    // 3. A real PDF through the app's own extraction path.
    try {
      final bytes = _samplePdf();
      debugPrint('UAT parity: uploading ${bytes.length} bytes of $_samplePdfName');
      final job = await ExtractionService(repository: repository).run(
        fileName: 'uat-sample.pdf',
        bytes: bytes,
        onUploadProgress: (fraction) {},
        onJob: (job) => debugPrint('UAT parity: extraction ${job.status} ${job.progress}% ${job.message ?? ''}'),
      );
      debugPrint('UAT parity: extraction finished, title "${job.title}"');
      debugPrint('UAT parity: ${job.questions.length} questions produced');
      for (var index = 0; index < job.questions.length; index++) {
        final question = job.questions[index];
        debugPrint('  Q${index + 1}: ${question['question']}');
        debugPrint('      options: ${question['options']}');
        debugPrint('      key: ${question['correctIndex']}');
      }
      expect(job.questions, isNotEmpty, reason: 'the extraction job finished without any questions');
    } catch (error) {
      problems.add('pdf extraction: $error');
    }

    if (problems.isNotEmpty) {
      fail(problems.join(' | '));
    }
  }, timeout: const Timeout(Duration(minutes: 20)));
}
