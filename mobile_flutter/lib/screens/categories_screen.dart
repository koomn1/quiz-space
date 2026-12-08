// «التصنيفات» — the web's academic tracks page (src/components/ExtraFeatures.tsx,
// CategoriesSection): five fixed tracks, each matched against a quiz's title and
// description, and the quizzes of the selected track underneath.
import 'package:flutter/material.dart';

import '../data/quizspace_repository.dart';
import '../design/qs_motion.dart';
import '../design/qs_tokens.dart';
import '../design/qs_widgets.dart';
import '../models/profile_models.dart';

/// One academic track. [keywords] are matched, lowercased, against a quiz's
/// title and description, exactly like the web's `getFilteredQuizzes`.
class QsCategoryTrack {
  const QsCategoryTrack({
    required this.id,
    required this.title,
    required this.icon,
    required this.tone,
    required this.keywords,
  });

  final String id;
  final String title;
  final IconData icon;
  final Color tone;
  final List<String> keywords;
}

const qsCategoryTracks = [
  QsCategoryTrack(
    id: 'ai',
    title: 'الذكاء الاصطناعي',
    icon: Icons.psychology_alt_rounded,
    tone: Color(0xFF007472),
    keywords: ['ai', 'intelligence', 'artificial', 'gpt', 'ذكاء'],
  ),
  QsCategoryTrack(
    id: 'web',
    title: 'تطوير الويب وبرمجة المواقع',
    icon: Icons.public_rounded,
    tone: Color(0xFF0F766E),
    keywords: ['web', 'html', 'css', 'javascript', 'ويب', 'برمجة'],
  ),
  QsCategoryTrack(
    id: 'physics',
    title: 'الفيزياء وعالم الفلك',
    icon: Icons.rocket_launch_rounded,
    tone: Color(0xFFEE8361),
    keywords: ['physics', 'space', 'astrophysics', 'فيزياء', 'فلك', 'أكاديمي'],
  ),
  QsCategoryTrack(
    id: 'history',
    title: 'التاريخ والثقافة العامة',
    icon: Icons.history_edu_rounded,
    tone: Color(0xFFF59E0B),
    keywords: ['history', 'dates', 'culture', 'تاريخ', 'ثقافة'],
  ),
  QsCategoryTrack(
    id: 'general',
    title: 'أسئلة عامة ومتنوعة',
    icon: Icons.info_outline_rounded,
    tone: Color(0xFF10B981),
    keywords: const [],
  ),
];

/// Quizzes that belong to [trackId]. The general track is everything that
/// matched none of the other four.
List<QuizModel> quizzesInTrack(String trackId, List<QuizModel> quizzes) {
  if (trackId == 'general') {
    return quizzes.where((quiz) {
      final haystack = '${quiz.title} ${quiz.description}'.toLowerCase();
      return !qsCategoryTracks
          .where((track) => track.id != 'general')
          .any((track) => track.keywords.any(haystack.contains));
    }).toList();
  }
  final track = qsCategoryTracks.firstWhere((track) => track.id == trackId);
  return quizzes.where((quiz) {
    final haystack = '${quiz.title} ${quiz.description}'.toLowerCase();
    return track.keywords.any(haystack.contains);
  }).toList();
}

class CategoriesScreen extends StatefulWidget {
  const CategoriesScreen({super.key, required this.repository, this.onOpenQuiz});

  final QuizSpaceRepository repository;
  final ValueChanged<String>? onOpenQuiz;

  @override
  State<CategoriesScreen> createState() => _CategoriesScreenState();
}

class _CategoriesScreenState extends State<CategoriesScreen> {
  List<QuizModel> _quizzes = const [];
  bool _loading = true;
  String? _error;
  String? _selected;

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
      final quizzes = await widget.repository.loadPublicQuizzes(limit: 60);
      if (!mounted) return;
      setState(() {
        _quizzes = quizzes;
        _loading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = 'مش قادرين نجيب الاختبارات دلوقتي. جرّب تاني بعد شوية.';
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return CategoriesView(
      quizzes: _quizzes,
      loading: _loading,
      errorMessage: _error,
      onRetry: _load,
      onOpenQuiz: widget.onOpenQuiz,
      selectedCategory: _selected,
      onSelectCategory: (id) => setState(() => _selected = _selected == id ? null : id),
    );
  }
}

/// Pure view, so the capture harness can render it without a repository.
class CategoriesView extends StatelessWidget {
  const CategoriesView({
    super.key,
    required this.quizzes,
    required this.loading,
    required this.errorMessage,
    required this.onRetry,
    this.onOpenQuiz,
    this.selectedCategory,
    this.onSelectCategory,
  });

  final List<QuizModel> quizzes;
  final bool loading;
  final String? errorMessage;
  final VoidCallback onRetry;
  final ValueChanged<String>? onOpenQuiz;
  final String? selectedCategory;
  final ValueChanged<String>? onSelectCategory;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final activeQuizzes = selectedCategory == null ? quizzes : quizzesInTrack(selectedCategory!, quizzes);
    final activeTrack = selectedCategory == null
        ? null
        : qsCategoryTracks.firstWhere((track) => track.id == selectedCategory);

    return ListView(
      padding: const EdgeInsets.fromLTRB(QsSpace.page, QsSpace.lg, QsSpace.page, QsSpace.xl),
      children: [
        QsEntrance(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              QsIconTile(icon: Icons.layers_rounded, tone: t.primary),
              const SizedBox(width: QsSpace.sm),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('الفئات والمسارات الأكاديمية', style: QsType.cardTitle(t)),
                    const SizedBox(height: 2),
                    Text('تصفح مسارات علمية حية ومنتقاة بعناية لزيادة تحصيلك المعرفي والتفوق الأكاديمي.', style: QsType.small(t)),
                  ],
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 6),
        Text(
          'المسارات دي بتتجمّع من موضوع كل اختبار (عنوانه ووصفه)، فالاختبار ممكن يظهر في أكتر من مسار. اضغط على مسار تشوف اختباراته.',
          style: QsType.micro(t).copyWith(color: t.muted),
        ),
        const SizedBox(height: QsSpace.md),
        if (loading)
          const QsCatalogSkeleton(label: 'نجهّز المسارات لك…')
        else if (errorMessage != null)
          QsErrorState(title: 'تعذّر تحميل المسارات', body: errorMessage!, onRetry: onRetry)
        else ...[
          LayoutBuilder(
            builder: (context, constraints) {
              const gap = QsSpace.sm;
              final width = (constraints.maxWidth - gap) / 2;
              return Wrap(
                spacing: gap,
                runSpacing: gap,
                children: [
                  for (final track in qsCategoryTracks)
                    SizedBox(
                      width: width,
                      child: _TrackCard(
                        track: track,
                        count: quizzesInTrack(track.id, quizzes).length,
                        selected: selectedCategory == track.id,
                        onTap: () => onSelectCategory?.call(track.id),
                      ),
                    ),
                ],
              );
            },
          ),
          const SizedBox(height: QsSpace.lg),
          Row(
            children: [
              Icon(Icons.diamond_outlined, size: 16, color: t.coral),
              const SizedBox(width: 6),
              Expanded(
                child: Text(
                  activeTrack == null ? 'الاختبارات المتوفرة:' : 'الاختبارات المتوفرة: ${activeTrack.title}',
                  style: QsType.cardTitle(t),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
              Text('${activeQuizzes.length} اختبار متاح', style: QsType.micro(t).copyWith(color: t.muted)),
            ],
          ),
          const SizedBox(height: QsSpace.sm),
          if (activeQuizzes.isEmpty)
            QsEmptyState(
              icon: Icons.diamond_outlined,
              title: 'المسار ده لسه مفيش فيه اختبارات',
              body: 'اختار مسار تاني من فوق، أو اضغط تاني على نفس المسار عشان ترجع لكل الاختبارات.',
            )
          else
            for (var i = 0; i < activeQuizzes.length; i++) ...[
              if (i > 0) const SizedBox(height: QsSpace.sm),
              QsEntrance(
                index: i,
                child: QsQuizCard(
                  quiz: activeQuizzes[i],
                  onOpen: onOpenQuiz == null ? null : () => onOpenQuiz!(activeQuizzes[i].id),
                ),
              ),
            ],
        ],
      ],
    );
  }
}

class _TrackCard extends StatelessWidget {
  const _TrackCard({required this.track, required this.count, required this.selected, required this.onTap});

  final QsCategoryTrack track;
  final int count;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return QsPressable(
      borderRadius: QsRadius.card,
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.all(QsSpace.md),
        decoration: BoxDecoration(
          color: selected ? t.primary.withValues(alpha: .10) : t.surface,
          borderRadius: BorderRadius.circular(QsRadius.card),
          border: Border.all(color: selected ? t.primary : t.border, width: selected ? 1.6 : 1),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Container(
              width: 44,
              height: 44,
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                  colors: [track.tone, track.tone.withValues(alpha: .62)],
                ),
                borderRadius: BorderRadius.circular(14),
              ),
              child: Icon(track.icon, color: t.ivory, size: 22),
            ),
            const SizedBox(height: 10),
            Text(
              track.title,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: QsType.small(t).copyWith(fontWeight: FontWeight.w800, color: selected ? t.primary : t.text),
            ),
            const SizedBox(height: 6),
            QsPill(label: '$count اختبار', tone: selected ? QsPillTone.teal : QsPillTone.neutral, filled: selected),
          ],
        ),
      ),
    );
  }
}
