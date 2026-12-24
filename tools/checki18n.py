#!/usr/bin/env python3
"""Check that the Spanish and French translations keep pace with the English pages.

    python3 -I tools/checki18n.py            (make check runs it after checklinks.py)

Every English page NAME.md has a Spanish NAME.es.md and a French NAME.fr.md beside it.  For each
page, in all three languages, this checks:
  - the first line is the language switcher, with the page's own language in bold and links to the
    other two:  **English** | [Español](NAME.es.md) | [Français](NAME.fr.md)
  - the translation has the same headings, level by level, and the same number of code blocks as
    the English page (a heading or code block added in one language only is the usual sign that a
    change was not carried over);
  - no translation is left without its English page.
It prints one line per problem and exits 1 if there is any.  Links and #anchors are checked by
checklinks.py, which covers the translations as well.
"""
import os
import re
import sys

LANGS = [('en', 'English'), ('es', 'Español'), ('fr', 'Français')]
SKIP_FILES = {'CHANGES.md'}
SKIP_DIRS = {'build', 'v32sim', '.git', '.github', 'obj', 'bin', '__pycache__', 'node_modules'}
TRANSLATED = re.compile(r'\.(es|fr)\.md$')
FENCE = re.compile(r'^ {0,3}(`{3,}|~{3,})')
HEADING = re.compile(r'^ {0,3}(#{1,6})\s')


def page(base, lang):
    return base + '.md' if lang == 'en' else base + '.' + lang + '.md'


def switcher(base, cur):
    name = os.path.basename(base)
    parts = []
    for lang, label in LANGS:
        parts.append('**%s**' % label if lang == cur else '[%s](%s)' % (label, page(name, lang)))
    return ' | '.join(parts)


def shape(path):
    """The heading levels (in order) and the number of fenced code blocks of a page."""
    levels, blocks, fence = [], 0, None
    with open(path, encoding='utf-8') as f:
        for line in f:
            m = FENCE.match(line)
            if fence is None:
                if m:
                    fence, blocks = m.group(1), blocks + 1
                    continue
                h = HEADING.match(line)
                if h:
                    levels.append(len(h.group(1)))
            elif m and m.group(1)[0] == fence[0] and len(m.group(1)) >= len(fence) \
                    and not line.strip().strip(fence[0]):
                fence = None
    return levels, blocks


def main():
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    problems, pages = [], 0
    for d, dirs, files in os.walk(root):
        dirs[:] = sorted(x for x in dirs if x not in SKIP_DIRS)
        names = set(files)
        for f in sorted(files):
            if not f.endswith('.md') or f in SKIP_FILES:
                continue
            rel = os.path.relpath(os.path.join(d, f), root)
            m = TRANSLATED.search(f)
            if m:
                if f[:m.start()] + '.md' not in names:
                    problems.append('%s: no English page %s.md beside it' % (rel, f[:m.start()]))
                continue
            pages += 1
            base = os.path.join(d, f[:-3])
            en_shape = None
            for lang, _ in LANGS:
                p = page(base, lang)
                prel = os.path.relpath(p, root)
                if not os.path.exists(p):
                    problems.append('%s: missing (the translation of %s)' % (prel, rel))
                    continue
                with open(p, encoding='utf-8') as fh:
                    first = fh.readline().rstrip('\n')
                want = switcher(base, lang)
                if first != want:
                    problems.append('%s:1: language switcher should read: %s' % (prel, want))
                s = shape(p)
                if lang == 'en':
                    en_shape = s
                    continue
                if s[0] != en_shape[0]:
                    n = next((i for i, (a, b) in enumerate(zip(s[0], en_shape[0])) if a != b),
                             min(len(s[0]), len(en_shape[0])))
                    problems.append('%s: headings differ from %s from heading %d on (%d here, %d in English)'
                                    % (prel, rel, n + 1, len(s[0]), len(en_shape[0])))
                if s[1] != en_shape[1]:
                    problems.append('%s: %d code blocks, %s has %d' % (prel, s[1], rel, en_shape[1]))
    for p in problems:
        print(p)
    print('%d pages x %d languages, %d translation problem%s'
          % (pages, len(LANGS), len(problems), '' if len(problems) == 1 else 's'))
    return 1 if problems else 0


if __name__ == '__main__':
    sys.exit(main())
