#!/usr/bin/env python3
"""ide.py TOOLS OUT LANGUAGE...: put the IDE together. TOOLS: v32cc.js/.wasm, v32as.js/.wasm, v32lua.js/.wasm, v32cs, v32cxx, v32basic, v32opt, v32sound the same way, and sdk/
(make ide). LANGUAGE: c cpp cs bas lua asm, and opt for the optimizer; only the tools these need go in. OUT gets ide.js, ide.html and,
if embed.js is in OUT, v32ide.html, the whole IDE in one file."""
import base64, gzip, json, os, struct, subprocess, sys
tools, out = sys.argv[1:3]
media_too = 'media' in sys.argv
langs = [a for a in sys.argv[3:] if a != 'media'] or ['c', 'cpp', 'cs', 'bas', 'lua', 'asm', 'opt']
for l in langs:
    if l not in ('c', 'cpp', 'cs', 'bas', 'lua', 'asm', 'opt'): sys.exit('make ide: LANGS=%s: the languages are c cpp cs bas lua asm' % l)
# tool -> its files' name, the function that Emscripten made, the languages that need it, and its part of sdk/
all_tools = {'cc': ('v32cc', 'V32CC', 'c cpp cs bas', ('include', 'lib')), 'as': ('v32as', 'V32AS', 'c cpp cs bas lua asm', ('aslib',)), 'lua': ('v32lua', 'V32LUA', 'lua', ('lua',)),
             'cs': ('v32cs', 'V32CS', 'cs', ('cs',)), 'cxx': ('v32cxx', 'V32CXX', 'cpp', ('cxx',)), 'bas': ('v32basic', 'V32BASIC', 'bas', ('basic',)), 'opt': ('v32opt', 'V32OPT', 'opt', ())}
mine = {k: t for k, t in all_tools.items() if set(t[2].split()) & set(langs)}
parts = {p for t in mine.values() for p in t[3]}
here = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'ide')
def read(*p):
    with open(os.path.join(*p), 'rb') as f: return f.read()
def text(*p): return read(*p).decode()
lang = subprocess.run([sys.executable, '-I', os.path.join(here, '..', 'tools', 'lang.py'), 'js', 'ide'], stdout=subprocess.PIPE, check=True).stdout.decode()
def packed(b): return base64.b64encode(gzip.compress(b, 9, mtime=0)).decode()
names, blob = [], b''
for d, _, files in sorted(os.walk(os.path.join(tools, 'sdk'))):
    if os.path.relpath(d, os.path.join(tools, 'sdk')).split(os.sep)[0] not in parts: continue
    for f in sorted(files):
        data = read(d, f); names.append([os.path.relpath(os.path.join(d, f), os.path.join(tools, 'sdk')).replace(os.sep, '/'), len(data)]); blob += data
index = json.dumps(names).encode()
packs = {k: packed(read(tools, t[0] + '.wasm')) for k, t in mine.items()}
worker = 'const V32IDE_TOOLS = %s;\n' % json.dumps({**packs, 'sound': packed(read(tools, 'v32sound.wasm')), 'sdk': packed(struct.pack('<I', len(index)) + index + blob)})
worker += '\n'.join([text(tools, t[0] + '.js') for t in mine.values()] + ['const V32IDE_MAKE = { %s };' % ', '.join('%s: %s' % (k, t[1]) for k, t in mine.items()), text(tools, 'v32sound.js')])
worker += '\n' + lang + '\n'.join(text(here, f) for f in ('audio.js', 'tmx.js', 'build.js', 'worker.js'))
js = '''/*! The IDE of v32emu. Copyright (c) 2026 Matthew Haas, BSD 3-clause license. Contains %s with their headers and libraries, sound decoders by David
 * Reid (dr_libs) and Sean Barrett (stb_vorbis), both public domain,
 * and the console's headers from Vircon32's DevTools (Copyright 2021-2024 Carra, BSD 3-clause). */
%s
const V32IDE_CSS = %s;
const V32IDE_WORKER = %s;
%s
%s
%s
''' % (', '.join({'v32cxx': 'v32c++', 'v32basic': 'V32BASIC'}.get(t[0], t[0]) for t in mine.values()), text(here, 'editor.js'), json.dumps(''.join(text(here, f) for f in ('ide.css', 'pixels.css', 'tiles.css', 'tone.css', 'wave.css'))), json.dumps(worker),
       lang + text(here, 'tmx.js') + '\n' + text(here, 'build.js'), '\n'.join([text(here, 'panes.js'), text(here, 'pixels.js'), text(here, 'tiles.js'), text(here, 'tone.js'), text(here, 'wave.js'),
       'const V32IDE_HAS = %s;' % json.dumps(langs), 'const V32IDE_SOUND = %s;' % json.dumps(packed(read(tools, 'v32sound.wasm'))), text(tools, 'v32sound.js'), text(here, 'audio.js'), text(here, 'templates.js')]), text(here, 'ide.js'))
page = '''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>v32 IDE</title>
<style>body { margin: 0; background: #12181f; }</style>
</head>
<body>
<div data-v32ide><p style="margin:0;padding:35vh 16px 0;text-align:center;color:#8b98a5;font:15px/1.5 system-ui,sans-serif">Loading the IDE…</p></div>
%s
</body>
</html>
'''
def write(name, s):
    with open(os.path.join(out, name), 'w') as f: f.write(s)
    print('%s: %d KB' % (name, len(s) // 1024))
js = subprocess.run([sys.executable, '-I', os.path.join(here, '..', 'tools', 'lang.py'), 'ascii'], input=js.encode(), stdout=subprocess.PIPE, check=True).stdout.decode()
write('ide.js', js)
media = ''
if media_too:
    media = '/*! MEDIAtoVIRCON, with parts of FFmpeg (ffmpeg.org, LGPL 2.1 or later; tools/ffmpeg-web.sh says which) */\nwindow.V32IDE_MEDIA = %s;\n' % json.dumps({'js': text(tools, 'v32media.js'), 'wasm': packed(read(tools, 'v32media.wasm'))})
    write('media.js', media)
write('ide.html', page % '<script src="ide.js"></script>')
if os.path.exists(os.path.join(out, 'embed.js')):
    safe = lambda s: s.replace('</script', '<\\/script').replace('<!--', '<\\!--')
    write('v32ide.html', page % ('<script>window.V32EMU_EMBED = %s;</script>\n<script>%s</script>' % (safe(json.dumps(text(out, 'embed.js'))), safe(media + js))))
