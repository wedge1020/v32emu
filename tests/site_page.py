#!/usr/bin/env python3
"""site_page.py FOLDER [PICTURES_DIR]: the pages that v32ref's tools/site.py makes, in Chromium: each opens its series and its first program, which builds. FOLDER holds
v32ref/ (make site SITE=FOLDER/v32ref there) and v32emu/ (a web build), as the two are beside each other on GitHub Pages."""
import functools, http.server, os, re, sys, threading
from playwright.sync_api import sync_playwright
folder = os.path.abspath(sys.argv[1]); pictures = sys.argv[2] if len(sys.argv) > 2 else None; failures = 0
def check(what, ok, detail=''):
    global failures
    failures += not ok; print('%-6s%s%s' % ('ok' if ok else 'FAIL', what, '' if ok else ': %r' % (detail,)))
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=folder)); threading.Thread(target=server.serve_forever, daemon=True).start()
at = 'http://127.0.0.1:%d/' % server.server_port
with sync_playwright() as pw:
    p = pw.chromium.launch().new_context(viewport={'width': 1440, 'height': 900}).new_page(); p.on('pageerror', lambda e: check('no page errors', False, str(e)))
    p.goto(at + 'v32ref/'); links = p.locator('li a').evaluate_all('l => l.map(a => a.getAttribute("href"))'); check('the first page', len(links) == 8, links)
    if pictures: p.screenshot(path=os.path.join(pictures, 'site.png'))
    for l in links:
        p.goto(at + 'v32ref/' + l); p.wait_for_function('window.v32ide', timeout=60000); p.wait_for_selector('.rd-text h1')
        said = open(os.path.join(folder, 'v32ref', l, 'index.html'), encoding='utf-8').read(); first = re.search('data-open="(.*?)"', said)[1].split('/')[-1]; read = re.search('data-read="(.*?)"', said)[1]
        p.wait_for_function('v32ide.reader().state().now'); p.wait_for_timeout(200)
        check('%-10s its series is open' % l, p.evaluate('v32ide.reader().state().now') == read, p.evaluate('v32ide.reader().state().now'))
        check('%-10s its program is there' % l, any(f.split('/')[-1] == first for f in p.evaluate('Object.keys(v32ide.files())')), p.evaluate('Object.keys(v32ide.files())'))
        p.locator('header [data-id=run]').click(); p.wait_for_function("/^(Built|Not built)/.test(document.querySelector('[data-id=result]').textContent)", timeout=60000); check('%-10s and builds' % l, p.evaluate('v32ide.result().ok'), p.locator('[data-id=result]').text_content())
        if pictures: p.wait_for_timeout(1200); p.screenshot(path=os.path.join(pictures, 'site-%s.png' % l.strip('/')))
    p.goto(at + 'v32emu/ide.html'); p.wait_for_function('window.v32ide'); p.locator('[data-id=read]').click(); p.wait_for_selector('.rd-text details'); check('v32emu\'s own page finds the tutorials of v32ref', True)
print('all ok' if not failures else '%d failed' % failures); sys.exit(1 if failures else 0)
