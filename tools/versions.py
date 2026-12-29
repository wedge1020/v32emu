#!/usr/bin/env python3
"""versions.py NAME=FILE...: the versions of what goes into the IDE, as JSON: { "v32emu": "20261229-dev", ... }. FILE: the header in which a project has its version, a file VERSION, or a
pkg-config file. One that is not there, or has none, is left out. The IDE shows them (its version, below the files)."""
import json, re, sys
found = {}
for a in sys.argv[1:]:
    name, _, path = a.partition('=')
    try:
        with open(path, encoding='utf-8', errors='replace') as f: s = f.read()
    except OSError: continue
    m = re.search(r'^#\s*define\s+\w*VERSION\s+"([^"]+)"', s, re.M) or re.search(r'^Version:\s*(\S+)', s, re.M) or re.match(r'\s*(\d[\w.+-]*)\s*$', s)
    if m: found[name] = m[1]
print(json.dumps(found))
