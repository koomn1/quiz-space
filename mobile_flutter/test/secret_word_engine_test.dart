import 'package:flutter_test/flutter_test.dart';
import 'package:quizspace_mobile/arcade/secret_word_engine.dart';

void main() {
  test('every generated board is complete and consistent', () {
    for (var seed = 1; seed <= 30; seed++) {
      final puzzle = buildSecretWordPuzzle(seed: seed);

      expect(puzzle.words.length, secretWordCount, reason: 'seed $seed');
      expect(puzzle.secret.length, puzzle.secretCells.length, reason: 'seed $seed');

      final reserved = puzzle.secretCells.toSet();
      for (final placed in puzzle.words) {
        expect(placed.cells.length, placed.word.length, reason: 'seed $seed');
        expect(cellsFormStraightLine(placed.cells), isTrue, reason: 'seed $seed ${placed.word}');
        for (var i = 0; i < placed.word.length; i++) {
          final cell = placed.cells[i];
          expect(cell.$1 >= 0 && cell.$1 < secretWordSize && cell.$2 >= 0 && cell.$2 < secretWordSize, isTrue);
          expect(puzzle.letterAt(cell.$1, cell.$2), placed.word[i], reason: 'seed $seed ${placed.word}');
          expect(reserved.contains(cell), isFalse, reason: 'seed $seed ${placed.word} sits on the secret');
        }
      }

      expect(puzzle.secretInReadingOrder, puzzle.secret, reason: 'seed $seed');

      // Every cell carries a letter, and only the word cells are word cells.
      for (var row = 0; row < secretWordSize; row++) {
        for (var column = 0; column < secretWordSize; column++) {
          expect(puzzle.letters[row][column], isNotNull, reason: 'seed $seed hole at $row,$column');
          final inWord = puzzle.words.any((word) => word.cells.contains((row, column)));
          expect(puzzle.isWordCell(row, column), inWord, reason: 'seed $seed word cell at $row,$column');
          if (reserved.contains((row, column))) {
            expect(puzzle.isWordCell(row, column), isFalse, reason: 'seed $seed secret cell marked as word');
          }
        }
      }

      // Twelve different words.
      expect(puzzle.words.map((word) => word.word).toSet().length, secretWordCount, reason: 'seed $seed');
    }
  });

  test('cellsBetween walks a row, a column and a diagonal', () {
    expect(cellsBetween((0, 0), (0, 3)), [(0, 0), (0, 1), (0, 2), (0, 3)]);
    expect(cellsBetween((3, 2), (0, 2)), [(3, 2), (2, 2), (1, 2), (0, 2)]);
    expect(cellsBetween((1, 1), (3, 3)), [(1, 1), (2, 2), (3, 3)]);
    expect(cellsBetween((0, 0), (2, 3)), isNull);
  });

  test('a straight line of two letters is not a word', () {
    expect(cellsFormStraightLine([(0, 0), (0, 1)]), isFalse);
    expect(cellsFormStraightLine([(0, 0), (0, 1), (0, 2)]), isTrue);
    expect(cellsFormStraightLine([(0, 0), (1, 1), (2, 2), (3, 3)]), isTrue);
    expect(cellsFormStraightLine([(0, 0), (1, 1), (2, 3)]), isFalse);
  });
}
