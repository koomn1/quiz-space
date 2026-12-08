import 'dart:async';

import 'package:flutter/material.dart';

import '../data/quizspace_repository.dart';
import '../design/qs_tokens.dart';
import '../design/qs_widgets.dart';
import '../services/deep_link_service.dart';
import 'cosmo_screen.dart';
import 'home_screen.dart';
import 'profile_screen.dart';
import 'quiz_creator_screen.dart';
import 'quiz_library_screen.dart';
import 'quiz_solve_screen.dart';
import 'whiteboard_screen.dart';

/// App shell: header, tab content and the floating bottom navigation, all
/// styled from the web tokens. Tabs that have not been converted yet keep
/// their existing dark screens, so they are painted on their own dark surface
/// inside the light shell instead of showing white text on a white page.
class NativeAppShell extends StatefulWidget {
  const NativeAppShell({super.key, required this.repository});

  final QuizSpaceRepository repository;

  @override
  State<NativeAppShell> createState() => _NativeAppShellState();
}

class _NativeAppShellState extends State<NativeAppShell> {
  int _selectedIndex = 0;
  StreamSubscription<String>? _deepLinkSubscription;
  String? _lastHandledQuizId;

  static const _titles = ['الرئيسية', 'اختباراتي', 'إنشاء اختبار', 'Cosmo', 'السبورة', 'حسابي'];

  static const _navItems = [
    QsNavItem(icon: Icons.home_outlined, selectedIcon: Icons.home_rounded, label: 'الرئيسية'),
    QsNavItem(icon: Icons.menu_book_outlined, selectedIcon: Icons.menu_book_rounded, label: 'اختباراتي'),
    QsNavItem(icon: Icons.add_box_outlined, selectedIcon: Icons.add_box_rounded, label: 'إنشاء'),
    QsNavItem(icon: Icons.auto_awesome_outlined, selectedIcon: Icons.auto_awesome_rounded, label: 'Cosmo'),
    QsNavItem(icon: Icons.draw_outlined, selectedIcon: Icons.draw_rounded, label: 'السبورة'),
    QsNavItem(icon: Icons.person_outline_rounded, selectedIcon: Icons.person_rounded, label: 'حسابي'),
  ];

  @override
  void initState() {
    super.initState();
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

  List<Widget> get _pages => [
        HomeScreen(
          repository: widget.repository,
          showBottomNavigation: false,
          onOpenQuiz: _openQuiz,
          onCreateQuiz: () => _select(2),
        ),
        QuizLibraryScreen(repository: widget.repository, onOpenQuiz: _openQuiz),
        QuizCreatorScreen(repository: widget.repository),
        const CosmoScreen(),
        const WhiteboardScreen(),
        ProfileScreen(repository: widget.repository),
      ];

  void _select(int index) {
    if (!mounted) return;
    setState(() => _selectedIndex = index);
  }

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        backgroundColor: t.canvas,
        body: SafeArea(
          bottom: false,
          child: Column(
            children: [
              QsHeaderBar(title: _titles[_selectedIndex], notifications: 0, onProfile: () => _select(5)),
              Expanded(
                child: IndexedStack(
                  index: _selectedIndex,
                  children: [
                    for (var i = 0; i < _pages.length; i++)
                      i < 2 ? _pages[i] : _LegacyDarkTab(child: _pages[i]),
                  ],
                ),
              ),
            ],
          ),
        ),
        bottomNavigationBar: SafeArea(
          top: false,
          child: QsBottomNav(items: _navItems, selectedIndex: _selectedIndex, onSelect: _select),
        ),
      ),
    );
  }
}

/// Wraps a screen that still uses the old dark palette so it stays readable
/// while the rest of the app moves to the web's light tokens.
class _LegacyDarkTab extends StatelessWidget {
  const _LegacyDarkTab({required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    return ColoredBox(color: const Color(0xFF080D1C), child: child);
  }
}
