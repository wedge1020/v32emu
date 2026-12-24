#!/usr/bin/env python3
"""checklinks.py: check the relative links and #anchors of the markdown files.

    python3 tools/checklinks.py [DIR_OR_FILE...]      (default: the whole repository)

A link to another file must name a file or directory that exists; a #fragment must match a
heading of the target as GitHub makes its id (lower case, punctuation dropped, spaces to
'-', '-1', '-2' for repeated headings) or an explicit <a id="..."> / <a name="...">.
GitHub matches the fragment case-sensitively against the lower-case id, so #JMP does not
reach the heading "JMP". http(s) and mailto links are not checked. Exit status 1 when a
link is broken.
"""
import os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LINK = re.compile(r'(?<!\!)\[(?:[^\[\]]|\[[^\]]*\])*\]\(([^)\s]+)(?:\s+"[^"]*")?\)|^\[[^\]]+\]:\s*(\S+)', re.M)
IMG = re.compile(r'!\[[^\]]*\]\(([^)\s]+)\)')
FENCE = re.compile(r'^(```|~~~)')

def slug(text):
    text = re.sub(r'<[^>]+>', '', text)                 # inline html
    text = re.sub(r'\[([^\]]*)\]\([^)]*\)', r'\1', text) # links -> their text
    text = text.strip().lower()
    text = re.sub(r'[^\w\- ]', '', text)                # GitHub keeps letters, digits, _ - and spaces
    return text.replace(' ', '-')

_cache = {}
def anchors(path):
    if path in _cache:
        return _cache[path]
    ids, seen = set(), {}
    infence = False
    for line in open(path, encoding='utf-8'):
        if FENCE.match(line.strip()):
            infence = not infence
            continue
        if infence:
            continue
        m = re.match(r'^(#{1,6})\s+(.*?)\s*#*\s*$', line)
        if m:
            s = slug(m.group(2))
            n = seen.get(s, 0)
            seen[s] = n + 1
            ids.add(s if n == 0 else '%s-%d' % (s, n))
        for a in re.findall(r'<a\s+(?:id|name)="([^"]+)"', line):
            ids.add(a)
    _cache[path] = ids
    return ids

def links(path):
    infence = False
    for no, line in enumerate(open(path, encoding='utf-8'), 1):
        if FENCE.match(line.strip()):
            infence = not infence
            continue
        if infence:
            continue
        line = re.sub(r'`[^`]*`', '', line)             # code spans hold no links
        for m in LINK.finditer(line):
            yield no, m.group(1) or m.group(2)
        for m in IMG.finditer(line):
            yield no, m.group(1)

def check(path):
    bad = 0
    for no, target in links(path):
        if re.match(r'^(https?:|mailto:)', target):
            continue
        file, _, frag = target.partition('#')
        dest = os.path.normpath(os.path.join(os.path.dirname(path), file)) if file else path
        if not os.path.exists(dest):
            print('%s:%d: no such file: %s' % (os.path.relpath(path, ROOT), no, target)); bad += 1; continue
        if frag and dest.endswith('.md') and frag not in anchors(dest):
            print('%s:%d: no anchor #%s in %s' % (os.path.relpath(path, ROOT), no, frag, os.path.relpath(dest, ROOT))); bad += 1
    return bad

def main(args):
    files = []
    for a in args or [ROOT]:
        if os.path.isdir(a):
            for d, sub, fs in os.walk(a):
                sub[:] = [x for x in sub if x not in ('build', 'v32sim', 'node_modules')]
                sub[:] = [s for s in sub if not s.startswith('.')]
                files += [os.path.join(d, f) for f in fs if f.endswith('.md')]
        else:
            files.append(a)
    bad = sum(check(os.path.abspath(f)) for f in sorted(files))
    print('%d markdown files, %d broken links' % (len(files), bad))
    return 1 if bad else 0

if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
