#!/usr/bin/env python3
"""wave_page.py [SHOTS_DIR]: the sound editor in Chromium (needs playwright and numpy), and its loop code through the real tools.
V32_SOUNDS: the files of tests/sounds.sh (/tmp/sounds); V32_TOOLS_SRC, V32CSHARP, V32SIM: where the tools are."""
import base64, io, os, subprocess, sys, tempfile, wave
import numpy as np
from playwright.sync_api import sync_playwright
here = os.path.dirname(os.path.abspath(__file__)); ide = os.path.join(here, '..', 'ide'); built = os.path.join(here, '..', 'build', 'ide')
tools = os.environ.get('V32_TOOLS_SRC', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
v32csharp = os.environ.get('V32CSHARP', os.path.join(tools, 'v32csharp')); v32sim = os.environ.get('V32SIM', os.path.join(tools, 'v32sim'))
sounds = os.environ.get('V32_SOUNDS', '/tmp/sounds')
shots = sys.argv[1] if len(sys.argv) > 1 else None
if shots: os.makedirs(shots, exist_ok=True)
failures = 0
def check(what, ok, detail=''):
    global failures
    failures += not ok
    print('%-6s%s%s' % ('ok' if ok else 'FAIL', what, '' if ok else ': %r' % (detail,)), flush=True)
def read(path): return open(path, 'rb').read()
def text(name): return read(os.path.join(ide, name)).decode()

PAGE = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>body{margin:0}%s%s</style>' % (text('ide.css'), text('wave.css'))
PAGE += '<div class="v32ide"><div id="box" style="height:100vh;flex:none"></div></div>'
PAGE += '<script src="audio.js"></script><script src="v32sound.js"></script>'
PAGE += '''<script>
// every source node and microphone stream is kept, to be looked at
window.sources = []; window.streams = []; window.contexts = 0;
const node = AudioContext.prototype.createBufferSource;
AudioContext.prototype.createBufferSource = function () { const n = node.call(this), stop = n.stop.bind(n); n.stop = () => { n.stopped = true; stop(); }; sources.push(n); return n; };
window.AudioContext = class extends AudioContext { constructor(o) { super(o); contexts++; } };
if (navigator.mediaDevices) { const gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); navigator.mediaDevices.getUserMedia = async c => { const s = await gum(c); streams.push(s); return s; }; }
</script><script src="lang.js"></script><script src="wave.js"></script><script>
window.got = { changed: [], errors: [] }; window.language = undefined;
const b64 = b => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
let audio;
window.editor = V32WAVE.make(document.getElementById('box'), { audio: () => audio ||= V32AUDIO.make(o => V32SOUND(o)), changed: (b, n) => got.changed.push({ name: n, data: b }), error: t => got.errors.push(t), language: () => window.language });
window.open_ = (name, data) => editor.show(name, unb64(data));
window.outside = []; document.addEventListener('keydown', e => outside.push((e.ctrlKey ? 'ctrl+' : '') + e.key));
</script>'''
FILES = {'': ('text/html', PAGE.encode()), 'lang.js': ('text/javascript', read(os.path.join(ide, '..', 'lang', 'lang.js'))), 'audio.js': ('text/javascript', read(os.path.join(ide, 'audio.js'))), 'wave.js': ('text/javascript', read(os.path.join(ide, 'wave.js'))),
         'v32sound.js': ('text/javascript', read(os.path.join(built, 'v32sound.js'))), 'v32sound.wasm': ('application/wasm', read(os.path.join(built, 'v32sound.wasm')))}
def serve(route):
    name = route.request.url.split('/', 3)[3].split('?')[0]
    if name in FILES: route.fulfill(status=200, content_type=FILES[name][0], body=FILES[name][1])
    else: route.fulfill(status=404, body='')

def wav(samples, rate=44100, channels=2):
    b = io.BytesIO()
    with wave.open(b, 'wb') as w:
        w.setnchannels(channels); w.setsampwidth(2); w.setframerate(rate); w.writeframes(np.asarray(samples, '<i2').tobytes())
    return b.getvalue()
def unwav(data):
    with wave.open(io.BytesIO(data), 'rb') as w:
        return (w.getframerate(), w.getnchannels(), w.getsampwidth()), np.frombuffer(w.readframes(w.getnframes()), '<i2').reshape(-1, w.getnchannels())
def rnd(x): return np.clip(np.floor(x + .5), -32768, 32767).astype(np.int16)

# one second with something different everywhere and on the two sides, quiet at both ends
def material():
    r = np.random.default_rng(1); n = 44100
    s = r.integers(-12000, 12000, (n, 2)).astype(np.int16)
    s[:3000] = r.integers(-90, 90, (3000, 2)); s[-5000:] = r.integers(-90, 90, (5000, 2))
    s[3000] = (500, -20); s[-5001] = (7, 400)
    return s

with sync_playwright() as pw:
    chromium = pw.chromium.launch(args=['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'])
    context = chromium.new_context(viewport={'width': 600, 'height': 480}, permissions=['microphone', 'clipboard-read', 'clipboard-write'])
    context.route('http://localhost/**', serve)
    errors = []
    def new_page():
        p = context.new_page()
        p.on('console', lambda m: m.type == 'error' and print('  page says:', m.text[:300])); p.on('pageerror', lambda e: errors.append(str(e)))
        p.goto('http://localhost/'); return p
    p = new_page()
    by = lambda k: p.locator('[data-wv="%s"]' % k)
    canvas = p.locator('.wv-stage canvas')
    def now():
        return np.frombuffer(base64.b64decode(p.evaluate('b64(new Uint8Array(editor.samples().buffer, editor.samples().byteOffset, editor.samples().byteLength))')), '<i2').reshape(-1, 2)
    def open_(name, data): p.evaluate('a => open_(...a)', [name, base64.b64encode(data).decode()])
    def saved():
        p.evaluate('editor.flush()'); name, data = p.evaluate('[got.changed.at(-1).name, b64(got.changed.at(-1).data)]'); return name, base64.b64decode(data)
    def sel(): a, b = int(by('s0').input_value()), by('s1').input_value(); return (a, int(b) + 1) if b else (a, a)
    def field(k, v): by(k).fill(str(v)); by(k).press('Enter')
    def select(a, b): field('s1', b - 1); field('s0', a); assert sel() == (a, b), (sel(), a, b)
    def key(k): p.keyboard.press(k)
    def shot(name):
        if shots: p.wait_for_timeout(200); p.screenshot(path=os.path.join(shots, name + '.png'))
    def box(): return canvas.bounding_box()

    # ---- every file of tests/sounds.sh opens, or says why not ----
    check('no AudioContext before a click', p.evaluate('contexts') == 0)
    for f in sorted(os.listdir(sounds)):
        p.evaluate('got.errors.length = 0'); open_(f, read(os.path.join(sounds, f)))
        info = p.locator('.wv-info').inner_text().replace('\n', ' | '); said = p.locator('.wv-message')
        if said.is_visible():
            why = said.inner_text(); want = {'bad-empty.wav': 'empty', 'bad-lfs.wav': 'Git LFS', 't.wma': 'WMA', 'bad-cut.wav': 'cut short'}.get(f)
            check('%s: refused: %s' % (f, why), want is not None and want in why and f in why and 'WAV' in why and p.evaluate('got.errors.length') == 0, why)
        else:
            n = len(now()); check('%s: %d samples, %s' % (f, n, info), 40000 < n < 50000 or f == 'bad-cut.wav', info)
    for name, data, want in (('page.mp3', b'<!DOCTYPE html><p>404', 'web page'), ('song.m4a', b'\0\0\0\x20ftypM4A \0\0\0\0junk' * 3, 'MP4'), ('noise.snd', bytes(range(7, 200)), 'unknown')):
        open_(name, data); why = p.locator('.wv-message').inner_text(); check('%s: says %s' % (name, want), want in why, why)
    check('nothing was reported as changed by opening', p.evaluate('got.changed.length') == 0)

    # ---- each edit, sample for sample ----
    s = material(); original = wav(s)
    def fresh(name='test.wav'): open_('other.wav', wav(s[:10])); open_(name, original)
    fresh(); check('a WAV opens exactly', np.array_equal(now(), s))
    def edit(what, do, want, rng=(5000, 20000)):
        fresh()
        if rng: select(*rng)
        do(); got = now(); ok = got.shape == want.shape and np.array_equal(got, want)
        check(what, ok, (got.shape, want.shape, int((got != want).sum()) if got.shape == want.shape else ''))
        if not np.array_equal(want, s):
            by('undo').click(); a = now(); by('redo').click(); check('... undo and redo give back exact samples', np.array_equal(a, s) and np.array_equal(now(), got))
    def press(k): return lambda: by(k).click()
    def part(f, a=5000, b=20000): out = s.copy(); out[a:b] = f(s[a:b]); return out
    def ramp(n, up): g = np.arange(n) / (n - 1); return (g if up else 1 - g)[:, None]
    edit('Trim', press('trim'), s[5000:20000])
    edit('Delete', press('delete'), np.concatenate([s[:5000], s[20000:]]))
    edit('Silence', press('silence'), part(lambda x: x * 0))
    edit('Silence on everything', press('silence'), s * 0, None)
    edit('Fade in', press('fadein'), part(lambda x: rnd(x * ramp(len(x), True))))
    edit('Fade out', press('fadeout'), part(lambda x: rnd(x * ramp(len(x), False))))
    edit('Fade out on everything', press('fadeout'), rnd(s * ramp(len(s), False)), None)
    edit('Volume 37 %', lambda: (by('volume').fill('37'), by('setvolume').click()), part(lambda x: rnd(x * (37 / 100))))
    edit('Volume 900 % clips', lambda: field('volume', 900), part(lambda x: rnd(x * 9.0)))
    by('volume').fill('100')
    edit('Normalize', press('normalize'), part(lambda x: rnd(x * (32767 * 10 ** (-1 / 20) / np.abs(x.astype(int)).max()))))
    check('... to -1 dB', abs(20 * np.log10(np.abs(now()[5000:20000].astype(int)).max() / 32767) + 1) < .001)
    edit('Reverse', press('reverse'), part(lambda x: x[::-1]))
    edit('Mono', press('mono'), part(lambda x: rnd(np.repeat(x.astype(int).sum(1, keepdims=True) / 2, 2, 1))))
    loud = np.where(np.abs(s.astype(int)).max(1) > 32767 * 10 ** -2.5)[0]
    edit('Trim silence', press('trimsilence'), s[loud[0]:loud[-1] + 1], None)
    n, m = len(s), 220; g = np.minimum(1, np.minimum(np.arange(n), n - 1 - np.arange(n)) / (221 - 1))
    edit('Soften ends (5 ms, the whole sound)', press('soften'), rnd(s * g[:, None]))
    edit('Insert silence', lambda: (by('gap').fill('0.25'), by('insert').click()), np.concatenate([s[:5000], np.zeros((11025, 2), np.int16), s[5000:]]))
    edit('Cut', press('cut'), np.concatenate([s[:5000], s[20000:]]))
    open_('second.wav', wav(s[30000:31000])); field('s0', 400); by('paste').click()
    check('Paste in another file, at the cursor', np.array_equal(now(), np.concatenate([s[30000:30400], s[5000:20000], s[30400:31000]])) and sel() == (400, 15400), sel())
    by('undo').click(); select(10, 30); by('paste').click(); check('Paste over the selection', np.array_equal(now(), np.concatenate([s[30000:30010], s[5000:20000], s[30030:31000]])))
    fresh(); select(100, 200); canvas.focus(); key('Control+c'); field('t1', 0); canvas.focus(); key('Control+v')
    check('Ctrl+C, Ctrl+V', np.array_equal(now(), np.concatenate([s[100:200], s])), (len(now()), sel()))
    key('Delete'); check('the Delete key removes the selection', np.array_equal(now(), s), len(now()))
    key('Delete'); check('... and does nothing without one', np.array_equal(now(), s))
    select(100, 200); canvas.focus(); key('Control+x'); check('Ctrl+X', np.array_equal(now(), np.concatenate([s[:100], s[200:]])))

    def sinc(x, percent):       # the same kernel, computed directly
        step = percent / 100; n = len(x); m = int(n / step + .5); cut = min(1, 1 / step); reach = 16 / cut; out = np.zeros((m, 2))
        for i in range(m):
            t = i * step; k = np.arange(max(0, int(np.ceil(t - reach))), min(n - 1, int(np.floor(t + reach))) + 1)
            u = np.abs(t - k) * cut; w = np.sinc(u) * (.42 + .5 * np.cos(np.pi * u / 16) + .08 * np.cos(2 * np.pi * u / 16)); out[i] = w @ x[k] / w.sum()
        return rnd(out)
    for percent in (150, 80):
        fresh(); select(5000, 9000); field('speed', percent); p.wait_for_function('editor.samples().length !== 88200')
        want = np.concatenate([s[:5000], sinc(s[5000:9000].astype(float), percent), s[9000:]]); got = now()
        worst = int(np.abs(got.astype(int) - want).max()) if got.shape == want.shape else None
        check('Speed %d %%: %d samples, within 1 of the windowed sinc computed in numpy (worst %s)' % (percent, len(got) - 40100, worst), worst is not None and worst <= 1, (got.shape, want.shape, worst))
        by('undo').click(); check('... undo', np.array_equal(now(), s))
    t = np.arange(44100) / 44100; open_('tone.wav', wav(np.repeat(rnd(10000 * np.sin(2 * np.pi * 440 * t))[:, None], 2, 1))); field('speed', 200); p.wait_for_function('editor.samples().length === 44100')
    spectrum = np.abs(np.fft.rfft(now()[:, 0])); check('Speed 200 %% doubles the pitch: %d Hz' % (spectrum.argmax() * 2), spectrum.argmax() * 2 == 880 and len(now()) == 22050)
    by('speed').fill('100')

    # ---- what is written ----
    fresh(); n0 = p.evaluate('got.changed.length'); by('reverse').click(); p.wait_for_timeout(100)
    check('on.changed waits', p.evaluate('got.changed.length') == n0); p.wait_for_timeout(600)
    check('... and comes about 400 ms after the edit', p.evaluate('got.changed.length') == n0 + 1)
    name, data = saved(); form, x = unwav(data)
    check('the bytes are a WAV at 44100 Hz, 16-bit stereo, with the same samples (Python wave)', name == 'test.wav' and form == (44100, 2, 2) and np.array_equal(x, s[::-1]), (name, form))
    open_('test.wav', data); check('the same name with those bytes keeps undo', by('undo').is_enabled())
    open_('test.wav', original); check('other bytes forget it', by('undo').is_disabled() and np.array_equal(now(), s))
    for f, words in (('s24_48k.wav', '48000 Hz'), ('u8.wav', 'becomes 44100'), ('f32.wav', 'becomes 44100')):
        open_(f, read(os.path.join(sounds, f))); before = p.locator('.wv-info').inner_text(); by('reverse').click(); after = p.locator('.wv-info').inner_text(); name, data = saved()
        check('%s: the info line says what it becomes, no question' % f, words in before and 'becomes 44100' in before and 'now 44100' in after and name == f and p.locator('.wv-ask').is_hidden() and unwav(data)[0] == (44100, 2, 2), (before, after, name))

    # ---- not a .wav: asked once ----
    mp3 = read(os.path.join(sounds, 't.mp3')); open_('t.mp3', mp3); m = now().copy(); n0 = p.evaluate('got.changed.length')
    by('reverse').click(); asked = p.locator('.wv-ask span').inner_text()
    check('MP3: the question', asked == 't.mp3 stays as it is; the edited sound becomes t.wav' and np.array_equal(now(), m), asked); shot('ask-600')
    by('no').click(); p.wait_for_timeout(600); check('... Cancel changes nothing', np.array_equal(now(), m) and p.evaluate('got.changed.length') == n0)
    by('reverse').click(); by('yes').click(); name, data = saved()
    check('... Continue: the edit is done and written as t.wav', name == 't.wav' and np.array_equal(unwav(data)[1], m[::-1]), name)
    by('fadein').click(); check('... not asked again', p.locator('.wv-ask').is_hidden() and saved()[0] == 't.wav')
    open_('t.wav', saved()[1]); check('... and shown again under the new name it keeps undo', by('undo').is_enabled())

    # ---- selecting with the mouse, the keys and the fields ----
    fresh(); b = box(); per = 44100 / canvas.evaluate('c => c.parentNode.clientWidth'); y = b['y'] + b['height'] / 2
    X = lambda px: b['x'] + px
    def drag(x0, x1):
        p.mouse.move(X(x0), y); p.mouse.down(); p.mouse.move(X(x1), y, steps=5); p.mouse.up()
    near = lambda got, px: abs(got - px * per) <= per
    drag(100, 250); a, e = sel(); check('drag selects', near(a, 100) and near(e, 250), (a, e, per))
    check('... the second fields agree', abs(float(by('t0').input_value()) - a / 44100) < 1e-4 and abs(float(by('t1').input_value()) - e / 44100) < 1e-4)
    p.keyboard.down('Shift'); p.mouse.click(X(350), y); p.keyboard.up('Shift'); a2, e2 = sel(); check('Shift+click extends', a2 == a and near(e2, 350), (a2, e2))
    p.wait_for_timeout(600); p.mouse.click(X(200), y); a3, e3 = sel(); check('a click sets the cursor', a3 == e3 and near(a3, 200), (a3, e3))
    step = int(per + .5); key('ArrowRight'); check('arrow keys move it by a pixel', sel() == (a3 + step, a3 + step), (sel(), a3, step))
    key('Shift+ArrowLeft'); key('Shift+ArrowLeft'); check('with Shift they select', sel() == (a3 - step, a3 + step), sel())
    key('Home'); check('Home', sel() == (0, 0)); key('Shift+End'); check('Shift+End', sel() == (0, 44100))
    key('Escape'); p.wait_for_timeout(600); p.mouse.dblclick(X(120), y); check('double-click selects all', sel() == (0, 44100), sel())
    field('s0', 7); field('s1', 6); key('Escape'); canvas.focus(); p.evaluate('outside.length = 0'); key('Control+a'); check('Ctrl+A', sel() == (0, 44100), sel())
    field('t0', 0.25); field('t1', 0.5); check('the fields in seconds', sel() == (11025, 22050), sel())
    canvas.focus(); key('Control+s'); key('Control+b'); key('Control+Enter'); key('q'); key('Control+z'); key('Space'); key('Space')
    out = p.evaluate('outside.filter(k => !/Control$/.test(k))'); check('keys that are not used reach the page, the used ones do not', out == ['ctrl+s', 'ctrl+b', 'ctrl+Enter', 'q'], out)
    n0 = len(now()); by('volume').focus(); key('Delete'); key('Space'); check('keys in a text field stay in it', len(now()) == n0 and by('volume').evaluate('e => e === document.activeElement'))
    by('volume').fill('100')
    select(100, 300); by('silence').click(); canvas.focus(); key('Control+z'); a = now(); key('Control+Shift+Z'); c = now(); key('Control+z'); key('Control+y')
    check('Ctrl+Z, Ctrl+Shift+Z, Ctrl+Y', np.array_equal(a, s) and not c[100:300].any() and np.array_equal(now(), c))
    fresh()
    for i in range(105): select(i, i + 1); by('silence').click()
    count = 0
    while by('undo').is_enabled() and count < 120: by('undo').click(); count += 1
    check('at most 100 steps of undo', count == 100 and np.array_equal(now()[5:], s[5:]) and not now()[:5].any(), count)

    # ---- zoom and scroll ----
    fresh(); b = box(); scroll = p.locator('.wv-scroll'); W = canvas.evaluate('c => c.parentNode.clientWidth')
    most = lambda: int(scroll.get_attribute('max'))
    check('all of it shows: nothing to scroll', most() == 0)
    p.mouse.move(X(300), y)
    for _ in range(20): p.mouse.wheel(0, -300); p.wait_for_timeout(20)
    check('the wheel zooms down to single samples (16 px each)', 44100 - most() - W / 16 <= 1, (most(), W))
    p.mouse.down(); p.mouse.up(); i = sel()[0]; check('... around the pointer', abs(i - 300 * 44100 / W) < 100, (i, 300 * 44100 / W))
    p.mouse.move(X(100), y); p.mouse.down(); p.mouse.move(X(100 + 16 * 7), y, steps=4); p.mouse.up(); check('... where a drag of 7 samples selects 7', sel()[1] - sel()[0] == 7, sel()); shot('samples-600')
    at = int(scroll.input_value()); p.keyboard.down('Shift'); p.mouse.wheel(0, 100); p.keyboard.up('Shift'); p.wait_for_timeout(100)
    check('Shift+wheel scrolls', int(scroll.input_value()) > at, (at, scroll.input_value()))
    by('all').click(); check('All', most() == 0)
    select(10000, 20000); by('zsel').click(); check('Selection', abs(most() - 34100) <= 1 and int(scroll.input_value()) == 10000, (most(), scroll.input_value()))
    by('all').click(); canvas.focus(); key('+'); first = most(); key('='); key('-'); check('+ and - keys', first > 0 and most() == first, (first, most()))
    by('out').click(); check('the buttons', most() == 0)

    # ---- playing ----
    fresh(); select(11025, 22050); p.evaluate('sources.length = 0'); by('loop').check(); canvas.focus(); key('Space'); p.wait_for_timeout(100)
    node = lambda: p.evaluate('(() => { const n = sources.at(-1), d = n.buffer.getChannelData(0); return { loop: n.loop, start: n.loopStart, end: n.loopEnd, length: n.buffer.length, rate: n.buffer.sampleRate, first: d[0] * 32768, last: d[d.length - 1] * 32768, stopped: !!n.stopped, count: sources.length }; })()')
    n = node(); check('Space plays the selection, looping: the source loops over exactly it', n['loop'] and n['start'] == 0 and abs(n['end'] - .25) < 1e-9 and n['length'] == 11025 and n['rate'] == 44100 and n['first'] == s[11025, 0] and n['last'] == s[22049, 0], n)
    heads = []
    for _ in range(12): p.wait_for_timeout(60); heads.append(int(canvas.get_attribute('data-playhead') or -1))
    check('the playhead moves and stays in the loop, going round', all(11025 <= h < 22050 for h in heads) and len(set(heads)) > 5 and any(b_ < a_ for a_, b_ in zip(heads, heads[1:])), heads)
    check('one AudioContext', p.evaluate('contexts') == 1)
    select(12000, 13000); n = node(); check('new loop points are heard at once', n['length'] == 1000 and n['first'] == s[12000, 0] and n['count'] == 3, n)
    by('loop').uncheck(); p.wait_for_timeout(200); n = node(); check('Loop off: no loop, and it ends by itself', not n['loop'] and by('play').inner_text() == 'Play', n)
    field('s1', 39999); field('s0', 40000); by('play').click(); n = node(); check('Play from the cursor', n['length'] == 4100 and n['first'] == s[40000, 0], n)
    p.wait_for_function('document.querySelector("[data-wv=play]").textContent === "Play"')
    by('loop').check(); select(0, 44100); by('play').click(); check('the button says Stop', by('play').inner_text() == 'Stop'); shot('playing-600'); by('play').click(); check('... and stops', node()['stopped'] and by('play').inner_text() == 'Play')
    by('play').click(); key('Space'); check('after a mouse click Space goes to the sound', node()['stopped'])
    by('play').click(); p.evaluate('editor.hide()'); check('hide() stops the sound', node()['stopped']); n0 = p.evaluate('sources.length'); key('Space'); check('... and the keys', p.evaluate('sources.length') == n0)
    by('loop').uncheck()

    # ---- code for the loop, run by the console ----
    ramp2 = np.zeros((4000, 2), np.int16); ramp2[:, 0] = np.arange(4000) * 4; ramp2[:, 1] = -ramp2[:, 0]
    open_('ramp.wav', wav(ramp2)); select(500, 1500)
    code = {}
    for language in (None, 'c', 'lua', 'asm', 'cs'):
        p.evaluate('l => { window.language = l }', language); by('loophere').click(); p.wait_for_timeout(50)
        shown = p.locator('.wv-code pre').inner_text(); copied = p.evaluate('navigator.clipboard.readText()')
        check('Loop here (%s): shown and on the clipboard' % language, p.locator('.wv-code').is_visible() and copied.strip() == shown.strip() and 'Copied' in p.locator('.wv-code span').inner_text(), (shown, copied))
        if language == 'c': shot('code-600')
        code[language or 'default'] = copied; by('closecode').click()
    check('C is the default', code['default'] == code['c'] and 'set_sound_loop_start( 499 )' in code['c'] and 'set_sound_loop_end( 1499 )' in code['c'], code['c'])
    T = tempfile.mkdtemp(prefix='wave-')
    open(os.path.join(T, 'ramp.wav'), 'wb').write(wav(ramp2))
    vsnd = b'V32-VSND' + (4000).to_bytes(4, 'little') + ramp2.tobytes()
    def put(name, t): open(os.path.join(T, name), 'w').write(t)
    put('a.c', code['c'] + '\n#include "time.h"\n\nvoid main()\n{\n    set_loop_ramp( 0 );\n    play_sound_in_channel( 0, 0 );\n    while( true ) end_frame();\n}\n')
    put('b.lua', '--#sound ramp "ramp.wav"\n' + code['lua'] + '\nfunction main()\n    set_loop_ramp(ramp)\n    music.play(ramp, 0, true)\n    while true do system.wait() end\nend\n')
    put('c.asm', 'jmp _start\n' + code['asm'] + '_start:\n  mov R0, 0\n  call _set_loop_ramp\n  out SPU_SelectedChannel, 0\n  out SPU_ChannelAssignedSound, 0\n  out SPU_Command, SPUCommand_PlaySelectedChannel\n_frame:\n  wait\n  jmp _frame\n')
    put('d.cs', '#sound Ramp "ramp.wav"\nusing Vircon32;\n\n' + code['cs'] + '\nclass Program\n{\n    static void Main()\n    {\n        RampLoop.Set(Ramp);\n        Audio.PlaySoundInChannel(Ramp, 0);\n        while (true) Video.WaitForNextFrame();\n    }\n}\n')
    def run(*args):
        r = subprocess.run(args, cwd=T, capture_output=True, text=True); return r.returncode == 0, (r.stdout + r.stderr)[-600:]
    cc, asm, lua, cs = tools + '/v32cc/bin/v32cc', tools + '/v32as/bin/v32as', tools + '/v32lua/bin/v32lua', v32csharp + '/bin/v32csharp'
    wait = 'end_frame' if 'WaitForNextFrame' else ''
    if 'WaitForNextFrame' not in read(v32csharp + '/lib/v32csharp/Vircon32.cs').decode():
        put('d.cs', read(os.path.join(T, 'd.cs')).decode().replace('Video.WaitForNextFrame()', 'Time.EndFrame()'))
    builds = {'c': [(cc, 'a.c', '-o', 'a.asm'), (asm, 'a.asm', '-o', 'a.vbin')], 'lua': [(lua, 'b.lua', '-o', 'b.asm'), (asm, 'b.asm', '-o', 'b.vbin')], 'asm': [(asm, 'c.asm', '-o', 'c.vbin')],
              'cs': [(cs, 'd.cs', '-o', 'd.vbin', '--cc=' + cc, '--as=' + asm)]}
    stems = {'c': 'a', 'lua': 'b', 'asm': 'c', 'cs': 'd'}
    for language, steps in builds.items():
        for step_ in steps:
            ok, said = run(*step_)
            if not ok: break
        check('the %s code compiles with %s' % (language, os.path.basename(steps[0][0])), ok, said)
        if not ok or not os.path.exists(v32sim + '/bin/v32sim'): continue
        vbin = read(os.path.join(T, stems[language] + '.vbin'))
        head = bytearray(128); head[:8] = b'V32-CART'
        for at, v in ((8, 1), (80, 1), (92, 1), (96, 128), (100, len(vbin)), (104, 128 + len(vbin)), (112, 128 + len(vbin)), (116, len(vsnd))): head[at:at + 4] = v.to_bytes(4, 'little')
        open(os.path.join(T, stems[language] + '.v32'), 'wb').write(bytes(head) + vbin + vsnd)
        ok, said = run(v32sim + '/bin/v32sim', '-B', v32sim + '/bios/StubBios.v32', '--run', '--fast', '--max-frames=30', '--audio=out.wav', '-n', stems[language] + '.v32')
        if not os.path.exists(os.path.join(T, 'out.wav')): check('... v32sim runs it', False, said); continue
        left = unwav(read(os.path.join(T, 'out.wav')))[1][:, 0].astype(int); os.remove(os.path.join(T, 'out.wav'))
        start = np.flatnonzero(left)
        if not len(start): check('... v32sim plays it', False, said); continue
        heard = left[start[0] - 1:]; scale = heard[1] / 4; index = np.rint(heard[:6000] / (4 * scale)).astype(int)      # sample i holds 4 i
        want = np.concatenate([np.arange(1500), np.tile(np.arange(500, 1500), 5)])[:len(index)]
        bad = np.flatnonzero(index != want)
        check('... in v32sim it plays 0..1499 and then 500..1499 again and again, exactly the selection', len(index) > 3600 and not len(bad), (len(index), bad[:5], index[bad[:5]], want[bad[:5]]))

    # ---- recording ----
    open_('take.wav', wav(s[:1000])); check('no microphone before the click', p.evaluate('streams.length') == 0)
    field('s0', 600); by('record').click(); p.wait_for_selector('.wv-meter:not([hidden])'); p.wait_for_timeout(1200)
    level = p.evaluate('document.querySelector(".wv-meter meter").value'); elapsed = p.locator('.wv-meter output').inner_text(); shot('recording-600')
    check('recording: level and elapsed time', level > 0 and float(elapsed.split()[0]) >= .8, (level, elapsed))
    by('record').click(); got = now(); n = len(got) - 1000
    check('... inserted at the cursor, %d samples, and it sounds' % n, 35000 < n < 90000 and np.array_equal(got[:600], s[:600]) and np.array_equal(got[600 + n:], s[600:1000]) and np.abs(got[600:600 + n].astype(int)).max() > 100 and sel() == (600, 600 + n), (n, sel()))
    check('... the tracks are stopped', p.evaluate('streams.every(x => x.getTracks().every(t => t.readyState === "ended"))'))
    by('undo').click(); check('... undo takes it out', np.array_equal(now(), s[:1000]))
    p.evaluate('editor.blank()'); check('blank(): an empty recording', len(now()) == 0 and by('play').is_disabled())
    by('record').click(); p.wait_for_selector('.wv-meter:not([hidden])'); p.wait_for_timeout(500); key('Space'); check('Space stops a recording', len(now()) > 8000 and p.locator('.wv-meter').is_hidden(), len(now()))
    name, data = saved(); check('... written as recording.wav', name == 'recording.wav' and np.array_equal(unwav(data)[1], now()), name)
    by('record').click(); p.wait_for_selector('.wv-meter:not([hidden])'); p.wait_for_timeout(300); p.evaluate('editor.hide()'); p.wait_for_timeout(100)
    check('hide() stops the microphone', p.evaluate('streams.length === 3 && streams.every(x => x.getTracks().every(t => t.readyState === "ended"))'))
    open_('take.wav', wav(s[:1000])); p.evaluate('() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("no", "NotAllowedError")); }'); by('record').click(); p.wait_for_timeout(100)
    why = p.locator('.wv-note').inner_text(); check('permission refused: ' + why, 'not allowed' in why and by('record').inner_text() == 'Record', why)
    p.evaluate('Object.defineProperty(window, "isSecureContext", { value: false })'); by('record').click(); p.wait_for_timeout(100)
    why = p.locator('.wv-note').inner_text(); check('an http page: ' + why, 'https' in why, why)

    open_('take.wav', wav(s[:100])); by('delete').click(); name, data = saved(); open_('x.wav', wav(s[:5])); open_('take.wav', data)
    check('a sound with everything deleted opens again, empty', len(data) == 44 and len(now()) == 0 and p.locator('.wv-message').is_hidden())

    # ---- ten minutes ----
    p.close(); p = new_page(); canvas = p.locator('.wv-stage canvas'); p.set_viewport_size({'width': 1050, 'height': 650})
    frames = 600 * 44100
    p.evaluate('''n => { const s = new Int16Array(2 * n); let x = 1; for (let i = 0; i < 2 * n; i++) { x = x * 16807 % 2147483647; s[i] = ((x & 8191) - 4096) * (1 + Math.sin(i / 2000000)); }
      window.long = V32AUDIO.wav(s); }''', frames)
    took = p.evaluate('async () => { const t = performance.now(); await editor.show("long.wav", long); return performance.now() - t; }')
    check('10 minutes open in %.0f ms' % took, took < 5000 and p.evaluate('editor.samples().length') == 2 * frames, took)
    DRAW = '''async steps => { const c = document.querySelector('.wv-stage canvas'), r = c.getBoundingClientRect(), times = [];
      for (let k = 0; k < steps; k++) { const t = performance.now(); c.dispatchEvent(new WheelEvent('wheel', { deltaY: k < steps / 2 ? -60 : 60, clientX: r.left + 400, clientY: r.top + 50, bubbles: true, cancelable: true }));
        await new Promise(ok => requestAnimationFrame(ok)); c.getContext('2d').getImageData(0, 0, 1, 1); times.push(performance.now() - t); }
      times.sort((a, b) => a - b); return [times[times.length >> 1], times.at(-1)]; }'''
    median, worst = p.evaluate(DRAW, 80)
    check('... zooming in and out again: a frame takes %.1f ms (median), %.1f ms (worst), display wait included' % (median, worst), median < 40 and worst < 150, (median, worst))
    for label, js in (('selecting all of it', 'document.querySelector("[data-wv=s1]").value = 26459999; document.querySelector("[data-wv=s1]").dispatchEvent(new Event("change", { bubbles: true }))'),
                      ('Fade in on a second of it', 'const q = k => document.querySelector(`[data-wv=${k}]`); q("s1").value = 44099; q("s1").dispatchEvent(new Event("change", { bubbles: true })); q("fadein").click()'),
                      ('Delete of that second', 'document.querySelector("[data-wv=delete]").click()'), ('Undo', 'document.querySelector("[data-wv=undo]").click()'),
                      ('writing the WAV', 'editor.flush()')):
        ms = p.evaluate('async () => { const t = performance.now(); %s; return performance.now() - t; }' % js)
        check('... %s: %.0f ms' % (label, ms), ms < 1500, ms)
    info = p.locator('.wv-info').inner_text(); check('... size and the note: ' + info.replace('\n', ' | '), '100.9 MB' in info and 'above 10 MB' in info, info); shot('long-1050')

    # ---- looks: nothing cut off or overlapping ----
    LAYOUT = '''() => { const root = document.querySelector('.wv-root'), bad = [], R = root.getBoundingClientRect();
      const items = [...root.querySelectorAll('button, input, label')].filter(e => e.offsetParent && !e.closest('[hidden]'));
      for (const e of items) { const r = e.getBoundingClientRect(); if (r.left < R.left - .5 || r.right > R.right + .5 || e.scrollWidth > e.clientWidth + 1 && e.tagName === 'BUTTON') bad.push('cut: ' + (e.dataset.wv || e.textContent)); }
      const flat = items.filter(e => e.tagName !== 'LABEL');
      flat.forEach((a, i) => flat.slice(i + 1).forEach(b => { const p = a.getBoundingClientRect(), q = b.getBoundingClientRect(); if (p.left < q.right - .5 && q.left < p.right - .5 && p.top < q.bottom - .5 && q.top < p.bottom - .5) bad.push('overlap: ' + a.dataset.wv + ' ' + b.dataset.wv); }));
      const unnamed = [...root.querySelectorAll('button, input, canvas, meter')].filter(e => !(e.getAttribute('aria-label') || e.labels?.[0]?.textContent.trim() || e.textContent.trim()));
      return { bad, unnamed: unnamed.map(e => e.outerHTML), stage: root.querySelector('.wv-stage').clientHeight, hidden: root.scrollHeight - root.clientHeight, wide: root.scrollWidth - root.clientWidth }; }'''
    two = np.zeros((88200, 2)); tt = np.arange(88200) / 44100
    two[:, 0] = 24000 * np.sin(2 * np.pi * 220 * tt) * np.exp(-((tt % .5) * 6)); two[:, 1] = 18000 * np.sin(2 * np.pi * 330 * tt) * np.minimum(1, tt)
    for w, h in ((600, 480), (1050, 650), (400, 700), (380, 700)):
        p.set_viewport_size({'width': w, 'height': h}); open_('other.wav', wav(s[:5])); open_('explosion.wav', wav(rnd(two))); select(11025, 44100); p.wait_for_timeout(150)
        m = p.evaluate(LAYOUT); check('%dx%d: nothing cut off or overlapping, waveform %d px high, all in view' % (w, h, m['stage']), not m['bad'] and m['wide'] <= 0 and m['hidden'] <= 0 and m['stage'] >= 130, m)
        check('... every control has a name', not m['unnamed'], m['unnamed']); shot('wave-%dx%d' % (w, h))
    open_('mono.wav', wav(np.repeat(rnd(two[:, :1]), 2, 1))); shot('mono-380')
    open_('lfs.wav', read(os.path.join(sounds, 'bad-lfs.wav'))); shot('refused-380')
    open_('a-rather-long-name-of-a-sound.mp3', mp3); by('reverse').click(); shot('ask-380'); m = p.evaluate(LAYOUT); check('... the question fits at 380px', not m['bad'] and m['wide'] <= 0, m)
    by('yes').click(); p.evaluate('window.language = "cs"'); select(1000, 9000); by('loophere').click(); shot('code-380'); m = p.evaluate(LAYOUT); check('... the code panel too', m['wide'] <= 0 and not [x for x in m['bad'] if 'cut' in x], m)

    check('no page errors', not errors, errors)
    chromium.close()
print('%d failed' % failures if failures else 'all passed')
sys.exit(1 if failures else 0)
