import 'dart:async';

import 'package:flutter/material.dart';

import '../data/quizspace_repository.dart';
import '../design/qs_motion.dart';
import '../design/qs_tokens.dart';
import '../design/qs_widgets.dart';
import '../models/quiz_models.dart';

/// Quiz solving. Layout follows the web solver: publisher bar, solve/cards
/// tabs with a question counter, progress line, the question card with its
/// timer, lettered options, and a fixed bottom bar with the hint.
class QuizSolveScreen extends StatefulWidget {
  const QuizSolveScreen({super.key, required this.repository, required this.quizId});

  final QuizSpaceRepository repository;
  final String quizId;

  @override
  State<QuizSolveScreen> createState() => _QuizSolveScreenState();
}

class _QuizSolveScreenState extends State<QuizSolveScreen> {
  QuizDetailModel? _quiz;
  List<String?> _answers = const [];
  Object? _error;
  bool _loading = true;
  bool _submitting = false;
  int _page = 0;
  Map<String, dynamic>? _result;
  Timer? _ticker;
  int _remainingSeconds = 0;
  // One key per solve attempt. A retry of this attempt reuses it, so a save that
  // landed on the server but timed out here returns the stored completion
  // instead of writing a second one and paying the points twice.
  final String _attemptKey = newQuizAttemptKey();
  // The server's verdict per question page. The key is not in the payload, so
  // right and wrong come from check_answer, one question at a time.
  final Map<int, bool> _verdicts = <int, bool>{};
  final Set<int> _checking = <int>{};
  // Questions whose verdict never arrived. The answer stays frozen and the
  // screen says it could not check, with a retry, instead of leaving the learner
  // looking at "your answer was recorded" with no right or wrong.
  final Set<int> _checkFailed = <int>{};

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _ticker?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final quiz = await widget.repository.loadQuizDetails(widget.quizId);
      if (!mounted) return;
      setState(() {
        _quiz = quiz;
        _answers = List<String?>.filled(quiz.questions.length, null);
        _loading = false;
        _remainingSeconds = quiz.timeLimit > 0 ? quiz.timeLimit * 60 : 0;
      });
      _startTimer();
    } catch (error) {
      if (mounted) {
        setState(() {
          _error = error;
          _loading = false;
        });
      }
    }
  }

  void _startTimer() {
    _ticker?.cancel();
    if (_remainingSeconds <= 0) return;
    _ticker = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (!mounted) {
        timer.cancel();
        return;
      }
      if (_remainingSeconds <= 1) {
        timer.cancel();
        setState(() => _remainingSeconds = 0);
        _submit();
        return;
      }
      setState(() => _remainingSeconds -= 1);
    });
  }

  void _selectAnswer(String answer) {
    // One tap commits the answer and freezes that question, the way the site
    // behaves: the choice is fixed, the feedback is fixed with it, and a later
    // tap cannot change either. Daily quizzes are the exception on the site and
    // are handled where the option colours are drawn.
    if (_answers[_page] != null) return;
    final question = _quiz?.questions[_page];
    setState(() => _answers[_page] = answer);
    if (question == null) return;
    final selectedIndex = question.options.indexOf(answer);
    if (selectedIndex < 0) return;
    _checkAnswer(_page, selectedIndex);
  }

  /// Asks the server whether one committed answer is right. A refusal or a
  /// failure leaves the question unmarked rather than guessing, and the stored
  /// attempt still scores on the server.
  Future<void> _checkAnswer(int page, int selectedIndex) async {
    if (_checking.contains(page)) return;
    setState(() {
      _checking.add(page);
      _checkFailed.remove(page);
    });
    var answered = false;
    try {
      final verdict = await widget.repository.checkAnswer(
        quizId: widget.quizId,
        questionIndex: page,
        selectedIndex: selectedIndex,
      );
      if (verdict != null) {
        answered = true;
        if (mounted) setState(() => _verdicts[page] = verdict);
      }
    } catch (_) {
      // A refusal or a failure is not a verdict. Say so below rather than
      // guessing right, and never guess wrong.
    } finally {
      if (mounted) {
        setState(() {
          _checking.remove(page);
          if (!answered) _checkFailed.add(page);
        });
      }
    }
  }

  /// Asks again for a verdict on an answer that was committed but never marked.
  Future<void> _retryCheck(int page) async {
    final question = _quiz?.questions[page];
    final answer = page < _answers.length ? _answers[page] : null;
    if (question == null || answer == null) return;
    final selectedIndex = question.options.indexOf(answer);
    if (selectedIndex < 0) return;
    await _checkAnswer(page, selectedIndex);
  }

  Future<void> _next() async {
    final quiz = _quiz;
    if (quiz == null) return;
    if (_answers[_page] == null) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('اختار إجابة الأول عشان تكمل.')));
      return;
    }
    if (_page < quiz.questions.length - 1) {
      setState(() => _page += 1);
      return;
    }
    await _submit();
  }

  void _previous() {
    if (_page == 0) return;
    setState(() => _page -= 1);
  }

  Future<void> _submit() async {
    final quiz = _quiz;
    if (quiz == null || _submitting) return;
    setState(() => _submitting = true);
    try {
      final result = await widget.repository.submitQuizAttempt(
        quizId: quiz.id,
        answers: _answers,
        clientAttemptKey: _attemptKey,
      );
      if (!mounted) return;
      _ticker?.cancel();
      setState(() {
        _result = result;
        _submitting = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() => _submitting = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(error is MobileSessionException ? error.message : 'تعذر حفظ المحاولة. حاول مرة أخرى.')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    if (_loading) {
      return Scaffold(
        backgroundColor: t.canvas,
        appBar: AppBar(backgroundColor: t.surface, title: const Text('جارٍ فتح الاختبار')),
        body: const Padding(
          padding: EdgeInsets.all(QsSpace.page),
          child: SingleChildScrollView(child: QsPageSkeleton(label: 'بنجهّز الأسئلة…')),
        ),
      );
    }
    if (_error != null || _quiz == null) {
      return Scaffold(
        backgroundColor: t.canvas,
        appBar: AppBar(backgroundColor: t.surface),
        body: Padding(
          padding: const EdgeInsets.all(QsSpace.page),
          child: Center(
            child: QsErrorState(
              title: 'تعذر فتح الاختبار',
              body: 'الاختبار ده محتاج اتصال بالإنترنت. جرّب تفتحه تاني.',
              onRetry: () {
                setState(() {
                  _loading = true;
                  _error = null;
                });
                _load();
              },
            ),
          ),
        ),
      );
    }

    final quiz = _quiz!;
    if (_result != null) {
      return QuizResultView(
        quiz: quiz,
        answers: _answers,
        verdicts: _verdicts,
        result: _result!,
        onExit: () => Navigator.of(context).pop(),
      );
    }
    if (quiz.questions.isEmpty) {
      return Scaffold(
        backgroundColor: t.canvas,
        appBar: AppBar(backgroundColor: t.surface),
        body: const Center(child: Text('الاختبار لا يحتوي أسئلة صالحة.')),
      );
    }

    return QuizSolveView(
      quiz: quiz,
      page: _page,
      answers: _answers,
      verdicts: _verdicts,
      checking: _checking,
      failedChecks: _checkFailed,
      remainingSeconds: _remainingSeconds,
      submitting: _submitting,
      onSelect: _selectAnswer,
      onNext: _next,
      onPrevious: _previous,
      onRetryCheck: _retryCheck,
      onExit: () => Navigator.of(context).pop(),
    );
  }
}

/// Pure solver UI so the layout can be rendered and compared without network.
class QuizSolveView extends StatelessWidget {
  const QuizSolveView({
    super.key,
    required this.quiz,
    required this.page,
    required this.answers,
    required this.verdicts,
    required this.checking,
    this.failedChecks = const <int>{},
    required this.remainingSeconds,
    required this.onSelect,
    required this.onNext,
    required this.onPrevious,
    required this.onExit,
    this.onRetryCheck,
    this.submitting = false,
  });

  final QuizDetailModel quiz;
  final int page;
  final List<String?> answers;
  /// Server verdict per question page; empty until check_answer answers.
  final Map<int, bool> verdicts;
  final Set<int> checking;
  /// Questions where the verdict never arrived, so the screen can say so.
  final Set<int> failedChecks;
  /// Asks the server again for an answer that was committed but never marked.
  final ValueChanged<int>? onRetryCheck;
  final int remainingSeconds;
  final ValueChanged<String> onSelect;
  final Future<void> Function() onNext;
  final VoidCallback onPrevious;
  final VoidCallback onExit;
  final bool submitting;

  static const _letters = ['أ', 'ب', 'ج', 'د', 'هـ', 'و', 'ز', 'ح'];

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final question = quiz.questions[page];
    final total = quiz.questions.length;
    final progress = (page + 1) / total;
    final selected = answers.length > page ? answers[page] : null;
    final selectedIndex = selected == null ? -1 : question.options.indexOf(selected);
    // The site shows right or wrong the moment an answer is committed, in every
    // mode except the daily quiz: there the key stays private until the server
    // has verified the submission, so the pick is highlighted and nothing is
    // revealed. Essays are graded after submit and never reach this path.
    final isDaily = quiz.id.trim().toLowerCase().startsWith('daily-');
    final verdict = verdicts[page];
    final revealed = selectedIndex >= 0 && !isDaily && verdict != null;
    final pickedRight = verdict == true;
    final checking = this.checking.contains(page);
    final checkFailed = selectedIndex >= 0 && !isDaily && verdict == null && failedChecks.contains(page);
    final status = selected == null
        ? 'بانتظار إجابتك'
        : revealed
            ? (pickedRight ? 'الإجابة صحيحة' : 'الإجابة خاطئة')
            : checking
                ? 'جارٍ التحقق من إجابتك…'
                : checkFailed
                    ? 'تعذر التحقق من الإجابة الآن، اختيارك محفوظ'
                    : 'تم تسجيل إجابتك';

    return Scaffold(
      backgroundColor: t.canvas,
      body: SafeArea(
        bottom: false,
        child: Column(
          children: [
            Container(
              padding: const EdgeInsets.fromLTRB(QsSpace.page, 10, QsSpace.page, 10),
              decoration: BoxDecoration(color: t.surface, border: Border(bottom: BorderSide(color: t.border))),
              child: Row(
                children: [
                  QsPressable(
                    borderRadius: QsRadius.chip,
                    onTap: onExit,
                    child: Container(
                      height: 34,
                      padding: const EdgeInsets.symmetric(horizontal: 12),
                      decoration: BoxDecoration(color: t.surfaceStrong, borderRadius: BorderRadius.circular(QsRadius.chip), border: Border.all(color: t.border)),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(Icons.logout_rounded, size: 15, color: t.text),
                          const SizedBox(width: 6),
                          Text('خروج', style: QsType.micro(t).copyWith(color: t.text, fontSize: 12.5)),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(width: QsSpace.sm),
                  Expanded(
                    child: Align(
                      alignment: AlignmentDirectional.centerEnd,
                      child: QsPill(label: 'الناشر: ${quiz.creatorName.isEmpty ? 'Quiz Space' : quiz.creatorName}', tone: QsPillTone.neutral),
                    ),
                  ),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(QsSpace.page, QsSpace.md, QsSpace.page, 0),
              child: Wrap(
                spacing: 6,
                runSpacing: 6,
                alignment: WrapAlignment.spaceBetween,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  _SolveTab(label: 'حل', icon: Icons.description_outlined, active: true),
                  _SolveTab(label: 'كروت', icon: Icons.style_outlined, active: false),
                  QsPill(label: '${page + 1}/$total', icon: Icons.view_agenda_outlined, tone: QsPillTone.neutral),
                  QsPill(label: '${(progress * 100).round()}%', icon: Icons.check_circle_outline_rounded, tone: QsPillTone.teal),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(QsSpace.page, QsSpace.md, QsSpace.page, 0),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      Text('السؤال ${page + 1} من $total', style: QsType.micro(t).copyWith(color: t.text, fontSize: 12.5)),
                      const Spacer(),
                      Text('${(progress * 100).round()}% مكتمل', style: QsType.micro(t)),
                    ],
                  ),
                  const SizedBox(height: 7),
                  ClipRRect(
                    borderRadius: BorderRadius.circular(8),
                    child: TweenAnimationBuilder<double>(
                      tween: Tween(begin: 0, end: progress),
                      duration: qsReduceMotion(context) ? Duration.zero : QsMotion.fadeIn,
                      curve: QsMotion.easeOutExpo,
                      builder: (context, value, _) => LinearProgressIndicator(
                        value: value,
                        minHeight: 5,
                        backgroundColor: t.primary.withValues(alpha: .12),
                        valueColor: AlwaysStoppedAnimation(t.primary),
                      ),
                    ),
                  ),
                ],
              ),
            ),
            Expanded(
              child: AnimatedSwitcher(
                duration: qsReduceMotion(context) ? Duration.zero : QsMotion.route,
                switchInCurve: QsMotion.easeOutExpo,
                transitionBuilder: (child, animation) => FadeTransition(
                  opacity: animation,
                  child: SlideTransition(
                    position: Tween<Offset>(begin: const Offset(0, .03), end: Offset.zero).animate(animation),
                    child: child,
                  ),
                ),
                child: SingleChildScrollView(
                  key: ValueKey(page),
                  padding: const EdgeInsets.fromLTRB(QsSpace.page, QsSpace.md, QsSpace.page, QsSpace.lg),
                  child: QsCard(
                    padding: const EdgeInsets.all(QsSpace.lg),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        _TimerBox(remainingSeconds: remainingSeconds, timed: quiz.timeLimit > 0),
                        const SizedBox(height: QsSpace.sm),
                        Align(
                          alignment: AlignmentDirectional.centerEnd,
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Text(
                                status,
                                style: QsType.micro(t).copyWith(
                                  color: revealed
                                      ? (pickedRight ? const Color(0xFF059669) : const Color(0xFFE11D48))
                                      : checkFailed
                                          ? const Color(0xFFE11D48)
                                          : t.primary,
                                  fontSize: 12.5,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                              if (checkFailed) ...[
                                const SizedBox(width: 6),
                                QsPressable(
                                  borderRadius: QsRadius.chip,
                                  onTap: () => onRetryCheck?.call(page),
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                                    decoration: BoxDecoration(
                                      color: t.surfaceStrong,
                                      borderRadius: BorderRadius.circular(QsRadius.chip),
                                      border: Border.all(color: t.border),
                                    ),
                                    child: Text(
                                      'جرّب تاني',
                                      style: QsType.micro(t).copyWith(color: t.text, fontSize: 11.5, fontWeight: FontWeight.w800),
                                    ),
                                  ),
                                ),
                              ],
                            ],
                          ),
                        ),
                        const SizedBox(height: QsSpace.sm),
                        Text(
                          question.text,
                          textAlign: TextAlign.center,
                          style: QsType.cardTitle(t).copyWith(fontSize: 19, height: 1.5),
                        ),
                        const SizedBox(height: QsSpace.lg),
                        for (var i = 0; i < question.options.length; i++)
                          Padding(
                            padding: const EdgeInsets.only(bottom: QsSpace.sm),
                            child: _OptionTile(
                              letter: i < _letters.length ? _letters[i] : '${i + 1}',
                              label: question.options[i],
                              selected: i == selectedIndex,
                              unverified: checkFailed && i == selectedIndex,
                              correct: revealed && i == selectedIndex && verdict == true,
                              wrong: revealed && i == selectedIndex && verdict == false,
                              dimmed: revealed && i != selectedIndex,
                              onTap: () => onSelect(question.options[i]),
                            ),
                          ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
            Container(
              padding: EdgeInsets.fromLTRB(QsSpace.page, QsSpace.sm, QsSpace.page, QsSpace.md + MediaQuery.paddingOf(context).bottom),
              decoration: BoxDecoration(color: t.surface, border: Border(top: BorderSide(color: t.border))),
              child: Row(
                children: [
                  if (page > 0)
                    QsPressable(
                      borderRadius: QsRadius.chip,
                      onTap: onPrevious,
                      child: Container(
                        height: 44,
                        padding: const EdgeInsets.symmetric(horizontal: 16),
                        decoration: BoxDecoration(
                          color: t.surfaceStrong,
                          borderRadius: BorderRadius.circular(QsRadius.chip),
                          border: Border.all(color: t.border),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(Icons.arrow_forward_rounded, size: 17, color: t.text),
                            const SizedBox(width: 5),
                            Text('السابق', style: QsType.button(t).copyWith(fontSize: 13)),
                          ],
                        ),
                      ),
                    ),
                  const SizedBox(width: QsSpace.sm),
                  Expanded(
                    child: Text(
                      'السؤال ${page + 1} من $total',
                      textAlign: TextAlign.center,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: QsType.micro(t).copyWith(color: t.text, fontSize: 12.5),
                    ),
                  ),
                  const SizedBox(width: QsSpace.sm),
                  QsPressable(
                    borderRadius: QsRadius.chip,
                    onTap: () => onNext(),
                    child: Container(
                      height: 44,
                      padding: const EdgeInsets.symmetric(horizontal: 18),
                      decoration: BoxDecoration(color: t.coral, borderRadius: BorderRadius.circular(QsRadius.chip)),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          if (submitting)
                            const SizedBox(width: 15, height: 15, child: CircularProgressIndicator(strokeWidth: 2, color: Color(0xFF0F172A)))
                          else
                            Icon(page == total - 1 ? Icons.check_rounded : Icons.arrow_back_rounded, size: 17, color: const Color(0xFF0F172A)),
                          const SizedBox(width: 6),
                          Text(
                            submitting ? 'بيتحفظ…' : page == total - 1 ? 'إنهاء وحفظ' : 'التالي',
                            style: QsType.button(t, color: const Color(0xFF0F172A)).copyWith(fontSize: 13.5),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _SolveTab extends StatelessWidget {
  const _SolveTab({required this.label, required this.icon, required this.active});

  final String label;
  final IconData icon;
  final bool active;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return Container(
      height: 34,
      padding: const EdgeInsets.symmetric(horizontal: 14),
      decoration: BoxDecoration(
        color: active ? t.surface : Colors.transparent,
        borderRadius: BorderRadius.circular(QsRadius.chip),
        border: Border.all(color: active ? t.border : Colors.transparent),
        boxShadow: active ? QsShadow.card(t.isDark) : null,
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 15, color: active ? t.primary : t.muted),
          const SizedBox(width: 6),
          Text(label, style: QsType.micro(t).copyWith(color: active ? t.text : t.muted, fontSize: 12.5)),
        ],
      ),
    );
  }
}

class _TimerBox extends StatelessWidget {
  const _TimerBox({required this.remainingSeconds, required this.timed});

  final int remainingSeconds;
  final bool timed;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final minutes = remainingSeconds ~/ 60;
    final seconds = remainingSeconds % 60;
    final clock = '$minutes:${seconds.toString().padLeft(2, '0')}';
    final low = remainingSeconds > 0 && remainingSeconds <= 30;
    return Align(
      alignment: AlignmentDirectional.centerEnd,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
        decoration: BoxDecoration(
          color: low ? t.coral.withValues(alpha: .12) : t.primary.withValues(alpha: .07),
          borderRadius: BorderRadius.circular(QsRadius.tile),
          border: Border.all(color: low ? t.coral.withValues(alpha: .5) : t.border),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Column(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                Text(timed ? 'الوقت المتبقي لإنهاء الاختبار:' : 'بدون وقت محدد', style: QsType.micro(t).copyWith(fontSize: 10.5)),
                Text(timed ? clock : '∞', style: QsType.cardTitle(t).copyWith(fontSize: 15, color: low ? t.danger : t.text)),
              ],
            ),
            const SizedBox(width: 9),
            Container(
              width: 34,
              height: 34,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                border: Border.all(color: low ? t.coral : t.primary, width: 1.6),
              ),
              child: Icon(Icons.schedule_rounded, size: 17, color: low ? t.coral : t.primary),
            ),
          ],
        ),
      ),
    );
  }
}

class _OptionTile extends StatelessWidget {
  const _OptionTile({
    required this.letter,
    required this.label,
    required this.selected,
    required this.onTap,
    this.unverified = false,
    this.correct = false,
    this.wrong = false,
    this.dimmed = false,
  });

  final String letter;
  final String label;
  final bool selected;
  /// Picked, but the server never said whether it is right. Drawn neutral, the
  /// way the site draws it: the pick is kept and nothing is claimed about it.
  final bool unverified;
  final VoidCallback onTap;
  final bool correct;
  final bool wrong;
  final bool dimmed;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    const right = Color(0xFF059669);
    const miss = Color(0xFFE11D48);
    final accent = correct ? right : (wrong ? miss : t.primary);
    final marked = correct || wrong || (selected && !unverified);
    const unknown = Color(0xFF94A3B8);
    return QsPressable(
      borderRadius: QsRadius.tile,
      onTap: onTap,
      child: AnimatedContainer(
        duration: QsMotion.press,
        curve: QsMotion.easeOut,
        padding: const EdgeInsets.symmetric(horizontal: QsSpace.md, vertical: 13),
        decoration: BoxDecoration(
          color: correct
              ? right.withValues(alpha: .1)
              : wrong
                  ? miss.withValues(alpha: .1)
                  : unverified
                      ? t.surfaceStrong
                      : selected
                          ? t.primary.withValues(alpha: .08)
                          : t.surface,
          borderRadius: BorderRadius.circular(QsRadius.tile),
          border: Border.all(color: unverified ? unknown : (marked ? accent : t.border), width: marked || unverified ? 1.5 : 1),
        ),
        child: Opacity(
          opacity: dimmed ? .45 : 1,
          child: Row(
            children: [
              Container(
                width: 26,
                height: 26,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: marked ? accent : t.surfaceStrong,
                  shape: BoxShape.circle,
                  border: Border.all(color: marked ? accent : t.border),
                ),
                child: Text(
                  letter,
                  style: QsType.micro(t).copyWith(
                    color: marked ? t.ivory : t.muted,
                    fontSize: 12,
                    fontWeight: FontWeight.w800,
                  ),
                ),
              ),
              const SizedBox(width: QsSpace.md),
              Expanded(
                child: Text(
                  label,
                  style: QsType.body(t).copyWith(fontWeight: marked ? FontWeight.w800 : FontWeight.w600, fontSize: 14.5),
                ),
              ),
              // Only a verdict draws a mark. A pick that has not been checked,
              // or could not be, keeps its letter so nothing reads as correct.
              if (correct)
                const Icon(Icons.check_circle_rounded, size: 19, color: right)
              else if (wrong)
                const Icon(Icons.cancel_rounded, size: 19, color: miss),
            ],
          ),
        ),
      ),
    );
  }
}

/// Result screen: score ring, verdict banner, the review list the web shows
/// under «مراجعة الإجابات».
class QuizResultView extends StatefulWidget {
  const QuizResultView({
    super.key,
    required this.quiz,
    required this.answers,
    required this.verdicts,
    required this.result,
    required this.onExit,
  });

  final QuizDetailModel quiz;
  final List<String?> answers;
  final Map<int, bool> verdicts;
  final Map<String, dynamic> result;
  final VoidCallback onExit;

  @override
  State<QuizResultView> createState() => _QuizResultViewState();
}

class _QuizResultViewState extends State<QuizResultView> {
  bool _reviewOpen = false;

  int get _score => int.tryParse('${widget.result['score'] ?? 0}') ?? 0;

  int get _total {
    final parsed = int.tryParse('${widget.result['total_questions'] ?? 0}') ?? 0;
    return parsed > 0 ? parsed : widget.quiz.questions.length;
  }

  String get _verdict {
    final percent = qsPercent(_score, _total);
    if (percent >= 90) return 'علامة كاملة وممتازة! أنت خبير ومتقن لهذا الموضوع بالكامل.';
    if (percent >= 70) return 'أداء قوي! راجع الإجابات اللي فاتتك وهتوصل للكامل.';
    if (percent >= 50) return 'بداية كويسة. راجع الشرح تحت كل سؤال وهتلاقي الفرق.';
    return 'محاولة أولى، وده طبيعي. راجع الإجابات والشرح وكرّر الاختبار.';
  }

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final percent = qsPercent(_score, _total);
    return Scaffold(
      backgroundColor: t.canvas,
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(QsSpace.page, QsSpace.md, QsSpace.page, QsSpace.xl),
          children: [
            QsEntrance(
              child: QsCard(
                padding: const EdgeInsets.symmetric(horizontal: QsSpace.lg, vertical: QsSpace.xl),
                child: Column(
                  children: [
                    QsIconTile(icon: Icons.verified_rounded, size: 54, tone: t.success),
                    const SizedBox(height: QsSpace.md),
                    Text('تهانينا! لقد أكملت الاختبار بنجاح', textAlign: TextAlign.center, style: QsType.title(t)),
                    const SizedBox(height: 6),
                    Text(widget.quiz.title, textAlign: TextAlign.center, style: QsType.small(t)),
                    const SizedBox(height: QsSpace.lg),
                    QsScoreRing(percent: percent, caption: '$_score من أصل $_total صحيح'),
                    const SizedBox(height: QsSpace.lg),
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.all(QsSpace.md),
                      decoration: BoxDecoration(
                        color: t.success.withValues(alpha: t.isDark ? .14 : .10),
                        borderRadius: BorderRadius.circular(QsRadius.tile),
                        border: Border.all(color: t.success.withValues(alpha: .3)),
                      ),
                      child: Text(
                        _verdict,
                        textAlign: TextAlign.center,
                        style: QsType.small(t).copyWith(color: t.isDark ? t.success : const Color(0xFF15803D), fontWeight: FontWeight.w700),
                      ),
                    ),
                    const SizedBox(height: QsSpace.lg),
                    QsGhostButton(
                      label: _reviewOpen ? 'إخفاء مراجعة الإجابات' : 'مراجعة الإجابات وتعديلها',
                      icon: Icons.fact_check_outlined,
                      onPressed: () => setState(() => _reviewOpen = !_reviewOpen),
                    ),
                    const SizedBox(height: QsSpace.sm),
                    QsTealButton(label: 'خروج والعودة للاختبارات', icon: Icons.arrow_forward_rounded, onPressed: widget.onExit),
                  ],
                ),
              ),
            ),
            if (_reviewOpen) ...[
              const SizedBox(height: QsSpace.lg),
              QsEntrance(
                child: QsSectionHeader(title: 'التقرير المفصل للإجابات', subtitle: 'كل الأسئلة مع الإجابة اللي سجلتها والشرح.'),
              ),
              const SizedBox(height: QsSpace.md),
              for (var i = 0; i < widget.quiz.questions.length; i++)
                QsEntrance(
                  index: i,
                  child: Padding(
                    padding: const EdgeInsets.only(bottom: QsSpace.md),
                    child: _ReviewCard(
                      index: i,
                      question: widget.quiz.questions[i],
                      answer: i < widget.answers.length ? widget.answers[i] : null,
                      verdict: widget.verdicts[i],
                    ),
                  ),
                ),
            ],
          ],
        ),
      ),
    );
  }
}

class _ReviewCard extends StatelessWidget {
  const _ReviewCard({required this.index, required this.question, required this.answer, this.verdict});

  final int index;
  final QuizQuestionModel question;
  final String? answer;

  /// The server's verdict for this question, or null when the check did not
  /// answer. Null means unmarked, never "wrong".
  final bool? verdict;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final chosen = answer;
    final correctIndex = chosen == null ? -1 : question.options.indexOf(chosen);
    final correct = verdict == true;
    return QsCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              QsPill(label: '${index + 1}', tone: QsPillTone.neutral),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  correct ? 'إجابة صحيحة' : 'إجابة غير صحيحة',
                  style: QsType.micro(t).copyWith(color: correct ? t.success : t.danger, fontSize: 12.5),
                ),
              ),
              Icon(correct ? Icons.check_circle_rounded : Icons.cancel_rounded, size: 18, color: correct ? t.success : t.danger),
            ],
          ),
          const SizedBox(height: QsSpace.sm),
          Text(question.text, style: QsType.cardTitle(t).copyWith(fontSize: 15.5)),
          const SizedBox(height: QsSpace.sm),
          for (var i = 0; i < question.options.length; i++)
            Padding(
              padding: const EdgeInsets.only(bottom: 5),
              child: Row(
                children: [
                  Icon(
                    verdict != null && i == correctIndex
                        ? (verdict == true ? Icons.check_rounded : Icons.close_rounded)
                        : Icons.remove_rounded,
                    size: 15,
                    color: verdict != null && i == correctIndex
                        ? (verdict == true ? t.success : t.danger)
                        : t.muted.withValues(alpha: .5),
                  ),
                  const SizedBox(width: 7),
                  Expanded(
                    child: Text(
                      question.options[i],
                      style: QsType.small(t).copyWith(
                        color: verdict != null && i == correctIndex ? t.text : t.muted,
                        fontWeight: verdict != null && i == correctIndex ? FontWeight.w800 : FontWeight.w600,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          if (question.explanation.isNotEmpty) ...[
            const SizedBox(height: QsSpace.sm),
            Container(
              padding: const EdgeInsets.all(QsSpace.md),
              decoration: BoxDecoration(color: t.surfaceStrong, borderRadius: BorderRadius.circular(QsRadius.tile)),
              child: Text(question.explanation, style: QsType.small(t)),
            ),
          ],
        ],
      ),
    );
  }
}
