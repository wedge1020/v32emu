#!/usr/bin/env python3
"""Helpers for baseline.sh, compare.sh and cpu.sh (run with python3 -I).
  input FILE           print a script file as one --input string
  card FILE            write a blank memory card
  words IN OUT         signed decimal words (v32sim --dump) to little-endian binary
  timed OUT CMD...     run CMD, write its wall time in seconds to OUT, exit with its status
  manifest DIR         write DIR/manifest.sha256
  compare BASE NEW     one ok/DIFFERS line per item; exit 1 on any difference
"""
import array, glob, hashlib, os, struct, subprocess, sys, time, zlib

def script(path):
    lines = [l.strip().strip(',') for l in open(path)]
    return ','.join(l for l in lines if l and not l.startswith('#'))

def words_of(b):
    a = array.array('I')
    a.frombytes(b[:len(b) & ~3])
    if sys.byteorder == 'big': a.byteswap()
    return a

def read(path):
    with open(path, 'rb') as f: return f.read()

def pixels(path):
    """RGB bytes of an 8-bit, non-interlaced RGB or RGBA PNG (PNG encoders differ, pictures must not)."""
    b, i, idat = read(path), 8, b''
    assert b[:8] == b'\x89PNG\r\n\x1a\n', 'not a PNG'
    while i < len(b):
        n, kind = struct.unpack('>I4s', b[i:i + 8])
        d = b[i + 8:i + 8 + n]
        if kind == b'IHDR': w, h, depth, color, _, _, lace = struct.unpack('>IIBBBBB', d)
        if kind == b'IDAT': idat += d
        i += n + 12
    assert depth == 8 and color in (2, 6) and not lace, 'unsupported PNG kind'
    bpp = 3 if color == 2 else 4
    raw, n, prev, out = zlib.decompress(idat), w * bpp, bytearray(w * bpp), bytearray()
    for y in range(h):
        kind, line = raw[y * (n + 1)], bytearray(raw[y * (n + 1) + 1:(y + 1) * (n + 1)])
        if kind == 1:
            for x in range(bpp, n): line[x] = (line[x] + line[x - bpp]) & 255
        elif kind == 2:
            line = bytearray((p + q) & 255 for p, q in zip(line, prev))
        elif kind in (3, 4):
            for x in range(n):
                a, up = line[x - bpp] if x >= bpp else 0, prev[x]
                if kind == 3: p = (a + up) >> 1
                else:
                    c = prev[x - bpp] if x >= bpp else 0
                    pa, pb, pc = abs(up - c), abs(a - c), abs(a + up - 2 * c)
                    p = a if pa <= pb and pa <= pc else up if pb <= pc else c
                line[x] = (line[x] + p) & 255
        out += line; prev = line
    if bpp == 4: del out[3::4]
    return w, h, bytes(out)

def wav(path):
    b, i, fmt = read(path), 12, None
    assert b[:4] == b'RIFF' and b[8:12] == b'WAVE', 'not a WAV file'
    while i + 8 <= len(b):
        kind, n = struct.unpack('<4sI', b[i:i + 8])
        if kind == b'fmt ': fmt = struct.unpack('<HHI', b[i + 8:i + 16])
        if kind == b'data': return fmt, b[i + 8:i + 8 + n]
        i += 8 + n + (n & 1)
    raise AssertionError('no data chunk')

def diff_words(a, b):
    """(first differing index, count) of two word arrays, over their common length."""
    first, count = None, 0
    for s in range(0, min(len(a), len(b)), 4096):
        x, y = a[s:s + 4096], b[s:s + 4096]
        if x == y: continue
        for k, (p, q) in enumerate(zip(x, y)):
            if p != q:
                if first is None: first = s + k
                count += 1
    return first, count

def cmp_words(a, b, base):
    wa, wb = words_of(a), words_of(b)
    first, count = diff_words(wa, wb)
    out = [] if len(a) == len(b) else ['size %d, expected %d bytes' % (len(b), len(a))]
    if count: out.append('%d words differ, first at 0x%08X: %08X, expected %08X' % (count, base + first, wb[first], wa[first]))
    elif not out and a != b: out.append('header differs')
    return ', '.join(out)

def cmp_shots(A, B):
    names = sorted({os.path.basename(p) for d in (A, B) for p in glob.glob(os.path.join(d, 'shot-*.png'))})
    bad = []
    for n in names:
        a, b = os.path.join(A, n), os.path.join(B, n)
        frame = int(n[5:-4])
        if not (os.path.exists(a) and os.path.exists(b)):
            bad.append((frame, 'missing' if os.path.exists(a) else 'not in the baseline')); continue
        if read(a) == read(b): continue
        x, y = pixels(a), pixels(b)
        if x == y: continue
        if x[:2] != y[:2]: bad.append((frame, 'size %dx%d' % y[:2])); continue
        diff = [i for i in range(0, len(x[2]), 3) if x[2][i:i + 3] != y[2][i:i + 3]]
        p = diff[0] // 3
        bad.append((frame, '%d pixels, first at x=%d y=%d' % (len(diff), p % x[0], p // x[0])))
    if not names: return 'no screenshots', 0
    if not bad: return '', len(names)
    return '%d of %d differ, first at frame %d (%s)' % (len(bad), len(names), min(bad)[0], min(bad)[1]), len(names)

def cmp_audio(A, B):
    fa, a = wav(os.path.join(A, 'audio.wav'))
    fb, b = wav(os.path.join(B, 'audio.wav'))
    if fa != fb: return 'format %s, expected %s' % (fb, fa)
    if a == b: return ''
    out = [] if len(a) == len(b) else ['%d stereo samples, expected %d' % (len(b) // 4, len(a) // 4)]
    first, count = diff_words(words_of(a), words_of(b))
    if count:
        l, r = struct.unpack_from('<hh', a, first * 4); m, s = struct.unpack_from('<hh', b, first * 4)
        out.append('%d samples differ, first is sample %d (%.3f s): %d,%d, expected %d,%d' % (count, first, first / 44100, m, s, l, r))
    return ', '.join(out)

def cmp_stats(A, B):
    def rows(d):
        with open(os.path.join(d, 'frames.csv')) as f: return [l.strip().split(',')[:7] for l in f]
    a, b = rows(A), rows(B)
    bad = [i for i in range(min(len(a), len(b))) if a[i] != b[i]]
    out = [] if len(a) == len(b) else ['%d rows, expected %d' % (len(b), len(a))]
    if bad:
        i = bad[0]
        out.append('%d rows differ, first at line %d: %s, expected %s' % (len(bad), i + 1, ','.join(b[i]), ','.join(a[i])))
    return ', '.join(out)

def compare(A, B):
    failed = False
    def item(name, fn):
        nonlocal failed
        try: msg = fn()
        except Exception as e: msg = str(e) or type(e).__name__
        if msg: failed = True
        print('  %-12s %s' % (name, 'DIFFERS: ' + msg if msg else 'ok'))
    item('screenshots', lambda: cmp_shots(A, B)[0])
    item('audio', lambda: cmp_audio(A, B))
    item('ram', lambda: cmp_words(read(os.path.join(A, 'ram.bin')), read(os.path.join(B, 'ram.bin')), 0))
    item('card', lambda: cmp_words(read(os.path.join(A, 'card.memc'))[8:], read(os.path.join(B, 'card.memc'))[8:], 0x30000000)
         or ('' if read(os.path.join(A, 'card.memc'))[:8] == read(os.path.join(B, 'card.memc'))[:8] else 'signature differs'))
    item('frame-stats', lambda: cmp_stats(A, B))
    return 1 if failed else 0

def main():
    cmd, args = sys.argv[1], sys.argv[2:]
    if cmd == 'input': print(script(args[0]))
    elif cmd == 'card':
        with open(args[0], 'wb') as f: f.write(b'V32-MEMC' + bytes(1 << 20))
    elif cmd == 'words':
        with open(args[0]) as f:
            a = array.array('I', (int(l) & 0xFFFFFFFF for l in f if l.strip().lstrip('-').isdigit()))
        if sys.byteorder == 'big': a.byteswap()
        with open(args[1], 'wb') as f: a.tofile(f)
    elif cmd == 'timed':
        t = time.time()
        status = subprocess.call(args[1:])
        with open(args[0], 'w') as f: f.write('%.2f\n' % (time.time() - t))
        sys.exit(status if status >= 0 else 128 - status)
    elif cmd == 'manifest':
        d = args[0]
        names = sorted(n for n in os.listdir(d) if n != 'manifest.sha256')
        with open(os.path.join(d, 'manifest.sha256'), 'w') as f:
            for n in names: f.write('%s  %s\n' % (hashlib.sha256(read(os.path.join(d, n))).hexdigest(), n))
    elif cmd == 'compare': sys.exit(compare(*args))
    else: sys.exit(__doc__)
main()
