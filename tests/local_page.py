#!/usr/bin/env python3
"""local_page.py V32EMU BIOS [PICTURES_DIR]: v32emu --ide, the program serving the IDE itself: who may use it, folders on the disk, other programs' changes,
running in the window. Needs Xvfb and playwright, and the IDE built (make web ide). Files of its own: nothing of the user's is touched."""
import http.client, json, os, shutil, signal, stat, subprocess, sys, tempfile, time, urllib.parse
from playwright.sync_api import sync_playwright
emulator, bios = map(os.path.abspath, sys.argv[1:3]); pictures = sys.argv[3] if len(sys.argv) > 3 else None
T = os.path.realpath(tempfile.mkdtemp(prefix='v32emu-local-')); HOME = T + '/home'; D = ':%d' % (90 + os.getpid() % 900); failures = 0
def check(what, ok, detail=''):
    global failures
    failures += not ok
    print('%-6s%s%s' % ('ok' if ok else 'FAIL', what, '' if ok else ': %r' % (detail,)), flush=True)
def until(f, seconds=20):
    end = time.time() + seconds
    while time.time() < end:
        if f(): return True
        time.sleep(.1)
    return False
def write(path, data, mode='w'):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, mode) as f: f.write(data)
def read(path):
    try:
        with open(path) as f: return f.read()
    except OSError: return None
# what the system would do: the browser, and the folder dialog (SDL asks zenity where there is no desktop portal)
write(T + '/bin/xdg-open', '#!/bin/sh\necho "$1" > "%s/opened"\n' % T); write(T + '/bin/zenity', '#!/bin/sh\n[ "$1" = --version ] && { echo 4.0.0; exit; }\ncat "%s/choice"\n' % T)
for f in ('xdg-open', 'zenity'): os.chmod(T + '/bin/' + f, 0o755)
main_c = '#include "video.h"\n#include "time.h"\n\nvoid main( void )\n{\n    while( true )\n    {\n        clear_screen( color_blue );\n        end_frame();\n    }\n}\n'
P = T + '/work/game one'; write(P + '/main.c', main_c); write(P + '/bin/old.v32', 'x'); write(P + '/.git/config', 'x'); write(P + '/notes.txt', 'one\n'); os.chmod(P + '/notes.txt', 0o640)
write(T + '/secret.txt', 'secret'); os.symlink(T + '/secret.txt', P + '/link.txt'); os.symlink(T, P + '/up'); os.symlink('notes.txt', P + '/same.txt')
Q = T + '/work/two'; write(Q + '/main.c', main_c.replace('blue', 'red'))
xvfb = subprocess.Popen(['Xvfb', D, '-screen', '0', '1400x900x24'], stderr=subprocess.DEVNULL); time.sleep(1)
class Emulator:
    def __init__(self, *args, tty=False, **env):
        for f in ('opened', 'said'):
            if os.path.exists(T + '/' + f): os.remove(T + '/' + f)
        e = {**os.environ, 'DISPLAY': D, 'HOME': HOME, 'PATH': T + '/bin:' + os.environ['PATH'], 'SDL_AUDIO_DRIVER': 'dummy', 'SDL_VIDEO_DRIVER': 'x11', 'V32EMU_LANG': 'en', 'V32EMU_IDE_LINGER': '4', **env}
        for k in ('V32BIOS', 'V32EMU_HOME', 'DBUS_SESSION_BUS_ADDRESS', 'WAYLAND_DISPLAY'): e.pop(k, None)
        e = {k: v for k, v in e.items() if v}
        self.p = subprocess.Popen([emulator, '-B', bios, '--ide', *args], env=e, cwd=T, stdout=subprocess.DEVNULL, stderr=open(T + '/said', 'w'))
    def said(self): return read(T + '/said') or ''
    def printed(self): until(lambda: '#key=' in self.said() or self.p.poll() is not None); return next((w for w in self.said().split() if '#key=' in w), '')
    def opened(self): until(lambda: (read(T + '/opened') or '').strip()); return (read(T + '/opened') or '').strip()
    def end(self): self.p.send_signal(signal.SIGINT); self.p.wait(10)
def ask(address, method, path, body=None, **headers):
    c = http.client.HTTPConnection('127.0.0.1', urllib.parse.urlsplit(address).port, timeout=10); c.request(method, path, body, {k.replace('_', '-'): v for k, v in headers.items()}); r = c.getresponse(); d = r.read(); c.close(); return r.status, d
def window():                                      # is one shown?
    t = subprocess.run(['xwininfo', '-root', '-tree'], env={**os.environ, 'DISPLAY': D}, capture_output=True, text=True).stdout
    ids = [l.split()[0] for l in t.split('\n') if 'v32emu"' in l and l.split()[0].startswith('0x')]
    return next((i for i in ids if 'IsViewable' in subprocess.run(['xwininfo', '-id', i], env={**os.environ, 'DISPLAY': D}, capture_output=True, text=True).stdout), None)

try:
    e = Emulator(P, Q); shown = e.printed(); once = e.opened(); key = shown.split('#key=')[-1]; port = urllib.parse.urlsplit(shown).port
    check('it starts, shows its address and opens the browser', len(key) == 32 and '#start=' in once and key not in once, (shown, once, e.said()))
    check('no window for now', not window())
    # ---- who may use it ----
    a = lambda *x, **h: ask(shown, *x, X_V32_Key=key, **h); q = '?p=game%20one'
    check('the pages need no key', ask(shown, 'GET', '/')[0] == 200 and ask(shown, 'GET', '/ide.js')[0] == 200)
    check('the projects do', ask(shown, 'GET', '/api/projects')[0] == 403 and ask(shown, 'GET', '/api/projects', X_V32_Key='0' * 32)[0] == 403 and a('GET', '/api/projects')[0] == 200)
    check('not from another site\'s page', a('GET', '/api/projects', Origin='http://evil.example')[0] == 403 and a('GET', '/api/projects', Host='evil.example:%d' % port)[0] == 403)
    check('it listens on this computer only', '0100007F:%04X' % port in open('/proc/net/tcp').read() and '00000000:%04X' % port not in open('/proc/net/tcp').read())
    l = json.loads(a('GET', '/api/list' + q)[1])
    check('the list: no build folders, nothing hidden, no links that lead out', sorted(f[0] for f in l) == ['main.c', 'notes.txt', 'same.txt'], l)
    bad = ['../two/main.c', '/etc/passwd', 'link.txt', 'up/secret.txt', '.git/config', 'a/../../../secret.txt', 'a//b', '', 'a\\b']
    said = [(f, m, a(m, '/api/file' + q + '&f=' + urllib.parse.quote(f, safe=''), b'x' if m == 'PUT' else None)[0]) for f in bad for m in ('GET', 'PUT', 'DELETE')]
    check('no file outside the folder, or hidden', all(s in (400, 403) for *_, s in said) and read(T + '/secret.txt') == 'secret' and read(P + '/.git/config') == 'x', [s for s in said if s[2] not in (400, 403)])
    check('nor among the pages', all(ask(shown, 'GET', p)[0] == 404 for p in ('/../../Makefile', '/%2e%2e/%2e%2e/Makefile', '//etc/passwd', '/library')))
    check('a file in a folder that is not there yet, and gone again', a('PUT', '/api/file' + q + '&f=a/b/c.txt', b'hi', X_V32_Time='new')[0] == 200 and read(P + '/a/b/c.txt') == 'hi' and a('DELETE', '/api/file' + q + '&f=a/b/c.txt')[0] == 200 and read(P + '/a/b/c.txt') is None)
    t = next(f[2] for f in l if f[0] == 'notes.txt'); r = a('PUT', '/api/file' + q + '&f=notes.txt', b'two\n', X_V32_Time=t)
    check('writing keeps the file\'s rights and leaves nothing beside it', r[0] == 200 and stat.S_IMODE(os.stat(P + '/notes.txt').st_mode) == 0o640 and not [f for f in os.listdir(P) if 'new' in f], (r, os.listdir(P)))
    check('... and not over what another program wrote', a('PUT', '/api/file' + q + '&f=notes.txt', b'three\n', X_V32_Time=t)[0] == 412 and read(P + '/notes.txt') == 'two\n')

    with sync_playwright() as pw:
        chromium = pw.chromium.launch(args=['--autoplay-policy=no-user-gesture-required']); context = chromium.new_context(viewport={'width': 1440, 'height': 900}); p = context.new_page()
        p.on('console', lambda m: m.type == 'error' and '412' not in m.text and print('  page says:', m.text[:300])); p.on('pageerror', lambda x: check('no page errors', False, str(x)))
        p.set_default_timeout(8000)
        by = lambda i: p.locator(':not(.machine *)[data-id="%s"]' % i); result = lambda: by('result').text_content()
        text = lambda: p.evaluate('window.v32ide.editor.text()'); ready = lambda: until(lambda: p.evaluate('!!window.v32ide'), 40)
        def edit(old, new): p.evaluate('([a, b]) => { const v = window.v32ide.editor.view, t = v.state.doc.toString(), at = t.indexOf(a); v.dispatch({ changes: { from: at, to: at + a.length, insert: b } }); }', [old, new])
        p.goto(once); check('the page opens with the first folder', ready() and by('projects').input_value() == 'game one', by('projects').input_value())
        check('the key does not stay in the address', '#' not in p.url and key not in p.url, p.url)
        check('the address works once', ask(shown, 'POST', '/api/start', X_V32_Ticket=once.split('=')[-1])[0] == 403)
        check('both folders are in the list', p.evaluate("[...document.querySelectorAll('[data-id=projects] option')].map(o => o.value)") == ['game one', 'two'])
        edit('color_blue', 'color_green'); check('what is typed is on the disk', until(lambda: 'color_green' in read(P + '/main.c')))
        write(P + '/main.c', main_c.replace('blue', 'yellow')); check('what another program writes is in the editor', until(lambda: 'color_yellow' in text()), text())
        write(P + '/gfx/new.txt', 'x\n'); check('a new file is in the list', until(lambda: p.locator('[data-file="gfx/new.txt"]').count() == 1))
        shutil.rmtree(P + '/gfx'); check('... and gone again', until(lambda: p.locator('[data-file="gfx/new.txt"]').count() == 0))
        p.evaluate("() => { const v = window.v32ide.editor.view; window.typing = setInterval(() => v.dispatch({ changes: { from: 0, insert: '/' } }), 100); }")
        time.sleep(.3); write(P + '/main.c', main_c.replace('blue', 'cyan'))
        time.sleep(1); p.evaluate('clearInterval(window.typing)'); asked = until(lambda: p.locator('dialog[open] [name=which]').count() > 0)      # it saves when the typing pauses
        check('both at once: it asks', asked); 
        if pictures: p.screenshot(path=pictures + '/local-both.png')
        p.locator('[name=which][value=theirs]').check(); p.locator('dialog button[value=yes]').click()
        check('... and takes the one that is wanted', until(lambda: text() == main_c.replace('blue', 'cyan') == read(P + '/main.c')), text()[:200])

        by('run').click(); check('Run, in the page', until(lambda: result().startswith('Built') and p.evaluate('Module.ccall("v32web_frames", "number", [], [])') > 30), result()); check('no window yet', not window())
        p.locator('body').click(position={'x': 5, 'y': 5}); p.evaluate('window.v32ide.editor.focus()'); p.keyboard.press('Control+Shift+Enter')
        check('Run in window: the window comes', until(window) and until(lambda: 'running in' in result()), result())
        n = p.evaluate('Module.ccall("v32web_frames", "number", [], [])'); time.sleep(.5); check('... and the page\'s own stops', p.evaluate('Module.ccall("v32web_frames", "number", [], [])') - n < 3)
        time.sleep(1.5)
        if pictures: p.screenshot(path=pictures + '/local-page.png')
        def color():
            subprocess.run(['import', '-window', window() or 'root', T + '/w.png'], env={**os.environ, 'DISPLAY': D}); return subprocess.run(['convert', T + '/w.png', '-crop', '1x1+200+200', 'txt:-'], capture_output=True, text=True).stdout
        check('it shows the program', until(lambda: '#00FFFF' in color(), 8), color()); check('with its memory card', os.path.exists(HOME + '/.local/v32emu/cards/game_one.memc'), os.listdir(HOME + '/.local/v32emu'))
        check('it is not among the cartridges played last', 'recent' not in read(HOME + '/.local/v32emu/settings'))
        edit('color_cyan', 'color_magenta'); by('window').click(); check('again, in the same window', until(lambda: '#FF00FF' in color(), 10), color())
        check('nothing was put into the project', sorted(os.listdir(P)) == ['.git', 'a', 'bin', 'link.txt', 'main.c', 'notes.txt', 'same.txt', 'up'], os.listdir(P))
        edit('color_magenta', 'nonsense'); by('window').click(); check('a program with an error does not start', until(lambda: 'Not built' in result())); edit('nonsense', 'color_blue')
        from Xlib import X, display, protocol
        d = display.Display(D); w = d.create_resource_object('window', int(window(), 16)); w.send_event(protocol.event.ClientMessage(window=w, client_type=d.intern_atom('WM_PROTOCOLS'), data=(32, [d.intern_atom('WM_DELETE_WINDOW'), X.CurrentTime, 0, 0, 0]))); d.sync()
        check('the window can be closed, and the IDE goes on', until(lambda: not window()) and e.p.poll() is None and a('GET', '/api/projects')[0] == 200)
        by('window').click(); check('... and comes back', until(window))
        own, given = HOME + '/.local/v32emu/cards/game_one.memc', b'V32-MEMC' + bytes(20) + b'\7' + bytes(0x100000 - 21)
        there = os.path.exists(own); os.path.exists(own) and os.remove(own); at = p.evaluate("document.querySelector('[data-id=projects]').title")
        open(at + '/start.memc', 'wb').write(given); until(lambda: p.evaluate("!!v32ide.files()['start.memc']")); by('window').click(); time.sleep(3)
        copy = HOME + '/.local/v32emu/ide/run/game_one/game_one.memc'
        check("the project's memory card is the one in the window", there and open(copy, 'rb').read()[:40] == given[:40] and not os.path.exists(own), (there, os.path.exists(copy), os.path.exists(own)))
        os.remove(at + '/start.memc'); until(lambda: not p.evaluate("!!v32ide.files()['start.memc']")); by('window').click(); check("... and without it the game's own again", until(lambda: os.path.exists(own)))
        def size(): g = display.Display(D).create_resource_object('window', int(window(), 16)).get_geometry(); return g.width, g.height
        def console(): w, h = size(); return h > w * .6            # the debugger's lines below the picture
        time.sleep(1); check('without breakpoints no debugger', not console() and not os.path.exists(HOME + '/.local/v32emu/ide/run/game_one/game_one.breakpoints'))
        g = p.locator('.cm-lineNumbers .cm-gutterElement', has_text='9').last.bounding_box(); p.mouse.click(g['x'] - 8, g['y'] + g['height'] / 2); time.sleep(.5)
        by('window').click(); check('a breakpoint of the editor holds there', until(lambda: console()) and (read(HOME + '/.local/v32emu/ide/run/game_one/game_one.breakpoints') or '') == 'main.c:9\n', (size(), read(HOME + '/.local/v32emu/ide/run/game_one/game_one.breakpoints')))
        time.sleep(3); subprocess.run(['import', '-window', window(), (pictures or T) + '/local-break.png'], env={**os.environ, 'DISPLAY': D})
        p.mouse.click(g['x'] - 8, g['y'] + g['height'] / 2); time.sleep(.5); by('window').click(); check('... and without it the debugger is gone', until(lambda: not console()), size())

        by('projects').select_option('two'); check('the other project', until(lambda: 'color_red' in text()))
        p.evaluate('window.v32ide.editor.go(9)'); by('options').click()
        p.locator('dialog [name=optimize]').select_option('-O2'); p.locator('dialog button[value=yes]').click(); time.sleep(.5)
        check('its options are kept with the program, not in the folder', '-O2' in ''.join(read(HOME + '/.local/v32emu/ide/about/' + f) for f in os.listdir(HOME + '/.local/v32emu/ide/about')) and os.listdir(Q) == ['main.c'])
        third = T + '/else where/three'; write(third + '/main.c', main_c); write(T + '/choice', third + '\n'); by('folder').click()
        check('Open folder: the system\'s dialog', until(lambda: by('projects').input_value() == 'three'), (by('projects').input_value(), p.locator('dialog').text_content()))
        write(T + '/choice', ''); by('new').click(); p.locator('dialog [name=name]').fill('fresh'); p.locator('dialog button[value=yes]').click()
        check('New: a folder among v32emu\'s own', until(lambda: by('projects').input_value() == 'fresh') and os.path.exists(HOME + '/.local/v32emu/projects/fresh/main.c'))
        p.reload(); check('the page can be loaded again', ready() and by('projects').input_value() == 'fresh', by('saved').text_content())
        if pictures: p.screenshot(path=pictures + '/local-fresh.png')
        by('add').click(); p.locator('dialog [name=name]').fill('gfx/ship.png'); p.locator('dialog button[value=yes]').click(); check('a picture is made on the disk', until(lambda: os.path.exists(HOME + '/.local/v32emu/projects/fresh/gfx/ship.png')))
        by('rename').click(); p.locator('dialog [name=name]').fill('gfx/boat.png'); p.locator('dialog button[value=yes]').click(); check('... and renamed', until(lambda: os.listdir(HOME + '/.local/v32emu/projects/fresh/gfx') == ['boat.png']))
        by('manage').click(); p.locator('dialog [name=which][value=three]').check(); check('Projects: with their folders', third in p.locator('dialog').inner_text(), p.locator('dialog').inner_text()); p.locator('dialog button[value=yes]').click(); time.sleep(.3)
        check('... which stay', 'stay as they are' in p.locator('dialog').inner_text() and 'no way back' not in p.locator('dialog').inner_text(), p.locator('dialog').inner_text()); p.locator('dialog button[value=yes]').click()
        check('... one leaves the list, not the disk', until(lambda: 'three' not in by('projects').locator('option').all_text_contents()) and os.path.exists(third + '/main.c') and by('projects').input_value() == 'fresh', by('projects').text_content())
        p2 = context.new_page(); p2.goto(shown.split('#')[0]); check('without the key a page says so', until(lambda: 'v32emu --ide' in (p2.locator('dialog').text_content() or ''))); p2.close()

        e.end(); check('Ctrl+C ends it', e.p.returncode == 0, e.p.returncode); check('the page says that it has ended', until(lambda: 'not running' in by('saved').text_content()), by('saved').text_content())
        e = Emulator('--no-browser'); shown = e.printed(); check('--no-browser opens none', not os.path.exists(T + '/opened')); check('the page says that the key is another now', until(lambda: 'started again' in by('saved').text_content()), by('saved').text_content())
        p.goto('about:blank'); p.goto(shown); check('without a folder: the project used last', ready() and by('projects').input_value() == 'fresh', by('projects').input_value())
        p.goto('about:blank'); check('without a page and a window it ends by itself', until(lambda: e.p.poll() is not None, 12)); chromium.close()
    e = Emulator(SDL_VIDEO_DRIVER='', DISPLAY='', XDG_RUNTIME_DIR=''); shown = e.printed(); key = shown.split('#key=')[-1]
    check('without a screen it serves too, and says that it has no window', json.loads(ask(shown, 'POST', '/api/start', X_V32_Key=key)[1] or '{}').get('window') is False, e.said())
    f = Emulator(); check('a second one takes the next port', urllib.parse.urlsplit(f.printed()).port == urllib.parse.urlsplit(shown).port + 1); f.end(); e.end()
    e = Emulator(T + '/nowhere', SDL_VIDEO_DRIVER='dummy'); e.p.wait(10); check('a folder that is not there', e.p.returncode != 0 and 'no folder' in e.said(), e.said())
finally:
    xvfb.kill(); subprocess.run(['pkill', '-f', HOME]); shutil.rmtree(T, ignore_errors=True)
print('%d failure(s)' % failures); sys.exit(bool(failures))
