// Plays a day per game, kept on the device the way the web keeps its allowance
// in localStorage. The database still caps the stars, so this only decides how
// many rounds a player can start, not how many stars a day can pay.
import 'package:firebase_auth/firebase_auth.dart' as firebase;
import 'package:shared_preferences/shared_preferences.dart';

import 'arcade_engine.dart';

String _todayKey() => DateTime.now().toIso8601String().substring(0, 10);

String _storageKey(String userId, String game, String day) => 'arcade.plays.$userId.$game.$day';

String _userId() {
  // Firebase may not be up yet on the very first frame, and a capture or a test
  // has no app at all; the allowance is only a device counter, so a guest key
  // is a safe fallback either way.
  try {
    final user = firebase.FirebaseAuth.instance.currentUser;
    if (user != null && user.uid.isNotEmpty) return user.uid;
  } catch (_) {}
  return 'guest';
}

/// How many rounds of [game] are left today.
Future<int> arcadePlaysLeft(String game) async {
  final prefs = await SharedPreferences.getInstance();
  final used = prefs.getInt(_storageKey(_userId(), game, _todayKey())) ?? 0;
  final limit = arcadeDailyLimits[game] ?? 3;
  return (limit - used).clamp(0, limit);
}

/// Takes one round and returns its index for the day, which the award uses as
/// the level so the same round cannot pay twice.
Future<int> takeArcadePlay(String game) async {
  final prefs = await SharedPreferences.getInstance();
  final key = _storageKey(_userId(), game, _todayKey());
  final used = prefs.getInt(key) ?? 0;
  await prefs.setInt(key, used + 1);
  return used + 1;
}
