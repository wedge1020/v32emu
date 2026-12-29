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
        at = {n: p.locator('[data-b="%d"]' % i).bounding_box() for n, i in NAMES.items()}; mid = {n: (b['x'] + b['width'] / 2, b['y'] + b['height'] / 2) for n, b in at.items()}
        x, y = (lambda n: mid[n][0]), (lambda n: mid[n][1])
        check(name + ': all of it is on the page', all(b['x'] >= 0 and b['x'] + b['width'] <= w and b['y'] + b['height'] <= p.evaluate('document.documentElement.scrollHeight') for b in at.values()) and p.evaluate('document.documentElement.scrollWidth') <= w, at)
        check('... nothing lies on something else', not [(a, b) for a in at for b in at if a < b and at[a]['x'] < at[b]['x'] + at[b]['width'] - 1 and at[b]['x'] < at[a]['x'] + at[a]['width'] - 1 and at[a]['y'] < at[b]['y'] + at[b]['height'] - 1 and at[b]['y'] < at[a]['y'] + at[a]['height'] - 1])
        check('... L and R with the directions, Start between, X Y A B on the right', max(map(x, ('L', 'R', 'left', 'right', 'up', 'down'))) < x('start') < min(map(x, 'XYAB')) and x('L') < x('up') < x('R') and x('left') < x('down') < x('right') and y('up') < y('down') and x('Y') < x('A') and y('X') < y('B'), mid)
        check('... large enough for a finger', min(min(b['width'], b['height']) for n, b in at.items() if n != 'start') >= 34, at)
        said = p.evaluate("""() => { const all = [], was = Module.ccall; Module.ccall = (n, t, ts, a) => { if (n === 'v32web_button') all.push(a.map(Number)); return was(n, t, ts, a); }; window.said = all; }"""); p.touchscreen.tap(*mid['Y']); p.wait_for_timeout(100)
        check('... and they work', p.evaluate('said').__str__().startswith('[[8, 1], [8, 0]'), p.evaluate('said'))
        if pictures: p.screenshot(path=os.path.join(pictures, 'pad-%s.png' % name.replace(' ', '-')))
        c.close()
    chromium.close()
print('%d wrong' % failures if failures else 'all is well'); sys.exit(failures > 0)
