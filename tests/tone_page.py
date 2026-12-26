#!/usr/bin/env python3
"""tone_page.py [PICTURES_DIR]: the music editor in Chromium, with the real WebAssembly synth (needs playwright; build/ide/v32sound.js)."""
import json, os, re, struct, sys
from playwright.sync_api import sync_playwright
here = os.path.dirname(os.path.abspath(__file__)); ide = os.path.join(here, '..', 'ide'); built = os.path.join(here, '..', 'build', 'ide')
tools = os.environ.get('V32_TOOLS_SRC', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
pictures = sys.argv[1] if len(sys.argv) > 1 else None
failures = 0
def check(what, ok, detail=''):
    global failures
    failures += not ok
    print('%-6s%s%s' % ('ok' if ok else 'FAIL', what, '' if ok else ': %r' % (detail,)), flush=True)
def read(path): return open(path, encoding='utf-8', newline='').read()
chip = read(os.path.join(tools, 'v32lua/demos/synth/chiptune.tone'))

def midi():          # two tracks and drums: chords, a tempo, notes of awkward lengths
    def var(n):
        out = [n & 127]
        while n > 127: n >>= 7; out.insert(0, (n & 127) | 128)
        return bytes(out)
    def track(events):
        data, at = b'', 0
        for t, msg in sorted(events, key=lambda e: (e[0], e[1][0] & 0xF0 == 0x90)): data += var(t - at) + msg; at = t
        data += b'\x00\xff\x2f\x00'; return b'MTrk' + struct.pack('>I', len(data)) + data
    def notes(ch, items):
        return [e for start, length, n, vel in items for e in [(start, bytes([0x90 | ch, n, vel])), (start + length, bytes([0x80 | ch, n, 0]))]]
    tempo = [(0, b'\xff\x51\x03' + struct.pack('>I', 60000000 // 144)[1:])]
    lead = [(i * 240 + (i % 3) * 120, 100 + 130 * (i % 5), 60 + (i * 7) % 24, 40 + i * 3 % 80) for i in range(40)]
    chord = [(i * 1920, 1800, 48 + n, 90) for i in range(5) for n in (0, 4, 7)]
    drums = [(i * 240, 120, [36, 42, 38, 42][i % 4], 100) for i in range(40)]
    return b'MThd' + struct.pack('>IHHH', 6, 1, 4, 480) + track(tempo) + track(notes(0, lead)) + track(notes(1, chord)) + track(notes(9, drums))

def band(double):   # the drums, then four channels of three-note chords: 13 notes at once; double: once more for small synthesizers, on 13 to 16
    def var(n): return bytes([n >> 7 | 128, n & 127]) if n > 127 else bytes([n])
    on = [(0x90 | ch, n) for ch, at in ((0, 60), (1, 48), (2, 72), (3, 30)) + (((12, 60), (13, 48), (14, 72)) if double else ()) for n in (at, at + 4, at + 7)]
    on += [(0x99, 36)] + ([(0x9F, 36)] if double else [])
    data = b''.join(bytes([0, 0xC0 | c, p]) for c, p in ((0, 0), (1, 24), (2, 73), (3, 33)))
    for bar in range(4):
        data += b''.join(b'\0' + bytes([c, n, 100]) for c, n in on)
        data += b''.join((var(480) if i == 0 else b'\0') + bytes([c - 16, n, 0]) for i, (c, n) in enumerate(on))
    data += b'\0\xff\x2f\0'
    return b'MThd' + struct.pack('>IHHH', 6, 0, 1, 480) + b'MTrk' + struct.pack('>I', len(data)) + data

css = read(os.path.join(ide, 'ide.css')) + read(os.path.join(ide, 'tone.css'))
page = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>body{margin:0}%s</style>' % css
page += '<div class="v32ide"><div id="box" style="height:100vh;flex:none"></div></div>'
page += '<script src="lang.js"></script><script src="panes.js"></script><script src="audio.js"></script><script src="v32sound.js"></script><script src="tone.js"></script>'
page += '''<script>
window.got = { changed: [], wav: [], errors: [], edit: [] };
let made;
window.audio = () => made ||= V32AUDIO.make(o => V32SOUND(o));
window.editor = V32TONE.make(document.getElementById('box'), { audio, changed: (t, n) => got.changed.push([t, n]), error: t => got.errors.push(t),
  wav: (b, n) => got.wav.push([n, b.length, String.fromCharCode(...b.slice(0, 4)), Array.from(b.slice(44, 4044))]), edit: (n, l) => got.edit.push([n, l]) });
window.outside = []; document.addEventListener('keydown', e => outside.push((e.ctrlKey ? 'ctrl+' : '') + e.key));
</script>'''
files = {'/': ('text/html', page), '/lang.js': ('text/javascript', read(os.path.join(ide, '..', 'lang', 'lang.js'))), '/panes.js': ('text/javascript', read(os.path.join(ide, 'panes.js'))), '/audio.js': ('text/javascript', read(os.path.join(ide, 'audio.js'))), '/tone.js': ('text/javascript', read(os.path.join(ide, 'tone.js'))),
         '/v32sound.js': ('text/javascript', read(os.path.join(built, 'v32sound.js'))), '/v32sound.wasm': ('application/wasm', open(os.path.join(built, 'v32sound.wasm'), 'rb').read())}

with sync_playwright() as pw:
    chromium = pw.chromium.launch(args=['--autoplay-policy=no-user-gesture-required']); context = chromium.new_context(viewport={'width': 1050, 'height': 650}); p = context.new_page()
    def serve(route):
        f = files.get(route.request.url.split('tone.test')[1])
        route.fulfill(status=200, content_type=f[0], body=f[1]) if f else route.fulfill(status=404)
    p.route('http://tone.test/**', serve)
    p.on('console', lambda m: m.type == 'error' and print('  page says:', m.text[:300])); p.on('pageerror', lambda e: check('no page errors', False, str(e)))
    p.goto('http://tone.test/')
    by = lambda k: p.locator('[data-tn="%s"]' % k)
    ev = p.evaluate
    ev('audio().then(a => window.A = a)'); p.wait_for_function('window.A')
    def show(name, text):
        ev('a => editor.show(...a)', [name, text]); p.wait_for_timeout(150)
    text = lambda: ev('editor.text()')
    def compiled(t=None): return ev('t => A.check(t ?? editor.text())', t)
    def song(t, name): return next(s for s in compiled(t)['songs'] if s['name'] == name)
    def chan(name, k, t=None): return song(t, name)['channels'][k]
    def shot(name):
        if pictures: p.wait_for_timeout(250); p.screenshot(path=os.path.join(pictures, name + '.png'))
    def changed_lines(a, b):
        x, y = a.split('\n'), b.split('\n')
        return [i for i in range(max(len(x), len(y))) if i >= len(x) or i >= len(y) or x[i] != y[i]] if len(x) == len(y) else 'line count %d -> %d' % (len(x), len(y))
    def line_of(t, start): return next(i for i, l in enumerate(t.split('\n')) if l.startswith(start))
    def pick(name): p.locator('.tn-list button[data-name="%s"]' % name).click(); p.wait_for_timeout(100)
    def slide(key, value): p.locator('input[type=number][data-key="%s"]' % key).fill(str(value))
    def undo_all():
        n = 0
        while ev('editor.state.undo.length') and n < 600: ev('document.querySelector("[data-tn=undo]").click()'); n += 1

    # ---- the starter file ----
    blank = ev('V32TONE.blank()'); c = compiled(blank)
    check('the starter file compiles', not c['error'], c['error'])
    check('... instruments, a looping song of 3 or 4 channels, two effects', len(c['instruments']) >= 4 and c['songs'][0]['loop'] and len(c['songs'][0]['channels']) in (3, 4) and sum(s['sfx'] for s in c['songs']) == 2, [s['name'] for s in c['songs']])
    check('... its channels are one length', len({h['frames'] for h in c['songs'][0]['channels']}) == 1, [h['frames'] for h in c['songs'][0]['channels']])
    check('... nothing wraps', ev('b => ["theme","coin","hurt"].map(n => A.render(b, n, { loops: 2 }).wraps)', blank) == [0, 0, 0])

    # ---- opening leaves the text alone ----
    show('chiptune.tone', chip); p.wait_for_timeout(900)
    check('opening leaves the text alone and reports nothing', text() == chip and ev('got.changed.length') == 0)
    by('v-mml').click(); by('v-roll').click(); pick('lead'); pick('theme'); ev('editor.flush()')
    check('... also after looking around', text() == chip and ev('got.changed.length') == 0 and not ev('got.errors.length'), ev('got.errors'))
    check('the reader agrees with the compiler on every channel of chiptune.tone', ev('''t => { const d = V32TONE.lines(t), c = A.check(t);
        return d.songs.every((s, i) => s.ch.every((h, k) => { const m = V32TONE.read(d, s, k); return !m.error && m.loop === c.songs[i].channels[k].loop && m.frames === c.songs[i].channels[k].frames && JSON.stringify(V32TONE.events(m)) === JSON.stringify(c.songs[i].channels[k].events); })); }''', chip))
    shot('wide-roll')

    # ---- one instrument, one line ----
    pick('bass'); shot('wide-inst')
    slide('vol', 0.65); at = line_of(chip, 'instrument bass')
    check('a volume change touches that instrument line only', changed_lines(chip, text()) == [at] and 'vol=0.65' in text(), changed_lines(chip, text()))
    p.locator('select[data-key=wave]').select_option('triangle'); slide('vd', 0.2)
    check('... wave and vibrato too', changed_lines(chip, text()) == [at] and 'wave=triangle' in text().split('\n')[at] and 'vibrato=0.2,6' in text().split('\n')[at], text().split('\n')[at])
    slide('vd', 0); slide('slide', 0.5); slide('slide', 0)
    check('... a key set back to its default goes if it was not there', 'vibrato' not in text().split('\n')[at] and 'slide' not in text().split('\n')[at], text().split('\n')[at])
    slide('a', 0); check('... and stays if it was', 'adsr=0,4,0.8,3' in text().split('\n')[at], text().split('\n')[at])
    r = p.locator('input[type=range][data-key=r]'); r.focus(); p.keyboard.press('ArrowRight')
    check('the sliders work', 'adsr=0,4,0.8,4' in text() and compiled()['error'] is None, text().split('\n')[at])
    p.wait_for_timeout(700); check('on.changed comes by itself with the name', ev('got.changed.length') >= 1 and ev('got.changed.at(-1)') == [text(), 'chiptune.tone'])
    undo_all(); check('undo gives back the exact text', text() == chip)
    crlf = chip.replace('\n', '\r\n'); show('crlf.tone', crlf); pick('lead'); slide('vol', 0.5)
    check('CRLF files keep their line ends', text() == crlf.replace('wave=pulse25 vol=0.6', 'wave=pulse25 vol=0.5'), changed_lines(crlf, text()))
    show('chiptune.tone', chip)

    # ---- names ----
    pick('lead'); by('name').fill('solo'); by('name').press('Enter')
    t = text(); check('renaming an instrument renames its uses', 'instrument solo ' in t and '1: @solo ' in t and '@lead' not in t and compiled()['error'] is None and compiled()['songs'] == json.loads(json.dumps(compiled(chip)['songs'])), compiled()['error'])
    by('name').fill('bass'); by('name').press('Enter'); check('a name already used is refused', text() == t and by('message').is_visible())
    by('del').click(); check('an instrument in use is not deleted, and says who uses it', text() == t and 'theme channel 1' in by('message').inner_text(), by('message').inner_text())
    by('dup').click(); check('duplicate', 'instrument solo2 ' in text() and compiled()['error'] is None, compiled()['error'])
    by('del').click(); check('an unused one is deleted', text() == t, changed_lines(t, text()))
    by('add-inst').click(); check('add an instrument, above the first song', 'instrument inst ' in text() and text().index('instrument inst ') < text().index('song theme') and compiled()['error'] is None, compiled()['error'])
    check('... the sounds are as before', ev('a => ["theme","coin","jump","hit"].every(n => { const x = A.render(a, n).samples, y = A.render(editor.text(), n).samples; return x.length === y.length && x.every((v, i) => v === y[i]); })', chip))
    numbered = 'instrument a wave=square\ninstrument b wave=saw\nsong s\n1: @0 c @2 d\nend\ninstrument c wave=sine\nsfx t\n1: @2 e @1 f\nend\n'
    out = ev('t => V32TONE.addInstrument(t.replace("@2 d", "@1 d"), "instrument z wave=sine")', numbered)
    check('numbered "@n" that would shift are given names', '@c e @1 f' in out and compiled(out)['error'] is None, out)
    pick('coin'); by('name').fill('ding'); by('name').press('Enter'); check('rename an effect', 'sfx ding' in text() and compiled()['error'] is None)
    by('dup').click(); check('duplicate an effect', 'sfx ding2' in text() and compiled()['error'] is None, compiled()['error'])
    by('del').click(); check('delete it', 'ding2' not in text() and compiled()['error'] is None)
    by('add-song').click(); by('add-sfx').click(); c = compiled(); check('add a song and an effect', not c['error'] and [s['name'] for s in c['songs']][-2:] == ['song', 'effect'], c)
    before = text(); pick('song'); by('songloop').uncheck(); by('tempo').fill('90'); by('tempo').press('Enter')
    check('song loop and tempo are on its header line', 'song song tempo=90' in text() and len(changed_lines(before, text())) == 1, changed_lines(before, text()))

    # ---- MML text ----
    show('chiptune.tone', chip + '\n'); show('chiptune.tone', chip); by('v-mml').click()
    box = p.locator('textarea[data-mml="1"]'); line = line_of(chip, '2: @bass')
    box.click(); p.keyboard.press('Control+End'); p.keyboard.type(' c4')
    check('typing MML changes that line only', changed_lines(chip, text()) == [line] and text().split('\n')[line].endswith(']4 c4'), changed_lines(chip, text()))
    check('channels of different lengths are warned about', 'drifts' in by('warn').inner_text(), by('warn').inner_text())
    p.keyboard.type(' h')
    err = p.locator('[data-error="1"]'); check('an error shows under its channel', err.is_visible() and "unexpected 'h'" in err.inner_text() and not p.locator('[data-error="0"]').is_visible(), err.inner_text())
    shot('wide-mml')
    for i in range(20):
        if text() == chip: break
        p.keyboard.press('Control+z')
    check('undo takes back typing, words at a time, to the exact text', text() == chip and i <= 4, i)
    p.keyboard.press('Control+Shift+Z'); p.keyboard.press('Control+y'); check('redo', ' c4' in text())
    two = chip.replace('2: @bass o2 l8 q6 [c c >c< c  a a >a< a  f f >f< f  g g >g< g]4', '2: @bass o2 l8 q6 [c c >c< c  a a >a< a   ; first half\n# keep me\n2: f f >f< f  g g >g< g]4   // second')
    show('two.tone', two); box = p.locator('textarea[data-mml="1"]')
    check('a label over two lines shows as two lines', box.input_value().count('\n') == 1, box.input_value())
    def caret_to_first_line_end(): box.focus(); box.evaluate('e => { const n = e.value.indexOf("\\n"); e.setSelectionRange(n, n); }')
    caret_to_first_line_end(); p.keyboard.type(' r1')
    check('... and stays so, comments and all', changed_lines(two, text()) == [line] and '; first half' in text() and compiled()['error'] is None, changed_lines(two, text()))
    p.keyboard.press('Enter'); p.keyboard.type('r2'); check('a new line in the box is a new label line', '\n2: r2\n# keep me\n' in text() and compiled()['error'] is None, text().split('\n')[line:line + 4])
    n = len(song(None, 'theme')['channels']); by('addch').click(); check('add a channel', '\n8: @lead\n' in text() and compiled()['error'] is None and len(song(None, 'theme')['channels']) == n + 1)
    p.get_by_label('Remove channel 8').click(); check('remove it', '8: @lead' not in text())

    # ---- written out: the same events ----
    def same_after_write_out(label, source):
        r = ev('''t => { const d = V32TONE.lines(t), c = A.check(t), bad = []; d.songs.forEach((s, i) => s.ch.forEach((h, k) => {
            const out = V32TONE.writeOut(t, i, k), o = A.check(out);
            if (o.error) return bad.push([s.name, k, o.error]);
            const a = c.songs[i].channels[k], b = o.songs[i].channels[k];
            if (JSON.stringify([a.events, a.loop, a.frames]) !== JSON.stringify([b.events, b.loop, b.frames])) bad.push([s.name, k, 'events differ']);
            if (V32TONE.needsAsking(out.split('\\n').join(' ')) && !V32TONE.canonical(V32TONE.lines(out), i, k)) bad.push([s.name, k, 'would ask again']);
          })); return { bad, n: d.songs.reduce((a, s) => a + s.ch.length, 0) }; }''', source)
        check('%s: every channel written out compiles to the same events (%d channels)' % (label, r['n']), not r['bad'] and r['n'], r['bad'][:4])
    same_after_write_out('chiptune.tone', chip)
    made = ev('b => A.midi(new Uint8Array(b), "t.mid", { grid: 16, channels: 8 })', list(midi()))
    check('the generated MIDI file imports', 'text' in made, made)
    same_after_write_out('a MIDI import', made['text'])
    slower = midi().replace(b'MTrk', b'MTrk', 1); at = slower.index(b'MTrk'); n = struct.unpack('>I', slower[at + 4:at + 8])[0]
    # 100 BPM at first, 60 after a beat and a half: in a track of its own, as sequencers write it
    first = b'\0\xff\x51\3' + (600000).to_bytes(3, 'big') + b'\x85\x50' + b'\xff\x51\3' + (1000000).to_bytes(3, 'big') + b'\0\xff\x2f\0'
    rest = slower[at:].replace(b'\xff\x51\x03', b'\xff\x01\x03'); tracks = int.from_bytes(slower[10:12], 'big') + 1
    bent = ev('b => A.midi(new Uint8Array(b), "bent.mid", { grid: 16, channels: 8 })', list(slower[:8] + b'\0\1' + tracks.to_bytes(2, 'big') + slower[12:14] + b'MTrk' + struct.pack('>I', len(first)) + first + rest))
    body = bent.get('text', '').split('song main')[-1].split('\n'); voices = [l for l in body if re.match(r'\s+\d+:', l)]
    check('tempo changes of a MIDI file are kept, in every line', '\ntempo 100\n' in bent.get('text', '') and 'between 60 and 100 BPM' in bent['text'] and all(' t60 ' in ' '.join(l for l in voices if l.strip().startswith(n + ':')) for n in '1234567'), bent)
    same_after_write_out('... and it', bent['text'])
    full = [ev('b => A.midi(new Uint8Array(b), "b.mid", { grid: 16, channels: 8 })', list(band(d)))['text'] for d in (False, True)]
    check('more notes than a song can play: every channel is still there', '32 of 52 notes, 8 lines' in full[0] and all('@' + i + ' ' in full[0] for i in ('keys', 'guitar', 'flute', 'bass', 'kick')) and '# channel 10: drums, 4 of 4' in full[0], full[0])
    check('a tune that is there twice is imported once', full[1].split('song main')[1] == full[0].split('song main')[1] and 'channels 13-16 are left out (40 notes)' in full[1], full[1])
    hard = '''tempo 160
instrument a wave=square
instrument b wave=saw
song s loop tempo=96
1: @a l32 [c c. d32.]7 t144 e64 e64 f3 f6 f12 t160 q3 g8&g16^32 q7 c1&c32 r8. r16 $ MS c MN d ML e k2 c n60 n5,8 v7 [f [g a]3 ]2 | @b o6 b+ c- l8. c. c >>d<<<e
2: l12 c c c r r $ d
  2: q5 d32&d16 c&d r64 r64 c64 q8
end
'''
    check('a hard file compiles', not compiled(hard)['error'], compiled(hard)['error'])
    same_after_write_out('tempo changes, gates, ties, triplets, transposes', hard)

    # ---- the piano roll ----
    plain = 'tempo 120\ninstrument a wave=square vol=0.4\ninstrument k wave=noise vol=0.3 adsr=0,3,0,0 pitch=c8\n\nsong s loop\n1: @a o4 l4 c e g e   ; tune\n2: @k l4 c r c r\nend\n# tail\n'
    show('roll.tone', plain); by('v-roll').click(); p.wait_for_timeout(100)
    def at(k, frame, note): q = ev('a => editor.point(...a)', [k, frame, note]); return q['x'], q['y']
    def tune(): return chan('s', 0)['events']
    base = [[60, 0, 15, 30, 30], [64, 0, 15, 30, 30], [67, 0, 15, 30, 30], [64, 0, 15, 30, 30]]
    check('(the tune)', tune() == base, tune())
    by('len').select_option('8'); by('snap').select_option('8')
    p.mouse.click(*at(0, 122, 72))
    check('a click on empty space adds a note of the chosen length on the grid', tune() == base + [[72, 0, 15, 15, 15], [0, 0, 15, 105, 0]] or tune()[:5] == base + [[72, 0, 15, 15, 15]], tune())
    check('... without asking, on a plain channel, and the comment stays', not by('ask').is_visible() and '; tune' in text() and '# tail' in text() and changed_lines(plain, text()) == [5], changed_lines(plain, text()))
    def drag(a, b):
        p.mouse.move(*a); p.mouse.down(); p.mouse.move(*b, steps=5); p.mouse.up(); p.wait_for_timeout(60)
    drag(at(0, 126, 72), at(0, 141, 74))
    check('dragging moves in pitch and time', tune()[4:6] == [[0, 0, 15, 15, 0], [74, 0, 15, 15, 15]], tune())
    x, y = at(0, 150, 74); drag((x - 2, y), at(0, 165, 74))
    check('dragging the right end changes the length', [e for e in tune() if e[0] == 74] == [[74, 0, 15, 30, 30]], tune())
    p.keyboard.press('Delete'); check('Delete removes the selected note', tune()[:4] == base and not any(e[0] == 74 for e in tune()), tune())
    p.keyboard.press('Control+z'); check('undo brings it back', any(e[0] == 74 for e in tune()))
    undo_all(); check('... and all the way to the exact text', text() == plain, changed_lines(plain, text()))
    # several at once
    x0, y0 = at(0, 0, 67); x1, y1 = at(0, 58, 60); p.keyboard.down('Shift'); drag((x0 + 2, y0 - 9), (x1, y1 + 5)); p.keyboard.up('Shift')
    check('a box selects several', ev('[...editor.state.sel].length') == 2, ev('[...editor.state.sel]'))
    p.keyboard.press('ArrowUp'); check('arrows move the selection', [e[0] for e in tune()] == [61, 65, 67, 64], tune()); p.keyboard.press('ArrowDown')
    p.keyboard.press('Control+c'); p.mouse.click(at(0, 120, 72)[0], by('roll').bounding_box()['y'] + 8); p.keyboard.press('Control+v')
    check('copy, a click on the ruler, paste', tune() == base + [[60, 0, 15, 30, 30], [64, 0, 15, 30, 30], [0, 0, 15, 60, 0]], tune())
    check('... the loop warning shows the channel that is now longer', 'drifts' in by('warn').inner_text(), by('warn').inner_text())
    p.keyboard.press('Control+x'); check('cut', [e[0] for e in tune()][:5] == [60, 64, 67, 64, 0], tune())
    p.keyboard.down('Shift'); p.mouse.click(*at(0, 10, 60)); p.mouse.click(*at(0, 40, 64)); p.keyboard.up('Shift')
    check('Shift+click selects several', ev('[...editor.state.sel].length') == 2)
    p.keyboard.press('Escape'); undo_all()
    # drum strip
    p.mouse.click(*at(1, 91, 60)) ; p.wait_for_timeout(50)
    check('a drum channel has its own strip: a click there adds to it', [e[0] for e in chan('s', 1)['events']].count(60) == 3, chan('s', 1)['events'])
    undo_all()
    # asking before writing out
    show('chiptune.tone', chip); by('v-roll').click(); p.wait_for_timeout(100); p.get_by_label('Edit channel 2').click()
    by('scroll').evaluate('e => e.scrollTop = e.scrollHeight'); p.wait_for_timeout(100)          # the bass is below the lead's view
    ch = chan('theme', 1); p.mouse.click(*at(1, 3, 36))
    check('(a click on a note selects it, changing nothing)', text() == chip and ev('[...editor.state.sel].length') == 1)
    p.keyboard.press('Delete')
    check('a channel with repeats asks first', by('ask').is_visible() and 'Channel 2 has repeats' in by('asktext').inner_text() and text() == chip, by('asktext').inner_text())
    shot('wide-ask'); by('no').click(); check('Cancel changes nothing', text() == chip and not by('ask').is_visible())
    p.mouse.click(*at(1, 3, 36)); p.keyboard.press('Delete'); by('yes').click()
    got = chan('theme', 1)['events']
    check('Write out, then the edit: the first note is a rest, all else the same', got[0][0] == 0 and got[0][3] == ch['events'][0][3] and got[1:] == ch['events'][1:], got[:3])
    check('... only that channel changed', '1: @lead o4 l8 q7 [e g a' in text() and '4: @kick l4 o3 [c c c c]8' in text() and '# ---- the song' in text())
    p.mouse.click(*at(1, 3, 36)); check('... and it does not ask again', not by('ask').is_visible() and chan('theme', 1)['events'][0][0] == 36, chan('theme', 1)['events'][:2])
    undo_all(); check('undo: the exact text', text() == chip)
    loopy = 'instrument a wave=square\nsong s loop\n1: @a c4 d4 $ e4 f4\nend\n'
    out = ev('t => V32TONE.setNotes(t, 0, 0, new Set([V32TONE.WHOLE / 4]), [])', loopy)
    c = chan('s', 0, out); check('the loop point stays where it was after its neighbor is deleted', c['loop'] == 2 and c['events'][2][0] == 64 and '$' in out, (out, c))
    out = ev('t => V32TONE.setNotes(t, 0, 0, new Set([V32TONE.WHOLE / 4, V32TONE.WHOLE / 2]), [])', loopy)
    c = chan('s', 0, out); check('... also between two rests', c['loop'] == 2 and c['frames'] == 120, (out, c))

    # ---- sound ----
    show('chiptune.tone', chip + ' '); show('chiptune.tone', chip)
    ev('''(() => { window.started = []; const s = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (w, o) { started.push({ node: this, offset: o }); 
        if (!window.ana) { window.ana = this.context.createAnalyser(); } this.connect(ana); return s.call(this, w, o); }; })()''')
    by('play').click(); p.wait_for_timeout(700)
    peak = 'Math.max(...(a => (ana.getFloatTimeDomainData(a), a))(new Float32Array(ana.fftSize)).map(Math.abs))'
    check('Play makes sound', ev(peak) > .02 and ev('started.length') == 1, ev(peak))
    check('... the position moves', float(by('pos').inner_text().split()[0]) > .3, by('pos').inner_text())
    b = ev('(() => { const n = started[0].node; return [n.loop, n.loopStart, n.loopEnd, n.buffer.length]; })()')
    frames = chan('theme', 0)['frames']
    check('a looping song loops its second pass', b[0] and abs(b[1] - frames / 60) < 1e-9 and abs(b[2] - frames / 30) < 1e-9 and b[3] == frames * 1470, (b, frames))
    check('seamless: past the loop end it sounds as at the loop start', ev('''f => { const buf = started[0].node.buffer.getChannelData(0), three = A.render(editor.text(), 'theme', { loops: 3 }).samples, L = f * 735;
        for (let i = 0; i < 44100; i++) { const after = three[2 * (2 * L + i)] / 32768; if (Math.abs(after - buf[L + i]) > 1e-6) return ['start', i, after, buf[L + i]]; }
        for (let i = -4410; i < 0; i++) { const before = three[2 * (2 * L + i)] / 32768; if (Math.abs(before - buf[2 * L + i]) > 1e-6) return ['end', i]; } return true; }''', frames) is True)
    lag = ev('editor.elapsed()'); pick('lead'); slide('vol', 0.3); p.wait_for_timeout(600)
    check('an edit while playing swaps the sound at the same place', ev('started.length') >= 2 and ev('started.at(-1).offset') > lag and ev('editor.state.playing !== null') and ev(peak) > .02, (ev('started.length'), lag, ev('started.at(-1).offset')))
    by('stop').click(); p.wait_for_timeout(200); check('Stop stops', ev('editor.state.playing === null') and ev(peak) < .001, ev(peak))
    pick('theme'); undo_all(); by('roll').focus(); p.keyboard.press(' '); p.wait_for_timeout(300); check('Space plays', ev('editor.state.playing !== null'))
    p.keyboard.press(' '); check('... and stops', ev('editor.state.playing === null'))
    for k in (1, 2, 3, 4, 5, 6, 7):
        if k != 4: p.get_by_label('Mute channel %d' % k).click()
    by('play').click(); p.wait_for_timeout(200)
    check('mute: only channel 4 is in the sound', ev('(() => { const a = started.at(-1).node.buffer.getChannelData(0), b = A.render(editor.text(), "theme", { loops: 2, channels: 8 }).samples; return a.every((v, i) => v === b[2 * i] / 32768); })()'))
    p.get_by_label('Solo channel 2').click(); p.wait_for_timeout(500)
    check('solo, changed while playing', ev('(() => { const a = started.at(-1).node.buffer.getChannelData(0), b = A.render(editor.text(), "theme", { loops: 2, channels: 2 }).samples; return a.every((v, i) => v === b[2 * i] / 32768); })()'))
    by('stop').click(); by('loop').uncheck(); by('play').click(); p.wait_for_timeout(200)
    check('with Loop off it plays once', ev('started.at(-1).node.loop === false && started.at(-1).node.buffer.length') == frames * 735)
    by('stop').click(); pick('coin'); by('play').click(); p.wait_for_timeout(100); check('an effect plays, not looping', ev('started.at(-1).node.loop') is False)
    p.wait_for_timeout(900); check('... and ends by itself', ev('editor.state.playing === null'))
    pick('lead'); n = ev('started.length'); p.locator('.tn-keys button[data-note="64"]').click(); p.wait_for_timeout(300)
    check('the on-screen keyboard plays the instrument', ev('started.length') == n + 1 and ev('editor.state.lastNote.note') == 64 and ev(peak) > .01, (ev('started.length') - n, ev(peak)))
    p.locator('.tn-keys button[data-note="64"]').focus(); p.keyboard.press('z'); p.wait_for_timeout(150); first = ev('editor.state.lastNote.note'); p.keyboard.press('q'); p.wait_for_timeout(150)
    check('computer keys play two octaves', (first, ev('editor.state.lastNote.note'), ev('started.length')) == (60, 72, n + 3), (first, ev('editor.state.lastNote.note')))
    ev('outside.length = 0'); p.keyboard.press('Control+Enter'); p.keyboard.press('Control+b'); p.keyboard.press('Control+s'); p.keyboard.press('z'); p.keyboard.press('F2')
    check('only the keys used are kept from the page', [k for k in ev('outside') if not k.endswith('Control')] == ['ctrl+Enter', 'ctrl+b', 'ctrl+s', 'F2'], ev('outside'))
    by('name').click(); n = ev('started.length'); p.keyboard.press('End'); p.keyboard.type('z x'); check('letters typed in a field are not played', ev('started.length') == n)
    by('name').fill('lead'); by('name').press('Enter')

    # ---- import, WAV, text ----
    pick('theme'); by('wav').click(); p.wait_for_function('got.wav.length')
    w = ev('got.wav[0]'); check('Save as WAV hands over a WAV file', w[0] == 'theme.wav' and w[2] == 'RIFF' and w[1] == 44 + frames * 2940, w[:3])
    by('text').click(); check('the Text button gives the line', ev('got.edit.at(-1)') == ['chiptune.tone', line_of(chip, 'song theme') + 1], ev('got.edit'))
    def import_(): by('file').set_input_files({'name': 'my tune.mid', 'mimeType': 'audio/midi', 'buffer': midi()}); p.wait_for_timeout(400)
    show('new.tone', ''); import_(); c = compiled()
    check('import into an empty file is the song', not c['error'] and [s['name'] for s in c['songs']] == ['main'] and text().startswith('# imported'), c)
    check('no message when every note has its place', not by('message').is_visible() and 'kick' in text(), by('message').inner_text())
    show('new2.tone', ''); by('file').set_input_files({'name': 'band.mid', 'mimeType': 'audio/midi', 'buffer': band(True)}); p.wait_for_timeout(1500)
    check('... and one that stays when not', by('message').is_visible() and '32 of 52' in by('message').inner_text(), by('message').inner_text())
    show('start.tone', blank); import_(); check('import replaces the untouched starter', text().startswith('# imported'))
    show('chiptune.tone', chip); import_(); c = compiled()
    names = [i['name'] for i in c['instruments']] if not c['error'] else []
    check('import appends with names made unique', not c['error'] and text().startswith(chip) and [s['name'] for s in c['songs']][-1] == 'my_tune' and len(names) == len(set(names)) and 'lead2' in names, c['error'])
    want = ev('t => A.check(t).songs[0].channels.map(c => c.events.map(e => [e[0], e[2], e[3], e[4]]))', made['text'])
    check('... and the song is the same', [[[e[0], e[2], e[3], e[4]] for e in h['events']] for h in c['songs'][-1]['channels']] == want)
    import_(); c = compiled(); check('twice over', not c['error'] and [s['name'] for s in c['songs']][-2:] == ['my_tune', 'my_tune2'], c['error'])
    by('file').set_input_files({'name': 'bad.mid', 'mimeType': 'audio/midi', 'buffer': b'nothing'}); p.wait_for_timeout(300)
    check('a bad MIDI file says so', by('message').is_visible() and 'not a Standard MIDI' in by('message').inner_text(), by('message').inner_text())
    ev('editor.hide()'); check('the editor shows that itself: on.error is not called', ev('got.errors.length') == 0, ev('got.errors'))

    show('loud.tone', 'instrument a wave=square vol=1\nsong s loop\n' + ''.join('%d: @a c1\n' % k for k in range(1, 9)) + 'end\n'); p.wait_for_timeout(600)
    check('a mix that wraps is warned about', 'Too loud' in by('warn').inner_text(), by('warn').inner_text())

    # ---- where the roll starts ----
    seen = lambda k: ev('''k => { const c = editor.state.channels[k], b = document.querySelector('[data-tn=roll]').getBoundingClientRect(), strips = editor.state.channels.filter(x => x && x.drum).length;
        return c.notes.filter(n => { const q = editor.point(k, n.frame + 1, n.note); return q.x > b.left + 36 && q.x < b.right && q.y > b.top + 20 && q.y < b.bottom - (c.drum ? 0 : strips * 16); }).length; }''', k)
    for w, h in ((630, 590), (600, 480), (1050, 650), (400, 700)):
        p.set_viewport_size({'width': w, 'height': h}); show('open%d.tone' % w, chip); by('v-roll').click(); p.wait_for_timeout(300)
        ys = ev('''() => { const b = document.querySelector('[data-tn=roll]').getBoundingClientRect(); return editor.state.channels[0].notes.map(n => editor.point(0, n.frame, n.note).y > b.top + 20 && editor.point(0, n.frame, n.note).y < b.bottom - 48); }''')
        check('%dx%d: a song opens on channel 1\'s notes (%d of %d in the height)' % (w, h, sum(ys), len(ys)), sum(ys) > .7 * len(ys), sum(ys))
        if w == 630: shot('630x590-open')
    p.set_viewport_size({'width': 630, 'height': 590}); show('far.tone', 'instrument a wave=square\nsong s\n1: @a o7 l4 [c d e f]4\n2: @a o1 l4 [c d e f]4\n3: @a r1 r1 r1 r1 r1 r1 r1 r1 r1 r1 o4 c d\nend\n'); by('v-roll').click(); p.wait_for_timeout(300)
    check('(channel 2 is out of sight at first)', seen(0) > 0 and seen(1) == 0, (seen(0), seen(1)))
    p.get_by_label('Edit channel 2').click(); p.wait_for_timeout(100); check('choosing a channel brings its notes into view', seen(1) > 0, seen(1))
    p.get_by_label('Edit channel 3').click(); p.wait_for_timeout(100); check('... also from far along the song', seen(2) > 0, seen(2))
    p.get_by_label('Edit channel 1').click(); p.wait_for_timeout(100); at_ = by('scroll').evaluate('e => [e.scrollLeft, e.scrollTop]')
    p.get_by_label('Edit channel 1').click(); check('... and nothing moves when some are in sight', seen(0) > 0 and by('scroll').evaluate('e => [e.scrollLeft, e.scrollTop]') == at_, seen(0))

    # ---- a long song ----
    long_ = 'instrument a wave=square vol=0.1\nsong s loop\n' + ''.join('%d: o%d l16 [c d e f g a b >c< r r c c]240\n' % (k + 1, 2 + k % 4) for k in range(8)) + 'end\n'
    show('long.tone', long_); p.wait_for_timeout(1500); secs = chan('s', 0)['frames'] / 60
    ms = ev('''async () => { const s = document.querySelector('[data-tn=scroll]'), t = []; for (let i = 0; i < 30; i++) { const a = performance.now(); s.scrollLeft = i * 400; await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame); t.push(performance.now() - a); } t.sort((a, b) => a - b); return t[27]; }''')
    check('an 8 channel, %.0f s song scrolls smoothly (two frames in %.0f ms at the 90th percentile)' % (secs, ms), secs > 170 and ms < 60, ms)

    # ---- sizes and looks ----
    for w, h in ((600, 480), (1050, 650), (400, 700)):
        p.set_viewport_size({'width': w, 'height': h}); show('a%d.tone' % w, chip)
        for view in ('roll', 'mml', 'inst'):
            if view == 'inst': pick('arp')
            else: pick('theme'); by('v-' + view).click()
            p.wait_for_timeout(200)
            off = ev('''() => [...document.querySelectorAll('.tn-root button, .tn-root input, .tn-root select, .tn-root textarea')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + .5 || r.left < 0); }).map(e => e.getAttribute('aria-label') || e.textContent)''')
            check('%dx%d %s: nothing sticks out sideways' % (w, h, view), not off and ev('document.documentElement.scrollWidth <= innerWidth'), off)
            if view == 'roll': check('%dx%d: the roll has room (%d px)' % (w, h, by('scroll').bounding_box()['height']), by('scroll').bounding_box()['height'] >= 120 and by('status').bounding_box()['y'] + 10 < h, by('status').bounding_box())
            shot('%dx%d-%s' % (w, h, view))
    unnamed = ev('''() => [...document.querySelectorAll('.tn-root button, .tn-root input, .tn-root select, .tn-root textarea, .tn-root canvas')].filter(e => !(e.getAttribute('aria-label') || e.textContent.trim() || e.closest('label')?.textContent.trim())).map(e => e.outerHTML.slice(0, 80))''')
    check('every control has a name', not unnamed, unnamed)
    chromium.close()
print('%d failure(s)' % failures)
sys.exit(1 if failures else 0)
