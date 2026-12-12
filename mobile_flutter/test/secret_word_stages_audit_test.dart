// The audit of the thirty authored stages against the board rules: every word is
// one straight run whose letters are the grid's, no cell belongs to two words,
// and the cells no word uses are exactly the password's letters.
//
// Crossing is not checked here. It is the rule the app's own board generator
// keeps, and the engine's generator test holds it there. The authored ladder is
// the web's data: what it has to match is the web file, and the checksum test
// beside this one is what holds it to that.

import 'package:flutter_test/flutter_test.dart';
import 'package:quizspace_mobile/arcade/secret_word_engine.dart';
import 'package:quizspace_mobile/arcade/secret_word_stages.dart';

void main() {
  test('every stage is a complete board whose leftovers spell its password', () {
    final problems = <String>[];
    for (final stage in secretWordStages) {
      final puzzle = puzzleFromStage(stage);
      final reason = 'stage ${stage.id} (${stage.title})';

      // Every word is a straight run whose letters match the grid.
      for (final placed in puzzle.words) {
        if (!cellsFormStraightLine(placed.cells)) {
          problems.add('$reason: ${placed.word} is not a straight run');
          continue;
        }
        for (var i = 0; i < placed.cells.length; i++) {
          final cell = placed.cells[i];
          if (puzzle.letterAt(cell.$1, cell.$2) != placed.word[i]) {
            problems.add('$reason: ${placed.word} does not match the grid at $cell');
            break;
          }
        }
      }

      // No cell in two words.
      final seen = <(int, int)>{};
      for (final placed in puzzle.words) {
        for (final cell in placed.cells) {
          if (!seen.add(cell)) problems.add('$reason: $cell is in two words');
        }
      }

      // The leftovers are the cells no word uses, and they spell the password.
      final unused = <(int, int)>[];
      for (var row = 0; row < stage.size; row++) {
        for (var column = 0; column < stage.size; column++) {
          if (!seen.contains((row, column))) unused.add((row, column));
        }
      }
      if (unused.length != puzzle.leftoverCells.length) {
        problems.add('$reason: ${unused.length} cells unused but ${puzzle.leftoverCells.length} password cells');
      }
      if (puzzle.leftoverLetters.join() != stage.password) {
        problems.add('$reason: leftovers spell ${puzzle.leftoverLetters.join()} not ${stage.password}');
      }
    }
    expect(problems, isEmpty, reason: problems.join('\n'));
  });

}
