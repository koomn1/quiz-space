// «لوحة المتصدرين» — the web's LeaderboardSection (src/components/ExtraFeatures.tsx)
// on the tokens: three sort criteria, a top-three podium and the rest of the
// list. The data comes from public.get_leaderboard, which ranks on the server.
import 'package:flutter/material.dart';

import '../data/quizspace_repository.dart';
import '../design/qs_motion.dart';
import '../design/qs_tokens.dart';
import '../design/qs_widgets.dart';
import '../models/profile_models.dart';

enum LeaderboardCriteria { xp, accuracy, solved }

class LeaderboardScreen extends StatefulWidget {
  const LeaderboardScreen({super.key, required this.repository});

  final QuizSpaceRepository repository;

  @override
  State<LeaderboardScreen> createState() => _LeaderboardScreenState();
}

class _LeaderboardScreenState extends State<LeaderboardScreen> {
  List<LeaderboardUser> _users = const [];
  bool _loading = true;
  String? _error;
  LeaderboardCriteria _criteria = LeaderboardCriteria.xp;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final users = await widget.repository.loadGlobalLeaderboard();
      if (!mounted) return;
      setState(() {
        _users = users;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = 'مش قادرين نجيب لوحة المتصدرين دلوقتي. جرّب تاني بعد شوية.';
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return LeaderboardView(
      users: _users,
      loading: _loading,
      errorMessage: _error,
      onRetry: _load,
      criteria: _criteria,
      onCriteria: (criteria) => setState(() => _criteria = criteria),
    );
  }
}

/// Pure view for the capture harness.
class LeaderboardView extends StatelessWidget {
  const LeaderboardView({
    super.key,
    required this.users,
    required this.loading,
    required this.errorMessage,
    required this.onRetry,
    required this.criteria,
    required this.onCriteria,
  });

  final List<LeaderboardUser> users;
  final bool loading;
  final String? errorMessage;
  final VoidCallback onRetry;
  final LeaderboardCriteria criteria;
  final ValueChanged<LeaderboardCriteria> onCriteria;

  static const _criteriaLabels = ['XP', 'الدقة', 'المحلولة'];

  int _valueOf(LeaderboardUser user) {
    switch (criteria) {
      case LeaderboardCriteria.xp:
        return user.xp;
      case LeaderboardCriteria.accuracy:
        return user.accuracy;
      case LeaderboardCriteria.solved:
        return user.quizzesSolved;
    }
  }

  String _suffix() {
    switch (criteria) {
      case LeaderboardCriteria.xp:
        return 'XP';
      case LeaderboardCriteria.accuracy:
        return '%';
      case LeaderboardCriteria.solved:
        return 'اختبار';
    }
  }

  List<LeaderboardUser> get _sorted {
    final list = [...users];
    list.sort((a, b) {
      final byValue = _valueOf(b).compareTo(_valueOf(a));
      return byValue != 0 ? byValue : b.xp.compareTo(a.xp);
    });
    return list;
  }

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final sorted = _sorted;
    final podium = sorted.take(3).toList();
    final rest = sorted.skip(3).toList();

    return ListView(
      padding: const EdgeInsets.fromLTRB(QsSpace.page, QsSpace.lg, QsSpace.page, QsSpace.xl),
      children: [
        QsEntrance(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              QsIconTile(icon: Icons.emoji_events_rounded, tone: t.gold),
              const SizedBox(width: QsSpace.sm),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('لوحة المتصدرين', style: QsType.cardTitle(t)),
                    const SizedBox(height: 2),
                    Text('ترتيب المتعلمين على المنصة حسب النقاط والدقة وعدد الاختبارات المحلولة.', style: QsType.small(t)),
                  ],
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: QsSpace.md),
        QsFilterChips(
          labels: _criteriaLabels,
          selected: _criteriaLabels[criteria.index],
          onSelect: (label) => onCriteria(LeaderboardCriteria.values[_criteriaLabels.indexOf(label)]),
        ),
        const SizedBox(height: QsSpace.md),
        if (loading)
          const QsCatalogSkeleton(cards: 3, label: 'نجهّز لوحة المتصدرين…')
        else if (errorMessage != null)
          QsErrorState(title: 'تعذّر تحميل اللوحة', body: errorMessage!, onRetry: onRetry)
        else if (sorted.isEmpty)
          const QsEmptyState(
            icon: Icons.emoji_events_outlined,
            title: 'لسه مفيش متصدرين',
            body: 'أول ما يبدأ الناس يحلوا اختبارات، الترتيب هيظهر هنا.',
          )
        else ...[
          if (podium.isNotEmpty)
            Row(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                if (podium.length > 1) Expanded(child: _PodiumCard(user: podium[1], rank: 2, value: '${_valueOf(podium[1])} ${_suffix()}')),
                if (podium.length > 1) const SizedBox(width: QsSpace.sm),
                if (podium.isNotEmpty) Expanded(child: _PodiumCard(user: podium[0], rank: 1, value: '${_valueOf(podium[0])} ${_suffix()}')),
                if (podium.length > 2) const SizedBox(width: QsSpace.sm),
                if (podium.length > 2) Expanded(child: _PodiumCard(user: podium[2], rank: 3, value: '${_valueOf(podium[2])} ${_suffix()}')),
              ],
            ),
          if (rest.isNotEmpty) ...[
            const SizedBox(height: QsSpace.md),
            for (var i = 0; i < rest.length; i++) ...[
              if (i > 0) const SizedBox(height: 6),
              _RankRow(user: rest[i], rank: i + 4, value: '${_valueOf(rest[i])} ${_suffix()}'),
            ],
          ],
        ],
      ],
    );
  }
}

class _PodiumCard extends StatelessWidget {
  const _PodiumCard({required this.user, required this.rank, required this.value});

  final LeaderboardUser user;
  final int rank;
  final String value;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    final tone = rank == 1 ? t.gold : (rank == 2 ? t.secondary : t.coral);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: QsSpace.md),
      decoration: BoxDecoration(
        color: rank == 1 ? tone.withValues(alpha: .12) : t.surface,
        borderRadius: BorderRadius.circular(QsRadius.card),
        border: Border.all(color: rank == 1 ? tone : t.border, width: rank == 1 ? 1.6 : 1),
      ),
      child: Column(
        children: [
          Icon(Icons.workspace_premium_rounded, color: tone, size: rank == 1 ? 30 : 24),
          const SizedBox(height: 6),
          QsAvatar(photoUrl: user.photoUrl, radius: rank == 1 ? 26 : 21),
          const SizedBox(height: 8),
          Text(
            user.name.isEmpty ? 'متعلم' : user.name,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            textAlign: TextAlign.center,
            style: QsType.small(t).copyWith(fontWeight: FontWeight.w800),
          ),
          const SizedBox(height: 4),
          Text(value, style: QsType.micro(t).copyWith(color: tone, fontWeight: FontWeight.w900)),
        ],
      ),
    );
  }
}

class _RankRow extends StatelessWidget {
  const _RankRow({required this.user, required this.rank, required this.value});

  final LeaderboardUser user;
  final int rank;
  final String value;

  @override
  Widget build(BuildContext context) {
    final t = context.qs;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: QsSpace.md, vertical: 10),
      decoration: BoxDecoration(
        color: t.surface,
        borderRadius: BorderRadius.circular(QsRadius.panel),
        border: Border.all(color: t.border),
      ),
      child: Row(
        children: [
          SizedBox(
            width: 26,
            child: Text('$rank', style: QsType.small(t).copyWith(color: t.muted, fontWeight: FontWeight.w900)),
          ),
          QsAvatar(photoUrl: user.photoUrl, radius: 17),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              user.name.isEmpty ? 'متعلم' : user.name,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: QsType.small(t).copyWith(fontWeight: FontWeight.w700),
            ),
          ),
          Text(value, style: QsType.micro(t).copyWith(color: t.primary, fontWeight: FontWeight.w900)),
        ],
      ),
    );
  }
}
