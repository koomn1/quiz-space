import 'dart:async';

import 'package:flutter/material.dart';

import '../data/quizspace_repository.dart';
import '../design/qs_frames.dart';
import '../design/qs_tokens.dart';
import '../design/qs_widgets.dart';
import '../services/deep_link_service.dart';
import '../widgets/nav_drawer.dart';
import 'achievements_screen.dart';
import 'analytics_screen.dart';
import 'categories_screen.dart';
import 'cosmo_screen.dart';
import 'discover_screen.dart';
import 'home_screen.dart';
import 'leaderboard_screen.dart';
import 'profile_screen.dart';
import 'quiz_creator_screen.dart';
import 'quiz_library_screen.dart';
import 'quiz_solve_screen.dart';
import 'settings_screen.dart';
import 'store_screen.dart';
import 'arcade_screen.dart';
import 'support_screen.dart';
import 'whiteboard_screen.dart';

/// App shell: header, tab content and the web's slide-in navigation drawer.
///
/// The web has no bottom tab bar. Its navigation is the header's menu button
/// opening a sidebar, so the app does the same: the drawer lists the web's
/// sidebar items in the web's order and with the web's labels (see
/// `src/components/Sidebar.tsx`), and the avatar in the header opens the
/// account screen the way it does on the web.
///
/// Tabs that have not been converted yet keep their existing dark screens, so
/// they are painted on their own dark surface inside the light shell instead
/// of showing white text on a white page.
class NativeAppShell extends StatefulWidget {
  const NativeAppShell({super.key, required this.repository, this.initialTab});

  final QuizSpaceRepository repository;

  /// The tab the shell opens on, by its id. The account's own screen is what a
  /// deep link and a test both want to land on; without it the shell starts at
  /// the top of the list.
  final String? initialTab;

  @override
  State<NativeAppShell> createState() => _NativeAppShellState();
}

class _ShellTab {
  const _ShellTab({
    required this.id,
    required this.label,
    required this.title,
    required this.icon,
    required this.selectedIcon,
    required this.page,
    this.converted = true,
    this.inDrawer = true,
  });

  final String id;

  /// Label the web uses for this destination.
  final String label;

  /// Title the header shows while the tab is open.
  final String title;
  final IconData icon;
  final IconData selectedIcon;
  final Widget page;

  /// False while the screen still uses the old dark palette.
  final bool converted;

  /// False for screens the web reaches some other way (the account screen is
  /// the header avatar on the web, not a sidebar item).
  final bool inDrawer;
}

class _NativeAppShellState extends State<NativeAppShell> {
  final _scaffoldKey = GlobalKey<ScaffoldState>();
  int _selectedIndex = 0;
  StreamSubscription<String>? _deepLinkSubscription;
  String? _lastHandledQuizId;

  /// Tabs are built the first time they are opened and then kept alive. All
  /// twelve used to be built at launch, so opening the app fired every screen's
  /// first load at once, and every image on every tab was fetched whether or not
  /// the tab was ever seen.
  final Set<int> _visited = {0};

  /// The account's photo and equipped frame, for the header avatar. The web
  /// shows both there; the app used to build the header with neither.
  String? _photoUrl;
  String? _frameAsset;

  late final List<_ShellTab> _tabs = [
    _ShellTab(
      id: 'landing',
      label: 'الرئيسية',
      title: 'الرئيسية',
      icon: Icons.home_outlined,
      selectedIcon: Icons.home_rounded,
      page: HomeScreen(
        repository: widget.repository,
        showBottomNavigation: false,
        onOpenQuiz: _openQuiz,
        onCreateQuiz: () => _select('create'),
      ),
    ),
    _ShellTab(
      id: 'explore',
      label: 'استكشاف',
      title: 'استكشاف',
      icon: Icons.public_outlined,
      selectedIcon: Icons.public_rounded,
      converted: true,
      page: DiscoverScreen(repository: widget.repository),
    ),
    _ShellTab(
      id: 'categories',
      label: 'التصنيفات',
      title: 'التصنيفات',
      icon: Icons.layers_outlined,
      selectedIcon: Icons.layers_rounded,
      page: CategoriesScreen(repository: widget.repository, onOpenQuiz: _openQuiz),
    ),
    _ShellTab(
      id: 'create',
      label: 'إنشاء اختبار',
      title: 'إنشاء اختبار',
      icon: Icons.auto_awesome_outlined,
      selectedIcon: Icons.auto_awesome_rounded,
      page: QuizCreatorScreen(repository: widget.repository),
    ),
    _ShellTab(
      id: 'my-quizzes',
      label: 'اختباراتي',
      title: 'اختباراتي',
      icon: Icons.menu_book_outlined,
      selectedIcon: Icons.menu_book_rounded,
      page: QuizLibraryScreen(repository: widget.repository, onOpenQuiz: _openQuiz),
    ),
    _ShellTab(
      id: 'analytics',
      label: 'لوحة التحليلات',
      title: 'لوحة التحليلات',
      icon: Icons.insights_outlined,
      selectedIcon: Icons.insights_rounded,
      converted: true,
      page: AnalyticsScreen(repository: widget.repository),
    ),
    _ShellTab(
      id: 'leaderboard',
      label: 'لوحة المتصدرين',
      title: 'لوحة المتصدرين',
      icon: Icons.emoji_events_outlined,
      selectedIcon: Icons.emoji_events_rounded,
      page: LeaderboardScreen(repository: widget.repository),
    ),
    _ShellTab(
      id: 'achievements',
      label: 'سجل الإنجازات',
      title: 'سجل الإنجازات',
      icon: Icons.workspace_premium_outlined,
      selectedIcon: Icons.workspace_premium_rounded,
      page: AchievementsScreen(repository: widget.repository),
    ),
    _ShellTab(
      id: 'rewards',
      label: 'المكافآت والألعاب',
      title: 'المكافآت',
      icon: Icons.sports_esports_outlined,
      selectedIcon: Icons.sports_esports_rounded,
      page: ArcadeScreen(repository: widget.repository),
    ),
    _ShellTab(
      id: 'store',
      label: 'المتجر',
      title: 'المتجر',
      icon: Icons.storefront_outlined,
      selectedIcon: Icons.storefront_rounded,
      page: StoreScreen(repository: widget.repository),
    ),
    _ShellTab(
      id: 'aichat',
      label: 'المساعد كوزمو',
      title: 'Cosmo',
      icon: Icons.auto_fix_high_outlined,
      selectedIcon: Icons.auto_fix_high_rounded,
      page: const CosmoScreen(),
    ),
    _ShellTab(
      id: 'whiteboard',
      label: 'السبورة الذكية',
      title: 'السبورة',
      icon: Icons.draw_outlined,
      selectedIcon: Icons.draw_rounded,
      page: const WhiteboardScreen(),
    ),
    _ShellTab(
      id: 'settings',
      label: 'الإعدادات',
      title: 'الإعدادات',
      icon: Icons.settings_outlined,
      selectedIcon: Icons.settings_rounded,
      converted: true,
      page: SettingsScreen(repository: widget.repository),
    ),
    _ShellTab(
      id: 'support',
      label: 'الدعم الفني',
      title: 'الدعم الفني',
      icon: Icons.headset_mic_outlined,
      selectedIcon: Icons.headset_mic_rounded,
      page: const SupportScreen(),
    ),
    _ShellTab(
      id: 'profile',
      label: 'الملف',
      title: 'حسابي',
      icon: Icons.person_outline_rounded,
      selectedIcon: Icons.person_rounded,
      inDrawer: false,
      page: ProfileScreen(repository: widget.repository),
    ),
  ];

  @override
  void initState() {
    super.initState();
    final start = widget.initialTab;
    if (start != null) {
      final index = _tabs.indexWhere((tab) => tab.id == start);
      if (index >= 0) {
        _selectedIndex = index;
        _visited.add(index);
      }
    }
    _loadHeaderProfile();
    _deepLinkSubscription = DeepLinkService.instance.links.listen(_handleDeepLink);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final pending = DeepLinkService.instance.takePendingLink();
      if (pending != null) _handleDeepLink(pending);
    });
  }

  @override
  void dispose() {
    _deepLinkSubscription?.cancel();
    super.dispose();
  }

  Future<void> _handleDeepLink(String rawLink) async {
    final quizId = quizIdFromLink(rawLink);
    if (quizId == null || quizId.isEmpty || quizId == _lastHandledQuizId || !mounted) return;
    _lastHandledQuizId = quizId;
    await _openQuiz(quizId);
  }

  Future<void> _openQuiz(String quizId) async {
    await Navigator.of(context).push(
      MaterialPageRoute(builder: (_) => QuizSolveScreen(repository: widget.repository, quizId: quizId)),
    );
  }

  void _select(String id) {
    final index = _tabs.indexWhere((tab) => tab.id == id);
    if (index < 0 || !mounted) return;
    setState(() {
      _selectedIndex = index;
      _visited.add(index);
    });
  }

  Future<void> _loadHeaderProfile() async {
    try {
      final profile = await widget.repository.loadOwnProfile();
      if (!mounted) return;
      setState(() {
        _photoUrl = profile.photoUrl;
        _frameAsset = QsFrames.assetFor(profile.activeFrameId);
      });
    } catch (_) {
      // The header keeps the plain silhouette; the account screen reports the
      // error if the session itself is broken.
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final drawerTabs = [for (final tab in _tabs) if (tab.inDrawer) tab];
    final selected = _tabs[_selectedIndex];
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        key: _scaffoldKey,
        backgroundColor: t.canvas,
        drawer: Drawer(
          width: 276,
          backgroundColor: t.surfaceStrong,
          shape: const RoundedRectangleBorder(),
          child: QsNavDrawer(
            destinations: [
              for (final tab in drawerTabs)
                QsNavDestination(
                  id: tab.id,
                  label: tab.label,
                  icon: tab.icon,
                  selectedIcon: tab.selectedIcon,
                ),
            ],
            selectedIndex: drawerTabs.indexOf(selected),
            onSelect: (index) {
              Navigator.of(context).pop();
              _select(drawerTabs[index].id);
            },
          ),
        ),
        body: SafeArea(
          bottom: false,
          child: Column(
            children: [
              QsHeaderBar(
                title: selected.title,
                photoUrl: _photoUrl,
                frameAsset: _frameAsset,
                // There is no notifications surface in the app yet, so the bell
                // is not drawn: a bell with a zero badge and nothing behind it
                // is a control that lies. It comes back with a real count and a
                // screen when that screen exists.
                showNotifications: false,
                onMenu: () => _scaffoldKey.currentState?.openDrawer(),
                onProfile: () => _select('profile'),
              ),
              Expanded(
                child: IndexedStack(
                  index: _selectedIndex,
                  children: [
                    for (var index = 0; index < _tabs.length; index++)
                      if (_visited.contains(index))
                        _tabs[index].converted
                            ? _tabs[index].page
                            : _TabBackdrop(child: _tabs[index].page)
                      else
                        const SizedBox.shrink(),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// The page behind a tab that does not paint one of its own.
///
/// It used to paint the old dark palette's navy whatever the theme was, so in
/// the light theme a tab with no canvas of its own sat on a near-black sheet.
/// It paints the theme's surface now, the same one the screens that do paint
/// their own background use.
class _TabBackdrop extends StatelessWidget {
  const _TabBackdrop({required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    return ColoredBox(color: context.qs.surface, child: child);
  }
}
