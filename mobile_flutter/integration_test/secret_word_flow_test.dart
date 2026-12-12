// The word board, played on the device with a real finger: a drag across the
// letters of a word finds it, the leftover cells stay on the board outlined
// once the last word falls, and the pool under the riddle is those cells.
//
// The repository is an in-memory stub, so the real screen, its gesture arena,
// its Arabic layout and its riddle all run on the emulator while nothing is
// written to the live database.

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:quizspace_mobile/arcade/secret_word_engine.dart';
import 'package:quizspace_mobile/data/quizspace_repository.dart';
import 'package:quizspace_mobile/design/qs_tokens.dart';
import 'package:quizspace_mobile/design/theme_pref.dart';
import 'package:quizspace_mobile/models/reward_models.dart';
import 'package:quizspace_mobile/screens/secret_word_screen.dart';

const _boardKey = Key('secret-word-board');

class _StubRepository extends QuizSpaceRepository {
  _StubRepository() : super(supabaseUrl: 'https://offline.invalid', supabaseAnonKey: 'offline');

  int plays = 0;
  int starsAwards = 0;

  @override
  Future<MiniGamePlay> claimMiniGamePlay({required String game, required int score}) async {
    plays += 1;
    return const MiniGamePlay(
        ok: true,
        reason: null,
        coinsAwarded: 12,
        xpAwarded: 30,
        coins: 120,
        xp: 900,
        allowance: null);
  }

  @override
  Future<Map<String, dynamic>> awardGameStars(
      {required String game, required int level, required int stars}) async {
    starsAwards += 1;
    return {'stars_awarded': stars, 'total_stars': 42};
  }
}

/// The middle of a cell, measured off the board as it is actually laid out on
/// the device rather than assumed from the grid.
Offset _centre(WidgetTester tester, SecretWordPuzzle puzzle, (int, int) cell) {
  final rect = tester.getRect(find.byKey(_boardKey));
  const gap = 6.0;
  final size = (rect.width - gap * (puzzle.columns - 1)) / puzzle.columns;
  final pitch = size + gap;
  // The board reads right to left, so a cell's column is counted from the right
  // edge: the drag has to land on the same cell the screen draws.
  final drawnColumn = puzzle.columns - 1 - cell.$2;
  return rect.topLeft +
      Offset(drawnColumn * pitch + size / 2, cell.$1 * pitch + size / 2);
}

/// One finger, dragged the way a person drags: down on the first letter, across
/// each next letter, then up.
Future<void> _dragWord(WidgetTester tester, SecretWordPuzzle puzzle, PlacedWord word) async {
  final points = [for (final cell in word.cells) _centre(tester, puzzle, cell)];
  final gesture = await tester.startGesture(points.first);
  await tester.pump(const Duration(milliseconds: 60));
  for (var i = 1; i < points.length; i++) {
    await gesture.moveTo(points[i]);
    await tester.pump(const Duration(milliseconds: 60));
  }
  await gesture.up();
  await tester.pump(const Duration(milliseconds: 400));
}

Future<bool> _pumpUntil(WidgetTester tester, Finder finder,
    {Duration timeout = const Duration(seconds: 30)}) async {
  final end = DateTime.now().add(timeout);
  while (DateTime.now().isBefore(end)) {
    await tester.pump(const Duration(milliseconds: 200));
    if (finder.evaluate().isNotEmpty) return true;
  }
  return false;
}

void main() {
  final binding = IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('a dragged word is found, and the riddle pool is the board leftovers',
      (tester) async {
    final repository = _StubRepository();
    final puzzle = buildSecretWordPuzzle(seed: 11);

    await tester.pumpWidget(ThemeScope(
      notifier: ThemePref.memory(ThemeMode.light),
      child: MaterialApp(
        debugShowCheckedModeBanner: false,
        theme: QsTheme.light(),
        locale: const Locale('ar'),
        builder: (context, child) =>
            Directionality(textDirection: TextDirection.rtl, child: child!),
        home: Scaffold(
          body: SafeArea(
            child: SecretWordScreen(repository: repository, seed: 11),
          ),
        ),
      ),
    ));
    await tester.pump(const Duration(seconds: 1));
    expect(await _pumpUntil(tester, find.byKey(_boardKey)), isTrue,
        reason: 'the board never rendered on the device');
    // Android cannot read the Flutter surface for a screenshot until it has been
    // converted to an image view, and the conversion needs a pumped frame: the
    // binding throws on the first takeScreenshot without it. This binding has no
    // revert (3.35.3 offers convert only), and the run ends with the test, so the
    // conversion stays for the screenshots that follow.
    await binding.convertFlutterSurfaceToImage();
    await tester.pump(const Duration(milliseconds: 400));
    await binding.takeScreenshot('20-secret-word-board');

    // The first word, found by dragging across its cells.
    await _dragWord(tester, puzzle, puzzle.words.first);
    expect(find.text('1/${puzzle.words.length}'), findsOneWidget,
        reason: 'the drag did not find the first word');
    await binding.takeScreenshot('21-secret-word-first-found');

    // The rest, one drag each, until the board hands over to the riddle.
    for (final word in puzzle.words.skip(1)) {
      if (find.text('الفزورة').evaluate().isNotEmpty) break;
      await _dragWord(tester, puzzle, word);
    }
    expect(await _pumpUntil(tester, find.text('الفزورة')), isTrue,
        reason: 'the riddle never appeared after the last word');

    // The pool on screen is the leftover cells, in the order they read on the
    // board, and the answer can be spelled from it.
    final tiles = <String>[];
    while (true) {
      final tile = find.byKey(ValueKey('bank-${tiles.length}'));
      if (tile.evaluate().isEmpty) break;
      tiles.add(tester.widget<Text>(find.descendant(of: tile, matching: find.byType(Text))).data!);
    }
    expect(tiles, puzzle.leftoverLetters, reason: 'the pool is not the leftovers');
    expect(tiles.length, puzzle.answer.length + secretWordDecoys,
        reason: 'the pool is not the answer plus four decoys');
    expect(wordsCoverAnswer(tiles, puzzle.answer), isTrue,
        reason: 'the answer cannot be spelled from the pool');
    await binding.takeScreenshot('22-secret-word-riddle');
  });
}
