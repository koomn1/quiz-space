// The arcade's rules, mirroring the web's miniGamesEngine.ts and the star caps
// the database enforces: three plays a day for the memory game, three stars a
// finished round, and a level number that keeps each round from paying twice.
import 'package:flutter/material.dart';

/// Plays a day per game, from the web's DAILY_GAME_LIMITS.
const Map<String, int> arcadeDailyLimits = {
  'secret_word': 3,
  'cosmic_match': 3,
  'spin_wheel': 1,
};

/// Stars a finished round is worth. The database clamps to three and to nine a
/// day per game, so the number here can only ever be a ceiling.
const int arcadeStarsPerRound = 3;

class MemoryCard {
  MemoryCard({required this.id, required this.pairId, required this.label, required this.icon});

  final String id;
  final String pairId;
  final String label;
  final IconData icon;

  bool matched = false;
  bool faceUp = false;
}

/// The web's six pairs, in the same order and with the same labels.
const List<({String pairId, String label, IconData icon})> memoryPairs = [
  (pairId: 'star', label: 'نجم التميز', icon: Icons.star_rounded),
  (pairId: 'trophy', label: 'كأس البطولة', icon: Icons.emoji_events_rounded),
  (pairId: 'sparkles', label: 'بريق المعرفة', icon: Icons.auto_awesome_rounded),
  (pairId: 'book', label: 'كتاب الحكمة', icon: Icons.menu_book_rounded),
  (pairId: 'crown', label: 'تاج الصدارة', icon: Icons.workspace_premium_rounded),
  (pairId: 'flame', label: 'شعلة النشاط', icon: Icons.local_fire_department_rounded),
];

/// Twelve cards from the six pairs, shuffled with [seed] so a capture or a test
/// can be repeated.
List<MemoryCard> buildMemoryDeck({int? seed, int? randomSeed}) {
  final cards = <MemoryCard>[];
  for (final pair in memoryPairs) {
    cards.add(MemoryCard(id: '${pair.pairId}_a', pairId: pair.pairId, label: pair.label, icon: pair.icon));
    cards.add(MemoryCard(id: '${pair.pairId}_b', pairId: pair.pairId, label: pair.label, icon: pair.icon));
  }
  final random = _SeededRandom(seed ?? randomSeed ?? DateTime.now().millisecondsSinceEpoch);
  for (var i = cards.length - 1; i > 0; i--) {
    final j = random.nextInt(i + 1);
    final tmp = cards[i];
    cards[i] = cards[j];
    cards[j] = tmp;
  }
  return cards;
}

/// What a match is worth, from CosmicMatchGame: a hundred times the combo plus
/// five for every second left on the clock.
int matchScore({required int combo, required int secondsLeft}) => 100 * combo + secondsLeft * 5;

/// Coins a score is worth, from the web's recordGamePlay: a quarter of the
/// score, never under ten.
int coinsForScore(int score) => score <= 0 ? 0 : (score * 0.25).floor().clamp(10, 1 << 30);

class _SeededRandom {
  _SeededRandom(this._state);

  int _state;

  int nextInt(int max) {
    _state = (_state * 1103515245 + 12345) & 0x7FFFFFFF;
    return max <= 0 ? 0 : _state % max;
  }
}
