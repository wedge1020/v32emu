#!/usr/bin/env python3
"""pixels_page.py [PICTURES_DIR]: the picture editor in Chromium (needs playwright and Pillow), and its code through the real compilers."""
import base64, io, os, subprocess, sys, tempfile
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright
here = os.path.dirname(os.path.abspath(__file__)); ide = os.path.join(here, '..', 'ide')
tools = os.environ.get('V32_TOOLS_SRC', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
pictures = sys.argv[1] if len(sys.argv) > 1 else None
failures = 0
def check(what, ok, detail=''):
    global failures
    failures += not ok
    print('%-6s%s%s' % ('ok' if ok else 'FAIL', what, '' if ok else ': %r' % (detail,)))
def read(name): return open(os.path.join(ide, name), encoding='utf-8').read()
def png(im):
    b = io.BytesIO(); im.save(b, 'PNG'); return base64.b64encode(b.getvalue()).decode()
page = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>body{margin:0}%s%s</style>' % (read('ide.css'), read('pixels.css'))
page += '<div class="v32ide"><div id="box" style="height:100vh;flex:none"></div></div>'
page += '<script>%s</script><script>%s</script><script>%s</script><script>%s</script><script>%s</script>' % (read('../lang/lang.js'), read('panes.js'), read('tmx.js'), read('build.js'), read('pixels.js'))
page += '''<script>
window.got = { changed: [], regions: [], errors: [] };
const b64 = b => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
window.editor = V32PIXELS.make(document.getElementById('box'), { changed: b => got.changed.push(b64(b)), regions: t => got.regions.push(t), error: t => got.errors.push(t) });
window.open_ = (name, data, regions) => editor.show(name, unb64(data), regions);
window.outside = []; document.addEventListener('keydown', e => outside.push((e.ctrlKey ? 'ctrl+' : '') + e.key));
</script>'''

with sync_playwright() as pw:
    chromium = pw.chromium.launch(); context = chromium.new_context(viewport={'width': 900, 'height': 700}); p = context.new_page()
    p.on('console', lambda m: m.type == 'error' and print('  page says:', m.text[:300])); p.on('pageerror', lambda e: (check('no page errors', False, str(e))))
    folder = tempfile.mkdtemp(prefix='pixels-'); open(os.path.join(folder, 'p.html'), 'w').write(page)
    p.goto('file://' + os.path.join(folder, 'p.html'))
    by = lambda k: p.locator('[data-px="%s"]' % k)
    state = lambda e: p.evaluate('editor.state.' + e)
    def open_(name, im, regions=None): p.evaluate('a => open_(...a)', [name, png(im), regions])
    def at(x, y):
        b = p.locator('.px-stage canvas').bounding_box(); z, ox, oy = state('zoom'), state('ox'), state('oy')
        return b['x'] + ox + (x + .5) * z, b['y'] + oy + (y + .5) * z
    def drag(a, b, button='left', steps=4, keys=()):
        for k in keys: p.keyboard.down(k)
        p.mouse.move(*at(*a)); p.mouse.down(button=button); p.mouse.move(*at(*b), steps=steps); p.mouse.up(button=button)
        for k in keys: p.keyboard.up(k)
    def click(x, y, **kw): p.mouse.click(*at(x, y), **kw)
    def pixel(x, y): return tuple(p.evaluate('([x, y]) => { const i = editor.image(); return [...i.data.subarray((y*i.width+x)*4, (y*i.width+x)*4+4)]; }', [x, y]))
    def saved():
        p.evaluate('editor.flush()'); return Image.open(io.BytesIO(base64.b64decode(p.evaluate('got.changed.at(-1)')))).convert('RGBA')
    def raw(): p.evaluate('editor.flush()'); return p.evaluate('got.changed.at(-1)')
    now = lambda: bytes(p.evaluate('Array.from(editor.image().data)'))
    def key(k): p.keyboard.press(k)
    def colour(h): by('hex').fill(h); by('hex').press('Enter'); p.locator('.px-stage canvas').focus()
    def shot(name):
        if pictures: p.wait_for_timeout(150); p.screenshot(path=os.path.join(pictures, name + '.png'))
    clear = lambda w, h: Image.new('RGBA', (w, h), (0, 0, 0, 0))
    black, red, nothing = (0, 0, 0, 255), (255, 0, 0, 255), (0, 0, 0, 0)

    # ---- the file itself: every byte survives, whatever the alpha ----
    odd = Image.frombytes('RGBA', (64, 40), bytes((i * 7 + i // 256) & 255 if i % 4 != 3 else [0, 1, 2, 128, 255][i // 4 % 5] for i in range(64 * 40 * 4)))
    back = p.evaluate('async s => { const i = await V32BUILD.png(unb64(s)); return b64(await V32PIXELS.encode(i)); }', png(odd))
    again = Image.open(io.BytesIO(base64.b64decode(back)))
    check('encode keeps colour under alpha 0 and low alpha (read by Pillow)', again.mode == 'RGBA' and again.tobytes() == odd.tobytes(), again.mode)
    open_('odd.png', odd); click(0, 0); s = saved()
    check('... also after drawing on it', s.getpixel((0, 0)) == black and s.tobytes()[4:] == odd.tobytes()[4:])
    colour('#11223300'); click(1, 0); check('a colour with alpha 0 can be drawn and is saved', saved().getpixel((1, 0)) == (17, 34, 51, 0), saved().getpixel((1, 0)))

    # ---- drawing ----
    colour('#000000'); open_('a.png', clear(32, 32), None); key('b')
    start = raw() if p.evaluate('got.changed.length') else None
    first = now(); n = p.evaluate('got.changed.length')
    drag((1, 1), (10, 4), steps=1)
    check('a pencil stroke has no gaps', all(pixel(x, 1 + round((x - 1) / 3))[3] == 255 for x in range(1, 11)))
    p.wait_for_timeout(800); check('on.changed comes by itself', p.evaluate('got.changed.length') == n + 1)
    s = saved(); check('... with the exact colours', s.getpixel((1, 1)) == black and s.getpixel((10, 4)) == black and s.getpixel((0, 0)) == nothing)
    after = now(); key('Control+z'); check('undo returns the exact bytes', now() == first); key('Control+Shift+Z'); check('redo too', now() == after)
    key('Control+z'); key('Control+y'); check('Ctrl+Y redoes', now() == after)
    by('undo').click(); check('the undo button', now() == first); by('redo').click(); p.locator('.px-stage canvas').focus()
    key('e'); click(1, 1); check('the eraser writes 0,0,0,0', pixel(1, 1) == nothing)
    colour('#FF000080'); key('b'); click(1, 1); click(1, 1); check('drawing replaces, it does not blend', pixel(1, 1) == (255, 0, 0, 128))
    colour('#FF0000'); click(3, 20, button='right'); check('the right button draws the second colour', pixel(3, 20) == (255, 255, 255, 255))
    key('x'); click(4, 20); check('X swaps the colours', pixel(4, 20) == (255, 255, 255, 255)); key('x')
    by('brush').fill('3'); click(20, 20); by('brush').fill('1')
    check('brush size 3', all(pixel(x, y) == red for x in (19, 20, 21) for y in (19, 20, 21)) and pixel(22, 20) == nothing)

    open_('b.png', clear(32, 32)); colour('#FF0000')
    lit = lambda: {(x, y) for y in range(32) for x in range(32) if now_[(y * 32 + x) * 4 + 3]}
    key('l'); drag((2, 2), (12, 2)); now_ = now(); check('a line', lit() == {(x, 2) for x in range(2, 13)}, sorted(lit()))
    key('Control+z'); drag((2, 2), (12, 10), keys=('Shift',)); now_ = now(); check('Shift: a line at 45 degrees', lit() == {(2 + i, 2 + i) for i in range(11)}, sorted(lit()))
    key('Control+z'); key('r'); drag((2, 3), (8, 7)); now_ = now()
    check('a rectangle', lit() == {(x, y) for x in range(2, 9) for y in range(3, 8) if x in (2, 8) or y in (3, 7)}, sorted(lit()))
    key('Control+z'); by('filled').check(); drag((8, 7), (2, 3)); now_ = now(); check('... filled', lit() == {(x, y) for x in range(2, 9) for y in range(3, 8)})
    key('Control+z'); p.locator('.px-stage canvas').focus(); drag((2, 2), (9, 5), keys=('Shift',)); now_ = now(); check('Shift: a square', lit() == {(x, y) for x in range(2, 10) for y in range(2, 10)})
    key('Control+z'); key('o'); drag((2, 2), (16, 12)); now_ = now(); e = lit()
    check('a filled ellipse', {(9, 2), (9, 12), (2, 7), (16, 7), (9, 7)} <= e and (2, 2) not in e and e == {(18 - x, y) for x, y in e} == {(x, 14 - y) for x, y in e}, sorted(e))
    key('Control+z'); by('filled').uncheck(); drag((2, 2), (16, 12)); now_ = now(); o = lit()
    check('an ellipse outline', o < e and (9, 7) not in o and {(9, 2), (9, 12), (2, 7), (16, 7)} <= o, sorted(o))
    key('f'); colour('#00FF00'); click(9, 7); now_ = now()
    check('fill stays inside the ellipse', pixel(9, 7) == (0, 255, 0, 255) and pixel(0, 0) == nothing and sum(pixel(x, y) == (0, 255, 0, 255) for x, y in e) == len(e - o), None)
    colour('#0000FF'); click(0, 0); check('fill outside', pixel(31, 31) == (0, 0, 255, 255) and pixel(9, 7) == (0, 255, 0, 255))
    key('i'); click(9, 7); check('the picker', state('colours[0]') == [0, 255, 0, 255], state('colours[0]'))
    key('b'); p.keyboard.down('Alt'); click(0, 0); p.keyboard.up('Alt'); check('Alt+click picks while drawing', state('colours[0]') == [0, 0, 255, 255] and pixel(0, 0) == (0, 0, 255, 255))
    p.locator('[data-px="used"] button[data-colour="#FF0000"]').click(button='right'); check('palette: right click is the second colour', state('colours[1]') == [255, 0, 0, 255])

    p.evaluate('outside.length = 0'); p.locator('.px-stage canvas').focus(); key('Control+b'); key('Control+Enter'); key('b'); key('q')
    seen = p.evaluate('outside'); check('Ctrl+B and Ctrl+Enter reach the page, used keys do not', 'ctrl+b' in seen and 'ctrl+Enter' in seen and 'q' in seen and 'b' not in seen, seen)

    # ---- selection ----
    im = clear(32, 32); d = ImageDraw.Draw(im); d.rectangle((2, 2, 5, 4), fill=red); d.point((2, 2), fill=(9, 9, 9, 255))
    open_('c.png', im); mark = (9, 9, 9, 255); key('s'); drag((2, 2), (5, 4))
    check('a selection', state('sel') == {'x': 2, 'y': 2, 'w': 4, 'h': 3} and 'Selection 4 × 3' in p.locator('.px-status').text_content(), state('sel'))
    first = now(); drag((3, 3), (13, 3)); check('dragging moves it', pixel(2, 2) == nothing and pixel(12, 2) == mark)
    key('Control+z'); check('... one step of history', now() == first)
    drag((2, 2), (5, 4)); drag((3, 3), (13, 13), keys=('Control',)); check('Ctrl+drag copies', pixel(2, 2) == mark and pixel(12, 12) == mark)
    key('ArrowRight'); key('Shift+ArrowDown'); check('arrows nudge by 1 and 8', pixel(13, 20) == mark and pixel(12, 12) == nothing, state('sel'))
    key('Control+c'); key('Delete'); check('Delete clears', pixel(13, 20) == nothing)
    key('Control+v'); check('paste, at the top left of what is seen', pixel(0, 0) == mark and pixel(1, 0) == red)
    key('Control+x'); check('cut', pixel(0, 0) == nothing)
    open_('d.png', clear(16, 16)); p.locator('.px-stage canvas').focus(); key('Control+v'); check('the clipboard is kept across pictures', pixel(0, 0) == mark)
    by('fliph').click(); check('flip the selection horizontally', pixel(3, 0) == mark and pixel(0, 0) == red)
    by('flipv').click(); check('... and vertically', pixel(3, 2) == mark)
    by('rotate').click(); check('... and rotate it', state('sel')['w'] == 3 and state('sel')['h'] == 4, state('sel'))
    key('Escape'); check('Escape puts it down', state('sel') is None)
    im = clear(8, 4); im.putpixel((0, 0), mark); open_('e.png', im); by('fliph').click(); check('flip the whole picture', pixel(7, 0) == mark)
    by('flipv').click(); check('... vertically', pixel(7, 3) == mark); by('rotate').click()
    check('rotate the whole picture', p.evaluate('editor.size()') == {'width': 4, 'height': 8} and pixel(0, 7) == mark, p.evaluate('editor.size()'))
    by('undo').click(); check('... undone, size and all', p.evaluate('editor.size()') == {'width': 8, 'height': 4} and pixel(7, 3) == mark)
    p.locator('.px-stage canvas').focus(); key('Control+a'); check('Ctrl+A', state('sel') == {'x': 0, 'y': 0, 'w': 8, 'h': 4}); key('b'); check('another tool puts it down', state('sel') is None)

    # ---- size ----
    im = clear(8, 4); im.putpixel((1, 1), mark); open_('f.png', im); first = now()
    by('size').click(); by('w').fill('16'); by('h').fill('12'); shot('size-panel'); p.locator('.px-size [type=submit]').click()
    check('Size: keep the pixels', saved().size == (16, 12) and pixel(1, 1) == mark and pixel(15, 11) == nothing)
    by('undo').click(); check('... undone', now() == first)
    by('size').click(); by('w').fill('16'); by('h').fill('8'); p.locator('.px-size [value=scale]').check(); p.locator('.px-size [type=submit]').click()
    check('Size: scale', saved().size == (16, 8) and all(pixel(x, y) == mark for x in (2, 3) for y in (2, 3)) and pixel(4, 2) == nothing)

    # ---- the view ----
    open_('g.png', clear(64, 64)); z = state('zoom'); check('opens fitted', z > 1, z)
    px, py = at(10, 20); tx = lambda: ((px - p.locator('.px-stage canvas').bounding_box()['x'] - state('ox')) / state('zoom'), (py - p.locator('.px-stage canvas').bounding_box()['y'] - state('oy')) / state('zoom'))
    before = tx(); p.mouse.move(px, py); p.mouse.wheel(0, -100); p.wait_for_timeout(100)
    check('the wheel zooms one step at the pointer', state('zoom') > z and max(abs(a - b) for a, b in zip(before, tx())) < .2, (z, state('zoom'), before, tx()))
    p.locator('.px-stage canvas').focus(); key('-'); check('- zooms out', state('zoom') == z); key('+'); check('+ zooms in', state('zoom') > z)
    ox, oy = state('ox'), state('oy'); b = p.locator('.px-stage canvas').bounding_box()
    p.mouse.move(b['x'] + 100, b['y'] + 100); p.mouse.down(button='middle'); p.mouse.move(b['x'] + 70, b['y'] + 80); p.mouse.up(button='middle')
    check('middle drag pans', (state('ox'), state('oy')) == (ox - 30, oy - 20), (ox, oy, state('ox'), state('oy')))
    p.keyboard.down('Space'); p.mouse.down(); p.mouse.move(b['x'] + 100, b['y'] + 100); p.mouse.up(); p.keyboard.up('Space')
    check('Space+drag pans, drawing nothing', (state('ox'), state('oy')) == (ox, oy) and not any(now()))
    by('fit').click(); check('Fit', state('zoom') == z)

    # ---- regions ----
    im = clear(64, 48); d = ImageDraw.Draw(im)
    d.ellipse((2, 2, 13, 13), fill=(251, 242, 54, 255)); d.rectangle((18, 3, 29, 13), fill=(99, 155, 255, 255)); d.rectangle((34, 2, 40, 13), fill=(172, 50, 50, 255))
    d.point((42, 5), fill=red); d.rectangle((4, 20, 11, 30), fill=(106, 190, 48, 255))
    open_('ball.png', im, '# mine\nwalk_1 2 2 13 13 2 2\nnot a line\n'); key('g')
    check('regions are read', p.evaluate('editor.regions()') == [{'name': 'walk_1', 'x0': 2, 'y0': 2, 'x1': 13, 'y1': 13, 'hx': 2, 'hy': 2}], p.evaluate('editor.regions()'))
    last = lambda: p.evaluate('editor.regions().at(-1)')
    p.locator('.px-stage canvas').focus(); drag((18, 3), (29, 13)); r = last()
    check('a drag makes a region', (r['x0'], r['y0'], r['x1'], r['y1'], r['hx'], r['hy']) == (18, 3, 29, 13, 18, 3), r)
    drag((29.5, 13.5), (31, 15)); r = last(); check('a handle resizes', (r['x0'], r['x1'], r['y1']) == (18, 31, 15), r)
    drag((24, 9), (26, 10)); r = last(); check('dragging moves, hotspot with it', (r['x0'], r['y0'], r['hx'], r['hy']) == (20, 4, 20, 4), r)
    drag((20, 4), (25, 12)); r = last(); check('the hotspot can be dragged', (r['hx'], r['hy'], r['x0']) == (25, 12, 20), r)
    p.locator('[data-hot=c]').click(); r = last(); check('preset: center', (r['hx'], r['hy']) == (27, 10), r)
    p.locator('[data-hot=bc]').click(); r = last(); check('preset: bottom center', (r['hx'], r['hy']) == (27, r['y1']), r)
    by('name').fill('walk_1'); by('name').press('Enter'); check('names are kept unique', last()['name'] == 'walk_1_2', last())
    by('name').fill('2 big!'); by('name').press('Enter'); check('... and usable as identifiers', last()['name'] == '_2_big_', last())
    p.locator('[data-field=x1]').fill('33'); p.locator('[data-field=x1]').press('Enter'); check('number fields', last()['x1'] == 33)
    by('up').click(); check('Move up changes the number', p.evaluate('editor.regions()[0].name') == '_2_big_')
    by('down').click(); check('Move down', last()['name'] == '_2_big_')
    shot('regions')
    p.evaluate('editor.flush()'); text = p.evaluate('got.regions.at(-1)')
    check('on.regions gives the file', p.evaluate('t => V32PIXELS.parse(t)', text) == p.evaluate('editor.regions()') and text.startswith('#'), text)
    by('drop').click(); check('Delete', len(p.evaluate('editor.regions()')) == 1); p.locator('.px-stage canvas').focus(); key('Control+z'); check('... undoable', len(p.evaluate('editor.regions()')) == 2)
    by('find').click(); check('Find sprites asks first', by('ask').is_visible() and len(p.evaluate('editor.regions()')) == 2)
    by('yes').click(); found = [(r['x0'], r['y0'], r['x1'], r['y1']) for r in p.evaluate('editor.regions()')]
    check('... and finds them, in reading order', found == [(2, 2, 13, 13), (18, 3, 29, 13), (34, 2, 42, 13), (4, 20, 11, 30)], found)
    check('find: gap 0 keeps the dot apart', p.evaluate('V32PIXELS.find(editor.image(), 0).length') == 5)
    by('tiles').check(); by('cut').click(); by('yes').click(); r = p.evaluate('editor.regions()')
    check('Cut into tiles, empty ones left out', [(q['x0'], q['y0']) for q in r] == [(0, 0), (16, 0), (32, 0), (0, 16)] and r[0]['x1'] == 15, r)
    p.locator('[data-region="0"]').click(); by('count').fill('3'); by('speed').fill('4'); seen = set()
    for i in range(20): seen.add(by('preview').get_attribute('data-frame')); p.wait_for_timeout(30)
    check('the animation preview runs through them', seen == {'0', '1', '2'}, seen)
    check('... and shows pixels', p.evaluate('(() => { const c = document.querySelector("[data-px=preview]"); return c.getContext("2d").getImageData(0, 0, c.width, c.height).data.some(v => v); })()'))
    shot('tiles')
    p.locator('.px-stage canvas').focus(); key('Control+z'); key('Control+z'); n = len(p.evaluate('editor.regions()'))
    drag((36, 33), (50, 45)); r = last(); check('with the tile grid a new region snaps to tiles', (r['x0'], r['y0'], r['x1'], r['y1']) == (32, 32, 63, 47) and len(p.evaluate('editor.regions()')) == n + 1, r)
    by('tiles').uncheck()

    # ---- the same picture again keeps history ----
    open_('h.png', clear(8, 8)); key('b'); click(1, 1); b = raw(); p.evaluate('b => editor.show("h.png", unb64(b))', b)
    check('showing what is open keeps the history', len(state('undo')) == 1)
    open_('h.png', clear(8, 8)); check('... other bytes forget it', len(state('undo')) == 0)
    p.evaluate('editor.show("bad.png", new Uint8Array([1,2,3]))')
    check('a picture that cannot be read says so', 'cannot be shown' in p.locator('.px-message').text_content() and p.locator('.px-message').is_visible() and p.evaluate('got.errors.length') == 1 and p.evaluate('editor.image()') is None)

    # ---- the three languages, through the real compilers ----
    open_('ball.png', im, 'walk_1 2 2 13 13 8 13\nWalk_1 18 3 29 13 -2 3\njump 34 2 42 13 34 2\n')
    make = lambda lang: p.evaluate('l => V32PIXELS.code(editor.regions(), "ball", l)', lang)
    work = tempfile.mkdtemp(prefix='code-', dir=folder)
    def put(name, text): open(os.path.join(work, name), 'w').write(text)
    def compile_(args, out):
        r = subprocess.run(args, cwd=work, capture_output=True, text=True, timeout=60); said = r.stdout + r.stderr
        return r.returncode == 0 and os.path.exists(os.path.join(work, out)) and 'rror' not in said and 'arning' not in said, said
    cc, lua, asm = tools + '/v32cc/bin/v32cc', tools + '/v32lua/bin/v32lua', tools + '/v32as/bin/v32as'
    put('regions.h', make('c')); put('main.c', '#include "regions.h"\nvoid main( void ) { define_regions_ball( 0 ); }\n')
    check('C: compiles with v32cc', *compile_([cc, '-Wall', 'main.c', '-o', 'c.asm'], 'c.asm'))
    check('... and assembles', *compile_([asm, 'c.asm', '-o', 'c.vbin'], 'c.vbin'))
    put('regions.lua', make('lua')); put('main.lua', '--#include "regions.lua"\nfunction main()\n    define_regions_ball(0)\n    ioports.gpu.sync()\nend\n')
    check('Lua: compiles with v32lua', *compile_([lua, '--no-build-scripts', 'main.lua', '-o', 'lua.asm'], 'lua.asm'))
    check('... and assembles', *compile_([asm, 'lua.asm', '-o', 'lua.vbin'], 'lua.vbin'))
    put('regions.asm', make('asm')); put('main.asm', 'jmp __start\n%include "regions.asm"\n__start:\n  mov R0, 0\n  call _define_regions_ball\n  mov R1, BALL_JUMP\n  hlt\n')
    check('assembly: assembles with v32as', *compile_([asm, 'main.asm', '-o', 'a.vbin'], 'a.vbin'))
    check('the files say where they come from', all('ball.regions' in make(l).split('\n')[0] for l in ('c', 'lua', 'asm')))

    # ---- a big picture ----
    big = Image.new('RGBA', (1024, 1024)); big.putdata([(x & 255, y & 255, (x ^ y) & 255, 255 if (x // 32 + y // 32) % 2 else 0) for y in range(1024) for x in range(1024)])
    open_('big.png', big); p.wait_for_timeout(500); key_ = p.locator('.px-stage canvas'); key_.focus(); key('b'); by('brush').fill('8'); key_.focus()
    for i in range(3): key('+')
    p.wait_for_timeout(200)
    p.evaluate('window.long = []; new PerformanceObserver(l => long.push(...l.getEntries().map(e => Math.round(e.duration)))).observe({ entryTypes: ["longtask"] }); window.gaps = []; let t = performance.now(); (function f(n) { gaps.push(n - t); t = n; requestAnimationFrame(f); })(t)')
    b = key_.bounding_box(); p.mouse.move(b['x'] + 20, b['y'] + 20); p.mouse.down()
    for i in range(200): p.mouse.move(b['x'] + 20 + i * 2, b['y'] + 20 + (i % 40) * 8)
    p.mouse.up(); p.wait_for_timeout(200)
    stroke = p.evaluate('[long.splice(0), Math.round(Math.max(...gaps.splice(0)))]')
    check('1024 x 1024: a 200 step stroke has no long tasks', stroke[0] == [], stroke)
    p.wait_for_timeout(2000); after_ = p.evaluate('[long.splice(0), Math.round(Math.max(...gaps.splice(0)))]')
    print('       measured: stroke: long tasks %s ms, longest frame %d ms; saving afterwards: long tasks %s ms, longest frame %d ms' % (stroke[0], stroke[1], after_[0], after_[1]))
    check('... saving it', saved().size == (1024, 1024))
    t = p.evaluate('(() => { const t = performance.now(); V32PIXELS.find(editor.image()); return Math.round(performance.now() - t); })()')
    dots = p.evaluate('(() => { const d = new Uint8Array(1024*1024*4); for (let y = 0; y < 1024; y += 2) for (let x = 0; x < 1024; x += 2) d[(y*1024+x)*4+3] = 1; const t = performance.now(), a = V32PIXELS.find({ width: 1024, height: 1024, data: d }, 0).length, b = V32PIXELS.find({ width: 1024, height: 1024, data: d }, 1).length; return [a, b, Math.round(performance.now() - t)]; })()')
    check('find is quick at 1024 x 1024', t < 500 and dots[0] == 262144 and dots[1] == 1 and dots[2] < 2000, (t, dots))
    print('       measured: find %d ms; 262144 separate dots, twice: %d ms' % (t, dots[2]))

    # ---- how it looks ----
    im = clear(64, 48); d = ImageDraw.Draw(im)
    for i, c in enumerate([(251, 242, 54, 255), (99, 155, 255, 255), (172, 50, 50, 255), (106, 190, 48, 255)]): d.ellipse((i * 16 + 1, 2, i * 16 + 14, 15), fill=c, outline=black)
    for w, h in ((600, 480), (900, 700), (400, 700)):
        p.set_viewport_size({'width': w, 'height': h}); open_('look%d.png' % w, im, 'a_rather_long_region_name_for_walking 1 2 14 15 8 15\nball_2 17 2 30 15 24 9\n')
        p.wait_for_timeout(200); by('fit').click(); key_.focus(); key('b'); p.mouse.move(*at(5, 5)); shot('draw-%d' % w)
        key('s'); drag((17, 2), (30, 15)); shot('select-%d' % w)
        key('g'); p.wait_for_timeout(100); shot('regions-%d' % w)
        over = p.evaluate('(() => { const r = document.querySelector(".px-root"), s = r.querySelector(".px-side"); return [r.scrollWidth - r.clientWidth, s.scrollWidth - s.clientWidth, document.documentElement.scrollHeight - innerHeight]; })()')
        check('%d x %d: nothing sticks out' % (w, h), max(over) <= 0, over)
        key('b')
    by('size').click(); shot('size-400')
    chromium.close()
print('%d failures' % failures); sys.exit(1 if failures else 0)
