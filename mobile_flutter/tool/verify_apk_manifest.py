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
SECRET_MARKERS = (
    b'service_role',
    b'SUPABASE_SERVICE',
    b'-----BEGIN PRIVATE KEY-----',
    b'-----BEGIN RSA PRIVATE KEY-----',
)
COMPONENT = re.compile(r'E: (activity|activity-alias|service|receiver|provider)')
NAME_ATTRIBUTE = re.compile(r':name\([^)]*\)="([^"]+)"')
EXPORTED_TRUE = re.compile(r':exported\([^)]*\)=\(type 0x12\)0x1')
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
    result = subprocess.run(
        [aapt2, 'dump', 'xmltree', str(apk), '--file', 'AndroidManifest.xml'],
        capture_output=True, text=True,
    )
    if result.returncode != 0:
        raise SystemExit(f'aapt2 could not read the manifest: {result.stderr.strip()}')
    return result.stdout


def boolean_attribute(tree, name):
    """True or False for a boolean attribute, or None when it is absent."""
    match = re.search(BOOLEAN_ATTRIBUTE.pattern.format(name=name), tree)
    return None if match is None else int(match.group(1), 16) != 0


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

    for hit in secrets_in(apk):
        problems.append(f'a secret marker is inside the package: {hit}')

    print(f'manifest: debuggable={debuggable} cleartext={cleartext} allowBackup={backups}')
    print(f'exported components: {sorted(exported) or "none"}')
    if problems:
        for problem in problems:
            print(f'FAIL: {problem}', file=sys.stderr)
        return 1
    print('release package checks passed')
    return 0


if __name__ == '__main__':
    sys.exit(main())
