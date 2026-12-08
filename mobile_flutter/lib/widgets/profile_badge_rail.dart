import 'package:flutter/material.dart';

import '../design/qs_tokens.dart';
import '../models/profile_models.dart';

class ProfileBadgeRail extends StatelessWidget {
  const ProfileBadgeRail({super.key, required this.profile});

  final ProfileModel profile;

  @override
  Widget build(BuildContext context) {
    final badges = <_BadgeData>[
      _BadgeData(Icons.local_fire_department_rounded, profile.completions.length >= 3, 'سلسلة تعلّم نشطة'),
      _BadgeData(Icons.emoji_events_rounded, profile.quizzesTaken >= 5, 'محترف الاختبارات'),
      _BadgeData(Icons.speed_rounded, profile.accuracy >= 80, 'دقة مميزة'),
      _BadgeData(Icons.school_rounded, profile.createdQuizzes.length >= 3, 'صانع معرفة'),
      _BadgeData(Icons.auto_awesome_rounded, profile.isPremium, 'عضو بريميوم'),
    ];

    final t = context.qs;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 9),
      decoration: BoxDecoration(
        color: t.surface,
        borderRadius: BorderRadius.circular(QsRadius.panel),
        border: Border.all(color: t.border),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          for (var index = 0; index < badges.length; index++) ...[
            if (index > 0) const SizedBox(width: 6),
            Semantics(
              label: badges[index].active ? badges[index].label : '${badges[index].label} — غير مفعلة بعد',
              child: Tooltip(
                message: badges[index].label,
                child: _BadgeIcon(data: badges[index]),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _BadgeData {
  const _BadgeData(this.icon, this.active, this.label);

  final IconData icon;
  final bool active;
  final String label;
}

class _BadgeIcon extends StatelessWidget {
  const _BadgeIcon({required this.data});

  final _BadgeData data;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final color = data.active ? t.primary : t.muted;
    return AnimatedContainer(
      duration: const Duration(milliseconds: 220),
      width: 36,
      height: 36,
      decoration: BoxDecoration(
        color: data.active ? t.primary.withValues(alpha: .12) : t.surfaceStrong,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: data.active ? t.primary.withValues(alpha: .45) : t.border),
      ),
      child: Stack(
        alignment: Alignment.center,
        children: [
          Icon(data.icon, size: 18, color: color),
          if (data.active)
            Positioned(right: 3, top: 3, child: Container(width: 5, height: 5, decoration: BoxDecoration(color: t.primary, shape: BoxShape.circle))),
        ],
      ),
    );
  }
}
