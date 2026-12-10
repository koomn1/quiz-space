"""Check the built release APK, not the source that was supposed to produce it.

    python3 tool/verify_apk_manifest.py build/app/outputs/flutter-apk/app-release.apk

Everything here is a fact about the bytes that would ship:

  * the application is not debuggable;
  * cleartext HTTP is refused;
  * app data is excluded from backups;
  * the only exported components are ours;
  * no service-role key or private key was baked into the package.

A check on the generated manifest would pass even if a plugin later merged in an
exported receiver, so this reads the merged manifest inside the APK with aapt2.
"""

import os
import re
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

EXPECTED_EXPORTED = {'com.quizspace.badawy.MainActivity'}
INTEGRITY_CHANNEL = b'io.quizspace.mobile/integrity'
RELEASE_DIGEST = b'46cbd900618d6e387630bcf26d95229b9322e87d19e960b49138925c36995200'
SECRET_MARKERS = (
    b'service_role',
    b'SUPABASE_SERVICE',
    b'-----BEGIN PRIVATE KEY-----',
    b'-----BEGIN RSA PRIVATE KEY-----',
)
COMPONENT = re.compile(r'E: (activity|activity-alias|service|receiver|provider)')
NAME_ATTRIBUTE = re.compile(r':name\([^)]*\)="([^"]+)"')
# aapt2 prints a true boolean as 0xffffffff and false as 0x0.
EXPORTED_TRUE = re.compile(r':exported\([^)]*\)=\(type 0x12\)(0xffffffff|0x1)')
BOOLEAN_ATTRIBUTE = re.compile(r'{name}\([^)]*\)=\(type 0x1[02]\)(0x[0-9a-fA-F]+)')


def find_aapt2():
    explicit = os.environ.get('AAPT2')
    if explicit and Path(explicit).exists():
        return explicit
    android_home = os.environ.get('ANDROID_HOME') or os.environ.get('ANDROID_SDK_ROOT') or ''
    if android_home:
        candidates = sorted(Path(android_home, 'build-tools').glob('*/aapt2'))
        for candidate in reversed(candidates):
            if candidate.exists():
                return str(candidate)
    found = shutil.which('aapt2') or shutil.which('aapt')
    if found:
        return found
    raise SystemExit('aapt2 was not found: set AAPT2 or ANDROID_HOME')


def manifest_tree(aapt2, apk):
    """The merged manifest, however this build-tools version wants to be asked.

    aapt2 has moved its options around between releases, so both orders are
    tried and the first answer that actually contains the application element
    wins. An empty dump that exits 0 is the failure mode that matters here: it
    would make every attribute look absent.
    """
    attempts = (
        [aapt2, 'dump', 'xmltree', '--file', 'AndroidManifest.xml', str(apk)],
        [aapt2, 'dump', 'xmltree', str(apk), '--file', 'AndroidManifest.xml'],
    )
    last = ''
    for command in attempts:
        result = subprocess.run(command, capture_output=True, text=True)
        output = result.stdout
        if result.returncode == 0 and 'E: application' in output:
            return output
        last = (result.stderr or output).strip()
    raise SystemExit(f'aapt2 did not produce the application element: {last[:400]}')


def boolean_attribute(tree, name):
    """True or False for a boolean attribute, or None when it is absent."""
    match = re.search(BOOLEAN_ATTRIBUTE.pattern.format(name=name), tree)
    if match is None:
        return None
    # 0xffffffff is how aapt2 spells true in a binary manifest.
    return int(match.group(1), 16) != 0


def exported_components(tree):
    """Every component element whose exported flag is true, by android:name."""
    names = set()
    current_name = None
    current_exported = False

    def flush():
        if current_name and current_exported:
            names.add(current_name)

    for line in tree.splitlines():
        stripped = line.strip()
        if COMPONENT.match(stripped) or stripped.startswith('E: '):
            flush()
            current_name = None
            current_exported = False
            if not COMPONENT.match(stripped):
                continue
        name = NAME_ATTRIBUTE.search(stripped)
        if name:
            current_name = name.group(1)
        if EXPORTED_TRUE.search(stripped):
            current_exported = True
    flush()
    return names


def integrity_markers(apk):
    """Where the launch check survived into the shipped binaries.

    Obfuscation renames Dart symbols, so this is the cheap way to show the check
    is still in the build: the release digest has to be present in the Dart
    snapshot and in the dex (the native verdict), and the channel name in the dex.
    A build that lost any of them would show a blank or a bypassed check.
    """
    found = {'dart_digest': False, 'dex_digest': False, 'dex_channel': False}
    with zipfile.ZipFile(apk) as archive:
        for entry in archive.namelist():
            if entry.endswith('libapp.so'):
                data = archive.read(entry)
                found['dart_digest'] = found['dart_digest'] or RELEASE_DIGEST in data
            elif entry.endswith('.dex'):
                data = archive.read(entry)
                found['dex_digest'] = found['dex_digest'] or RELEASE_DIGEST in data
                found['dex_channel'] = found['dex_channel'] or INTEGRITY_CHANNEL in data
    return found


def secrets_in(apk):
    hits = []
    with zipfile.ZipFile(apk) as archive:
        for entry in archive.namelist():
            if not entry.endswith(('.dex', '.so', '.json', '.xml', '.txt')):
                continue
            data = archive.read(entry)
            for marker in SECRET_MARKERS:
                if marker in data:
                    hits.append(f'{entry}: {marker.decode(errors="replace")}')
    return hits


def main():
    if len(sys.argv) < 2:
        raise SystemExit('usage: verify_apk_manifest.py <apk>')
    apk = Path(sys.argv[1])
    if not apk.exists():
        raise SystemExit(f'{apk} does not exist')

    tree = manifest_tree(find_aapt2(), apk)
    problems = []

    debuggable = boolean_attribute(tree, 'debuggable')
    if debuggable:
        problems.append('the application is debuggable')

    cleartext = boolean_attribute(tree, 'usesCleartextTraffic')
    if cleartext is not False:
        problems.append('usesCleartextTraffic is not false, so http:// is allowed')

    backups = boolean_attribute(tree, 'allowBackup')
    if backups is not False:
        problems.append('allowBackup is not false, so app data can leave the device in a backup')

    if 'networkSecurityConfig' not in tree:
        problems.append('no networkSecurityConfig, so the platform TLS stack has no cleartext rule')

    exported = exported_components(tree)
    unexpected = {name for name in exported if name not in EXPECTED_EXPORTED and not name.startswith('com.quizspace.badawy')}
    if unexpected:
        problems.append(f'exported components that are not ours: {sorted(unexpected)}')
    if EXPECTED_EXPORTED - exported:
        problems.append(f'the launcher activity is no longer exported: {sorted(EXPECTED_EXPORTED - exported)}')

    markers = integrity_markers(apk)
    if not markers['dart_digest']:
        problems.append('the release digest is not in the Dart snapshot: the launch check did not make it into the build')
    if not markers['dex_digest']:
        problems.append('the release digest is not in the dex: the native verdict is missing')
    if not markers['dex_channel']:
        problems.append('the integrity channel is not in the dex: the platform side cannot be asked')

    for hit in secrets_in(apk):
        problems.append(f'a secret marker is inside the package: {hit}')

    print(f'manifest: debuggable={debuggable} cleartext={cleartext} allowBackup={backups}')
    print(f'exported components: {sorted(exported) or "none"}')
    print(f'integrity markers: {markers}')
    if problems:
        for problem in problems:
            print(f'FAIL: {problem}', file=sys.stderr)
        return 1
    print('release package checks passed')
    return 0


if __name__ == '__main__':
    sys.exit(main())
