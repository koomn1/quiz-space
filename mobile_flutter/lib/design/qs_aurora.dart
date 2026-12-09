import 'dart:math' as math;

import 'package:flutter/material.dart';

/// A slow aurora behind a screen: four wide bands of brand colour drifting
/// across a dark field, the way a shader-driven web background does, but drawn
/// with gradients and one animation controller so it costs no shader compile
/// and no webview.
///
/// One effect, done calmly: it moves over about twenty seconds, it never
/// flashes, and the contrast stays low enough for text to sit on top of it.
class QsAurora extends StatefulWidget {
  const QsAurora({
    super.key,
    this.colors = const [Color(0xFF2AC3BB), Color(0xFF007472), Color(0xFFEE8361), Color(0xFF8BAEAD)],
    this.background = const Color(0xFF031717),
    this.intensity = 1,
  });

  final List<Color> colors;
  final Color background;
  final double intensity;

  @override
  State<QsAurora> createState() => _QsAuroraState();
}

class _QsAuroraState extends State<QsAurora> with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(vsync: this, duration: const Duration(seconds: 24))..repeat();

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return RepaintBoundary(
      child: AnimatedBuilder(
        animation: _controller,
        builder: (context, _) => CustomPaint(
          painter: _AuroraPainter(
            t: _controller.value,
            colors: widget.colors,
            background: widget.background,
            intensity: widget.intensity,
          ),
          size: Size.infinite,
        ),
      ),
    );
  }
}

class _AuroraPainter extends CustomPainter {
  const _AuroraPainter({required this.t, required this.colors, required this.background, required this.intensity});

  final double t;
  final List<Color> colors;
  final Color background;
  final double intensity;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.drawRect(Offset.zero & size, Paint()..color = background);

    // Four curtains, each on its own slow orbit so the pattern never repeats
    // visibly inside a session.
    final bands = [
      (colors[0], .12, .28, .95, 0.0),
      (colors[1], .78, .12, 1.15, .35),
      (colors[2], .30, .92, .85, .62),
      (colors[3], .92, .74, .70, .85),
    ];
    for (final band in bands) {
      final phase = (t + band.$5) * 2 * math.pi;
      final cx = size.width * (band.$2 + .07 * math.sin(phase));
      final cy = size.height * (band.$3 + .05 * math.cos(phase * .8));
      final radius = size.shortestSide * band.$4 * (1 + .06 * math.sin(phase * 1.3));
      final alpha = (.20 * intensity).clamp(0.0, 1.0);
      canvas.drawCircle(
        Offset(cx, cy),
        radius,
        Paint()
          ..shader = RadialGradient(colors: [
            band.$1.withValues(alpha: alpha),
            band.$1.withValues(alpha: 0),
          ]).createShader(Rect.fromCircle(center: Offset(cx, cy), radius: radius)),
      );
    }

    // A vignette so the edges stay quiet under the type.
    canvas.drawRect(
      Offset.zero & size,
      Paint()
        ..shader = RadialGradient(
          radius: .85,
          colors: [Colors.transparent, background.withValues(alpha: .55)],
        ).createShader(Offset.zero & size),
    );
  }

  @override
  bool shouldRepaint(_AuroraPainter old) => old.t != t;
}
