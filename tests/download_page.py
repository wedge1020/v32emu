#!/usr/bin/env python3
"""download_page.py WEB V32PACK: the Download button of a page with a cartridge, and the memory card of a project in the IDE. WEB: build/web, with ide.html;
V32PACK: v32sim's bin/v32pack. Needs playwright (Chromium)."""
import functools, http.server, os, shutil, struct, subprocess, sys, tempfile, threading
from playwright.sync_api import sync_playwright
web, pack = os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2]); bad = 0
page_py = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'tools', 'v32page.py')
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
def check(what, ok, more=''):
    global bad; bad += not ok; print(('ok    ' if ok else 'FAIL  ') + what + ('' if ok else ': ' + str(more)))
# WAIT, JMP to it; and a sound of 100000 samples, which stays compressed
program = b'V32-VBIN' + struct.pack('<I3I', 3, 0x04000000, 0x0A000000, 0x20000000)
sound = b'V32-VSND' + struct.pack('<I', 100000) + b''.join(struct.pack('<2h', i % 500, -(i % 300)) for i in range(100000))
rom = b'V32-CART' + struct.pack('<2I', 1, 0) + b'game'.ljust(64, b'\0') + struct.pack('<12I', 1, 0, 0, 1, 128, len(program), 128 + len(program), 0, 128 + len(program), len(sound), 0, 0) + program + sound
other = rom.replace(b'game\0', b'GAME\0')
with tempfile.TemporaryDirectory() as d, sync_playwright() as pw:
    at = lambda *p: os.path.join(d, *p)
    for f in os.listdir(web):
        if f.endswith(('.js', '.html')): os.symlink(os.path.join(web, f), at(f))
    os.mkdir(at('my files'))
    open(at('game.v32'), 'wb').write(rom); open(at('my files', 'full.v32'), 'wb').write(other)
    subprocess.run([pack, 'pack', at('game.v32'), at('game.v32z')], check=True, stdout=subprocess.DEVNULL)
    broken = bytearray(open(at('game.v32z'), 'rb').read()); broken[200] ^= 1; open(at('broken.v32z'), 'wb').write(broken)
    make = lambda out, *a: subprocess.run([sys.executable, page_py, at('game.v32z'), '--server', '.', '-o', at(out), *a], check=True, stdout=subprocess.DEVNULL)
    make('none.html'); make('self.html', '--download', 'cart'); make('file.html', '--download', at('my files', 'full.v32'))
    subprocess.run([sys.executable, page_py, at('game.v32z'), '--embed', os.path.join(web, 'embed.js'), '--download', 'cart', '-o', at('whole.html')], check=True, stdout=subprocess.DEVNULL)
    open(at('script.html'), 'w').write('<div data-v32emu data-options data-cart="game.v32z" data-download="javascript:window.fooled=1"></div><script src="embed.js"></script>')
    open(at('options.html'), 'w').write('<div data-v32emu data-options data-cart="game.v32z"></div><script src="embed.js"></script>')
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=d)); threading.Thread(target=server.serve_forever, daemon=True).start()
    c = pw.chromium.launch().new_context(accept_downloads=True); url = 'http://127.0.0.1:%d/' % server.server_port
    def tab(page, **more):
        p = c.new_page(); p.goto((url if not page.startswith('file:') else '') + page); p.wait_for_function('!!window.v32emu'); p.evaluate('v32emu.ready()'); return p
    def got(p):
        with p.expect_download() as w: p.click('[data-id=download]')
        return w.value.suggested_filename, open(w.value.path(), 'rb').read()
    check('no Download unless the page says so', tab('none.html').locator('[data-id=download]').count() == 0)
    check('... nor by the address of a page with data-options', tab('options.html?download=game.v32').locator('[data-id=download]').count() == 0)
    check('the compressed cartridge comes as the ordinary one', got(tab('self.html')) == ('game.v32', rom))
    check('... from a page in one file, opened from disk', got(tab('file://' + at('whole.html'))) == ('game.v32', rom))
    check('another file, with a space in its path', got(tab('file.html')) == ('full.v32', other))
    p = tab('script.html'); p.click('[data-id=download]'); p.wait_for_timeout(300); check('no script as an address', not p.evaluate('window.fooled'))

    # ---- the IDE: a program that adds 1 to word 5 of the card and stops there ----
    p = c.new_page(); wrong = []; p.on('pageerror', lambda e: wrong.append(str(e))); p.goto(url + 'ide.html'); p.wait_for_function('!!window.v32ide && !!window.v32emu', timeout=60000); p.wait_for_function("Object.keys(v32ide.files()).length > 0")
    p.click('[data-id=new]'); p.fill('dialog [name=name]', 'cards'); p.locator('dialog [name=kind][value=""]').check(); p.click('dialog button[value=yes]')
    p.wait_for_function("Object.keys(v32ide.files()).length === 0")
    source = "    mov R0, [0x30000005]\n    iadd R0, 1\n    mov [0x30000005], R0\n_idle:\n    wait\n    jmp _idle\n"
    put = lambda n, b: (p.set_input_files('[data-id=pick]', {'name': n, 'mimeType': 'application/octet-stream', 'buffer': b}), p.wait_for_function('n => !!v32ide.files()[n]', arg=n))
    put('main.asm', source.encode())
    word = lambda: p.evaluate("() => { const b = v32emu.card(); return b ? new DataView(b.buffer, b.byteOffset).getUint32(28, true) : -1; }")
    def run():
        p.evaluate('v32ide.run()'); p.wait_for_timeout(1500); return word()
    check('without a card in the project the browser keeps one', (run(), run()) == (1, 2), word())
    log = lambda: p.locator('[data-id=log]').inner_text()
    p.click('text=Card to project'); p.wait_for_function("!!v32ide.files()['cards.memc']"); check('Card to project makes cards.memc', p.evaluate("v32ide.files()['cards.memc'][28]") == 2)
    check('Run starts with it, each time the same', (run(), run()) == (3, 3), log()); check('... and says so', 'cards.memc' in log(), log())
    check('... and leaves the file alone', p.evaluate("v32ide.files()['cards.memc'][28]") == 2)
    p.click('text=Card to project'); p.click('dialog button[value=yes]'); p.wait_for_function("v32ide.files()['cards.memc'][28] === 3"); check('Card to project again replaces it, after a question', run() == 4)
    p.click('[data-file="cards.memc"]'); check('the card is described', '1 of its 262144' in p.locator('[data-id=view]').inner_text(), p.locator('[data-id=view]').inner_text())
    if len(sys.argv) > 3: p.screenshot(path=sys.argv[3])
    p.click('.name [data-id=remove]'); p.click('dialog button[value=yes]'); p.wait_for_function("!v32ide.files()['cards.memc']")
    check('the card that the browser keeps was left alone', run() == 3, word())
    put('odd.memc', b'V32-MEMC'); check('a file that is no card is not used, and the log says so', run() == 4 and 'odd.memc' in log(), log())
    check('no errors in the page', not wrong, wrong)
sys.exit(1 if bad else 0)
