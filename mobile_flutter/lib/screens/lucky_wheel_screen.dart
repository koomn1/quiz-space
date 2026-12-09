// «عجلة الحظ» — the web's daily wheel on the app tokens. Eight slices, one spin
// a day, and the server picks the slice: the app asks for the winning index and
// only animates to it. Nothing here decides a prize or credits one.
import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../data/quizspace_repository.dart';
import '../models/reward_models.dart';
import '../design/qs_fonts.dart';
import '../design/qs_motion.dart';
import '../design/qs_tokens.dart';
import '../design/qs_widgets.dart';

/// One slice of the wheel. The label is what the slice says; the payout for the
/// same index is decided by the server.
class WheelSlice {
  const WheelSlice({required this.label, required this.color, required this.ink});
  final String label;
  final Color color;
  final Color ink;
}

const List<WheelSlice> wheelSlices = [
  WheelSlice(label: '+10 عملات', color: Color(0xFF007472), ink: Color(0xFFFCF6EE)),
  WheelSlice(label: '+25 XP', color: Color(0xFF2AC3BB), ink: Color(0xFF072424)),
  WheelSlice(label: '+50 عملة', color: Color(0xFFEE8361), ink: Color(0xFFFCF6EE)),
  WheelSlice(label: '+40 XP', color: Color(0xFFFBDFC7), ink: Color(0xFF072424)),
  WheelSlice(label: '+100 XP', color: Color(0xFF007472), ink: Color(0xFFFCF6EE)),
  WheelSlice(label: '+75 عملة', color: Color(0xFF2AC3BB), ink: Color(0xFF072424)),
  WheelSlice(label: '+15 عملة', color: Color(0xFFEE8361), ink: Color(0xFFFCF6EE)),
  WheelSlice(label: '+60 XP', color: Color(0xFFFBDFC7), ink: Color(0xFF072424)),
];

class LuckyWheelScreen extends StatefulWidget {
  const LuckyWheelScreen({super.key, this.spin, this.restingIndex = 0});

  /// Asks the server to roll and grant. Null until a claim is wired, and then
  /// the wheel does not spin at all rather than showing a prize it cannot pay.
  final Future<LuckyWheelResult> Function()? spin;

  /// Capture only: the angle the wheel rests at.
  final int restingIndex;

  @override
  State<LuckyWheelScreen> createState() => _LuckyWheelScreenState();
}

class _LuckyWheelScreenState extends State<LuckyWheelScreen> with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(vsync: this, duration: const Duration(milliseconds: 4800));
  late Animation<double> _turn = const AlwaysStoppedAnimation(0);
  int? _landed;
  LuckyWheelResult? _result;
  bool _asking = false;
  String? _note;

  @override
  void initState() {
    super.initState();
    _landed = null;
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  bool get _spinning => _controller.isAnimating;

  Future<void> _spin() async {
    final ask = widget.spin;
    if (ask == null || _spinning || _asking) return;
    setState(() {
      _asking = true;
      _note = null;
    });
    LuckyWheelResult result;
    try {
      result = await ask();
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _asking = false;
        _note = error is MobileSessionException && error.message.trim().isNotEmpty
            ? error.message
            : 'مقدرناش نلف العجلة دلوقتي. جرّب تاني.';
      });
      return;
    }
    if (!mounted) return;
    setState(() => _asking = false);
    if (!result.claimed) {
      setState(() => _note = 'لفة النهاردة اتاخدت. العجلة بتلف مرة كل يوم من نص الليل UTC.');
      return;
    }
    final index = result.segmentIndex;
    if (index < 0 || index >= wheelSlices.length) return;
    final from = _controller.value;
    final sliceAngle = 2 * math.pi / wheelSlices.length;
    // Turn so the winning slice sits under the pointer, with a couple of full
    // turns so it reads as a spin.
    final target = 2 * math.pi * 3 + (2 * math.pi - index * sliceAngle) - sliceAngle / 2;
    final tween = Tween<double>(begin: from, end: from + target);
    setState(() => _turn = CurvedAnimation(parent: _controller, curve: const Cubic(.16, 1, .3, 1)).drive(tween));
    await _controller.forward(from: 0);
    if (!mounted) return;
    setState(() {
      _landed = index;
      _result = result;
    });
    if (!mounted) return;
    setState(() => _landed = index);
  }

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final slice = wheelSlices[_landed ?? widget.restingIndex % wheelSlices.length];
    final ready = widget.spin != null;
    return ListView(
      padding: const EdgeInsets.fromLTRB(QsSpace.page, QsSpace.lg, QsSpace.page, QsSpace.xl),
      children: [
        Row(
          children: [
            QsIconTile(icon: Icons.casino_rounded, tone: t.primary),
            const SizedBox(width: QsSpace.sm),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('عجلة الحظ', style: QsType.cardTitle(t)),
                  Text('لفة واحدة كل يوم. السيرفر هو اللي بيحدد الجايزة.', style: QsType.micro(t)),
                ],
              ),
            ),
          ],
        ),
        const SizedBox(height: QsSpace.lg),
        QsEntrance(
          child: Center(
            child: SizedBox(
              width: 292,
              height: 292,
              child: Stack(
                alignment: Alignment.center,
                children: [
                  AnimatedBuilder(
                    animation: _controller,
                    builder: (context, _) => Transform.rotate(
                      angle: -_turn.value,
                      child: CustomPaint(
                        size: const Size(292, 292),
                        painter: _WheelPainter(tokens: t),
                      ),
                    ),
                  ),
                  // Hub and pointer.
                  Container(
                    width: 54,
                    height: 54,
                    decoration: BoxDecoration(
                      color: t.surface,
                      shape: BoxShape.circle,
                      border: Border.all(color: t.primary, width: 3),
                      boxShadow: [BoxShadow(color: t.primary.withValues(alpha: .28), blurRadius: 16)],
                    ),
                    child: Icon(Icons.star_rounded, color: t.gold, size: 26),
                  ),
                  Positioned(
                    top: 0,
                    child: CustomPaint(size: const Size(22, 26), painter: _PointerPainter(color: t.coral)),
                  ),
                ],
              ),
            ),
          ),
        ),
        const SizedBox(height: QsSpace.lg),
        QsCard(
          padding: const EdgeInsets.all(QsSpace.md),
          child: Row(
            children: [
              QsPill(label: '1 لفة كل يوم', icon: Icons.schedule_rounded, tone: QsPillTone.neutral),
              const Spacer(),
              if (_result != null)
                QsPill(label: slice.label, icon: Icons.auto_awesome_rounded, tone: QsPillTone.coral, filled: true)
              else
                Text(ready ? 'العجلة مستنية' : 'هنفعّلها قريب', style: QsType.micro(t)),
            ],
          ),
        ),
        const SizedBox(height: QsSpace.md),
        QsPrimaryButton(
          label: _landed != null ? 'لفة تانية بكرة' : 'لف العجلة',
          icon: Icons.refresh_rounded,
          busy: _asking || _spinning,
          onPressed: (!ready || _landed != null || _spinning) ? null : _spin,
        ),
        if (_result != null) ...[
          const SizedBox(height: QsSpace.md),
          QsCard(
            padding: const EdgeInsets.all(QsSpace.md),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceAround,
              children: [
                if (_result!.coinsAwarded > 0)
                  _Prize(label: 'عملات', value: '+${_result!.coinsAwarded}', color: t.coral),
                if (_result!.pointsAwarded > 0)
                  _Prize(label: 'خبرة', value: '+${_result!.pointsAwarded}', color: t.secondary),
                if (_result!.starsAwarded > 0)
                  _Prize(label: 'نجوم', value: '+${_result!.starsAwarded}', color: t.gold),
              ],
            ),
          ),
        ],
        if (_note != null) ...[
          const SizedBox(height: QsSpace.sm),
          Text(_note!, style: QsType.small(t), textAlign: TextAlign.center),
        ],
        if (!ready) ...[
          const SizedBox(height: QsSpace.sm),
          Text(
            'السيرفر هو اللي بيحدد الجايزة ويصرفها، والتطبيق بيلف على السلايس اللي رجعتله.',
            style: QsType.micro(t),
            textAlign: TextAlign.center,
          ),
        ],
      ],
    );
  }
}

class _WheelPainter extends CustomPainter {
  const _WheelPainter({required this.tokens});

  final QsTokens tokens;

  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width / 2, size.height / 2);
    final radius = size.width / 2;
    final sliceAngle = 2 * math.pi / wheelSlices.length;
    final rect = Rect.fromCircle(center: center, radius: radius);
    for (var index = 0; index < wheelSlices.length; index++) {
      final slice = wheelSlices[index];
      final start = -math.pi / 2 - sliceAngle / 2 + index * sliceAngle;
      canvas.drawArc(rect, start, sliceAngle, true, Paint()..color = slice.color);
      // Label, laid along the slice.
      final labelPainter = TextPainter(
        text: TextSpan(
          text: slice.label,
          style: TextStyle(fontFamily: QsFont.family, fontSize: 11, fontWeight: QsFont.heavy, color: slice.ink),
        ),
        textDirection: TextDirection.rtl,
      )..layout();
      // Sit the label in the middle of its slice, then run the text along the
      // rim. A label whose run would face left gets a half turn, the way a
      // printed wheel does it.
      final labelAngle = start + sliceAngle / 2;
      final flip = math.cos(labelAngle + math.pi / 2) < 0;
      canvas.save();
      canvas.translate(center.dx, center.dy);
      canvas.rotate(labelAngle);
      canvas.translate(radius * .58, 0);
      canvas.rotate(math.pi / 2 + (flip ? math.pi : 0));
      labelPainter.paint(canvas, Offset(-labelPainter.width / 2, -labelPainter.height / 2));
      canvas.restore();
    }
    canvas.drawCircle(center, radius - 1.5, Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 3
      ..color = tokens.surface);
    for (var index = 0; index < wheelSlices.length; index++) {
      final angle = -math.pi / 2 - sliceAngle / 2 + index * sliceAngle;
      final dot = center + Offset(math.cos(angle), math.sin(angle)) * (radius - 10);
      canvas.drawCircle(dot, 2.6, Paint()..color = tokens.ivory.withValues(alpha: .8));
    }
  }

  @override
  bool shouldRepaint(covariant _WheelPainter oldDelegate) => oldDelegate.tokens != tokens;
}

class _PointerPainter extends CustomPainter {
  const _PointerPainter({required this.color});

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final path = Path()
      ..moveTo(size.width / 2, size.height)
      ..lineTo(0, 0)
      ..lineTo(size.width, 0)
      ..close();
    canvas.drawPath(path, Paint()..color = color);
  }

  @override
  bool shouldRepaint(covariant _PointerPainter oldDelegate) => oldDelegate.color != color;
}

class _Prize extends StatelessWidget {
  const _Prize({required this.label, required this.value, required this.color});

  final String label;
  final String value;
  final Color color;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return Column(
      children: [
        Text(label, style: QsType.micro(t)),
        const SizedBox(height: 2),
        Directionality(
          textDirection: TextDirection.ltr,
          child: Text(value, style: QsType.cardTitle(t).copyWith(color: color, fontFamily: QsFont.family)),
        ),
      ],
    );
  }
}
