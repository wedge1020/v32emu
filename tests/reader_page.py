#!/usr/bin/env python3
"""reader_page.py WEB_DIR V32REF [PICTURES_DIR]: the tutorials beside the program, their examples as projects, F1, and the vi keys, in Chromium.
WEB_DIR: build/web (make web ide). V32REF: a v32ref tree with library.json. Every page of it is shown once."""
import functools, http.server, json, os, subprocess, sys, tempfile, threading
from playwright.sync_api import sync_playwright
web, ref = map(os.path.abspath, sys.argv[1:3]); pictures = sys.argv[3] if len(sys.argv) > 3 else None
failures = 0
def check(what, ok, detail=''):
    global failures
    failures += not ok
    print('%-6s%s%s' % ('ok' if ok else 'FAIL', what, '' if ok else ': %r' % (detail,)))
T = tempfile.mkdtemp(prefix='v32emu-reader-'); zipped = os.path.join(T, 'library.zip')
subprocess.run([sys.executable, '-I', os.path.join(ref, 'tools/library.py'), '--zip', zipped], check=True, stdout=subprocess.DEVNULL)
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def translate_path(self, path):                    # /ref/ is v32ref itself, as a clone on a server
        path = path.split('?')[0].split('#')[0]
        return os.path.join(ref, path[5:]) if path.startswith('/ref/') else super().translate_path(path)
    def do_GET(self):
        if self.path.split('?')[0] in PAGES: b = PAGES[self.path.split('?')[0]].encode(); self.send_response(200); self.send_header('Content-Type', 'text/html'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)
        else: super().do_GET()
page = lambda a: '<!DOCTYPE html><meta charset="utf-8"><body style="margin:0"><div data-v32ide %s></div><script src="/ide.js"></script>' % a
PAGES = {'/lib.html': page('data-storage="a" data-library="/ref/"'), '/none.html': page('data-storage="b"'), '/lab.html': page('data-storage="c" data-library="/ref/" data-read="v32cc/03-hello-world.md" data-languages="c"'),
         '/no.html': page('data-storage="d" data-library="/ref/" data-actions="-read" data-options="-vi"'), '/vi.html': page('data-storage="e" data-fixed=\'{"vi":true}\'')}
server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=web)); threading.Thread(target=server.serve_forever, daemon=True).start()
at = 'http://127.0.0.1:%d/' % server.server_port
lib = json.load(open(os.path.join(ref, 'library.json')))
with sync_playwright() as pw:
    browser = pw.chromium.launch()
    def fresh(name, locale='en-US'):
        c = browser.new_context(viewport={'width': 1440, 'height': 900}, locale=locale); p = c.new_page(); p.on('pageerror', lambda e: check('no page errors', False, str(e)))
        p.goto(at + name); p.wait_for_function('window.v32ide', timeout=60000); return p
    def shot(p, n):
        if pictures: p.wait_for_timeout(400); p.screenshot(path=os.path.join(pictures, n + '.png'))
    by = lambda p, i: p.locator(':not(.machine *)[data-id="%s"]' % i)
    built = lambda p: p.wait_for_function("/^(Built|Not built)/.test(document.querySelector('[data-id=result]').textContent)", timeout=60000)
    p = fresh('lib.html'); check('closed at first', not p.locator('.read').is_visible())
    by(p, 'read').click(); p.wait_for_selector('.rd-text details'); check('the contents', p.locator('.rd-text summary').count() == len(lib['shelves'])); shot(p, 'contents')
    check('the series of the project\'s language is open', p.locator('.rd-text details[open] a[data-to="v32cc/07-graphics.md"]').count() == 1)
    p.locator('a[data-to="v32cc/03-hello-world.md"]').click(); p.wait_for_selector('.rd-examples'); check('a chapter', '3. Hello, world' in p.locator('.rd-text h1').text_content()); shot(p, 'chapter')
    check('no part is lost off the side', p.evaluate('document.documentElement.scrollWidth <= innerWidth'))
    p.locator('.rd-examples [data-project="v32cc/examples/hello/hello.c"]').click(); p.wait_for_function("document.querySelector('[data-id=projects]').value === 'hello-2'"); check('an example becomes a project', p.evaluate("Object.keys(v32ide.files()).join()") == 'hello.c')
    by(p, 'run').click(); built(p); check('... that builds', p.evaluate('v32ide.result().ok')); p.wait_for_timeout(1500); shot(p, 'running')
    p.locator('.rd-examples [data-project="v32cc/examples/hello/hello.c"]').click(); p.wait_for_selector('dialog [value=mine]'); check('opened again: asks which', True); p.locator('dialog button[value=yes]').click(); p.wait_for_timeout(300); check('... and opens mine', by(p, 'projects').input_value() == 'hello-2')
    p.locator('.rd-text a[data-to$="#the-build-script"]').first.click(); p.wait_for_timeout(200); check('links within the page', p.evaluate("Math.abs(document.querySelector('[data-at=the-build-script]').getBoundingClientRect().top - document.querySelector('.rd-page').getBoundingClientRect().top) < 40"))
    p.locator('.rd-page').evaluate('e => e.scrollTop = e.scrollHeight'); p.locator('.rd-feet a').last.click(); p.wait_for_function("/4\\. /.test(document.querySelector('.rd-text h1').textContent)"); check('the next chapter', True)
    p.locator('[data-rd=back]').click(); p.wait_for_function("/3\\. /.test(document.querySelector('.rd-text h1').textContent)"); check('back', True)
    b = p.locator('.rd-code').first; b.hover(); before = p.evaluate('v32ide.editor.text().length'); b.locator('[data-do=copy]').wait_for(); i = p.locator('.rd-code [data-do=insert]').first; i.evaluate('e => e.click()'); check('Insert puts a listing into the program', p.evaluate('v32ide.editor.text().length') > before)
    # what a page says, and where the reader was
    p.reload(); p.wait_for_function('window.v32ide'); p.wait_for_selector('.rd-text h1'); check('open again the next time, at the same page', '3. Hello' in p.locator('.rd-text h1').text_content(), p.locator('.rd-text h1').text_content())
    p.goto(at + 'lib.html#read=v32as/08-graphics.md'); p.reload(); p.wait_for_function("/^8\\. /.test((document.querySelector('.rd-text h1') || {}).textContent)", timeout=20000); check('#read=PAGE', True)
    # F1 in assembly
    p.goto(at + 'lib.html#open=v32as/examples/hello/hello.asm'); p.reload(); p.wait_for_function("window.v32ide && Object.keys(v32ide.files()).some(f => /hello.asm$/.test(f))", timeout=20000); check('#open=PROGRAM', True)
    p.evaluate("v32ide.editor.go(1)"); p.evaluate("t => { const v = v32ide.editor.view, i = v.state.doc.toString().search(/\\bjmp\\b/i); v.dispatch({ selection: { anchor: i + 1 } }); v.focus(); }", None); p.keyboard.press('F1'); p.wait_for_function("(document.querySelector('[data-at=jmp]') || { getBoundingClientRect: () => ({ top: 9999 }) }).getBoundingClientRect().top < 200", timeout=20000); check('F1 on an instruction', True); shot(p, 'f1')
    # every page, in every language
    p = fresh('lib.html'); by(p, 'read').click(); p.wait_for_selector('.rd-text details'); bad = []
    n = 0
    for l in lib['languages']:
        p.evaluate('l => V32LANG.use(l)', l)
        for s in lib['shelves']:
            for x in s['pages']:
                p.evaluate('f => v32ide.reader().show(f)', x['file']); n += 1
                got = p.evaluate("({ h: document.querySelector('.rd-text h1').textContent, here: v32ide.reader().state().here, wide: document.querySelector('.rd-page').scrollWidth > document.querySelector('.rd-page').clientWidth + 1 })")
                want = x['file'] if l == 'en' else x['file'].replace('.md', '.%s.md' % l)
                if got['here'] != want or got['wide']: bad.append((want, got))
    check('%d pages shown, none wider than the pane' % n, not bad, bad[:6])
    # from a .zip, and nowhere to read from
    p = fresh('none.html'); by(p, 'read').click(); p.wait_for_selector('.rd-text [data-do=zip]'); shot(p, 'nothing'); p.locator('input[data-rd=pick]').set_input_files(zipped); p.wait_for_selector('.rd-text details', timeout=60000); check('a library from a .zip', True)
    p.locator('a[data-to="v32cc/07-graphics.md"]').evaluate('e => e.click()'); p.wait_for_function("[...document.querySelectorAll('.rd-text img')].length && [...document.querySelectorAll('.rd-text img')].every(i => i.naturalWidth)", timeout=20000); check('... with its pictures', True)
    p.reload(); p.wait_for_function('window.v32ide'); p.wait_for_selector('.rd-text h1'); check('... is still there the next time', '7.' in p.locator('.rd-text h1').text_content())
    p = fresh('lab.html'); p.wait_for_selector('.rd-examples'); check('data-read', '3. Hello' in p.locator('.rd-text h1').text_content())
    p.evaluate("v32ide.reader().show('v32cc/07-graphics.md')"); p.wait_for_timeout(300); p.reload(); p.wait_for_function('window.v32ide'); p.wait_for_selector('.rd-text h1'); check('... only the first time', '7.' in p.locator('.rd-text h1').text_content())
    p.evaluate("v32ide.reader().show('v32lua/03-hello-world.md')"); p.wait_for_function("document.querySelector('.rd-project[data-project^=v32lua]')"); p.locator('.rd-project').first.click(); p.wait_for_selector('dialog[open]'); check('a page for C opens no Lua program', 'written in' in p.locator('dialog').text_content(), p.locator('dialog').text_content()); 
    p = fresh('no.html'); check('a page without them', not by(p, 'read').is_visible()); by(p, 'options').click(); check('... and without the vi choice', p.locator('dialog [name=vi]').count() == 0)
    p = fresh('lib.html', 'es-ES'); by(p, 'read').click(); p.wait_for_selector('.rd-text details'); p.locator('a[data-to="v32cc/03-hello-world.md"]').click(); p.wait_for_function("(document.querySelector('.rd-text h1') || {}).textContent.startsWith('3. ')"); check('in Spanish', p.evaluate("v32ide.reader().state().here") == 'v32cc/03-hello-world.es.md'); shot(p, 'es')

    # ---- vi ----
    p = fresh('lib.html'); text = lambda: p.evaluate('v32ide.editor.text()'); line = lambda: p.evaluate('(() => { const s = v32ide.editor.view.state; return s.doc.lineAt(s.selection.main.head).number; })()')
    by(p, 'options').click(); p.locator('dialog [name=vi]').check(); p.locator('dialog button[value=yes]').click(); p.wait_for_selector('.cm-vim-panel'); p.locator('.cm-content').click()
    t0 = text(); n0 = len(t0.split('\n')); p.keyboard.type('gg'); check('vi: gg', line() == 1); p.keyboard.type('dd'); check('vi: dd', text() == t0.split('\n', 1)[1], text()[:60]); p.keyboard.type('u'); check('vi: u', text() == t0); p.keyboard.type('G'); check('vi: G', line() == n0)
    p.keyboard.press('Control+b'); p.wait_for_timeout(300); check('vi: Ctrl+B is a page up, and builds nothing', line() < n0 and by(p, 'result').text_content() == 'Output', (line(), by(p, 'result').text_content()))
    p.keyboard.type('ggO// hello'); check('vi: writing; b is no command there', text().startswith('// hello\n')); p.keyboard.press('Escape'); shot(p, 'vi')
    p.keyboard.type('/while'); p.keyboard.press('Enter'); check('vi: / searches', 'while' in text().split('\n')[line() - 1])
    p.keyboard.type(':%s/hello/goodbye/'); p.keyboard.press('Enter'); check('vi: :s', text().startswith('// goodbye'))
    p.keyboard.type(':w'); p.keyboard.press('Enter'); p.wait_for_function("/saved/.test(document.querySelector('[data-id=saved]').textContent)", timeout=5000); check('vi: :w', True)
    p.keyboard.type(':make'); p.keyboard.press('Enter'); built(p); check('vi: :make', p.evaluate('v32ide.result().ok'))
    p.locator('.cm-content').click(); p.keyboard.type(':e nothing.c'); p.keyboard.press('Enter'); p.wait_for_timeout(200); check('vi: :e of a file that is not there', 'nothing.c is not in the project' in p.locator('.cm-panels').text_content())
    p.keyboard.press('Control+Enter'); p.wait_for_timeout(200); check('vi: Ctrl+Enter still runs', 'Buil' in by(p, 'result').text_content()); built(p)
    p.reload(); p.wait_for_function('window.v32ide'); check('vi: the next time too', p.locator('.cm-vim-panel').count() == 1); by(p, 'options').click(); p.locator('dialog [name=vi]').uncheck(); p.locator('dialog button[value=yes]').click(); p.wait_for_timeout(200); check('vi: off again', p.locator('.cm-vim-panel').count() == 0)
    p.locator('.cm-content').click(); t0 = text(); p.keyboard.type('x'); check('... and letters are letters', len(text()) == len(t0) + 1)
    p = fresh('vi.html'); check('data-fixed vi', p.locator('.cm-vim-panel').count() == 1); by(p, 'options').click(); check('... cannot be changed', p.locator('dialog [name=vi]').is_disabled())
    browser.close()
print('%s' % ('all ok' if not failures else '%d failed' % failures)); sys.exit(1 if failures else 0)
