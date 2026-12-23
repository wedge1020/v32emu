#!/usr/bin/env python3
"""luawords.py V32LUA/doc/API.md > words.json: what the IDE completes in Lua, from the tables of v32lua's own reference."""
import json, re, sys
out, seen = [], set()
def add(label, detail, info, kind):
    if label not in seen: seen.add(label); out.append({'label': label, 'detail': detail, 'info': info, 'type': kind})
plain = lambda s: re.sub(r'\s*\[[^\]]*\]\([^)]*\)\.?', '', s).replace('**', '').replace('`', '').strip()
text = open(sys.argv[1], encoding='utf-8').read().split('## Quick reference', 1)[1].split('\n## ', 1)[0]
for row in text.split('\n'):
    cells = [c.replace('\0', '|').strip() for c in row.replace(chr(92) + '|', '\0').strip('|').split('|')]
    if len(cells) < 2 or '`' not in cells[0] or cells[0].startswith(':'): continue
    last = ''
    for call in re.findall(r'`([^`]+)`', cells[0]):
        m = re.match(r'([A-Za-z_][\w.]*)\s*(\(.*\))?$', call)
        if not m: continue
        name = m[1]
        if '.' not in name and last.startswith('ioports.'): name = last.rsplit('.', 1)[0] + '.' + name       # `ioports.gpu.minX`, `minY`
        last = name
        add(name, m[2] or '', plain(cells[-1]), 'function' if m[2] else 'property')
for lib, names in re.findall(r'^\| `(math|string|table)` \| `([^`]+)`', text, re.M):
    for n in names.split(): add(lib + '.' + n, '', lib, 'function')
for w in 'and break do else elseif end false for function goto if in local nil not or repeat return then true until while'.split(): add(w, '', '', 'keyword')
for h in 'title version texture sound tone tilemap include api int gc'.split(): add('--#' + h, '', 'a hint for the cartridge', 'keyword')
if len(out) < 100: sys.exit('luawords.py: found too little in ' + sys.argv[1])
json.dump(out, sys.stdout, ensure_ascii=False)
