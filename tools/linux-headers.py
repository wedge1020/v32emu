#!/usr/bin/env python3
"""linux-headers.py FOLDER ARCH [CACHE]: what SDL3 has to see of Linux to be compiled for it on another system, a Mac for instance: the headers of X11, Wayland, PipeWire, ALSA and
the rest, and the names of their libraries, which SDL loads by itself when the program runs. ARCH: x86_64, arm64 or armhf.
From the packages of Ubuntu 22.04 (named in .github/linux-packages.txt), each checked against the sum in Ubuntu's list, which is known here.
UBUNTU=ADDRESS: another mirror. Nothing of it goes into the program but what SDL takes from the headers. Needs curl, zstd and a C compiler for this computer."""
import hashlib, io, lzma, os, re, shutil, subprocess, sys, tarfile, urllib.request
if len(sys.argv) < 3 or sys.argv[2] not in ('x86_64', 'arm64', 'armhf'): sys.exit(__doc__)
out, arch = os.path.abspath(sys.argv[1]), {'x86_64': 'amd64', 'arm64': 'arm64', 'armhf': 'armhf'}[sys.argv[2]]
cache = os.path.abspath(sys.argv[3]) if len(sys.argv) > 3 else out + '.debs'
base = os.environ.get('UBUNTU') or ('https://archive.ubuntu.com/ubuntu' if arch == 'amd64' else 'https://ports.ubuntu.com/ubuntu-ports')
fetch_from = 'https://archive.ubuntu.com/ubuntu'
# Ubuntu 22.04 as it was released does not change any more, so its lists are known
LISTS = {'amd64': {'main': '37cb57f1554cbfa71c5a29ee9ffee18a9a8c1782bb0568e0874b7ff4ce8f9c11', 'universe': 'd29cb24c93fec5f43255706bce7eb46d4779952039d8c68ac1bb14a6f3655ce2'},
         'arm64': {'main': 'b80d1f097198f4a2d80f84db0252263d902051a695040acbc085f033048bc9bb', 'universe': '23c1928b7ec0f6a3e396f48f43b6995bdd01a71dd843a6cc89aada0bdaba485d'},
         'armhf': {'main': 'b37c1e87fac4baad24ac81a991012b8c4479195524dea699b5e93b50450311ce', 'universe': 'd637f3e600f0e9da52a6e3b983a0fa917aa2a39abe925f18d823b0b9df468375'}}
SCANNER = 'pool/main/w/wayland/wayland_1.20.0.orig.tar.gz', 'cb04e273c2013f44da1d3bd9e835189a9ab07aa7d4878f183a2beaa9c7b25be8'
def fetch(server, path, sum_):                          # with curl, which knows this system's certificates and proxies
    keep = os.path.join(cache, sum_[:16] + '-' + os.path.basename(path))
    if not os.path.exists(keep):
        r = subprocess.run(['curl', '-fsSL', '--retry', '3', server + '/' + path], stdout=subprocess.PIPE)
        if r.returncode: sys.exit('linux-headers.py: %s/%s does not come' % (server, path))
        if hashlib.sha256(r.stdout).hexdigest() != sum_: sys.exit('linux-headers.py: %s/%s is not what Ubuntu released' % (server, path))
        with open(keep + '.part', 'wb') as f: f.write(r.stdout)
        os.replace(keep + '.part', keep)
    with open(keep, 'rb') as f: return f.read()
def unzst(b):                                           # Python has it from 3.14 on
    try: from compression import zstd; return zstd.decompress(b)
    except ImportError: pass
    if not shutil.which('zstd'): sys.exit('linux-headers.py: zstd is needed (brew install zstd, apt-get install zstd)')
    return subprocess.run(['zstd', '-dc'], input=b, stdout=subprocess.PIPE, check=True).stdout
os.makedirs(cache, exist_ok=True)
packages = {}
for part, sum_ in LISTS[arch].items():
    for p in lzma.decompress(fetch(base, 'dists/jammy/%s/binary-%s/Packages.xz' % (part, arch), sum_)).decode().split('\n\n'):
        d = dict(l.split(': ', 1) for l in p.split('\n') if ': ' in l and l[0] != ' ')
        if d: packages.setdefault(d['Package'], d)
provided = {}
for n, d in packages.items():
    for v in re.findall(r'[\w.+-]+', re.sub(r'\([^)]*\)', '', d.get('Provides', ''))): provided.setdefault(v, n)
here = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(here, '..', '.github', 'linux-packages.txt')) as f: want = [w for l in f if l[0] != '#' for w in l.split() if w.endswith('-dev') or w == 'wayland-protocols']
# a -dev package, what it needs of -dev packages, and the libraries of each, for their names; not what those need in turn. The C library is Zig's
never = re.compile(r'^(libc6|libc-dev|libgcc|gcc|g\+\+|libstdc\+\+|linux-libc|python|perl|dpkg|debconf|manpages)')
todo, got = list(want), {}
while todo:
    n = todo.pop(); n = n if n in packages else provided.get(n)
    if not n or n in got or never.match(n): continue
    got[n] = packages[n]
    if not n.endswith('-dev'): continue
    for dep in packages[n].get('Depends', '').split(','):
        todo += [m[0] for m in [re.match(r'[\w.+-]+', dep.split('|')[0].strip())] if m]
lost = [w for w in want if w not in got and provided.get(w) not in got]
if lost: sys.exit('linux-headers.py: Ubuntu 22.04 has no %s' % ' '.join(lost))
shutil.rmtree(out, ignore_errors=True); os.makedirs(out)
useful = re.compile(r'^(usr/include/|(usr/)?lib/[^/]+/[^/]+\.so[^/]*$|usr/(lib/[^/]+|share)/pkgconfig/|usr/lib/[^/]+/(dbus-1\.0|glib-2\.0|graphene-1\.0)/include/|usr/share/wayland)')
links = []
for n, d in sorted(got.items()):
    b = fetch(base, d['Filename'], d['SHA256']); at = 8    # a .deb is an ar archive with data.tar in it
    while at < len(b):
        name, size = b[at:at + 16].decode().strip().rstrip('/'), int(b[at + 48:at + 58]); data = b[at + 60:at + 60 + size]; at += 60 + size + size % 2
        if not name.startswith('data.tar'): continue
        if name.endswith('.zst'): data = unzst(data)
        with tarfile.open(fileobj=io.BytesIO(data)) as t:
            for m in t:
                p = os.path.normpath(m.name).lstrip('/')
                if p.startswith('..') or not useful.match(p): continue
                if p.startswith('lib/'): p = 'usr/' + p
                to = os.path.join(out, p); os.makedirs(os.path.dirname(to), exist_ok=True)
                if m.issym(): links.append((to, m.linkname))
                elif m.isfile():
                    with open(to, 'wb') as f: f.write(t.extractfile(m).read())
for to, target in links:
    target = os.path.basename(target) if target.startswith('/') and '/lib/' in target else target
    if not target.startswith('/') and not os.path.lexists(to): os.symlink(target, to)
print('linux-headers.py: %d packages of Ubuntu 22.04 (%s) in %s' % (len(got), arch, out))
# Wayland's protocols become C with wayland-scanner, which has to run here
tool = os.path.join(out, 'bin', 'wayland-scanner'); os.makedirs(os.path.dirname(tool))
if shutil.which('wayland-scanner'): os.symlink(shutil.which('wayland-scanner'), tool)
else:
    src = os.path.join(out, 'src'); os.makedirs(src)
    with tarfile.open(fileobj=io.BytesIO(fetch(fetch_from, *SCANNER))) as t:
        for m in t:
            if re.search(r'/src/(scanner\.c|wayland-(util|private)\.[ch]|wayland-version\.h\.in)$', m.name):
                with open(os.path.join(src, os.path.basename(m.name)), 'wb') as f: f.write(t.extractfile(m).read())
    with open(os.path.join(src, 'wayland-version.h'), 'w') as f: f.write('#define WAYLAND_VERSION "1.20.0"\n')
    with open(os.path.join(src, 'config.h'), 'w') as f: f.write('#define PACKAGE "wayland"\n#define PACKAGE_VERSION "1.20.0"\n')
    cc = os.environ.get('HOSTCC') or 'cc'
    r = subprocess.run(cc.split() + ['-w', '-O1', '-I', src, '-o', tool, os.path.join(src, 'scanner.c'), os.path.join(src, 'wayland-util.c'), '-lexpat'])
    if r.returncode: sys.exit('linux-headers.py: wayland-scanner does not compile: it needs expat (a Mac has it with the command line tools; Debian: libexpat1-dev)')
print('linux-headers.py: %s' % tool)
