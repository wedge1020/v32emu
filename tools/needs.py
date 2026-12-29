#!/usr/bin/env python3
"""needs.py PROGRAM: the libraries that a program for Windows (.exe) or Linux needs beside it, one a line, whatever system this is. objdump and ldd each know only some."""
import struct, sys
with open(sys.argv[1] if len(sys.argv) > 1 else sys.exit(__doc__), 'rb') as f: b = f.read()
at = lambda form, o: struct.unpack_from('<' + form, b, o)
string = lambda o: b[o:b.index(b'\0', o)].decode('ascii', 'replace')
if b[:2] == b'MZ':
    pe, = at('I', 60)
    if b[pe:pe + 4] != b'PE\0\0' or at('H', pe + 24)[0] != 0x20B: sys.exit('needs.py: not a 64-bit program of Windows')
    sections, size = at('H', pe + 6)[0], at('H', pe + 20)[0]
    table = [at('IIII', pe + 24 + size + 40 * i + 8) for i in range(sections)]      # size, address, size and place in the file
    place = lambda a: next(raw + a - to for n, to, held, raw in table if to <= a < to + max(n, held))
    first, = at('I', pe + 24 + 120)
    d = place(first) if first else None
    while d and at('I', d + 12)[0]: print(string(place(at('I', d + 12)[0]))); d += 20
elif b[:6] in (b'\x7fELF\x02\x01', b'\x7fELF\x01\x01'):
    wide = b[4] == 2; pair, one = ('QQ', 16) if wide else ('II', 8)
    start, = at('Q', 32) if wide else at('I', 28); size, count = at('HH', 54 if wide else 42)
    parts = [(h[0], h[2], h[3], h[5]) if wide else (h[0], h[1], h[2], h[4]) for h in (at('IIQQQQ' if wide else 'IIIIII', start + size * i) for i in range(count))]       # kind, place in the file, address, size
    place = lambda a: next(o + a - v for kind, o, v, n in parts if kind == 1 and v <= a < v + n)
    entries = [at(pair, o + one * i) for kind, o, _, n in parts if kind == 2 for i in range(n // one)]
    names = next((place(v) for k, v in entries if k == 5), 0)
    for k, v in entries:
        if k == 0: break
        if k == 1: print(string(names + v))
else: sys.exit('needs.py: not a program of Windows or Linux')
