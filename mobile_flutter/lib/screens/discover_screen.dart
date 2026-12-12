// «اكتشف» — public quiz search. Rebuilt on the shared design tokens so it
// follows the active theme like the rest of the app: the cards, the empty
// state and the error state all take their colours from `context.qs` instead
// of painting a fixed dark surface.
//
// The category chips are derived from the categories actually present in the
// loaded quizzes. A chip therefore always matches at least one card; the old
// fixed list («عام، علوم، لغات، تاريخ») was invented, and the server filters
// with an exact `category = ?`, so those chips could never return anything.
import 'dart:async';

import 'package:flutter/material.dart';

import '../data/quizspace_repository.dart';
import '../design/qs_motion.dart';
import '../design/qs_tokens.dart';
import '../design/qs_widgets.dart';
import '../models/profile_models.dart';
import 'quiz_solve_screen.dart';

class DiscoverScreen extends StatefulWidget {
  const DiscoverScreen({super.key, required this.repository});

  final QuizSpaceRepository repository;

  @override
  State<DiscoverScreen> createState() => _DiscoverScreenState();
}

/// How the page orders what it already has. The server sends the newest first and
/// nothing else, so the other three are sorted here, over the same rows: no extra
/// request, and no second answer from the server to disagree with.
enum DiscoverSort { newest, alphabetical, topRated, mostSolved }

const _sortLabels = <DiscoverSort, String>{
  DiscoverSort.newest: 'الأحدث',
  DiscoverSort.alphabetical: 'أبجديًا',
  DiscoverSort.topRated: 'الأعلى تقييمًا',
  DiscoverSort.mostSolved: 'الأكثر حلًا',
};

class _DiscoverScreenState extends State<DiscoverScreen> {
  final _searchController = TextEditingController();
  Timer? _debounce;
  List<QuizModel> _quizzes = const [];
  bool _loading = true;
  Object? _error;
  String _category = _allCategories;
  DiscoverSort _sort = DiscoverSort.newest;

  static const _allCategories = 'الكل';

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _searchController.dispose();
    super.dispose();
  }

  /// Chips come from the loaded page, so every chip has results behind it.
  List<String> get _categories {
    final seen = <String>{};
    for (final quiz in _quizzes) {
      final category = quiz.category.trim();
      if (category.isNotEmpty) seen.add(category);
    }
    return [_allCategories, ...seen];
  }

  List<QuizModel> get _visible {
    final rows = _category == _allCategories
        ? [..._quizzes]
        : _quizzes.where((quiz) => quiz.category.trim() == _category).toList();
    switch (_sort) {
      case DiscoverSort.newest:
        // The server's order already; a row without a date keeps its place.
        rows.sort((a, b) {
          final left = a.createdAt;
          final right = b.createdAt;
          if (left == null && right == null) return 0;
          if (left == null) return 1;
          if (right == null) return -1;
          return right.compareTo(left);
        });
      case DiscoverSort.alphabetical:
        rows.sort((a, b) => a.title.trim().compareTo(b.title.trim()));
      case DiscoverSort.topRated:
        rows.sort((a, b) {
          final byRating = b.averageRating.compareTo(a.averageRating);
          return byRating != 0 ? byRating : b.totalPlays.compareTo(a.totalPlays);
        });
      case DiscoverSort.mostSolved:
        rows.sort((a, b) {
          final byPlays = b.totalPlays.compareTo(a.totalPlays);
          return byPlays != 0 ? byPlays : b.averageRating.compareTo(a.averageRating);
        });
    }
    return rows;
  }

  void _onSearchChanged(String value) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 400), () {
      if (mounted) _load();
    });
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final quizzes = await widget.repository.loadPublicQuizzes(search: _searchController.text);
      if (!mounted) return;
      setState(() {
        _quizzes = quizzes;
        // A new search can drop the category the user had picked.
        if (!_categories.contains(_category)) _category = _allCategories;
      });
    } catch (error) {
      if (mounted) setState(() => _error = error);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _open(QuizModel quiz) {
    Navigator.of(context).push(MaterialPageRoute(
      builder: (_) => QuizSolveScreen(repository: widget.repository, quizId: quiz.id),
    ));
  }

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final quizzes = _visible;
    // No Scaffold and no AppBar: the shell already draws the header for this tab,
    // and a second title bar under it read as two headers for one page.
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(QsSpace.page, QsSpace.lg, QsSpace.page, QsSpace.xl),
        children: [
          if (Navigator.of(context).canPop()) ...[
            Align(
              alignment: AlignmentDirectional.centerStart,
              child: SizedBox(
                width: 150,
                child: QsGhostButton(label: 'رجوع', icon: Icons.arrow_forward_rounded, onPressed: () => Navigator.of(context).pop()),
              ),
            ),
            const SizedBox(height: QsSpace.md),
          ],
          QsSearchField(controller: _searchController, onChanged: _onSearchChanged),
          const SizedBox(height: QsSpace.md),
          // Four orders on one line, wrapped rather than scrolled: an option a
          // person has to swipe sideways to find is an option most will not know
          // is there.
          Row(
            children: [
              Icon(Icons.swap_vert_rounded, size: 18, color: t.muted),
              const SizedBox(width: 6),
              Text('الترتيب', style: QsType.micro(t)),
            ],
          ),
          const SizedBox(height: QsSpace.xs),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final sort in DiscoverSort.values)
                _SortChip(
                  label: _sortLabels[sort]!,
                  active: sort == _sort,
                  onTap: () => setState(() => _sort = sort),
                ),
            ],
          ),
          if (_categories.length > 1) ...[
            const SizedBox(height: QsSpace.md),
            QsFilterChips(
              labels: _categories,
              selected: _category,
              onSelect: (value) => setState(() => _category = value),
            ),
          ],
          const SizedBox(height: QsSpace.lg),
          if (_loading)
            const QsCatalogSkeleton(cards: 4)
          else if (_error != null)
            QsErrorState(
              title: 'تعذر تحميل الاختبارات العامة',
              body: 'اتأكد من الاتصال وجرّب تاني.',
              onRetry: _load,
            )
          else if (quizzes.isEmpty)
            QsEmptyState(
              icon: Icons.search_off_rounded,
              title: _category == _allCategories ? 'مفيش اختبارات مطابقة' : 'مفيش اختبارات في التصنيف ده',
              body: 'جرّب كلمة بحث مختلفة.',
            )
          else
            for (var i = 0; i < quizzes.length; i++)
              QsEntrance(
                index: i.clamp(0, 5),
                child: Padding(
                  padding: const EdgeInsets.only(bottom: QsSpace.md),
                  child: QsQuizCard(quiz: quizzes[i], onOpen: () => _open(quizzes[i])),
                ),
              ),
        ],
      ),
    );
  }
}

/// One order in the sort row: a pill that says what it will do, and shows when it
/// is the one in use.
class _SortChip extends StatelessWidget {
  const _SortChip({required this.label, required this.active, required this.onTap});

  final String label;
  final bool active;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(QsRadius.chip),
      child: AnimatedContainer(
        duration: QsMotion.press,
        padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 7),
        decoration: BoxDecoration(
          color: active ? t.primary : t.surface,
          borderRadius: BorderRadius.circular(QsRadius.chip),
          border: Border.all(color: active ? t.primary : t.border),
        ),
        child: Text(
          label,
          style: QsType.micro(t).copyWith(
            color: active ? t.surface : t.text,
            fontWeight: FontWeight.w800,
          ),
        ),
      ),
    );
  }
}
