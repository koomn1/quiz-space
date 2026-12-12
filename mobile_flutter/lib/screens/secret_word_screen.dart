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
import '../arcade/secret_word_progress.dart';
import '../arcade/secret_word_cards.dart';
import '../arcade/secret_word_ribbons.dart';
import '../arcade/secret_word_stages.dart';
import '../data/quizspace_repository.dart';
import '../design/qs_plural.dart';
import '../design/qs_game_type.dart';
import '../design/qs_experiments.dart';
import '../design/qs_tokens.dart';
import '../design/qs_widgets.dart';

class SecretWordScreen extends StatefulWidget {
  const SecretWordScreen(
      {super.key,
      required this.repository,
      this.seed,
      this.level = 1,
      this.stageNumber});

  final QuizSpaceRepository repository;
  final int? seed;

  /// The level this board belongs to. It is what the star bank is asked to pay
  /// for, and what a later level starts from.
  final int level;

  /// Opens one stage directly, the way a link or a test does. Left null, the
  /// screen opens the stage the member's progress says comes next.
  final int? stageNumber;

  @override
  State<SecretWordScreen> createState() => _SecretWordScreenState();
}

class _SecretWordScreenState extends State<SecretWordScreen> {
  late SecretWordPuzzle _puzzle;

  /// The stage being played. The ladder is fixed, so this is the only thing
  /// that decides which board is on screen.
  late int _stage;

  /// The member's place in the ladder, as the device last knew it. The server's
  /// answer replaces it when it arrives.
  SecretWordProgress _progress = SecretWordProgress.empty;
  static const SecretWordProgressStore _progressStore = SecretWordProgressStore();
  bool _ladderOpen = false;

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
  bool _finishedOverlayClosed = false;
  bool _awarding = false;
  String? _note;
  String? _flash;
  String? _riddleFlash;

  @override
  void initState() {
    super.initState();
    _stage = widget.stageNumber ?? 1;
    _newBoard();
    _loadProgress();
  }

  /// The signed-in member's id, or nothing. Reading the current user asks
  /// Firebase, which throws when it has not been initialised yet (a harness, a
  /// test, or the first frame after a cold start): the ladder still plays from
  /// the device's copy in that case, keyed by nothing, and the server's answer
  /// fills it in later.
  String get _uid {
    try {
      return widget.repository.currentUser?.uid ?? '';
    } catch (_) {
      return '';
    }
  }

  /// Whether this screen is playing the ladder. A caller that hands in a seed is
  /// playing a generated board, which is what the tests and the harness do, and
  /// that board is not a stage: it records nothing against the ladder and asks
  /// the server for nothing.
  bool get _onLadder => widget.seed == null || widget.stageNumber != null;

  /// Reads the member's place off the device first, so the ladder opens at once,
  /// then asks the server, which is the record both the site and the app keep.
  /// The key the device's copy is kept under.
  ///
  /// On the first frame of a cold start Firebase has not been initialised yet, so
  /// the live id is empty and the copy written under the real id could not be
  /// found: the ladder opened at stage one and the header read «تم حل 0» for a
  /// member who had cleared nine stages. The account's own id is already on disk
  /// from the last profile read, so that answers while Firebase catches up.
  Future<String> _progressKey() async {
    final live = _uid;
    if (live.isNotEmpty) return live;
    try {
      final cached = await widget.repository.cachedOwnProfile();
      return cached?.id ?? '';
    } catch (_) {
      return '';
    }
  }

  Future<void> _loadProgress() async {
    if (!_onLadder) return;
    // A copy written against a board this build no longer carries is not resumed
    // onto it: the cleared stages stay, and the stage it opens is drawn from the
    // data in hand. Nothing is cleared or paid by that.
    final key = await _progressKey();
    final local = (await _progressStore.load(key)).reconciled();
    if (!mounted) return;
    setState(() {
      _progress = local;
      if (widget.stageNumber == null) {
        _openStage(local.openStage, rebuild: false);
      }
    });
    SecretWordProgress? remote;
    try {
      remote = await widget.repository.loadSecretWordProgress();
    } catch (_) {
      // The device's copy is enough to play: the server answers when it can.
      remote = null;
    }
    if (!mounted) return;
    // A fresh final, so the null check holds where the closures below read it:
    // a nullable local assigned in a try is not promoted inside a closure.
    final fromServer = remote?.reconciled();
    if (fromServer == null) return;
    setState(() {
      _progress = fromServer;
      if (widget.stageNumber == null) {
        _openStage(fromServer.openStage, rebuild: false);
      }
    });
    // Both keys, when the account has two ids: the live one and the one the
    // device knew before Firebase was ready. Whichever a later frame reads, it
    // finds the same place.
    await _progressStore.save(key, fromServer);
    final live = _uid;
    if (live.isNotEmpty && live != key) await _progressStore.save(live, fromServer);
  }

  /// Opens a stage: the board is that stage's own, and a cleared stage can be
  /// replayed without paying again.
  void _openStage(int stage, {bool rebuild = true}) {
    if (stage < 1 || stage > secretWordStageCount) return;
    _stage = stage;
    if (rebuild) {
      _newBoard();
    } else {
      _puzzle = _puzzleForStage(stage);
    }
  }

  SecretWordPuzzle _puzzleForStage(int stage) {
    if (!_onLadder) return buildSecretWordPuzzle(seed: widget.seed);
    for (final entry in secretWordStages) {
      if (entry.id == stage) return puzzleFromStage(entry);
    }
    return buildSecretWordPuzzle(seed: widget.seed);
  }

  SecretWordStage? get _stageData {
    for (final entry in secretWordStages) {
      if (entry.id == _stage) return entry;
    }
    return null;
  }

  void _newBoard() {
    setState(() {
      _puzzle = _puzzleForStage(_stage);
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
      _finishedOverlayClosed = false;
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

  /// The ribbon a word took when it was found, or null while it is still on the
  /// board: the chip in the bank wears the same colour as the line over it.
  RibbonColour? _ribbonForWord(String word) {
    for (var i = 0; i < _foundWords.length; i++) {
      if (_foundWords[i].word == word) return ribbonFor(i);
    }
    return null;
  }

  bool get _canRevealSecretLetter =>
      !_finished && _riddleStage && _secretLetters < _puzzle.answer.length - 1;

  void _revealSecretLetter() {
    if (!_canRevealSecretLetter) return;
    setState(() {
      _secretLetters += 1;
      _riddleFlash = null;
    });
  }

  /// Records the clear on the device, then tells the server. The server decides
  /// what a stage pays and refuses a stage that was not open; when it answers it
  /// replaces the local ladder with its own.
  Future<void> _recordClear(int stars) async {
    if (!_onLadder) return;
    final local = _progress.record(_stage, stars);
    if (mounted) setState(() => _progress = local);
    await _progressStore.save(_uid, local);
    SecretWordProgress? remote;
    try {
      remote = await widget.repository.clearSecretWordStage(
        stage: _stage,
        score: _boardScore,
        hintsUsed: _hints + _secretLetters,
        wrongAttempts: _wrongTries,
      );
    } catch (_) {
      // A clear that could not reach the server is still a clear on the device,
      // and the next sync replaces the local ladder with the server's.
      remote = null;
    }
    if (!mounted) return;
    final fromServer = remote;
    if (fromServer == null) return;
    setState(() => _progress = fromServer);
    await _progressStore.save(_uid, fromServer);
  }

  /// One colour per found word, so a crossed-out word reads as one thing, the
  /// way the web draws it.

  Future<void> _finish() async {
    if (_finished) return;
    setState(() {
      _finished = true;
      _awarding = true;
    });
    final stars = _starsForBoard;
    // The stage is cleared as soon as the answer is right: the ladder opens the
    // next stage whether or not the network answers, and the device keeps the
    // record until the server confirms it.
    await _recordClear(stars);
    if (!mounted) return;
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
    // The board reads right to left, so the leftmost cell on screen is the last
    // column of the stage's data. The finger's x is mirrored into that column
    // here, which keeps the data, the trail and the letters on one convention.
    final drawn = (point.dx / pitch).floor().clamp(0, _puzzle.columns - 1);
    final column = _puzzle.columns - 1 - drawn;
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

  /// The design file's page: the header card and the board card fixed, the word
  /// bank and the password card scrolling in the space under them.
  ///
  /// The board is fixed rather than scrolled with the page on purpose. The game
  /// is played by dragging a finger across it, and a vertical drag inside a
  /// scroll view belongs to the scroll: the first few pixels of a diagonal drag
  /// would scroll the page instead of drawing a word. The page still reads like
  /// the file at the top, which is what a player sees first.
  Widget _referenceBody(BuildContext context) {
    final t = context.qs;
    final stage = _stageData;
    final answer = _puzzle.answer;
    final side = _referenceBoardSide(context);
    final page = ColoredBox(
          color: SwPalette.of(context).page,
          child: Column(
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(
                    QsSpace.page, QsSpace.md, QsSpace.page, 0),
                child: SwHeaderCard(
                  title: 'كلمة السر',
                  subtitle: 'المرحلة $_stage / $secretWordStageCount'
                      ' • تم حل ${_progress.cleared.length}',
                  hintsUsed: _hints + _secretLetters,
                  clearedCount: _progress.cleared.length,
                  stageCount: secretWordStageCount,
                  onStages: () => setState(() => _ladderOpen = true),
                  onSound: () {},
                ),
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(
                    QsSpace.page, QsSpace.md, QsSpace.page, 0),
                child: SwBoardCard(
                  stageName: stage?.title ?? 'كلمة السر',
                  typeLabel: stage?.type ?? '',
                  difficulty: stage?.difficulty ?? '',
                  foundCount: _foundWords.length,
                  wordCount: _puzzle.words.length,
                  liveLabel: _flash ??
                      (_riddleStage
                          ? 'اختار الحروف اللي تحت لتكوين كلمة السر'
                          : (_selection.isEmpty
                              ? null
                              : _selection
                                  .map((cell) =>
                                      _puzzle.letterAt(cell.$1, cell.$2))
                                  .join())),
                  accent: swAccent(t),
                  board: SizedBox(
                      width: side,
                      height: side,
                      child: _boardWidget(gridLines: true)),
                ),
              ),
              Expanded(
                child: ListView(
                  padding: const EdgeInsets.fromLTRB(
                      QsSpace.page, QsSpace.md, QsSpace.page, QsSpace.xl),
                  children: [
                    if (!_riddleStage)
                      SwWordBankCard(
                        remaining:
                            _puzzle.words.length - _foundWords.length,
                        chips: [
                          for (final placed in _puzzle.words)
                            _WordChip(
                                label: placed.word,
                                ribbon: _ribbonForWord(placed.word)),
                        ],
                        accent: swAccent(t),
                        onRevealWord: _hint,
                        onRevealLetter: _revealSecretLetter,
                        canRevealLetter: _canRevealSecretLetter,
                      )
                    else
                      SwPasswordCard(
                        clue: _puzzle.riddle.question,
                        sub: '${answer.length} حروف مستنية',
                        slots: [
                          for (var i = 0; i < answer.length; i++)
                            i < _secretLetters
                                ? answer[i]
                                : (i - _secretLetters < _picked.length
                                    ? _letterBank[_picked[i - _secretLetters]]
                                    : null),
                        ],
                        hintSlots: _secretLetters,
                        tray: [
                          for (var i = 0; i < _letterBank.length; i++)
                            (
                              letter: _letterBank[i],
                              spent: _picked.contains(i),
                            ),
                        ],
                        open: true,
                        accent: swAccent(t),
                        flash: _riddleFlash,
                        finished: _finished,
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
                            Text('كلمة السر: $answer',
                                style: GameType.label(t, size: 15)
                                    .copyWith(fontWeight: FontWeight.w700)),
                            const SizedBox(height: 4),
                            Text(_awarding ? 'بنسجّل نجومك…' : (_note ?? ''),
                                style: QsType.small(t)),
                          ],
                        ),
                      ),
                      const SizedBox(height: QsSpace.md),
                      if (_progress.isUnlocked(_stage + 1) &&
                          _stage < secretWordStageCount) ...[
                        QsPrimaryButton(
                            label: 'المرحلة اللي بعدها',
                            icon: Icons.arrow_back_rounded,
                            onPressed: () => _openStage(_stage + 1)),
                        const SizedBox(height: QsSpace.sm),
                      ],
                      QsGhostButton(
                          label: 'من الأول',
                          icon: Icons.refresh_rounded,
                          onPressed: _newBoard),
                    ],
                    if (!_riddleStage) ...[
                      const SizedBox(height: QsSpace.md),
                      QsGhostButton(
                          label: 'من الأول',
                          icon: Icons.refresh_rounded,
                          onPressed: _newBoard),
                    ],
                  ],
                ),
              ),
            ],
          ),
    );
    if (_finished && !_finishedOverlayClosed) {
      final next = _stage + 1;
      final hasNext = _progress.isUnlocked(next) && next <= secretWordStageCount;
      return Stack(
        children: [
          Positioned.fill(child: page),
          Positioned.fill(
            child: _FinishedOverlay(
              stage: _stage,
              answer: answer,
              stars: _starsForBoard,
              awarding: _awarding,
              note: _note,
              hasNext: hasNext,
              onNext: hasNext ? () => _openStage(next) : null,
              onRestart: _newBoard,
              onClose: () => setState(() => _finishedOverlayClosed = true),
            ),
          ),
        ],
      );
    }
    if (!_ladderOpen) return page;
    return Stack(
      children: [
        Positioned.fill(child: page),
        _LadderSheet(
          progress: _progress,
          current: _stage,
          onOpen: (stage) => setState(() {
            _ladderOpen = false;
            _openStage(stage);
          }),
          onClose: () => setState(() => _ladderOpen = false),
        ),
      ],
    );
  }

  /// How big the board may be: the page's width less its padding, and never so
  /// tall that the two cards under it are pushed off the screen.
  double _referenceBoardSide(BuildContext context) {
    final size = MediaQuery.sizeOf(context);
    final byWidth = size.width - QsSpace.page * 2 - 30;
    final byHeight = size.height * .40;
    final side = byWidth < byHeight ? byWidth : byHeight;
    if (side > SwDesign.boardMaxSide) return SwDesign.boardMaxSide;
    return side < 200 ? 200 : side;
  }

  /// The board, with the ribbons the found words wear and the leftovers
  /// outlined once every word is off it.
  Widget _boardWidget({double scale = 1, bool gridLines = false}) {
    return Center(
      child: _Board(
        gridLines: gridLines,
        key: const Key('secret-word-board'),
        puzzle: _puzzle,
        ribbons: [
          for (var i = 0; i < _foundWords.length; i++)
            (
              start: _foundWords[i].cells.first,
              end: _foundWords[i].cells.last,
              colour: ribbonFor(i),
            ),
        ],
        leftovers: _riddleStage || _found.length == _puzzle.words.length
            ? {for (final cell in _puzzle.leftoverCells) cell}
            : const <(int, int)>{},
        leftoversShown: _found.length == _puzzle.words.length,
        selection: _selection,
        pointer: _pointer,
        onDragStart: _onDragStart,
        onDragUpdate: _onDragUpdate,
        onDragEnd: _onDragEnd,
        scale: scale,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    // The screen carries its own Material: the arcade gives it a Scaffold, but a
    // harness or a test can pump the screen on its own, and an InkWell with no
    // Material above it throws rather than drawing.
    if (kSecretWordReferenceLayout) {
      return Material(
          type: MaterialType.transparency, child: _referenceBody(context));
    }
    // The board is deliberately outside any scroll view: a finger dragged
    // across the letters must never be read as a scroll of the page.
    final body = Padding(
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
                    Text('كلمة السر',
                        style: GameType.heading(t,
                            size: 20, weight: FontWeight.w800)),
                    Text(
                      _riddleStage
                          ? 'لقيت كل الكلمات. الفزورة ظهرت: اختار الحروف اللي تكوّن كلمة السر.'
                          : (_onLadder
                              ? 'المرحلة $_stage من $secretWordStageCount'
                                  '${_stageData == null ? '' : ' · ${_stageData!.title}'}'
                                  ' — اسحب صباعك على حروف الكلمة عشان تلاقيها. مفيش حرف بيتشارك بين كلمتين.'
                              : 'اسحب صباعك على حروف الكلمة عشان تلاقيها. مفيش حرف بيتشارك بين كلمتين.'),
                      style: GameType.body(t, size: 12.5, color: t.muted),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: QsSpace.sm),
              _LadderButton(
                key: const Key('secret-word-ladder-button'),
                cleared: _progress.cleared.length,
                onPressed: () => setState(() => _ladderOpen = true),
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
          _boardWidget(scale: _riddleStage ? .72 : 1),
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
                        _WordChip(
                          label: placed.word,
                          ribbon: _ribbonForWord(placed.word),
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
                              label: 'من الأول',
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
                    if (_progress.isUnlocked(_stage + 1) &&
                        _stage < secretWordStageCount) ...[
                      QsPrimaryButton(
                          label: 'المرحلة اللي بعدها',
                          icon: Icons.arrow_back_rounded,
                          onPressed: () => _openStage(_stage + 1)),
                      const SizedBox(height: QsSpace.sm),
                    ],
                    QsGhostButton(
                        label: 'من الأول',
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
    if (!_ladderOpen) {
      return Material(type: MaterialType.transparency, child: body);
    }
    return Material(
      type: MaterialType.transparency,
      child: Stack(
        children: [
          Positioned.fill(child: body),
          _LadderSheet(
            progress: _progress,
            current: _stage,
            onOpen: (stage) => setState(() {
              _ladderOpen = false;
              _openStage(stage);
            }),
            onClose: () => setState(() => _ladderOpen = false),
          ),
        ],
      ),
    );
  }
}

/// The way into the ladder: every stage, the ones that are open, and the stars
/// each cleared stage paid.
class _LadderSheet extends StatelessWidget {
  const _LadderSheet({
    required this.progress,
    required this.current,
    required this.onOpen,
    required this.onClose,
  });

  final SecretWordProgress progress;
  final int current;
  final ValueChanged<int> onOpen;
  final VoidCallback onClose;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return Positioned.fill(
      child: Container(
        color: t.text.withValues(alpha: .35),
        child: Center(
          child: Padding(
            padding: const EdgeInsets.all(QsSpace.page),
            child: QsCard(
              padding: const EdgeInsets.all(QsSpace.md),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text('المراحل',
                            style: GameType.heading(t, size: 18)),
                      ),
                      Text(
                        '${progress.cleared.length} من $secretWordStageCount',
                        style: QsType.small(t),
                      ),
                      const SizedBox(width: QsSpace.sm),
                      IconButton(
                        key: const Key('secret-word-ladder-close'),
                        onPressed: onClose,
                        icon: const Icon(Icons.close_rounded),
                        tooltip: 'إغلاق',
                      ),
                    ],
                  ),
                  const SizedBox(height: QsSpace.sm),
                  SizedBox(
                    height: 320,
                    child: ListView.separated(
                      itemCount: secretWordStages.length,
                      separatorBuilder: (_, __) =>
                          const SizedBox(height: QsSpace.xs),
                      itemBuilder: (context, index) {
                        final stage = secretWordStages[index];
                        final cleared = progress.isCleared(stage.id);
                        final open = progress.isUnlocked(stage.id);
                        return _LadderRow(
                          key: Key('secret-word-stage-${stage.id}'),
                          stage: stage,
                          cleared: cleared,
                          open: open,
                          stars: progress.starsFor(stage.id),
                          current: stage.id == current,
                          onPressed: open ? () => onOpen(stage.id) : null,
                        );
                      },
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _LadderRow extends StatelessWidget {
  const _LadderRow({
    super.key,
    required this.stage,
    required this.cleared,
    required this.open,
    required this.stars,
    required this.current,
    required this.onPressed,
  });

  final SecretWordStage stage;
  final bool cleared;
  final bool open;
  final int stars;
  final bool current;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return Opacity(
      opacity: open ? 1 : .55,
      child: InkWell(
        onTap: onPressed,
        borderRadius: BorderRadius.circular(QsRadius.tile),
        child: Container(
          padding: const EdgeInsets.symmetric(
              horizontal: QsSpace.sm, vertical: QsSpace.xs),
          decoration: BoxDecoration(
            color: current ? t.primary.withValues(alpha: .10) : t.surface,
            borderRadius: BorderRadius.circular(QsRadius.tile),
            border: Border.all(color: current ? t.primary : t.border),
          ),
          child: Row(
            children: [
              Icon(
                cleared
                    ? Icons.check_circle_rounded
                    : (open ? Icons.play_circle_outline_rounded : Icons.lock_rounded),
                size: 18,
                color: cleared ? t.primary : (open ? t.primary : t.muted),
              ),
              const SizedBox(width: QsSpace.sm),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('${stage.id}. ${stage.title}',
                        style: GameType.label(t, size: 13)),
                    Text(
                      '${stage.difficulty} · ${stage.words.length} كلمات',
                      style: QsType.micro(t).copyWith(color: t.muted),
                    ),
                  ],
                ),
              ),
              if (cleared)
                Row(
                  children: [
                    for (var i = 0; i < 3; i++)
                      Icon(
                        i < stars ? Icons.star_rounded : Icons.star_outline_rounded,
                        size: 15,
                        color: i < stars ? t.gold : t.muted,
                      ),
                  ],
                ),
            ],
          ),
        ),
      ),
    );
  }
}

/// The stage count and a way into the ladder, beside the title.
class _LadderButton extends StatelessWidget {
  const _LadderButton(
      {super.key, required this.cleared, required this.onPressed});

  final int cleared;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return InkWell(
      onTap: onPressed,
      borderRadius: BorderRadius.circular(QsRadius.tile),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
        decoration: BoxDecoration(
          color: t.surface,
          borderRadius: BorderRadius.circular(QsRadius.tile),
          border: Border.all(color: t.border),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.grid_view_rounded, size: 16, color: t.primary),
            const SizedBox(width: 4),
            Text('$cleared/$secretWordStageCount',
                style: QsType.micro(t).copyWith(fontWeight: FontWeight.w800)),
          ],
        ),
      ),
    );
  }
}

/// The grid, and the drag that pulls letters off it.
class _Board extends StatelessWidget {
  const _Board({
    super.key,
    required this.puzzle,
    required this.ribbons,
    required this.leftovers,
    required this.leftoversShown,
    required this.selection,
    required this.pointer,
    required this.onDragStart,
    required this.onDragUpdate,
    required this.onDragEnd,
    this.scale = 1,
    this.gridLines = false,
  });

  final SecretWordPuzzle puzzle;

  /// One ribbon for each found word: the line runs between the centres of the
  /// word's two end cells, at 0.68 of a cell, under the letters.
  final List<({(int, int) start, (int, int) end, RibbonColour colour})> ribbons;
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

  /// The design file's board: one square, its cells separated only by a hairline
  /// rather than drawn as plates with a gap between them.
  final bool gridLines;

  static const double _plateGap = 6;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return LayoutBuilder(
      builder: (context, constraints) {
        final width = constraints.maxWidth * scale;
        final gap = gridLines ? 0.0 : _plateGap;
        final size = (width - gap * (puzzle.columns - 1)) / puzzle.columns;
        final height = size * puzzle.rows + gap * (puzzle.rows - 1);
        return GestureDetector(
          behavior: HitTestBehavior.opaque,
          onPanStart: (details) =>
              onDragStart(details.localPosition, size, gap),
          onPanUpdate: (details) =>
              onDragUpdate(details.localPosition, size, gap),
          onPanEnd: (_) => onDragEnd(),
          onPanCancel: onDragEnd,
          // The board is a spatial grid, not a line of text: its widget tree is
          // laid out left to right whatever the page direction, so the cell
          // under a finger, the cell the trail is drawn over and the cell the
          // letter belongs to are the same cell. The mirroring that makes it
          // read right to left is in the column each cell is drawn for.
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
                  if (gridLines)
                    Positioned.fill(
                      child: IgnorePointer(
                        child: CustomPaint(
                          painter: _GridPainter(
                            rows: puzzle.rows,
                            columns: puzzle.columns,
                            size: size,
                            line: SwPalette.of(context).cellHairline,
                          ),
                        ),
                      ),
                    ),
                  Column(
                    children: [
                      for (var row = 0; row < puzzle.rows; row++)
                        Padding(
                          padding: EdgeInsets.only(
                              bottom: row == puzzle.rows - 1 ? 0 : gap),
                          child: Row(
                            children: [
                              for (var column = 0;
                                  column < puzzle.columns;
                                  column++) ...[
                                if (column > 0) SizedBox(width: gap),
                                _CellPlate(
                                  size: size,
                                  flat: gridLines,
                                  lifted: selection.contains(
                                      (row, puzzle.columns - 1 - column)),
                                  leftover: leftoversShown &&
                                      leftovers.contains(
                                          (row, puzzle.columns - 1 - column)),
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
                        painter: _RibbonPainter(
                          ribbons: ribbons,
                          size: size,
                          gap: gap,
                          columns: puzzle.columns,
                          dark: t.isDark,
                        ),
                      ),
                    ),
                  ),
                  Positioned.fill(
                    child: IgnorePointer(
                      child: CustomPaint(
                        painter: _TrailPainter(
                          cells: selection,
                          size: size,
                          gap: gap,
                          columns: puzzle.columns,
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
                                  bottom: row == puzzle.rows - 1 ? 0 : gap),
                              child: Row(
                                children: [
                                  for (var column = 0;
                                      column < puzzle.columns;
                                      column++) ...[
                                    if (column > 0) SizedBox(width: gap),
                                    _CellLetter(
                                      size: size,
                                      letter: puzzle.letterAt(
                                          row, puzzle.columns - 1 - column),
                                      lifted: selection.contains(
                                          (row, puzzle.columns - 1 - column)),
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

/// The file's board: one square divided by a hairline between cells, drawn
/// behind the letters so the grid reads as ruled paper rather than tiles.
class _GridPainter extends CustomPainter {
  const _GridPainter(
      {required this.rows,
      required this.columns,
      required this.size,
      required this.line});

  final int rows;
  final int columns;
  final double size;

  /// The hairline between two cells: the file's on the light board, the app's
  /// teal border on the dark one.
  final Color line;

  @override
  void paint(Canvas canvas, Size canvasSize) {
    final line = Paint()
      ..color = this.line
      ..strokeWidth = 0.5
      ..style = PaintingStyle.stroke;
    for (var column = 1; column < columns; column++) {
      final x = column * size;
      canvas.drawLine(Offset(x, 0), Offset(x, size * rows), line);
    }
    for (var row = 1; row < rows; row++) {
      final y = row * size;
      canvas.drawLine(Offset(0, y), Offset(size * columns, y), line);
    }
  }

  @override
  bool shouldRepaint(_GridPainter old) =>
      old.rows != rows ||
      old.columns != columns ||
      old.size != size ||
      old.line != line;
}

/// The ribbons: one line per found word, between the centres of its two end
/// cells, at 0.68 of a cell with round caps, drawn under the letters.
class _RibbonPainter extends CustomPainter {
  const _RibbonPainter(
      {required this.ribbons,
      required this.size,
      required this.gap,
      required this.columns,
      required this.dark});

  final List<({(int, int) start, (int, int) end, RibbonColour colour})> ribbons;
  final double size;
  final double gap;
  final int columns;
  final bool dark;

  @override
  void paint(Canvas canvas, Size canvasSize) {
    if (ribbons.isEmpty) return;
    final pitch = size + gap;
    Offset centre((int, int) cell) => Offset(
        (columns - 1 - cell.$2) * pitch + size / 2, cell.$1 * pitch + size / 2);
    for (final ribbon in ribbons) {
      final paint = Paint()
        ..color = ribbon.colour.strokeFor(dark)
        ..strokeWidth = ribbonWidth(size)
        ..strokeCap = StrokeCap.round
        ..style = PaintingStyle.stroke;
      canvas.drawLine(centre(ribbon.start), centre(ribbon.end), paint);
    }
  }

  @override
  bool shouldRepaint(_RibbonPainter old) =>
      old.ribbons.length != ribbons.length ||
      old.size != size ||
      old.columns != columns ||
      old.dark != dark;
}

class _TrailPainter extends CustomPainter {
  const _TrailPainter(
      {required this.cells,
      required this.size,
      required this.gap,
      required this.columns,
      required this.color});

  final List<(int, int)> cells;
  final double size;
  final double gap;

  /// The board reads right to left, so a cell's drawn x is its column counted
  /// from the right edge. The trail follows the same convention as the letters.
  final int columns;
  final Color color;

  @override
  void paint(Canvas canvas, Size canvasSize) {
    if (cells.isEmpty) return;
    final pitch = size + gap;
    final points = [
      for (final cell in cells)
        Offset((columns - 1 - cell.$2) * pitch + size / 2,
            cell.$1 * pitch + size / 2),
    ];
    // The lane's spec for the finger's line: the accent at 0.32, 0.72 of a cell
    // wide, round caps, so it reads as a highlighter drawn over the letters.
    final line = Paint()
      ..color = color.withValues(alpha: .32)
      ..strokeWidth = dragLineWidth(size)
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round
      ..style = PaintingStyle.stroke;
    if (points.length == 1) {
      canvas.drawCircle(points.first, dragLineWidth(size) / 2,
          Paint()..color = color.withValues(alpha: .32));
      return;
    }
    final path = Path()..moveTo(points.first.dx, points.first.dy);
    for (final point in points.skip(1)) {
      path.lineTo(point.dx, point.dy);
    }
    canvas.drawPath(path, line);
  }

  @override
  bool shouldRepaint(_TrailPainter old) =>
      old.cells.length != cells.length ||
      old.color != color ||
      old.size != size ||
      old.columns != columns;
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

/// A word in the bank. Found words wear their ribbon's chip colours with a
/// line through the word at 0.65, so the bank and the board read as one thing.
class _WordChip extends StatelessWidget {
  const _WordChip({required this.label, required this.ribbon});

  final String label;
  final RibbonColour? ribbon;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final dark = t.isDark;
    final chip = ribbon;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
      decoration: BoxDecoration(
        color: chip == null ? t.canvas : chip.chipFor(dark),
        borderRadius: BorderRadius.circular(QsRadius.chip),
        border: Border.all(color: chip == null ? t.border : chip.borderFor(dark)),
      ),
      child: Text(
        label,
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: GameType.body(t, size: 14.4).copyWith(
          fontWeight: FontWeight.w600,
          color: chip == null ? t.text : chip.textFor(dark),
          decoration: chip == null ? null : TextDecoration.lineThrough,
          decorationColor: chip?.textFor(dark).withValues(alpha: .65),
          decorationThickness: 1.5,
        ),
      ),
    );
  }
}

class _CellPlate extends StatelessWidget {
  const _CellPlate(
      {required this.size,
      required this.lifted,
      required this.leftover,
      this.flat = false});

  final double size;
  final bool lifted;

  /// On the file's board a cell is not a plate: the square is one surface, its
  /// cells divided by a hairline drawn behind them, so a cell only shows when it
  /// is lifted by the finger or outlined as a leftover.
  final bool flat;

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
          // A leftover cell on the file's board is the answer's own cell: it
          // takes a soft fill of the accent, with the letter left in the ink of
          // the theme, so the answer reads without turning a solved board into
          // a crossword of outlined boxes.
          color: lifted
              ? t.primary
              : (flat
                  ? (leftover
                      ? swAccent(t).withValues(alpha: t.isDark ? .22 : .16)
                      : Colors.transparent)
                  : (leftover ? t.canvas : t.surface)),
          borderRadius: flat ? null : BorderRadius.circular(QsRadius.tile / 2),
          border: flat
              ? null
              : Border.all(
                  color: leftover ? t.text : t.border,
                  width: leftover ? 2 : 1,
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
          // A letter on the board is read, not displayed: the arcade's body
          // face at 700, sized with the cell and held inside the file's
          // 1.12rem to 1.52rem.
          style: GameType.letter(
            t,
            size: (size * .42).clamp(17.92, 24.32).toDouble(),
            color: lifted ? Colors.white : t.text,
            weight: FontWeight.w700,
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
              Expanded(
                  child: Text('الفزورة',
                      style: GameType.label(t, size: 17)
                          .copyWith(fontWeight: FontWeight.w700))),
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

/// What a finished stage says: the answer, the stars it earned, what the server
/// paid for it, and the way on.
///
/// It covers the page rather than sitting under it, because the moment a stage
/// ends is the one moment the player is not looking at the board. Closing it
/// leaves the finished board where it is, so a player can look at the words
/// again before moving on.
class _FinishedOverlay extends StatelessWidget {
  const _FinishedOverlay({
    required this.stage,
    required this.answer,
    required this.stars,
    required this.awarding,
    required this.note,
    required this.hasNext,
    required this.onNext,
    required this.onRestart,
    required this.onClose,
  });

  final int stage;
  final String answer;
  final int stars;
  final bool awarding;
  final String? note;
  final bool hasNext;
  final VoidCallback? onNext;
  final VoidCallback onRestart;
  final VoidCallback onClose;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final p = SwPalette.of(context);
    return ColoredBox(
      color: const Color(0x8A000000),
      child: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(QsSpace.page),
          child: Container(
            constraints: const BoxConstraints(maxWidth: 360),
            padding: const EdgeInsets.all(QsSpace.lg),
            decoration: BoxDecoration(
              color: p.card,
              borderRadius: BorderRadius.circular(SwDesign.cardRadius),
              border: Border.all(color: p.cardBorder),
              boxShadow: p.cardShadow,
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text('خلصت المرحلة $stage',
                          style: GameType.heading(t, size: 20)),
                    ),
                    InkWell(
                      onTap: onClose,
                      borderRadius: BorderRadius.circular(12),
                      child: Padding(
                        padding: const EdgeInsets.all(6),
                        child: Icon(Icons.close_rounded, size: 20, color: t.muted),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: QsSpace.sm),
                Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    for (var i = 0; i < 3; i++)
                      Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 3),
                        child: Icon(
                          i < stars ? Icons.star_rounded : Icons.star_outline_rounded,
                          size: 34,
                          color: i < stars ? t.gold : t.muted.withValues(alpha: .5),
                        ),
                      ),
                  ],
                ),
                const SizedBox(height: QsSpace.sm),
                Text('كلمة السر',
                    style: GameType.label(t, size: 12.5, color: t.muted)),
                const SizedBox(height: 4),
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  alignment: WrapAlignment.center,
                  children: [
                    for (final letter in answer.split(''))
                      Container(
                        width: 34,
                        height: 38,
                        alignment: Alignment.center,
                        decoration: BoxDecoration(
                          color: swAccent(t).withValues(alpha: .14),
                          borderRadius: BorderRadius.circular(9),
                          border: Border.all(color: swAccent(t)),
                        ),
                        child: Text(letter,
                            style: GameType.letter(t,
                                size: 19, color: t.text, weight: FontWeight.w700)),
                      ),
                  ],
                ),
                const SizedBox(height: QsSpace.md),
                Text(
                  awarding ? 'بنسجّل نجومك…' : (note ?? ''),
                  textAlign: TextAlign.center,
                  style: QsType.small(t),
                ),
                const SizedBox(height: QsSpace.md),
                if (hasNext) ...[
                  QsPrimaryButton(
                    label: 'المرحلة اللي بعدها',
                    icon: Icons.arrow_back_rounded,
                    onPressed: onNext,
                  ),
                  const SizedBox(height: QsSpace.sm),
                ],
                QsGhostButton(
                  label: hasNext ? 'من الأول' : 'العب تاني',
                  icon: Icons.refresh_rounded,
                  onPressed: onRestart,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
