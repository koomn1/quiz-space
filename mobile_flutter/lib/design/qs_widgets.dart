import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../data/photo_cache.dart';
import '../models/profile_models.dart';
import 'qs_motion.dart';
import 'qs_tokens.dart';

const _ink = Color(0xFF0F172A);

/// Surface card matching the web's `rounded-[1.7rem] border bg-white shadow-sm`.
class QsCard extends StatelessWidget {
  const QsCard({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(QsSpace.page),
    this.onTap,
    this.radius = QsRadius.card,
    this.gradient,
    this.borderColor,
    this.showShadow = true,
  });

  final Widget child;
  final EdgeInsetsGeometry padding;
  final VoidCallback? onTap;
  final double radius;
  final Gradient? gradient;
  final Color? borderColor;
  final bool showShadow;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final box = Container(
      padding: padding,
      decoration: BoxDecoration(
        color: gradient == null ? t.surface : null,
        gradient: gradient,
        borderRadius: BorderRadius.circular(radius),
        border: Border.all(color: borderColor ?? (gradient == null ? t.border : Colors.transparent)),
        boxShadow: showShadow ? QsShadow.card(t.isDark) : null,
      ),
      child: child,
    );
    if (onTap == null) return box;
    return QsPressable(borderRadius: radius, onTap: onTap, child: box);
  }
}

/// Small status pill. The web uses tinted, fully rounded chips for counts,
/// ratings and plan labels.
class QsPill extends StatelessWidget {
  const QsPill({super.key, required this.label, this.icon, this.tone = QsPillTone.teal, this.filled = false});

  final String label;
  final IconData? icon;
  final QsPillTone tone;
  final bool filled;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final color = switch (tone) {
      QsPillTone.teal => t.primary,
      QsPillTone.gold => t.gold,
      QsPillTone.coral => t.coral,
      QsPillTone.neutral => t.muted,
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 6),
      decoration: BoxDecoration(
        color: filled ? color : color.withValues(alpha: t.isDark ? .16 : .10),
        borderRadius: BorderRadius.circular(QsRadius.chip),
        border: Border.all(color: filled ? color : color.withValues(alpha: t.isDark ? .34 : .22)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[
            Icon(icon, size: 14, color: filled ? t.ivory : color),
            const SizedBox(width: 5),
          ],
          Flexible(
            child: Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: QsType.micro(t).copyWith(color: filled ? t.ivory : color, fontWeight: FontWeight.w800),
            ),
          ),
        ],
      ),
    );
  }
}

enum QsPillTone { teal, gold, coral, neutral }

/// Solid action button. The web made every primary button solid coral with
/// dark text; teal is kept for confirmation-style actions.
class QsPrimaryButton extends StatelessWidget {
  const QsPrimaryButton({super.key, required this.label, this.onPressed, this.icon, this.height = 48, this.expand = true, this.busy = false});

  final String label;
  final VoidCallback? onPressed;
  final IconData? icon;
  final double height;
  final bool expand;
  final bool busy;

  /// A disabled primary button keeps the coral hue but gives up its
  /// saturation, and the label is chosen for contrast against that fill.
  /// Fading the whole control turned the text into the least readable thing
  /// on the screen in both themes.
  static Color disabledFill(Color coral, {required bool dark}) {
    final hsl = HSLColor.fromColor(coral);
    return hsl.withSaturation(0.30).withLightness(dark ? 0.34 : 0.80).toColor();
  }

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final enabled = onPressed != null && !busy;
    final fill = enabled ? t.coral : QsPrimaryButton.disabledFill(t.coral, dark: t.isDark);
    final ink = enabled ? _ink : t.text;
    return QsPressable(
      borderRadius: QsRadius.chip,
      onTap: enabled ? onPressed : null,
      child: Container(
        height: height,
        width: expand ? double.infinity : null,
        padding: EdgeInsets.symmetric(horizontal: expand ? 16 : 20),
        decoration: BoxDecoration(color: fill, borderRadius: BorderRadius.circular(QsRadius.chip)),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          mainAxisSize: expand ? MainAxisSize.max : MainAxisSize.min,
          children: [
            if (busy) ...[
              SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: ink.withValues(alpha: .7))),
              const SizedBox(width: 8),
            ] else if (icon != null) ...[
              Icon(icon, size: 18, color: ink),
              const SizedBox(width: 8),
            ],
            Flexible(
              child: Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: QsType.button(t, color: ink),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Solid petrol button (the web's "خروج والعودة للصفحة الرئيسية" style).
class QsTealButton extends StatelessWidget {
  const QsTealButton({super.key, required this.label, this.onPressed, this.icon, this.height = 48});

  final String label;
  final VoidCallback? onPressed;
  final IconData? icon;
  final double height;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return QsPressable(
      borderRadius: QsRadius.chip,
      onTap: onPressed,
      child: Container(
        height: height,
        width: double.infinity,
        decoration: BoxDecoration(color: t.primary, borderRadius: BorderRadius.circular(QsRadius.chip)),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            if (icon != null) ...[Icon(icon, size: 18, color: t.ivory), const SizedBox(width: 8)],
            Text(label, style: QsType.button(t, color: t.ivory)),
          ],
        ),
      ),
    );
  }
}

/// Outlined button on the card surface.
class QsGhostButton extends StatelessWidget {
  const QsGhostButton({super.key, required this.label, this.onPressed, this.icon, this.height = 46});

  final String label;
  final VoidCallback? onPressed;
  final IconData? icon;
  final double height;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return QsPressable(
      borderRadius: QsRadius.chip,
      onTap: onPressed,
      child: Container(
        height: height,
        width: double.infinity,
        decoration: BoxDecoration(
          color: t.surface,
          borderRadius: BorderRadius.circular(QsRadius.chip),
          border: Border.all(color: t.border),
        ),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            if (icon != null) ...[Icon(icon, size: 18, color: t.primary), const SizedBox(width: 8)],
            Text(label, style: QsType.button(t, color: t.text)),
          ],
        ),
      ),
    );
  }
}

/// Rounded tinted square behind a metric icon, as used by the dashboard tiles.
class QsIconTile extends StatelessWidget {
  const QsIconTile({super.key, required this.icon, this.tone, this.size = 40});

  final IconData icon;
  final Color? tone;
  final double size;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final color = tone ?? t.secondary;
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(color: color.withValues(alpha: t.isDark ? .18 : .14), borderRadius: BorderRadius.circular(13)),
      child: Icon(icon, size: size * .48, color: color == t.secondary && !t.isDark ? t.primary : color),
    );
  }
}

/// Dashboard metric tile: icon, big number, muted label.
class QsStatCard extends StatelessWidget {
  const QsStatCard({super.key, required this.value, required this.label, required this.icon, this.tone, this.labelMaxLines = 1});

  final String value;
  final String label;
  final IconData icon;
  final Color? tone;

  /// Narrow cards in a two-column grid need a second line for the label.
  final int labelMaxLines;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return QsCard(
      padding: const EdgeInsets.all(QsSpace.md),
      child: Row(
        children: [
          QsIconTile(icon: icon, tone: tone),
          const SizedBox(width: QsSpace.sm),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                // Big numbers (XP runs to seven digits) shrink to fit instead of
                // clipping to an ellipsis inside the card.
                FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: AlignmentDirectional.centerStart,
                  child: Text(value, maxLines: 1, style: QsType.metric(t)),
                ),
                const SizedBox(height: 2),
                Text(label, maxLines: labelMaxLines, overflow: TextOverflow.ellipsis, style: QsType.micro(t)),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Section heading with optional trailing actions, matching the web's
/// bold section titles and the button row under them.
class QsSectionHeader extends StatelessWidget {
  const QsSectionHeader({super.key, required this.title, this.subtitle, this.trailing});

  final String title;
  final String? subtitle;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Expanded(child: Text(title, style: QsType.section(t))),
            if (trailing != null) trailing!,
          ],
        ),
        if (subtitle != null) ...[
          const SizedBox(height: 4),
          Text(subtitle!, style: QsType.small(t)),
        ],
      ],
    );
  }
}

/// Pill search field (the web's rounded-full input).
class QsSearchField extends StatelessWidget {
  const QsSearchField({super.key, this.hint = 'ابحث باسم الاختبار، الموضوع، أو اسم المعلم', this.controller, this.onChanged});

  final String hint;
  final TextEditingController? controller;
  final ValueChanged<String>? onChanged;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return TextField(
      controller: controller,
      onChanged: onChanged,
      textInputAction: TextInputAction.search,
      style: QsType.body(t),
      decoration: InputDecoration(
        hintText: hint,
        prefixIcon: Icon(Icons.search_rounded, size: 20, color: t.muted),
        fillColor: t.surface,
      ),
    );
  }
}

/// Horizontally scrolling filter chips; the selected chip is solid teal.
class QsFilterChips extends StatelessWidget {
  const QsFilterChips({super.key, required this.labels, required this.selected, required this.onSelect});

  final List<String> labels;
  final String selected;
  final ValueChanged<String> onSelect;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return SizedBox(
      height: 38,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        itemCount: labels.length,
        separatorBuilder: (_, __) => const SizedBox(width: 8),
        itemBuilder: (context, index) {
          final label = labels[index];
          final active = label == selected;
          return QsPressable(
            borderRadius: QsRadius.chip,
            onTap: () => onSelect(label),
            child: AnimatedContainer(
              duration: QsMotion.press,
              padding: const EdgeInsets.symmetric(horizontal: 15, vertical: 8),
              decoration: BoxDecoration(
                color: active ? t.primary : t.surface,
                borderRadius: BorderRadius.circular(QsRadius.chip),
                border: Border.all(color: active ? t.primary : t.border),
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(label, style: QsType.micro(t).copyWith(color: active ? t.ivory : t.text, fontSize: 12.5)),
                  if (active) ...[const SizedBox(width: 6), Icon(Icons.close_rounded, size: 13, color: t.ivory)],
                ],
              ),
            ),
          );
        },
      ),
    );
  }
}

/// Avatar with a soft ring, used in the header and card footers.
class QsAvatar extends StatelessWidget {
  const QsAvatar({super.key, this.photoUrl, this.radius = 22, this.fallback = Icons.person_rounded, this.frameAsset, this.photoProvider});

  final String? photoUrl;

  /// Overrides [photoUrl] when the caller already holds the image, e.g. a
  /// cached file or a capture with local bytes.
  final ImageProvider? photoProvider;
  final double radius;
  final IconData fallback;

  /// The account's web frame (see [QsFrames]), drawn around the photo the way
  /// the site layers it. Null means the plain ring.
  final String? frameAsset;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final url = (photoUrl ?? '').trim();
    final frame = (frameAsset ?? '').trim();
    final photo = Container(
      padding: const EdgeInsets.all(2),
      decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(color: t.secondary.withValues(alpha: .55), width: 1.4)),
      child: CircleAvatar(
        radius: radius,
        backgroundColor: t.secondary.withValues(alpha: .18),
        backgroundImage: photoProvider ?? (url.isEmpty ? null : CachedPhoto(url)),
        child: (photoProvider == null && url.isEmpty) ? Icon(fallback, size: radius, color: t.primary) : null,
      ),
    );
    if (frame.isEmpty) return photo;
    // The frame art carries its own hole, so it is drawn slightly larger than
    // the photo and allowed to bleed past the slot instead of resizing it.
    final base = (radius + 2) * 2;
    final side = base * 1.22;
    // The slot is the frame's own size, so the ring can never paint outside the
    // box the header lays out and the bar's padding stays the clearance.
    return SizedBox(
      width: side,
      height: side,
      child: Stack(
        alignment: Alignment.center,
        clipBehavior: Clip.none,
        children: [
          photo,
          IgnorePointer(
            child: OverflowBox(
              maxWidth: side,
              maxHeight: side,
              child: Image.asset(frame, width: side, height: side, filterQuality: FilterQuality.high),
            ),
          ),
        ],
      ),
    );
  }
}

/// Score ring shown on the result screen.
class QsScoreRing extends StatelessWidget {
  const QsScoreRing({super.key, required this.percent, required this.caption, this.size = 150});

  final int percent;
  final String caption;
  final double size;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return SizedBox(
      width: size,
      height: size,
      child: Stack(
        alignment: Alignment.center,
        children: [
          TweenAnimationBuilder<double>(
            tween: Tween(begin: 0, end: percent.clamp(0, 100) / 100),
            duration: qsReduceMotion(context) ? Duration.zero : const Duration(milliseconds: 900),
            curve: QsMotion.easeOutExpo,
            builder: (context, value, _) => SizedBox(
              width: size,
              height: size,
              child: CircularProgressIndicator(
                value: value,
                strokeWidth: 9,
                backgroundColor: t.primary.withValues(alpha: .12),
                valueColor: AlwaysStoppedAnimation(t.primary),
                strokeCap: StrokeCap.round,
              ),
            ),
          ),
          Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text('$percent%', style: QsType.hero(t).copyWith(fontSize: 34)),
              const SizedBox(height: 2),
              Text(caption, style: QsType.micro(t)),
            ],
          ),
        ],
      ),
    );
  }
}

/// Skeleton block with the web's shimmer sweep.
class QsSkeletonBox extends StatelessWidget {
  const QsSkeletonBox({super.key, this.height = 14, this.width, this.radius = 16});

  final double height;
  final double? width;
  final double radius;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return Container(
      height: height,
      width: width,
      decoration: BoxDecoration(
        color: t.isDark ? t.surfaceStrong : const Color(0xFFE2E8F0),
        borderRadius: BorderRadius.circular(radius),
      ),
    );
  }
}

/// Catalog loading state, mirroring the web's `QuizCatalogSkeleton`.
class QsCatalogSkeleton extends StatelessWidget {
  const QsCatalogSkeleton({super.key, this.cards = 4, this.label = 'نجهّز الاختبارات لك…'});

  final int cards;
  final String label;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return QsShimmer(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              const Expanded(child: QsSkeletonBox(height: 26, radius: 12)),
              const SizedBox(width: QsSpace.md),
              const QsSkeletonBox(height: 42, width: 96, radius: 21),
            ],
          ),
          const SizedBox(height: QsSpace.md),
          const QsSkeletonBox(height: 46, radius: 23),
          const SizedBox(height: QsSpace.md),
          Row(children: const [
            QsSkeletonBox(height: 32, width: 74, radius: 16),
            SizedBox(width: 8),
            QsSkeletonBox(height: 32, width: 88, radius: 16),
            SizedBox(width: 8),
            QsSkeletonBox(height: 32, width: 70, radius: 16),
          ]),
          const SizedBox(height: QsSpace.lg),
          for (var i = 0; i < cards; i++) ...[
            QsCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(children: const [
                    QsSkeletonBox(height: 24, width: 64, radius: 12),
                    SizedBox(width: 8),
                    QsSkeletonBox(height: 24, width: 56, radius: 12),
                    Spacer(),
                    QsSkeletonBox(height: 28, width: 74, radius: 14),
                  ]),
                  const SizedBox(height: 14),
                  const QsSkeletonBox(height: 18, radius: 9),
                  const SizedBox(height: 10),
                  const QsSkeletonBox(height: 12, radius: 6),
                  const SizedBox(height: 6),
                  const QsSkeletonBox(height: 12, width: 180, radius: 6),
                  const SizedBox(height: 16),
                  Row(children: const [
                    QsSkeletonBox(height: 38, width: 104, radius: 19),
                    Spacer(),
                    QsSkeletonBox(height: 34, width: 120, radius: 17),
                  ]),
                ],
              ),
            ),
            const SizedBox(height: QsSpace.md),
          ],
          const SizedBox(height: 4),
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2, color: t.primary)),
              const SizedBox(width: 8),
              Text(label, style: QsType.micro(t)),
            ],
          ),
        ],
      ),
    );
  }
}

/// Generic page loading state, mirroring the web's `PageSkeleton`.
class QsPageSkeleton extends StatelessWidget {
  const QsPageSkeleton({super.key, this.label = 'جارٍ تجهيز الصفحة…'});

  final String label;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return QsShimmer(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(children: const [
            Expanded(child: QsSkeletonBox(height: 28, radius: 14)),
            SizedBox(width: QsSpace.md),
            QsSkeletonBox(height: 44, width: 44, radius: 14),
          ]),
          const SizedBox(height: QsSpace.xl),
          Row(children: const [
            Expanded(child: QsSkeletonBox(height: 104)),
            SizedBox(width: QsSpace.md),
            Expanded(child: QsSkeletonBox(height: 104)),
          ]),
          const SizedBox(height: QsSpace.xl),
          const QsSkeletonBox(height: 190),
          const SizedBox(height: QsSpace.lg),
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2, color: t.primary)),
              const SizedBox(width: 8),
              Text(label, style: QsType.micro(t)),
            ],
          ),
        ],
      ),
    );
  }
}

/// Empty state card in the web's muted, icon-led style.
class QsEmptyState extends StatelessWidget {
  const QsEmptyState({super.key, required this.icon, required this.title, this.body, this.action});

  final IconData icon;
  final String title;
  final String? body;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return QsCard(
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 26),
      child: Column(
        children: [
          QsIconTile(icon: icon, size: 52, tone: t.primary),
          const SizedBox(height: QsSpace.md),
          Text(title, textAlign: TextAlign.center, style: QsType.cardTitle(t)),
          if (body != null) ...[
            const SizedBox(height: 6),
            Text(body!, textAlign: TextAlign.center, style: QsType.small(t)),
          ],
          if (action != null) ...[const SizedBox(height: QsSpace.lg), action!],
        ],
      ),
    );
  }
}

/// Error card with a retry action, matching the web's inline error blocks.
class QsErrorState extends StatelessWidget {
  const QsErrorState({super.key, required this.title, required this.body, required this.onRetry, this.retrying = false});

  final String title;
  final String body;
  final VoidCallback onRetry;
  final bool retrying;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return QsCard(
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 24),
      child: Column(
        children: [
          QsIconTile(icon: Icons.cloud_off_rounded, size: 52, tone: t.danger),
          const SizedBox(height: QsSpace.md),
          Text(title, textAlign: TextAlign.center, style: QsType.cardTitle(t)),
          const SizedBox(height: 6),
          Text(body, textAlign: TextAlign.center, style: QsType.small(t)),
          const SizedBox(height: QsSpace.lg),
          QsPrimaryButton(label: 'إعادة المحاولة', icon: Icons.refresh_rounded, busy: retrying, onPressed: onRetry, expand: false),
        ],
      ),
    );
  }
}

/// The brand mark. The trace comes in two cuts: dark teal for light plates and
/// ivory for dark ones, because the header tile and the page canvas both flip
/// with the theme. `onDark` forces the ivory cut on a surface that stays dark
/// whatever the theme is, like the update card.
class QsLogo extends StatelessWidget {
  const QsLogo({super.key, this.size, this.onDark});

  final double? size;
  final bool? onDark;

  @override
  Widget build(BuildContext context) {
    final dark = onDark ?? context.qs.isDark;
    return Image.asset(
      dark ? 'assets/quizspace-logo-dark.webp' : 'assets/quizspace-logo.webp',
      width: size,
      height: size,
      filterQuality: FilterQuality.high,
    );
  }
}

/// The quiz card used on the dashboard and in «اختباراتي», rebuilt from the
/// web's `InteractiveQuizCard`: pill row, title, description, time, footer.
class QsQuizCard extends StatelessWidget {
  const QsQuizCard({
    super.key,
    required this.quiz,
    this.onOpen,
    this.onShowTakers,
    this.onShare,
    this.onEdit,
    this.onDelete,
    this.showCreatorTools = false,
    this.questionCount,
    this.timeLimitMinutes,
    this.creatorPhotoUrl,
  });

  final QuizModel quiz;
  final VoidCallback? onOpen;
  final VoidCallback? onShowTakers;
  final VoidCallback? onShare;

  /// Only drawn when the viewer may use them: the caller decides, so a card never
  /// offers an action that would be refused.
  final VoidCallback? onEdit;
  final VoidCallback? onDelete;
  final bool showCreatorTools;
  final int? questionCount;
  final int? timeLimitMinutes;
  final String? creatorPhotoUrl;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final questions = questionCount ?? quiz.questionsCount;
    final minutes = timeLimitMinutes ?? quiz.timeLimit;
    return QsCard(
      padding: const EdgeInsets.fromLTRB(QsSpace.page, QsSpace.md, QsSpace.page, QsSpace.md),
      onTap: onOpen,
      borderColor: t.secondary.withValues(alpha: t.isDark ? .30 : .26),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              if (showCreatorTools && onShare != null) ...[
                _CardToolButton(icon: Icons.ios_share_rounded, onTap: onShare!),
                const SizedBox(width: 6),
              ],
              if (onShowTakers != null)
                _CardToolButton(icon: Icons.people_alt_outlined, onTap: onShowTakers!),
              if (onEdit != null) ...[
                const SizedBox(width: 6),
                _CardToolButton(icon: Icons.edit_outlined, onTap: onEdit!),
              ],
              if (onDelete != null) ...[
                const SizedBox(width: 6),
                _CardToolButton(icon: Icons.delete_outline_rounded, onTap: onDelete!),
              ],
              const Spacer(),
              if (quiz.averageRating > 0) ...[
                QsPill(label: quiz.averageRating.toStringAsFixed(1), icon: Icons.star_rounded, tone: QsPillTone.gold),
                const SizedBox(width: 6),
              ],
              if (questions > 0) ...[
                QsPill(label: '$questions سؤال', tone: QsPillTone.teal),
                const SizedBox(width: 6),
              ],
              QsPill(label: '${quiz.totalPlays} حله', icon: Icons.groups_rounded, tone: QsPillTone.teal),
            ],
          ),
          const SizedBox(height: 12),
          Text(quiz.title, maxLines: 2, overflow: TextOverflow.ellipsis, style: QsType.cardTitle(t)),
          if (quiz.description.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text(quiz.description, maxLines: 2, overflow: TextOverflow.ellipsis, style: QsType.small(t)),
          ],
          const SizedBox(height: 10),
          Row(
            children: [
              Icon(Icons.schedule_rounded, size: 14, color: t.muted),
              const SizedBox(width: 5),
              Text(minutes > 0 ? 'الوقت المقدّر: $minutes~ دقائق' : 'بدون وقت محدد', style: QsType.micro(t)),
              const Spacer(),
              if (quiz.category.isNotEmpty) QsPill(label: quiz.category, tone: QsPillTone.neutral),
            ],
          ),
          const SizedBox(height: 12),
          Divider(color: t.border, height: 1),
          const SizedBox(height: 12),
          Row(
            children: [
              QsPressable(
                borderRadius: QsRadius.chip,
                onTap: onOpen,
                child: Container(
                  height: 40,
                  padding: const EdgeInsets.symmetric(horizontal: 18),
                  decoration: BoxDecoration(color: t.coral, borderRadius: BorderRadius.circular(QsRadius.chip)),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Icon(Icons.play_arrow_rounded, size: 19, color: _ink),
                      const SizedBox(width: 5),
                      Text('ابدأ الآن', style: QsType.button(t, color: _ink).copyWith(fontSize: 13.5)),
                    ],
                  ),
                ),
              ),
              const Spacer(),
              Column(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Text(quiz.creatorName.isEmpty ? 'صانع الاختبار' : quiz.creatorName, style: QsType.micro(t).copyWith(color: t.text, fontSize: 12.5)),
                  Text('صانع الاختبار', style: QsType.micro(t)),
                ],
              ),
              const SizedBox(width: 8),
              QsAvatar(photoUrl: creatorPhotoUrl, radius: 17),
            ],
          ),
        ],
      ),
    );
  }
}

class _CardToolButton extends StatelessWidget {
  const _CardToolButton({required this.icon, required this.onTap});

  final IconData icon;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return QsPressable(
      borderRadius: QsRadius.tile,
      onTap: onTap,
      child: Container(
        width: 34,
        height: 34,
        decoration: BoxDecoration(color: t.surfaceStrong, borderRadius: BorderRadius.circular(QsRadius.tile), border: Border.all(color: t.border)),
        child: Icon(icon, size: 17, color: t.primary),
      ),
    );
  }
}

/// The web's floating bottom navigation: a glass pill with an active item
/// filled in petrol.
class QsBottomNav extends StatelessWidget {
  const QsBottomNav({super.key, required this.items, required this.selectedIndex, required this.onSelect});

  final List<QsNavItem> items;
  final int selectedIndex;
  final ValueChanged<int> onSelect;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return Padding(
      padding: const EdgeInsets.fromLTRB(12, 0, 12, 10),
      child: Container(
        padding: const EdgeInsets.all(5),
        decoration: BoxDecoration(
          color: t.surface,
          borderRadius: BorderRadius.circular(QsRadius.nav),
          border: Border.all(color: t.border),
          boxShadow: QsShadow.nav(t.isDark),
        ),
        child: Row(
          children: [
            for (var i = 0; i < items.length; i++)
              Expanded(
                child: QsPressable(
                  borderRadius: QsRadius.tile,
                  onTap: () => onSelect(i),
                  child: AnimatedContainer(
                    duration: QsMotion.press,
                    curve: QsMotion.easeOut,
                    padding: const EdgeInsets.symmetric(vertical: 7),
                    decoration: BoxDecoration(
                      color: i == selectedIndex ? t.primary : Colors.transparent,
                      borderRadius: BorderRadius.circular(QsRadius.tile),
                    ),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(
                          i == selectedIndex ? items[i].selectedIcon : items[i].icon,
                          size: 22,
                          color: i == selectedIndex ? t.ivory : t.muted,
                        ),
                        const SizedBox(height: 3),
                        Text(
                          items[i].label,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: QsType.micro(t).copyWith(
                            fontSize: 10.5,
                            color: i == selectedIndex ? t.ivory : t.muted,
                            fontWeight: i == selectedIndex ? FontWeight.w900 : FontWeight.w700,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class QsNavItem {
  const QsNavItem({required this.icon, required this.selectedIcon, required this.label});

  final IconData icon;
  final IconData selectedIcon;
  final String label;
}

/// Header bar: logo, page title, notification and account actions.
class QsHeaderBar extends StatelessWidget {
  const QsHeaderBar({
    super.key,
    required this.title,
    this.photoUrl,
    this.frameAsset,
    this.photoProvider,
    this.notifications = 0,
    this.onNotifications,
    this.showNotifications = true,
    this.onProfile,
    this.onMenu,
    this.trailing,
  });

  final String title;
  final String? photoUrl;

  /// The account's web profile frame, drawn around the header photo.
  final String? frameAsset;

  /// Local image for the header photo, used instead of [photoUrl] when set.
  final ImageProvider? photoProvider;
  final int notifications;
  final VoidCallback? onNotifications;

  /// Whether the bell is drawn at all. A shell with no notifications surface
  /// hides it rather than showing a bell that cannot open anything.
  final bool showNotifications;
  final VoidCallback? onProfile;

  /// Opens the navigation drawer, the way the web's header menu button opens
  /// its sidebar. The web has no bottom tab bar, so this is the way in.
  final VoidCallback? onMenu;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return Container(
      padding: const EdgeInsets.fromLTRB(QsSpace.page, 10, QsSpace.page, 10),
      decoration: BoxDecoration(
        color: t.surface,
        border: Border(bottom: BorderSide(color: t.border)),
      ),
      child: Row(
        children: [
          if (onMenu != null) ...[
            QsPressable(
              borderRadius: 12,
              onTap: onMenu,
              child: Padding(
                padding: const EdgeInsets.all(6),
                child: Icon(Icons.menu_rounded, color: t.text, size: 22),
              ),
            ),
            const SizedBox(width: 6),
          ],
          Container(
            width: 36,
            height: 36,
            padding: const EdgeInsets.all(5),
            decoration: BoxDecoration(color: t.surfaceStrong, borderRadius: BorderRadius.circular(12), border: Border.all(color: t.border)),
            child: const QsLogo(),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Quiz Space', style: QsType.micro(t).copyWith(letterSpacing: .4)),
                Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: QsType.cardTitle(t)),
              ],
            ),
          ),
          if (trailing != null) trailing!,
          if (showNotifications) ...[
            _HeaderIcon(icon: Icons.notifications_none_rounded, badge: notifications, onTap: onNotifications),
            const SizedBox(width: 6),
          ],
          QsPressable(borderRadius: 999, onTap: onProfile, child: QsAvatar(photoUrl: photoUrl, frameAsset: frameAsset, photoProvider: photoProvider, radius: 17)),
        ],
      ),
    );
  }
}

class _HeaderIcon extends StatelessWidget {
  const _HeaderIcon({required this.icon, this.badge = 0, this.onTap});

  final IconData icon;
  final int badge;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return QsPressable(
      borderRadius: QsRadius.tile,
      onTap: onTap,
      child: SizedBox(
        width: 40,
        height: 40,
        child: Stack(
          alignment: Alignment.center,
          children: [
            Icon(icon, size: 21, color: t.text),
            if (badge > 0)
              Positioned(
                top: 6,
                right: 5,
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 1),
                  constraints: const BoxConstraints(minWidth: 15),
                  decoration: BoxDecoration(color: t.danger, borderRadius: BorderRadius.circular(999)),
                  child: Text(
                    badge > 9 ? '9+' : '$badge',
                    textAlign: TextAlign.center,
                    style: QsType.micro(t).copyWith(color: Colors.white, fontSize: 9, fontWeight: FontWeight.w900),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

/// Small helper for the circular initial avatars used in creator rows.
String qsInitials(String name) {
  final trimmed = name.trim();
  if (trimmed.isEmpty) return '؟';
  final parts = trimmed.split(RegExp(r'\s+')).where((p) => p.isNotEmpty).toList();
  String head(String value) => value.substring(0, 1);
  if (parts.length == 1) return head(parts.first);
  return parts.take(2).map(head).join();
}

/// Percent helper shared by the ring and progress bars.
int qsPercent(num value, num total) => total <= 0 ? 0 : math.min(100, math.max(0, ((value / total) * 100).round()));
