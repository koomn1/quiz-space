import 'dart:math' as math;
import 'package:flutter/material.dart';

/// The daily chest, drawn with the same geometry and the same two gradients as
/// the web's illustrated chest (`src/components/rewards/MysteryChestRoom.tsx`,
/// the SVG it keeps behind its 3D model): teal body, gold straps, gold domed
/// lid, dark lock with a teal keyhole, ground shadow, and the teal halo behind
/// it. The lid swings up and back when the chest opens, so the app's chest is
/// the same object the site shows instead of a flat rounded box.
class QsChestArt extends StatelessWidget {
  const QsChestArt({super.key, required this.open, this.size = 150});

  final bool open;
  final double size;

  @override
  Widget build(BuildContext context) {
    return TweenAnimationBuilder<double>(
      tween: Tween<double>(begin: open ? 1 : 0, end: open ? 1 : 0),
      duration: const Duration(milliseconds: 620),
      curve: const Cubic(.16, 1, .3, 1),
      builder: (context, value, _) => SizedBox(
        width: size,
        height: size * 140 / 160,
        child: Stack(
          alignment: Alignment.center,
          children: [
            Container(
              width: size * .95,
              height: size * .95,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                gradient: RadialGradient(colors: [
                  const Color(0xFF2AC3BB).withValues(alpha: open ? .40 : .28),
                  const Color(0xFF2AC3BB).withValues(alpha: 0),
                ]),
              ),
            ),
            CustomPaint(
              size: Size(size, size * 140 / 160),
              painter: _ChestPainter(open: value),
            ),
          ],
        ),
      ),
    );
  }
}

class _ChestPainter extends CustomPainter {
  const _ChestPainter({required this.open});

  /// 0 closed, 1 fully open.
  final double open;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.save();
    canvas.scale(size.width / 160, size.height / 140);

    const bodyGrad = LinearGradient(
      begin: Alignment(-.8, -.5),
      end: Alignment(.8, .6),
      colors: [Color(0xFF007472), Color(0xFF032525), Color(0xFF011313)],
      stops: [0, .6, 1],
    );
    const goldGrad = LinearGradient(
      begin: Alignment(-.85, -.85),
      end: Alignment(.85, .85),
      colors: [Color(0xFFFDE68A), Color(0xFFF59E0B), Color(0xFF92400E)],
      stops: [0, .5, 1],
    );
    final bodyRect = Rect.fromLTWH(25, 65, 110, 60);
    final bodyRRect = RRect.fromRectAndRadius(bodyRect, const Radius.circular(8));

    // Ground shadow.
    canvas.drawOval(
      Rect.fromCenter(center: const Offset(80, 132), width: 120, height: 12),
      Paint()..color = const Color(0x66000000),
    );

    // Base.
    final bodyPaint = Paint()..shader = bodyGrad.createShader(bodyRect);
    canvas.drawRRect(bodyRRect, bodyPaint);
    final goldStroke = Paint()
      ..shader = goldGrad.createShader(bodyRect)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 3;
    canvas.drawRRect(bodyRRect, goldStroke);

    // Vertical straps.
    final strapPaint = Paint()..shader = goldGrad.createShader(bodyRect);
    canvas.drawRect(const Rect.fromLTWH(45, 65, 12, 60), strapPaint);
    canvas.drawRect(const Rect.fromLTWH(103, 65, 12, 60), strapPaint);

    // Lid, hinged at the back edge.
    canvas.save();
    canvas.translate(0, -24 * open);
    canvas.translate(80, 65);
    canvas.rotate(-28 * math.pi / 180 * open);
    canvas.translate(-80, -65);

    final lid = Path()
      ..moveTo(20, 65)
      ..cubicTo(20, 40, 50, 30, 80, 30)
      ..cubicTo(110, 30, 140, 40, 140, 65)
      ..close();
    final lidRect = const Rect.fromLTWH(20, 30, 120, 35);
    canvas.drawPath(lid, Paint()..shader = goldGrad.createShader(lidRect));
    canvas.drawPath(
      lid,
      Paint()
        ..color = const Color(0xFFFDE68A)
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2.5,
    );
    final lightStrap = Paint()..color = const Color(0xFFFDE68A).withValues(alpha: .6);
    canvas.drawRect(const Rect.fromLTWH(45, 32, 12, 33), lightStrap);
    canvas.drawRect(const Rect.fromLTWH(103, 32, 12, 33), lightStrap);

    // Lock flap and keyhole.
    final lock = RRect.fromRectAndRadius(const Rect.fromLTWH(72, 55, 16, 18), const Radius.circular(4));
    canvas.drawRRect(lock, Paint()..color = const Color(0xFF031717));
    canvas.drawRRect(
      lock,
      Paint()
        ..color = const Color(0xFFFDE68A)
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2,
    );
    canvas.drawCircle(const Offset(80, 62), 3, Paint()..color = const Color(0xFF2AC3BB));
    canvas.restore();

    canvas.restore();
  }

  @override
  bool shouldRepaint(_ChestPainter old) => old.open != open;
}
