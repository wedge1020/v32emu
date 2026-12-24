#!/usr/bin/env python3
"""basicwords.py V32BASIC/docs/USAGE.md > words.json: what the IDE completes in BASIC, from V32BASIC's own reference."""
import json, re, sys
doc = open(sys.argv[1], encoding='utf-8').read().split('## Run-time errors')[0]
out, seen = [], set()
OTHER = set('NAME FILE IN OUT HI SOUTH BIOS CGA VGA PNG WAV RAM ROM CPU GPU SPU BALLS SHEET LASER INP DEF$ PROGRAM PATH SCORE BF FFFFFFFF QBASIC SEG OPT DEFDBL/ MB MF ML MN MS'.split())
def add(label, detail, info, kind):
    if label not in seen: seen.add(label); out.append({'label': label, 'detail': detail, 'info': info, 'type': kind})
plain = lambda s: s.replace('`', '').replace('**', '').strip()
# functions and statements with their arguments, where a table row or a list item says what they do
for call, info in re.findall(r'^(?:\| |- )`([^`]+)`(?: \| |: | )(.+)$', doc, re.M):
    m = re.match(r"([A-Z]{2,}\$?)(?=[ (]|$)\s*(.*)$", call)
    if m: add(m[1], m[2], plain(info.rstrip('|')), 'function')
code = re.sub(r"'(?!\$).*", '', '\n'.join(re.findall(r'```basic\n(.*?)```', doc, re.S)))           # without its comments
quoted = ' '.join(re.findall(r'`([^`\n]+)`', doc)) + ' ' + re.sub(r'"[^"\n]*"', ' ', code) + ' '
quoted += ' '.join(re.findall(r'^(?:Numbers|Strings|Screen and keys|Files|Arrays|Memory|Colours and textures|Sound and saves|Music): (.*?)(?=\n[A-Z\n])', doc, re.M | re.S))
for w in re.findall(r"(?<![\w$&.])[A-Z][A-Z0-9]+\$?(?![\w.])", quoted):
    if (w.isalpha() or w.endswith('$')) and w not in OTHER: add(w, '', '', 'keyword')
for w in ('$TITLE', '$VERSION', '$SAVEID', '$PADKEYS', '$INCLUDE', '$TONE'): add("'" + w, '', 'a note for the cartridge or the translator', 'keyword')
if len(out) < 120: sys.exit('basicwords.py: found too little in ' + sys.argv[1])
json.dump(out, sys.stdout, ensure_ascii=False)
