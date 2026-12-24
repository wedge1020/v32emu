#!/usr/bin/env python3
"""new_language.py WEB KIND FILE LINE WRONG: after a language was added to the IDE (chapters 16 and 17), try it in Chromium:
a project from the template KIND builds and runs; with line LINE of FILE replaced by WRONG the error is at that line; a breakpoint there stops it.
WEB is build/web. Needs python3 with playwright."""
import functools, http.server, re, sys, threading, time
from playwright.sync_api import sync_playwright
web, kind, file, line, wrong = sys.argv[1:6]; line = int(line); bad = 0
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=web)); threading.Thread(target=server.serve_forever, daemon=True).start()
def until(f, seconds=20):
    end = time.time() + seconds
    while time.time() < end:
        if f(): return True
        time.sleep(0.1)
    return False
def check(what, ok, more=''):
    global bad; bad += not ok; print(('ok    ' if ok else 'FAIL  ') + what + ('' if ok else ': ' + str(more)))
with sync_playwright() as pw:
    p = pw.chromium.launch(args=['--autoplay-policy=no-user-gesture-required']).new_page(viewport={'width': 1440, 'height': 900}); p.on('pageerror', lambda e: check('no page errors', False, e))
    by = lambda i: p.locator(':not(.machine *)[data-id="%s"]' % i); result = lambda: by('result').text_content(); stopped = lambda: p.evaluate('window.v32ide.stoppedAt()')
    p.goto('http://127.0.0.1:%d/ide.html' % server.server_port); until(lambda: p.evaluate('!!window.v32ide'), 30)
    by('new').click(); p.locator('dialog [name=name]').fill('mine'); p.locator('dialog [value="%s"]' % kind).check(); p.locator('dialog button[value=yes]').click(); until(lambda: by('file').text_content() == file)
    write = lambda t: p.evaluate('t => { const v = window.v32ide.editor.view; v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: t } }); }', t)
    by('run').click(); check('it builds and runs', until(lambda: result() == 'Built' and p.evaluate("Module.ccall('v32web_frames', 'number')") > 30), result() + by('log').text_content())
    p.wait_for_timeout(1500); p.screenshot(path='%s.png' % kind); good = p.evaluate('window.v32ide.editor.text()'); lines = good.split('\n'); lines[line - 1] = wrong; write('\n'.join(lines)); by('build').click()
    check('its errors are at their lines', until(lambda: 'Not built' in result()) and '%s:%d' % (file, line) in by('messages').text_content(), by('messages').text_content()); write(good)
    p.evaluate('n => window.v32ide.editor.go(n)', line); p.wait_for_timeout(200); b = p.locator('.cm-lineNumbers .cm-gutterElement', has_text=re.compile('^%d$' % line)).last.bounding_box(); p.mouse.click(b['x'] - 9, b['y'] + 8)
    by('run').click(); check('a breakpoint stops it', until(lambda: stopped() and stopped()['file'].endswith(file) and stopped()['line'] == line), str(stopped()) + result() + by('log').text_content()); p.wait_for_timeout(300); p.screenshot(path='%s-stopped.png' % kind)
sys.exit(1 if bad else 0)
