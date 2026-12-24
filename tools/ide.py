#!/usr/bin/env python3
"""ide.py TOOLS OUT: put the IDE together. TOOLS: v32cc.js/.wasm, v32as.js/.wasm, v32lua.js/.wasm, v32cs, v32cxx, v32basic, v32sound the same way, and sdk/ (make ide). OUT gets ide.js, ide.html and,
if embed.js is in OUT, v32ide.html, the whole IDE in one file."""
import base64, gzip, json, os, struct, subprocess, sys
tools, out = sys.argv[1:3]
here = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'ide')
def read(*p):
    with open(os.path.join(*p), 'rb') as f: return f.read()
def text(*p): return read(*p).decode()
lang = subprocess.run([sys.executable, '-I', os.path.join(here, '..', 'tools', 'lang.py'), 'js', 'ide'], stdout=subprocess.PIPE, check=True).stdout.decode()
def packed(b): return base64.b64encode(gzip.compress(b, 9, mtime=0)).decode()
names, blob = [], b''
for d, _, files in sorted(os.walk(os.path.join(tools, 'sdk'))):
    for f in sorted(files):
        data = read(d, f); names.append([os.path.relpath(os.path.join(d, f), os.path.join(tools, 'sdk')).replace(os.sep, '/'), len(data)]); blob += data
index = json.dumps(names).encode()
worker = 'const V32IDE_TOOLS = %s;\n' % json.dumps({'cxx': packed(read(tools, 'v32cxx.wasm')), 'bas': packed(read(tools, 'v32basic.wasm')), 'cs': packed(read(tools, 'v32cs.wasm')), 'sound': packed(read(tools, 'v32sound.wasm')), 'lua': packed(read(tools, 'v32lua.wasm')), 'cc': packed(read(tools, 'v32cc.wasm')), 'as': packed(read(tools, 'v32as.wasm')), 'sdk': packed(struct.pack('<I', len(index)) + index + blob)})
worker += text(tools, 'v32cc.js') + '\n' + text(tools, 'v32as.js') + '\n' + text(tools, 'v32lua.js') + '\n' + text(tools, 'v32cs.js') + '\n' + text(tools, 'v32cxx.js') + '\n' + text(tools, 'v32basic.js') + '\n' + text(tools, 'v32sound.js') + '\n' + lang + text(here, 'audio.js') + '\n' + text(here, 'build.js') + '\n' + text(here, 'worker.js')
js = '''/*! The IDE of v32emu. Copyright (c) 2026 Matthew Haas, BSD 3-clause license. Contains v32cc, v32as, v32lua, v32cs, v32c++ and V32BASIC with their headers and libraries, sound decoders by David
 * Reid (dr_libs) and Sean Barrett (stb_vorbis), both public domain,
 * and the console's headers from Vircon32's DevTools (Copyright 2021-2024 Carra, BSD 3-clause). */
%s
const V32IDE_CSS = %s;
const V32IDE_WORKER = %s;
%s
%s
%s
''' % (text(here, 'editor.js'), json.dumps(text(here, 'ide.css') + text(here, 'pixels.css') + text(here, 'tone.css') + text(here, 'wave.css')), json.dumps(worker), lang + text(here, 'build.js'), text(here, 'pixels.js') + '\n' + text(here, 'tone.js') + '\n' + text(here, 'wave.js') + '\n' + 'const V32IDE_SOUND = %s;\n' % json.dumps(packed(read(tools, 'v32sound.wasm'))) + text(tools, 'v32sound.js') + '\n' + text(here, 'audio.js') + '\n' + text(here, 'templates.js'), text(here, 'ide.js'))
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
if os.path.exists(os.path.join(tools, 'v32media.js')):
    media = '/*! MEDIAtoVIRCON, with parts of FFmpeg (ffmpeg.org, LGPL 2.1 or later; tools/ffmpeg-web.sh says which) */\nwindow.V32IDE_MEDIA = %s;\n' % json.dumps({'js': text(tools, 'v32media.js'), 'wasm': packed(read(tools, 'v32media.wasm'))})
    write('media.js', media)
write('ide.html', page % '<script src="ide.js"></script>')
if os.path.exists(os.path.join(out, 'embed.js')):
    safe = lambda s: s.replace('</script', '<\\/script').replace('<!--', '<\\!--')
    write('v32ide.html', page % ('<script>window.V32EMU_EMBED = %s;</script>\n<script>%s</script>' % (safe(json.dumps(text(out, 'embed.js'))), safe(media + js))))
