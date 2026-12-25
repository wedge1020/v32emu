#!/usr/bin/env python3
"""files_page.py WEB_BUILD [PICTURES_DIR]: the list of files and its groups, the kinds that + offers, and MIDI files, in the IDE in Chromium (needs playwright)."""
import functools, http.server, os, sys, threading, time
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
def picture(p, name):
    if pictures: p.wait_for_timeout(300); p.screenshot(path=os.path.join(pictures, name + '.png'))
def tune(notes):                                        # a MIDI file with one track
    track = b'\0\xc0\x00' + b''.join(b'\0\x90' + bytes([n, 100]) + b'\x60\x80' + bytes([n, 0]) for n in notes) + b'\0\xff\x2f\0'
    return b'MThd' + bytes([0, 0, 0, 6, 0, 0, 0, 1, 0, 96]) + b'MTrk' + len(track).to_bytes(4, 'big') + track
def midi(name, data): return {'name': name, 'mimeType': 'audio/midi', 'buffer': data}
with sync_playwright() as pw:
    chromium = pw.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
    p = chromium.new_context(viewport={'width': 1440, 'height': 900}).new_page(); wrong = []
    p.on('pageerror', lambda e: wrong.append(str(e)))
    by = lambda i: p.locator(':not(.machine *)[data-id="%s"]' % i)
    files = lambda: p.evaluate('Object.keys(window.v32ide.files())')
    text = lambda f: p.evaluate('f => new TextDecoder().decode(window.v32ide.files()[f])', f)
    group = lambda g: p.locator('.group:has([data-group=%s])' % g)
    of = lambda g: group(g).locator('[data-file]').evaluate_all('l => l.map(b => b.dataset.file)')
    kind = lambda k: p.locator('dialog [name=type][value="%s"]' % k)
    name = lambda: p.locator('dialog [name=name]')
    yes = lambda: p.locator('dialog button[value=yes]')
    def make(n): by('add').click(); name().fill(n); yes().click(); return until(lambda: n in files())
    p.goto(at + 'ide.html'); until(lambda: p.evaluate('!!window.v32ide'), 30)
    by('new').click(); name().fill('empty'); p.locator('dialog [value=""]').first.check(); yes().click()
    check('an empty project', until(lambda: by('projects').input_value() == 'empty' and files() == []), files())
    check('... says what there can be', [group(g).count() for g in ('program', 'graphics', 'sound', 'data', 'project')] == [1, 1, 1, 0, 0] and 'tile map' in by('view').inner_text()); picture(p, 'empty')

    by('add').click(); picture(p, 'new-file')
    check('+ lists the kinds', all(kind(k).count() == 1 for k in ('c', 'h', 'lua', 'asm', 'png', 'tmx', 'tone', 'pick-midi', 'wav', 'txt', 'other')))
    kind('png').check(); check('... gives a name', name().input_value() == 'picture.png', name().input_value())
    name().fill('gfx/ship'); kind('tmx').check(); check('... keeps the one that is typed', name().input_value() == 'gfx/ship.tmx', name().input_value())
    name().fill('tunes.tone'); check('... and follows it', kind('tone').is_checked()); name().fill('Makefile'); check('... a Makefile too', kind('other').is_checked())
    kind('png').check(); name().fill('gfx/ship'); yes().click(); check('the ending is added', until(lambda: files() == ['gfx/ship.png']), files())
    by('add').click(); kind('png').check(); check('the next picture goes beside it', name().input_value() == 'gfx/picture.png', name().input_value()); name().press('Enter'); until(lambda: len(files()) == 2)
    group('graphics').locator('[data-add]').click(); check('the + of a group begins there, with a free name', kind('png').is_checked() and name().input_value() == 'gfx/picture-2.png', name().input_value()); p.keyboard.press('Escape')

    kinds = lambda: p.locator('dialog [name=type]').evaluate_all('l => l.map(b => b.value)'); shown = {}
    for g in ('program', 'graphics', 'sound'): group(g).locator('[data-add]').click(); shown[g] = kinds(); picture(p, 'new-' + g); p.keyboard.press('Escape')
    check('Program offers languages and Other', shown['program'] == ['c', 'h', 'cpp', 'cs', 'bas', 'lua', 'asm', 'other'], shown['program'])
    check('Graphics and Sound their own', shown['graphics'] == ['png', 'tmx', 'pick-graphics'] and shown['sound'] == ['tone', 'pick-midi', 'wav', 'pick-sound'], shown)
    with p.expect_file_chooser() as c: group('sound').locator('[data-add]').click(); kind('pick-midi').check(); check('a file of the computer needs no name', not name().is_visible()); yes().click()
    c.value.set_files(midi('My tune.mid', tune([60, 64, 67])))
    check('a MIDI file becomes a .tone file', until(lambda: 'My_tune.tone' in files() and 'song' in text('My_tune.tone')), files())
    check('... open in the music editor', until(lambda: p.locator('[data-studio=tone]').is_visible() and by('file').text_content() == 'My_tune.tone')); check('... without the starter tune', text('My_tune.tone').count('\nsong ') + text('My_tune.tone').startswith('song ') == 1, text('My_tune.tone')); picture(p, 'midi')
    by('pick').set_input_files(midi('second.mid', tune([72, 74]))); p.locator('dialog [name=to]').first.wait_for(); check('Import asks: a new file or one that is there', p.locator('dialog [name=to]').count() == 2); picture(p, 'midi-into')
    p.locator('dialog [name=to][value="My_tune.tone"]').check(); yes().click(); check('... one more song in it', until(lambda: text('My_tune.tone').count('\nsong ') + text('My_tune.tone').startswith('song ') == 2), text('My_tune.tone')); check('... and no other file', 'second.tone' not in files() and 'second.mid' not in files(), files())
    n = len(files()); by('pick').set_input_files(midi('bad.mid', b'not a MIDI file')); p.locator('dialog [name=to]').first.wait_for(); yes().click()
    check('what is not MIDI says so', until(lambda: p.locator('dialog h2').is_visible() and p.locator('dialog h2').inner_text() == 'Not imported'), p.locator('dialog').inner_text()); p.locator('dialog button').click(); check('... and leaves nothing', len(files()) == n, files())

    for f in ('main.c', 'src/more.h', 'notes.txt', 'Makefile', 'level1.dat', 'sfx/boom.wav', 'maps/one.tmx'): check('new: ' + f, make(f), files())
    check('sources', of('program') == ['main.c', 'src/more.h'], of('program')); check('graphics', of('graphics') == ['gfx/picture.png', 'gfx/ship.png', 'maps/one.tmx'], of('graphics'))
    check('sound', of('sound') == ['My_tune.tone', 'sfx/boom.wav'], of('sound')); check('data', of('data') == ['level1.dat'], of('data')); check('files of the project', of('project') == ['Makefile', 'notes.txt'], of('project')); picture(p, 'groups')
    p.locator('[data-group=graphics]').click(); check('a group folds', not p.locator('[data-file="gfx/ship.png"]').is_visible() and p.locator('[data-group=graphics]').inner_text().strip().endswith('3'), p.locator('[data-group=graphics]').inner_text())
    p.locator('[data-file="main.c"]').click(); p.wait_for_timeout(500); p.reload(); until(lambda: p.evaluate('!!window.v32ide') and p.locator('[data-file="main.c"]').count() == 1, 30); check('... and stays so', not p.locator('[data-file="gfx/ship.png"]').is_visible())
    make('gfx/last.png'); check('a file that is shown opens its group', p.locator('[data-file="gfx/last.png"]').is_visible())
    group('graphics').locator('[data-add]').click(); name().fill('odd.lua'); yes().click(); check('a name of another kind is still what it says', until(lambda: 'odd.lua' in files())); by('remove').click(); yes().click(); until(lambda: 'odd.lua' not in files())

    # the console's own files: loaded, edited and built as they are
    import struct
    vtex = b'V32-VTEX' + struct.pack('<II', 3, 2) + bytes([255, 0, 0, 255, 0, 255, 0, 128, 17, 34, 51, 0, 0, 0, 255, 255, 1, 2, 3, 4, 9, 9, 9, 255]); vsnd = b'V32-VSND' + struct.pack('<I', 3) + struct.pack('<6h', 1, -1, 300, -300, 32767, -32768)
    raw = lambda f: bytes(p.evaluate('f => [...window.v32ide.files()[f]]', f)); kib = lambda n, d: {'name': n, 'mimeType': 'application/octet-stream', 'buffer': d}
    by('new').click(); name().fill('own'); p.locator('dialog [value=""]').first.check(); yes().click(); until(lambda: by('projects').input_value() == 'own' and files() == [])
    by('pick').set_input_files(kib('ship.vtex', vtex)); check('.vtex opens in the texture editor', until(lambda: p.locator('[data-studio=pixels]').is_visible() and p.evaluate('(window.v32ide.studio("pixels").size() || {}).width') == 3) and 'ship.vtex' in of('graphics'))
    by('pick').set_input_files(kib('hit.vsnd', vsnd)); check('.vsnd opens in the sound editor', until(lambda: p.locator('[data-studio=wave]').is_visible() and p.evaluate('window.v32ide.studio("wave").samples()?.length') == 6) and 'hit.vsnd' in of('sound')); p.wait_for_timeout(700)
    check('both are as they came', raw('ship.vtex') == vtex and raw('hit.vsnd') == vsnd, (raw('ship.vtex'), raw('hit.vsnd')))
    make('main.c'); p.locator('.cm-content').click(); p.evaluate("t => document.execCommand('insertText', false, t)", '#include "time.h"\n#texture SHIP "ship.vtex"\n#sound HIT "hit.vsnd"\nint a = SHIP + HIT;\nvoid main( void ) { while( 1 ) end_frame(); }\n'); p.wait_for_timeout(500); by('build').click()
    until(lambda: by('result').text_content().startswith(('Built', 'Not'))); check('a program is built with them', by('result').text_content() == 'Built', by('log').text_content())
    with p.expect_download() as d: by('rom').click()
    rom = open(d.value.path(), 'rb').read(); check('... byte for byte', vtex in rom and vsnd in rom, len(rom))
    p.locator('[data-file="ship.vtex"]').click(); until(lambda: p.locator('[data-studio=pixels]').is_visible()); p.wait_for_timeout(500); c = p.locator('[data-studio=pixels] canvas').first.bounding_box(); p.mouse.click(c['x'] + c['width'] / 2, c['y'] + c['height'] / 2); until(lambda: raw('ship.vtex') != vtex, 5); got = raw('ship.vtex')
    check('a drawn pixel is saved as .vtex', got[:16] == vtex[:16] and len(got) == len(vtex) and sum(got[i:i + 4] != vtex[i:i + 4] for i in range(16, 40, 4)) == 1 and 'ship.png' not in files(), got); picture(p, 'vtex')
    p.locator('[data-file="hit.vsnd"]').click(); until(lambda: p.locator('[data-studio=wave]').is_visible()); p.wait_for_timeout(500); p.locator('[data-studio=wave] canvas').first.click(); p.keyboard.press('Control+a'); p.keyboard.press('Delete'); check('a cut sound is saved as .vsnd', until(lambda: raw('hit.vsnd') == b'V32-VSND' + bytes(4), 5) and 'hit.wav' not in files(), (raw('hit.vsnd'), files())); picture(p, 'vsnd')
    by('pick').set_input_files(kib('broken.vtex', vtex[:30])); check('a broken one says so', until(lambda: 'broken.vtex' in p.locator('.px-message').inner_text() or p.locator('dialog').is_visible())); p.wait_for_timeout(300)
    if p.locator('dialog').is_visible(): p.locator('dialog button').click()

    # many projects, some of them examples
    names = lambda: by('projects').locator('option').all_text_contents(); which = lambda: p.locator('dialog [name=which]:checked').evaluate_all('l => l.map(b => b.value)')
    for n in ('a1', 'a2', 'demo1', 'demo2'): by('new').click(); name().fill(n); yes().click(); until(lambda: by('projects').input_value() == n and files() != [])
    p.evaluate('''() => new Promise(done => { const r = indexedDB.open('v32ide'); r.onsuccess = () => { const s = r.result.transaction('projects', 'readwrite').objectStore('projects'); s.openCursor().onsuccess = e => { const c = e.target.result; if (!c) return done();
      if (/^demo/.test(c.key[1])) c.update({ ...c.value, example: 'x:' + c.key[1], edited: false }); c.continue(); }; }; })''')
    by('projects').select_option('demo1'); until(lambda: by('projects').input_value() == 'demo1' and files() != []); p.locator('[data-file="main.c"]').click(); p.locator('.cm-content').click(); p.keyboard.type('x'); p.wait_for_timeout(1500)
    by('manage').click(); p.locator('dialog [name=which]').first.wait_for(); check('Projects lists them all', p.locator('dialog [name=which]').count() == len(names()) and yes().is_disabled(), names()); p.locator('dialog [data-pick=example]').click(); check('... finds the examples', which() == ['demo1', 'demo2'], which()); p.locator('dialog [data-pick=same]').click(); check('... finds the examples that were not changed', which() == ['demo2'], which()); picture(p, 'projects')
    p.locator('dialog [name=which][value=a1]').check(); check('... counts', yes().inner_text() == 'Delete 2…', yes().inner_text()); yes().click(); p.wait_for_timeout(300); check('... and asks', 'demo2' in p.locator('dialog').inner_text() and p.locator('dialog h2').inner_text() == 'Delete 2 projects?', p.locator('dialog').inner_text()); picture(p, 'projects-sure')
    p.locator('dialog button[value=no]').click(); p.wait_for_timeout(300); check('Cancel keeps them', {'a1', 'demo2'} <= set(names()))
    def clear(*l):
        by('manage').click(); p.locator('dialog [name=which]').first.wait_for()
        for n in l: p.locator('dialog [name=which][value="%s"]' % n).check()
        yes().click(); p.wait_for_timeout(300); yes().click()
    clear('a1', 'demo2'); check('they go, the open one stays', until(lambda: not {'a1', 'demo2'} & set(names())) and by('projects').input_value() == 'demo1', names())
    clear('demo1', 'a2'); check('the open one can go too', until(lambda: not {'demo1', 'a2'} & set(names()) and by('projects').input_value() in names()), names())
    p.wait_for_timeout(500); p.reload(); until(lambda: p.evaluate('!!window.v32ide') and names() != [], 30); check('... and they stay gone', not {'a1', 'a2', 'demo1', 'demo2'} & set(names()), names())
    by('manage').click(); p.locator('dialog [data-pick=all]').click(); yes().click(); p.wait_for_timeout(300); yes().click(); check('with none left, a new one begins', until(lambda: len(names()) == 1 and files() != []), names())
    p.set_viewport_size({'width': 420, 'height': 800}); by('add').click(); box = p.locator('dialog').bounding_box(); check('it fits a phone', box['x'] >= 0 and box['x'] + box['width'] <= 420 and box['y'] >= 0 and box['y'] + box['height'] <= 800, box); yes().scroll_into_view_if_needed(); check('... to its last button', yes().is_visible()); picture(p, 'phone')
    check('no errors in the page', not wrong, wrong); chromium.close()
print('%d failures' % failures); sys.exit(failures > 0)
