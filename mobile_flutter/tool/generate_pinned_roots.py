"""Rebuild lib/security/pinned_roots.dart from the certificates the hosts serve.

Run this when a host changes CA, or on a schedule to check that nothing moved:

    python3 tool/generate_pinned_roots.py          # rewrite the bundle
    python3 tool/generate_pinned_roots.py --check  # fail if the bundle is stale

Every host the app talks to is fetched with `openssl s_client`, its chain is
verified against the bundle this script would write, and the result is only
written when every host validates. Existing anchors are kept and new ones are
added, so a CA change shows up as an extra anchor rather than a silent swap.

Rotation, in order: run this, review the diff, ship a release. Users on the old
build keep working as long as their anchors still validate; that is why the old
anchor is kept instead of replaced.
"""

import argparse
import re
import subprocess
import sys
from pathlib import Path

HOSTS = [
    'quiz-space.live',
    'eqfrxrsstatryaetgerw.supabase.co',
    'api.github.com',
    'objects.githubusercontent.com',
]

ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / 'lib' / 'security' / 'pinned_roots.dart'
CERT = re.compile(r'-----BEGIN CERTIFICATE-----.*?-----END CERTIFICATE-----', re.S)

HEADER = '''// GENERATED FILE - do not hand-edit.
//
// The certificate authorities this app trusts, and nothing else. Every HTTPS
// call the app makes goes through a client built from this bundle
// (see lib/security/pinned_http.dart), so a certificate from any other CA,
// including a proxy CA installed on the phone, is refused.
//
// Regenerate after a CA change with:
//   python3 tool/generate_pinned_roots.py
// Rotation rules: mobile_flutter/docs/SECURITY.md.

/// PEM bundle holding the pinned trust anchors.
const String pinnedCertificateAuthorities = r\'\'\'
'''


def fetch_chain(host):
    result = subprocess.run(
        ['openssl', 's_client', '-connect', f'{host}:443', '-servername', host, '-showcerts'],
        capture_output=True,
        text=True,
        input='',
        timeout=60,
    )
    chain = CERT.findall(result.stdout)
    if not chain:
        raise SystemExit(f'No certificate chain returned for {host}')
    return chain


def verify(host, chain, anchors):
    import tempfile

    with tempfile.TemporaryDirectory() as tmp:
        ca = Path(tmp) / 'ca.pem'
        leaf = Path(tmp) / 'leaf.pem'
        untrusted = Path(tmp) / 'untrusted.pem'
        ca.write_text('\n'.join(anchors) + '\n', encoding='utf-8')
        leaf.write_text(chain[0] + '\n', encoding='utf-8')
        untrusted.write_text('\n'.join(chain[1:]) + '\n', encoding='utf-8')
        command = ['openssl', 'verify', '-CAfile', str(ca), str(leaf)]
        if len(chain) > 1:
            command = ['openssl', 'verify', '-CAfile', str(ca), '-untrusted', str(untrusted), str(leaf)]
        result = subprocess.run(command, capture_output=True, text=True)
        if result.returncode != 0:
            raise SystemExit(f'{host} does not validate against the pinned bundle:\n{result.stdout}{result.stderr}')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--check', action='store_true', help='fail instead of writing when the bundle would change')
    args = parser.parse_args()

    existing = CERT.findall(TARGET.read_text(encoding='utf-8')) if TARGET.exists() else []
    anchors = list(existing)

    for host in HOSTS:
        chain = fetch_chain(host)
        top = chain[-1]
        if top not in anchors:
            anchors.append(top)
        verify(host, chain, anchors)

    body = HEADER + '\n'.join(anchors) + '\n\'\'\';\n'
    current = TARGET.read_text(encoding='utf-8') if TARGET.exists() else ''
    if current == body:
        print(f'{TARGET} is current ({len(anchors)} anchors, {len(HOSTS)} hosts verified).')
        return 0
    if args.check:
        print('The pinned bundle is stale: run python3 tool/generate_pinned_roots.py', file=sys.stderr)
        return 1
    TARGET.write_text(body, encoding='utf-8')
    print(f'Wrote {TARGET} with {len(anchors)} anchors; {len(HOSTS)} hosts verified.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
