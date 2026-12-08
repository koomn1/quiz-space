// The web's navigation is a slide-in sidebar opened from the header's menu
// button, not a bottom tab bar. This is that panel on the app tokens.
import 'package:flutter/material.dart';

import '../design/qs_motion.dart';
import '../design/qs_tokens.dart';

/// One row in the drawer. [id] matches the web's sidebar item ids so the
/// labels and the order can be checked against `src/components/Sidebar.tsx`.
class QsNavDestination {
  const QsNavDestination({
    required this.id,
    required this.label,
    required this.icon,
    required this.selectedIcon,
  });

  final String id;
  final String label;
  final IconData icon;
  final IconData selectedIcon;
}

class QsNavDrawer extends StatelessWidget {
  const QsNavDrawer({
    super.key,
    required this.destinations,
    required this.selectedIndex,
    required this.onSelect,
    this.footer,
  });

  final List<QsNavDestination> destinations;
  final int selectedIndex;
  final ValueChanged<int> onSelect;
  final Widget? footer;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return Container(
      width: 276,
      decoration: BoxDecoration(
        color: t.surfaceStrong,
        border: BorderDirectional(end: BorderSide(color: t.border)),
      ),
      child: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(QsSpace.page, QsSpace.md, QsSpace.page, QsSpace.sm),
              child: Row(
                children: [
                  Container(
                    width: 36,
                    height: 36,
                    padding: const EdgeInsets.all(5),
                    decoration: BoxDecoration(
                      color: t.surface,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: t.border),
                    ),
                    child: Image.asset('assets/quizspace-logo.webp', filterQuality: FilterQuality.high),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('Quiz Space', style: QsType.micro(t).copyWith(letterSpacing: .4)),
                        Text('القائمة', style: QsType.cardTitle(t)),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            Divider(height: 1, color: t.border),
            Expanded(
              child: ListView.separated(
                padding: const EdgeInsets.symmetric(vertical: QsSpace.sm, horizontal: QsSpace.sm),
                itemCount: destinations.length,
                separatorBuilder: (_, __) => const SizedBox(height: 2),
                itemBuilder: (context, index) {
                  final item = destinations[index];
                  final selected = index == selectedIndex;
                  return QsPressable(
                    borderRadius: QsRadius.field,
                    onTap: () => onSelect(index),
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
                      decoration: BoxDecoration(
                        color: selected ? t.primary.withValues(alpha: .12) : Colors.transparent,
                        borderRadius: BorderRadius.circular(QsRadius.field),
                        border: Border.all(color: selected ? t.primary.withValues(alpha: .35) : Colors.transparent),
                      ),
                      child: Row(
                        children: [
                          Icon(
                            selected ? item.selectedIcon : item.icon,
                            size: 20,
                            color: selected ? t.primary : t.muted,
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Text(
                              item.label,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: QsType.body(t).copyWith(
                                fontWeight: selected ? FontWeight.w800 : FontWeight.w600,
                                color: selected ? t.primary : t.text,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  );
                },
              ),
            ),
            if (footer != null) ...[
              Divider(height: 1, color: t.border),
              Padding(
                padding: const EdgeInsets.fromLTRB(QsSpace.page, QsSpace.sm, QsSpace.page, QsSpace.md),
                child: footer!,
              ),
            ],
          ],
        ),
      ),
    );
  }
}
