#!/usr/bin/env python3
"""page.py WEB_BUILD ROMS V32IO_PROJECT DEBUG_CART_DIR [PICTURES_DIR]: the web page's devices and debugger, in Chromium (needs playwright).
ROMS is what the v32io project's tests/v32dev/rom/build-roms.sh made; DEBUG_CART_DIR has bench.v32, bench.vbin.debug and the
sources, as tests/debug.sh makes them from v32sim's tests/src."""
import functools, http.server, os, shutil, sys, tempfile, threading, time
from playwright.sync_api import sync_playwright
web, roms, io, bench = sys.argv[1:5]
pictures = sys.argv[5] if len(sys.argv) > 5 else None
W = tempfile.mkdtemp()
for f in ('embed.js', 'index.html'): shutil.copy(os.path.join(web, f), W)
for f in ('carts/console_test.v32', 'carts/serial_test.v32', 'demos/storage.v32'): shutil.copy(os.path.join(roms, f), W)
for f in ('v32kbd.v32', 'v32mouse.v32'): shutil.copy(os.path.join(io, 'lib/v32io/demos/bin', f), W)
for f in ('bench.v32', 'bench.vbin.debug', 'bench.vbin.sym', 'bench.lua', 'fact.lua'): shutil.copy(os.path.join(bench, f), W)
card = bytearray(b'V32-MEMC' + bytes(4 * 0x40000)); card[8 + 64 * 4] = 2          # the word that starts console_test
open(W + '/start.memc', 'wb').write(card)
open(W + '/notes.txt', 'wb').write(b'Hello from the page!\n' * 200)
def page_file(name, attributes): open(W + '/' + name, 'w').write('<!DOCTYPE html><meta charset="utf-8"><div data-v32emu %s></div><script src="embed.js"></script>' % attributes)
page_file('console.html', 'data-cart="console_test.v32" data-card="start.memc" data-dev-2="serial:host" data-features="status"')
page_file('disk.html', 'data-cart="storage.v32" data-dev-0="storage:notes.txt,bytes" data-storage="disk"')
page_file('kbd.html', 'data-cart="v32kbd.v32" data-keyboard data-features="panel"')
page_file('debug.html', 'data-cart="bench.v32" data-debug="bench.vbin.debug,bench.vbin.sym,bench.lua,fact.lua"')
shutil.copy(W + '/bench.v32', W + '/slow.v32')
page_file('slow.html', 'data-cart="slow.v32"')
page_file('play.html', 'data-cart="bench.v32" data-play')
page_file('splash.html', 'data-cart="bench.v32" data-play data-picture="dot.svg"')
page_file('splash2.html', 'data-cart="bench.v32" data-play="Go" data-title="A &lt;b&gt;name" data-picture="nothing.png"')
open(W + '/dot.svg', 'w').write('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="9"><rect width="16" height="9" fill="red"/></svg>')
page_file('gone.html', 'data-cart="nothing.v32"')
page_file('mouse.html', 'data-cart="v32mouse.v32" data-mouse="4"')
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def copyfile(self, source, out):                   # slow.v32 comes a piece at a time, and stays open until the test lets it go
        if not self.path.startswith('/slow.v32'): return super().copyfile(source, out)
        data = source.read(); half = len(data) // 2
        out.write(data[:half]); out.flush(); let_go.wait(60); out.write(data[half:])
let_go = threading.Event()
server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=W))
threading.Thread(target=server.serve_forever, daemon=True).start()
at = 'http://127.0.0.1:%d/' % server.server_port
failures = 0
def check(what, ok, detail=''):
    global failures
    failures += not ok
    print('%-6s%s%s' % ('ok' if ok else 'FAIL', what, '' if ok else ': %r' % (detail,)))
def until(f, seconds=20):
    end = time.time() + seconds
    while time.time() < end:
        if f(): return True
        time.sleep(.1)
    return False
def picture(p, name):
    if pictures: p.screenshot(path=os.path.join(pictures, name + '.png'))
FILE = '(f) => { try { return new TextDecoder().decode(Module.FS.readFile(f)); } catch (e) { return ""; } }'
PORT = '(d) => Module.ccall("v32web_" + d + "_port", "number", [], [])'
running = lambda p: until(lambda: p.evaluate('!!(window.Module && Module.ccall && Module.HEAPU8) && document.querySelector("[data-id=start]").hidden'))

with sync_playwright() as pw:
    chromium = pw.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
    context = chromium.new_context(viewport={'width': 1100, 'height': 900})
    p = context.new_page()
    p.on('console', lambda m: m.type in ('error',) and print('  page says:', m.text[:300]))

    p.goto(at + 'console.html'); running(p)
    text = lambda: p.locator('.terminals pre').text_content()
    check('terminal: the program\'s prompt', until(lambda: 'READY' in text()), text())
    p.locator('.terminals input').fill('ping'); p.locator('.terminals input').press('Enter')
    check('terminal: the program answers', until(lambda: 'echo:ping' in text()), text())
    check('terminal: no Devices button when the page leaves it out', p.locator('[data-id=devices]').count() == 0)
    picture(p, 'terminal')

    p.goto(at + 'disk.html'); running(p)
    check('disk: the page\'s file', until(lambda: p.evaluate(FILE, '/disks/notes.txt').startswith('Hello from the page!')))
    p.wait_for_timeout(5000); p.locator('canvas').click()
    p.keyboard.down('x'); p.wait_for_timeout(200); p.keyboard.up('x')
    check('disk: the program wrote to it', until(lambda: not p.evaluate(FILE, '/disks/notes.txt').startswith('Hello from the page!')))
    picture(p, 'disk')
    now = p.evaluate(FILE, '/disks/notes.txt')
    p.wait_for_timeout(3500); p.reload(); running(p)
    check('disk: kept after a reload', p.evaluate(FILE, '/disks/notes.txt') == now)
    p.locator('[data-id=devices]').click(); picture(p, 'devices')
    with p.expect_download() as d: p.locator('[data-saved="0"]').click()
    check('disk: saved to a file', open(d.value.path(), 'rb').read().decode('latin-1') == now)

    p.goto(at + 'kbd.html'); running(p); p.wait_for_timeout(5000); p.locator('canvas').click()
    p.keyboard.type('Hello, World! `~ x/2', delay=60)
    p.keyboard.press('Enter'); p.keyboard.press('Tab')
    check('keyboard: on gamepad 3 unless the page says otherwise', p.evaluate(PORT, 'keyboard') == 2)
    check('keyboard: typing did not leave the screen', p.evaluate('document.activeElement.id') == 'canvas')
    p.keyboard.press('Control+Alt+k')
    check('keyboard: Ctrl+Alt+K does nothing where the page leaves devices out', p.evaluate(PORT, 'keyboard') == 2)
    p.wait_for_timeout(500); picture(p, 'keyboard')

    p.goto(at + 'mouse.html'); running(p); p.wait_for_timeout(5000)
    b = p.locator('canvas').bounding_box(); x, y = b['x'] + 300, b['y'] + 200
    p.mouse.move(x, y); p.mouse.click(x, y)
    check('mouse: a click takes it', until(lambda: p.evaluate('document.pointerLockElement === document.querySelector("canvas")'), 5))
    p.mouse.down()
    for i in range(40): p.mouse.move(x + 5 * i, y + 3 * i); p.wait_for_timeout(20)
    p.mouse.up(); p.wait_for_timeout(300); picture(p, 'mouse')
    p.keyboard.press('Control+Alt+Shift')
    check('mouse: Ctrl+Alt gives it back', until(lambda: p.evaluate('!document.pointerLockElement'), 5))

    p.goto(at + 'index.html?cart=v32kbd.v32'); running(p)
    p.locator('[data-id=devices]').click(); p.locator('[data-id=keyboard]').select_option('3')
    p.locator('[data-dev="1"]').select_option('host')
    check('choice: a terminal appears', p.locator('.terminals .terminal').count() == 1)
    p.locator('[data-dev="2"]').select_option('new')
    check('choice: a new disk', p.evaluate('Module.FS.stat("/disks/v32kbd-2.img").size') == 16384 * 512)
    p.locator('canvas').click(); p.keyboard.press('Control+Alt+m'); p.wait_for_timeout(4000)
    p.reload(); running(p); p.wait_for_timeout(500)
    got = [p.evaluate(PORT, 'keyboard'), p.evaluate(PORT, 'mouse'), p.locator('.terminals .terminal').count(), p.locator('[data-dev="2"]').evaluate('e => e.selectedOptions[0].textContent')]
    check('choice: remembered for the cartridge', got == [3, 0, 1, 'v32kbd-2.img'], got)
    p.goto(at + 'index.html?cart=v32mouse.v32'); running(p); p.wait_for_timeout(500)
    got = [p.evaluate(PORT, 'keyboard'), p.locator('.terminals .terminal').count()]
    check('choice: another cartridge has its own', got == [-1, 0], got)

    p.goto(at + 'debug.html'); running(p); p.wait_for_timeout(1500)
    log = lambda: p.locator('.debugger pre').text_content()
    def say(text): p.locator('[data-id=debugline]').fill(text); p.locator('[data-id=debugline]').press('Enter')
    p.locator('[data-id=debugger]').click()
    check('debugger: opens, and says that the program has ended', until(lambda: 'the program has ended' in log()), log())
    say('set mode = src'); say('break fact.lua:3')
    check('debugger: knows the lines', until(lambda: '(fact.lua:3 in fact)' in log()), log())
    p.locator('[data-id=restart]').click()
    check('debugger: the breakpoint stops a restarted program', until(lambda: '[breakpoint] triggered' in log()), log())
    p.locator('[data-do=x]').click(); p.locator('[data-id=debugline]').press('F10'); say('bt')
    check('debugger: Next, F10, and the calls', until(lambda: 'return n * m' in log() and '#0  main (bench.lua:11)' in log()), log())
    picture(p, 'debugger')
    p.locator('[data-id=leave]').click()
    check('debugger: Close', until(lambda: p.locator('.debugger').is_hidden(), 5))
    p.goto(at + 'index.html'); until(lambda: 'drop it' in p.locator('[data-id=hint]').text_content())
    p.locator('[data-id=file]').set_input_files([os.path.join(bench, f) for f in ('bench.lua', 'bench.v32', 'fact.lua', 'bench.vbin.debug')]); running(p)
    p.locator('canvas').click(); p.wait_for_timeout(1500); p.keyboard.press('F9')
    until(lambda: 'v32sim' in log() or '[' in log()); say('list bench.lua:3')
    check('debugger: files opened together', until(lambda: 'local s = a + b' in log()), log())

    p.goto(at + 'slow.html'); bar = p.locator('[data-id=loading]')
    held = lambda: p.evaluate('!!(window.Module && Module.ccall && Module.HEAPU8) && Module.ccall("v32web_held", "number", [], [])')
    check('loading: the BIOS runs while the cartridge comes, then waits for it', until(held) and p.evaluate('Module.ccall("v32web_frames", "number", [], [])') < 600)
    check('loading: how much has come', until(lambda: 'Loading slow' in bar.text_content() and ' of ' in bar.text_content()) and bar.is_visible(), bar.text_content())
    p.keyboard.press('F9'); p.wait_for_timeout(300); check('loading: no debugger yet', p.locator('.debugger').is_hidden())
    picture(p, 'loading')
    let_go.set(); check('loading: then it plays', until(lambda: not held() and bar.is_hidden()))
    p.locator('[data-id=restart]').click(); p.wait_for_timeout(500); check('loading: and restarts', not held() and p.evaluate('Module.ccall("v32web_frames", "number", [], [])') < 60)
    p.locator('[data-id=reload]').click(); check('loading: Reload', until(lambda: bar.is_hidden() and not held() and p.locator('[data-id=start]').is_hidden()))
    p.goto(at + 'gone.html'); check('loading: a cartridge that is not there', until(lambda: 'Could not load nothing.v32' in p.locator('[data-id=hint]').text_content() and p.locator('[data-id=start]').is_visible()))
    chromium.close()

    chromium = pw.chromium.launch(args=['--autoplay-policy=document-user-activation-required'], ignore_default_args=['--mute-audio'])
    p = chromium.new_page()
    # (Playwright's own questions count as a click for Chromium, so the page itself watches for the note)
    p.add_init_script("setInterval(() => { const b = document.querySelector('[data-id=quiet]'); if (b && !b.hidden && b.offsetWidth) window.noted = true; }, 50)")
    p.goto(at + 'debug.html'); time.sleep(3)
    note = p.locator('[data-id=quiet]')
    check('sound: a note while the browser keeps the page silent', until(lambda: p.evaluate('window.noted === true'), 3))
    p.locator('.status').click(); check('sound: a click anywhere in the page is enough', until(note.is_hidden) and p.evaluate('Module.SDL3.audioContext.state') == 'running')
    p.goto(at + 'play.html'); play = p.locator('.start button.main')
    check('sound: a Play button first, if the page wants one', until(play.is_visible) and play.text_content() == 'Play'); p.wait_for_timeout(1000)
    play.click(); check('sound: ... and then it is there from the start', running(p) and until(lambda: p.evaluate('Module.SDL3.audioContext.state') == 'running', 3) and note.is_hidden())
    title = open(W + '/bench.v32', 'rb').read()[16:80].split(b'\0')[0].decode().strip(); name = p.locator('[data-id=name]'); behind = p.locator('[data-id=picture]')
    p.goto(at + 'splash.html'); check('splash: the title from the cartridge, the logo, the version', until(lambda: play.is_visible() and name.text_content() == title) and p.locator('.splash .logo').is_visible() and p.locator('.splash small').text_content().startswith('v32emu 2'), name.text_content())
    check('splash: the picture', until(behind.is_visible)); picture(p, 'splash')
    p.goto(at + 'splash2.html'); check('splash: a title and a text of the page\'s own', until(play.is_visible) and name.text_content() == 'A <b>name' and play.text_content() == 'Go')
    p.wait_for_timeout(500); check('splash: a picture that is missing', behind.is_hidden())
    play.click(); check('splash: gone when the game starts', running(p) and p.locator('[data-id=start]').is_hidden())
    chromium.close()
shutil.rmtree(W)
sys.exit(failures != 0)
