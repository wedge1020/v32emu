#!/usr/bin/env python3
"""pack_page.py WEB_DIR [PICTURES_DIR]: compressed cartridges from the IDE (Options, Advanced; Get .v32z; Run), the plus on the play screen, and the list of versions, in Chromium
(needs playwright). WEB_DIR: build/web (make web ide)."""
import array, functools, http.server, io, math, os, random, re, struct, sys, tempfile, threading, wave
from playwright.sync_api import sync_playwright
web = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else 'build/web'); pictures = sys.argv[2] if len(sys.argv) > 2 else None
failures = 0
def check(what, ok, detail=''):
    global failures
    failures += not ok
    print('%-6s%s%s' % ('ok' if ok else 'FAIL', what, '' if ok else ': %r' % (detail,)))
site = tempfile.mkdtemp(prefix='pack-')
for f in ('ide.js', 'embed.js'): os.symlink(os.path.join(web, f), os.path.join(site, f))
def page_with(name, inside): open(os.path.join(site, name), 'w').write('<!doctype html><meta charset="utf-8"><body style="margin:0">' + inside)
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=site)); threading.Thread(target=server.serve_forever, daemon=True).start()
at = 'http://127.0.0.1:%d/' % server.server_port
random.seed(1); tune = array.array('h')
for i in range(44100 * 6): tune.extend([int(9000 * math.sin(i * .03) + 5000 * math.sin(i * .071) + random.gauss(0, 60)), int(8000 * math.sin(i * .031))])
b = io.BytesIO(); w = wave.open(b, 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(44100); w.writeframes(tune.tobytes()); w.close()
MAIN = '#title "Pack me"\n#sound TUNE "tune.wav"\n#include "audio.h"\n#include "time.h"\nvoid main( void ) { play_sound( TUNE ); while( true ) end_frame(); }\n'
with sync_playwright() as pw:
    chromium = pw.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required']); context = chromium.new_context(viewport={'width': 1440, 'height': 900}, accept_downloads=True)
    def visit(name, ready):
        p = context.new_page(); p.on('pageerror', lambda e: check('no page errors', False, str(e))); p.goto(at + name); p.wait_for_function(ready, timeout=60000); return p
    page_with('ide.html', '<div data-v32ide></div><script src="ide.js"></script>')
    p = visit('ide.html', 'window.v32ide'); ide = lambda k: p.locator('.v32ide [data-id="%s"]' % k).first
    shot = lambda n: pictures and p.screenshot(path=os.path.join(pictures, n + '.png'))
    ide('new').click(); p.locator('dialog [name=name]').fill('packme'); p.locator('dialog [value=""]').first.check(); p.locator('dialog button[value=yes]').click(); p.wait_for_function("Object.keys(v32ide.files()).length === 0")
    ide('pick').set_input_files([{'name': 'tune.wav', 'mimeType': 'audio/wav', 'buffer': b.getvalue()}, {'name': 'main.c', 'mimeType': 'text/plain', 'buffer': MAIN.encode()}]); p.wait_for_function("Object.keys(v32ide.files()).length === 2")

    # the versions
    version = re.search(r'VERSION "([^"]+)"', open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'host', 'version.h')).read())[1]
    check('the version is on the screen', ide('about').inner_text() == 'v32emu ' + version, ide('about').inner_text())
    ide('about').click(); p.wait_for_selector('dialog .versions'); rows = dict(r.split('\t')[:2] for r in p.locator('dialog .versions').inner_text().split('\n')); shot('about')
    check('and those of the parts', rows.get('v32emu') == version and all(re.match(r'20\d{6}-', rows.get(k, '')) for k in ('v32sim', 'v32cc', 'v32as', 'v32c++', 'v32csharp', 'V32BASIC', 'v32lua', 'v32opt', 'v32pack')), rows); p.locator('dialog button[value=no]').click()
    vorbis = 'libvorbis' in rows

    def options(**want):
        ide('options').click(); d = p.locator('dialog details')
        if d.get_attribute('open') is None: d.locator('summary').click()
        if 'pack' in want: p.locator('dialog [name=pack]').select_option(want.pop('pack'))
        for k, v in want.items(): e = p.locator('dialog [name=%s]' % k); e.set_checked(v) if isinstance(v, bool) else e.fill(v)
        shown = [n for n in ('packq', 'packleast', 'packfrom', 'packrun') if p.locator('dialog [name=%s]' % n).is_visible()]; shot('pack-options'); p.locator('dialog button[value=yes]').click(); p.wait_for_timeout(200); return shown
    result = lambda: p.evaluate("document.querySelector('.v32ide [data-id=result]').textContent")
    def got(button):
        with p.expect_download(timeout=120000) as d: ide(button).click()
        return d.value.suggested_filename, open(d.value.path(), 'rb').read()
    ide('build').click(); p.wait_for_function("v32ide.result() && v32ide.result().ok", timeout=60000); check('without it: no button', not ide('romz').is_visible())
    name, plain = got('rom')
    check('lossless: nothing else to choose', options(pack='lossless') == ['packrun']); check('the button is there', ide('romz').is_visible() and ide('romz').is_enabled())
    name, z = got('romz'); check('lossless', name == 'packme.v32z' and z[:8] == b'V32-CART' and z[12] == 1 and z[120:124] == b'PCK2' and len(z) < .8 * len(plain), (name, len(z), len(plain))); check('it says how much', 'instead of' in result(), result()); sizes = {'lossless': len(z)}; kept = {'lossless': z}
    check('QOA: its own numbers', options(pack='qoa') == ['packleast', 'packfrom', 'packrun']); name, z = got('romz'); check('QOA', len(z) < .3 * len(plain), (len(z), len(plain))); kept['qoa'] = z
    options(pack='qoa', packfrom='10'); name, z = got('romz'); check('... not for sounds that are too short for it', len(z) == sizes['lossless'], (len(z), sizes))
    if vorbis:
        check('Vorbis: its own', options(pack='vorbis', packfrom='5', packq='2') == ['packq', 'packfrom', 'packrun']); name, low = got('romz'); options(pack='vorbis', packq='8'); name, z = got('romz')
        check('Vorbis, two qualities', len(low) < len(z) < .3 * len(plain), (len(low), len(z), len(plain))); kept['vorbis'] = z
    else: print('      (this IDE has no libvorbis)')
    options(packrun=True); ide('run').click(); p.wait_for_function('window.v32emu && v32emu.debug && v32emu.debug.state() === 0', timeout=60000); p.wait_for_timeout(1500); check('Run plays it', 'v32pack' in p.evaluate("document.querySelector('.v32ide [data-id=log]').textContent"), result()); shot('pack-run')
    options(pack=''); check('off again: the button is gone', not ide('romz').is_visible())
    p.close()

    # the play screen
    for k, d in {**kept, 'plain': plain}.items(): open(os.path.join(site, k + '.v32'), 'wb').write(d); page_with('play-%s.html' % k, '<div data-v32emu data-play data-cart="%s.v32"></div><script src="embed.js"></script>' % k)
    for k in [*kept, 'plain']:
        p = visit('play-%s.html' % k, "[...document.querySelectorAll('.splash button')].length > 0"); p.wait_for_function("document.querySelector('[data-id=name]').textContent === 'Pack me'"); plus = p.locator('.logo .plus').is_visible()
        check('play screen, %s: %s' % (k, 'no plus' if k == 'plain' else 'a plus'), plus == (k != 'plain'), plus); shot('play-' + k)
        p.locator('.splash button').first.click(); p.wait_for_timeout(2500); check('... and it plays', not p.locator('.start').is_visible(), p.locator('body').inner_text()[:200]); p.close()
    chromium.close()
print('%d wrong' % failures if failures else 'all is well'); sys.exit(failures > 0)
