// «الذاكرة الفضائية» — the web's CosmicMatchGame on the app tokens: twelve
// cards from six pairs, a 45 second clock, a combo that raises what a match is
// worth, and three stars for a cleared board. The stars go through the app's
// session function, which writes the same ledger the web writes.
import 'dart:async';

import 'package:flutter/material.dart';

import '../arcade/arcade_engine.dart';
import '../data/quizspace_repository.dart';
import '../design/qs_motion.dart';
import '../design/qs_plural.dart';
import '../design/qs_tokens.dart';
import '../design/qs_widgets.dart';

class MemoryGameScreen extends StatefulWidget {
  const MemoryGameScreen({super.key, required this.repository, this.playIndex = 1, this.seed});

  final QuizSpaceRepository repository;

  /// Which round of the day this is; the award uses it as the level, so a
  /// repeated round cannot pay twice.
  final int playIndex;
  final int? seed;

  @override
  State<MemoryGameScreen> createState() => _MemoryGameScreenState();
}

class _MemoryGameScreenState extends State<MemoryGameScreen> {
  late List<MemoryCard> _deck;
  final List<int> _faceUp = [];
  int _matched = 0;
  int _combo = 1;
  int _score = 0;
  int _secondsLeft = 45;
  bool _locked = false;
  bool _finished = false;
  bool _awarding = false;
  String? _awardNote;
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _start();
  }

  void _start() {
    _timer?.cancel();
    _deck = buildMemoryDeck(seed: widget.seed);
    _faceUp.clear();
    _matched = 0;
    _combo = 1;
    _score = 0;
    _secondsLeft = 45;
    _locked = false;
    _finished = false;
    _awardNote = null;
    _timer = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (!mounted) return;
      setState(() {
        _secondsLeft -= 1;
        if (_secondsLeft <= 0) _finish(won: false);
      });
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  Future<void> _finish({required bool won}) async {
    if (_finished) return;
    _timer?.cancel();
    setState(() {
      _finished = true;
      _locked = true;
    });
    if (!won) return;
    setState(() => _awarding = true);
    try {
      // One row records the play and pays it; the stars for this play of the day
      // are awarded at the index the database reports, not a fixed level.
      final play = await widget.repository.claimMiniGamePlay(game: 'cosmic_match', score: _score);
      if (!mounted) return;
      final playsToday = play.allowance == null
          ? widget.playIndex
          : (play.allowance!.maxDailyPlays - play.allowance!.remainingPlays).clamp(1, 1 << 30);
      final award = await widget.repository.awardGameStars(
        game: 'cosmic_match',
        level: playsToday,
        stars: arcadeStarsPerRound,
      );
      if (!mounted) return;
      final awarded = (award['stars_awarded'] as num?)?.toInt() ?? 0;
      final total = (award['total_stars'] as num?)?.toInt() ?? 0;
      setState(() {
        if (!play.ok) {
          _awardNote = play.refusalNote ?? 'الجولة ماتسجلتش.';
        } else if (awarded > 0) {
          _awardNote = '+${play.coinsAwarded} ${arabicCoins(play.coinsAwarded)} '
              'و+${play.xpAwarded} ${arabicXp(play.xpAwarded)}، '
              'و$awarded ${arabicStars(awarded)}. '
              'رصيدك $total ${arabicStars(total)}.';
        } else {
          _awardNote = '+${play.coinsAwarded} ${arabicCoins(play.coinsAwarded)} '
              'و+${play.xpAwarded} ${arabicXp(play.xpAwarded)}.';
        }
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _awardNote = error is MobileSessionException && error.message.trim().isNotEmpty
            ? error.message
            : 'تعذر تسجيل النجوم دلوقتي.';
      });
    } finally {
      if (mounted) setState(() => _awarding = false);
    }
  }

  void _tap(int index) {
    if (_locked || _finished) return;
    final card = _deck[index];
    if (card.matched || card.faceUp) return;
    setState(() {
      card.faceUp = true;
      _faceUp.add(index);
    });
    if (_faceUp.length < 2) return;

    final first = _deck[_faceUp[0]];
    final second = _deck[_faceUp[1]];
    if (first.pairId == second.pairId) {
      setState(() {
        first.matched = true;
        second.matched = true;
        _matched += 1;
        _score += matchScore(combo: _combo, secondsLeft: _secondsLeft);
        _combo += 1;
        _faceUp.clear();
      });
      if (_matched == memoryPairs.length) _finish(won: true);
      return;
    }

    setState(() => _locked = true);
    Future<void>.delayed(const Duration(milliseconds: 700), () {
      if (!mounted) return;
      setState(() {
        first.faceUp = false;
        second.faceUp = false;
        _faceUp.clear();
        _combo = 1;
        _locked = false;
      });
    });
  }

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return ListView(
      padding: const EdgeInsets.fromLTRB(QsSpace.page, QsSpace.lg, QsSpace.page, QsSpace.xl),
      children: [
        Row(
          children: [
            QsIconTile(icon: Icons.psychology_alt_rounded, tone: t.gold),
            const SizedBox(width: QsSpace.sm),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('الذاكرة الفضائية', style: QsType.cardTitle(t)),
                  Text('طابق الستة أزواج قبل ما الوقت يخلص. الكومبو بيضاعف اللي بتاخده.', style: QsType.micro(t)),
                ],
              ),
            ),
          ],
        ),
        const SizedBox(height: QsSpace.md),
        Row(
          children: [
            Expanded(child: QsStatCard(value: '$_secondsLeft', label: arabicSeconds(_secondsLeft), icon: Icons.timer_outlined, tone: t.primary)),
            const SizedBox(width: QsSpace.sm),
            Expanded(child: QsStatCard(value: '$_score', label: arabicPoints(_score), icon: Icons.bolt_rounded, tone: t.coral)),
            const SizedBox(width: QsSpace.sm),
            Expanded(child: QsStatCard(value: 'x$_combo', label: 'كومبو', icon: Icons.local_fire_department_rounded, tone: t.gold)),
          ],
        ),
        const SizedBox(height: QsSpace.md),
        LayoutBuilder(
          builder: (context, constraints) {
            const gap = QsSpace.sm;
            final width = (constraints.maxWidth - gap * 2) / 3;
            return Wrap(
              spacing: gap,
              runSpacing: gap,
              children: [
                for (var i = 0; i < _deck.length; i++)
                  SizedBox(
                    width: width,
                    height: width * 1.12,
                    child: QsEntrance(index: i % 6, child: _Card(card: _deck[i], onTap: () => _tap(i))),
                  ),
              ],
            );
          },
        ),
        if (_finished) ...[
          const SizedBox(height: QsSpace.md),
          QsCard(
            padding: const EdgeInsets.all(QsSpace.md),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(_matched == memoryPairs.length ? 'خلصت اللوحة كلها' : 'الوقت خلص', style: QsType.cardTitle(t)),
                const SizedBox(height: 4),
                Text(
                  _awarding ? 'بنسجّل نجومك…' : (_awardNote ?? 'مفيش نجوم في الجولة دي.'),
                  style: QsType.small(t),
                ),
                const SizedBox(height: QsSpace.sm),
                QsGhostButton(label: 'العّب تاني', icon: Icons.refresh_rounded, onPressed: _start),
              ],
            ),
          ),
        ],
      ],
    );
  }
}

class _Card extends StatelessWidget {
  const _Card({required this.card, required this.onTap});

  final MemoryCard card;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final open = card.faceUp || card.matched;
    return QsPressable(
      borderRadius: QsRadius.tile,
      onTap: onTap,
      child: Container(
        decoration: BoxDecoration(
          gradient: open
              ? LinearGradient(colors: [t.primary, t.primaryHover])
              : LinearGradient(colors: [t.surfaceStrong, t.surface]),
          borderRadius: BorderRadius.circular(QsRadius.tile),
          border: Border.all(color: card.matched ? t.gold : t.border),
        ),
        child: Center(
          child: open
              ? Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Icon(card.icon, size: 26, color: Colors.white),
                    const SizedBox(height: 4),
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 4),
                      child: Text(
                        card.label,
                        maxLines: 2,
                        textAlign: TextAlign.center,
                        style: QsType.micro(t).copyWith(color: Colors.white, fontWeight: FontWeight.w800),
                      ),
                    ),
                  ],
                )
              : Icon(Icons.auto_awesome_rounded, size: 22, color: t.muted),
        ),
      ),
    );
  }
}
