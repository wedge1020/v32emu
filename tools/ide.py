#!/usr/bin/env python3
"""ide.py TOOLS OUT LANGUAGE... [without PART...] [library=ADDRESS] [server=ADDRESS] [versions=FILE]: put the IDE together. TOOLS: v32cc.js/.wasm, v32as.js/.wasm, v32lua.js/.wasm, v32csharp, v32cxx, v32basic, v32opt, v32sound the same
way, and sdk/ (make ide). LANGUAGE: c cpp cs bas lua asm, opt for the optimizer and pack for v32pack; only the tools these need go in. PART: pixels tiles tone wave (the editors), vi, reader (the
tutorials), bytes (the viewer of build products), es fr (the translations). OUT gets ide.js, ide.html and, if embed.js is in OUT, v32ide.html, the whole IDE in one file. Says what each part of ide.js weighs.
versions: what tools/versions.py wrote. library: what data-library is in ide.html. server: what data-server is where a page does not say."""
import base64, gzip, json, os, re, struct, subprocess, sys
tools, out = sys.argv[1:3]
rest = sys.argv[3:]
media_too = 'media' in rest
server = next((a[7:] for a in rest if a.startswith('server=')), '')
versions = next((json.load(open(a[9:])) for a in rest if a.startswith('versions=')), {})
library = next((a[8:] for a in rest if a.startswith('library=')), '')
without = rest[rest.index('without') + 1:] if 'without' in rest else []
without = [a for a in without if a != 'media' and not a.startswith(('library=', 'server=', 'versions='))]
PARTS = {'pixels': 'texture editor', 'tiles': 'tile map editor', 'tone': 'music editor', 'wave': 'sound editor', 'vi': 'vi keys', 'reader': 'tutorial reader', 'bytes': 'viewer of build products', 'es': 'Spanish', 'fr': 'French'}
for a in without:
    if a not in PARTS: sys.exit('make ide: WITHOUT=%s: what can be left out is %s (languages: LANGS=, the optimizer: V32OPT=)' % (a, ' '.join(PARTS)))
langs = [a for a in (rest[:rest.index('without')] if 'without' in rest else rest) if a != 'media' and not a.startswith(('library=', 'server=', 'versions='))] or ['c', 'cpp', 'cs', 'bas', 'lua', 'asm', 'opt', 'pack']
for l in langs:
    if l not in ('c', 'cpp', 'cs', 'bas', 'lua', 'asm', 'opt', 'pack'): sys.exit('make ide: LANGS=%s: the languages are c cpp cs bas lua asm' % l)
# tool -> its files' name, the function that Emscripten made, the languages that need it, and its part of sdk/
all_tools = {'cc': ('v32cc', 'V32CC', 'c cpp cs bas', ('include', 'lib')), 'as': ('v32as', 'V32AS', 'c cpp cs bas lua asm', ('aslib',)), 'lua': ('v32lua', 'V32LUA', 'lua', ('lua',)),
             'cs': ('v32csharp', 'V32CSHARP', 'cs', ('cs',)), 'cxx': ('v32cxx', 'V32CXX', 'cpp', ('cxx',)), 'bas': ('v32basic', 'V32BASIC', 'bas', ('basic',)), 'opt': ('v32opt', 'V32OPT', 'opt', ()), 'pack': ('v32pack', 'V32PACK', 'pack', ())}
mine = {k: t for k, t in all_tools.items() if set(t[2].split()) & set(langs)}
parts = {p for t in mine.values() for p in t[3]}
here = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'ide')
def read(*p):
    with open(os.path.join(*p), 'rb') as f: return f.read()
def text(*p): return read(*p).decode()
has = [p for p in PARTS if p not in without]
sizes = {}
def part(label, s):                                    # what goes into ide.js, noted for the table
    sizes[label] = sizes.get(label, 0) + len(s.encode()); return s
def languages(*l): return subprocess.run([sys.executable, '-I', os.path.join(here, '..', 'tools', 'lang.py'), 'js', 'ide', *l], stdout=subprocess.PIPE, check=True).stdout.decode()
lang = languages(*[l for l in ('en', 'es', 'fr') if l not in without])
def packed(b): return base64.b64encode(gzip.compress(b, 9, mtime=0)).decode()
names, blob = [], b''
for d, _, files in sorted(os.walk(os.path.join(tools, 'sdk'))):
    if os.path.relpath(d, os.path.join(tools, 'sdk')).split(os.sep)[0] not in parts: continue
    for f in sorted(files):
        data = read(d, f); names.append([os.path.relpath(os.path.join(d, f), os.path.join(tools, 'sdk')).replace(os.sep, '/'), len(data)]); blob += data
index = json.dumps(names).encode()
label = {'cc': 'C: v32cc', 'as': 'assembly: v32as', 'lua': 'Lua: v32lua', 'cs': 'C#: v32csharp', 'cxx': 'C++: v32c++', 'bas': 'BASIC: V32BASIC', 'opt': 'optimizer: v32opt', 'pack': 'compressed cartridges: v32pack'}
for k, t in mine.items(): label.setdefault(k, t[0])      # a tool that somebody added
if 'pack' in mine:                                       # which libvorbis is in it, if one is
    v = re.search(rb'Xiph\.Org libVorbis I (\d+)', read(tools, 'v32pack.wasm'))
    if v: versions['libvorbis'] = v[1].decode()
packs = {k: packed(read(tools, t[0] + '.wasm')) for k, t in mine.items()}
sound = packed(read(tools, 'v32sound.wasm')); sdk = packed(struct.pack('<I', len(index)) + index + blob)
# the page needs the sound module only for the editors; the worker always, and gets the page's: once in the file is enough
worker = 'const V32IDE_TOOLS = %s;\n' % json.dumps({**packs, 'sound': '@SOUND@', 'sdk': sdk})
worker += '\n'.join([text(tools, t[0] + '.js') for t in mine.values()] + ['const V32IDE_MAKE = { %s };' % ', '.join('%s: %s' % (k, t[1]) for k, t in mine.items()), text(tools, 'v32sound.js')])
worker += '\n' + lang + '\n'.join(text(here, f) for f in ('audio.js', 'tmx.js', 'build.js', 'worker.js'))
quoted = lambda s: len(json.dumps(s).encode())
for k, t in mine.items(): sizes[label[k]] = quoted(packs[k]) + quoted(text(tools, t[0] + '.js'))
part('sound: decoders and V32SYNTH', sound); sizes['sound: decoders and V32SYNTH'] += quoted(text(tools, 'v32sound.js')) + quoted(text(here, 'audio.js'))
owner = {p: k for k, t in mine.items() for p in t[3]}; alone = {}
at = 0
for n, size in names:
    k = owner[n.split('/')[0]]; alone[k] = alone.get(k, b'') + blob[at:at + size]; at += size
alone = {k: len(packed(b)) for k, b in alone.items()}
for k, n in alone.items(): sizes[label[k]] += round(len(sdk) * n / sum(alone.values()))
own = {'pixels': ('pixels.js', 'pixels.css'), 'tiles': ('tiles.js', 'tiles.css'), 'tone': ('tone.js', 'tone.css'), 'wave': ('wave.js', 'wave.css'), 'vi': ('vi.js',), 'reader': ('markdown.js', 'reader.js', 'reader.css'), 'bytes': ('bytes.js', 'bytes.css')}
css, scripts = [part('the page itself', text(here, 'ide.css'))], [part('the page itself', text(here, 'panes.js'))]
for p, files in own.items():
    # the tile map and sound editors look like the texture and music editors, whose style sheets they use
    for f in files:
        if p in has or (f, True) in (('pixels.css', 'tiles' in has), ('tone.css', 'wave' in has)): (css if f.endswith('.css') else scripts).append(part(PARTS[p], text(here, f)))
if 'tone' in has or 'wave' in has or 'bytes' in has: scripts += [part('sound: decoders and V32SYNTH', s) for s in (text(tools, 'v32sound.js'), text(here, 'audio.js'))]
sizes['Spanish'] = sizes['French'] = 0
for l, n in (('es', 'Spanish'), ('fr', 'French')):
    if l in has: s = languages(l); s = s[s.rindex('V32LANG.add('):]; sizes[n] = len(s.encode()) + quoted(s)
shell = [part('the page itself', text(here, f)) for f in ('tmx.js', 'build.js', 'templates.js', 'local.js', 'store.js', 'ide.js')]
sizes['the page itself'] += sum(quoted(text(here, f)) for f in ('tmx.js', 'build.js', 'worker.js'))
js = '''/*! The IDE of v32emu. Copyright (c) 2026 Matthew Haas, BSD 3-clause license. Contains %s with their headers and libraries, sound decoders by David
 * Reid (dr_libs) and Sean Barrett (stb_vorbis), both public domain,
 * %sand the console's headers from Vircon32's DevTools (Copyright 2021-2024 Carra, BSD 3-clause). */
%s
const V32IDE_CSS = %s;
const V32IDE_HAS = %s, V32IDE_PARTS = %s, V32IDE_SOUND = %s, V32IDE_SERVER = %s, V32IDE_VERSIONS = %s;
const V32IDE_WORKER = %s.replace('@SOUND@', V32IDE_SOUND);
%s
%s
''' % (', '.join({'v32cxx': 'v32c++', 'v32basic': 'V32BASIC'}.get(t[0], t[0]) for t in mine.values()), 'libogg and libvorbis (Copyright (c) 2002-2020 Xiph.org Foundation, BSD 3-clause), ' if 'libvorbis' in versions else '', part('text editor: CodeMirror', text(here, 'editor.js')), json.dumps(''.join(css)), json.dumps(langs), json.dumps(has), json.dumps(sound), json.dumps(server), json.dumps(versions),
       json.dumps(worker), lang + '\n'.join(shell[:2] + scripts + shell[2:5]), shell[5])
page = '''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>v32 IDE</title>
<style>body { margin: 0; background: #12181f; }</style>
</head>
<body>
<div data-v32ide@LIBRARY@><p style="margin:0;padding:35vh 16px 0;text-align:center;color:#8b98a5;font:15px/1.5 system-ui,sans-serif">Loading the IDE…</p></div>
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
page = page.replace('@LIBRARY@', ' data-library="%s"' % library.replace('&', '&amp;').replace('"', '&quot;') if library else '').replace('%', '%%').replace('%%s', '%s')
write('ide.html', page % '<script src="ide.js"></script>')
if os.path.exists(os.path.join(out, 'embed.js')):
    safe = lambda s: s.replace('</script', '<\\/script').replace('<!--', '<\\!--')
    write('v32ide.html', page % ('<script>window.V32EMU_EMBED = %s;</script>\n<script>%s</script>' % (safe(json.dumps(text(out, 'embed.js'))), safe(media + js))))
total = sum(sizes.values())
print('\nide.js, in KB:')
for n, size in sorted(sizes.items(), key=lambda x: -x[1]):
    if size: print('%8.0f  %s' % (size / 1024, n))
print('%8.0f  as a server sends it, with gzip' % (len(gzip.compress(js.encode(), 9)) / 1024))
if without: print('left out: ' + ', '.join(PARTS[p] for p in without))
