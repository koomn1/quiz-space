// «كلمة السر» — the web's SecretWordGame on the app tokens. Twelve words are
// hidden in a 7×7 grid in all eight directions; tap the first letter and the
// last one to claim a word, and when all twelve are found the cells no word
// used spell the secret. Three stars for a clean board, two with one hint, one
// with more, which is what the database pays for a cleared level.
import 'dart:async';

import 'package:flutter/material.dart';

import '../arcade/speed_score.dart';
import '../arcade/secret_word_engine.dart';
import '../data/quizspace_repository.dart';
import '../models/reward_models.dart';
import '../design/qs_motion.dart';
import '../design/qs_tokens.dart';
import '../design/qs_widgets.dart';

/// The clock a level runs against, the same two minutes the web gives.
const int secretWordLevelSeconds = 120;

class SecretWordScreen extends StatefulWidget {
  const SecretWordScreen({super.key, required this.repository, this.seed});

  final QuizSpaceRepository repository;
  final int? seed;

  @override
  State<SecretWordScreen> createState() => _SecretWordScreenState();
}

class _SecretWordScreenState extends State<SecretWordScreen> {
  late SecretWordPuzzle _puzzle;
  final Set<String> _found = {};
  final Set<(int, int)> _foundCells = {};
  (int, int)? _start;
  final List<(int, int)> _selection = [];
  int _hints = 0;
  int _secondsLeft = secretWordLevelSeconds;
  Timer? _clock;
  bool _finished = false;
  bool _awarding = false;
  String? _note;
  String? _flash;

  @override
  void initState() {
    super.initState();
    _newBoard();
    _startClock();
  }

  @override
  void dispose() {
    _clock?.cancel();
    super.dispose();
  }

  void _startClock() {
    _clock?.cancel();
    _clock = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (!mounted) return;
      if (_secondsLeft <= 1) {
        timer.cancel();
        setState(() {
          _secondsLeft = 0;
          _finished = true;
          _note = 'الوقت خلص قبل ما تكمّل. مفيش نجوم المرة دي.';
          _flash = null;
        });
        return;
      }
      setState(() => _secondsLeft -= 1);
    });
  }

  void _newBoard() {
    _startClock();
    setState(() {
      _secondsLeft = secretWordLevelSeconds;
      _puzzle = buildSecretWordPuzzle(seed: widget.seed);
      _found.clear();
      _foundCells.clear();
      _start = null;
      _selection.clear();
      _hints = 0;
      _finished = false;
      _note = null;
      _flash = null;
    });
  }

  SpeedTier get _tier => speedTierFor(secretWordLevelSeconds - _secondsLeft, secretWordLevelSeconds);

  int get _starsForBoard => speedStars(_tier, hintsUsed: _hints);

  /// The level's score, the same rule as the web's scoreSecretWordLevel: 25 a
  /// word, 2 a second left, 150 for the secret, 20 off a hint.
  int get _boardScore {
    final base = _found.length * 25;
    final timeBonus = (_secondsLeft < 0 ? 0 : _secondsLeft) * 2;
    final secretBonus = _found.length == _puzzle.words.length ? 150 : 0;
    final hintPenalty = _hints * 20;
    final total = base + timeBonus + secretBonus - hintPenalty;
    return total < 0 ? 0 : total;
  }

  String get _clockLabel {
    final minutes = (_secondsLeft ~/ 60).toString().padLeft(2, '0');
    final seconds = (_secondsLeft % 60).toString().padLeft(2, '0');
    return '$minutes:$seconds';
  }

  Future<void> _finish() async {
    if (_finished) return;
    _clock?.cancel();
    setState(() => _finished = true);
    setState(() => _awarding = true);
    try {
      // The play and its payout are one row the database writes. It answers
      // with the coins and XP it paid, and with the stars for this play of the
      // day, so the app never counts either itself.
      final play = await widget.repository.claimMiniGamePlay(game: 'secret_word', score: _boardScore);
      if (!mounted) return;
      final playsToday = play.allowance == null
          ? 1
          : (play.allowance!.maxDailyPlays - play.allowance!.remainingPlays).clamp(1, 1 << 30);
      final award = await widget.repository.awardGameStars(
        game: 'secret_word',
        level: playsToday,
        stars: _starsForBoard,
      );
      if (!mounted) return;
      final awarded = (award['stars_awarded'] as num?)?.toInt() ?? 0;
      final total = (award['total_stars'] as num?)?.toInt() ?? 0;
      final secret = _puzzle.secretInReadingOrder;
      setState(() {
        if (!play.ok) {
          _note = 'كلمة السر: $secret. ${play.refusalNote ?? 'الجولة ماتسجلتش.'}';
        } else if (awarded > 0) {
          _note = 'كلمة السر: $secret. +${play.coinsAwarded} عملة و+${play.xpAwarded} خبرة، و$awarded نجمة. رصيدك $total نجمة.';
        } else {
          _note = 'كلمة السر: $secret. +${play.coinsAwarded} عملة و+${play.xpAwarded} خبرة.';
        }
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _note = error is MobileSessionException && error.message.trim().isNotEmpty
            ? error.message
            : 'تعذر تسجيل الجولة دلوقتي.';
      });
    } finally {
      if (mounted) setState(() => _awarding = false);
    }
  }

  void _tapCell(int row, int column) {
    if (_finished) return;
    final cell = (row, column);
    if (!_puzzle.isWordCell(row, column)) {
      setState(() => _flash = 'الخلية دي مش جزء من أي كلمة.');
      return;
    }
    if (_start == null || _selection.length > 1) {
      setState(() {
        _start = cell;
        _selection
          ..clear()
          ..add(cell);
        _flash = null;
      });
      return;
    }
    final path = cellsBetween(_start!, cell);
    if (path == null || path.length < 3) {
      setState(() {
        _start = cell;
        _selection
          ..clear()
          ..add(cell);
        _flash = null;
      });
      return;
    }
    final word = path.map((c) => _puzzle.letterAt(c.$1, c.$2)).join();
    final reversed = word.split('').reversed.join();
    final match = _puzzle.words.firstWhere(
      (placed) => !_found.contains(placed.word) && (placed.word == word || placed.word == reversed),
      orElse: () => const PlacedWord(word: '', cells: []),
    );
    if (match.word.isEmpty) {
      setState(() {
        _selection
          ..clear()
          ..addAll(path);
        _flash = 'مش كلمة من الكلمات المخبّية.';
        _start = null;
      });
      return;
    }
    setState(() {
      _found.add(match.word);
      _foundCells.addAll(match.cells);
      _selection.clear();
      _start = null;
      _flash = null;
    });
    if (_found.length == _puzzle.words.length) _finish();
  }

  void _hint() {
    if (_finished) return;
    final remaining = _puzzle.words.where((placed) => !_found.contains(placed.word)).toList();
    if (remaining.isEmpty) return;
    final pick = remaining.first;
    setState(() {
      _hints += 1;
      _flash = 'الكلمة دي بتبدأ من (${pick.cells.first.$1 + 1}، ${pick.cells.first.$2 + 1}) في اتجاه ${pick.cells.length} حروف.';
    });
  }

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final remaining = _puzzle.words.where((placed) => !_found.contains(placed.word)).length;
    return ListView(
      padding: const EdgeInsets.fromLTRB(QsSpace.page, QsSpace.lg, QsSpace.page, QsSpace.xl),
      children: [
        Row(
          children: [
            QsIconTile(icon: Icons.key_rounded, tone: t.primary),
            const SizedBox(width: QsSpace.sm),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('كلمة السر', style: QsType.cardTitle(t)),
                  Text(
                    'دوّر على ١٢ كلمة مخبّية في كل الاتجاهات. الحروف اللي مش في أي كلمة بتكوّن كلمة السر.',
                    style: QsType.micro(t),
                  ),
                ],
              ),
            ),
          ],
        ),
        const SizedBox(height: QsSpace.md),
        Row(
          children: [
            Expanded(child: QsStatCard(value: '${_puzzle.words.length - remaining}', label: 'كلمة اتلقت', icon: Icons.search_rounded, tone: t.primary)),
            const SizedBox(width: QsSpace.sm),
            Expanded(child: QsStatCard(value: '$_starsForBoard', label: 'نجوم الجولة', icon: Icons.star_rounded, tone: t.gold)),
          ],
        ),
        const SizedBox(height: QsSpace.sm),
        Row(
          children: [
            QsPill(
              label: _clockLabel,
              tone: _secondsLeft <= 20 ? QsPillTone.coral : QsPillTone.neutral,
              filled: _secondsLeft <= 20,
            ),
            const SizedBox(width: QsSpace.xs),
            QsPill(label: speedSummary(_tier), tone: QsPillTone.teal, filled: true),
          ],
        ),
        const SizedBox(height: QsSpace.md),
        // One secret letter appears for each word found, the way the web
        // uncovers the answer letter by letter.
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            for (var i = 0; i < _puzzle.secret.length; i++) ...[
              if (i > 0) const SizedBox(width: 6),
              Container(
                width: 30,
                height: 34,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: i < _found.length ? t.primary.withValues(alpha: .16) : t.surfaceStrong,
                  borderRadius: BorderRadius.circular(QsRadius.tile / 2),
                ),
                child: Text(
                  i < _found.length ? _puzzle.secret[i] : '•',
                  style: QsType.cardTitle(t).copyWith(
                    color: i < _found.length ? t.primary : t.muted.withValues(alpha: .5),
                  ),
                ),
              ),
            ],
          ],
        ),
        const SizedBox(height: QsSpace.md),
        LayoutBuilder(
          builder: (context, constraints) {
            const gap = 4.0;
            final size = (constraints.maxWidth - gap * (secretWordSize - 1)) / secretWordSize;
            return Column(
              children: [
                for (var row = 0; row < secretWordSize; row++)
                  Padding(
                    padding: const EdgeInsets.only(bottom: gap),
                    child: Row(
                      children: [
                        for (var column = 0; column < secretWordSize; column++) ...[
                          if (column > 0) const SizedBox(width: gap),
                          _Cell(
                            size: size,
                            letter: _puzzle.letterAt(row, column),
                            selected: _selection.contains((row, column)),
                            found: _foundCells.contains((row, column)),
                            onTap: () => _tapCell(row, column),
                          ),
                        ],
                      ],
                    ),
                  ),
              ],
            );
          },
        ),
        if (_flash != null) ...[
          const SizedBox(height: QsSpace.sm),
          Text(_flash!, style: QsType.micro(t).copyWith(color: t.coral)),
        ],
        const SizedBox(height: QsSpace.md),
        Wrap(
          spacing: QsSpace.xs,
          runSpacing: QsSpace.xs,
          children: [
            for (final placed in _puzzle.words)
              QsPill(
                label: placed.word,
                tone: _found.contains(placed.word) ? QsPillTone.teal : QsPillTone.neutral,
                filled: _found.contains(placed.word),
              ),
          ],
        ),
        const SizedBox(height: QsSpace.md),
        Row(
          children: [
            Expanded(child: QsGhostButton(label: 'تلميح', icon: Icons.lightbulb_outline_rounded, onPressed: _finished ? null : _hint)),
            const SizedBox(width: QsSpace.sm),
            Expanded(child: QsGhostButton(label: 'لوحة جديدة', icon: Icons.refresh_rounded, onPressed: _newBoard)),
          ],
        ),
        if (_finished) ...[
          const SizedBox(height: QsSpace.md),
          QsCard(
            padding: const EdgeInsets.all(QsSpace.md),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('كلمة السر: ${_puzzle.secretInReadingOrder}', style: QsType.cardTitle(t)),
                const SizedBox(height: 4),
                Text(_awarding ? 'بنسجّل نجومك…' : (_note ?? ''), style: QsType.small(t)),
              ],
            ),
          ),
        ],
      ],
    );
  }
}

class _Cell extends StatelessWidget {
  const _Cell({
    required this.size,
    required this.letter,
    required this.selected,
    required this.found,
    required this.onTap,
  });

  final double size;
  final String letter;
  final bool selected;
  final bool found;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final empty = letter.isEmpty;
    return SizedBox(
      width: size,
      height: size,
      child: QsPressable(
        borderRadius: QsRadius.tile / 2,
        onTap: empty ? null : onTap,
        child: Container(
          decoration: BoxDecoration(
            color: selected
                ? t.primary
                : found
                    ? t.primary.withValues(alpha: .18)
                    : empty
                        ? t.canvas
                        : t.surface,
            borderRadius: BorderRadius.circular(QsRadius.tile / 2),
            border: Border.all(color: found ? t.primary : t.border),
          ),
          child: Center(
            child: Text(
              empty ? '•' : letter,
              style: QsType.body(t).copyWith(
                fontWeight: FontWeight.w800,
                color: selected ? Colors.white : (empty ? t.border : t.text),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
