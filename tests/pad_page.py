#!/usr/bin/env python3
"""pad_page.py WEB_DIR [PICTURES_DIR]: the gamepad on touch screens, in Chromium with sizes of phones and a tablet (needs playwright). WEB_DIR: build/web (make web)."""
import functools, http.server, os, sys, threading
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
NAMES = {'left': 0, 'right': 1, 'up': 2, 'down': 3, 'start': 4, 'A': 5, 'B': 6, 'X': 7, 'Y': 8, 'L': 9, 'R': 10}
with sync_playwright() as pw:
    chromium = pw.chromium.launch()
    for name, w, h in (('small phone', 320, 568), ('phone', 390, 844), ('phone on its side', 844, 390), ('tablet', 820, 1180), ('tablet on its side', 1180, 820)):
        c = chromium.new_context(viewport={'width': w, 'height': h}, has_touch=True, is_mobile=True, device_scale_factor=2); p = c.new_page(); p.on('pageerror', lambda e: check('no page errors', False, str(e)))
        p.goto('http://127.0.0.1:%d/index.html' % server.server_port); 
        for _ in range(100):
            if p.evaluate("!!(document.querySelector('.pad') && window.Module && Module.ccall && Module.HEAPU8)"): break
            p.wait_for_timeout(200)
        def places():
            at = {n: p.locator('[data-b="%d"]' % i).bounding_box() for n, i in NAMES.items()}
            return at, {n: (b['x'] + b['width'] / 2, b['y'] + b['height'] / 2) for n, b in at.items()}
        def wrong(lr):
            """what is not as it should be, with L and R at lr"""
            at, mid = places(); x, y = (lambda n: mid[n][0]), (lambda n: mid[n][1]); left, right = {'sides': ('L', 'R'), 'left': ('LR', ''), 'right': ('', 'LR')}[lr]
            if not (all(b['x'] >= 0 and b['x'] + b['width'] <= w for b in at.values()) and p.evaluate('document.documentElement.scrollWidth') <= w): return 'off the page'
            if [1 for a in at for b in at if a < b and at[a]['x'] < at[b]['x'] + at[b]['width'] - 1 and at[b]['x'] < at[a]['x'] + at[a]['width'] - 1 and at[a]['y'] < at[b]['y'] + at[b]['height'] - 1 and at[b]['y'] < at[a]['y'] + at[a]['height'] - 1]: return 'one on another'
            if not max(map(x, ('left', 'right', 'up', 'down', *left))) < x('start') < min(map(x, 'XYAB' + right)): return 'groups'
            if not (x('left') < x('down') < x('right') and x('left') < x('up') < x('right') and y('up') < y('down') and x('Y') < x('A') and y('X') < y('B') and x('L') < x('R')): return 'order'
            if min(min(b['width'], b['height']) for n, b in at.items() if n != 'start') < 34: return 'small'
        phone = min(w, h) < 600; at, mid = places()
        check(name + ': as it comes, L and R ' + ('on each side' if phone else 'with the directions'), not wrong('sides' if phone else 'left'), (wrong('sides' if phone else 'left'), mid))
        if pictures: p.screenshot(path=os.path.join(pictures, 'pad-%s.png' % name.replace(' ', '-')))
        p.locator('[data-id=arrange]').tap(); bad = []
        for d in ('cross', 'keys'):
            for lr in ('sides', 'left', 'right'):
                for f in ('diamond', 'square'):
                    for k, v in (('dir', d), ('lr', lr), ('four', f)): p.locator('[data-pad=%s]' % k).select_option(v)
                    m = places()[1]; say = wrong(lr) or ((m['left'][1] == m['down'][1]) != (d == 'keys') and 'directions') or ((m['Y'][1] == m['X'][1]) != (f == 'square') and 'letters')
                    if say: bad.append((d, lr, f, say))
                    if pictures: p.locator('.pad').screenshot(path=os.path.join(pictures, 'pad-%s-%s-%s-%s.png' % (name.replace(' ', '-'), d, lr, f)))
        check('... all 12 arrangements', not bad, bad); at, mid = places()
        check('... L R, Y X, B A like the keys', mid['L'][0] == mid['Y'][0] == mid['B'][0] and mid['R'][0] == mid['X'][0] == mid['A'][0] and mid['L'][1] < mid['Y'][1] < mid['B'][1], mid)
        said = p.evaluate("""() => { const all = [], was = Module.ccall; Module.ccall = (n, t, ts, a) => { if (n === 'v32web_button') all.push(a.map(Number)); return was(n, t, ts, a); }; window.said = all; }"""); p.touchscreen.tap(*mid['Y']); p.wait_for_timeout(100)
        check('... and they work', p.evaluate('said').__str__().startswith('[[8, 1], [8, 0]'), p.evaluate('said'))
        pad = p.locator('.pad'); p.evaluate("document.body.insertAdjacentHTML('beforeend', '<input id=field>')"); p.locator('#field').press('a'); check('... a key in a text field changes nothing', pad.is_visible()); p.evaluate("document.querySelector('#field').remove()")
        p.evaluate("document.activeElement.blur()"); p.keyboard.press('ArrowLeft'); check('... a real keyboard takes it away', not pad.is_visible() and not p.locator('[data-id=padlist]').is_visible())
        p.touchscreen.tap(20, 20); check('... a finger on the picture brings it back', pad.is_visible())
        p.reload(); p.wait_for_selector('.pad', state='visible'); check('... kept for the next time', places()[1]['L'][0] == places()[1]['Y'][0] and p.locator('[data-pad=lr]').input_value() == 'right', places()[1])
        c.close()
    chromium.close()
print('%d wrong' % failures if failures else 'all is well'); sys.exit(failures > 0)
