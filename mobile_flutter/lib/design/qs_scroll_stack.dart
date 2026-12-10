import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';

/// A deck of cards that pile up as the page scrolls, the React Bits scroll-stack
/// the owner asked for, kept simple.
///
/// Each card sits [step] below the one before it, so they overlap into a deck
/// rather than a list. As the deck rises through the viewport each card lifts a
/// little and shrinks, which is what gives the pile its depth. It is a plain
/// sliver box, not a pinned header: the page ends where the deck ends, with no
/// empty screen under it.
class ScrollStack extends StatefulWidget {
  const ScrollStack({
    super.key,
    required this.controller,
    required this.cards,
    required this.cardExtent,
    this.step = 104,
    this.maxWidth = 430,
    this.padding = const EdgeInsets.symmetric(horizontal: 22),
  });

  /// The page's own scroll controller: the deck's motion is a function of how
  /// far the page has scrolled, so it needs no controller of its own.
  final ScrollController controller;

  final List<Widget> cards;

  /// The height of one card.
  final double cardExtent;

  /// How far each card sits below the previous one. Smaller means a tighter
  /// deck; it has to leave enough of each card showing to read as a stack.
  final double step;

  final double maxWidth;
  final EdgeInsets padding;

  @override
  State<ScrollStack> createState() => _ScrollStackState();
}

class _ScrollStackState extends State<ScrollStack> {
  final GlobalKey _deckKey = GlobalKey();

  /// The scroll offset at which the deck's top reaches the top of the viewport.
  double _revealAt = double.infinity;

  @override
  void initState() {
    super.initState();
    widget.controller.addListener(_onScroll);
    WidgetsBinding.instance.addPostFrameCallback((_) => _measure());
  }

  @override
  void didUpdateWidget(ScrollStack old) {
    if (old.controller != widget.controller) {
      old.controller.removeListener(_onScroll);
      widget.controller.addListener(_onScroll);
    }
    super.didUpdateWidget(old);
  }

  @override
  void dispose() {
    widget.controller.removeListener(_onScroll);
    super.dispose();
  }

  void _onScroll() {
    if (mounted) setState(() {});
  }

  void _measure() {
    final box = _deckKey.currentContext?.findRenderObject() as RenderBox?;
    if (box == null || !box.hasSize || !mounted) return;
    final viewport = RenderAbstractViewport.maybeOf(box);
    if (viewport == null) return;
    final reveal = viewport.getOffsetToReveal(box, 0).offset;
    if (reveal != _revealAt) setState(() => _revealAt = reveal);
  }

  @override
  Widget build(BuildContext context) {
    final count = widget.cards.length;
    if (count == 0) return const SizedBox.shrink();
    final height = widget.cardExtent + widget.step * (count - 1);
    final scrolled = widget.controller.hasClients ? widget.controller.offset : 0.0;

    return Padding(
      padding: widget.padding,
      child: Center(
        child: ConstrainedBox(
          constraints: BoxConstraints(maxWidth: widget.maxWidth),
          child: SizedBox(
            key: _deckKey,
            height: height,
            child: Stack(
              children: [
                for (var index = 0; index < count; index++)
                  Positioned(
                    top: index * widget.step,
                    left: 0,
                    right: 0,
                    height: widget.cardExtent,
                    child: _Lifted(
                      // How far this card has risen past the top of the screen.
                      progress: ((scrolled - (_revealAt + index * widget.step)) / widget.cardExtent).clamp(0.0, 1.0),
                      child: widget.cards[index],
                    ),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _Lifted extends StatelessWidget {
  const _Lifted({required this.progress, required this.child});

  final double progress;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    if (progress == 0) return child;
    return Transform.translate(
      offset: Offset(0, -progress * 18),
      child: Transform.scale(
        scale: 1 - progress * 0.04,
        alignment: Alignment.topCenter,
        child: child,
      ),
    );
  }
}
