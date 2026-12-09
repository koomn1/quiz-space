// «الدعم الفني» — the web's support hub (src/pages/Support.tsx): the intro,
// the three service highlights, and the three contact channels with the same
// numbers the site publishes. The page is static on the web too, so there is
// nothing to fetch here.
//
// The web turns each channel card into a link (wa.me / mailto: / tel:). A tap
// here opens the same address in the matching app through url_launcher; if no
// app can take it, the value is copied instead so the channel is never a dead
// tap.
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import '../design/qs_motion.dart';
import '../design/qs_tokens.dart';
import '../design/qs_widgets.dart';

class _SupportHighlight {
  const _SupportHighlight({required this.title, required this.body, required this.icon, required this.tone});

  final String title;
  final String body;
  final IconData icon;
  final Color tone;
}

class _SupportChannel {
  const _SupportChannel({
    required this.title,
    required this.body,
    required this.value,
    required this.copyValue,
    required this.copyLabel,
    required this.uri,
    required this.icon,
    required this.tone,
  });

  final String title;
  final String body;
  final String value;
  final String copyValue;
  final String copyLabel;

  /// The same address the web's card links to.
  final String uri;
  final IconData icon;
  final Color tone;
}

const _highlights = [
  _SupportHighlight(
    title: 'حماية وأمان تام',
    body: 'بياناتك الشخصية وتعليمك محمية وفق أعلى معايير الأمان.',
    icon: Icons.verified_user_rounded,
    tone: Color(0xFF007472),
  ),
  _SupportHighlight(
    title: 'استجابة فائقة السرعة',
    body: 'فريق دعم متواجد لخدمتك وحل مشاكلك في أسرع وقت ممكن.',
    icon: Icons.bolt_rounded,
    tone: Color(0xFFF59E0B),
  ),
  _SupportHighlight(
    title: 'خدمة VIP مميزة',
    body: 'نولي اهتماماً خاصاً بكل تفاصيل رحلتك الأكاديمية معنا.',
    icon: Icons.star_rounded,
    tone: Color(0xFFEE8361),
  ),
];

const _channels = [
  _SupportChannel(
    title: 'محادثة واتساب الفورية',
    body: 'تواصل معنا مباشرة عبر واتساب للرد السريع وحل أي استفسار فني أو أكاديمي.',
    value: '+20 101 899 5002',
    copyValue: 'https://wa.me/201018995002',
    copyLabel: 'تم نسخ رابط واتساب',
    uri: 'https://wa.me/201018995002',
    icon: Icons.chat_rounded,
    tone: Color(0xFF10B981),
  ),
  _SupportChannel(
    title: 'البريد الإلكتروني الرسمي',
    body: 'راسلنا في أي وقت للاستفسارات الرسمية والشراكات الأكاديمية وسنرد خلال 24 ساعة.',
    value: 'youssefbadawy5002@gmail.com',
    copyValue: 'youssefbadawy5002@gmail.com',
    copyLabel: 'تم نسخ البريد الإلكتروني',
    uri: 'mailto:youssefbadawy5002@gmail.com',
    icon: Icons.alternate_email_rounded,
    tone: Color(0xFF2AC3BB),
  ),
  _SupportChannel(
    title: 'الدعم الهاتفي المباشر',
    body: 'فريق الدعم الفني جاهز لاستقبال مكالماتكم واستفساراتكم العاجلة طوال أيام الأسبوع.',
    value: '+20 101 899 5002',
    copyValue: '01018995002',
    copyLabel: 'تم نسخ رقم الهاتف',
    uri: 'tel:01018995002',
    icon: Icons.call_rounded,
    tone: Color(0xFFEE8361),
  ),
];

class SupportScreen extends StatelessWidget {
  const SupportScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return ListView(
      padding: const EdgeInsets.fromLTRB(QsSpace.page, QsSpace.lg, QsSpace.page, QsSpace.xl),
      children: [
        QsEntrance(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Container(
                    width: 44,
                    height: 44,
                    decoration: BoxDecoration(
                      gradient: LinearGradient(colors: [t.primary, t.primaryHover]),
                      borderRadius: BorderRadius.circular(QsRadius.tile),
                    ),
                    child: const Icon(Icons.headset_mic_rounded, color: Colors.white, size: 22),
                  ),
                  const SizedBox(width: QsSpace.sm),
                  Expanded(
                    child: Text('مركز الدعم الفني والخدمات', style: QsType.hero(t)),
                  ),
                ],
              ),
              const SizedBox(height: QsSpace.sm),
              Text(
                'نحن هنا لضمان حصولك على أفضل تجربة تعليمية متميزة في QuizSpace. تواصل مع فريقنا الاحترافي في أي وقت.',
                style: QsType.body(t).copyWith(color: t.muted),
              ),
            ],
          ),
        ),
        const SizedBox(height: QsSpace.lg),
        for (var i = 0; i < _highlights.length; i++) ...[
          if (i > 0) const SizedBox(height: QsSpace.sm),
          QsEntrance(
            index: i,
            child: QsCard(
              padding: const EdgeInsets.all(QsSpace.md),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  QsIconTile(icon: _highlights[i].icon, tone: _highlights[i].tone, size: 42),
                  const SizedBox(width: QsSpace.sm),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(_highlights[i].title, style: QsType.cardTitle(t)),
                        const SizedBox(height: 2),
                        Text(_highlights[i].body, style: QsType.small(t)),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
        const SizedBox(height: QsSpace.xl),
        QsSectionHeader(title: 'قنوات التواصل', subtitle: 'اضغط على أي قناة عشان تفتحها على طول وتتواصل معانا فورًا.'),
        const SizedBox(height: QsSpace.sm),
        for (var i = 0; i < _channels.length; i++) ...[
          if (i > 0) const SizedBox(height: QsSpace.sm),
          QsEntrance(index: i, child: _ChannelCard(channel: _channels[i])),
        ],
        const SizedBox(height: QsSpace.xl),
        // The web prints «© 2026 QuizSpace — …» on one line. In an RTL
        // paragraph the © and the year are neutral runs and reorder around the
        // Latin brand, so the sentence and the copyright sit on two lines with
        // the copyright pinned left-to-right.
        Center(
          child: Column(
            children: [
              Text(
                'صنع بكل حب لدعم رحلتك التعليمية في العالم العربي',
                style: QsType.micro(t),
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: 4),
              Directionality(
                textDirection: TextDirection.ltr,
                child: Text('© 2026 QuizSpace', style: QsType.micro(t)),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _ChannelCard extends StatelessWidget {
  const _ChannelCard({required this.channel});

  final _SupportChannel channel;

  Future<void> _copy(BuildContext context) async {
    final messenger = ScaffoldMessenger.maybeOf(context);
    await Clipboard.setData(ClipboardData(text: channel.copyValue));
    messenger?.showSnackBar(
      SnackBar(content: Text(channel.copyLabel), duration: const Duration(seconds: 2), behavior: SnackBarBehavior.floating),
    );
  }

  /// Opens the channel the way the web's card does, and falls back to copying
  /// when the device has nothing that can take the address.
  Future<void> _open(BuildContext context) async {
    var opened = false;
    try {
      opened = await launchUrl(Uri.parse(channel.uri), mode: LaunchMode.externalApplication);
    } catch (_) {
      opened = false;
    }
    if (!opened && context.mounted) await _copy(context);
  }

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return QsCard(
      padding: const EdgeInsets.all(QsSpace.md),
      onTap: () => _open(context),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 46,
                height: 46,
                decoration: BoxDecoration(
                  gradient: LinearGradient(colors: [channel.tone, channel.tone.withValues(alpha: .72)]),
                  borderRadius: BorderRadius.circular(QsRadius.tile),
                ),
                child: Icon(channel.icon, color: Colors.white, size: 22),
              ),
              const SizedBox(width: QsSpace.sm),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(channel.title, style: QsType.cardTitle(t)),
                    const SizedBox(height: 2),
                    Text(channel.body, style: QsType.small(t)),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: QsSpace.sm),
          Divider(height: 1, color: t.border),
          const SizedBox(height: QsSpace.sm),
          Row(
            children: [
              Expanded(
                child: Directionality(
                  textDirection: TextDirection.ltr,
                  child: Text(
                    channel.value,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: QsType.body(t).copyWith(fontWeight: FontWeight.w800, letterSpacing: .2),
                  ),
                ),
              ),
              const SizedBox(width: QsSpace.sm),
              Container(
                width: 36,
                height: 36,
                decoration: BoxDecoration(
                  color: t.surface,
                  borderRadius: BorderRadius.circular(QsRadius.tile),
                  border: Border.all(color: t.border),
                ),
                child: Icon(Icons.open_in_new_rounded, size: 16, color: t.muted),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
