"""Opens each signed Shortcut on a Mac and compares it with the source. Needs macOS."""
import base64, glob, os, plistlib, struct, subprocess, sys, tempfile

def run(*a): return subprocess.run(a, check=True, capture_output=True).stdout
bad = 0
for path in sorted(glob.glob('../web/public/shortcuts/*.shortcut')):
    name = os.path.basename(path)[:-9]
    raw = open(path, 'rb').read()
    size = struct.unpack('<I', raw[8:12])[0]
    chain = plistlib.loads(raw[12:12 + size])['SigningCertificateChain']
    with tempfile.TemporaryDirectory() as d:
        open(f'{d}/leaf.der', 'wb').write(chain[0])
        pem = run('openssl', 'x509', '-inform', 'DER', '-in', f'{d}/leaf.der', '-pubkey', '-noout')
        open(f'{d}/pub.pem', 'wb').write(pem)
        who = run('openssl', 'x509', '-inform', 'DER', '-in', f'{d}/leaf.der', '-noout', '-issuer').decode().strip()
        run('aea', 'decrypt', '-i', path, '-o', f'{d}/a.aar', '-sign-pub', f'{d}/pub.pem')
        os.mkdir(f'{d}/x'); run('aa', 'extract', '-i', f'{d}/a.aar', '-d', f'{d}/x')
        inside = [os.path.join(r, f) for r, _, fs in os.walk(f'{d}/x') for f in fs]
        signed = plistlib.load(open(inside[0], 'rb'))
    source = plistlib.load(open(f'unsigned/{name}.plist', 'rb'))
    changed = [k for k in source if signed.get(k) != source[k]]
    extra = sorted(set(signed) - set(source))
    print(name, 'files:', len(inside), 'changed:', changed, 'added:', extra, who)
    bad += bool(changed) or len(inside) != 1
sys.exit(bad)
