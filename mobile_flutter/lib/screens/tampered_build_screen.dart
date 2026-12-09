import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../design/qs_tokens.dart';
import '../design/qs_widgets.dart';
import '../security/app_integrity.dart';

/// Shown instead of the app when the running APK is not signed with the
/// release certificate.
///
/// It is a screen, not a crash and not a silent exit: the person holding the
/// phone can see that this copy was changed, and can reach the official
/// releases page to install the real one.
class TamperedBuildScreen extends StatelessWidget {
  const TamperedBuildScreen({super.key, required this.report});

  final IntegrityReport report;

  Future<void> _openReleases(BuildContext context) async {
    final opened = await launchUrl(Uri.parse(officialReleasesUrl), mode: LaunchMode.externalApplication);
    if (!opened && context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('مش قادرين نفتح المتصفح. افتح github.com/koomn1/quiz-space/releases بنفسك.')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return Scaffold(
      backgroundColor: t.canvas,
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(28),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Image.asset('assets/quizspace-logo.webp', width: 86, height: 86),
                const SizedBox(height: 20),
                Text('النسخة دي من التطبيق اتعدّلت', textAlign: TextAlign.center, style: QsType.title(t)),
                const SizedBox(height: 12),
                Text(
                  'توقيع التطبيق مش توقيع QuizSpace الرسمي، فمش هنوصل حسابك بالخادم من النسخة دي. '
                  'نزّل النسخة الرسمية من صفحة الإصدارات، وسجّل دخولك تاني من هناك.',
                  textAlign: TextAlign.center,
                  style: QsType.small(t),
                ),
                const SizedBox(height: 22),
                QsPrimaryButton(
                  label: 'افتح صفحة الإصدارات الرسمية',
                  icon: Icons.open_in_new_rounded,
                  onPressed: () => _openReleases(context),
                ),
                const SizedBox(height: 14),
                Text(
                  'لو نزّلت التطبيق من حد غير QuizSpace، امسح النسخة دي الأول.',
                  textAlign: TextAlign.center,
                  style: QsType.small(t),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
