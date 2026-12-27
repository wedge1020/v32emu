#!/usr/bin/env python3
"""v32page.py: a web page that plays a cartridge with v32emu.

  v32page.py [CART.v32] [options] [-o PAGE.html]

By default everything goes into the one page: emulator, cartridge, card and BIOS. It works from disk and from any
web server. With --server the page is small: it uses the emulator of a server, and the cartridge beside the page.

  --server URL      folder of the server's embed.js, e.g. https://lab46.example.edu/v32emu (or /v32emu on the same server)
  --embed FILE      the embed.js to put into the page (default: beside this program, or in ../build/web or ../web)
  --js              with --server: the cartridge goes into CART.v32.js beside the page, so that it also works from disk
  --features LIST   only these of open,reload,restart,panel,random,trace,fullscreen,sound,card,devices,debugger,status,pad,language; or --features=-panel,-trace:
                    all but these. A page with a cartridge does not open others unless "open" is listed
  --bios FILE       a BIOS other than StubBios      --card FILE   the memory card to begin with
  --keyboard N      the keyboard is a v32io keyboard on gamepad N (1 to 4)      --mouse N   the same for the mouse
  --dev N=SPEC      v32dev channel N (0 to 3): storage:FILE[,bytes][,ro][,sector=N], serial:host (a terminal below the screen),
                    serial:echo. FILE goes where the cartridge goes. May be given for each channel
  --debug           the debugger's files (CART.vbin.debug, .asm.debug, .vbin.vars, .vbin.sym...) and sources beside the cartridge go with it
  --play            a Play button first, so that there is sound from the start: browsers allow it only after a click
  --picture FILE    a picture of the game, faded behind the Play button (gives --play too)
  --download WHAT   a Download button. WHAT: a file or an address, for instance the ordinary cartridge if CART is a compressed one (a file
                    is not put into the page: hand it out beside it); or `cart`: CART itself, as an ordinary cartridge
  --title TEXT      the page's title                --fixed-rng N the same random numbers in every run
  --lang LL         the page's language, en, es or fr (default: the visitor's), without a menu to change it
"""
import argparse, base64, html, os, re, sys
from urllib.parse import quote
P = argparse.ArgumentParser(usage=__doc__, add_help=True)
P.add_argument('cart', nargs='?')
P.add_argument('-o', '--output')
for o in 'server embed features bios card picture download title fixed-rng keyboard mouse lang'.split(): P.add_argument('--' + o)
P.add_argument('--dev', action='append', default=[])
P.add_argument('--play', action='store_true')
P.add_argument('--js', action='store_true')
P.add_argument('--debug', action='store_true')
A = P.parse_args()
here = os.path.dirname(os.path.abspath(__file__))
out = A.output or (os.path.splitext(os.path.basename(A.cart))[0] + '.html' if A.cart else 'v32emu.html')
folder = os.path.dirname(os.path.abspath(out))

def read(path):
    try:
        with open(path, 'rb') as f: return f.read()
    except OSError as e: sys.exit('v32page: %s: %s' % (path, e.strerror))

files, attributes = {}, {'whole': ''}
for kind, sign in (('cart', b'V32-CART'), ('bios', b'V32-BIOS'), ('card', b'V32-MEMC')):
    path = getattr(A, kind)
    if not path: continue
    data = read(path)
    if data[:8] != sign: sys.exit('v32page: %s is not a Vircon32 %s' % (path, {'cart': 'cartridge', 'bios': 'BIOS', 'card': 'memory card'}[kind]))
    # beside the page: named relative to it; inside the page: by its own name
    attributes[kind] = os.path.basename(path) if not A.server or A.js else os.path.relpath(path, folder).replace(os.sep, '/')
    files[attributes[kind]] = data
if A.picture:
    if not A.cart: sys.exit('v32page: --picture needs a cartridge')
    A.play = True
    attributes['picture'] = os.path.basename(A.picture) if not A.server or A.js else os.path.relpath(A.picture, folder).replace(os.sep, '/')
    files[attributes['picture']] = read(A.picture)
for port in ('keyboard', 'mouse'):
    if getattr(A, port): attributes[port] = getattr(A, port)
for dev in A.dev:
    m = re.fullmatch(r'([0-3])=((storage):(.*?)((?:,(?:bytes|ro|sector=\w+|create=\w+))*)|serial:.*)', dev)
    if not m: sys.exit('v32page: --dev wants N=storage:FILE[,options], N=serial:host or N=serial:echo, not ' + dev)
    spec = m[2]
    if m[3] and (os.path.exists(m[4]) or ',create=' not in m[5]):
        name = os.path.basename(m[4]) if not A.server or A.js else os.path.relpath(m[4], folder).replace(os.sep, '/')
        files[name] = read(m[4])
        spec = 'storage:' + name + m[5]
    attributes['dev-' + m[1]] = spec
if A.debug and A.cart:
    stem, names = os.path.splitext(A.cart)[0], []
    for d in (os.path.dirname(stem) or '.', os.path.join(os.path.dirname(stem) or '.', 'obj')):
        if not os.path.isdir(d): continue
        for f in sorted(os.listdir(d)):
            if not (f.startswith(os.path.basename(stem) + '.') and re.search(r'\.(debug|vars|sym)$', f) or re.search(r'\.(c|h|asm|lua)$', f)): continue
            path = os.path.join(d, f)
            name = f if not A.server or A.js else os.path.relpath(path, folder).replace(os.sep, '/')
            if name not in files: files[name] = read(path); names.append(name)
    attributes['debug'] = ','.join(names)
if A.download:
    if not A.cart: sys.exit('v32page: --download needs a cartridge')
    if A.download == 'cart': attributes['download'] = ''
    elif re.match(r'https?://', A.download): attributes['download'] = A.download
    else:
        if not os.path.exists(A.download): sys.exit('v32page: %s: No such file' % A.download)
        attributes['download'] = quote(os.path.relpath(A.download, folder).replace(os.sep, '/'))
if A.features is not None: attributes['features'] = A.features
if A.fixed_rng is not None: attributes['fixed-rng'] = A.fixed_rng
if A.play: attributes['play'] = ''
if A.title: attributes['title'] = A.title
if A.lang: attributes['lang'] = A.lang
if not A.cart: attributes.update({'options': '', 'storage': ''})

def script(names):
    return '(window.v32files = window.v32files || {});\n' + ''.join('window.v32files[%s] = "%s";\n' % (
        '"' + n.replace('\\', '\\\\').replace('"', '\\"').replace('<', '\\u003c') + '"', base64.b64encode(files[n]).decode()) for n in names)

if A.server:
    scripts = ''
    if A.js and files:
        name = (os.path.basename(A.cart) if A.cart else os.path.splitext(os.path.basename(out))[0]) + '.js'
        with open(os.path.join(folder, name), 'w') as f: f.write(script(files))
        scripts = '<script src="%s"></script>\n' % html.escape(name)
    scripts += '<script src="%s/embed.js"></script>\n' % html.escape(A.server.rstrip('/'))
else:
    embed = A.embed or next((p for p in (os.path.join(here, 'embed.js'), os.path.join(here, '..', 'build', 'web', 'embed.js'), os.path.join(here, '..', 'web', 'embed.js')) if os.path.exists(p)), None)
    if not embed: sys.exit('v32page: no embed.js found: name it with --embed, or use --server')
    scripts = ('<script>\n%s</script>\n' % script(files) if files else '') + '<script>\n%s</script>\n' % read(embed).decode().replace('</script', '<\\/script')
title = A.title or (os.path.splitext(os.path.basename(A.cart))[0] if A.cart else 'v32emu')
page = '''<!DOCTYPE html>
<html lang="%s">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>%s</title>
<style>body { margin: 0; background: #12181f; } .v32emu { min-height: 100vh; }</style>
</head>
<body>
<div data-v32emu%s><p style="margin:0;padding:35vh 16px 0;text-align:center;color:#8b98a5;font:15px/1.5 system-ui,sans-serif">Loading the emulator…</p></div>
%s</body>
</html>
''' % (html.escape(A.lang or 'en'), html.escape(title), ''.join(' data-%s' % k + ('="%s"' % html.escape(v) if v or k == 'storage' else '') for k, v in attributes.items()), scripts)
with open(out, 'w') as f: f.write(page)
print('wrote %s (%d KB)' % (out, len(page) // 1024))
