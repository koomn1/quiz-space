import 'package:flutter/material.dart';

import '../data/quizspace_repository.dart';
import '../design/qs_motion.dart';
import '../design/qs_tokens.dart';
import '../design/qs_widgets.dart';
import '../models/profile_models.dart';
import 'home_screen.dart';

/// «اختباراتي» — the quiz list. Mirrors the web page: title with a count
/// badge, a refresh pill, the catalog skeleton while loading, then the same
/// quiz cards the dashboard uses.
class QuizLibraryScreen extends StatefulWidget {
  const QuizLibraryScreen({super.key, required this.repository, this.onOpenQuiz});

  final QuizSpaceRepository repository;
  final ValueChanged<String>? onOpenQuiz;

  @override
  State<QuizLibraryScreen> createState() => _QuizLibraryScreenState();
}

class _QuizLibraryScreenState extends State<QuizLibraryScreen> {
  ProfileModel? _profile;
  Object? _error;
  bool _loading = true;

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

  Future<void> _showTakers(QuizModel quiz) async {
    final t = context.qs;
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: t.surface,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(QsRadius.cardLarge))),
      builder: (_) => QuizTakersSheet(repository: widget.repository, quiz: quiz),
    );
  }

  @override
  Widget build(BuildContext context) {
    return QuizLibraryView(
      profile: _profile,
      loading: _loading,
      errorMessage: _error == null ? null : (_error is MobileSessionException ? (_error as MobileSessionException).message : 'تعذر تحميل اختباراتك. تحقق من الاتصال وحاول مرة أخرى.'),
      onRefresh: _load,
      onOpenQuiz: widget.onOpenQuiz,
      onShowTakers: _showTakers,
    );
  }
}

/// Pure list view, renderable without a repository for golden tests.
class QuizLibraryView extends StatelessWidget {
  const QuizLibraryView({
    super.key,
    required this.profile,
    required this.loading,
    required this.errorMessage,
    required this.onRefresh,
    this.onOpenQuiz,
    this.onShowTakers,
  });

  final ProfileModel? profile;
  final bool loading;
  final String? errorMessage;
  final Future<void> Function() onRefresh;
  final ValueChanged<String>? onOpenQuiz;
  final ValueChanged<QuizModel>? onShowTakers;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final quizzes = profile?.createdQuizzes ?? const <QuizModel>[];
    return ColoredBox(
      color: t.canvas,
      child: RefreshIndicator(
        onRefresh: onRefresh,
        color: t.primary,
        backgroundColor: t.surface,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(QsSpace.page, QsSpace.lg, QsSpace.page, QsSpace.xl),
          children: [
            QsEntrance(
              child: Row(
                children: [
                  QsPill(label: '${quizzes.length}', tone: QsPillTone.neutral),
                  const SizedBox(width: 8),
                  Expanded(child: Text('اختباراتي', style: QsType.hero(t).copyWith(fontSize: 24))),
                  QsPressable(
                    borderRadius: QsRadius.chip,
                    onTap: () => onRefresh(),
                    child: Container(
                      height: 36,
                      padding: const EdgeInsets.symmetric(horizontal: 14),
                      decoration: BoxDecoration(
                        color: t.surface,
                        borderRadius: BorderRadius.circular(QsRadius.chip),
                        border: Border.all(color: t.border),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(Icons.refresh_rounded, size: 15, color: t.primary),
                          const SizedBox(width: 5),
                          Text('تحديث القائمة', style: QsType.micro(t).copyWith(color: t.text, fontSize: 12)),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 6),
            QsEntrance(
              index: 1,
              child: Text('إدارة وتحرير وحدد كل الاختبارات العلمية التي قمت بتأليفها.', style: QsType.small(t)),
            ),
            const SizedBox(height: QsSpace.lg),
            if (loading)
              const QsCatalogSkeleton(cards: 3)
            else if (errorMessage != null)
              QsErrorState(title: 'تعذر تحميل اختباراتك', body: errorMessage!, onRetry: () => onRefresh())
            else if (quizzes.isEmpty)
              QsEmptyState(
                icon: Icons.menu_book_rounded,
                title: 'لسه مفيش اختبارات منشورة',
                body: 'استخدم تبويب إنشاء لعمل اختبار يدوي أو تجهيز اختبار من ملف.',
                action: QsPrimaryButton(label: 'تحديث', icon: Icons.refresh_rounded, expand: false, onPressed: () => onRefresh()),
              )
            else
              for (var i = 0; i < quizzes.length; i++)
                QsEntrance(
                  index: 2 + i.clamp(0, 4),
                  child: Padding(
                    padding: const EdgeInsets.only(bottom: QsSpace.md),
                    child: QsQuizCard(
                      quiz: quizzes[i],
                      showCreatorTools: true,
                      onOpen: onOpenQuiz == null ? null : () => onOpenQuiz!(quizzes[i].id),
                      onShowTakers: onShowTakers == null ? null : () => onShowTakers!(quizzes[i]),
                      onShare: onShowTakers == null ? null : () => onShowTakers!(quizzes[i]),
                    ),
                  ),
                ),
          ],
        ),
      ),
    );
  }
}
