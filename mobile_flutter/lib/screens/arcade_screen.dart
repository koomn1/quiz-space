// «مركز المكافآت والألعاب» — the web's arcade hub (src/components/rewards/
// ArcadeHub.tsx) with every station that works inside the app today: the two
// coin stations the server owns (the daily chest and the spin wheel), the word
// game, the memory game, the leaderboard and the store.
import 'package:flutter/material.dart';

import '../data/quizspace_repository.dart';
import '../design/qs_motion.dart';
import '../design/qs_tokens.dart';
import '../design/qs_widgets.dart';
import 'leaderboard_screen.dart';
import 'lucky_wheel_screen.dart';
import 'mystery_box_screen.dart';
import 'memory_game_screen.dart';
import 'secret_word_screen.dart';
import 'store_screen.dart';

class ArcadeScreen extends StatelessWidget {
  const ArcadeScreen({super.key, required this.repository});

  final QuizSpaceRepository repository;

  @override
  Widget build(BuildContext context) {
    return ArcadeView(
      onOpenMysteryBox: (context) => Navigator.of(context).push(
        MaterialPageRoute<void>(builder: (_) => Scaffold(body: SafeArea(child: MysteryBoxScreen(repository: repository)))),
      ),
      onOpenWheel: (context) => Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => Scaffold(body: SafeArea(child: LuckyWheelScreen(spin: repository.claimLuckyWheel))),
        ),
      ),
      onOpenSecretWord: (context) => Navigator.of(context).push(
        MaterialPageRoute<void>(builder: (_) => Scaffold(body: SafeArea(child: SecretWordScreen(repository: repository)))),
      ),
      onOpenMemory: (context) => Navigator.of(context).push(
        MaterialPageRoute<void>(builder: (_) => Scaffold(body: SafeArea(child: MemoryGameScreen(repository: repository)))),
      ),
      onOpenLeaderboard: (context) => Navigator.of(context).push(
        MaterialPageRoute<void>(builder: (_) => Scaffold(body: SafeArea(child: LeaderboardScreen(repository: repository)))),
      ),
      onOpenStore: (context) => Navigator.of(context).push(
        MaterialPageRoute<void>(builder: (_) => Scaffold(body: SafeArea(child: StoreScreen(repository: repository)))),
      ),
    );
  }
}

class ArcadeView extends StatelessWidget {
  const ArcadeView({
    super.key,
    required this.onOpenMysteryBox,
    required this.onOpenWheel,
    required this.onOpenSecretWord,
    required this.onOpenMemory,
    required this.onOpenLeaderboard,
    required this.onOpenStore,
  });

  final void Function(BuildContext context) onOpenMysteryBox;
  final void Function(BuildContext context) onOpenWheel;
  final void Function(BuildContext context) onOpenSecretWord;
  final void Function(BuildContext context) onOpenMemory;
  final void Function(BuildContext context) onOpenLeaderboard;
  final void Function(BuildContext context) onOpenStore;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return ListView(
      padding: const EdgeInsets.fromLTRB(QsSpace.page, QsSpace.lg, QsSpace.page, QsSpace.xl),
      children: [
        QsEntrance(
          child: Container(
            padding: const EdgeInsets.all(QsSpace.lg),
            decoration: BoxDecoration(
              gradient: const LinearGradient(
                begin: Alignment.topRight,
                end: Alignment.bottomLeft,
                colors: [Color(0xFF007472), Color(0xFF005E5C), Color(0xFF0B2B2A)],
              ),
              borderRadius: BorderRadius.circular(QsRadius.cardLarge),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('مركز المكافآت والألعاب', style: QsType.title(t).copyWith(color: Colors.white)),
                const SizedBox(height: QsSpace.xs),
                Text(
                  'العب، اجمع نجوم، وحوّلها عملات من المتجر. لحد 9 نجوم في اليوم من كل لعبة.',
                  style: QsType.small(t).copyWith(color: Colors.white.withValues(alpha: .88)),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: QsSpace.lg),
        QsEntrance(
          index: 1,
          child: _Station(
            title: 'صندوق الغموض اليومي',
            body: 'صندوق واحد كل يوم، وسلسلة سبعة أيام بتزوّد اللي جواه لحد 150 عملة.',
            icon: Icons.card_giftcard_rounded,
            tone: t.coral,
            badge: 'هدية اليوم',
            reward: 'عملات وخبرة',
            action: 'ادخل غرفة الصندوق',
            onTap: () => onOpenMysteryBox(context),
          ),
        ),
        const SizedBox(height: QsSpace.sm),
        QsEntrance(
          index: 2,
          child: _Station(
            title: 'عجلة الحظ',
            body: 'لفة واحدة كل يوم. السيرفر بيحدد الجايزة، والتطبيق بيلف على اللي رجع.',
            icon: Icons.casino_rounded,
            tone: t.primary,
            badge: 'لفة يومية',
            reward: '+2 نجوم للفة',
            action: 'لف العجلة',
            onTap: () => onOpenWheel(context),
          ),
        ),
        const SizedBox(height: QsSpace.sm),
        QsEntrance(
          index: 3,
          child: _Station(
            title: 'كلمة السر',
            body: '٣٠ مرحلة، الشبكة من 6×6 لـ 9×9، من 7 لـ 18 كلمة مخبّية في كل الاتجاهات، والحروف اللي فضلت بتكوّن كلمة السر.',
            icon: Icons.key_rounded,
            tone: t.primary,
            badge: 'لعبة كلمات',
            reward: '+3 نجوم للجولة',
            action: 'العب كلمة السر',
            onTap: () => onOpenSecretWord(context),
          ),
        ),
        const SizedBox(height: QsSpace.sm),
        QsEntrance(
          index: 4,
          child: _Station(
            title: 'الذاكرة الفضائية',
            body: 'طابق الستة أزواج قبل ما الـ45 ثانية يخلصوا. الكومبو بيزوّد النقاط.',
            icon: Icons.psychology_alt_rounded,
            tone: t.gold,
            badge: 'تحدي الذاكرة',
            reward: '+3 نجوم للجولة',
            action: 'العب الذاكرة',
            onTap: () => onOpenMemory(context),
          ),
        ),
        const SizedBox(height: QsSpace.sm),
        QsEntrance(
          index: 5,
          child: _Station(
            title: 'لوحة المتصدرين',
            body: 'ترتيب اللاعبين بالنقاط والدقة والاختبارات اللي اتحلّت.',
            icon: Icons.emoji_events_rounded,
            tone: t.primary,
            badge: 'الصدارة',
            reward: 'ترتيب حي',
            action: 'افتح اللوحة',
            onTap: () => onOpenLeaderboard(context),
          ),
        ),
        const SizedBox(height: QsSpace.sm),
        QsEntrance(
          index: 6,
          child: _Station(
            title: 'المتجر',
            body: 'حوّل نجومك لعملات، واعرف سعر كل نجمة.',
            icon: Icons.storefront_rounded,
            tone: t.coral,
            badge: 'متجر النجوم',
            reward: '20 عملة للنجمة',
            action: 'افتح المتجر',
            onTap: () => onOpenStore(context),
          ),
        ),
        const SizedBox(height: QsSpace.lg),
        Text(
          'الصندوق والعجلة بيدّوا عملات وخبرة من السيرفر: مرة واحدة كل يوم لكل واحد منهم، من نص الليل UTC.',
          style: QsType.micro(t),
        ),
      ],
    );
  }
}

class _Station extends StatelessWidget {
  const _Station({
    required this.title,
    required this.body,
    required this.icon,
    required this.tone,
    required this.badge,
    required this.reward,
    required this.action,
    required this.onTap,
  });

  final String title;
  final String body;
  final IconData icon;
  final Color tone;
  final String badge;
  final String reward;
  final String action;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return QsCard(
      padding: const EdgeInsets.all(QsSpace.md),
      onTap: onTap,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              QsIconTile(icon: icon, tone: tone, size: 44),
              const SizedBox(width: QsSpace.sm),
              Expanded(child: Text(title, style: QsType.cardTitle(t))),
              QsPill(label: badge, tone: QsPillTone.teal),
            ],
          ),
          const SizedBox(height: QsSpace.sm),
          Text(body, style: QsType.small(t)),
          const SizedBox(height: QsSpace.sm),
          Divider(height: 1, color: t.border),
          const SizedBox(height: QsSpace.sm),
          Row(
            children: [
              Expanded(
                child: Text(action, style: QsType.small(t).copyWith(color: t.primary, fontWeight: FontWeight.w800)),
              ),
              Text(reward, style: QsType.micro(t).copyWith(color: tone)),
            ],
          ),
        ],
      ),
    );
  }
}
