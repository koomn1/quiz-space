import 'dart:math' as math;

import 'package:flutter/material.dart';

/// A sparse star field with fog at the top and the bottom, so the stars never
/// end on a hard edge against the page.
///
/// Deliberately plain: small points, a handful of slightly brighter ones, and
/// two soft fades. No nebula clouds, no coloured blooms: the reference the owner
/// sent is a quiet field, and a busy sky behind a form is noise.
class GalaxyBackdrop extends StatefulWidget {
  const GalaxyBackdrop({
    super.key,
    required this.fogColor,
    required this.starColor,
    this.sparkColor,
    this.starCount = 96,
    this.midFog = .48,
    this.animate = true,
  });

  /// The page colour the fog fades into. Both fades end here, so the field has
  /// no boundary anywhere on the screen.
  final Color fogColor;

  /// Most stars are this colour at low alpha.
  final Color starColor;

  /// A few stars take this colour, brighter, for the field to have depth.
  final Color? sparkColor;

  final int starCount;

  /// Where the fog starts, as a fraction of the height. From here down it
  /// thickens to solid at the bottom edge, so the card sits in fog and the
  /// bottom of the screen has no field edge at all.
  final double midFog;

  /// Off for still frames and for tests; on for the running app.
  final bool animate;

  @override
  State<GalaxyBackdrop> createState() => _GalaxyBackdropState();
}

class _GalaxyBackdropState extends State<GalaxyBackdrop> with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: const Duration(seconds: 14),
  );

  @override
  void initState() {
    super.initState();
    if (widget.animate) _controller.repeat();
  }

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
          painter: _GalaxyPainter(
            phase: widget.animate ? _controller.value : 0,
            starColor: widget.starColor,
            sparkColor: widget.sparkColor ?? widget.starColor,
            fogColor: widget.fogColor,
            starCount: widget.starCount,
            midFog: widget.midFog,
          ),
          size: Size.infinite,
        ),
      ),
    );
  }
}

class _GalaxyPainter extends CustomPainter {
  _GalaxyPainter({
    required this.phase,
    required this.starColor,
    required this.sparkColor,
    required this.fogColor,
    required this.starCount,
    required this.midFog,
  });

  final double phase;
  final Color starColor;
  final Color sparkColor;
  final Color fogColor;
  final int starCount;

  /// Where the fog starts, as a fraction of the height. From here down it
  /// thickens to solid at the bottom edge, so the card sits in fog and the
  /// bottom of the screen has no field edge at all.
  final double midFog;

  @override
  void paint(Canvas canvas, Size size) {
    // A fixed seed: the sky is the same sky every launch, so the screen does
    // not shuffle under the user's eyes when the page rebuilds.
    final random = math.Random(20261210);
    final paint = Paint()..style = PaintingStyle.fill;

    for (var i = 0; i < starCount; i++) {
      final x = random.nextDouble() * size.width;
      final y = random.nextDouble() * size.height;
      // Most stars are tiny. One in nine is a touch brighter and wider, which
      // is what makes a field read as sky rather than as dust.
      final bright = i % 9 == 0;
      final radius = bright ? 0.9 + random.nextDouble() * 0.9 : 0.35 + random.nextDouble() * 0.55;
      final twinkle = 0.72 + 0.28 * math.sin(phase * 2 * math.pi + i * 0.7);
      final base = bright ? 0.85 : 0.42;
      final alpha = (base * twinkle).clamp(0.0, 1.0);

      paint.color = (bright ? sparkColor : starColor).withValues(alpha: alpha);
      canvas.drawCircle(Offset(x, y), radius, paint);

      if (bright) {
        // A soft halo on the brighter stars only, at a very low alpha.
        paint.color = sparkColor.withValues(alpha: alpha * 0.12);
        canvas.drawCircle(Offset(x, y), radius * 4.2, paint);
      }
    }

    _fog(canvas, size);
  }

  void _fog(Canvas canvas, Size size) {
    // No fog at the top: the field runs clean to the top edge of the screen.
    // From the middle down it starts thin and thickens to solid at the bottom,
    // so the card sits in it and the bottom edge has no field on it at all.
    final lower = Rect.fromLTWH(0, size.height * midFog, size.width, size.height * (1 - midFog));
    canvas.drawRect(
      lower,
      Paint()
        ..shader = LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [fogColor.withValues(alpha: 0), fogColor.withValues(alpha: .62), fogColor],
          stops: const [0, .55, 1],
        ).createShader(lower),
    );
  }

  @override
  bool shouldRepaint(_GalaxyPainter old) =>
      old.phase != phase ||
      old.starColor != starColor ||
      old.sparkColor != sparkColor ||
      old.fogColor != fogColor ||
      old.starCount != starCount ||
      old.midFog != midFog;
}
