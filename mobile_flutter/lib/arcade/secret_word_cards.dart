// The five cards of «كلمة السر», drawn to the owner's design file.
//
// The screen keeps the game: which stage is open, what has been found, what the
// hints have filled. These cards only draw. Every measurement here is a number
// from the file, kept in [SwDesign] so a change is one line rather than a hunt
// through the widgets.
//
// The file is a light design: cream page, white cards, one hairline. Every
// colour here comes from [SwPalette], which holds the file's values for the
// light theme and the same roles in the app's own dark tokens, so the page is
// readable in both rather than inverting into white on white.
import 'package:flutter/material.dart';

import '../design/qs_game_type.dart';
import '../design/qs_tokens.dart';

/// The file's own values: page, cards, squircle, pills, slots, tray.
class SwDesign {
  const SwDesign._();

  /// The page the cards sit on.
  static const Color page = Color(0xFFF3F6F4);

  /// A card: white, 20 radius, one hairline, and the file's soft shadow.
  static const Color card = Color(0xFFFFFFFF);
  static const Color cardBorder = Color(0xFFDCE5DF);
  static const double cardRadius = 20;
  static const List<BoxShadow> cardShadow = [
    BoxShadow(color: Color(0x0A14241D), blurRadius: 10, offset: Offset(0, 2)),
  ];

  /// The header's leaf mark.
  static const Color markFill = Color(0xFFE6F4EF);
  static const Color markBorder = Color(0xFFC9E5DA);
  static const double markSize = 42;
  static const double markRadius = 13;

  /// The hint badge, and the pills beside it.
  static const Color hintFill = Color(0xFFFEF3C7);
  static const Color hintBorder = Color(0xFFFDE68A);
  static const Color hintText = Color(0xFF92400E);

  /// The board's frame and the line between two cells.
  static const Color boardBorder = Color(0xFFC5D3CA);
  static const Color cellHairline = Color(0xFFE2E8E4);
  static const double boardRadius = 16;
  static const double boardMaxSide = 470;

  /// The password card's ochre squircle, its amber edge, and the slot states.
  static const Color keyFill = Color(0xFFFEF3C7);
  static const Color keyBorder = Color(0xFFFDE68A);
  static const Color keyText = Color(0xFFB45309);
  static const Color slotDashed = Color(0xFFC5D3CA);
  static const Color hintSlotText = Color(0xFF4D7C0F);
  static const Color hintSlotFill = Color(0xFFECFCCB);
  static const Color hintSlotBorder = Color(0xFF365314);

  /// The letters on the board: 1.12rem to 1.52rem, 700.
  static double letterSize(double width) {
    final size = width * .035;
    if (size < 17.92) return 17.92;
    if (size > 24.32) return 24.32;
    return size;
  }
}

/// Every colour the five cards need, resolved for the theme in use.
///
/// The file's values are the light column. The dark column is not the light one
/// inverted: each role takes the token the rest of the app already uses for it
/// (canvas, surface, border, the amber and the olive), so a dark board reads as
/// the app's dark arcade rather than as a dimmed sheet of paper.
@immutable
class SwPalette {
  const SwPalette({
    required this.page,
    required this.card,
    required this.cardBorder,
    required this.cardShadow,
    required this.markFill,
    required this.markBorder,
    required this.markInk,
    required this.hintFill,
    required this.hintBorder,
    required this.hintText,
    required this.boardBorder,
    required this.cellHairline,
    required this.keyFill,
    required this.keyBorder,
    required this.keyText,
    required this.slotDashed,
    required this.hintSlotFill,
    required this.hintSlotBorder,
    required this.hintSlotText,
    required this.trayFill,
    required this.trayEdge,
    required this.trayShadow,
    required this.passwordBorder,
    required this.passwordOpenTop,
    required this.passwordOpenBottom,
    required this.liveBarBorder,
  });

  final Color page;
  final Color card;
  final Color cardBorder;
  final List<BoxShadow> cardShadow;
  final Color markFill;
  final Color markBorder;
  final Color markInk;
  final Color hintFill;
  final Color hintBorder;
  final Color hintText;
  final Color boardBorder;
  final Color cellHairline;
  final Color keyFill;
  final Color keyBorder;
  final Color keyText;
  final Color slotDashed;
  final Color hintSlotFill;
  final Color hintSlotBorder;
  final Color hintSlotText;
  final Color trayFill;
  final Color trayEdge;
  final Color trayShadow;
  final Color passwordBorder;
  final Color passwordOpenTop;
  final Color passwordOpenBottom;
  final Color liveBarBorder;

  static SwPalette of(BuildContext context) =>
      context.qs.isDark ? _dark : _light;

  /// The file's own values.
  static const SwPalette _light = SwPalette(
    page: SwDesign.page,
    card: SwDesign.card,
    cardBorder: SwDesign.cardBorder,
    cardShadow: SwDesign.cardShadow,
    markFill: SwDesign.markFill,
    markBorder: SwDesign.markBorder,
    markInk: Color(0xFF0F766E),
    hintFill: SwDesign.hintFill,
    hintBorder: SwDesign.hintBorder,
    hintText: SwDesign.hintText,
    boardBorder: SwDesign.boardBorder,
    cellHairline: SwDesign.cellHairline,
    keyFill: SwDesign.keyFill,
    keyBorder: SwDesign.keyBorder,
    keyText: SwDesign.keyText,
    slotDashed: SwDesign.slotDashed,
    hintSlotFill: SwDesign.hintSlotFill,
    hintSlotBorder: SwDesign.hintSlotBorder,
    hintSlotText: SwDesign.hintSlotText,
    trayFill: Color(0xFFFFFFFF),
    trayEdge: SwDesign.slotDashed,
    trayShadow: SwDesign.slotDashed,
    passwordBorder: Color(0xFFFDE68A),
    passwordOpenTop: Color(0xFFFFFBEB),
    passwordOpenBottom: Color(0xFFFFFFFF),
    liveBarBorder: Color(0xFFB7DFD0),
  );

  /// The app's dark tokens in the same roles: canvas, surface, surface-strong,
  /// the teal border, the amber and the olive.
  static const SwPalette _dark = SwPalette(
    page: Color(0xFF031717),
    card: Color(0xFF072424),
    cardBorder: Color(0x382AC3BB),
    cardShadow: [
      BoxShadow(color: Color(0x33000000), blurRadius: 24, offset: Offset(0, 10)),
    ],
    markFill: Color(0xFF0C3232),
    markBorder: Color(0x382AC3BB),
    markInk: Color(0xFF2AC3BB),
    hintFill: Color(0x24FBBF24),
    hintBorder: Color(0x66FBBF24),
    hintText: Color(0xFFFBBF24),
    boardBorder: Color(0x552AC3BB),
    cellHairline: Color(0x242AC3BB),
    keyFill: Color(0x24FBBF24),
    keyBorder: Color(0x66FBBF24),
    keyText: Color(0xFFFBBF24),
    slotDashed: Color(0x4D2AC3BB),
    hintSlotFill: Color(0x244ADE80),
    hintSlotBorder: Color(0x994ADE80),
    hintSlotText: Color(0xFF4ADE80),
    trayFill: Color(0xFF0C3232),
    trayEdge: Color(0x4D2AC3BB),
    trayShadow: Color(0xFF031717),
    passwordBorder: Color(0x80FBBF24),
    passwordOpenTop: Color(0xFF1A3024),
    passwordOpenBottom: Color(0xFF072424),
    liveBarBorder: Color(0x4D2AC3BB),
  );
}

/// The arcade accent as ink. Petrol is the light theme's accent; on the dark
/// surface it is too dark to read, so the dark theme uses its bright teal.
Color swAccent(QsTokens t) => t.isDark ? t.secondary : t.primary;

/// One card of the file: white, 20 radius, a hairline, the soft shadow.
class SwCard extends StatelessWidget {
  const SwCard({super.key, required this.child, this.padding, this.border, this.gradient});

  final Widget child;
  final EdgeInsetsGeometry? padding;
  final Color? border;
  final Gradient? gradient;

  @override
  Widget build(BuildContext context) {
    final p = SwPalette.of(context);
    return Container(
      padding: padding ?? const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: gradient == null ? p.card : null,
        gradient: gradient,
        borderRadius: BorderRadius.circular(SwDesign.cardRadius),
        border: Border.all(color: border ?? p.cardBorder, width: border == null ? 1 : 1.5),
        boxShadow: p.cardShadow,
      ),
      child: child,
    );
  }
}

/// The header: the leaf mark, the stage line, and the three actions.
class SwHeaderCard extends StatelessWidget {
  const SwHeaderCard({
    super.key,
    required this.title,
    required this.subtitle,
    required this.hintsUsed,
    required this.clearedCount,
    required this.stageCount,
    required this.onStages,
    required this.onSound,
    this.soundOn = true,
  });

  final String title;
  final String subtitle;
  final int hintsUsed;
  final int clearedCount;
  final int stageCount;
  final VoidCallback onStages;
  final VoidCallback onSound;
  final bool soundOn;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final p = SwPalette.of(context);
    return SwCard(
      child: Row(
        children: [
          Container(
            width: SwDesign.markSize,
            height: SwDesign.markSize,
            decoration: BoxDecoration(
              color: p.markFill,
              borderRadius: BorderRadius.circular(SwDesign.markRadius),
              border: Border.all(color: p.markBorder),
            ),
            child: Icon(Icons.eco_rounded, size: 20, color: p.markInk),
          ),
          const SizedBox(width: QsSpace.sm),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: GameType.heading(t, size: 20, weight: FontWeight.w800)),
                Text(subtitle,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: GameType.label(t, size: 12.5, color: t.muted)),
              ],
            ),
          ),
          const SizedBox(width: QsSpace.xs),
          // The actions sit in a wrap rather than a row: on a narrow phone the
          // three of them are wider than what is left beside the title, and a
          // row would either overflow or squeeze the title to nothing.
          Flexible(
            child: Wrap(
              spacing: QsSpace.xs,
              runSpacing: 4,
              alignment: WrapAlignment.end,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                if (hintsUsed > 0)
                  Container(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
                    decoration: BoxDecoration(
                      color: p.hintFill,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: p.hintBorder),
                    ),
                    child: Text('$hintsUsed',
                        style: GameType.label(t, size: 12, color: p.hintText)),
                  ),
                _SwPill(label: 'المراحل', onTap: onStages),
                _SwPill(
                    label: soundOn ? 'الصوت' : 'صامت',
                    icon: soundOn
                        ? Icons.volume_up_rounded
                        : Icons.volume_off_rounded,
                    onTap: onSound),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// A pill: the canvas fill, the hairline, 12 radius, 7 by 12.
class _SwPill extends StatelessWidget {
  const _SwPill({required this.label, this.icon, this.onTap});

  final String label;
  final IconData? icon;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final p = SwPalette.of(context);
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
        decoration: BoxDecoration(
          color: p.page,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: p.cardBorder),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (icon != null) ...[
              Icon(icon, size: 13, color: t.muted),
              const SizedBox(width: 4),
            ],
            // Flexible, so a pill squeezed by a narrow header shortens its label
            // instead of overflowing its own row.
            Flexible(
              child: Text(label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: GameType.label(t, size: 13.6)),
            ),
          ],
        ),
      ),
    );
  }
}

/// The board card: the stage's name and its pills, the board itself, and the
/// line under it that names what the finger has picked up.
class SwBoardCard extends StatelessWidget {
  const SwBoardCard({
    super.key,
    required this.stageName,
    required this.typeLabel,
    required this.difficulty,
    required this.foundCount,
    required this.wordCount,
    required this.liveLabel,
    required this.accent,
    required this.board,
  });

  final String stageName;
  final String typeLabel;
  final String difficulty;
  final int foundCount;
  final int wordCount;
  final String? liveLabel;
  final Color accent;
  final Widget board;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final p = SwPalette.of(context);
    return SwCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(stageName,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: GameType.heading(t, size: 18.4)),
              ),
              const SizedBox(width: QsSpace.xs),
              Flexible(
                child: Wrap(
                  spacing: 4,
                  runSpacing: 4,
                  alignment: WrapAlignment.end,
                  children: [
                    _SwTintPill(label: typeLabel, accent: accent),
                    _SwTintPill(label: difficulty, accent: accent),
                    _SwTintPill(
                        label: '$foundCount / $wordCount كلمات', accent: accent),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: QsSpace.sm),
          Center(
            // The board brings its own size: the card frames whatever square it
            // is handed, so a short phone can give the board less room without
            // the card overflowing.
            child: Container(
              constraints: const BoxConstraints(maxWidth: SwDesign.boardMaxSide),
              decoration: BoxDecoration(
                color: p.card,
                borderRadius: BorderRadius.circular(SwDesign.boardRadius),
                border: Border.all(color: p.boardBorder, width: 1.5),
              ),
              clipBehavior: Clip.antiAlias,
              child: board,
            ),
          ),
          const SizedBox(height: QsSpace.sm),
          Container(
            height: 32,
            alignment: Alignment.center,
            padding: const EdgeInsets.symmetric(horizontal: 10),
            decoration: BoxDecoration(
              color: accent.withValues(alpha: .12),
              borderRadius: BorderRadius.circular(999),
              border: Border.all(color: p.liveBarBorder),
            ),
            child: Text(
              liveLabel ?? 'اسحب على حروف الكلمة',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: GameType.label(t, size: 15.2, color: accent)
                  .copyWith(fontWeight: FontWeight.w700),
            ),
          ),
        ],
      ),
    );
  }
}

class _SwTintPill extends StatelessWidget {
  const _SwTintPill({required this.label, required this.accent});

  final String label;
  final Color accent;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: accent.withValues(alpha: .12),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(label,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: GameType.label(t, size: 11.8, color: accent)),
    );
  }
}

/// The word bank: what is still wanted, the chips, and the two hints under a
/// hairline.
class SwWordBankCard extends StatelessWidget {
  const SwWordBankCard({
    super.key,
    required this.remaining,
    required this.chips,
    required this.accent,
    required this.onRevealWord,
    required this.onRevealLetter,
    required this.canRevealLetter,
  });

  final int remaining;
  final List<Widget> chips;
  final Color accent;
  final VoidCallback onRevealWord;
  final VoidCallback onRevealLetter;
  final bool canRevealLetter;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final p = SwPalette.of(context);
    return SwCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text('الكلمات المطلوبة',
                    style: GameType.label(t, size: 14, color: accent)
                        .copyWith(fontWeight: FontWeight.w700)),
              ),
              Text('متبقي $remaining',
                  style: GameType.label(t, size: 13, color: accent)),
            ],
          ),
          const SizedBox(height: QsSpace.sm),
          Wrap(spacing: 6, runSpacing: 6, children: chips),
          const SizedBox(height: QsSpace.sm),
          Container(height: 1, color: p.cardBorder),
          const SizedBox(height: QsSpace.sm),
          Row(
            children: [
              Expanded(
                child: _SwHintButton(
                    label: 'كشف كلمة', icon: Icons.lightbulb_outline_rounded, onTap: onRevealWord),
              ),
              const SizedBox(width: QsSpace.sm),
              Expanded(
                child: _SwHintButton(
                  label: 'كشف حرف من السر',
                  icon: Icons.key_rounded,
                  onTap: canRevealLetter ? onRevealLetter : null,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _SwHintButton extends StatelessWidget {
  const _SwHintButton({required this.label, required this.icon, this.onTap});

  final String label;
  final IconData icon;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final p = SwPalette.of(context);
    final enabled = onTap != null;
    final colour = enabled ? t.text : t.muted.withValues(alpha: .6);
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 10),
        decoration: BoxDecoration(
          color: p.page,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: p.cardBorder),
        ),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(icon, size: 15, color: colour),
            const SizedBox(width: 5),
            Flexible(
              child: Text(label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: GameType.label(t, size: 13.3, color: colour)),
            ),
          ],
        ),
      ),
    );
  }
}

/// The password card: the ochre key, the clue, the slots the answer goes into,
/// and the tray the letters are picked from.
///
/// A slot is one of three things and the card only draws which: empty, filled by
/// the player, or filled by the second hint and then locked. The tray is the
/// leftover letters, each one spent once it is in a slot.
class SwPasswordCard extends StatelessWidget {
  const SwPasswordCard({
    super.key,
    required this.clue,
    required this.sub,
    required this.slots,
    required this.hintSlots,
    required this.tray,
    required this.open,
    required this.accent,
    required this.onPick,
    required this.onUndo,
    required this.onClear,
    required this.onCheck,
    this.flash,
    this.finished = false,
  });

  /// The clue line, and the small line under it.
  final String clue;
  final String sub;

  /// What each slot holds, or null for an empty one.
  final List<String?> slots;

  /// How many slots the second hint has filled and locked.
  final int hintSlots;

  /// The letters to pick from, and whether each has been spent.
  final List<({String letter, bool spent})> tray;

  /// Whether the password phase is open. Closed, the card is plain amber and
  /// says what is still owed.
  final bool open;
  final bool finished;
  final Color accent;
  final String? flash;

  final ValueChanged<int> onPick;
  final VoidCallback onUndo;
  final VoidCallback onClear;
  final VoidCallback onCheck;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final p = SwPalette.of(context);
    return SwCard(
      border: p.passwordBorder,
      gradient: open
          ? LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              colors: [p.passwordOpenTop, p.passwordOpenBottom],
            )
          : null,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: SwDesign.markSize,
                height: SwDesign.markSize,
                decoration: BoxDecoration(
                  color: p.keyFill,
                  borderRadius: BorderRadius.circular(SwDesign.markRadius),
                  border: Border.all(color: p.keyBorder),
                ),
                child: Icon(Icons.key_rounded, size: 20, color: p.keyText),
              ),
              const SizedBox(width: QsSpace.sm),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(clue,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: GameType.label(t, size: 14.7)
                            .copyWith(fontWeight: FontWeight.w600)),
                    Text(sub,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: GameType.label(t, size: 12.5, color: t.muted)),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: QsSpace.sm),
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              for (var i = 0; i < slots.length; i++) ...[
                if (i > 0) const SizedBox(width: 6),
                _SwSlot(
                  letter: slots[i],
                  hintFilled: i < hintSlots,
                  accent: accent,
                ),
              ],
            ],
          ),
          const SizedBox(height: QsSpace.sm),
          Wrap(
            spacing: 6,
            runSpacing: 6,
            alignment: WrapAlignment.center,
            children: [
              for (var i = 0; i < tray.length; i++)
                _SwTile(
                  // The same key the other layout's pool uses, so a drive can
                  // pick a letter without knowing which layout it is looking at.
                  key: ValueKey('bank-$i'),
                  letter: tray[i].letter,
                  spent: tray[i].spent,
                  onTap: tray[i].spent ? null : () => onPick(i),
                ),
            ],
          ),
          if (flash != null) ...[
            const SizedBox(height: QsSpace.xs),
            Text(flash!, style: GameType.label(t, size: 12.5, color: t.coral)),
          ],
          const SizedBox(height: QsSpace.sm),
          Row(
            children: [
              Expanded(child: _SwPill(label: 'تراجع', onTap: onUndo)),
              const SizedBox(width: QsSpace.sm),
              Expanded(child: _SwPill(label: 'مسح الخانات', onTap: onClear)),
              const SizedBox(width: QsSpace.sm),
              Expanded(
                child: _SwPill(
                  label: finished ? 'خلصت' : 'تأكيد',
                  onTap: finished ? null : onCheck,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

/// One slot of the answer: dashed while empty, solid once filled, olive when the
/// hint put the letter there.
class _SwSlot extends StatelessWidget {
  const _SwSlot({required this.letter, required this.hintFilled, required this.accent});

  final String? letter;
  final bool hintFilled;
  final Color accent;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final p = SwPalette.of(context);
    final filled = letter != null;
    final fill = hintFilled
        ? p.hintSlotFill
        : (filled ? accent.withValues(alpha: .14) : Colors.transparent);
    final edge = hintFilled ? p.hintSlotBorder : (filled ? accent : p.slotDashed);
    final text = hintFilled ? p.hintSlotText : (filled ? accent : t.muted);
    return Container(
      width: 40,
      height: 44,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: fill,
        borderRadius: BorderRadius.circular(11),
        border: Border.all(color: edge, width: filled || hintFilled ? 1.5 : 1),
      ),
      child: Text(letter ?? '',
          style: GameType.letter(t, size: 20, color: text, weight: FontWeight.w700)),
    );
  }
}

/// A letter in the tray: white, one hairline with a 2px bottom edge, and dimmed
/// to 0.35 once it is in a slot.
class _SwTile extends StatelessWidget {
  const _SwTile(
      {super.key, required this.letter, required this.spent, this.onTap});

  final String letter;
  final bool spent;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final p = SwPalette.of(context);
    return Opacity(
      opacity: spent ? .35 : 1,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(10),
        child: Container(
          constraints: const BoxConstraints(minWidth: 36, minHeight: 38),
          padding: const EdgeInsets.symmetric(horizontal: 6),
          decoration: BoxDecoration(
            color: p.trayFill,
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: p.trayEdge),
            boxShadow: [
              BoxShadow(color: p.trayShadow, offset: const Offset(0, 2)),
            ],
          ),
          // A tile is the size of its letter, not the width of the row: without
          // this the container would stretch and the tray would read as a list.
          child: Center(
            widthFactor: 1,
            heightFactor: 1,
            child: Text(letter,
                style: GameType.letter(t,
                    size: 19, color: t.text, weight: FontWeight.w700)),
          ),
        ),
      ),
    );
  }
}
