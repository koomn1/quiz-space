// «الإعدادات» — the notification switches, the permissions entry point and the
// build information, rebuilt on the shared tokens so the page follows the theme.
// The old version painted every card a fixed #151B31 with the default text
// colour, so on the light theme the rows were dark slabs.
//
// The screen is a shell tab and also opens as a route from «حسابي», so the back
// affordance appears only when there is something to pop.
import 'package:flutter/material.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../data/quizspace_repository.dart';
import '../design/qs_motion.dart';
import '../design/qs_tokens.dart';
import '../design/qs_widgets.dart';
import '../widgets/permissions_sheet.dart';

class SettingsScreen extends StatefulWidget {
  const SettingsScreen({super.key, required this.repository});

  final QuizSpaceRepository repository;

  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> {
  bool _notifications = true;
  bool _emailAlerts = true;
  bool _rankUpdates = true;
  bool _weeklySummary = false;
  // Null until the package metadata resolves. When it never resolves the line is
  // dropped rather than left sitting on a "reading..." placeholder.
  String? _version;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    // Neither the local store nor the package metadata is allowed to break the
    // page: a switch that cannot read its cached value falls back to the
    // account's value, and the version line stays as it was.
    SharedPreferences? prefs;
    try {
      prefs = await SharedPreferences.getInstance();
    } catch (_) {}
    String? version = _version;
    try {
      final info = await PackageInfo.fromPlatform();
      version = '${info.version} (${info.buildNumber})';
    } catch (_) {}
    NotificationPreferences? remote;
    try {
      remote = await widget.repository.loadNotificationPreferences();
    } catch (_) {
      // Keep locally cached values when the account bridge is temporarily unavailable.
    }
    if (!mounted) return;
    setState(() {
      _notifications = remote?.pushEnabled ?? prefs?.getBool('native_notifications_enabled') ?? true;
      _emailAlerts = remote?.emailAlerts ?? true;
      _rankUpdates = remote?.rankUpdates ?? true;
      _weeklySummary = remote?.weeklyReports ?? prefs?.getBool('native_weekly_summary_enabled') ?? false;
      _version = version;
    });
  }

  Future<void> _setPreference(String key, bool value) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setBool(key, value);
    } catch (_) {
      // The account copy is still saved by _saveRemotePreferences().
    }
  }

  Future<void> _saveRemotePreferences() async {
    try {
      final saved = await widget.repository.saveNotificationPreferences(NotificationPreferences(
        emailAlerts: _emailAlerts,
        rankUpdates: _rankUpdates,
        weeklyReports: _weeklySummary,
        pushEnabled: _notifications,
      ));
      if (!mounted) return;
      setState(() {
        _notifications = saved.pushEnabled;
        _weeklySummary = saved.weeklyReports;
      });
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('اتحفظت تفضيلات الإشعارات على حسابك.')));
      }
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('اتحفظت محليًا، لكن تعذر مزامنتها مع الحساب الآن.')));
      }
    }
  }

  void _openPermissions() {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: context.qs.surface,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(QsRadius.cardLarge))),
      builder: (_) => const PermissionsSheet(),
    );
  }

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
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
        QsEntrance(index: 0, child: const QsSectionHeader(title: 'التنبيهات', subtitle: 'اختار اللي يوصلك من QuizSpace.')),
        const SizedBox(height: QsSpace.sm),
        QsEntrance(
          index: 1,
          child: QsCard(
            padding: EdgeInsets.zero,
            child: Column(
              children: [
                _SettingSwitch(
                  value: _notifications,
                  onChanged: (value) {
                    setState(() => _notifications = value);
                    _setPreference('native_notifications_enabled', value);
                    _saveRemotePreferences();
                  },
                  title: 'تنبيهات QuizSpace',
                  subtitle: 'تفعيل أو إيقاف التنبيهات من داخل التطبيق',
                  icon: Icons.notifications_active_outlined,
                ),
                Divider(height: 1, color: t.border),
                _SettingSwitch(
                  value: _emailAlerts,
                  onChanged: (value) {
                    setState(() => _emailAlerts = value);
                    _saveRemotePreferences();
                  },
                  title: 'تنبيهات البريد',
                  subtitle: 'رسائل عند إنشاء أو تحديث اختبار',
                  icon: Icons.mail_outline_rounded,
                ),
                Divider(height: 1, color: t.border),
                _SettingSwitch(
                  value: _rankUpdates,
                  onChanged: (value) {
                    setState(() => _rankUpdates = value);
                    _saveRemotePreferences();
                  },
                  title: 'تحديثات الترتيب',
                  subtitle: 'تنبيهات تغيّر ترتيبك في المتصدرين',
                  icon: Icons.emoji_events_outlined,
                ),
                Divider(height: 1, color: t.border),
                _SettingSwitch(
                  value: _weeklySummary,
                  onChanged: (value) {
                    setState(() => _weeklySummary = value);
                    _setPreference('native_weekly_summary_enabled', value);
                    _saveRemotePreferences();
                  },
                  title: 'ملخص أسبوعي',
                  subtitle: 'تذكير اختياري بنشاطك التعليمي',
                  icon: Icons.insights_outlined,
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: QsSpace.xl),
        QsEntrance(index: 3, child: const QsSectionHeader(title: 'الخصوصية والصلاحيات')),
        const SizedBox(height: QsSpace.sm),
        QsEntrance(
          index: 4,
          child: QsCard(
            padding: const EdgeInsets.symmetric(horizontal: QsSpace.md, vertical: QsSpace.md),
            onTap: _openPermissions,
            child: Row(
              children: [
                QsIconTile(icon: Icons.admin_panel_settings_outlined, tone: t.primary),
                const SizedBox(width: QsSpace.sm),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('إدارة صلاحيات الهاتف', style: QsType.cardTitle(t).copyWith(fontSize: 15.5)),
                      const SizedBox(height: 2),
                      Text('نطلب كل صلاحية وقت الحاجة فقط.', style: QsType.micro(t)),
                    ],
                  ),
                ),
                Icon(Icons.chevron_left_rounded, color: t.muted),
              ],
            ),
          ),
        ),
        const SizedBox(height: QsSpace.xl),
        QsEntrance(index: 5, child: const QsSectionHeader(title: 'عن التطبيق')),
        const SizedBox(height: QsSpace.sm),
        QsEntrance(
          index: 6,
          child: QsCard(
            padding: const EdgeInsets.symmetric(horizontal: QsSpace.md, vertical: QsSpace.md),
            child: Row(
              children: [
                ClipRRect(
                  borderRadius: BorderRadius.circular(QsRadius.tile),
                  child: Image.asset('assets/quizspace-icon.png', width: 44, height: 44),
                ),
                const SizedBox(width: QsSpace.sm),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('QuizSpace Native', style: QsType.cardTitle(t).copyWith(fontSize: 15.5)),
                      const SizedBox(height: 2),
                      if (_version != null) Text('الإصدار ${_version!}', style: QsType.micro(t)),
                      Text('تطبيق Android أصلي بواجهات Flutter.', style: QsType.micro(t)),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: QsSpace.xl),
        OutlinedButton.icon(
          onPressed: widget.repository.signOut,
          icon: const Icon(Icons.logout_rounded, size: 19),
          label: const Text('تسجيل الخروج'),
          style: OutlinedButton.styleFrom(
            minimumSize: const Size.fromHeight(50),
            foregroundColor: t.danger,
            side: BorderSide(color: t.danger.withValues(alpha: t.isDark ? .55 : .45)),
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(QsRadius.chip)),
          ),
        ),
      ],
    );
  }
}

class _SettingSwitch extends StatelessWidget {
  const _SettingSwitch({
    required this.value,
    required this.onChanged,
    required this.title,
    required this.subtitle,
    required this.icon,
  });

  final bool value;
  final ValueChanged<bool> onChanged;
  final String title;
  final String subtitle;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return SwitchListTile.adaptive(
      value: value,
      onChanged: onChanged,
      contentPadding: const EdgeInsets.symmetric(horizontal: QsSpace.md, vertical: 2),
      secondary: QsIconTile(icon: icon, tone: t.primary, size: 36),
      title: Text(title, style: QsType.cardTitle(t).copyWith(fontSize: 15)),
      subtitle: Text(subtitle, style: QsType.micro(t)),
    );
  }
}
