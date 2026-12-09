import 'dart:ui' as ui;

import 'package:flutter/material.dart';

import 'qs_tokens.dart';

/// A line of text that arrives out of blur and stays crisp: one pass on the
/// first build, no loop, so the greeting lands rather than pulses.
class QsBlurText extends StatefulWidget {
  const QsBlurText({super.key, required this.text, required this.style, this.duration = const Duration(milliseconds: 820)});

  final String text;
  final TextStyle style;
  final Duration duration;

  @override
  State<QsBlurText> createState() => _QsBlurTextState();
}

class _QsBlurTextState extends State<QsBlurText> with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(vsync: this, duration: widget.duration)..forward();
  late final Animation<double> _curve = CurvedAnimation(parent: _controller, curve: const Cubic(.16, 1, .3, 1));

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _curve,
      builder: (context, child) {
        final v = _curve.value;
        final sigma = (1 - v) * 9;
        return Opacity(
          opacity: .25 + .75 * v,
          child: Transform.translate(
            offset: Offset(0, (1 - v) * 8),
            child: ImageFiltered(
              imageFilter: ui.ImageFilter.blur(sigmaX: sigma, sigmaY: sigma),
              child: child,
            ),
          ),
        );
      },
      child: Text(widget.text, style: widget.style),
    );
  }
}

/// A card lit by a spotlight that follows the pointer, with the edge nearest
/// the light catching a highlight. React Bits' Spotlight Card, in Flutter.
class QsSpotlightCard extends StatefulWidget {
  const QsSpotlightCard({
    super.key,
    required this.child,
    this.onTap,
    this.radius = 20,
    this.spot = 180,
  });

  final Widget child;
  final VoidCallback? onTap;
  final double radius;
  final double spot;

  @override
  State<QsSpotlightCard> createState() => _QsSpotlightCardState();
}

class _QsSpotlightCardState extends State<QsSpotlightCard> {
  Offset? _spot;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return LayoutBuilder(
      builder: (context, constraints) {
        return Listener(
          onPointerDown: (e) => setState(() => _spot = e.localPosition),
          onPointerMove: (e) => setState(() => _spot = e.localPosition),
          onPointerUp: (_) => setState(() => _spot = null),
          onPointerCancel: (_) => setState(() => _spot = null),
          child: GestureDetector(
            onTap: widget.onTap,
            child: CustomPaint(
              painter: _SpotlightPainter(
                spot: _spot,
                radius: widget.radius,
                reach: widget.spot,
                surface: t.surface,
                border: t.border,
                light: t.secondary,
              ),
              child: widget.child,
            ),
          ),
        );
      },
    );
  }
}

class _SpotlightPainter extends CustomPainter {
  const _SpotlightPainter({
    required this.spot,
    required this.radius,
    required this.reach,
    required this.surface,
    required this.border,
    required this.light,
  });

  final Offset? spot;
  final double radius;
  final double reach;
  final Color surface;
  final Color border;
  final Color light;

  @override
  void paint(Canvas canvas, Size size) {
    final rrect = RRect.fromRectAndRadius(Offset.zero & size, Radius.circular(radius));
    canvas.save();
    canvas.clipRRect(rrect);
    canvas.drawRect(Offset.zero & size, Paint()..color = surface);
    if (spot != null) {
      final s = spot!;
      canvas.drawCircle(
        s,
        reach,
        Paint()
          ..shader = RadialGradient(colors: [
            light.withValues(alpha: .20),
            light.withValues(alpha: .05),
            light.withValues(alpha: 0),
          ], stops: const [0, .45, 1]).createShader(Rect.fromCircle(center: s, radius: reach)),
      );
    }
    canvas.restore();
    canvas.drawRRect(
      rrect,
      Paint()
        ..color = border
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1,
    );
    // The edge nearest the light picks up the colour.
    if (spot != null) {
      canvas.drawRRect(
        rrect.deflate(.5),
        Paint()
          ..shader = RadialGradient(colors: [
            light.withValues(alpha: .75),
            light.withValues(alpha: 0),
          ]).createShader(Rect.fromCircle(center: spot!, radius: reach * .95))
          ..style = PaintingStyle.stroke
          ..strokeWidth = 1.2,
      );
    }
  }

  @override
  bool shouldRepaint(_SpotlightPainter old) => old.spot != spot;
}
