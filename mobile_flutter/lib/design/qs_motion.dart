import 'package:flutter/material.dart';

import 'qs_tokens.dart';

/// True when the platform asks for less motion.
///
/// The web honours `prefers-reduced-motion` for its shimmer and entrances, so
/// the native build reads the same switch (`MediaQuery.disableAnimations`).
bool qsReduceMotion(BuildContext context) => MediaQuery.maybeDisableAnimationsOf(context) ?? false;

/// Fade + rise entrance, a port of the web's `fade-in` keyframe and the
/// staggered reveal used by the dashboard cards.
class QsEntrance extends StatefulWidget {
  const QsEntrance({super.key, required this.child, this.index = 0, this.duration = QsMotion.entrance, this.offset = 12});

  final Widget child;
  final int index;
  final Duration duration;

  /// Starting vertical offset in logical pixels (the web uses 10px).
  final double offset;

  @override
  State<QsEntrance> createState() => _QsEntranceState();
}

class _QsEntranceState extends State<QsEntrance> with SingleTickerProviderStateMixin {
  late final AnimationController _controller;
  late Animation<double> _opacity;
  late Animation<Offset> _offset;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(vsync: this, duration: widget.duration);
    _build();
    _controller.forward();
  }

  void _build() {
    final start = (widget.index * QsMotion.stagger / widget.duration.inMilliseconds).clamp(0.0, 0.6);
    final curve = CurvedAnimation(parent: _controller, curve: Interval(start, 1, curve: QsMotion.easeOutExpo));
    _opacity = curve;
    _offset = Tween<Offset>(begin: Offset(0, widget.offset / 100), end: Offset.zero).animate(curve);
  }

  @override
  void didUpdateWidget(covariant QsEntrance oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.index != widget.index || oldWidget.duration != widget.duration) {
      _build();
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (qsReduceMotion(context)) return widget.child;
    return FadeTransition(
      opacity: _opacity,
      child: SlideTransition(position: _offset, child: widget.child),
    );
  }
}

/// Press feedback shared by every tappable card and button: the web's
/// `active:scale-[0.98]` with a 200ms transition.
class QsPressable extends StatefulWidget {
  const QsPressable({super.key, required this.child, this.onTap, this.scale = 0.98, this.borderRadius = QsRadius.card});

  final Widget child;
  final VoidCallback? onTap;
  final double scale;
  final double borderRadius;

  @override
  State<QsPressable> createState() => _QsPressableState();
}

class _QsPressableState extends State<QsPressable> {
  bool _pressed = false;

  void _set(bool value) {
    if (!mounted || value == _pressed) return;
    setState(() => _pressed = value);
  }

  @override
  Widget build(BuildContext context) {
    final reduced = qsReduceMotion(context);
    Widget child = AnimatedScale(
      scale: _pressed && !reduced ? widget.scale : 1,
      duration: QsMotion.press,
      curve: QsMotion.easeOut,
      child: widget.child,
    );
    child = Listener(
      onPointerDown: (_) => _set(true),
      onPointerUp: (_) => _set(false),
      onPointerCancel: (_) => _set(false),
      child: child,
    );
    if (widget.onTap == null) return child;
    return GestureDetector(behavior: HitTestBehavior.opaque, onTap: widget.onTap, child: child);
  }
}

/// Sweeping highlight used by skeleton blocks: `quizspace-skeleton-shimmer`
/// (1.65s ease-in-out, infinite), tinted with the theme accent in dark mode.
class QsShimmer extends StatefulWidget {
  const QsShimmer({super.key, required this.child, this.enabled = true});

  final Widget child;
  final bool enabled;

  @override
  State<QsShimmer> createState() => _QsShimmerState();
}

class _QsShimmerState extends State<QsShimmer> with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(vsync: this, duration: QsMotion.shimmer);

  @override
  void initState() {
    super.initState();
    if (widget.enabled) _controller.repeat();
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (!widget.enabled || qsReduceMotion(context)) return widget.child;
    final t = context.qs;
    final highlight = t.isDark ? t.secondary.withValues(alpha: .12) : Colors.white.withValues(alpha: .55);
    return AnimatedBuilder(
      animation: _controller,
      child: widget.child,
      builder: (context, child) {
        final slide = _controller.value * 2 - 1; // -1 -> 1
        return ShaderMask(
          blendMode: BlendMode.srcATop,
          shaderCallback: (rect) => LinearGradient(
            begin: Alignment(slide - .6, 0),
            end: Alignment(slide + .6, 0),
            colors: [Colors.transparent, highlight, Colors.transparent],
            stops: const [0.2, 0.5, 0.8],
          ).createShader(rect),
          child: child,
        );
      },
    );
  }
}
