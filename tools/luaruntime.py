#!/usr/bin/env python3
"""luaruntime.py V32LUA/src/runtime_embed.S > runtime_embed.c: the runtime that v32lua carries, for a compiler that has no .incbin
(WebAssembly): the same symbols, with #embed."""
import re, sys
s = open(sys.argv[1]).read()
units = list(dict.fromkeys(re.findall(r'^\s*(runtime_\w+)_start:\s*\n(?:#endif\s*\n)?\s*\.incbin\s+"([^"]+)"', re.sub(r'#ifdef __APPLE__.*?#else', '', s, flags=re.S), re.M)))
if not units: sys.exit('luaruntime.py: found nothing in ' + sys.argv[1])
for name, path in units: print('const char %s_start[] = {\n#embed "%s"\n, 0 };' % (name, path))
