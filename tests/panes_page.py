#!/usr/bin/env python3
"""panes_page.py WEB_DIR [PICTURES_DIR]: the borders between the IDE's panes, in Chromium: dragged, moved with keys, remembered. WEB_DIR: build/web (make web ide)."""
import base64, functools, http.server, io, os, sys, tempfile, threading, zipfile
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright
web = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else 'build/web'); pictures = sys.argv[2] if len(sys.argv) > 2 else None
failures = 0
def check(what, ok, detail=''):
    global failures
    failures += not ok
    print('%-6s%s%s' % ('ok' if ok else 'FAIL', what, '' if ok else ': %r' % (detail,)))
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=web)); threading.Thread(target=server.serve_forever, daemon=True).start()
im = Image.new('RGBA', (48, 32)); d = ImageDraw.Draw(im); d.rectangle([18, 2, 29, 13], fill=(230, 60, 60, 255)); d.rectangle([34, 2, 45, 13], fill=(240, 230, 60, 255)); b = io.BytesIO(); im.save(b, 'PNG')
z = io.BytesIO(); zf = zipfile.ZipFile(z, 'w'); zf.writestr('main.c', 'void main( void ) { while( true ); }\n'); zf.writestr('tileset.png', b.getvalue()); zf.writestr('song.tone', ''); zf.close()

with sync_playwright() as pw:
    context = pw.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader']).new_context(viewport={'width': 1210, 'height': 925})
    p = context.new_page(); p.on('pageerror', lambda e: check('no page errors', False, str(e)))
    def come(): p.goto('http://127.0.0.1:%d/ide.html' % server.server_port); p.wait_for_function('window.v32ide', timeout=60000); p.wait_for_timeout(500)
    def box(s): return p.locator(s).first.bounding_box()
    def open_(f): p.locator('[data-id=files] button', has_text=f).click(); p.wait_for_timeout(400)
    def shot(n):
        if pictures: p.screenshot(path=os.path.join(pictures, n + '.png'))
    def grab(s): b = box(s); return b['x'] + b['width'] / 2, b['y'] + b['height'] / 2
    def drag(s, dx, dy): x, y = grab(s); p.mouse.move(x, y); p.mouse.down(); p.mouse.move(x + dx / 2, y + dy / 2); p.mouse.move(x + dx, y + dy, steps=4); p.mouse.up(); p.wait_for_timeout(150)
    near = lambda a, b: abs(a - b) <= 2
    FILES, EDIT, OUT, MACHINE = '.v32ide aside', '.v32ide .edit', '.v32ide .output', '.v32ide .machine'
    come(); p.locator('input[data-id=pick]').set_input_files({'name': 'panes.zip', 'mimeType': 'application/zip', 'buffer': z.getvalue()}); p.wait_for_function("document.querySelector('[data-id=projects]').value.startsWith('panes')")
    p.locator('.v32ide [data-id=add]').click(); p.locator('dialog input[name=name]').fill('map.tmx'); p.locator('dialog [value=yes]').click(); p.wait_for_timeout(700)
    p.locator('[data-tm=picture]').select_option(label='tileset.png'); p.wait_for_timeout(300)

    shot('before'); f0, m0, o0, e0 = box(FILES), box(MACHINE), box(OUT), box(EDIT)
    drag('.split-files', 60, 0); check('files: wider', near(box(FILES)['width'], f0['width'] + 60), box(FILES)); check('and the editor is narrower', box(EDIT)['width'] < e0['width'] - 50)
    drag('.split-files', -500, 0); check('files: not narrower than can be read', near(box(FILES)['width'], 80), box(FILES))
    drag('.split-machine', 150, 0); check('emulator: narrower', near(box(MACHINE)['width'], m0['width'] - 150), (m0, box(MACHINE))); check('its picture with it', box('.machine canvas')['width'] <= box(MACHINE)['width'])
    drag('.split-output', 0, 120); check('output: lower', near(box(OUT)['height'], o0['height'] - 120), (o0, box(OUT)))
    drag('.split-output', 0, 500); check('output: at least its title', near(box(OUT)['height'], 37), box(OUT))
    drag('.split-machine', -900, 0); check('emulator: the editor keeps some room', near(box(EDIT)['width'], 240), box(EDIT)); p.locator('.split-machine').dblclick(); p.wait_for_timeout(100); check('double-click: the usual size', near(box(MACHINE)['width'], m0['width']), box(MACHINE))
    # the map and its tiles, above each other
    SIDE, STAGE, SPLIT, PICK = '.tm-root .px-side', '.tm-root .px-stage', '.tm-root .split', '.tm-pick'
    s0, t0, k0 = box(SIDE), box(STAGE), box(PICK); check('tiles below the map: over the whole width', near(s0['width'], box('.tm-root')['width']), (s0, box('.tm-root')))
    drag(SPLIT, 0, -160); check('tiles: higher', near(box(SIDE)['height'], s0['height'] + 160), (s0, box(SIDE))); check('the map is lower', near(box(STAGE)['height'], t0['height'] - 160)); shot('higher')
    check('the whole map is still shown', p.evaluate("(() => { const s = v32ide.studio('tiles').state, h = document.querySelector('.tm-root .px-stage').clientHeight; return s.oy >= 0 && s.oy + s.map.height * s.map.th * s.zoom <= h + 1; })()"))
    drag(SPLIT, 0, 900); check('tiles: not away altogether', near(box(SIDE)['height'], 60), box(SIDE)); drag(SPLIT, 0, -900); check('nor the map', near(box(STAGE)['height'], 80), box(STAGE)); p.locator(SPLIT).dblclick()
    # beside each other
    p.locator('.v32ide [data-id=wide]').click(); p.wait_for_timeout(300); check('Wide: no border to the emulator', not p.locator('.split-machine').is_visible()); s1, k1 = box(SIDE), box('.tm-pick canvas'); check('tiles beside the map', near(s1['width'], 236), s1)
    drag(SPLIT, -200, 0); check('tiles: wider', near(box(SIDE)['width'], 436), box(SIDE)); check('and their list with it', box('.tm-pick canvas')['width'] > k1['width'] + 190, (k1, box('.tm-pick canvas'))); shot('wide')
    # a tile can still be chosen where it is shown
    a = p.evaluate("v32ide.studio('tiles').palette()[0]"); q = box('.tm-pick canvas'); p.mouse.click(q['x'] + 1.5 * a['pw'], q['y'] + .5 * a['ph']); check('choosing a tile there', p.evaluate("[...v32ide.studio('tiles').state.brush.ids]") == [2], p.evaluate("[...v32ide.studio('tiles').state.brush.ids]"))
    p.locator(SPLIT).focus(); p.keyboard.press('ArrowRight'); p.wait_for_timeout(100); check('arrow keys', near(box(SIDE)['width'], 420), box(SIDE)); check('for a screen reader', p.locator(SPLIT).get_attribute('aria-valuenow') == '420', p.locator(SPLIT).get_attribute('aria-valuenow'))
    p.keyboard.press('Enter'); p.wait_for_timeout(100); check('Enter: the usual size', near(box(SIDE)['width'], 236)); p.keyboard.press('Shift+ArrowLeft'); p.wait_for_timeout(100)
    # the others
    open_('tileset.png'); w = box('.px-root:not(.tm-root) .px-side')['width']; drag('.px-root:not(.tm-root) .split', -100, 0); check('texture editor', near(box('.px-root:not(.tm-root) .px-side')['width'], w + 100), w); shot('pixels')
    open_('song.tone'); w = box('.tn-list')['width']; drag('.tn-root .split', 70, 0); check('music editor', near(box('.tn-list')['width'], w + 70), w); shot('tone')
    # kept
    drag('.split-files', 100, 0); come(); check('the next time: files', near(box(FILES)['width'], 180), box(FILES)); check('output', near(box(OUT)['height'], 37), box(OUT)); open_('map.tmx'); p.locator('.v32ide [data-id=wide]').click(); p.wait_for_timeout(300); check('tiles', near(box(SIDE)['width'], 300), box(SIDE)); p.locator('.v32ide [data-id=wide]').click()
    # a smaller window: what was wished for is cut back, and comes back
    drag('.split-machine', -200, 0); m = box(MACHINE)['width']; p.set_viewport_size({'width': 1010, 'height': 600}); p.wait_for_timeout(300); check('a smaller window: everything has room', box(EDIT)['width'] >= 238 and p.evaluate('document.documentElement.scrollWidth <= innerWidth'), (box(EDIT), box(MACHINE)))
    p.set_viewport_size({'width': 1210, 'height': 925}); p.wait_for_timeout(300); check('the larger one again: as it was', near(box(MACHINE)['width'], m), (m, box(MACHINE)))
    p.set_viewport_size({'width': 420, 'height': 800}); p.wait_for_timeout(300); check('a phone: one below the other, without these borders', not p.locator('.split-files').is_visible() and near(box(FILES)['width'], 420) and p.evaluate('document.documentElement.scrollWidth <= innerWidth'), box(FILES)); shot('phone')
print('all is well' if not failures else '%d failures' % failures); sys.exit(failures > 0)
