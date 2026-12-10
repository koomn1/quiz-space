// «صندوق الغموض» — the web's daily chest on the app tokens. One chest a day,
// a seven-day cycle that pays more the longer the streak runs, and the server
// owns all of it: the app asks for the claim and shows what came back. The
// numbers below are the same table the database pays from, so the strip is
// never promising something the claim will not give.
import 'package:flutter/material.dart';

import '../data/quizspace_repository.dart';
import '../design/qs_chest_frames.dart';
import '../design/qs_motion.dart';
import '../design/qs_tokens.dart';
import '../design/qs_widgets.dart';
import '../models/reward_models.dart';

/// The seven-day cycle, exactly as public.mobile_claim_daily_gift pays it.
const List<int> mysteryBoxPoints = [10, 15, 20, 25, 35, 50, 100];
const List<int> mysteryBoxCoins = [20, 25, 35, 45, 60, 80, 150];

class MysteryBoxScreen extends StatefulWidget {
  const MysteryBoxScreen({super.key, required this.repository, this.previewDay, this.previewClaimed = false});

  final QuizSpaceRepository repository;

  /// Capture only: renders the strip on this day instead of waiting for a claim.
  final int? previewDay;
  final bool previewClaimed;

  @override
  State<MysteryBoxScreen> createState() => _MysteryBoxScreenState();
}

class _MysteryBoxScreenState extends State<MysteryBoxScreen> {
  DailyGiftResult? _result;
  bool _claiming = false;
  String? _note;

  /// Set when the server pays something the local seven-day table does not
  /// predict. The table below is a copy, so a mismatch is the only warning
  /// anyone gets that the copy has gone stale — it must never stay silent.
  String? _drift;

  int get _day {
    if (_result != null && _result!.dayNumber > 0) return _result!.dayNumber;
    if (widget.previewDay != null) return widget.previewDay!;
    return 1;
  }

  bool get _claimedToday => (_result?.claimed ?? false) || widget.previewClaimed;

  Future<void> _claim() async {
    if (_claiming || _claimedToday) return;
    setState(() {
      _claiming = true;
      _note = null;
      _drift = null;
    });
    try {
      final result = await widget.repository.claimDailyGift();
      if (!mounted) return;
      setState(() {
        _result = result;
        _note = result.claimed
            ? 'فتحت صندوق النهاردة: ${result.coins} عملة و${result.points} خبرة.'
            : 'صندوق النهاردة اتفتح قبل كده. ارجع بكرة للصندوق اللي بعده.';
        if (result.claimed && result.dayNumber >= 1 && result.dayNumber <= 7) {
          final day = result.dayNumber - 1;
          // Coins may legitimately be higher than the table because a VIP tier
          // adds its bonus on top. Paying less than the table, or a different
          // XP figure, means the copy is wrong.
          if (mysteryBoxPoints[day] != result.points || result.coins < mysteryBoxCoins[day]) {
            _drift = 'أرقام السلسلة في التطبيق مش مطابقة للسيرفر '
                '(السيرفر دفع ${result.coins} عملة و${result.points} خبرة في اليوم ${result.dayNumber}).';
          }
        }
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _note = error is MobileSessionException && error.message.trim().isNotEmpty
            ? error.message
            : 'تعذر فتح الصندوق دلوقتي.';
      });
    } finally {
      if (mounted) setState(() => _claiming = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final day = _day;
    final paid = _result;
    final points = (paid != null && paid.claimed && paid.dayNumber == day)
        ? paid.points
        : mysteryBoxPoints[(day - 1).clamp(0, 6)];
    final coins = (paid != null && paid.claimed && paid.dayNumber == day)
        ? paid.coins
        : mysteryBoxCoins[(day - 1).clamp(0, 6)];
    return ListView(
      padding: const EdgeInsets.fromLTRB(QsSpace.page, QsSpace.lg, QsSpace.page, QsSpace.xl),
      children: [
        Row(
          children: [
            QsIconTile(icon: Icons.card_giftcard_rounded, tone: t.coral),
            const SizedBox(width: QsSpace.sm),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('صندوق الغموض اليومي', style: QsType.cardTitle(t)),
                  Text('صندوق واحد كل يوم. كل يوم تفتحه بيزوّد اللي جواه.', style: QsType.micro(t)),
                ],
              ),
            ),
          ],
        ),
        const SizedBox(height: QsSpace.md),
        _CycleStrip(day: day, claimedToday: _claimedToday),
        const SizedBox(height: QsSpace.lg),
        QsEntrance(
          child: QsCard(
            padding: const EdgeInsets.symmetric(vertical: QsSpace.md, horizontal: QsSpace.lg),
            gradient: LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              colors: [t.primary.withValues(alpha: .10), t.surface],
            ),
            child: Column(
              children: [
                // A soft light behind the chest so it sits inside the card
                // rather than on a flat field, brightest right behind it.
                SizedBox(
                  height: 232,
                  child: Stack(
                    alignment: Alignment.center,
                    children: [
                      Container(
                        width: 300,
                        height: 300,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          gradient: RadialGradient(
                            colors: [t.primary.withValues(alpha: .20), t.primary.withValues(alpha: 0)],
                            stops: const [0.05, 1],
                          ),
                        ),
                      ),
                      QsChestFrames(open: _claimedToday, size: 212),
                    ],
                  ),
                ),
                const SizedBox(height: QsSpace.md),
                Text(
                  _claimedToday ? 'الصندوق اتفتح' : 'صندوق النهاردة جاهز',
                  style: QsType.cardTitle(t),
                ),
                const SizedBox(height: 4),
                Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    QsPill(label: '+$coins عملة', icon: Icons.monetization_on_rounded, tone: QsPillTone.coral, filled: true),
                    const SizedBox(width: QsSpace.xs),
                    QsPill(label: '+$points خبرة', icon: Icons.bolt_rounded, tone: QsPillTone.teal, filled: true),
                  ],
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: QsSpace.md),
        QsPrimaryButton(
          label: _claimedToday ? 'تعالى بكرة' : 'افتح الصندوق',
          icon: _claimedToday ? Icons.check_rounded : Icons.lock_open_rounded,
          busy: _claiming,
          onPressed: _claimedToday ? null : _claim,
        ),
        if (_drift != null) ...[
          const SizedBox(height: QsSpace.sm),
          Text(_drift!, style: QsType.small(t).copyWith(color: t.coral), textAlign: TextAlign.center),
        ],
        if (_note != null) ...[
          const SizedBox(height: QsSpace.sm),
          Text(_note!, style: QsType.small(t), textAlign: TextAlign.center),
        ],
        const SizedBox(height: QsSpace.lg),
        QsCard(
          padding: const EdgeInsets.all(QsSpace.md),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('السلسلة', style: QsType.cardTitle(t)),
              const SizedBox(height: 4),
              Text(
                _claimedToday
                    ? 'يوم $day من سبعة. كمّل كل يوم ووصل لصندوق الـ150 عملة.'
                    : 'لسه ما فتحتش صندوق النهاردة. اليوم اللي جاي في السلسلة هو يوم $day.',
                style: QsType.small(t),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

/// The seven-day strip: what each day of the cycle pays.
class _CycleStrip extends StatelessWidget {
  const _CycleStrip({required this.day, required this.claimedToday});

  final int day;
  final bool claimedToday;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return Row(
      children: [
        for (var index = 0; index < 7; index++) ...[
          if (index > 0) const SizedBox(width: QsSpace.xs),
          Expanded(
            child: Builder(
              builder: (context) {
                final number = index + 1;
                final done = number < day || (number == day && claimedToday);
                final current = number == day && !claimedToday;
                return Container(
                  padding: const EdgeInsets.symmetric(vertical: QsSpace.sm),
                  decoration: BoxDecoration(
                    color: current ? t.primary : t.surface,
                    borderRadius: BorderRadius.circular(QsRadius.tile / 2),
                    border: Border.all(color: current ? t.primary : t.border),
                  ),
                  child: Column(
                    children: [
                      Text(
                        '$number',
                        style: QsType.micro(t).copyWith(
                          color: current ? t.ivory : t.muted,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Icon(
                        done ? Icons.check_circle_rounded : Icons.monetization_on_rounded,
                        size: 13,
                        color: current
                            ? t.ivory
                            : done
                                ? t.primary
                                : t.muted.withValues(alpha: .55),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        '${mysteryBoxCoins[index]}',
                        style: QsType.micro(t).copyWith(
                          color: current ? t.ivory : t.muted,
                          fontSize: 10,
                        ),
                      ),
                    ],
                  ),
                );
              },
            ),
          ),
        ],
      ],
    );
  }
}

/// The chest itself, drawn from the tokens so it holds up on both themes.
