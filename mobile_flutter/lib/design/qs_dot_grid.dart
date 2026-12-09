import 'dart:math' as math;

import 'package:flutter/material.dart';

/// A field of dots that leans away from the pointer, the way React Bits' Dot
/// Grid does: graph paper that reacts to a finger instead of a flat gradient.
///
/// The pointer is tracked as a fraction of the box, so the same widget works at
/// any size. With no finger down the field drifts slowly on its own, which is
/// what makes the login feel alive before anyone touches it.
class QsDotGrid extends StatefulWidget {
  const QsDotGrid({
    super.key,
    this.background = const Color(0xFF041820),
    this.dot = const Color(0xFF2AC3BB),
    this.spacing = 26,
    this.radius = 1.3,
    this.reach = 150,
    this.push = 11,
  });

  final Color background;
  final Color dot;
  final double spacing;
  final double radius;

  /// How far the lean reaches from the pointer, in logical pixels.
  final double reach;

  /// How far a dot can move, in logical pixels.
  final double push;

  @override
  State<QsDotGrid> createState() => _QsDotGridState();
}

class _QsDotGridState extends State<QsDotGrid> with SingleTickerProviderStateMixin {
  late final AnimationController _idle = AnimationController(vsync: this, duration: const Duration(seconds: 18))..repeat();
  Offset? _pointer;

  @override
  void dispose() {
    _idle.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        final size = Size(constraints.maxWidth, constraints.maxHeight);
        return Listener(
          behavior: HitTestBehavior.translucent,
          onPointerDown: (e) => setState(() => _pointer = e.localPosition),
          onPointerMove: (e) => setState(() => _pointer = e.localPosition),
          onPointerUp: (_) => setState(() => _pointer = null),
          onPointerCancel: (_) => setState(() => _pointer = null),
          child: RepaintBoundary(
            child: AnimatedBuilder(
              animation: _idle,
              builder: (context, _) {
                final pointer = _pointer ??
                    Offset(
                      size.width * (.5 + .26 * math.sin(_idle.value * 2 * math.pi)),
                      size.height * (.42 + .18 * math.cos(_idle.value * 2 * math.pi)),
                    );
                return CustomPaint(
                  size: size,
                  painter: _DotGridPainter(
                    pointer: pointer,
                    background: widget.background,
                    dot: widget.dot,
                    spacing: widget.spacing,
                    radius: widget.radius,
                    reach: widget.reach,
                    push: widget.push,
                    active: _pointer != null,
                  ),
                );
              },
            ),
          ),
        );
      },
    );
  }
}

class _DotGridPainter extends CustomPainter {
  const _DotGridPainter({
    required this.pointer,
    required this.background,
    required this.dot,
    required this.spacing,
    required this.radius,
    required this.reach,
    required this.push,
    required this.active,
  });

  final Offset pointer;
  final Color background;
  final Color dot;
  final double spacing;
  final double radius;
  final double reach;
  final double push;
  final bool active;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.drawRect(Offset.zero & size, Paint()..color = background);
    final paint = Paint();
    final reachSq = reach * reach;
    for (var y = spacing / 2; y < size.height; y += spacing) {
      for (var x = spacing / 2; x < size.width; x += spacing) {
        final base = Offset(x, y);
        final delta = base - pointer;
        final dSq = delta.dx * delta.dx + delta.dy * delta.dy;
        var at = base;
        var scale = 1.0;
        var alpha = active ? .26 : .22;
        if (dSq < reachSq) {
          final d = math.sqrt(dSq);
          final falloff = 1 - d / reach;
          final lean = falloff * falloff * push;
          at = d == 0 ? base : base + delta / d * lean;
          scale = 1 + .55 * falloff;
          alpha = alpha + .55 * falloff;
        }
        paint.color = dot.withValues(alpha: alpha.clamp(0.0, 1.0));
        canvas.drawCircle(at, radius * scale, paint);
      }
    }
    // A soft teal pool under the pointer, so the field reads as lit rather than
    // uniformly printed.
    canvas.drawCircle(
      pointer,
      reach * .85,
      Paint()
        ..shader = RadialGradient(colors: [
          dot.withValues(alpha: active ? .10 : .06),
          dot.withValues(alpha: 0),
        ]).createShader(Rect.fromCircle(center: pointer, radius: reach * .85)),
    );
  }

  @override
  bool shouldRepaint(_DotGridPainter old) => old.pointer != pointer || old.active != active;
}
