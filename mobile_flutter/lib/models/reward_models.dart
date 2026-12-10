// The star bank's numbers, mirroring src/lib/secretWordStars.ts on the web: one
// star is worth twenty coins, and the store trades whole stars.

/// Coins one star buys.
const int starCoinRate = 20;

/// Coins a star balance is worth.
int starsToCoins(int stars) => (stars < 0 ? 0 : stars) * starCoinRate;

/// The amounts the shelf offers, exactly like the web's StarsShelf: one star,
/// five stars, and the whole balance, without duplicates and never more than
/// the player holds.
List<int> starExchangeOptions(int totalStars) {
  final whole = totalStars < 0 ? 0 : totalStars;
  if (whole < 1) return const [];
  final options = <int>{1, 5, whole}.where((value) => value > 0 && value <= whole).toList()..sort();
  return options;
}

class RewardBalance {
  const RewardBalance({required this.stars, required this.coins});

  final int stars;
  final int coins;

  factory RewardBalance.fromMap(Map<String, dynamic> map) => RewardBalance(
        stars: (map['stars'] as num?)?.toInt() ?? 0,
        coins: (map['coins'] as num?)?.toInt() ?? 0,
      );

  RewardBalance copyWith({int? stars, int? coins}) =>
      RewardBalance(stars: stars ?? this.stars, coins: coins ?? this.coins);
}

class StarExchangeResult {
  const StarExchangeResult({required this.coinsAwarded, required this.totalCoins, required this.starsLeft});

  final int coinsAwarded;
  final int totalCoins;
  final int starsLeft;

  factory StarExchangeResult.fromMap(Map<String, dynamic> map) => StarExchangeResult(
        coinsAwarded: (map['coins_awarded'] as num?)?.toInt() ?? 0,
        totalCoins: (map['total_coins'] as num?)?.toInt() ?? 0,
        starsLeft: (map['stars_left'] as num?)?.toInt() ?? 0,
      );
}

/// What the daily mystery box paid. [claimed] false means the day was already
/// taken; the server never pays twice for one UTC day.
class DailyGiftResult {
  const DailyGiftResult({
    required this.claimed,
    required this.dayNumber,
    required this.streak,
    required this.points,
    required this.coins,
    this.claimDate,
  });

  final bool claimed;
  final int dayNumber;
  final int streak;
  final int points;
  final int coins;
  final String? claimDate;

  factory DailyGiftResult.fromMap(Map<String, dynamic> map) => DailyGiftResult(
        claimed: map['claimed'] == true,
        dayNumber: (map['day_number'] as num?)?.toInt() ?? 0,
        streak: (map['streak'] as num?)?.toInt() ?? 0,
        points: (map['points'] as num?)?.toInt() ?? 0,
        coins: (map['coins'] as num?)?.toInt() ?? 0,
        claimDate: map['claim_date'] as String?,
      );
}

/// What the daily wheel paid. [alreadyClaimed] means the day's spin is spent;
/// the prize numbers are the server's, never the app's.
class LuckyWheelResult {
  const LuckyWheelResult({
    required this.claimed,
    required this.alreadyClaimed,
    required this.segmentIndex,
    required this.prizeLabel,
    required this.coinsAwarded,
    required this.pointsAwarded,
    required this.starsAwarded,
    this.claimDate,
  });

  final bool claimed;
  final bool alreadyClaimed;
  final int segmentIndex;
  final String? prizeLabel;
  final int coinsAwarded;
  final int pointsAwarded;
  final int starsAwarded;
  final String? claimDate;

  factory LuckyWheelResult.fromMap(Map<String, dynamic> map) => LuckyWheelResult(
        claimed: map['claimed'] == true,
        alreadyClaimed: map['already_claimed'] == true,
        segmentIndex: (map['segment_index'] as num?)?.toInt() ?? 0,
        prizeLabel: map['prize_label'] as String?,
        coinsAwarded: (map['coins_awarded'] as num?)?.toInt() ?? 0,
        pointsAwarded: (map['points_awarded'] as num?)?.toInt() ?? 0,
        starsAwarded: (map['stars_awarded'] as num?)?.toInt() ?? 0,
        claimDate: map['claim_date'] as String?,
      );
}


/// Plays left today for one arcade game, as the database counts them.
class MiniGameAllowance {
  const MiniGameAllowance({required this.remainingPlays, required this.maxDailyPlays, required this.canPlay});

  final int remainingPlays;
  final int maxDailyPlays;
  final bool canPlay;

  factory MiniGameAllowance.fromMap(Map<String, dynamic> map) => MiniGameAllowance(
        remainingPlays: (map['remainingPlays'] as num?)?.toInt() ?? 0,
        maxDailyPlays: (map['maxDailyPlays'] as num?)?.toInt() ?? 0,
        canPlay: map['canPlay'] == true,
      );

  static const empty = MiniGameAllowance(remainingPlays: 0, maxDailyPlays: 0, canPlay: false);
}

/// What the database did with a finished run: what it paid and what the balance
/// is now. Nothing here is computed by the app.
class MiniGamePlay {
  const MiniGamePlay({
    required this.ok,
    required this.reason,
    required this.coinsAwarded,
    required this.xpAwarded,
    required this.coins,
    required this.xp,
    required this.allowance,
  });

  final bool ok;
  final String? reason;
  final int coinsAwarded;
  final int xpAwarded;
  final int coins;
  final int xp;
  final MiniGameAllowance? allowance;

  factory MiniGamePlay.fromMap(Map<String, dynamic> map) {
    final allowance = map['allowance'];
    return MiniGamePlay(
      ok: map['ok'] == true,
      reason: map['reason']?.toString(),
      coinsAwarded: (map['coins_awarded'] as num?)?.toInt() ?? 0,
      xpAwarded: (map['xp_awarded'] as num?)?.toInt() ?? 0,
      coins: (map['coins'] as num?)?.toInt() ?? 0,
      xp: (map['xp'] as num?)?.toInt() ?? 0,
      allowance: allowance is Map ? MiniGameAllowance.fromMap(Map<String, dynamic>.from(allowance)) : null,
    );
  }

  /// One short Arabic line for a run the database did not pay, or null when it did.
  String? get refusalNote {
    switch (reason) {
      case 'daily_limit':
        return 'خلصت محاولات النهارده من اللعبة دي.';
      case 'unavailable':
        return 'تعذّر تسجيل الجولة الآن، ولم يُضف شيء لحسابك.';
      default:
        return null;
    }
  }
}
