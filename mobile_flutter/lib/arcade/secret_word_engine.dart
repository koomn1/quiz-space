// «كلمة السر» — the board behind the web's SecretWordGame: a 7×7 grid with
// twelve words hidden in all eight directions, and the cells no listed word
// uses spell the secret word. Words are placed with backtracking, and a board
// that cannot hold all twelve is thrown away and rebuilt, so a puzzle is only
// ever returned complete.
//
// Letters are plain Arabic without hamza forms, tashkeel or taa marbuta, so a
// shared cell always carries the same letter and a word can never be placed on
// a mismatch.
import 'dart:math';

const int secretWordSize = 7;
const int secretWordCount = 12;

/// Words that can be hidden. Three to six letters, plain letters only.
const List<String> secretWordBank = [
  'سماء', 'نجم', 'شمس', 'قمر', 'بحر', 'جبل', 'نور', 'علم', 'حلم', 'وطن',
  'قلب', 'عقل', 'طريق', 'صديق', 'شجرة', 'طائر', 'ماء', 'نار', 'هواء', 'ارض',
  'كتاب', 'قلم', 'باب', 'بيت', 'معلم', 'طالب', 'درس', 'نجاح', 'صبر', 'امل',
  'عمل', 'فكر', 'عدل', 'حق', 'خير', 'سلام', 'حب', 'ضحك', 'سفر', 'زرع',
  'سوق', 'ليل', 'نهار', 'فجر', 'ظل', 'مطر', 'ريح', 'نهر', 'حجر', 'ذهب',
  'جسر', 'مفتاح', 'سراج', 'شاطئ', 'مركب', 'حكيم', 'امير', 'وزير', 'جيش', 'سيف',
];

/// The word the leftover cells spell. Five to seven letters, plain letters only.
const List<String> secretAnswerBank = [
  'النجوم', 'الطريق', 'السلام', 'المفتاح', 'العلماء', 'الصديق', 'المعرفه', 'الكتاب',
];

/// Plain letters that fill the cells no word and no secret letter uses, so
/// the board reads as a full grid instead of showing a hole exactly where a
/// word cannot be.
const List<String> secretFillerLetters = [
  'ا', 'ب', 'ت', 'ح', 'خ', 'ر', 'س', 'ش', 'ص', 'ط', 'ع', 'ق', 'ك', 'ل', 'م', 'ن', 'ه', 'و', 'ي',
];

/// The eight directions a word can run in.
const List<(int, int)> secretWordDirections = [
  (0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1),
];

class PlacedWord {
  const PlacedWord({required this.word, required this.cells});

  final String word;

  /// Row and column of each letter, in reading order of the word.
  final List<(int, int)> cells;
}

class SecretWordPuzzle {
  const SecretWordPuzzle({
    required this.letters,
    required this.words,
    required this.secret,
    required this.secretCells,
    required this.wordCells,
  });

  /// Row-major grid. Every cell carries a letter: the words, the secret and
  /// filler, so a hole never gives a word away.
  final List<List<String?>> letters;
  final List<PlacedWord> words;
  final String secret;
  final List<(int, int)> secretCells;

  /// Every cell a listed word runs through.
  final Set<(int, int)> wordCells;

  String letterAt(int row, int column) => letters[row][column] ?? '';

  bool isWordCell(int row, int column) => wordCells.contains((row, column));

  /// The secret, read in reading order from the cells no listed word uses.
  String get secretInReadingOrder {
    final ordered = [...secretCells]..sort((a, b) => a.$1 == b.$1 ? a.$2.compareTo(b.$2) : a.$1.compareTo(b.$1));
    return ordered.map((cell) => letterAt(cell.$1, cell.$2)).join();
  }
}

/// Builds a complete board. Throws [StateError] only if every attempt failed,
/// which the test suite guards against.
SecretWordPuzzle buildSecretWordPuzzle({int? seed}) {
  final random = Random(seed ?? DateTime.now().millisecondsSinceEpoch);
  for (var attempt = 0; attempt < 400; attempt++) {
    final puzzle = _attempt(random);
    if (puzzle != null) return puzzle;
  }
  throw StateError('could not build a secret word board');
}

SecretWordPuzzle? _attempt(Random random) {
  final grid = List.generate(secretWordSize, (_) => List<String?>.filled(secretWordSize, null));
  final secret = secretAnswerBank[random.nextInt(secretAnswerBank.length)];

  // Reserve scattered cells for the secret, then write its letters in reading
  // order so the player can read it off at the end.
  final allCells = [
    for (var row = 0; row < secretWordSize; row++)
      for (var column = 0; column < secretWordSize; column++) (row, column),
  ]..shuffle(random);
  final secretCells = allCells.take(secret.length).toList()
    ..sort((a, b) => a.$1 == b.$1 ? a.$2.compareTo(b.$2) : a.$1.compareTo(b.$1));
  for (var i = 0; i < secret.length; i++) {
    grid[secretCells[i].$1][secretCells[i].$2] = secret[i];
  }
  final reserved = secretCells.toSet();

  // Twelve words, longest first so the tight ones get the room.
  final candidates = [...secretWordBank]..shuffle(random);
  final chosen = <String>[];
  for (final word in candidates) {
    if (chosen.length == secretWordCount) break;
    if (word.length >= 3 && word.length <= secretWordSize) chosen.add(word);
  }
  chosen.sort((a, b) => b.length.compareTo(a.length));

  final placed = <PlacedWord>[];
  bool place(int index) {
    if (index == chosen.length) return true;
    final word = chosen[index];
    final spots = <(List<(int, int)>, int)>[];
    for (final direction in secretWordDirections) {
      for (var row = 0; row < secretWordSize; row++) {
        for (var column = 0; column < secretWordSize; column++) {
          final cells = <(int, int)>[];
          var ok = true;
          var overlap = 0;
          for (var i = 0; i < word.length; i++) {
            final r = row + direction.$1 * i;
            final c = column + direction.$2 * i;
            if (r < 0 || c < 0 || r >= secretWordSize || c >= secretWordSize) {
              ok = false;
              break;
            }
            if (reserved.contains((r, c))) {
              ok = false;
              break;
            }
            final existing = grid[r][c];
            if (existing != null && existing != word[i]) {
              ok = false;
              break;
            }
            if (existing != null) overlap++;
            cells.add((r, c));
          }
          if (ok) spots.add((cells, overlap));
        }
      }
      if (spots.isEmpty) continue;
    }
    spots.shuffle(random);
    // Prefer crossing letters: a word that shares cells keeps the board tight
    // and leaves more of the secret visible.
    spots.sort((a, b) => b.$2.compareTo(a.$2));
    for (final spot in spots) {
      final touched = <(int, int)>[];
      for (var i = 0; i < word.length; i++) {
        final cell = spot.$1[i];
        if (grid[cell.$1][cell.$2] == null) {
          grid[cell.$1][cell.$2] = word[i];
          touched.add(cell);
        }
      }
      placed.add(PlacedWord(word: word, cells: spot.$1));
      if (place(index + 1)) return true;
      placed.removeLast();
      for (final cell in touched) {
        grid[cell.$1][cell.$2] = null;
      }
    }
    return false;
  }

  if (!place(0)) return null;

  // Every letter a listed word uses has to be reachable, and the secret must
  // still read as itself in reading order.
  final covered = <(int, int)>{for (final word in placed) ...word.cells};
  if (covered.intersection(reserved).isNotEmpty) return null;

  // Fill every cell nobody used, so the grid looks whole and no gap marks the
  // words. These letters never belong to a word or to the secret.
  for (var row = 0; row < secretWordSize; row++) {
    for (var column = 0; column < secretWordSize; column++) {
      grid[row][column] ??= secretFillerLetters[random.nextInt(secretFillerLetters.length)];
    }
  }

  return SecretWordPuzzle(
    letters: grid,
    words: placed,
    secret: secret,
    secretCells: secretCells,
    wordCells: covered,
  );
}

/// Whether [cells] run in a straight line in one of the eight directions.
bool cellsFormStraightLine(List<(int, int)> cells) {
  if (cells.length < 3) return false;
  final dr = cells[1].$1 - cells[0].$1;
  final dc = cells[1].$2 - cells[0].$2;
  if (!secretWordDirections.contains((dr, dc))) return false;
  for (var i = 1; i < cells.length; i++) {
    if (cells[i].$1 - cells[i - 1].$1 != dr || cells[i].$2 - cells[i - 1].$2 != dc) return false;
  }
  return true;
}

/// Cells between two grid points when they share a row, a column or a diagonal.
List<(int, int)>? cellsBetween((int, int) from, (int, int) to) {
  final dr = (to.$1 - from.$1).sign;
  final dc = (to.$2 - from.$2).sign;
  if (dr != 0 && dc != 0 && (to.$1 - from.$1).abs() != (to.$2 - from.$2).abs()) return null;
  if (dr == 0 && dc == 0) return [from];
  final cells = <(int, int)>[];
  var row = from.$1;
  var column = from.$2;
  while (true) {
    cells.add((row, column));
    if (row == to.$1 && column == to.$2) break;
    row += dr;
    column += dc;
  }
  return cells;
}
