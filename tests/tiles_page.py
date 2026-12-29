#!/usr/bin/env python3
"""tiles_page.py WEB_DIR [PICTURES_DIR]: the tile map editor, the optimizer and what a page can decide (data-languages and so on), in Chromium. WEB_DIR: build/web (make web ide)."""
import base64, functools, http.server, io, os, struct, sys, tempfile, threading, zipfile
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright
web = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else 'build/web'); pictures = sys.argv[2] if len(sys.argv) > 2 else None
failures = 0
def check(what, ok, detail=''):
    global failures
    failures += not ok
    print('%-6s%s%s' % ('ok' if ok else 'FAIL', what, '' if ok else ': %r' % (detail,)))

site = tempfile.mkdtemp(prefix='tiles-')
for f in ('ide.js', 'embed.js'): os.symlink(os.path.join(web, f), os.path.join(site, f))
def page_with(name, attributes): open(os.path.join(site, name), 'w').write('<!doctype html><meta charset="utf-8"><body style="margin:0"><div data-v32ide data-storage="%s" %s></div><script src="ide.js"></script>' % (name, attributes))
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=site)); threading.Thread(target=server.serve_forever, daemon=True).start()
url = 'http://127.0.0.1:%d/' % server.server_port

# a picture of 4 x 2 tiles of 16 x 16: the first empty, the others each of one colour
colours = [(0, 0, 0, 0), (200, 40, 40, 255), (40, 200, 40, 255), (40, 40, 200, 255), (200, 200, 40, 255), (40, 200, 200, 255), (200, 40, 200, 255), (230, 230, 230, 255)]
im = Image.new('RGBA', (64, 32)); d = ImageDraw.Draw(im)
for n, c in enumerate(colours): d.rectangle([n % 4 * 16, n // 4 * 16, n % 4 * 16 + 15, n // 4 * 16 + 15], fill=c)
b = io.BytesIO(); im.save(b, 'PNG'); tiles = base64.b64encode(b.getvalue()).decode()

with sync_playwright() as pw:
    chromium = pw.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required']); context = chromium.new_context(viewport={'width': 1500, 'height': 900})
    def visit(name):
        p = context.new_page(); p.on('pageerror', lambda e: check('no page errors', False, str(e))); p.goto(url + name); p.wait_for_function('window.v32ide', timeout=60000); return p
    page_with('all.html', '')
    p = visit('all.html')
    by = lambda k: p.locator('[data-tm="%s"]' % k)
    ide = lambda k: p.locator('.v32ide [data-id="%s"]' % k).first
    S = lambda e: p.evaluate("v32ide.studio('tiles').state." + e)
    def make(files):                                   # a zip through Import, as a visitor would
        z = io.BytesIO(); zf = zipfile.ZipFile(z, 'w')
        for n, t in files.items(): zf.writestr(n, t)
        zf.close(); p.locator('input[data-id=pick]').set_input_files({'name': 'maptest.zip', 'mimeType': 'application/zip', 'buffer': z.getvalue()}); p.wait_for_function("document.querySelector('[data-id=projects]').value.startsWith('maptest')")
    def add(name):
        ide('add').click(); p.locator('dialog input[name=name]').fill(name); p.locator('dialog [value=yes]').click(); p.wait_for_function('n => v32ide.files()[n] !== undefined', arg=name)
    def tick(n=1):                                     # which file is open
        p.wait_for_timeout(150 * n)
    def at(x, y):
        b = p.locator('.tm-root .px-stage canvas').bounding_box(); z = S('zoom'); m = S('map')
        return b['x'] + S('ox') + (x + .5) * m['tw'] * z, b['y'] + S('oy') + (y + .5) * m['th'] * z
    def click(x, y, **k): p.mouse.click(*at(x, y), **k)
    def drag(a, b, button='left'): p.mouse.move(*at(*a)); p.mouse.down(button=button); p.mouse.move(*at(*b), steps=5); p.mouse.up(button=button)
    def choose(n, m=None):                             # tile n of the palette, to m
        b = p.locator('.tm-pick canvas').bounding_box(); a = p.evaluate("v32ide.studio('tiles').palette()[0]")
        spot = lambda n: (b['x'] + (n % 4 + .5) * a['pw'], b['y'] + (n // 4 + .5) * a['ph'])
        p.mouse.move(*spot(n)); p.mouse.down(); p.mouse.move(*spot(m if m is not None else n), steps=3); p.mouse.up()
    def row(y, l=0): p.evaluate('v32ide.settled()'); w = S('map')['width']; return p.evaluate("([y, l]) => { const m = v32ide.studio('tiles').map(); return [...m.layers[l].tiles.subarray(y * m.width, (y + 1) * m.width)]; }", [y, l])
    def text(): p.evaluate('v32ide.settled()'); return p.evaluate("new TextDecoder().decode(v32ide.files()['maps/level.tmx'])")
    def shot(name):
        if pictures: p.wait_for_timeout(200); p.screenshot(path=os.path.join(pictures, name + '.png'))

    program = '''#include "video.h"
#include "time.h"
#tilemap LEVEL "maps/level.tmx"
#texture TILES "gfx/tiles.png"
void main( void )
{
    select_texture( TILES );
    for( int n = 0; n < 8; n++ )
    {
        select_region( n );
        define_region_topleft( n % 4 * 16, n / 4 * 16, n % 4 * 16 + 15, n / 4 * 16 + 15 );
    }
    while( true )
    {
        clear_screen( color_black );
        for( int y = 0; y < LEVEL_HEIGHT; y++ )
          for( int x = 0; x < LEVEL_WIDTH; x++ )
            if( LEVEL[ y ][ x ] )
            {
                select_region( LEVEL[ y ][ x ] );
                draw_region_at( x * LEVEL_TILE_WIDTH, y * LEVEL_TILE_HEIGHT );
            }
        end_frame();
    }
}
'''
    make({'main.c': program, 'gfx/tiles.png': base64.b64decode(tiles)})
    add('maps/level.tmx'); tick()
    check('+ makes a map, in a folder', 'width="40" height="23"' in text() and p.locator('.tm-root').is_visible())
    check('it asks for the picture', 'picture' in by('note').inner_text(), by('note').inner_text())
    by('picture').select_option('gfx/tiles.png'); p.wait_for_function("v32ide.studio('tiles').state.map.sets.length === 1"); tick()
    check('the picture is written as seen from the map', 'source="../gfx/tiles.png" width="64" height="32"' in text() and 'tilecount="8" columns="4"' in text(), text()[:600])
    choose(3); click(2, 1); check('a tile', row(1)[2] == 4, row(1))
    drag((5, 1), (9, 1)); check('a line of them', row(1)[5:10] == [4] * 5, row(1))
    choose(1, 6); click(20, 10); check('a brush of 2 x 2', row(10)[20:22] == [2, 3] and row(11)[20:22] == [6, 7], (row(10), row(11)))
    choose(2); p.keyboard.press('r'); drag((0, 20), (39, 22)); check('a rectangle', all(row(y) == [3] * 40 for y in (20, 21, 22)), row(20))
    choose(5); p.keyboard.press('f'); click(30, 21); check('fill', row(22) == [6] * 40 and row(19) == [0] * 40, row(22))
    p.locator('.tm-root .px-stage canvas').focus(); p.keyboard.press('Control+z'); tick(); check('undo', row(22) == [3] * 40, row(22)); p.keyboard.press('Control+y'); tick(); check('redo', row(22) == [6] * 40, row(22))
    p.keyboard.press('e'); click(2, 1); check('the eraser', row(1)[2] == 0)
    click(20, 10, button='right'); check('the right button takes a tile', S('brush').get('w') == 1 and p.evaluate("v32ide.studio('tiles').state.brush.ids[0]") == 2)
    p.keyboard.press('s'); drag((20, 10), (21, 11)); p.keyboard.press('Control+x'); tick(); check('select and cut', row(10)[20] == 0 and S('brush')['w'] == 2); p.keyboard.press('Control+v'); click(3, 5); tick(); check('and paste', row(5)[3:5] == [2, 3], row(5))
    by('nums').check(); shot('tiles')
    by('add').click(); tick(); by('name').fill('Things'); by('name').press('Enter'); tick(); choose(7); click(1, 1); check('a second layer', row(1, 1)[1] == 8 and 'name="Things"' in text(), text()[-300:])
    check('its line names it', '"Things"' in by('line').inner_text() and 'LEVEL_THINGS' in by('line').inner_text(), by('line').inner_text())
    by('down').click(); tick(); t = text(); check('below the first', t.index('"Things"') < t.index('name="Map"')); p.locator('.tm-root .px-stage canvas').focus(); p.keyboard.press('Control+z'); tick(); t = text(); check('undone', t.index('"Things"') > t.index('name="Map"'))
    by('size').click(); by('w').fill('30'); by('h').fill('20'); by('sizes').locator('[type=submit]').click(); tick(); check('another size', len(row(1)) == 30 and row(1)[5] == 4 and row(1, 1)[1] == 8 and 'width="30" height="20"' in text())
    ide('files').locator('[data-file="main.c"]').click(); tick(); ide('files').locator('[data-file="maps/level.tmx"]').click(); tick(2); check('it is all there on coming back', row(1)[5] == 4 and not by('undo').is_disabled())
    p.locator('[data-layer="0"]').click(); check('the first layer needs no name', by('line').inner_text() == '#tilemap LEVEL "maps/level.tmx"', by('line').inner_text())

    # a .vmap in the same editor: its width comes from the program, the picture is kept with the project, and only the numbers are written
    def raw(name): p.evaluate('v32ide.settled()'); v = bytes(p.evaluate("n => [...v32ide.files()[n]]", name)); return list(struct.unpack('<%di' % (len(v) // 4), v))
    def put(name, numbers): p.locator('input[data-id=pick]').set_input_files({'name': name, 'mimeType': 'application/octet-stream', 'buffer': struct.pack('<%di' % len(numbers), *numbers)}); p.wait_for_function('n => v32ide.files()[n] !== undefined', arg=name); tick(2)
    put('Map.vmap', [0] * 600); check('a .vmap opens in the editor, as wide as the map it is made of', p.locator('.tm-root').is_visible() and [S('map')[k] for k in ('width', 'height', 'tw')] == [30, 20, 16], S('map')['width'])
    put('wall.vmap', [0, 1, 2, 3, 4, 5] * 8); check('another one: a guess', S('map')['width'] * S('map')['height'] == 48 and not by('layers').is_visible() and by('wide').is_visible(), S('map')['width'])
    by('wide').select_option('6'); tick(); check('another width moves the rows, not the numbers', row(1) == [0, 2, 3, 4, 5, 6] and raw('wall.vmap') == [0, 1, 2, 3, 4, 5] * 8, row(1)); check('its line has the size', by('line').inner_text() == '#tilemap WALL "wall.vmap" 6 8', by('line').inner_text())
    by('picture').select_option('gfx/tiles.png'); p.wait_for_function("v32ide.studio('tiles').state.map.sets.length === 1"); tick(); choose(7); click(0, 1); check('painting writes the number', raw('wall.vmap')[6:12] == [7, 1, 2, 3, 4, 5], raw('wall.vmap')); by('nums').check(); shot('vmap')
    ide('files').locator('[data-file="main.c"]').click(); tick(); ide('files').locator('[data-file="Map.vmap"]').click(); tick(2); ide('files').locator('[data-file="wall.vmap"]').click(); tick(2); check('width and picture are still there', S('map')['width'] == 6 and p.evaluate("v32ide.studio('tiles').palette().length") == 1, S('map')['width'])
    put('minus.vmap', [1, -1, 3, 4]); check('numbers that are no tiles: not in the editor', not p.locator('.tm-root').is_visible())
    add('new.vmap'); tick(2); check('+ makes one', len(raw('new.vmap')) == 920 and S('map')['width'] == 40)

    # the program with it, optimized as well, and a breakpoint in the optimized one
    def words(level, **more):
        ide('options').click(); p.locator('dialog select[name=optimize]').select_option(level); p.locator('dialog [value=yes]').click(); tick(); ide('build').click(); p.wait_for_function("document.querySelector('.v32ide [data-id=result]').textContent.startsWith('Built') || document.querySelector('.v32ide [data-id=result]').textContent.startsWith('Not')", timeout=60000); tick()
        return p.evaluate('v32ide.result()')
    r = words(''); check('the program is built with it', r['ok'], r['log'][-4:]); plain = r.get('words')
    ide('run').click(); p.wait_for_function('window.v32emu && v32emu.debug && v32emu.debug.state() === 0 && v32ide.result().ok', timeout=60000); p.wait_for_timeout(2500)
    def seen(x, y):
        shot_ = Image.open(io.BytesIO(p.locator('.machine canvas').first.screenshot())).convert('RGB'); return shot_.getpixel((int((x * 16 + 8) * shot_.width / 640), int((y * 16 + 8) * shot_.height / 360)))
    near = lambda a, b: all(abs(i - j) < 14 for i, j in zip(a, b))
    check('and shows it', near(seen(5, 1), colours[3]) and near(seen(3, 5), colours[1]) and near(seen(12, 12), (0, 0, 0)), (seen(5, 1), seen(3, 5), seen(12, 12))); shot('tiles-run')
    r = words('-O2'); check('v32opt makes it shorter', r['ok'] and r['words'] < plain and any(l.startswith('v32opt -O2') for l in r['log']), (plain, r.get('words'), r['log'][-4:]))
    ide('files').locator('[data-file="main.c"]').click(); line = program.split('\n').index('        end_frame();') + 1
    p.locator('.cm-lineNumbers .cm-gutterElement', has_text=str(line)).first.scroll_into_view_if_needed(); g = p.locator('.cm-lineNumbers .cm-gutterElement', has_text=str(line)).first.bounding_box(); p.mouse.click(g['x'] - 8, g['y'] + g['height'] / 2); tick()
    ide('run').click(); at = p.wait_for_function('(() => { const a = v32ide.stoppedAt(); return a && a.line ? a : null; })()', timeout=60000).json_value(); check('a breakpoint holds in the optimized program', at == {'file': 'main.c', 'line': line}, at); shot('tiles-opt')
    p.close()

    # ---- what a page decides ----
    page_with('some.html', '''data-languages="asm,c" data-actions="-import,-folder,-get" data-options="hosted,optimize,cc" data-fixed='{"cc":"-Wextra","optimize":"-O1"}' data-defaults='{"hosted":true}' data-editors="tiles" data-project="lab" data-files="main.c,given.h,tiles.png" data-readonly="given.*" data-lang="en"''')
    open(os.path.join(site, 'main.c'), 'w').write('#include "given.h"\nvoid main( void ) { while( true ) {} }\n'); open(os.path.join(site, 'given.h'), 'w').write('#define GIVEN 1\n'); open(os.path.join(site, 'tiles.png'), 'wb').write(b.getvalue())
    p = visit('some.html'); p.wait_for_function("document.querySelector('[data-id=projects]').value === 'lab'"); tick()
    check('buttons left out', all(not ide(k).is_visible() for k in ('import', 'folder', 'rom', 'language')) and all(ide(k).is_visible() for k in ('new', 'zip', 'options', 'build', 'add')))
    ide('options').click(); shown = p.evaluate("[...document.querySelectorAll('dialog [name]')].map(e => [e.name, e.disabled, e.type === 'checkbox' ? e.checked : e.value])"); shot('options'); check('options: those of the page, fixed ones greyed', shown == [['hosted', False, True], ['optimize', True, '-O1'], ['cc', True, '-Wextra']], shown); p.locator('dialog [value=yes]').click(); tick()
    ide('build').click(); p.wait_for_function("document.querySelector('.v32ide [data-id=result]').textContent.startsWith('Built')", timeout=60000); log = p.evaluate('v32ide.result().log'); check('and used', any('--hosted' in l and '-Wextra' in l for l in log) and any(l.startswith('v32opt -O1') for l in log), log)
    ide('new').click(); shown = p.evaluate("[...document.querySelectorAll('dialog [name=kind]')].map(e => e.value)"); check('beginnings in the order of the languages', shown[0] == 'asm' and set(shown) <= {'asm', 'c', 'sprite', 'map', ''} and 'c' in shown, shown); p.locator('dialog [value=no]').click()
    ide('add').click(); p.locator('dialog input[name=name]').fill('x.lua'); p.locator('dialog [value=yes]').click(); tick(); check('no Lua here', 'assembly, C' in p.locator('dialog').inner_text(), p.locator('dialog').inner_text()); p.locator('dialog button').click()
    ide('files').locator('[data-file="given.h"]').click(); tick(); p.locator('.cm-content').click(); p.keyboard.type('xx'); tick(4); check('a file that stays as it is', p.evaluate("new TextDecoder().decode(v32ide.files()['given.h'])") == '#define GIVEN 1\n' and not ide('rename').is_visible() and not ide('remove').is_visible()); shot('locked')
    ide('files').locator('[data-file="tiles.png"]').click(); tick(); check('no texture editor: the picture is only shown', p.locator('.view img').is_visible())
    p.close()

    page_with('own.html', 'data-languages="lua" data-templates="lab_3.zip,lua" data-lang="fr"')
    with zipfile.ZipFile(os.path.join(site, 'lab_3.zip'), 'w') as z: z.writestr('main.lua', 'function main() while true do ioports.gpu.sync() end end\n')
    p = visit('own.html'); p.wait_for_function("document.querySelector('[data-id=projects]').value === 'lab_3'"); ide('new').click(); check("a page's own beginnings", p.evaluate("[...document.querySelectorAll('dialog [name=kind]')].map(e => e.value)") == ['lab_3.zip', 'lua', ''] and 'lab 3' in p.locator('dialog').inner_text(), p.locator('dialog').inner_text())
    p.close()
    chromium.close()
print('%d failures' % failures if failures else 'all is well'); sys.exit(failures > 0)
