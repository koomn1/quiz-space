import 'dart:async';

import 'package:flutter/material.dart';

import '../data/quizspace_repository.dart';
import '../design/qs_motion.dart';
import '../design/qs_tokens.dart';
import '../design/qs_widgets.dart';
import '../models/profile_models.dart';
import '../services/permissions_service.dart';

/// Home tab. Loading, error and empty states follow the web dashboard:
/// a catalog skeleton while the profile loads, an inline error card with a
/// retry, and the same card rhythm once data is in.
class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key, required this.repository, this.showBottomNavigation = true, this.onOpenQuiz, this.onCreateQuiz});

  final QuizSpaceRepository repository;
  final bool showBottomNavigation;
  final ValueChanged<String>? onOpenQuiz;
  final VoidCallback? onCreateQuiz;

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  ProfileModel? _profile;
  Object? _error;
  bool _loading = true;
  final _permissions = AppPermissionsService();

  @override
  void initState() {
    super.initState();
    _loadProfile();
    _requestNotifications();
  }

  Future<void> _requestNotifications() async {
    try {
      await _permissions.requestNotificationsOnce();
    } catch (_) {
      // A denied notification permission must not block the app.
    }
  }

  /// True while the page is showing the device's copy because the fresh read has
  /// not answered yet.
  bool _stale = false;

  Future<void> _loadProfile() async {
    // The device's last profile is drawn before the network is asked. A cold
    // start on a slow connection used to paint a blank page, and the plan line
    // on the greeting card read «الخطة المجانية» for a member who pays: the
    // cached copy is the server's own last answer, so the plan is right from the
    // first frame.
    if (_profile == null) {
      final cached = await widget.repository.cachedOwnProfile();
      if (!mounted) return;
      if (cached != null && _profile == null) {
        setState(() {
          _profile = cached;
          _stale = true;
        });
      }
    }
    setState(() {
      _loading = _profile == null;
      _error = null;
    });

    // Two attempts: a cold start can lose the first one to a slow handshake
    // without anything being wrong with the account.
    for (var attempt = 0; attempt < 2; attempt++) {
      try {
        final profile = await widget.repository.loadOwnProfile();
        if (!mounted) return;
        setState(() {
          _profile = profile;
          _stale = false;
          _error = null;
        });
        break;
      } catch (error) {
        if (!mounted) return;
        if (attempt == 0) {
          await Future<void>.delayed(const Duration(milliseconds: 400));
          continue;
        }
        // Both attempts failed. A cached plan stays on screen, quietly marked;
        // only an account with no copy at all is shown the error.
        setState(() => _error = _profile == null ? error : null);
      }
    }
    if (mounted) setState(() => _loading = false);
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
    final t = context.qs;
    final profile = _profile;
    if (profile != null) {
      return ColoredBox(
        color: t.canvas,
        child: Column(
          children: [
            if (_stale)
              Container(
                width: double.infinity,
                padding: const EdgeInsets.symmetric(
                    horizontal: QsSpace.page, vertical: 8),
                color: t.surfaceStrong,
                child: Text('بنحدّث بياناتك… اللي على الشاشة آخر نسخة محفوظة.',
                    maxLines: 2,
                    style: QsType.micro(t)),
              ),
            Expanded(
              child: HomeDashboardView(
                profile: profile,
                onRefresh: _loadProfile,
                onShowTakers: _showTakers,
                onOpenQuiz: widget.onOpenQuiz,
                onCreateQuiz: widget.onCreateQuiz,
                onSearch: ({required search, required category}) =>
                    widget.repository.loadPublicQuizzes(
                        search: search, category: category, limit: 30),
              ),
            ),
          ],
        ),
      );
    }
    return ColoredBox(
      color: t.canvas,
      child: _loading
          ? const Padding(
              padding: EdgeInsets.fromLTRB(QsSpace.page, QsSpace.lg, QsSpace.page, QsSpace.lg),
              child: SingleChildScrollView(child: QsCatalogSkeleton(cards: 3, label: 'نجهّز لوحتك…')),
            )
          : _error != null
              ? Padding(
                  padding: const EdgeInsets.all(QsSpace.page),
                  child: QsErrorState(
                    title: 'لوحتك موجودة، لكن البيانات لم تكتمل',
                    body: _errorMessage(_error),
                    onRetry: _loadProfile,
                  ),
                )
              // No profile and no error is not a state the loader leaves
              // behind; if it ever happens the page waits rather than crashing.
              : const Padding(
                  padding: EdgeInsets.fromLTRB(QsSpace.page, QsSpace.lg, QsSpace.page, QsSpace.lg),
                  child: SingleChildScrollView(child: QsCatalogSkeleton(cards: 3, label: 'نجهّز لوحتك…')),
                ),
    );
  }

  String _errorMessage(Object? error) {
    if (error is MobileSessionException) return error.message;
    return 'تعذر تحميل بيانات حسابك الآن. تحقق من الإنترنت وحاول مرة أخرى.';
  }
}

/// Pure dashboard content so it can be rendered without a repository
/// (used by the golden parity tests).
class HomeDashboardView extends StatefulWidget {
  const HomeDashboardView({
    super.key,
    required this.profile,
    required this.onRefresh,
    required this.onShowTakers,
    this.onOpenQuiz,
    this.onCreateQuiz,
    this.onSearch,
  });

  final ProfileModel profile;
  final Future<void> Function() onRefresh;

  /// The server's own search, the one the discover page uses. The home page
  /// used to filter the quizzes already in memory, which looked like a search
  /// and never asked anything.
  final Future<List<QuizModel>> Function({required String search, required String category})? onSearch;
  final ValueChanged<QuizModel> onShowTakers;
  final ValueChanged<String>? onOpenQuiz;
  final VoidCallback? onCreateQuiz;

  @override
  State<HomeDashboardView> createState() => _HomeDashboardViewState();
}

class _HomeDashboardViewState extends State<HomeDashboardView> {
  String _query = '';
  String _category = 'الكل';
  bool _searchOpen = false;

  /// The server's answer to the current query and category, null while none is
  /// active. Nothing is filtered here: the numbers and the rows both come back.
  List<QuizModel>? _results;
  bool _searching = false;
  String? _searchError;
  Timer? _debounce;
  int _generation = 0;

  @override
  void dispose() {
    _debounce?.cancel();
    super.dispose();
  }

  bool get _active => _query.trim().isNotEmpty || _category != 'الكل';

  void _onQueryChanged(String value) {
    setState(() => _query = value);
    _scheduleSearch();
  }

  void _onCategoryChanged(String value) {
    setState(() => _category = value);
    _scheduleSearch();
  }

  void _scheduleSearch() {
    _debounce?.cancel();
    if (!_active) {
      setState(() {
        _results = null;
        _searching = false;
        _searchError = null;
      });
      return;
    }
    _debounce = Timer(const Duration(milliseconds: 350), _runSearch);
  }

  Future<void> _runSearch() async {
    final search = widget.onSearch;
    if (search == null) return;
    final generation = ++_generation;
    setState(() {
      _searching = true;
      _searchError = null;
    });
    try {
      final rows = await search(
        search: _query.trim(),
        category: _category == 'الكل' ? '' : _category,
      );
      if (!mounted || generation != _generation) return;
      setState(() {
        _results = rows;
        _searching = false;
      });
    } catch (_) {
      if (!mounted || generation != _generation) return;
      setState(() {
        _searching = false;
        _searchError = 'مش قادرين ندوّر على السيرفر دلوقتي. جرّب تاني.';
      });
    }
  }

  List<String> get _categories {
    final set = <String>{'الكل'};
    for (final quiz in widget.profile.createdQuizzes) {
      if (quiz.category.trim().isNotEmpty) set.add(quiz.category.trim());
    }
    return set.toList(growable: false);
  }

  List<QuizModel> get _visible {
    final query = _query.trim();
    return widget.profile.createdQuizzes.where((quiz) {
      final matchesCategory = _category == 'الكل' || quiz.category.trim() == _category;
      final matchesQuery = query.isEmpty || quiz.title.contains(query) || quiz.description.contains(query);
      return matchesCategory && matchesQuery;
    }).toList(growable: false);
  }

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final profile = widget.profile;
    final active = _active;
    final quizzes = active ? (_results ?? const <QuizModel>[]) : _visible;
    final totalQuestions = profile.createdQuizzes.fold<int>(0, (sum, quiz) => sum + quiz.questionsCount);
    final totalPlays = profile.createdQuizzes.fold<int>(0, (sum, quiz) => sum + quiz.totalPlays);
    final rated = profile.createdQuizzes.where((quiz) => quiz.averageRating > 0).toList(growable: false);
    final averageRating = rated.isEmpty ? 0.0 : rated.map((q) => q.averageRating).reduce((a, b) => a + b) / rated.length;

    return RefreshIndicator(
      onRefresh: widget.onRefresh,
      color: t.primary,
      backgroundColor: t.surface,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(QsSpace.page, QsSpace.md, QsSpace.page, QsSpace.xl),
        children: [
          QsEntrance(child: _GreetingCard(profile: profile, onRefresh: widget.onRefresh)),
          const SizedBox(height: QsSpace.lg),
          Row(
            children: [
              Expanded(
                child: QsEntrance(
                  index: 1,
                  child: QsStatCard(value: '${profile.createdQuizzes.length}', label: 'اختبارات منشورة', icon: Icons.menu_book_rounded, tone: t.secondary),
                ),
              ),
              const SizedBox(width: QsSpace.sm),
              Expanded(
                child: QsEntrance(
                  index: 2,
                  child: QsStatCard(value: totalQuestions > 0 ? _thousands(totalQuestions) : '—', label: 'سؤال محفوظ', icon: Icons.help_outline_rounded, tone: t.secondary),
                ),
              ),
            ],
          ),
          const SizedBox(height: QsSpace.sm),
          Row(
            children: [
              Expanded(
                child: QsEntrance(
                  index: 3,
                  child: QsStatCard(value: _thousands(totalPlays), label: 'مرات الحل', icon: Icons.groups_rounded, tone: t.primary),
                ),
              ),
              const SizedBox(width: QsSpace.sm),
              Expanded(
                child: QsEntrance(
                  index: 4,
                  child: QsStatCard(
                    value: averageRating > 0 ? averageRating.toStringAsFixed(1) : '—',
                    label: 'متوسط التقييم',
                    icon: Icons.star_rounded,
                    tone: t.coral,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: QsSpace.xl),
          QsEntrance(
            index: 5,
            child: QsSectionHeader(title: 'استكشف اختباراتك وابدأ من هنا'),
          ),
          const SizedBox(height: QsSpace.md),
          QsEntrance(
            index: 6,
            child: Row(
              children: [
                Expanded(
                  child: QsPrimaryButton(
                    label: 'إنشاء اختبار',
                    icon: Icons.auto_awesome_rounded,
                    height: 46,
                    onPressed: widget.onCreateQuiz,
                  ),
                ),
                const SizedBox(width: QsSpace.sm),
                Expanded(
                  child: QsGhostButton(
                    label: _searchOpen ? 'إخفاء البحث' : 'بحث سريع',
                    icon: Icons.search_rounded,
                    onPressed: () => setState(() => _searchOpen = !_searchOpen),
                  ),
                ),
              ],
            ),
          ),
          AnimatedSize(
            duration: qsReduceMotion(context) ? Duration.zero : QsMotion.route,
            curve: QsMotion.easeOutExpo,
            child: _searchOpen
                ? Padding(
                    padding: const EdgeInsets.only(top: QsSpace.md),
                    child: QsSearchField(onChanged: _onQueryChanged),
                  )
                : const SizedBox(width: double.infinity),
          ),
          const SizedBox(height: QsSpace.md),
          QsEntrance(
            index: 7,
            child: QsFilterChips(
              labels: _categories,
              selected: _category,
              onSelect: _onCategoryChanged,
            ),
          ),
          if (active) ...[
            const SizedBox(height: QsSpace.sm),
            Text(
              _searching
                  ? 'بندوّر على السيرفر…'
                  : (_searchError ?? 'النتايج من كل الاختبارات المنشورة، مش من قايمتك.'),
              style: QsType.micro(t).copyWith(
                color: _searchError != null ? t.danger : t.muted,
              ),
            ),
          ],
          const SizedBox(height: QsSpace.lg),
          if (!active && profile.createdQuizzes.isEmpty)
            QsEmptyState(
              icon: Icons.menu_book_rounded,
              title: 'لسه مفيش اختبارات منشورة',
              body: 'ابدأ باختبار يدوي أو ولّد واحد من ملف، وهيظهر هنا على طول.',
              action: QsPrimaryButton(label: 'إنشاء اختبار', icon: Icons.add_rounded, expand: false, onPressed: widget.onCreateQuiz),
            )
          else if (quizzes.isEmpty && !_searching && _searchError == null)
            const QsEmptyState(icon: Icons.search_off_rounded, title: 'مفيش نتائج للبحث ده', body: 'جرّب كلمة تانية أو اختار تصنيف مختلف.')
          else
            for (var i = 0; i < quizzes.length; i++)
              QsEntrance(
                index: 8 + i.clamp(0, 4),
                child: Padding(
                  padding: const EdgeInsets.only(bottom: QsSpace.md),
                  child: QsQuizCard(
                    quiz: quizzes[i],
                    onOpen: widget.onOpenQuiz == null ? null : () => widget.onOpenQuiz!(quizzes[i].id),
                    onShowTakers: () => widget.onShowTakers(quizzes[i]),
                  ),
                ),
              ),
        ],
      ),
    );
  }
}

class _GreetingCard extends StatelessWidget {
  const _GreetingCard({required this.profile, required this.onRefresh});

  final ProfileModel profile;
  final Future<void> Function() onRefresh;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return QsCard(
      gradient: LinearGradient(
        begin: Alignment.topRight,
        end: Alignment.bottomLeft,
        colors: [t.primary, t.primary.withValues(alpha: .88), t.coral.withValues(alpha: .92)],
      ),
      borderColor: Colors.transparent,
      padding: const EdgeInsets.all(QsSpace.lg),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              QsAvatar(photoUrl: profile.photoUrl, radius: 24),
              const SizedBox(width: QsSpace.sm),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      profile.name.isEmpty ? 'أهلًا بك' : 'أهلًا ${profile.name}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: QsType.cardTitle(t).copyWith(color: t.ivory, fontSize: 18),
                    ),
                    const SizedBox(height: 2),
                    Text('جاهز تكمل رحلتك؟', style: QsType.micro(t).copyWith(color: t.ivory.withValues(alpha: .78))),
                  ],
                ),
              ),
              QsPressable(
                borderRadius: 999,
                onTap: () => onRefresh(),
                child: Container(
                  width: 36,
                  height: 36,
                  decoration: BoxDecoration(color: Colors.white.withValues(alpha: .18), shape: BoxShape.circle),
                  child: Icon(Icons.refresh_rounded, size: 19, color: t.ivory),
                ),
              ),
            ],
          ),
          const SizedBox(height: QsSpace.md),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              QsPill(
                label: profile.isFounder ? 'حساب مؤسس' : profile.isPremium ? 'خطة الماسية' : 'الخطة المجانية',
                icon: profile.isPremium || profile.isFounder ? Icons.workspace_premium_rounded : Icons.school_outlined,
                tone: QsPillTone.gold,
                filled: true,
              ),
              QsPill(label: '${profile.xp} XP', icon: Icons.bolt_rounded, tone: QsPillTone.neutral, filled: true),
              QsPill(label: 'دقة ${profile.accuracy}%', icon: Icons.speed_rounded, tone: QsPillTone.neutral, filled: true),
            ],
          ),
        ],
      ),
    );
  }
}

String _thousands(int value) {
  final digits = value.toString();
  final buffer = StringBuffer();
  for (var i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 == 0) buffer.write(',');
    buffer.write(digits[i]);
  }
  return buffer.toString();
}

/// Sheet listing who solved a quiz. Restyled to the same surfaces as the
/// dashboard; behaviour is unchanged.
class QuizTakersSheet extends StatefulWidget {
  const QuizTakersSheet({super.key, required this.repository, required this.quiz});

  final QuizSpaceRepository repository;
  final QuizModel quiz;

  @override
  State<QuizTakersSheet> createState() => _QuizTakersSheetState();
}

class _QuizTakersSheetState extends State<QuizTakersSheet> {
  /// Asked for once, when the sheet opens. Built inline in build() it fired a
  /// fresh request on every rebuild of the sheet.
  late final Future<List<TakerModel>> _takers = widget.repository.loadQuizTakers(widget.quiz.id);

  @override
  Widget build(BuildContext context) {
    final quiz = widget.quiz;
    final t = context.qs;
    return SizedBox(
      height: MediaQuery.sizeOf(context).height * 0.82,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(QsSpace.page, 10, QsSpace.page, QsSpace.page),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Center(
              child: Container(
                width: 42,
                height: 4,
                decoration: BoxDecoration(color: t.border, borderRadius: BorderRadius.circular(5)),
              ),
            ),
            const SizedBox(height: QsSpace.lg),
            Text('الأعضاء الذين حلوا الاختبار', style: QsType.title(t)),
            const SizedBox(height: 4),
            Text(quiz.title, maxLines: 2, overflow: TextOverflow.ellipsis, style: QsType.small(t)),
            const SizedBox(height: QsSpace.lg),
            Expanded(
              child: FutureBuilder<List<TakerModel>>(
                future: _takers,
                builder: (context, snapshot) {
                  if (snapshot.connectionState == ConnectionState.waiting) return const QsCatalogSkeleton(cards: 2, label: 'بنجيب القائمة…');
                  if (snapshot.hasError) {
                    return const QsEmptyState(icon: Icons.cloud_off_rounded, title: 'تعذر تحميل القائمة', body: 'حاول مرة أخرى بعد لحظة.');
                  }
                  final takers = snapshot.data ?? const <TakerModel>[];
                  if (takers.isEmpty) {
                    return const QsEmptyState(icon: Icons.groups_outlined, title: 'لم يحل أحد هذا الاختبار بعد', body: 'شارك الاختبار عشان تبدأ تشوف النتايج هنا.');
                  }
                  return ListView.separated(
                    itemCount: takers.length,
                    separatorBuilder: (_, __) => const SizedBox(height: QsSpace.sm),
                    itemBuilder: (context, index) => _TakerTile(taker: takers[index]),
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _TakerTile extends StatelessWidget {
  const _TakerTile({required this.taker});

  final TakerModel taker;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final percentage = qsPercent(taker.score, taker.totalQuestions);
    return Container(
      padding: const EdgeInsets.all(QsSpace.md),
      decoration: BoxDecoration(color: t.surfaceStrong, borderRadius: BorderRadius.circular(QsRadius.tile), border: Border.all(color: t.border)),
      child: Row(
        children: [
          QsAvatar(radius: 18, fallback: Icons.person_outline_rounded),
          const SizedBox(width: QsSpace.sm),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(taker.name.isEmpty ? 'عضو بدون اسم' : taker.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: QsType.cardTitle(t).copyWith(fontSize: 14.5)),
                Text('${taker.attemptsCount} محاولة', style: QsType.micro(t)),
              ],
            ),
          ),
          QsPill(
            label: '$percentage%',
            tone: percentage >= 80 ? QsPillTone.teal : QsPillTone.gold,
            filled: true,
          ),
        ],
      ),
    );
  }
}
