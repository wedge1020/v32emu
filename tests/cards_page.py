#!/usr/bin/env python3
"""cards_page.py WEB: two tabs that share a drawer keep each other's memory cards. WEB: build/web. Needs playwright (Chromium)."""
import functools, http.server, struct, sys, threading
from playwright.sync_api import sync_playwright
web = sys.argv[1]; bad = 0
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=web)); threading.Thread(target=server.serve_forever, daemon=True).start()
def check(what, ok, more=''):
    global bad; bad += not ok; print(('ok    ' if ok else 'FAIL  ') + what + ('' if ok else ': ' + str(more)))
# WAIT, JMP to it
program = b'V32-VBIN' + struct.pack('<I3I', 3, 0x04000000, 0x0A000000, 0x20000000)
rom = b'V32-CART' + struct.pack('<2I', 1, 0) + b'cards'.ljust(64, b'\0') + struct.pack('<12I', 1, 0, 0, 0, 128, len(program), 128 + len(program), 0, 128 + len(program), 0, 0, 0) + program
LOAD = '([name, b]) => v32emu.ready().then(() => v32emu.load(name, Uint8Array.from(b)))'
WRITE = "([f, v]) => { const p = '/cards/' + f, b = Module.FS.readFile(p); b[100] = v; Module.FS.writeFile(p, b); }"
READ = "f => { try { return Module.FS.readFile('/cards/' + f)[100]; } catch (e) { return -1; } }"
with sync_playwright() as pw:
    c = pw.chromium.launch().new_context()
    def tab():
        p = c.new_page(); p.goto('http://127.0.0.1:%d/index.html' % server.server_port); p.wait_for_function('!!window.v32emu'); p.evaluate('v32emu.ready()'); return p
    a, b = tab(), tab()
    a.evaluate(LOAD, ['alpha.v32', list(rom)]); b.evaluate(LOAD, ['beta.v32', list(rom)])
    b.evaluate(WRITE, ['beta.memc', 7]); b.wait_for_timeout(3000); a.evaluate(WRITE, ['alpha.memc', 9]); a.wait_for_timeout(3000)
    d = tab(); check('both cards are kept', (d.evaluate(READ, 'alpha.memc'), d.evaluate(READ, 'beta.memc')) == (9, 7), (d.evaluate(READ, 'alpha.memc'), d.evaluate(READ, 'beta.memc')))
    a.evaluate(LOAD, ['beta.v32', list(rom)]); a.wait_for_timeout(2500); check('a tab that was open before gets the card of the other', a.evaluate(READ, 'beta.memc') == 7, a.evaluate(READ, 'beta.memc'))
    e = tab(); check('... and does not write a blank one over it', e.evaluate(READ, 'beta.memc') == 7, e.evaluate(READ, 'beta.memc'))
sys.exit(1 if bad else 0)
