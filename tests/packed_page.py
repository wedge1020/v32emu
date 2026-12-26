#!/usr/bin/env python3
"""packed_page.py WEB_BUILD ROM.v32 PACKED.v32 [PICTURES_DIR]: a compressed cartridge (v32sim's v32pack) in the IDE's viewer and in the player: the same as the ordinary
one, in Chromium (needs playwright)."""
import functools, http.server, os, shutil, sys, tempfile, threading, time
from playwright.sync_api import sync_playwright
web, plain, packed = sys.argv[1:4]; pictures = sys.argv[4] if len(sys.argv) > 4 else None
W = tempfile.mkdtemp()
for f in os.listdir(web):
    if f.endswith(('.js', '.html', '.wasm')): shutil.copy(os.path.join(web, f), W)
for n, f in (('plain', plain), ('packed', packed)): shutil.copy(f, '%s/%s.v32' % (W, n))
for n in ('plain', 'packed', 'broken'):
    open('%s/play-%s.html' % (W, n), 'w').write('<!DOCTYPE html><meta charset="utf-8"><div data-v32emu data-cart="%s.v32" data-fixed-rng></div><script src="embed.js"></script>' % n)
broken = bytearray(open(packed, 'rb').read()); broken[len(broken) // 2] ^= 4; open(W + '/broken.v32', 'wb').write(broken)
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=W))
threading.Thread(target=server.serve_forever, daemon=True).start()
at = 'http://127.0.0.1:%d/' % server.server_port
failures = 0
def check(what, ok, detail=''):
    global failures
    failures += not ok
    print('%-6s%s%s' % ('ok' if ok else 'FAIL', what, '' if ok else ': %r' % (detail,)))
def until(f, seconds=30):
    end = time.time() + seconds
    while time.time() < end:
        if f(): return True
        time.sleep(.1)
    return False
with sync_playwright() as pw:
    chromium = pw.chromium.launch(args=['--autoplay-policy=no-user-gesture-required']); wrong = []
    p = chromium.new_context(viewport={'width': 1440, 'height': 900}).new_page(); p.on('pageerror', lambda e: wrong.append(str(e)))
    by = lambda i: p.locator(':not(.machine *)[data-id="%s"]' % i); files = lambda: p.evaluate('Object.keys(window.v32ide.files())')
    p.goto(at + 'ide.html'); until(lambda: p.evaluate('!!window.v32ide'))
    by('new').click(); p.locator('dialog [name=name]').fill('look'); p.locator('dialog [value=""]').first.check(); p.locator('dialog button[value=yes]').click(); until(lambda: files() == [])
    by('options').click(); p.locator('dialog [name=products]').set_checked(True); p.locator('dialog button[value=yes]').click()
    for n in ('plain', 'packed', 'broken'): by('pick').set_input_files('%s/%s.v32' % (W, n)); until(lambda: n + '.v32' in files())
    def shown(n):
        p.locator('[data-file="%s.v32"]' % n).click(); until(lambda: p.locator('.by-list tr').count() > 0); p.wait_for_timeout(500)
        return p.locator('.by-list tr').all_inner_texts(), p.locator('.by-rows div').all_inner_texts()
    a = shown('plain'); b = shown('packed')
    check('the viewer shows the same sections', a[0] == b[0] and len(a[0]) > 1, (a[0], b[0])); check('... and the same words', a[1] == b[1] and len(a[1]) > 5, (a[1][:3], b[1][:3]))
    check('... with its pictures', p.locator('.by-list canvas').count() > 0); check('it says that the file is compressed', 'Compressed cartridge' in (by('file').get_attribute('title') or ''), by('file').get_attribute('title'))
    if pictures: p.screenshot(path=pictures + '/packed-viewer.png')
    shown('broken'); check('a damaged one is said to be so', 'cannot be read' in (by('file').get_attribute('title') or ''), by('file').get_attribute('title'))
    for n in ('plain', 'packed', 'broken'):
        q = chromium.new_page(viewport={'width': 900, 'height': 640}); q.on('pageerror', lambda e: wrong.append(str(e))); q.goto(at + 'play-%s.html' % n)
        q.wait_for_timeout(9000)
        if pictures: q.screenshot(path='%s/play-%s.png' % (pictures, n))
        said = q.locator('body').inner_text()
        if n == 'broken': check('the player says what is wrong', 'damaged' in said, said)
        else: check('the player plays it: ' + n, 'cannot load' not in said, said)
        q.close()
    check('no errors in the pages', not wrong, wrong); chromium.close()
shutil.rmtree(W)
sys.exit(failures > 0)
