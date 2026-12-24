#!/usr/bin/env python3
"""ide_page.py WEB_BUILD [PICTURES_DIR [SOUNDS_DIR]]: the IDE in Chromium (needs playwright): writing, errors, running, breakpoints, projects."""
import functools, http.server, json, os, sys, threading, time, zipfile
from playwright.sync_api import sync_playwright
web = sys.argv[1]; pictures = sys.argv[2] if len(sys.argv) > 2 else None
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=web))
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
def wait(page, test): return until(lambda: page.evaluate(test), 30)
def picture(p, name):
    if pictures: p.screenshot(path=os.path.join(pictures, name + '.png'))
with sync_playwright() as pw:
    chromium = pw.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
    context = chromium.new_context(viewport={'width': 1440, 'height': 900}); p = context.new_page()
    p.on('console', lambda m: m.type == 'error' and print('  page says:', m.text[:300])); p.on('pageerror', lambda e: print('  page error:', e))
    by = lambda i: p.locator(':not(.machine *)[data-id="%s"]' % i)
    def ready(): return until(lambda: p.evaluate('!!window.v32ide'), 30)
    def result(): return by('result').text_content()
    def new(name, kind):
        by('new').click(); p.locator('dialog [name=name]').fill(name); p.locator('dialog [value="%s"]' % kind).first.check(); p.locator('dialog button[value=yes]').click()
        until(lambda: by('projects').input_value().startswith(name))
    stopped = lambda: p.evaluate('window.v32ide.stoppedAt()')
    frames = lambda: p.evaluate('!(window.Module && Module.ccall) ? 0 : Module.ccall("v32web_frames", "number", [], [])')
    def write(text): p.evaluate('t => { const v = window.v32ide.editor.view; v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: t } }); }', text)

    p.goto(at + 'ide.html'); check('starts, with a first project', ready() and by('projects').input_value() == 'hello')
    picture(p, 'ide-start')
    by('run').click(); check('Run builds and starts it', until(lambda: result() == 'Built' and frames() > 60), result())
    p.wait_for_timeout(1000); picture(p, 'ide-hello'); 

    good = p.evaluate('window.v32ide.editor.text()')
    write(good.replace('y += 3 * dy;', 'y += 3 * speed;'))
    p.evaluate('window.v32ide.editor.focus()'); p.keyboard.press('Control+Enter'); check('an error is shown', until(lambda: 'Not built: 1 error' in result()), result())
    check('... at its line', 'main.c:' in by('messages').text_content() and p.locator('.cm-lintRange-error').count() > 0, by('messages').text_content())
    picture(p, 'ide-error'); write(good)

    new('ball', 'sprite'); check('a project from a template', p.locator('[data-file="ball.png"]').count() == 1)
    p.locator('[data-file="ball.png"]').click(); check('pictures open in the texture editor', until(lambda: p.evaluate('(window.v32ide.studio("pixels").size() || {}).width') == 32))
    p.wait_for_timeout(400); picture(p, 'ide-picture')
    c = p.locator('.art canvas').first.bounding_box(); before = p.evaluate("[...window.v32ide.files()['ball.png']].join()"); p.keyboard.press('b')
    p.mouse.move(c['x'] + c['width'] / 2, c['y'] + c['height'] / 2); p.mouse.down(); p.mouse.move(c['x'] + c['width'] / 2 + 60, c['y'] + c['height'] / 2 + 20, steps=5); p.mouse.up()
    check('... and what is drawn is saved', until(lambda: p.evaluate("[...window.v32ide.files()['ball.png']].join()") != before and by('saved').text_content() == 'saved'))
    p.locator('.art canvas').first.press('g'); p.wait_for_timeout(200); picture(p, 'ide-regions')
    by('wide').click(); p.wait_for_timeout(300); picture(p, 'ide-wide'); check('Wide puts the emulator away', p.locator('.machine').is_hidden()); by('wide').click()
    p.locator('[data-file="main.c"]').click()
    n = p.evaluate('window.v32ide.editor.text()').split('\n').index('        b->dy = -b->dy;') + 1
    p.evaluate('n => window.v32ide.editor.go(n)', n); p.wait_for_timeout(200)
    b = p.locator('.cm-lineNumbers .cm-gutterElement', has_text=str(n)).first.bounding_box()
    p.mouse.click(b['x'] - 9, b['y'] + 8); check('a click beside the line sets a breakpoint', p.locator('.cm-breaks .set:not([style*=hidden])').count() == 1)
    by('run').click(); check('the program stops there', until(lambda: stopped() and stopped()['line'] == n), stopped())
    check('... and the line is marked', p.locator('.cm-here').count() == 1); p.wait_for_timeout(500); picture(p, 'ide-stopped')
    p.keyboard.press('F10'); check('F10 in the editor goes on by a line', until(lambda: stopped() and stopped()['line'] == n + 1), stopped())
    b = p.locator('.cm-breaks .set:not([style*=hidden])').first.bounding_box(); p.mouse.click(b['x'] + 8, b['y'] + 8)
    check('the breakpoint goes', p.locator('.cm-breaks .set:not([style*=hidden])').count() == 0)
    p.evaluate('window.v32ide.editor.focus()'); p.keyboard.press('F9'); f = frames(); check('F9: on it goes', until(lambda: frames() > f + 100), frames() - f)
    check('... with no line marked', until(lambda: p.locator('.cm-here').count() == 0))

    new('lua', 'luasprite'); by('run').click(); f = 0; check('Lua runs, with a sprite', until(lambda: result() == 'Built' and frames() > 30), result() + by('log').text_content())
    p.wait_for_timeout(1200); picture(p, 'ide-lua'); good = p.evaluate('window.v32ide.editor.text()')
    write(good.replace('sfx.play(bounce_sound)', 'nothing(bounce_sound)')); by('build').click()
    n = good.split('\n').index('            sfx.play(bounce_sound)') + 1
    check('... its errors are at their lines', until(lambda: 'Not built' in result()) and 'main.lua:%d' % n in by('messages').text_content(), by('messages').text_content()); write(good)
    p.evaluate('n => window.v32ide.editor.go(n)', n - 1); p.wait_for_timeout(200); b = p.locator('.cm-lineNumbers .cm-gutterElement', has_text=str(n - 1)).first.bounding_box(); p.mouse.click(b['x'] - 9, b['y'] + 8)
    by('run').click(); check('... and breakpoints stop it', until(lambda: stopped() and stopped()['file'].endswith('main.lua') and stopped()['line'] == n - 1) and ' in main)' in p.locator('.debugger pre').text_content()[-400:], stopped()); p.wait_for_timeout(300); picture(p, 'ide-lua-stopped')
    new('sharp', 'cs'); by('run').click(); check('C# runs, with a sprite, a sound and music', until(lambda: result() == 'Built' and frames() > 30), result() + by('log').text_content())
    p.wait_for_timeout(1000); picture(p, 'ide-cs'); good = p.evaluate('window.v32ide.editor.text()')
    n = good.split('\n').index('        X += dx;') + 1; write(good.replace('        X += dx;', '        X += ddx;')); by('build').click()
    check('... its errors are at their lines', until(lambda: 'Not built' in result()) and 'main.cs:%d' % n in by('messages').text_content(), by('messages').text_content()); write(good)
    p.evaluate('n => window.v32ide.editor.go(n)', n); p.wait_for_timeout(200); b = p.locator('.cm-lineNumbers .cm-gutterElement', has_text=str(n)).first.bounding_box(); p.mouse.click(b['x'] - 9, b['y'] + 8)
    by('run').click(); check('... and breakpoints stop it', until(lambda: stopped() and stopped()['file'].endswith('main.cs') and stopped()['line'] == n), stopped())
    # music and sounds in editors of their own; what is written there is what is built
    p.wait_for_timeout(400); p.locator('[data-file="tunes.tone"]').click(); check('.tone opens in the music editor', until(lambda: p.locator('[data-studio=tone]').is_visible())); p.wait_for_timeout(1200); picture(p, 'ide-tone')
    p.locator('[data-file="bounce.wav"]').click(); check('.wav opens in the sound editor', until(lambda: p.locator('[data-studio=wave]').is_visible() and p.evaluate('window.v32ide.studio("wave").samples()?.length ?? 0') == 2 * 5292), p.evaluate('window.v32ide.studio("wave").samples()?.length ?? 0')); p.wait_for_timeout(300); picture(p, 'ide-wave')
    if len(sys.argv) > 3:                               # tests/sounds.sh's files: every kind builds, or says why not
        def with_sound(f):
            by('pick').set_input_files(os.path.join(sys.argv[3], f)); until(lambda: by('file').text_content() == f); p.wait_for_timeout(200)
            p.locator('[data-file="main.cs"]').click(); write(good.replace('bounce.wav', f)); by('build').click(); until(lambda: result() not in ('', 'Building…') and (f in by('messages').text_content() or result().startswith('Built')))
            return result() + ' ' + by('messages').text_content()
        for f in ('ima_22k.wav', 'f64.wav', 't.aiff', 'ima_wrongfact.wav', 't.opus', 't.m4a', 't.wma'): got = with_sound(f); check('a sound file: ' + f, got.startswith('Built'), got)
        got = with_sound('bad-lfs.wav'); check('a sound file that is none', 'Git LFS' in got, got)
        p.locator('[data-file="t.wma"]').click(); check('... and WMA opens in the sound editor', until(lambda: p.evaluate('window.v32ide.studio("wave").samples()?.length ?? 0') > 80000), p.evaluate('window.v32ide.studio("wave").samples()?.length ?? 0'))
    for kind, title, file, line, wrong in (('cxx', 'C++', 'main.cpp', '        x += dx;', '        x += ddx;'), ('bas', 'BASIC', 'main.bas', '        y = y + dy', '        y = y + + * dy')):
        new(kind, kind); by('run').click(); check(title + ' runs, with a sprite and a sound', until(lambda: result() == 'Built' and frames() > 30), result() + by('log').text_content())
        p.wait_for_timeout(800); picture(p, 'ide-' + kind); good = p.evaluate('window.v32ide.editor.text()'); n = good.split('\n').index(line) + 1; write(good.replace(line, wrong)); by('build').click()
        check('... its errors are at their lines', until(lambda: 'Not built' in result()) and '%s:%d' % (file, n) in by('messages').text_content(), by('messages').text_content()); write(good)
        p.evaluate('n => window.v32ide.editor.go(n)', n); p.wait_for_timeout(200); b = p.locator('.cm-lineNumbers .cm-gutterElement', has_text=str(n)).first.bounding_box(); p.mouse.click(b['x'] - 9, b['y'] + 8)
        by('run').click(); check('... and breakpoints stop it', until(lambda: stopped() and stopped()['file'].endswith(file) and stopped()['line'] == n), stopped()); p.wait_for_timeout(300); picture(p, 'ide-%s-stopped' % kind)
        words = p.evaluate('f => window.v32ide.words(f).map(w => w.label)', file); check('... and its words are offered', ('SPRITEDEF' if kind == 'bas' else 'TextureScope') in words and len(words) > 150, len(words))
    new('letters', 'asm'); by('run').click(); f = frames(); check('assembly runs', until(lambda: result() == 'Built' and frames() > 30), result())
    p.evaluate('window.v32ide.editor.go(20)')
    p.reload(); check('after a reload it is there again', ready() and by('projects').input_value() == 'letters' and by('file').text_content() == 'main.asm', by('projects').input_value())
    by('projects').select_option('ball'); until(lambda: p.locator('[data-file="ball.png"]').count() == 1)
    with p.expect_download() as d: by('zip').click()
    z = zipfile.ZipFile(d.value.path()); check('Export: a good .zip', z.testzip() is None and sorted(z.namelist()) == ['ball.png', 'ball.regions', 'ball_regions.h', 'bounce.wav', 'main.c'], z.namelist())
    packed = '/tmp/ide-test.zip'
    with zipfile.ZipFile(packed, 'w', zipfile.ZIP_DEFLATED) as o:
        for name in z.namelist(): o.writestr('some-folder/' + name.replace('ball.png', 'gfx/ball.png'), z.read(name))
    by('pick').set_input_files(packed); check('Import: a compressed .zip becomes a project', until(lambda: by('projects').input_value() == 'ide-test' and p.locator('[data-file="gfx/ball.png"]').count() == 1))
    by('build').click(); check('... which builds, the picture found in its folder', until(lambda: result().startswith('Built')), result() + by('log').text_content())
    with p.expect_download() as d: by('rom').click()
    check('Get .v32: a cartridge', open(d.value.path(), 'rb').read(8) == b'V32-CART')
    by('options').click(); p.locator('dialog [name=name]').fill('renamed'); p.locator('dialog button[value=yes]').click()
    check('a project can be renamed', until(lambda: by('projects').input_value() == 'renamed' and p.locator('[data-file="main.c"]').count() == 1))
    by('options').click(); p.locator('dialog [name=gone]').check(); p.locator('dialog button[value=yes]').click(); p.wait_for_timeout(300); p.locator('dialog button[value=yes]').click()
    check('... and deleted', until(lambda: 'renamed' not in by('projects').text_content()))
    # a breakpoint set and taken away while the program runs, in a project of two files
    new('two', 'c'); by('add').click(); p.locator('dialog [name=name]').fill('src/more.c'); p.locator('dialog button[value=yes]').click(); until(lambda: by('file').text_content() == 'src/more.c')
    write('int count;\nint more( int n )\n{\n    count += n;\n    return count;\n}\n')
    p.locator('[data-file="main.c"]').click(); write(p.evaluate('window.v32ide.editor.text()').replace('void main', 'int more( int n );\nvoid main').replace('int dx, dy;', 'int dx, dy; more( 1 );'))
    by('run').click(); check('two files are one program', until(lambda: result() == 'Built' and frames() > 30), result() + by('log').text_content())
    p.locator('[data-file="src/more.c"]').click(); b = p.locator('.cm-lineNumbers .cm-gutterElement', has_text='4').first.bounding_box(); p.mouse.click(b['x'] - 9, b['y'] + 8)
    check('a breakpoint set while it runs stops it', until(lambda: stopped() and stopped()['line'] == 4), stopped())
    p.locator('[data-file="main.c"]').click(); p.evaluate('window.v32ide.editor.focus()'); p.keyboard.press('F9')
    check('... and again; the file it stopped in is shown', until(lambda: by('file').text_content() == 'src/more.c' and p.locator('.cm-here').count() == 1), [stopped(), by('file').text_content()])
    p.locator('.cm-breaks .set:not([style*=hidden])').first.click(); p.wait_for_timeout(300); p.evaluate('window.v32ide.editor.focus()'); p.keyboard.press('F9'); f = frames(); check('... and taken away does not', until(lambda: frames() > f + 60))
    # a folder dropped on the page
    p.evaluate('''() => { const file = (name, text) => ({ name, isFile: true, file: ok => ok(new File([text], name)) }), dir = (name, list) => ({ name, isDirectory: true, createReader() { let once = list; return { readEntries: ok => { ok(once); once = []; } }; } });
        const e = new Event('drop', { bubbles: true, cancelable: true }); e.dataTransfer = { files: [new File([], 'x')], items: [{ webkitGetAsEntry: () => dir('mygame', [file('main.c', '#include "lib/a.h"\\nvoid main( void ) { a(); }'), file('.DS_Store', ''), dir('lib', [file('a.h', 'void a() {}')])]) }] };
        document.querySelector('aside').dispatchEvent(e); }''')
    check('a folder that is dropped becomes a project', until(lambda: by('projects').input_value() == 'mygame' and p.locator('#x, [data-file]').count() == 2), p.locator('[data-file]').all_text_contents())
    by('build').click(); check('... and builds', until(lambda: result().startswith('Built')), result())
    # a browser without showDirectoryPicker, as Firefox: the folder is copied
    q = context.new_page(); q.add_init_script('delete window.showDirectoryPicker'); q.goto(at + 'ide.html'); q.wait_for_function('!!window.v32ide')
    import tempfile
    with tempfile.TemporaryDirectory() as t:
        for f, text in (('main.c', '#include "src/a.h"\nvoid main( void ) { a(); }\n'), ('src/a.h', 'void a() {}\n'), ('obj/old.asm', 'x\n')): os.makedirs(os.path.dirname(t + '/copied/' + f), exist_ok=True); open(t + '/copied/' + f, 'w').write(text)
        check('without folder access: the button says Import folder', 'Import folder' in q.locator('[data-id=folder]').text_content()); q.locator('[data-id=pickfolder]').set_input_files(t + '/copied')
        check('... and makes a project of a copy, without obj/', until(lambda: q.locator('[data-id=projects]').input_value() == 'copied' and q.evaluate('Object.keys(window.v32ide.files()).sort().join()') == 'main.c,src/a.h'), q.evaluate('Object.keys(window.v32ide.files()).join()'))
    q.close()
    # a folder on disk, with the browser's private file system in its place
    disk = "(async (f, t) => { const d = await navigator.storage.getDirectory(), h = await d.getFileHandle(f, { create: true }); if (t !== undefined) { const w = await h.createWritable(); await w.write(t); await w.close(); } return (await h.getFile()).text(); })"
    p.evaluate(disk + "('main.c', 'void main( void ) {}\\n')"); p.evaluate('window.showDirectoryPicker = () => navigator.storage.getDirectory()')
    by('folder').click(); check('a folder opens', until(lambda: p.evaluate('Object.keys(window.v32ide.files()).join()') == 'main.c' and 'void main( void ) {}' in p.evaluate('window.v32ide.editor.text()')), p.evaluate('Object.keys(window.v32ide.files()).join()'))
    write('void main( void ) { int here; }\n'); check('what is written goes to it', until(lambda: 'here' in p.evaluate(disk + "('main.c')"), 5))
    p.wait_for_timeout(50); p.evaluate(disk + "('main.c', 'void main( void ) { int elsewhere; }\\n')"); p.evaluate(disk + "('one.lev', '###\\n')"); p.evaluate(disk + "('old.v32', 'x')"); by('build').click()
    check('what another editor wrote is built', until(lambda: 'elsewhere' in p.evaluate('window.v32ide.editor.text()') and result().startswith('Built')), result())
    check('files of the project\'s own kinds are there, cartridges are not', p.evaluate('Object.keys(window.v32ide.files()).sort().join()') == 'main.c,one.lev', p.evaluate('Object.keys(window.v32ide.files()).join()'))
    write('embedded int[1] level = "one.lev";\nvoid main( void ) { int x = level[ 0 ]; }\n'); by('options').click(); p.locator('dialog [name=stock]').check(); p.locator('dialog button[value=yes]').click(); p.wait_for_timeout(200); by('build').click()
    check('... and can be embedded', until(lambda: result().startswith('Built')), result() + by('log').text_content()); p.locator('[data-file="one.lev"]').click(); check('... and read, if they are text', until(lambda: p.evaluate('window.v32ide.editor.text()') == '###\n'))
    # the other languages: chosen in the menu, by the page, and by the browser
    q = context.new_page(); q.goto(at + 'ide.html'); q.wait_for_function('!!window.v32ide'); q.locator('header [data-id=language]').select_option('es'); q.wait_for_function("document.querySelector('[data-id=run]')?.textContent === 'Ejecutar' && !!window.v32ide")
    check('Spanish, from the menu', q.locator('[data-id=build]').text_content() == 'Compilar'); q.locator('[data-id=run]').click(); check('... it builds, and says so', wait(q, "/^Compilado/.test(document.querySelector('[data-id=result]').textContent)"), q.locator('[data-id=result]').text_content()); q.wait_for_timeout(700); picture(q, 'ide-es')
    q.locator('header [data-id=language]').select_option('en'); q.wait_for_function("document.querySelector('[data-id=run]')?.textContent === 'Run' && !!window.v32ide"); q.close()
    with open(os.path.join(web, 'ide-fr.html'), 'w') as o: o.write('<!DOCTYPE html><body style="margin:0"><div data-v32ide data-lang="fr" data-storage="fr"></div><script src="ide.js"></script>')
    q = context.new_page(); q.goto(at + 'ide-fr.html'); q.wait_for_function('!!window.v32ide'); q.wait_for_function('!!window.v32emu'); check('French, from data-lang: without a menu, the emulator too', not q.locator('header [data-id=language]').is_visible() and wait(q, "document.querySelector('.machine [data-id=mute]')?.textContent === " + json.dumps(json.load(open(os.path.join(web, '../../lang/page.fr.json')))['Mute']))); q.wait_for_timeout(500); picture(q, 'ide-fr'); q.close(); os.remove(os.path.join(web, 'ide-fr.html'))
    # a page for an assignment
    with open(os.path.join(web, 'ide-test.html'), 'w') as o: o.write('<!DOCTYPE html><body style="margin:0"><div data-v32ide data-project="lab1" data-files="ide-test.c" data-storage="ide-test"></div><script src="ide.js"></script>')
    with open(os.path.join(web, 'ide-test.c'), 'w') as o: o.write('void main( void )\n{\n    // your work here\n}\n')
    r = context.new_page(); r.goto(at + 'ide-test.html'); r.wait_for_function('!!window.v32ide', timeout=30000)
    check('an assignment page begins with its files', r.locator('[data-id=projects]').input_value() == 'lab1' and 'your work here' in r.evaluate('window.v32ide.editor.text()')); r.close()
    os.remove(os.path.join(web, 'ide-test.html')); os.remove(os.path.join(web, 'ide-test.c'))
    by('projects').select_option('ball'); until(lambda: p.locator('[data-file="ball.png"]').count() == 1)
    p.set_viewport_size({'width': 420, 'height': 800}); p.wait_for_timeout(300); picture(p, 'ide-narrow')
    check('nothing is wider than a phone', p.evaluate('document.documentElement.scrollWidth') <= 420, p.evaluate('document.documentElement.scrollWidth'))
    q = context.new_page(); q.goto('file://' + os.path.abspath(os.path.join(web, 'v32ide.html')))
    q.wait_for_function('!!window.v32ide', timeout=30000); q.locator('[data-id=run]').click()
    check('v32ide.html, from disk', until(lambda: q.locator('[data-id=result]').text_content() == 'Built'), q.locator('[data-id=result]').text_content())
    chromium.close()
sys.exit(failures != 0)
