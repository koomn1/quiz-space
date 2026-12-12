import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

/// The last profile the server gave this device, kept as the envelope it sent.
///
/// A cold start on a slow connection used to show nothing (or, worse, a Free
/// account) until the first read came back. The envelope is stored raw so the
/// same parser reads it: whatever the server said is what the device shows
/// while it asks again.
class ProfileStore {
  const ProfileStore();

  static const _key = 'profile_envelope_v1';

  Future<Map<String, dynamic>?> load() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_key);
      if (raw == null || raw.trim().isEmpty) return null;
      final decoded = jsonDecode(raw);
      return decoded is Map ? Map<String, dynamic>.from(decoded) : null;
    } catch (_) {
      return null;
    }
  }

  Future<void> save(Map<String, dynamic> envelope) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_key, jsonEncode(envelope));
    } catch (_) {
      // A copy that cannot be written costs a slow start, not a broken one.
    }
  }
}
