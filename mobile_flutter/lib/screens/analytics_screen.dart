// «لوحة التحليلات» — the numbers behind the profile, rebuilt on the shared
// tokens so it follows the theme like the rest of the app. Same data as before
// (the saved completions on the account), only the surface changed: the old
// screen painted fixed dark cards with white text on both themes.
//
// The screen is a shell tab and also opens as a route from «حسابي», so the back
// affordance appears only when there is something to pop.
import 'package:flutter/material.dart';

import '../data/quizspace_repository.dart';
import '../design/qs_motion.dart';
import '../design/qs_tokens.dart';
import '../design/qs_widgets.dart';
import '../models/profile_models.dart';

class AnalyticsScreen extends StatefulWidget {
  const AnalyticsScreen({super.key, required this.repository});

  final QuizSpaceRepository repository;

  @override
  State<AnalyticsScreen> createState() => _AnalyticsScreenState();
}

class _AnalyticsScreenState extends State<AnalyticsScreen> {
  ProfileModel? _profile;
  bool _loading = true;
  Object? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    if (mounted) {
      setState(() {
        _loading = true;
        _error = null;
      });
    }
    try {
      final profile = await widget.repository.loadOwnProfile();
      if (mounted) setState(() => _profile = profile);
    } catch (error) {
      if (mounted) setState(() => _error = error);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final padding = const EdgeInsets.fromLTRB(QsSpace.page, QsSpace.lg, QsSpace.page, QsSpace.xl);
    if (_loading) {
      return ListView(padding: padding, children: const [QsCatalogSkeleton(cards: 4, label: 'بنجهّز تحليلاتك…')]);
    }
    if (_error != null) {
      return ListView(padding: padding, children: [
        QsErrorState(title: 'تعذّر تحميل التحليلات', body: 'اتأكد من الاتصال وجرّب تاني.', onRetry: _load),
      ]);
    }
    final profile = _profile;
    if (profile == null) {
      return ListView(padding: padding, children: [
        QsEmptyState(icon: Icons.insights_rounded, title: 'مفيش بيانات بعد', body: 'حل اختبار واحد على الأقل وستظهر أرقامك هنا.'),
      ]);
    }
    return _AnalyticsBody(profile: profile);
  }
}

class _AnalyticsBody extends StatelessWidget {
  const _AnalyticsBody({required this.profile});

  final ProfileModel profile;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final completions = profile.completions;
    final totalQuestions = completions.fold<int>(0, (sum, item) => sum + item.totalQuestions);
    final totalCorrect = completions.fold<int>(0, (sum, item) => sum + item.score);
    final overall = totalQuestions > 0 ? (totalCorrect / totalQuestions * 100).round() : 0;
    final canPop = Navigator.of(context).canPop();

    return ListView(
      padding: const EdgeInsets.fromLTRB(QsSpace.page, QsSpace.lg, QsSpace.page, QsSpace.xl),
      children: [
        if (canPop) ...[
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: SizedBox(
              width: 150,
              child: QsGhostButton(label: 'رجوع', icon: Icons.arrow_forward_rounded, onPressed: () => Navigator.of(context).pop()),
            ),
          ),
          const SizedBox(height: QsSpace.md),
        ],
        QsEntrance(
          index: 0,
          child: QsSectionHeader(
            title: 'ملخص الأداء',
            subtitle: 'قراءة مباشرة من محاولاتك المحفوظة في حساب QuizSpace.',
          ),
        ),
        const SizedBox(height: QsSpace.md),
        GridView.count(
          crossAxisCount: 2,
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          crossAxisSpacing: QsSpace.sm,
          mainAxisSpacing: QsSpace.sm,
          childAspectRatio: 1.5,
          children: [
            QsStatCard(value: '$overall%', label: 'الدقة الإجمالية', icon: Icons.track_changes_rounded, labelMaxLines: 2),
            QsStatCard(value: '${completions.length}', label: 'عدد المحاولات', icon: Icons.assignment_turned_in_outlined, labelMaxLines: 2),
            QsStatCard(value: '$totalCorrect', label: 'إجابات صحيحة', icon: Icons.check_circle_outline_rounded, labelMaxLines: 2, tone: t.success),
            QsStatCard(value: '$totalQuestions', label: 'أسئلة تمت رؤيتها', icon: Icons.quiz_outlined, labelMaxLines: 2, tone: t.secondary),
          ],
        ),
        const SizedBox(height: QsSpace.xl),
        QsEntrance(
          index: 2,
          child: QsSectionHeader(
            title: 'آخر المحاولات',
            subtitle: completions.isEmpty ? null : 'أحدث ${completions.take(30).length} محاولة محفوظة.',
          ),
        ),
        const SizedBox(height: QsSpace.md),
        if (completions.isEmpty)
          const QsEmptyState(
            icon: Icons.history_edu_rounded,
            title: 'لسه مفيش محاولات محفوظة',
            body: 'ابدأ بحل اختبار من تبويب اختباراتي وهتلاقي نتيجتك هنا.',
          )
        else
          for (var i = 0; i < completions.take(30).length; i++)
            QsEntrance(
              index: 3 + i.clamp(0, 4),
              child: Padding(
                padding: const EdgeInsets.only(bottom: QsSpace.sm),
                child: _CompletionTile(item: completions[i]),
              ),
            ),
      ],
    );
  }
}

class _CompletionTile extends StatelessWidget {
  const _CompletionTile({required this.item});

  final CompletionModel item;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final percentage = item.totalQuestions > 0 ? (item.score / item.totalQuestions * 100).round() : 0;
    final strong = percentage >= 80;
    return QsCard(
      padding: const EdgeInsets.symmetric(horizontal: QsSpace.md, vertical: QsSpace.sm),
      radius: QsRadius.panel,
      child: Row(
        children: [
          QsIconTile(icon: strong ? Icons.check_rounded : Icons.trending_up_rounded, tone: strong ? t.success : t.gold),
          const SizedBox(width: QsSpace.sm),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('${item.score} / ${item.totalQuestions}', style: QsType.cardTitle(t).copyWith(fontSize: 15.5)),
                const SizedBox(height: 2),
                Text(item.createdAt == null ? 'محاولة محفوظة' : _dateLabel(item.createdAt!), style: QsType.micro(t)),
              ],
            ),
          ),
          QsPill(label: '$percentage%', tone: strong ? QsPillTone.teal : QsPillTone.gold),
        ],
      ),
    );
  }

  String _dateLabel(DateTime date) => '${date.day}/${date.month}/${date.year}';
}
