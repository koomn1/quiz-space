// «كلمة السر» — the app's word board, played by hand.
//
// The player drags a finger across a word's letters and the letters come away
// with it. No two words share a letter, so every letter on the board belongs to
// exactly one word. There is no clock: the level ends when the words are found
// and the riddle at the end is answered. The riddle only appears once every
// word is found, and its answer is spelled out of the letters the player
// collected, never typed.
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../arcade/secret_word_engine.dart';
import '../arcade/secret_word_ribbons.dart';
import '../data/quizspace_repository.dart';
import '../design/qs_plural.dart';
import '../design/qs_game_type.dart';
import '../design/qs_tokens.dart';
import '../design/qs_widgets.dart';

class SecretWordScreen extends StatefulWidget {
  const SecretWordScreen(
      {super.key, required this.repository, this.seed, this.level = 1});

  final QuizSpaceRepository repository;
  final int? seed;

  /// The level this board belongs to. It is what the star bank is asked to pay
  /// for, and what a later level starts from.
  final int level;

  @override
  State<SecretWordScreen> createState() => _SecretWordScreenState();
}

class _SecretWordScreenState extends State<SecretWordScreen> {
  late SecretWordPuzzle _puzzle;
  final Set<String> _found = {};

  /// The cells of each found word, kept in the order the words were found.
  final List<PlacedWord> _foundWords = [];
  final List<(int, int)> _selection = [];
  final List<int> _picked = [];
  (int, int)? _dragStart;
  Offset? _pointer;
  int _hints = 0;

  /// How many of the answer's slots the second hint has filled in. The player
  /// fills the rest, starting at this slot.
  int _secretLetters = 0;
  bool _riddleStage = false;
  bool _finished = false;
  bool _awarding = false;
  String? _note;
  String? _flash;
  String? _riddleFlash;

  @override
  void initState() {
    super.initState();
    _newBoard();
  }

  void _newBoard() {
    setState(() {
      _puzzle = buildSecretWordPuzzle(seed: widget.seed);
      _found.clear();
      _foundWords.clear();
      _selection.clear();
      _picked.clear();
      _dragStart = null;
      _pointer = null;
      _hints = 0;
      _secretLetters = 0;
      _wrongTries = 0;
      _riddleStage = false;
      _finished = false;
      _note = null;
      _flash = null;
      _riddleFlash = null;
    });
  }

  /// Both hints cost the same: twenty points and a star. A revealed letter of
  /// the secret is worth more to the player, which is why it exists, not why it
  /// would cost more.
  static const int hintScorePenalty = 20;

  /// A wrong password try is a penalty too, and never ends the stage.
  int _wrongTries = 0;

  /// A penalty is a hint used or a wrong password try: none is three stars, one
  /// is two, two or more is one.
  int get _penalties => _hints + _secretLetters + _wrongTries;

  int get _starsForBoard {
    if (_penalties == 0) return 3;
    if (_penalties == 1) return 2;
    return 1;
  }

  /// The level's score: 25 a word, 150 for the answer, 20 off a hint.
  int get _boardScore {
    final base = _foundWords.length * 25;
    final answerBonus = _finished ? 150 : 0;
    final hintPenalty = (_hints + _secretLetters) * hintScorePenalty;
    final total = base + answerBonus - hintPenalty;
    return total < 0 ? 0 : total;
  }

  /// The letters the answer is spelled from: the cells the words did not use,
  /// which is the answer's own letters plus a few decoys, exactly as the grid
  /// shows them once every word is crossed out.
  List<String> _bank = [];

  List<String> get _letterBank => _bank;

  /// The answer as it stands: the letters the second hint revealed, then the
  /// ones the player picked.
  String get _pickedWord =>
      _puzzle.answer.substring(0, _secretLetters) +
      _picked.map((index) => _letterBank[index]).join();

  bool get _canRevealSecretLetter =>
      !_finished && _riddleStage && _secretLetters < _puzzle.answer.length - 1;

  void _revealSecretLetter() {
    if (!_canRevealSecretLetter) return;
    setState(() {
      _secretLetters += 1;
      _riddleFlash = null;
    });
  }

  /// One colour per found word, so a crossed-out word reads as one thing, the
  /// way the web draws it.

  Future<void> _finish() async {
    if (_finished) return;
    setState(() {
      _finished = true;
      _awarding = true;
    });
    try {
      // The play and its payout are one row the database writes, and it answers
      // with the coins, the XP and the stars, so the app counts none of them.
      final play = await widget.repository
          .claimMiniGamePlay(game: 'secret_word', score: _boardScore);
      if (!mounted) return;
      final award = await widget.repository.awardGameStars(
        game: 'secret_word',
        level: widget.level,
        stars: _starsForBoard,
      );
      if (!mounted) return;
      final awarded = (award['stars_awarded'] as num?)?.toInt() ?? 0;
      final total = (award['total_stars'] as num?)?.toInt() ?? 0;
      setState(() {
        if (!play.ok) {
          _note = play.refusalNote ?? 'الجولة ماتسجلتش.';
        } else if (awarded > 0) {
          _note =
              '+${play.coinsAwarded} ${arabicCoins(play.coinsAwarded)} '
              'و+${play.xpAwarded} ${arabicXp(play.xpAwarded)}، '
              'و$awarded ${arabicStars(awarded)}. '
              'رصيدك $total ${arabicStars(total)}.';
        } else {
          _note = '+${play.coinsAwarded} ${arabicCoins(play.coinsAwarded)} '
              'و+${play.xpAwarded} ${arabicXp(play.xpAwarded)}.';
        }
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _note =
            error is MobileSessionException && error.message.trim().isNotEmpty
                ? error.message
                : 'تعذر تسجيل الجولة دلوقتي.';
      });
    } finally {
      if (mounted) setState(() => _awarding = false);
    }
  }

  // ---- the drag ----------------------------------------------------------

  /// The cell under a point on the board, snapping to the nearest letter so a
  /// finger that lands between two letters still picks one.
  (int, int) _cellAt(Offset point, double size, double gap) {
    final pitch = size + gap;
    final column = (point.dx / pitch).floor().clamp(0, _puzzle.columns - 1);
    final row = (point.dy / pitch).floor().clamp(0, _puzzle.rows - 1);
    return (row, column);
  }

  void _onDragStart(Offset point, double size, double gap) {
    if (_riddleStage || _finished) return;
    final cell = _cellAt(point, size, gap);
    if (!_puzzle.isWordCell(cell.$1, cell.$2)) return;
    HapticFeedback.selectionClick();
    setState(() {
      _dragStart = cell;
      _pointer = point;
      _selection
        ..clear()
        ..add(cell);
      _flash = null;
    });
  }

  void _onDragUpdate(Offset point, double size, double gap) {
    final start = _dragStart;
    if (start == null) return;
    final cell = _cellAt(point, size, gap);
    final path = cellsBetween(start, cell);
    setState(() {
      _pointer = point;
      // A finger that wanders off the line keeps the last straight run it drew
      // instead of flickering the selection away.
      if (path != null && path.length >= 2) {
        if (_selection.length != path.length ||
            !_selection.every((c) => path.contains(c))) {
          HapticFeedback.selectionClick();
        }
        _selection
          ..clear()
          ..addAll(path);
      }
    });
  }

  void _onDragEnd() {
    if (_dragStart == null) return;
    final path = [..._selection];
    setState(() {
      _dragStart = null;
      _pointer = null;
    });
    if (path.length < 3) {
      setState(() => _selection.clear());
      return;
    }
    // Both sides are normalised, so a haa and a taa marbuta, or an alef with a
    // hamza and a bare alef, can never stop a word being found.
    final word = normaliseArabicWord(
        path.map((cell) => _puzzle.letterAt(cell.$1, cell.$2)).join());
    final reversed = word.split('').reversed.join();
    PlacedWord? match;
    for (final placed in _puzzle.words) {
      if (_found.contains(placed.word)) continue;
      final candidate = normaliseArabicWord(placed.word);
      if (candidate == word || candidate == reversed) {
        match = placed;
        break;
      }
    }
    if (match == null) {
      setState(() {
        _selection.clear();
        _flash = 'دي مش كلمة من كلمات اللوحة.';
      });
      return;
    }
    final found = match;
    HapticFeedback.mediumImpact();
    setState(() {
      _found.add(found.word);
      _foundWords.add(found);
      _selection.clear();
      _flash = null;
    });
    if (_found.length == _puzzle.words.length) {
      setState(() {
        _riddleStage = true;
        _bank = [..._puzzle.leftoverLetters];
        _picked.clear();
        _riddleFlash = null;
      });
    }
  }

  // ---- the riddle --------------------------------------------------------

  void _pickLetter(int index) {
    if (_finished) return;
    if (_picked.contains(index)) return;
    if (_picked.length >= _puzzle.answer.length) return;
    HapticFeedback.selectionClick();
    setState(() {
      _picked.add(index);
      _riddleFlash = null;
    });
  }

  void _undoPick() {
    if (_picked.isEmpty) return;
    setState(() => _picked.removeLast());
  }

  void _checkAnswer() {
    if (_picked.length < _puzzle.answer.length - _secretLetters) {
      setState(() => _riddleFlash = 'لسه فيه حروف ناقصة.');
      return;
    }
    if (_pickedWord == _puzzle.answer) {
      _finish();
      return;
    }
    setState(() {
      // A wrong try costs a star and clears the row; the stage goes on.
      _wrongTries += 1;
      _riddleFlash = 'الحروف دي مش بتكوّن الكلمة. جرّب تاني.';
      _picked.clear();
    });
  }

  void _hint() {
    if (_finished || _riddleStage) return;
    final remaining =
        _puzzle.words.where((placed) => !_found.contains(placed.word)).toList();
    if (remaining.isEmpty) return;
    final pick = remaining.first;
    setState(() {
      _hints += 1;
      _flash =
          'الكلمة دي بتبدأ من (${pick.cells.first.$1 + 1}، ${pick.cells.first.$2 + 1}) '
          'وفيها ${pick.cells.length} ${arabicLetters(pick.cells.length)}.';
    });
  }

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    // The board is deliberately outside any scroll view: a finger dragged
    // across the letters must never be read as a scroll of the page.
    return Padding(
      padding:
          const EdgeInsets.fromLTRB(QsSpace.page, QsSpace.lg, QsSpace.page, 0),
      child: Column(
        children: [
          Row(
            children: [
              QsIconTile(icon: Icons.key_rounded, tone: t.primary),
              const SizedBox(width: QsSpace.sm),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('كلمة السر', style: GameType.heading(t)),
                    Text(
                      _riddleStage
                          ? 'لقيت كل الكلمات. الفزورة ظهرت: اختار الحروف اللي تكوّن كلمة السر.'
                          : 'اسحب صباعك على حروف الكلمة عشان تلاقيها. مفيش حرف بيتشارك بين كلمتين.',
                      style: GameType.body(t, size: 12.5, color: t.muted),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: QsSpace.md),
          Row(
            children: [
              Expanded(
                  child: QsStatCard(
                      value: '${_foundWords.length}/${_puzzle.words.length}',
                      label: 'كلمة لقيتها',
                      icon: Icons.search_rounded,
                      tone: t.primary)),
              const SizedBox(width: QsSpace.sm),
              Expanded(
                  child: QsStatCard(
                      value: '${_finished ? _starsForBoard : 0}',
                      label: 'نجوم الجولة',
                      icon: Icons.star_rounded,
                      tone: t.gold)),
            ],
          ),
          const SizedBox(height: QsSpace.md),
          // The board stays on screen at the riddle, smaller: the leftover
          // cells outlined on it are the pool below, and the two have to be
          // seen together for that to read.
          Center(
            child: _Board(
              key: const Key('secret-word-board'),
              puzzle: _puzzle,
              foundRibbons: {
                for (var i = 0; i < _foundWords.length; i++)
                  for (final cell in _foundWords[i].cells)
                    cell: ribbonFor(i),
              },
              leftovers: _riddleStage || _found.length == _puzzle.words.length
                  ? {for (final cell in _puzzle.leftoverCells) cell}
                  : const <(int, int)>{},
              leftoversShown: _found.length == _puzzle.words.length,
              selection: _selection,
              pointer: _pointer,
              onDragStart: _onDragStart,
              onDragUpdate: _onDragUpdate,
              onDragEnd: _onDragEnd,
              scale: _riddleStage ? .72 : 1,
            ),
          ),
          Expanded(
            child: ListView(
              padding:
                  const EdgeInsets.only(top: QsSpace.md, bottom: QsSpace.xl),
              children: [
                if (!_riddleStage) ...[
                  if (_flash != null) ...[
                    Text(_flash!,
                        style: QsType.micro(t).copyWith(color: t.coral)),
                    const SizedBox(height: QsSpace.sm),
                  ],
                  Wrap(
                    spacing: QsSpace.xs,
                    runSpacing: QsSpace.xs,
                    children: [
                      for (final placed in _puzzle.words)
                        QsPill(
                          label: placed.word,
                          tone: _found.contains(placed.word)
                              ? QsPillTone.teal
                              : QsPillTone.neutral,
                          filled: _found.contains(placed.word),
                        ),
                    ],
                  ),
                  const SizedBox(height: QsSpace.md),
                  Row(
                    children: [
                      Expanded(
                          child: QsGhostButton(
                              label: 'كشف كلمة',
                              icon: Icons.lightbulb_outline_rounded,
                              onPressed: _hint)),
                      const SizedBox(width: QsSpace.sm),
                      Expanded(
                          child: QsGhostButton(
                              label: 'لوحة جديدة',
                              icon: Icons.refresh_rounded,
                              onPressed: _newBoard)),
                    ],
                  ),
                ] else ...[
                  _RiddleCard(
                    revealed: _secretLetters,
                    canRevealSecret: _canRevealSecretLetter,
                    onRevealSecret: _revealSecretLetter,
                    puzzle: _puzzle,
                    bank: _letterBank,
                    picked: _picked,
                    finished: _finished,
                    flash: _riddleFlash,
                    onPick: _pickLetter,
                    onUndo: _undoPick,
                    onClear: () => setState(() => _picked.clear()),
                    onCheck: _checkAnswer,
                  ),
                  if (_finished) ...[
                    const SizedBox(height: QsSpace.md),
                    QsCard(
                      padding: const EdgeInsets.all(QsSpace.md),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('كلمة السر: ${_puzzle.answer}',
                              style: QsType.cardTitle(t)),
                          const SizedBox(height: 4),
                          Text(_awarding ? 'بنسجّل نجومك…' : (_note ?? ''),
                              style: QsType.small(t)),
                        ],
                      ),
                    ),
                    const SizedBox(height: QsSpace.md),
                    QsGhostButton(
                        label: 'لوحة جديدة',
                        icon: Icons.refresh_rounded,
                        onPressed: _newBoard),
                  ],
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// The grid, and the drag that pulls letters off it.
class _Board extends StatelessWidget {
  const _Board({
    super.key,
    required this.puzzle,
    required this.foundRibbons,
    required this.leftovers,
    required this.leftoversShown,
    required this.selection,
    required this.pointer,
    required this.onDragStart,
    required this.onDragUpdate,
    required this.onDragEnd,
    this.scale = 1,
  });

  final SecretWordPuzzle puzzle;
  final Map<(int, int), RibbonColour> foundRibbons;
  final Set<(int, int)> leftovers;
  final bool leftoversShown;
  final List<(int, int)> selection;
  final Offset? pointer;
  final void Function(Offset point, double size, double gap) onDragStart;
  final void Function(Offset point, double size, double gap) onDragUpdate;
  final VoidCallback onDragEnd;

  /// Below 1 the board draws smaller than the width it is given, so the riddle
  /// can sit under it without the two scrolling apart.
  final double scale;

  static const double _gap = 6;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return LayoutBuilder(
      builder: (context, constraints) {
        final width = constraints.maxWidth * scale;
        final size = (width - _gap * (puzzle.columns - 1)) / puzzle.columns;
        final height = size * puzzle.rows + _gap * (puzzle.rows - 1);
        return GestureDetector(
          behavior: HitTestBehavior.opaque,
          onPanStart: (details) =>
              onDragStart(details.localPosition, size, _gap),
          onPanUpdate: (details) =>
              onDragUpdate(details.localPosition, size, _gap),
          onPanEnd: (_) => onDragEnd(),
          onPanCancel: onDragEnd,
          // The board is a spatial grid, not a line of text: it is laid out
          // left to right whatever the page direction, so the cell under a
          // finger, the cell the trail is drawn over and the cell the letter
          // belongs to are the same cell.
          child: Directionality(
            textDirection: TextDirection.ltr,
            child: SizedBox(
              width: width,
              height: height,
              child: Stack(
                children: [
                  // Three layers, in this order on purpose: the plates the
                  // letters sit on, then the trail the finger draws, then the
                  // letters themselves. The line therefore runs over the plates
                  // and under the letters, so the connection is the first thing
                  // the eye catches and no letter is ever covered by it.
                  Column(
                    children: [
                      for (var row = 0; row < puzzle.rows; row++)
                        Padding(
                          padding: EdgeInsets.only(
                              bottom: row == puzzle.rows - 1 ? 0 : _gap),
                          child: Row(
                            children: [
                              for (var column = 0;
                                  column < puzzle.columns;
                                  column++) ...[
                                if (column > 0) const SizedBox(width: _gap),
                                _CellPlate(
                                  size: size,
                                  lifted: selection.contains((row, column)),
                                  foundRibbon: foundRibbons[(row, column)],
                                  leftover: leftoversShown &&
                                      leftovers.contains((row, column)),
                                ),
                              ],
                            ],
                          ),
                        ),
                    ],
                  ),
                  Positioned.fill(
                    child: IgnorePointer(
                      child: CustomPaint(
                        painter: _TrailPainter(
                          cells: selection,
                          size: size,
                          gap: _gap,
                          color: t.primary,
                        ),
                      ),
                    ),
                  ),
                  Positioned.fill(
                    child: IgnorePointer(
                      child: Column(
                        children: [
                          for (var row = 0; row < puzzle.rows; row++)
                            Padding(
                              padding: EdgeInsets.only(
                                  bottom: row == puzzle.rows - 1 ? 0 : _gap),
                              child: Row(
                                children: [
                                  for (var column = 0;
                                      column < puzzle.columns;
                                      column++) ...[
                                    if (column > 0) const SizedBox(width: _gap),
                                    _CellLetter(
                                      size: size,
                                      letter: puzzle.letterAt(row, column),
                                      lifted: selection.contains((row, column)),
                                    ),
                                  ],
                                ],
                              ),
                            ),
                        ],
                      ),
                    ),
                  ),
                  if (pointer != null && selection.length > 1)
                    Positioned(
                      left: (pointer!.dx - 22)
                          .clamp(0.0, constraints.maxWidth - 44),
                      top: (pointer!.dy - 84).clamp(0.0, height - 34),
                      child: _PulledLetters(
                        letters: selection
                            .map((cell) => puzzle.letterAt(cell.$1, cell.$2))
                            .join(),
                      ),
                    ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }
}

class _TrailPainter extends CustomPainter {
  const _TrailPainter(
      {required this.cells,
      required this.size,
      required this.gap,
      required this.color});

  final List<(int, int)> cells;
  final double size;
  final double gap;
  final Color color;

  @override
  void paint(Canvas canvas, Size canvasSize) {
    if (cells.isEmpty) return;
    final pitch = size + gap;
    final points = [
      for (final cell in cells)
        Offset(cell.$2 * pitch + size / 2, cell.$1 * pitch + size / 2),
    ];
    // The connection is the point: a wide soft band under a solid line, so the
    // letters read as tied together at a glance rather than merely lit.
    final band = Paint()
      ..color = color.withValues(alpha: .22)
      ..strokeWidth = size * .92
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round
      ..style = PaintingStyle.stroke;
    final line = Paint()
      ..color = color.withValues(alpha: .85)
      ..strokeWidth = size * .30
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round
      ..style = PaintingStyle.stroke;
    if (points.length == 1) {
      canvas.drawCircle(points.first, size * .46,
          Paint()..color = color.withValues(alpha: .22));
      canvas.drawCircle(points.first, size * .15,
          Paint()..color = color.withValues(alpha: .85));
      return;
    }
    final path = Path()..moveTo(points.first.dx, points.first.dy);
    for (final point in points.skip(1)) {
      path.lineTo(point.dx, point.dy);
    }
    canvas.drawPath(path, band);
    canvas.drawPath(path, line);
  }

  @override
  bool shouldRepaint(_TrailPainter old) =>
      old.cells.length != cells.length ||
      old.color != color ||
      old.size != size;
}

/// The letters the finger has pulled so far, riding just above it.
class _PulledLetters extends StatelessWidget {
  const _PulledLetters({required this.letters});

  final String letters;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return IgnorePointer(
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
        decoration: BoxDecoration(
          color: t.primary,
          borderRadius: BorderRadius.circular(QsRadius.tile),
          boxShadow: [
            BoxShadow(
                color: t.primary.withValues(alpha: .35),
                blurRadius: 12,
                offset: const Offset(0, 4))
          ],
        ),
        child: Text(
          letters,
          style: QsType.body(t).copyWith(
              color: Colors.white,
              fontWeight: FontWeight.w800,
              letterSpacing: 1.5),
        ),
      ),
    );
  }
}

class _CellPlate extends StatelessWidget {
  const _CellPlate(
      {required this.size,
      required this.lifted,
      required this.foundRibbon,
      required this.leftover});

  final double size;
  final bool lifted;
  final RibbonColour? foundRibbon;

  /// A cell no word uses, once every word is found: the letters the answer is
  /// worked out of, outlined so the leftovers read as one set on the board.
  final bool leftover;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return AnimatedScale(
      duration: const Duration(milliseconds: 110),
      curve: QsMotion.easeOutExpo,
      scale: lifted ? 1.06 : 1,
      // Not an AnimatedContainer: the plate size changes when the board shrinks
      // for the riddle, and animating width through that change overflows the
      // row for a frame. The lift is animated by the scale above instead.
      child: Container(
        width: size,
        height: size,
        decoration: BoxDecoration(
          color: lifted
              ? t.primary
              : (foundRibbon?.chipFor(t.isDark) ??
                  (leftover ? t.canvas : t.surface)),
          borderRadius: BorderRadius.circular(QsRadius.tile / 2),
          border: Border.all(
            color: foundRibbon?.borderFor(t.isDark) ?? (leftover ? t.text : t.border),
            width: leftover && foundRibbon == null ? 2 : 1,
          ),
          boxShadow: lifted
              ? [
                  BoxShadow(
                      color: t.primary.withValues(alpha: .35),
                      blurRadius: 10,
                      offset: const Offset(0, 3))
                ]
              : null,
        ),
      ),
    );
  }
}

/// The letter, drawn above the trail so the line never covers it.
class _CellLetter extends StatelessWidget {
  const _CellLetter(
      {required this.size, required this.letter, required this.lifted});

  final double size;
  final String letter;
  final bool lifted;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return SizedBox(
      width: size,
      height: size,
      child: Center(
        child: Text(
          letter,
          style: QsType.body(t).copyWith(
            fontWeight: FontWeight.w800,
            color: lifted ? Colors.white : t.text,
          ),
        ),
      ),
    );
  }
}

/// The riddle, the letters the player collected, and the slots the answer goes
/// into. Only shown once every word on the board is found.
class _RiddleCard extends StatelessWidget {
  const _RiddleCard({
    required this.puzzle,
    required this.bank,
    required this.picked,
    required this.finished,
    required this.flash,
    required this.onPick,
    required this.onUndo,
    required this.onClear,
    required this.onCheck,
    required this.revealed,
    required this.canRevealSecret,
    required this.onRevealSecret,
  });

  final SecretWordPuzzle puzzle;
  final List<String> bank;
  final List<int> picked;
  final bool finished;
  final String? flash;
  final ValueChanged<int> onPick;
  final VoidCallback onUndo;
  final VoidCallback onClear;
  final VoidCallback onCheck;
  final bool canRevealSecret;
  final VoidCallback onRevealSecret;

  /// How many slots the second hint has already filled. Those slots show the
  /// answer's own letters and are not the player's to change.
  final int revealed;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final answer = puzzle.answer;
    return QsCard(
      padding: const EdgeInsets.all(QsSpace.md),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              QsIconTile(icon: Icons.help_rounded, tone: t.gold),
              const SizedBox(width: QsSpace.sm),
              Expanded(child: Text('الفزورة', style: GameType.heading(t, size: 18))),
            ],
          ),
          const SizedBox(height: QsSpace.sm),
          Text(puzzle.riddle.question, style: QsType.small(t)),
          const SizedBox(height: QsSpace.md),
          // The answer, letter by letter, filled as the player picks.
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              for (var i = 0; i < answer.length; i++) ...[
                if (i > 0) const SizedBox(width: 6),
                Container(
                  width: 34,
                  height: 40,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: i < revealed
                        ? t.gold.withValues(alpha: .18)
                        : (i - revealed < picked.length
                            ? t.primary.withValues(alpha: .16)
                            : t.surfaceStrong),
                    borderRadius: BorderRadius.circular(QsRadius.tile / 2),
                    border: Border.all(
                        color: i < revealed
                            ? t.gold
                            : (i - revealed < picked.length ? t.primary : t.border)),
                  ),
                  child: Text(
                    i < revealed
                        ? answer[i]
                        : (i - revealed < picked.length ? bank[picked[i - revealed]] : ''),
                    style: GameType.number(t, size: 17, color: t.primary),
                  ),
                ),
              ],
            ],
          ),
          const SizedBox(height: QsSpace.md),
          Text('الحروف اللي فضلت على اللوحة', style: GameType.label(t, size: 12.5, color: t.muted)),
          const SizedBox(height: QsSpace.xs),
          // Five to a row, then the rest, the way the reference lays the nine
          // letters out: the pool is the leftovers in the order they read on
          // the board, not a bag of tiles.
          Center(
            child: Directionality(
              // The board is laid out left to right, so the pool is too: the
              // first tile is the first leftover cell, not the last one. Read
              // against the board, the letters go in the same order.
              textDirection: TextDirection.ltr,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  for (var start = 0; start < bank.length; start += 5)
                    Padding(
                      padding: EdgeInsets.only(
                          bottom: start + 5 < bank.length ? 6 : 0),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          for (var i = start;
                              i <
                                  (start + 5 < bank.length
                                      ? start + 5
                                      : bank.length);
                              i++) ...[
                            if (i > start) const SizedBox(width: 6),
                            _LetterTile(
                              key: ValueKey('bank-$i'),
                              letter: bank[i],
                              used: picked.contains(i),
                              onTap: finished ? null : () => onPick(i),
                            ),
                          ],
                        ],
                      ),
                    ),
                ],
              ),
            ),
          ),
          if (flash != null) ...[
            const SizedBox(height: QsSpace.sm),
            Text(flash!, style: QsType.micro(t).copyWith(color: t.coral)),
          ],
          if (canRevealSecret) ...[
            const SizedBox(height: QsSpace.sm),
            SizedBox(
              width: double.infinity,
              child: QsGhostButton(
                key: const ValueKey('reveal-secret-letter'),
                label: 'كشف حرف من السر',
                icon: Icons.key_rounded,
                onPressed: onRevealSecret,
              ),
            ),
          ],
          const SizedBox(height: QsSpace.md),
          Row(
            children: [
              Expanded(
                  child: QsGhostButton(
                      label: 'امسح حرف',
                      icon: Icons.backspace_outlined,
                      onPressed: finished ? null : onUndo)),
              const SizedBox(width: QsSpace.sm),
              Expanded(
                  child: QsGhostButton(
                      label: 'امسح الكل',
                      icon: Icons.clear_rounded,
                      onPressed: finished ? null : onClear)),
            ],
          ),
          const SizedBox(height: QsSpace.sm),
          QsPrimaryButton(
            label: 'تحقق من كلمة السر',
            icon: Icons.check_rounded,
            onPressed: finished ? null : onCheck,
          ),
        ],
      ),
    );
  }
}

class _LetterTile extends StatelessWidget {
  const _LetterTile(
      {super.key,
      required this.letter,
      required this.used,
      required this.onTap});

  final String letter;
  final bool used;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return GestureDetector(
      onTap: used ? null : onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 140),
        width: 34,
        height: 38,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: used ? t.surfaceStrong : t.surface,
          borderRadius: BorderRadius.circular(QsRadius.tile / 2),
          border: Border.all(
              color: used ? t.border : t.primary.withValues(alpha: .45)),
        ),
        child: Text(
          letter,
          style: QsType.body(t).copyWith(
            fontWeight: FontWeight.w800,
            color: used ? t.muted.withValues(alpha: .4) : t.text,
          ),
        ),
      ),
    );
  }
}
