/// One native release as stored in public.app_releases.
class NativeReleaseRow {
  const NativeReleaseRow({
    required this.run,
    required this.tag,
    required this.seq,
    required this.mandatory,
    required this.apkUrl,
    required this.checksumUrl,
    this.releaseUrl = '',
    this.notes = '',
  });

  final int run;
  final String tag;
  final int seq;
  final bool mandatory;
  final String apkUrl;
  final String checksumUrl;
  final String releaseUrl;
  final String notes;

  factory NativeReleaseRow.fromJson(Map<String, dynamic> json) {
    final run = (json['run'] as num?)?.toInt();
    final apk = json['apk_url'] as String?;
    final checksum = json['checksum_url'] as String?;
    if (run == null || apk == null || checksum == null) {
      throw const FormatException('Invalid release row');
    }
    return NativeReleaseRow(
      run: run,
      tag: json['tag'] as String? ?? 'native-uat-$run',
      seq: (json['seq'] as num?)?.toInt() ?? 0,
      mandatory: json['mandatory'] == true,
      apkUrl: apk,
      checksumUrl: checksum,
      releaseUrl: json['release_url'] as String? ?? '',
      notes: json['notes'] as String? ?? '',
    );
  }
}

enum UpdateKind { none, optional, mandatory }

class UpdateDecision {
  const UpdateDecision(this.kind, this.latest, this.behind);

  final UpdateKind kind;

  /// The newest release; the one the user is sent to install. Null when none.
  final NativeReleaseRow? latest;

  /// How many releases newer than the installed build exist.
  final int behind;
}

/// A build may sit this many releases behind and still be offered optional
/// updates. The third release it has not installed makes every update mandatory.
const maxOptionalReleasesBehind = 2;

/// The whole rule, in one place and free of I/O.
///
/// Forced when ANY release newer than the install is marked mandatory (set by the admin,
/// either way, per release; a new release starts optional), or when the install
/// is three or more releases behind. Counting releases newer than the installed
/// build needs no per-user state: updating resets it, a reinstall of the same
/// build changes nothing, and skipping the forced release does not dodge it.
UpdateDecision decideUpdate({required int installedRun, required List<NativeReleaseRow> releases}) {
  if (installedRun <= 0) return const UpdateDecision(UpdateKind.none, null, 0);
  final newer = releases.where((release) => release.run > installedRun).toList()
    ..sort((a, b) => a.run.compareTo(b.run));
  if (newer.isEmpty) return const UpdateDecision(UpdateKind.none, null, 0);
  final forced = newer.any((release) => release.mandatory) || newer.length > maxOptionalReleasesBehind;
  return UpdateDecision(forced ? UpdateKind.mandatory : UpdateKind.optional, newer.last, newer.length);
}
