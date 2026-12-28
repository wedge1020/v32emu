#!/usr/bin/env python3
"""lang.py: the translations of the pages and of the desktop program.

  lang.py js page|ide [LL...] lang.js and the tables of that script (of these languages; without: all), as JavaScript (for embed.js and ide.js)
  lang.py ascii              standard input with \\uXXXX for every letter that is not ASCII: a page that does not say its charset shows it all the same
  lang.py check [-v]         every text in tr('...'), many(n, '...', '...') and T("...") has its Spanish, French..., with the same {0} or %s in it,
                             and no translation is left over. -v lists what is missing as JSON to fill in
"""
import glob, json, os, re, sys
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
NAMES = {'es': 'Español', 'fr': 'Français'}
SOURCES = {'page': ['web/page.js'], 'ide': ['ide/ide.js', 'ide/build.js', 'ide/worker.js', 'ide/tmx.js', 'ide/panes.js', 'ide/reader.js', 'ide/pixels.js', 'ide/tiles.js', 'ide/tone.js', 'ide/wave.js', 'ide/audio.js', 'ide/templates.js', 'ide/local.js', 'ide/store.js', 'ide/bytes.js']}
STRING = r"'((?:[^'\\\n]|\\.)*)'|\"((?:[^\"\\\n]|\\.)*)\"|`((?:[^`\\]|\\.)*)`"
CALL = re.compile(r'\btr\(\s*(?:' + STRING + ')')
MANY = re.compile(r'\bmany\(([^\'"`]*?),\s*(?:' + STRING + r')\s*,\s*(?:' + STRING + ')')
def path(*p): return os.path.join(ROOT, *p)
def text(p):
    with open(p, encoding='utf-8') as f: return f.read()
def plain(s):                                           # what JavaScript makes of the text between the quotes
    return re.sub(r'\\(u([0-9a-fA-F]{4})|x([0-9a-fA-F]{2})|\n|.)', lambda m: chr(int(m[2] or m[3], 16)) if m[2] or m[3] else {'n': '\n', 't': '\t', '\n': ''}.get(m[1], m[1]), s, flags=re.S)
def ascii_only(s): return re.sub(r'[^\x00-\x7f]', lambda m: ''.join('\\u%02x%02x' % (b[0], b[1]) for b in [m[0].encode('utf-16-be')[i:i + 2] for i in range(0, len(m[0].encode('utf-16-be')), 2)]), s)
def table(part, lang):
    p = path('lang', '%s.%s.json' % (part, lang))
    return json.loads(text(p)) if os.path.exists(p) else {}
def languages(): return sorted({os.path.basename(p).split('.')[1] for p in glob.glob(path('lang', '*.*.json'))})
def texts(part):
    found = {}
    for f in SOURCES[part]:
        s = text(path(f))
        for m in CALL.finditer(s):
            t = next(x for x in m.groups() if x is not None)
            if '${' in t and m[3] is not None: sys.exit('%s: tr() with ${} in it can have no translation: use {0}: %s' % (f, t[:80]))
            found.setdefault(plain(t), f)
        for m in MANY.finditer(s):
            for t in (next((x for x in m.groups()[1:4] if x is not None), None), next((x for x in m.groups()[4:7] if x is not None), None)): found.setdefault(plain(t), f)
    return found
def host():                                             # host/lang.c: { "English", "es", "fr" }, ...; used as T("English")
    rows, p = {}, path('host', 'lang.c')
    if not os.path.exists(p): return {}, {}
    lit = r'((?:"(?:[^"\\]|\\.)*"\s*)+)'
    join = lambda s: ''.join(re.findall(r'"((?:[^"\\]|\\.)*)"', s))
    for m in re.finditer(r'\{\s*' + lit + r',\s*' + lit + r',\s*' + lit + r'\}', text(p)): rows[join(m[1])] = [join(m[2]), join(m[3])]
    used = {}
    for f in glob.glob(path('host', '*.c')):
        for m in re.finditer(r'\bT_?\(\s*' + lit + r'\)', text(f)): used.setdefault(join(m[1]), os.path.basename(f))
    return used, rows
def check(verbose):
    bad = 0
    def say(t):
        nonlocal bad; bad += 1; print(t)
    for part in SOURCES:
        want = texts(part)
        for lang in languages():
            have = table(part, lang); missing = {t: '' for t in want if not have.get(t)}
            if missing: say('%s.%s.json: %d of %d texts have no translation' % (part, lang, len(missing), len(want)))
            if missing and verbose: print(json.dumps(missing, ensure_ascii=False, indent=1))
            for t, v in have.items():
                if t not in want: say('%s.%s.json: not in the program any more: %s' % (part, lang, t[:100]))
                elif v and sorted(set(re.findall(r'\{\d\}', t))) != sorted(set(re.findall(r'\{\d\}', v))): say('%s.%s.json: other {0} in: %s' % (part, lang, t[:100]))
                elif v and sorted(re.findall(r'</?\w+', t)) != sorted(re.findall(r'</?\w+', v)): say('%s.%s.json: other HTML in: %s' % (part, lang, t[:100]))
    used, rows = host()
    for t in used:
        if t not in rows: say('host/lang.c: no translation of: %s (%s)' % (t[:100], used[t]))
    formats = lambda s: re.findall(r'%[-+ #0-9.*]*(?:ll|l|z)?[a-zA-Z%]', s)
    for t, vs in rows.items():
        if t not in used: say('host/lang.c: not in the program any more: %s' % t[:100])
        for v in vs:
            if formats(t) != formats(v): say('host/lang.c: other %%s in: %s' % v[:100])
    if not bad: print('translations: %s complete' % ', '.join(languages()))
    return 1 if bad else 0
if __name__ == '__main__':
    if len(sys.argv) > 2 and sys.argv[1] == 'js':
        print(text(path('lang', 'lang.js')).replace("if (typeof module !== 'undefined') module.exports = globalThis.V32LANG;\n", ''), end='')
        for l in [l for l in languages() if len(sys.argv) < 4 or l in sys.argv[3:]]: print('V32LANG.add(%s, %s, %s);' % (json.dumps(l), json.dumps(NAMES.get(l, l), ensure_ascii=False), json.dumps({k: v for k, v in table(sys.argv[2], l).items() if v}, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')))
    elif sys.argv[1:] == ['ascii']: sys.stdout.write(ascii_only(sys.stdin.buffer.read().decode('utf-8')))
    elif len(sys.argv) > 1 and sys.argv[1] == 'check': sys.exit(check('-v' in sys.argv))
    else: sys.exit(__doc__)
