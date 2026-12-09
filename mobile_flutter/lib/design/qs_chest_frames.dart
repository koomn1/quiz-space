import 'dart:async';

import 'package:flutter/material.dart';

/// The chest is the web's own model, rendered frame by frame in one light setup
/// and played here as a still sequence. It keeps the object the user asked for
/// instead of a drawing of it, and the same frames serve both themes.
class QsChestFrames extends StatefulWidget {
  const QsChestFrames({super.key, required this.open, this.size = 160, this.frameDuration = const Duration(milliseconds: 45)});

  final bool open;
  final double size;
  final Duration frameDuration;

  @override
  State<QsChestFrames> createState() => _QsChestFramesState();
}

class _QsChestFramesState extends State<QsChestFrames> {
  static const _lastFrame = 12;
  Timer? _timer;
  int _frame = 0;

  @override
  void initState() {
    super.initState();
    if (widget.open) _play();
  }

  @override
  void didUpdateWidget(QsChestFrames old) {
    super.didUpdateWidget(old);
    if (old.open == widget.open) return;
    if (widget.open) {
      _play();
    } else {
      _timer?.cancel();
      setState(() => _frame = 0);
    }
  }

  void _play() {
    _timer?.cancel();
    setState(() => _frame = 0);
    _timer = Timer.periodic(widget.frameDuration, (timer) {
      if (!mounted) return;
      if (_frame >= _lastFrame) {
        timer.cancel();
        return;
      }
      setState(() => _frame += 1);
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final rig = Theme.of(context).brightness == Brightness.dark ? 'dark' : 'light';
    final index = _frame.toString().padLeft(2, '0');
    return SizedBox(
      width: widget.size,
      height: widget.size,
      child: Image.asset(
        'assets/chest/chest-$rig-$index.png',
        fit: BoxFit.contain,
        filterQuality: FilterQuality.high,
        gaplessPlayback: true,
      ),
    );
  }
}
