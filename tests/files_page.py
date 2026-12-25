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
    p.set_viewport_size({'width': 420, 'height': 800}); by('add').click(); box = p.locator('dialog').bounding_box(); check('it fits a phone', box['x'] >= 0 and box['x'] + box['width'] <= 420 and box['y'] >= 0 and box['y'] + box['height'] <= 800, box); yes().scroll_into_view_if_needed(); check('... to its last button', yes().is_visible()); picture(p, 'phone')
    check('no errors in the page', not wrong, wrong); chromium.close()
print('%d failures' % failures); sys.exit(failures > 0)
