import 'package:flutter/painting.dart';

// The app's typeface, named in exactly one place.
//
// Two faces, two weights: heavy for headings and titles, semibold for body and
// labels. Everything that draws text goes through [family] or [QsType], so a
// different face is a drop-in: replace the two asset files, keep the family
// name, and no widget changes. The pubspec declares the same family and the two
// files; keep those three values in step.
abstract final class QsFont {
  /// Registered family name. Must match `family:` in pubspec.yaml.
  static const String family = 'QsAppFont';

  /// Headings, titles, metrics and button labels.
  static const String heavyAsset = 'assets/fonts/QsApp-Heavy.ttf';

  /// Body copy and labels.
  static const String semiBoldAsset = 'assets/fonts/QsApp-SemiBold.ttf';

  /// The two weights the family actually carries. Anything else is matched to
  /// the nearer face by the engine, so ask for one of these.
  static const FontWeight heavy = FontWeight.w900;
  static const FontWeight semiBold = FontWeight.w600;
}
