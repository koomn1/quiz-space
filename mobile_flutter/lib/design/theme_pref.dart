import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// The user's theme choice, remembered between launches.
///
/// Light is the default for a new install: the app opens the way it always has
/// until someone asks for dark. The choice is written on the device, not to the
/// account, so it survives a launch without a network and does not follow the
/// person onto someone else's phone.
class ThemePref extends ChangeNotifier {
  ThemePref._(this._mode, {this.persists = true});

  /// A preference that is never written: the configuration-missing screen and
  /// tests use it so nothing is stored behind the user's back.
  factory ThemePref.memory([ThemeMode mode = ThemeMode.light]) => ThemePref._(mode, persists: false);

  static const _key = 'theme_mode';

  ThemeMode _mode;
  final bool persists;

  ThemeMode get mode => _mode;
  bool get isDark => _mode == ThemeMode.dark;

  static Future<ThemePref> load() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      return ThemePref._(prefs.getString(_key) == 'dark' ? ThemeMode.dark : ThemeMode.light);
    } catch (_) {
      // Storage unavailable: the app still opens, in light, and the toggle
      // works for this run.
      return ThemePref._(ThemeMode.light, persists: false);
    }
  }

  Future<void> toggle() => set(isDark ? ThemeMode.light : ThemeMode.dark);

  Future<void> set(ThemeMode mode) async {
    if (mode == _mode) return;
    _mode = mode;
    notifyListeners();
    if (!persists) return;
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_key, mode == ThemeMode.dark ? 'dark' : 'light');
    } catch (_) {
      // The switch still applied on screen; only remembering it failed.
    }
  }
}

/// Hands the theme choice to any screen that wants to show or change it.
class ThemeScope extends InheritedNotifier<ThemePref> {
  const ThemeScope({super.key, required ThemePref super.notifier, required super.child});

  static ThemePref? maybeOf(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<ThemeScope>()?.notifier;

  static ThemePref of(BuildContext context) =>
      maybeOf(context) ?? (throw FlutterError('ThemeScope is missing above this screen'));
}
