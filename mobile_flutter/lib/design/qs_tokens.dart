import 'package:flutter/material.dart';

import 'qs_fonts.dart';

/// Design tokens lifted from the web app's `src/index.css`.
///
/// The web keeps one palette in CSS custom properties and swaps it on
/// `html.dark`. The same values live here so a native screen can be compared
/// against its web twin colour for colour instead of by eye.
@immutable
class QsTokens extends ThemeExtension<QsTokens> {
  const QsTokens({
    required this.isDark,
    required this.canvas,
    required this.surface,
    required this.surfaceStrong,
    required this.border,
    required this.text,
    required this.muted,
    required this.primary,
    required this.primaryHover,
    required this.secondary,
    required this.coral,
    required this.sand,
    required this.ivory,
    required this.gold,
    required this.success,
    required this.danger,
    required this.glow,
  });

  final bool isDark;

  /// `--color-theme-canvas`
  final Color canvas;

  /// `--color-theme-surface`
  final Color surface;

  /// `--color-theme-surface-strong`
  final Color surfaceStrong;

  /// `--color-theme-border`
  final Color border;

  /// `--color-theme-text`
  final Color text;

  /// `--color-theme-muted`
  final Color muted;

  /// `--color-primary` (petrol)
  final Color primary;

  final Color primaryHover;

  /// `--color-secondary` (bright teal)
  final Color secondary;

  /// `--color-coral` — the solid action colour used by every primary button.
  final Color coral;

  final Color sand;
  final Color ivory;

  /// Rating stars and VIP pills.
  final Color gold;

  final Color success;
  final Color danger;

  /// `--color-theme-glow`
  final Color glow;

  /// Light palette: the web's `html:not(.dark)` block.
  static const light = QsTokens(
    isDark: false,
    canvas: Color(0xFFF8FAFC),
    surface: Color(0xFFFFFFFF),
    surfaceStrong: Color(0xFFF1F5F9),
    border: Color(0x29007472),
    text: Color(0xFF0F172A),
    muted: Color(0xFF475569),
    primary: Color(0xFF007472),
    primaryHover: Color(0xFF005E5C),
    secondary: Color(0xFF2AC3BB),
    coral: Color(0xFFEE8361),
    sand: Color(0xFFFBDFC7),
    ivory: Color(0xFFFCF6EE),
    gold: Color(0xFFF59E0B),
    success: Color(0xFF15803D),
    danger: Color(0xFFDC2626),
    glow: Color(0x1F2AC3BB),
  );

  /// Dark palette: the web's `html.dark` block.
  static const dark = QsTokens(
    isDark: true,
    canvas: Color(0xFF031717),
    surface: Color(0xFF072424),
    surfaceStrong: Color(0xFF0C3232),
    border: Color(0x382AC3BB),
    text: Color(0xFFFCF6EE),
    muted: Color(0xFF8BAEAD),
    primary: Color(0xFF007472),
    primaryHover: Color(0xFF005E5C),
    secondary: Color(0xFF2AC3BB),
    coral: Color(0xFFEE8361),
    sand: Color(0xFFFBDFC7),
    ivory: Color(0xFFFCF6EE),
    gold: Color(0xFFFBBF24),
    success: Color(0xFF4ADE80),
    danger: Color(0xFFF87171),
    glow: Color(0x472AC3BB),
  );

  @override
  QsTokens copyWith({bool? isDark}) => this;

  @override
  QsTokens lerp(ThemeExtension<QsTokens>? other, double t) {
    if (other is! QsTokens) return this;
    return t < .5 ? this : other;
  }
}

/// Radii used by the web cards and chips (`rounded-[1.7rem]`, `rounded-2xl`, …).
abstract final class QsRadius {
  static const card = 26.0;
  static const cardLarge = 28.0;
  static const panel = 22.0;
  static const chip = 999.0;
  static const field = 999.0;
  static const tile = 16.0;
  static const nav = 23.0;
}

/// Shared spacing scale.
abstract final class QsSpace {
  static const xs = 6.0;
  static const sm = 10.0;
  static const md = 14.0;
  static const lg = 18.0;
  static const xl = 24.0;
  static const page = 16.0;
}

/// Motion vocabulary, matched to the web keyframes.
///
/// - `fade-in` 0.3s ease-out, translateY 10px
/// - route/content entrances 0.8s cubic-bezier(0.16, 1, 0.3, 1)
/// - `quizspace-skeleton-shimmer` 1.65s ease-in-out, infinite
/// - buttons: 200ms colour/transform, `active:scale-[0.98]`
abstract final class QsMotion {
  static const fadeIn = Duration(milliseconds: 300);
  static const entrance = Duration(milliseconds: 620);
  static const route = Duration(milliseconds: 260);
  static const press = Duration(milliseconds: 200);
  static const shimmer = Duration(milliseconds: 1650);
  static const stagger = 60;

  /// The web's `cubic-bezier(0.16, 1, 0.3, 1)`.
  static const easeOutExpo = Cubic(0.16, 1, 0.3, 1);
  static const easeOut = Curves.easeOut;
  static const easeInOut = Curves.easeInOut;
}

/// Soft elevation used by the web's white cards on the light canvas.
abstract final class QsShadow {
  static List<BoxShadow> card(bool isDark) => isDark
      ? const [
          BoxShadow(color: Color(0x33000000), blurRadius: 24, offset: Offset(0, 10)),
        ]
      : const [
          BoxShadow(color: Color(0x0F0F172A), blurRadius: 28, offset: Offset(0, 12)),
          BoxShadow(color: Color(0x0A0F172A), blurRadius: 8, offset: Offset(0, 2)),
        ];

  static List<BoxShadow> nav(bool isDark) => isDark
      ? const [BoxShadow(color: Color(0x66000000), blurRadius: 30, offset: Offset(0, 12))]
      : const [BoxShadow(color: Color(0x1A0F172A), blurRadius: 30, offset: Offset(0, 12))];
}

/// Reads the palette from the active theme.
extension QsTokenAccess on BuildContext {
  QsTokens get qs => Theme.of(this).extension<QsTokens>() ?? QsTokens.light;
}

/// Type ramp. Sizes follow the web's `text-card-title` / `text-body` /
/// `text-small` utilities as they land on a 390px phone.
abstract final class QsType {
  static const String family = QsFont.family;

  static TextStyle hero(QsTokens t) => TextStyle(fontFamily: family, fontSize: 26, height: 1.25, fontWeight: QsFont.heavy, color: t.text);
  static TextStyle title(QsTokens t) => TextStyle(fontFamily: family, fontSize: 21, height: 1.3, fontWeight: QsFont.heavy, color: t.text);
  static TextStyle cardTitle(QsTokens t) => TextStyle(fontFamily: family, fontSize: 17, height: 1.35, fontWeight: QsFont.heavy, color: t.text);
  static TextStyle section(QsTokens t) => TextStyle(fontFamily: family, fontSize: 19, height: 1.3, fontWeight: QsFont.heavy, color: t.text);
  static TextStyle body(QsTokens t) => TextStyle(fontFamily: family, fontSize: 14, height: 1.6, fontWeight: QsFont.semiBold, color: t.text);
  static TextStyle small(QsTokens t) => TextStyle(fontFamily: family, fontSize: 12.5, height: 1.5, fontWeight: QsFont.semiBold, color: t.muted);
  static TextStyle micro(QsTokens t) => TextStyle(fontFamily: family, fontSize: 11.5, height: 1.4, fontWeight: QsFont.semiBold, color: t.muted);
  static TextStyle metric(QsTokens t) => TextStyle(fontFamily: family, fontSize: 24, height: 1.1, fontWeight: QsFont.heavy, color: t.text);
  static TextStyle button(QsTokens t, {Color? color}) =>
      TextStyle(fontFamily: family, fontSize: 14.5, fontWeight: QsFont.heavy, color: color ?? t.text);
}

/// Builds the app themes from the web palette.
abstract final class QsTheme {
  static ThemeData light() => _build(QsTokens.light);

  static ThemeData dark() => _build(QsTokens.dark);

  static ThemeData _build(QsTokens t) {
    final scheme = ColorScheme.fromSeed(
      seedColor: t.primary,
      brightness: t.isDark ? Brightness.dark : Brightness.light,
    ).copyWith(
      primary: t.primary,
      onPrimary: t.ivory,
      secondary: t.secondary,
      surface: t.surface,
      onSurface: t.text,
      outline: t.border,
      error: t.danger,
    );

    return ThemeData(
      useMaterial3: true,
      brightness: t.isDark ? Brightness.dark : Brightness.light,
      colorScheme: scheme,
      scaffoldBackgroundColor: t.canvas,
      canvasColor: t.canvas,
      fontFamily: QsType.family,
      splashFactory: InkSparkle.splashFactory,
      extensions: [t],
      textTheme: TextTheme(
        headlineMedium: QsType.hero(t),
        titleLarge: QsType.title(t),
        titleMedium: QsType.cardTitle(t),
        bodyMedium: QsType.body(t),
        bodySmall: QsType.small(t),
        labelLarge: QsType.button(t),
      ),
      appBarTheme: AppBarTheme(
        backgroundColor: t.surface,
        foregroundColor: t.text,
        elevation: 0,
        centerTitle: false,
        titleTextStyle: QsType.cardTitle(t),
      ),
      dividerTheme: DividerThemeData(color: t.border, thickness: 1, space: 1),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: t.surface,
        hintStyle: QsType.small(t),
        contentPadding: const EdgeInsets.symmetric(horizontal: 18, vertical: 15),
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(QsRadius.field), borderSide: BorderSide(color: t.border)),
        enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(QsRadius.field), borderSide: BorderSide(color: t.border)),
        focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(QsRadius.field), borderSide: BorderSide(color: t.primary, width: 1.4)),
      ),
      snackBarTheme: SnackBarThemeData(
        behavior: SnackBarBehavior.floating,
        backgroundColor: t.text,
        contentTextStyle: QsType.body(t).copyWith(color: t.canvas, fontWeight: FontWeight.w700),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(QsRadius.tile)),
      ),
      pageTransitionsTheme: const PageTransitionsTheme(
        builders: {
          TargetPlatform.android: FadeForwardsPageTransitionsBuilder(),
          TargetPlatform.iOS: CupertinoPageTransitionsBuilder(),
        },
      ),
    );
  }
}
