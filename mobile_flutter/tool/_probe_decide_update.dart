// Local probe (never committed): runs the app's own decideUpdate over rows read
// from the live app_releases table.
import 'dart:convert';
import 'dart:io';

import '../lib/services/native_release_policy.dart';

void main(List<String> args) {
  final installed = int.parse(args[0]);
  final rowsJson = jsonDecode(File(args[1]).readAsStringSync()) as List<dynamic>;
  final rows = <NativeReleaseRow>[];
  for (final entry in rowsJson) {
    try {
      rows.add(NativeReleaseRow.fromJson(Map<String, dynamic>.from(entry as Map)));
    } on FormatException {
      stdout.writeln('skipped an invalid row: $entry');
    }
  }
  stdout.writeln('rows read: ${rows.length} (flutter: ${rows.where((r) => r.channel == ReleaseChannel.flutter).length})');
  for (final row in rows.where((r) => r.channel == ReleaseChannel.flutter)) {
    stdout.writeln('  flutter row: versionCode=${row.versionCode} tag=${row.tag} seq=${row.seq} mandatory=${row.mandatory}');
  }
  final decision = decideUpdate(installedVersionCode: installed, releases: rows);
  stdout.writeln('decideUpdate(installed=$installed) -> kind=${decision.kind.name} behind=${decision.behind}'
      '${decision.latest == null ? '' : ' latest=${decision.latest!.tag} versionCode=${decision.latest!.versionCode}'}');
}
