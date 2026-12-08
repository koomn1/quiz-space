import 'package:flutter/material.dart';

import '../data/quizspace_repository.dart';
import '../design/qs_motion.dart';
import '../design/qs_tokens.dart';
import '../design/qs_widgets.dart';
import '../models/profile_models.dart';
import '../widgets/permissions_sheet.dart';
import '../widgets/profile_badge_rail.dart';
import 'admin_overview_screen.dart';
import 'analytics_screen.dart';
import 'discover_screen.dart';
import 'settings_screen.dart';

/// «حسابي» — the account screen, rebuilt on the web tokens: identity card,
/// badge rail, the same four metric tiles as the dashboard, then the account
/// actions as outlined pills.
class ProfileScreen extends StatefulWidget {
  const ProfileScreen({super.key, required this.repository});

  final QuizSpaceRepository repository;

  @override
  State<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<ProfileScreen> {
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

  Future<void> _signOut() async {
    await widget.repository.signOut();
  }

  Future<void> _editProfile(ProfileModel profile) async {
    final name = TextEditingController(text: profile.name);
    final bio = TextEditingController(text: profile.bio);
    final location = TextEditingController(text: profile.location);
    var saving = false;
    try {
      await showDialog<void>(
        context: context,
        builder: (dialogContext) => StatefulBuilder(
          builder: (context, setDialogState) => AlertDialog(
            title: const Text('تعديل البروفايل'),
            content: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  TextField(controller: name, maxLength: 160, decoration: const InputDecoration(labelText: 'الاسم')),
                  const SizedBox(height: 10),
                  TextField(controller: bio, maxLines: 3, maxLength: 2000, decoration: const InputDecoration(labelText: 'النبذة')),
                  const SizedBox(height: 10),
                  TextField(controller: location, maxLength: 160, decoration: const InputDecoration(labelText: 'الموقع')),
                ],
              ),
            ),
            actions: [
              TextButton(onPressed: saving ? null : () => Navigator.of(dialogContext).pop(), child: const Text('إلغاء')),
              FilledButton(
                onPressed: saving
                    ? null
                    : () async {
                        if (name.text.trim().isEmpty) return;
                        setDialogState(() => saving = true);
                        try {
                          await widget.repository.updateOwnProfile(name: name.text, bio: bio.text, location: location.text);
                          if (dialogContext.mounted) Navigator.of(dialogContext).pop();
                          await _load();
                        } catch (error) {
                          if (dialogContext.mounted) {
                            ScaffoldMessenger.of(dialogContext).showSnackBar(
                              SnackBar(content: Text(error is MobileSessionException ? error.message : 'تعذر حفظ البروفايل.')),
                            );
                          }
                          if (dialogContext.mounted) setDialogState(() => saving = false);
                        }
                      },
                child: Text(saving ? 'بيتحفظ...' : 'حفظ'),
              ),
            ],
          ),
        ),
      );
    } finally {
      name.dispose();
      bio.dispose();
      location.dispose();
    }
  }

  void _open(Widget screen) {
    Navigator.of(context).push(MaterialPageRoute(builder: (_) => screen));
  }

  @override
  Widget build(BuildContext context) {
    return ProfileView(
      profile: _profile,
      loading: _loading,
      errorMessage: _error == null
          ? null
          : (_error is MobileSessionException ? (_error as MobileSessionException).message : 'تعذر تحميل الحساب. تحقق من الاتصال وحاول مرة أخرى.'),
      onRefresh: _load,
      onEdit: _profile == null ? null : () => _editProfile(_profile!),
      onSignOut: _signOut,
      onDiscover: () => _open(DiscoverScreen(repository: widget.repository)),
      onAnalytics: () => _open(AnalyticsScreen(repository: widget.repository)),
      onSettings: () => _open(SettingsScreen(repository: widget.repository)),
      onAdmin: () => _open(AdminOverviewScreen(repository: widget.repository)),
      onPermissions: () => showModalBottomSheet<void>(
        context: context,
        isScrollControlled: true,
        useSafeArea: true,
        backgroundColor: context.qs.surface,
        shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(QsRadius.cardLarge))),
        builder: (_) => const PermissionsSheet(),
      ),
    );
  }
}

/// Pure account view, renderable without a repository for capture tests.
class ProfileView extends StatelessWidget {
  const ProfileView({
    super.key,
    required this.profile,
    required this.loading,
    required this.errorMessage,
    required this.onRefresh,
    this.onEdit,
    this.onSignOut,
    this.onDiscover,
    this.onAnalytics,
    this.onSettings,
    this.onAdmin,
    this.onPermissions,
  });

  final ProfileModel? profile;
  final bool loading;
  final String? errorMessage;
  final Future<void> Function() onRefresh;
  final VoidCallback? onEdit;
  final Future<void> Function()? onSignOut;
  final VoidCallback? onDiscover;
  final VoidCallback? onAnalytics;
  final VoidCallback? onSettings;
  final VoidCallback? onAdmin;
  final VoidCallback? onPermissions;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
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
                  Expanded(child: Text('حسابي', style: QsType.hero(t).copyWith(fontSize: 24))),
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
                          Text('تحديث', style: QsType.micro(t).copyWith(color: t.text, fontSize: 12)),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: QsSpace.lg),
            if (loading)
              const QsPageSkeleton(label: 'بنجهّز حسابك…')
            else if (errorMessage != null)
              QsErrorState(title: 'تعذر تحميل الحساب', body: errorMessage!, onRetry: () => onRefresh())
            else if (profile != null) ...[
              QsEntrance(index: 1, child: _IdentityCard(profile: profile!, onEdit: onEdit)),
              const SizedBox(height: QsSpace.md),
              QsEntrance(index: 2, child: ProfileBadgeRail(profile: profile!)),
              const SizedBox(height: QsSpace.md),
              Row(
                children: [
                  Expanded(
                    child: QsEntrance(
                      index: 3,
                      child: QsStatCard(
                        value: profile!.completions.isEmpty ? '—' : '${profile!.accuracy}%',
                        label: 'الدقة',
                        icon: Icons.speed_rounded,
                        tone: t.secondary,
                      ),
                    ),
                  ),
                  const SizedBox(width: QsSpace.sm),
                  Expanded(
                    child: QsEntrance(
                      index: 4,
                      child: QsStatCard(
                        value: profile!.xp > 0 ? '${profile!.xp}' : '—',
                        label: 'الخبرة XP',
                        icon: Icons.auto_awesome_rounded,
                        tone: t.gold,
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: QsSpace.sm),
              Row(
                children: [
                  Expanded(
                    child: QsEntrance(
                      index: 5,
                      child: QsStatCard(
                        value: '${profile!.createdQuizzes.length}',
                        label: 'اختبارات منشورة',
                        icon: Icons.menu_book_rounded,
                        tone: t.primary,
                      ),
                    ),
                  ),
                  const SizedBox(width: QsSpace.sm),
                  Expanded(
                    child: QsEntrance(
                      index: 6,
                      child: QsStatCard(
                        value: '${profile!.quizzesTaken}',
                        label: 'الحلول',
                        icon: Icons.task_alt_rounded,
                        tone: t.coral,
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: QsSpace.xl),
              QsEntrance(index: 7, child: QsSectionHeader(title: 'حسابك وإعداداته')),
              const SizedBox(height: QsSpace.md),
              if (profile!.isAdmin) ...[
                QsEntrance(
                  index: 8,
                  child: QsPrimaryButton(label: 'لوحة السوبر أدمن', icon: Icons.admin_panel_settings_outlined, onPressed: onAdmin),
                ),
                const SizedBox(height: QsSpace.sm),
              ],
              QsEntrance(index: 9, child: QsGhostButton(label: 'اكتشف اختبارات عامة', icon: Icons.explore_outlined, onPressed: onDiscover)),
              const SizedBox(height: QsSpace.sm),
              QsEntrance(index: 10, child: QsGhostButton(label: 'تحليلاتي', icon: Icons.insights_outlined, onPressed: onAnalytics)),
              const SizedBox(height: QsSpace.sm),
              QsEntrance(index: 11, child: QsGhostButton(label: 'الإعدادات', icon: Icons.settings_outlined, onPressed: onSettings)),
              const SizedBox(height: QsSpace.sm),
              QsEntrance(index: 12, child: QsGhostButton(label: 'إدارة الصلاحيات', icon: Icons.shield_outlined, onPressed: onPermissions)),
              const SizedBox(height: QsSpace.sm),
              QsEntrance(index: 13, child: QsGhostButton(label: 'تسجيل الخروج', icon: Icons.logout_rounded, onPressed: onSignOut == null ? null : () => onSignOut!())),
            ],
          ],
        ),
      ),
    );
  }
}

class _IdentityCard extends StatelessWidget {
  const _IdentityCard({required this.profile, this.onEdit});

  final ProfileModel profile;
  final VoidCallback? onEdit;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return QsCard(
      gradient: LinearGradient(
        begin: Alignment.topRight,
        end: Alignment.bottomLeft,
        colors: [t.primary, t.primary.withValues(alpha: .9), t.coral.withValues(alpha: .9)],
      ),
      borderColor: Colors.transparent,
      padding: const EdgeInsets.all(QsSpace.lg),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              QsAvatar(photoUrl: profile.photoUrl, radius: 28),
              const SizedBox(width: QsSpace.sm),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      profile.name.isEmpty ? 'عضو Quiz Space' : profile.name,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: QsType.cardTitle(t).copyWith(color: t.ivory, fontSize: 18),
                    ),
                    if (profile.customId.isNotEmpty)
                      // The @ is neutral: in the RTL card it lands after the id
                      // ("youssef@") unless the handle gets its own LTR run.
                      Directionality(
                        textDirection: TextDirection.ltr,
                        child: Text(
                          '@${profile.customId}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: QsType.micro(t).copyWith(color: t.ivory.withValues(alpha: .8)),
                        ),
                      ),
                    if (profile.location.isNotEmpty)
                      Row(
                        children: [
                          Icon(Icons.location_on_outlined, size: 13, color: t.ivory.withValues(alpha: .8)),
                          const SizedBox(width: 3),
                          Expanded(
                            child: Text(
                              profile.location,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: QsType.micro(t).copyWith(color: t.ivory.withValues(alpha: .8)),
                            ),
                          ),
                        ],
                      ),
                  ],
                ),
              ),
              if (onEdit != null)
                QsPressable(
                  borderRadius: 999,
                  onTap: onEdit,
                  child: Container(
                    width: 36,
                    height: 36,
                    decoration: BoxDecoration(color: Colors.white.withValues(alpha: .18), shape: BoxShape.circle),
                    child: Icon(Icons.edit_rounded, size: 17, color: t.ivory),
                  ),
                ),
            ],
          ),
          if (profile.bio.isNotEmpty) ...[
            const SizedBox(height: QsSpace.md),
            Text(profile.bio, maxLines: 3, overflow: TextOverflow.ellipsis, style: QsType.small(t).copyWith(color: t.ivory.withValues(alpha: .88))),
          ],
          const SizedBox(height: QsSpace.md),
          QsPill(
            label: profile.isFounder ? 'مؤسس Quiz Space' : profile.isPremium ? 'عضو ماسي' : 'عضو في مساحة التعلّم',
            icon: profile.isFounder || profile.isPremium ? Icons.workspace_premium_rounded : Icons.school_outlined,
            tone: QsPillTone.gold,
            filled: true,
          ),
        ],
      ),
    );
  }
}
