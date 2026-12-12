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
import 'admin_quiz_editor_screen.dart';
import 'home_screen.dart' show QuizTakersSheet;
import 'quiz_creator_screen.dart';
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

  /// The signed-in account, for the card actions: who they are, and whether they
  /// moderate. Read from the device's copy first so the buttons are there on the
  /// first frame, then confirmed by a real read.
  ProfileModel? _viewer;

  static const _allCategories = 'الكل';

  @override
  void initState() {
    super.initState();
    _load();
    _loadViewer();
  }

  Future<void> _loadViewer() async {
    try {
      final cached = await widget.repository.cachedOwnProfile();
      if (mounted && cached != null) setState(() => _viewer = cached);
    } catch (_) {
      // No copy on this device: no card actions until the account is known.
    }
    try {
      final fresh = await widget.repository.loadOwnProfile();
      if (mounted) setState(() => _viewer = fresh);
    } catch (_) {
      // The cached answer, or none, stands.
    }
  }

  /// The same conditions the web's card uses: a signed-in account may act on a
  /// quiz it made, and an admin may act on any. Nothing is offered otherwise.
  bool _canModerate(QuizModel quiz) => _viewer?.isAdmin == true;

  /// One gate for the card actions. The maker on his own quiz, an admin on any,
  /// and nobody else. Which editor the pencil opens is decided in [_edit], not
  /// here: the same gate serves both editors.
  bool _canActOn(QuizModel quiz) => _isMine(quiz) || _canModerate(quiz);

  bool _isMine(QuizModel quiz) {
    final me = _viewer?.id ?? '';
    return me.isNotEmpty && quiz.creatorId.isNotEmpty && quiz.creatorId == me;
  }

  Future<void> _delete(QuizModel quiz) async {
    final t = context.qs;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('تحذف الاختبار؟'),
        content: Text('«${quiz.title}» هيتشال من كل مكان، ومش هينفع نرجّعه.'),
        actions: [
          TextButton(
              onPressed: () => Navigator.of(dialogContext).pop(false),
              child: const Text('إلغاء')),
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: Text('احذف', style: TextStyle(color: t.danger)),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    try {
      final deleted = await widget.repository.deleteQuiz(quiz.id);
      if (!mounted) return;
      if (deleted) {
        setState(() => _quizzes = [for (final row in _quizzes) if (row.id != quiz.id) row]);
        ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text('اتحذف «${quiz.title}».')));
      } else {
        ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('مقدرناش نحذفه. يمكن مش من اختباراتك.')));
      }
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('الحذف مش متاح دلوقتي، جرّب تاني.')));
    }
  }

  void _showTakers(QuizModel quiz) {
    final t = context.qs;
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: t.surface,
      shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(QsRadius.cardLarge))),
      builder: (_) => QuizTakersSheet(repository: widget.repository, quiz: quiz),
    );
  }

  void _edit(QuizModel quiz) {
    // The editor the app has is the admin one. A maker editing their own quiz is
    // a screen this app does not have yet, so that button is not drawn for them.
    Navigator.of(context).push(MaterialPageRoute(
      builder: (_) => AdminQuizEditorScreen(
          repository: widget.repository, initialQuizId: quiz.id),
    ));
  Future<void> _edit(QuizModel quiz) async {
    // Your own quiz is edited in your own editor: the creator screen opens with
    // it loaded and saves it back through the server as the maker, and the list
    // is re-read on the way back so a renamed quiz shows its new name.
    if (_isMine(quiz)) {
      await Navigator.of(context).push(MaterialPageRoute(
        builder: (_) => Scaffold(
          body: QuizCreatorScreen(
              repository: widget.repository, initialQuizId: quiz.id),
        ),
      ));
      if (mounted) _load();
      return;
    }
    // Someone else's quiz is the admin editor's, and the gate above only lets an
    // admin reach this branch.
    Navigator.of(context).push(MaterialPageRoute(
      builder: (_) => AdminQuizEditorScreen(
          repository: widget.repository, initialQuizId: quiz.id),
    ));
  }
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
                  child: QsQuizCard(
                    quiz: quizzes[i],
                    onOpen: () => _open(quizzes[i]),
                    onShowTakers: _canActOn(quizzes[i])
                        ? () => _showTakers(quizzes[i])
                        : null,
                    onDelete: _isMine(quizzes[i]) ? () => _delete(quizzes[i]) : null,
                    onEdit: _canActOn(quizzes[i]) ? () => _edit(quizzes[i]) : null,
                  ),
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
