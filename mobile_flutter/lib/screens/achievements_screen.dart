// «سجل الإنجازات» — the web's AchievementsSection (src/components/ExtraFeatures.tsx)
// on the app tokens: five badges, their unlock conditions, the four stat cards
// and the level ladder. Everything here comes from the profile the app already
// loads (completions, created quizzes, plan), so no new server read.
import 'package:flutter/material.dart';

import '../data/quizspace_repository.dart';
import '../design/qs_motion.dart';
import '../design/qs_tokens.dart';
import '../design/qs_widgets.dart';
import '../models/profile_models.dart';

class QsAchievement {
  const QsAchievement({
    required this.id,
    required this.title,
    required this.description,
    required this.rewardXp,
    required this.icon,
    required this.unlocked,
  });

  final String id;
  final String title;
  final String description;
  final int rewardXp;
  final IconData icon;
  final bool unlocked;

  /// The web's badge artwork (`public/badges/badge-<id>.webp`), bundled.
  String get artAsset => 'assets/badges/badge-$id.webp';
}

/// The web's five badges and their conditions, in the same order.
List<QsAchievement> buildAchievements(ProfileModel profile) {
  final solved = profile.completions.length;
  final created = profile.createdQuizzes.length;
  final bestPercent = profile.completions.isEmpty
      ? 0
      : profile.completions
          .map((c) => c.totalQuestions == 0 ? 0 : ((c.score / c.totalQuestions) * 100).round())
          .reduce((a, b) => a > b ? a : b);
  return [
    QsAchievement(
      id: 'ac1',
      title: 'أول الغيث',
      description: 'قم بإنهاء وحل مسابقة واحدة بالكامل لتسجيل علامتك بقاعدة البيانات.',
      rewardXp: 50,
      icon: Icons.emoji_events_rounded,
      unlocked: solved >= 1,
    ),
    QsAchievement(
      id: 'ac2',
      title: 'الدرجة الكاملة',
      description: 'سجل درجة كاملة بنسبة ١٠٠٪ في أي اختبار تفاعلي متاح بالكتالوج.',
      rewardXp: 150,
      icon: Icons.military_tech_rounded,
      unlocked: bestPercent >= 100,
    ),
    QsAchievement(
      id: 'ac3',
      title: 'المهندس الصانع',
      description: 'قم بتصميم وإنتاج أول اختبار تفاعلي مخصص يدوياً أو بالذكاء الاصطناعي.',
      rewardXp: 100,
      icon: Icons.architecture_rounded,
      unlocked: created >= 1,
    ),
    QsAchievement(
      id: 'ac4',
      title: 'كاسر حواجز الوقت',
      description: 'حل أي اختبار وحافظ على هدوء الشفق في وقت قياسي جداً للسرعة.',
      rewardXp: 80,
      icon: Icons.bolt_rounded,
      unlocked: solved >= 3,
    ),
    QsAchievement(
      id: 'ac5',
      title: 'التاج الذهبي المعتمد',
      description: 'ترقية وتفعيل حسابك للباقة الذهبية للوصول لإنشاء غير محدود للطلاب.',
      rewardXp: 250,
      icon: Icons.workspace_premium_rounded,
      unlocked: profile.isPremium,
    ),
  ];
}

class AchievementsScreen extends StatefulWidget {
  const AchievementsScreen({super.key, required this.repository});

  final QuizSpaceRepository repository;

  @override
  State<AchievementsScreen> createState() => _AchievementsScreenState();
}

class _AchievementsScreenState extends State<AchievementsScreen> {
  ProfileModel? _profile;
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final profile = await widget.repository.loadOwnProfile();
      if (!mounted) return;
      setState(() {
        _profile = profile;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = 'مش قادرين نجيب إنجازاتك دلوقتي. جرّب تاني بعد شوية.';
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return AchievementsView(
      profile: _profile,
      loading: _loading,
      errorMessage: _error,
      onRetry: _load,
    );
  }
}

/// Pure view for the capture harness.
class AchievementsView extends StatelessWidget {
  const AchievementsView({
    super.key,
    required this.profile,
    required this.loading,
    required this.errorMessage,
    required this.onRetry,
  });

  final ProfileModel? profile;
  final bool loading;
  final String? errorMessage;
  final VoidCallback onRetry;

  static const _levelStep = 500;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    if (loading) {
      return ListView(
        padding: const EdgeInsets.fromLTRB(QsSpace.page, QsSpace.lg, QsSpace.page, QsSpace.xl),
        children: const [QsCatalogSkeleton(cards: 3, label: 'نجهّز إنجازاتك…')],
      );
    }
    if (errorMessage != null || profile == null) {
      return ListView(
        padding: const EdgeInsets.fromLTRB(QsSpace.page, QsSpace.lg, QsSpace.page, QsSpace.xl),
        children: [
          QsErrorState(title: 'تعذّر تحميل الإنجازات', body: errorMessage ?? '', onRetry: onRetry),
        ],
      );
    }

    final me = profile!;
    final badges = buildAchievements(me);
    final solved = me.completions.length;
    final unlocked = badges.where((badge) => badge.unlocked).toList();
    final bestPercent = me.completions.isEmpty
        ? 0
        : me.completions
            .map((c) => c.totalQuestions == 0 ? 0 : ((c.score / c.totalQuestions) * 100).round())
            .reduce((a, b) => a > b ? a : b);
    final speed = (solved * 3).clamp(0, 100);
    final totalXp = unlocked.fold<int>(0, (sum, badge) => sum + badge.rewardXp) + solved * 10;
    final level = (totalXp ~/ _levelStep) + 1;
    final xpIntoLevel = totalXp % _levelStep;

    return ListView(
      padding: const EdgeInsets.fromLTRB(QsSpace.page, QsSpace.lg, QsSpace.page, QsSpace.xl),
      children: [
        QsEntrance(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              QsIconTile(icon: Icons.workspace_premium_rounded, tone: t.gold),
              const SizedBox(width: QsSpace.sm),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('شارات التوثيق المستحقة', style: QsType.cardTitle(t)),
                    const SizedBox(height: 2),
                    Text('احصد نقاط المعرفة (XP) وافتح بطاقات الإنجاز لتتوج بلقب بروفيسور الفضاء.', style: QsType.small(t)),
                  ],
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: QsSpace.md),
        LayoutBuilder(
          builder: (context, constraints) {
            const gap = QsSpace.sm;
            final width = (constraints.maxWidth - gap) / 2;
            return Wrap(
              spacing: gap,
              runSpacing: gap,
              children: [
                SizedBox(
                  width: width,
                  child: QsStatCard(value: '$totalXp XP', label: 'إجمالي النقاط المكتسبة', labelMaxLines: 2, icon: Icons.diamond_rounded, tone: t.gold),
                ),
                SizedBox(
                  width: width,
                  child: QsStatCard(value: '$bestPercent%', label: 'أعلى علامة مسجلة', labelMaxLines: 2, icon: Icons.emoji_events_rounded, tone: t.secondary),
                ),
                SizedBox(
                  width: width,
                  child: QsStatCard(value: '$speed%', label: 'سرعة الحل المعتمدة', labelMaxLines: 2, icon: Icons.bolt_rounded, tone: t.success),
                ),
                SizedBox(
                  width: width,
                  child: QsStatCard(
                    value: '${unlocked.length}',
                    label: 'شارات مفتوحة من ${badges.length}',
                    labelMaxLines: 2,
                    icon: Icons.workspace_premium_rounded,
                    tone: t.primary,
                  ),
                ),
              ],
            );
          },
        ),
        const SizedBox(height: QsSpace.sm),
        QsCard(
          child: Row(
            children: [
              Container(
                width: 40,
                height: 40,
                alignment: Alignment.center,
                decoration: BoxDecoration(color: t.gold, borderRadius: BorderRadius.circular(12)),
                child: Text('$level', style: QsType.cardTitle(t).copyWith(color: t.text)),
              ),
              const SizedBox(width: QsSpace.sm),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('المستوى الحالي', style: QsType.small(t).copyWith(fontWeight: FontWeight.w800)),
                    const SizedBox(height: 2),
                    Text('$xpIntoLevel / $_levelStep XP للمستوى ${level + 1}', style: QsType.micro(t).copyWith(color: t.muted)),
                  ],
                ),
              ),
              Text('$totalXp XP', style: QsType.small(t).copyWith(fontWeight: FontWeight.w900, color: t.primary)),
            ],
          ),
        ),
        const SizedBox(height: QsSpace.md),
        QsSectionHeader(title: 'الشارات', subtitle: 'اضغط على شارة مفتوحة لتعرف إزاي كسبتها'),
        const SizedBox(height: QsSpace.sm),
        LayoutBuilder(
          builder: (context, constraints) {
            const gap = QsSpace.sm;
            final width = (constraints.maxWidth - gap) / 2;
            return Wrap(
              spacing: gap,
              runSpacing: gap,
              children: [
                for (var i = 0; i < badges.length; i++)
                  SizedBox(
                    width: width,
                    child: QsEntrance(index: i, child: _BadgeCard(badge: badges[i])),
                  ),
              ],
            );
          },
        ),
      ],
    );
  }
}

class _BadgeCard extends StatelessWidget {
  const _BadgeCard({required this.badge});

  final QsAchievement badge;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final on = badge.unlocked;
    return Container(
      padding: const EdgeInsets.all(QsSpace.md),
      decoration: BoxDecoration(
        color: t.surface,
        borderRadius: BorderRadius.circular(QsRadius.card),
        border: Border.all(color: on ? t.gold.withValues(alpha: .55) : t.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Opacity(
                opacity: on ? 1 : .45,
                child: Image.asset(
                  badge.artAsset,
                  width: 46,
                  height: 46,
                  filterQuality: FilterQuality.high,
                  errorBuilder: (context, error, stack) => Container(
                    width: 46,
                    height: 46,
                    decoration: BoxDecoration(
                      color: on ? t.gold.withValues(alpha: .18) : t.surfaceStrong,
                      borderRadius: BorderRadius.circular(14),
                    ),
                    child: Icon(on ? badge.icon : Icons.lock_rounded, size: 22, color: on ? t.gold : t.muted),
                  ),
                ),
              ),
              const Spacer(),
              QsPill(label: '+${badge.rewardXp} XP', tone: on ? QsPillTone.gold : QsPillTone.neutral, filled: on),
            ],
          ),
          const SizedBox(height: 10),
          Text(badge.title, maxLines: 1, overflow: TextOverflow.ellipsis, style: QsType.small(t).copyWith(fontWeight: FontWeight.w800)),
          const SizedBox(height: 4),
          Text(
            badge.description,
            maxLines: 3,
            overflow: TextOverflow.ellipsis,
            style: QsType.micro(t).copyWith(color: t.muted),
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              Icon(on ? Icons.check_circle_rounded : Icons.lock_rounded, size: 13, color: on ? t.success : t.muted),
              const SizedBox(width: 4),
              Text(
                on ? 'مفتوحة' : 'مقفولة',
                style: QsType.micro(t).copyWith(color: on ? t.success : t.muted, fontWeight: FontWeight.w800),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
