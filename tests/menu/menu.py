#!/usr/bin/env python3
"""menu.py V32EMU BIOS TC: the desktop program's menu, its folders and memory cards, in a window on an X server of its own.
TC: a folder with compile, assemble, packrom and include/. Needs Xvfb, ImageMagick's import, and the Python packages python-xlib and pillow.
The full screen and the window's sizes are tried if the window manager openbox is there, the controllers if `make pads` has made v32emu-pads beside V32EMU."""
import os, shutil, subprocess, sys, tempfile, time
from PIL import Image
from Xlib import X, XK, display
from Xlib.ext import xtest
here = os.path.dirname(os.path.abspath(__file__))
emulator, bios, tc = map(os.path.abspath, sys.argv[1:4])
T = tempfile.mkdtemp(prefix='v32emu-menu-'); D = ':%d' % (90 + os.getpid() % 900)
failures = 0
def check(what, ok, detail=''):
    global failures
    failures += not ok
    print('%-6s%s%s' % ('ok' if ok else 'FAIL', what, '' if ok else ': %r' % (detail,)))
def run(*a): subprocess.run(a, cwd=T, check=True, stdout=subprocess.DEVNULL)
def cart(name, title):
    os.makedirs(os.path.dirname(os.path.join(T, name)) or T, exist_ok=True)
    open(os.path.join(T, 'd.xml'), 'w').write('<rom-definition version="1.0"><rom type="cartridge" title="%s" version="1.0" /><binary path="save.vbin" /><textures /><sounds /></rom-definition>' % title)
    run(tc + '/packrom', 'd.xml', '-o', name)
shutil.copy(here + '/save.c', T); run(tc + '/compile', 'save.c', '-o', 'save.asm'); run(tc + '/assemble', 'save.asm', '-o', 'save.vbin')
cart('one/game.v32', 'One'); cart('two/game.v32', 'Two')

server = subprocess.Popen(['Xvfb', D, '-screen', '0', '1400x900x24'], stderr=subprocess.DEVNULL); time.sleep(1)
def bright(e): i = e.picture().convert('RGB'); return any(i.getpixel((x, y)) == (255, 208, 96) for x in range(8, 60) for y in range(8, 26))      # amber in the first line of the corner

class Emulator:
    def __init__(self, home, *args, bios=bios, wait=6, program=emulator, **env):
        env = {**os.environ, 'DISPLAY': D, 'HOME': os.path.join(T, home), 'SDL_AUDIODRIVER': 'dummy', 'SDL_VIDEODRIVER': 'x11', 'V32EMU_LANG': 'en', **env}
        for k in ('V32BIOS', 'V32EMU_HOME', 'XDG_DATA_HOME'): env.pop(k, None)
        if env['V32EMU_LANG'] == '': del env['V32EMU_LANG']; env['LANG'] = 'C'
        os.makedirs(env['HOME'], exist_ok=True)
        self.p = subprocess.Popen([program, *(['-B', bios] if bios else []), *args], env=env, cwd=T, stderr=subprocess.DEVNULL); time.sleep(wait); self.d = display.Display(D)
    def press(self, name, down): xtest.fake_input(self.d, X.KeyPress if down else X.KeyRelease, self.d.keysym_to_keycode(XK.string_to_keysym(name))); self.d.sync(); time.sleep(.06)
    def key(self, *names):                             # held together
        for n in names: self.press(n, True)
        for n in reversed(names): self.press(n, False)
        time.sleep(.1)
    def keys(self, names): [self.key(n) for n in names.split()]
    def click(self, line, lines, button=1):            # line n of a page with so many lines, in a window of 1280 x 720
        x, y = self.at(); h = 24 + lines * 13 + 20; top = (360 - h) // 2
        xtest.fake_input(self.d, X.MotionNotify, x=x + 2 * 200, y=y + 2 * (top + 24 + line * 13 + 5)); self.d.sync(); time.sleep(.15)
        xtest.fake_input(self.d, X.ButtonPress, button); xtest.fake_input(self.d, X.ButtonRelease, button); self.d.sync(); time.sleep(.2)
    def window(self): return max((w for w in self.d.screen().root.query_tree().children), key=lambda w: w.get_geometry().width)
    def at(self): g = self.window().get_geometry(); return g.x, g.y
    def picture(self):
        time.sleep(.2); f = os.path.join(T, 'shot.png'); subprocess.run(['import', '-display', D, '-window', 'root', f], check=True)
        g = self.window().get_geometry(); return Image.open(f).convert('RGB').crop((g.x, g.y, g.x + g.width, g.y + g.height))
    def number(self, y, i=None):                       # the digits the program prints at 120, y: as a picture, to compare
        i = i or self.picture(); s = i.width / 640; return i.crop((int(118 * s), int(y * s), int(160 * s), int((y + 20) * s))).tobytes()
    def star(self):                                    # where the @ is
        i = self.picture(); s = i.width / 640; xs = [x for x in range(i.width) for y in range(int(200 * s), int(220 * s), 2) if i.getpixel((x, y))[0] > 200]; return round(min(xs) / s) if xs else None
    def end(self, how='Escape Up Return'):
        if how: self.keys(how)
        try: return self.p.wait(3)
        except subprocess.TimeoutExpired: self.p.kill(); self.p.wait(); return 'did not end'
at_home = lambda home, *f: os.path.join(T, home, '.local/v32emu', *f)
settings = lambda home: dict(l.split('=', 1) for l in open(at_home(home, 'settings')).read().splitlines() if '=' in l and l[0] != '#')
try:
    e = Emulator('a', 'one/game.v32'); first = e.picture(); n0, s2 = e.number(40, first), e.number(80, first)
    check('Esc, Quit', e.end() == 0); check('a card of its own is made in ~/.local/v32emu/cards', os.path.getsize(at_home('a', 'cards/game.memc')) == 8 + 0x100000)
    e = Emulator('a', 'one/game.v32'); x0 = e.star(); n1, s4 = e.number(40), e.number(80); check('what the program saved is there the next time', n1 != n0 and s4 != s2)
    e.key('F2'); time.sleep(4); n2 = e.number(40); check('and after F2', n2 not in (n0, n1) and e.number(80) == s4); e.p.kill(); e.p.wait()
    e = Emulator('a', 'one/game.v32'); e.key('F3'); check('F3: the load in the corner', e.picture().getpixel((6, 60)) != (0, 0, 255) or e.picture().getpixel((6, 10)) != (0, 0, 255)); e.key('F3'); check('and off', e.picture().getpixel((6, 10)) == (0, 0, 255) and settings('a')['load'] == '0'); e.p.kill(); e.p.wait()
    e = Emulator('a', '--turbo', 'one/game.v32'); e.key('F3'); check('--turbo: it says so in the corner', bright(e)); e.key('Escape'); e.keys('Up Up Up Up Return Down Down Down Down Down Down Down Return Escape Escape'); time.sleep(.5); check('off in the menu', not bright(e)); e.key('F3'); e.p.kill(); e.p.wait()
    e = Emulator('a', 'two/game.v32'); check('another cartridge called game.v32 has its own card', e.number(80) == s2 and os.path.exists(at_home('a', 'cards/game (Two).memc')), os.listdir(at_home('a', 'cards'))); e.end()

    e = Emulator('a', 'one/game.v32'); e.press('Right', True); time.sleep(1); e.press('Right', False); x1 = e.star(); check('it plays', x1 > 150, x1)
    e.key('Escape'); e.press('Right', True); time.sleep(.5); e.press('Right', False); check('the menu stops the game', not e.picture().getpixel((640, 360)) == (0, 0, 255)); e.keys('Down Down Down Down Return'); check('Save the state', os.path.exists(at_home('a', 'states/game-1.state')) and e.star() == x1, (e.star(), x1))
    time.sleep(.3); e.press('Right', True); time.sleep(.7); e.press('Right', False); x2 = e.star(); e.key('Escape'); e.keys('Down Down Down Down Down Return'); time.sleep(.3); x3 = e.star(); check('Load the state', x2 > x1 + 20 and x3 == x1, (x1, x2, x3))
    e.press('Right', True); time.sleep(.5); e.press('Right', False); check('and it goes on from there', e.star() > x1, e.star())
    e.key('Escape'); e.press('Return', True); time.sleep(.5); check('Enter on Go on playing is not Start', e.star() > x1); e.press('Return', False)
    e.key('Escape'); e.click(9, 11); check('the mouse: Save a picture', os.path.exists(at_home('a', 'screenshots/game-001.png')) and Image.open(at_home('a', 'screenshots/game-001.png')).size == (640, 360), os.listdir(at_home('a')))
    e.key('Escape'); e.keys('Down Down Down Down Down Down Return Down Return Down Return k'); check('another key for right', settings('a').get('key.Right') == 'K', settings('a')); e.keys('Escape Escape Escape'); x1 = e.star(); e.press('k', True); time.sleep(.5); e.press('k', False); check('and it works', e.star() > x1)
    e.key('Escape'); e.keys('Up Up Up Up Up Return Down Down Down Down Left Left'); check('the volume', settings('a').get('volume') == '90', settings('a')); e.keys('Up Up Up Left'); time.sleep(.3); check('the size of the window', e.window().get_geometry().width == 640 and settings('a')['size'] == '1', e.window().get_geometry().width); e.keys('Escape Escape'); check('Quit', e.end() == 0)
    if not shutil.which('openbox'): print('left out: the full screen and the sizes of the window (no openbox)')
    else:
        wm = subprocess.Popen(['openbox'], env={**os.environ, 'DISPLAY': D, 'HOME': T}, stderr=subprocess.DEVNULL); time.sleep(1)      # without a window manager there is no real full screen
        e = Emulator('a', 'one/game.v32'); wide = lambda: e.window().get_geometry().width // 10 * 10       # less openbox's border
        e.key('Control_L', '2'); time.sleep(.3); check('Ctrl+2', wide() == 1280 and settings('a')['size'] == '2', wide())
        e.key('Control_L', '9'); time.sleep(.3); check('one that does not fit becomes the largest that does', wide() == 640 * int(settings('a')['size']) and int(settings('a')['size']) < 9, (wide(), settings('a')['size'])); e.key('Control_L', '2'); time.sleep(.3)
        e.key('Control_L', 'f'); time.sleep(1); full = wide(); check('Ctrl+F: the full screen', settings('a')['fullscreen'] == '1' and full >= 1280, (full, settings('a')))
        e.key('Control_L', 'f'); time.sleep(1); check('... and back to the size before', settings('a')['fullscreen'] == '0' and wide() == 1280, (wide(), settings('a')))
        e.key('Escape'); e.key('Control_L', '1'); time.sleep(.5); check('Ctrl+1, with the menu open', wide() == 640 and settings('a')['size'] == '1', wide()); e.key('Escape')
        e.key('Control_L', 'f'); time.sleep(1); e.key('Control_L', '1'); time.sleep(1); check('Ctrl+1 from the full screen', settings('a')['fullscreen'] == '0' and wide() == 640, (wide(), settings('a'))); check('Quit', e.end() == 0)
        e = Emulator('a', 'one/game.v32', '--v32kbd'); held = lambda k: (e.key('Control_L', 'Alt_L', k), time.sleep(.4)); tabs = lambda: e.picture().crop((640, 0, 960, 34)).tobytes()
        held('grave'); one = tabs(); check('with a v32kbd Ctrl+Alt+` opens the debug panel', wide() == 970, wide()); held('2'); two = tabs(); held('4'); four = tabs(); held('1')
        check('... and Ctrl+Alt+1 to 4 are its pages, not sizes', len({one, two, four}) == 3 and tabs() == one and wide() == 970, wide())
        held('grave'); held('2'); check('without the panel Ctrl+Alt+2 is a size', wide() == 1280, wide()); held('1'); e.p.kill(); e.p.wait(); wm.kill(); wm.wait()
    e = Emulator('a', 'one/game.v32', V32EMU_LANG=''); check('the next time it is as it was left', e.window().get_geometry().width == 640); e.key('Escape'); e.keys('Up Up Up Up Return Right'); check('the language', settings('a').get('language') == 'es', settings('a')); e.keys('Escape Escape')
    e.key('Escape'); e.keys('Down Down Return End Up Return'); time.sleep(6); check('played last: the other one', settings('a')['recent.0'].endswith('two/game.v32'), settings('a')); check('Quit in Spanish', e.end() == 0)

    e = Emulator('b', wait=2); e.keys('Down Down Return Return'); check('without a cartridge the menu is open', e.p.poll() is None)
    os.symlink(os.path.join(T, 'one'), at_home('b', '..', '..', 'games')); e.keys('Escape Return Down g Return'); e.keys('g Return'); time.sleep(6); check('a cartridge from the list of files', settings('b').get('recent.0', '').endswith('games/game.v32') and settings('b')['folder'].endswith('games/'), settings('b'))
    e.press('Right', True); time.sleep(.5); e.press('Right', False); x1 = e.star(); c1, r1 = e.number(120), e.number(40)
    e.key('Escape'); e.keys('Down Down Down Return End Return Escape Escape'); check('the card is taken out while the game runs: MEM_Connected', e.number(120) != c1 and e.star() == x1)
    e.key('Escape'); e.keys('Down Down Down Return Down Down Return Escape Escape'); check('a new one is put in, and the game goes on', os.path.exists(at_home('b', 'cards/game-2.memc')) and e.number(120) == c1 and e.star() == x1, os.listdir(at_home('b', 'cards')))
    e.key('F2'); time.sleep(5); check('it is empty', e.number(80) == s2); e.key('Escape'); e.keys('Down Down Down Return Return Escape Escape'); e.key('F2'); time.sleep(5); check('each game its own again', e.number(80) == s4); check('Quit', e.end() == 0)
    open(at_home('b', 'cards/game.memc'), 'w').write('no card'); e = Emulator('b', 'one/game.v32'); check('a file that is no card: it plays without one, and leaves the file', e.star() == x0 and open(at_home('b', 'cards/game.memc')).read() == 'no card'); e.end()
    open(at_home('b', 'cards/game.memc'), 'w').close(); e = Emulator('b', 'one/game.v32'); check('an empty file is made a card', os.path.getsize(at_home('b', 'cards/game.memc')) == 8 + 0x100000); e.end()

    os.makedirs(os.path.join(T, 'c/.local/share/v32tools/v32emu')); shutil.copy(at_home('a', 'cards/game.memc'), os.path.join(T, 'c/.local/share/v32tools/v32emu/game.memc'))
    e = Emulator('c', 'one/game.v32', '--v32kbd'); check('a card from where it was before', e.number(80) == s4); e.key('Escape'); check('with a v32kbd Esc is for the program', e.star() == x0); e.key('Control_L', 'Escape'); check('Ctrl+Esc is not', e.star() is None or e.star() != x0, e.star()); check('Quit', e.end('Up Return') == 0)
    e = Emulator('c', 'one/game.v32', '--features=-menu'); check('without the menu Esc quits', e.end('Escape') == 0)
    # a BIOS that is found by itself: as `make install` leaves it
    os.makedirs(os.path.join(T, 'prefix/bin')); os.makedirs(os.path.join(T, 'prefix/Vircon32/Emulator/Bios')); shutil.copy(emulator, os.path.join(T, 'prefix/bin/v32emu')); shutil.copy(bios, os.path.join(T, 'prefix/Vircon32/Emulator/Bios/StandardBios.v32'))
    e = Emulator('d', 'one/game.v32', bios=None, program=os.path.join(T, 'prefix/bin/v32emu')); check('the BIOS in Vircon32/Emulator/Bios', e.star() == x0)
    where = settings('d').get('bios', ''); check('is written down in the settings, below a few words about them', where.endswith('prefix/Vircon32/Emulator/Bios/StandardBios.v32') and open(at_home('d', 'settings')).read().startswith('# '), where)
    # another one, from the menu: the console starts again, with the cartridge
    shutil.copy(bios, at_home('d', 'bios/StandardBios.v32')); open(at_home('d', 'settings'), 'a').write('# mine\n'); e.end(); e = Emulator('d', 'one/game.v32', bios=None, program=os.path.join(T, 'prefix/bin/v32emu')); e.press('Right', True); time.sleep(.5); e.press('Right', False); x1 = e.star()
    e.key('Escape'); e.keys('Up Up Up Up Return Down Return Down Return'); time.sleep(6); check('another BIOS: it starts again, with the cartridge', x1 != x0 and e.star() == x0, (x0, x1, e.star())); check('and it is the one from now on', settings('d')['bios'] == at_home('d', 'bios/StandardBios.v32'), settings('d')); check('a comment in the settings stays', '# mine' in open(at_home('d', 'settings')).read()); e.end()
    open(at_home('d', 'bios/StandardBios.v32'), 'wb').write(open(bios, 'rb').read()[:3000]); open(at_home('d', 'settings'), 'w').write('bios=%s\n' % where); e = Emulator('d', 'one/game.v32', bios=None, program=os.path.join(T, 'prefix/bin/v32emu')); e.key('Escape'); e.keys('Up Up Up Up Return Down Return Down Return'); time.sleep(6)
    e.keys('Escape Escape Escape') if e.star() != x0 else None; check('a BIOS that is cut short: the old one stays, and the cartridge', e.star() == x0 and settings('d')['bios'] == where, (e.star(), settings('d'))); e.end()
    shutil.copy(bios, at_home('d', 'bios/StandardBios.v32')); shutil.copy(bios, at_home('d', 'bios/Mine.v32')); e = Emulator('d', 'one/game.v32', bios=None, program=os.path.join(T, 'prefix/bin/v32emu')); e.key('Escape'); e.keys('Up Up Up Up Return Down Return Up Return'); time.sleep(6); check('another one of the user\'s, by its name', settings('d')['bios'] == at_home('d', 'bios/Mine.v32'), settings('d')); e.end()
    check('--version', subprocess.run([emulator, '--version'], capture_output=True, text=True).stdout.startswith('v32emu 20'))
    # settings for everyone on the computer cannot be tried here: their place is compiled in

    # controllers
    if not os.path.exists(emulator + '-pads'): print('left out: controllers (make pads)')
    else:
        pads = os.path.join(T, 'pads'); RIGHT = 14
        def pad(line, wait=.5): open(pads, 'a').write(line + '\n'); time.sleep(wait)
        def moves(e, n): x = e.star(); pad('%d %d 1' % (n, RIGHT)); pad('%d %d 0' % (n, RIGHT)); return e.star() != x
        def begin(*lines): open(pads, 'w').write(''.join(l + '\n' for l in lines)); return Emulator('p', 'one/game.v32', program=emulator + '-pads', PADS=pads)
        ids = lambda: {v.split(' ', 1)[1]: v.split()[0] for k, v in settings('p').items() if k.startswith('controller.')}
        e = begin('+ Red 1', '+ Blue 2'); check('the first controller plays gamepad 1, the second not', moves(e, 0) and not moves(e, 1)); check('nothing is written down unasked', not ids(), ids())
        pad('- 0'); pad('+ Red 1'); check('one that comes back has its gamepad again', moves(e, 2) and not moves(e, 1))
        e.key('Escape'); e.keys('Down Down Down Down Down Return Down Right'); e.keys('Escape Escape'); check('the menu: gamepad 1 is for the other one', moves(e, 1) and not moves(e, 2), ids()); check('and it is written down', ids() == {'Red': '2', 'Blue': '1'}, ids()); e.end()
        e = begin('+ Red 1', '+ Blue 2'); check('the next time too', moves(e, 1) and not moves(e, 0)); e.end()
        e = begin('+ Green 3'); check('an unknown one takes the first free gamepad', moves(e, 0)); pad('+ Blue 2'); check('and makes room for the one that has it', moves(e, 1) and not moves(e, 0)); e.end()
        e = begin('+ Green 3', '+ Green 3'); check('two of a kind', moves(e, 0) and not moves(e, 1)); e.key('Escape'); e.keys('Down Down Down Down Down Return Down Right'); e.keys('Escape Escape'); check('can be told apart in the menu', moves(e, 1) and not moves(e, 0), ids()); e.end()
finally:
    server.terminate(); shutil.rmtree(T, ignore_errors=True)
print('%d failures' % failures if failures else 'all is well'); sys.exit(failures > 0)
