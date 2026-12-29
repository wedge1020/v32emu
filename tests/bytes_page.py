#!/usr/bin/env python3
"""bytes_page.py WEB_BUILD [PICTURES_DIR]: what a build makes, as a group of the files, and the viewer that shows it word by word, in the IDE in Chromium (needs playwright)."""
import functools, http.server, os, struct, sys, threading, time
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
MAIN = '''#include "time.h"
#include "string.h"
#texture SHIP "gfx/ship.vtex"
#sound HIT "hit.vsnd"
int[4] table = { 1, 2, 3, SHIP + HIT };
void hello( int n ) { int[20] s; strcpy( s, "Hello, world" ); s[ n ] = table[ n & 3 ]; }
void main( void )
{
    float f = 1.5;
    while( 1 ) { hello( 3 ); f = f * 2.5; end_frame(); }
}
'''
W, H = 1000, 900                                        # large enough for a scroll bar that covers more than one row a pixel, with one word a line
vtex = b'V32-VTEX' + struct.pack('<II', W, H) + b''.join(struct.pack('<I', 0xFF000000 | i) for i in range(W * H))
vsnd = b'V32-VSND' + struct.pack('<I', 5) + struct.pack('<10h', 1, -1, 300, -300, 32767, -32768, 7, 8, 9, 10)
with sync_playwright() as pw:
    chromium = pw.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
    p = chromium.new_context(viewport={'width': 1440, 'height': 900}).new_page(); wrong = []
    p.on('pageerror', lambda e: wrong.append(str(e)))
    by = lambda i: p.locator(':not(.machine *)[data-id="%s"]' % i); name = lambda: p.locator('dialog [name=name]'); yes = lambda: p.locator('dialog button[value=yes]')
    files = lambda: p.evaluate('Object.keys(window.v32ide.files())'); kib = lambda n, d: {'name': n, 'mimeType': 'application/octet-stream', 'buffer': d}
    made = lambda: p.locator('[data-product]').evaluate_all('l => l.map(b => b.dataset.product)'); product = lambda f: p.locator('[data-product="%s"]' % f)
    view = lambda k: p.locator('.by-root [data-by="%s"]' % k); rows = lambda: p.locator('.by-rows div').all_inner_texts(); info = lambda: ' '.join(p.locator('.by-info').inner_text().split())
    def go(t): view('find').fill(t); view('find').press('Enter'); p.wait_for_timeout(80); return p.locator('.by-rows .by-sel').first.inner_text() if p.locator('.by-rows .by-sel').count() else None
    def build(): by('build').click(); p.wait_for_timeout(200); until(lambda: by('result').text_content().startswith(('Built', 'Not'))); return by('result').text_content()
    def option(yes_):
        by('options').click(); p.locator('dialog [name=products]').set_checked(yes_); yes().click(); p.wait_for_timeout(200)
    def write(f, t): p.locator('[data-file="%s"]' % f).click(); p.locator('.cm-content').click(); p.keyboard.press('Control+a'); p.evaluate("t => document.execCommand('insertText', false, t)", t); p.wait_for_timeout(700)
    p.goto(at + 'ide.html'); until(lambda: p.evaluate('!!window.v32ide'), 30)
    by('new').click(); name().fill('parts'); p.locator('dialog [value=""]').first.check(); yes().click(); until(lambda: by('projects').input_value() == 'parts' and files() == [])
    by('add').click(); name().fill('main.c'); yes().click(); until(lambda: 'main.c' in files()); write('main.c', MAIN)
    by('add').click(); name().fill('gfx/ship.png'); yes().click(); until(lambda: 'gfx/ship.png' in files()); p.wait_for_timeout(500)
    by('pick').set_input_files(kib('hit.vsnd', vsnd)); until(lambda: 'hit.vsnd' in files()); p.wait_for_timeout(500)
    check('a program is built', build() == 'Built', by('log').text_content()); check('without the option nothing more is shown', p.locator('[data-group=products]').count() == 0 and p.evaluate('window.v32ide.result().products === undefined'))
    with p.expect_download() as d: by('rom').click()
    plain = open(d.value.path(), 'rb').read()
    option(True); check('the option shows the group', p.locator('[data-group=products]').count() == 1 and 'Build makes them' in by('files').inner_text(), by('files').inner_text())
    build(); check('... and Build fills it', made()[:5] == ['parts.v32', 'obj/parts.vbin', 'obj/parts.asm', 'obj/gfx/ship.vtex', 'obj/parts.xml'], made()); check("... not with the project's own files", 'main.c' not in made() and 'hit.vsnd' not in made() and 'obj/hit.vsnd' not in made(), made()); check('... and makes the same cartridge', bytes(p.evaluate('[...window.v32ide.result().rom]')) == plain)

    # the cartridge: its sections, as v32ls lists them, and the words, checked against the file itself
    product('parts.v32').click(); word = lambda i: struct.unpack_from('<I', plain, 4 * i)[0]; n = word(34); code = 35; tex = 35 + n; snd = tex + 4 + 64 * 64
    check('the cartridge opens', until(lambda: p.locator('.by-root').is_visible()) and by('file').text_content() == 'parts.v32'); sections = p.locator('.by-list tr').all_inner_texts(); picture(p, 'v32')
    check('its sections', [s.split('\t')[0].strip() for s in sections] == ['V32-CART', 'V32-VBIN', 'V32-VTEX 0', 'V32-VSND 0'], sections); check('... where they are', [s.split('\t')[2].strip() for s in sections] == ['0x%08X' % w for w in (0, 32, tex, snd)], (sections, tex, snd))
    check('the header, field by field', any('ROM version' in r and '0x00000014' in r for r in rows()) and any('program begins at' in r and '0x00000020' in r[20:] for r in rows()), rows()); check('it cannot be changed here', not by('rename').is_visible() and not by('remove').is_visible() and by('keep').is_visible())
    with p.expect_download() as d: by('keep').click()
    check('Save a copy', open(d.value.path(), 'rb').read() == plain and d.value.suggested_filename == 'parts.v32')

    check('an offset in the file', go('%X' % code) == '%08X' % word(code) and '0x%08X' % code in info() and 'memory 0x20000000' in info() and 'V32-VBIN 0x00000003' in info(), info())
    view('base').select_option('section'); check('... in the section', go('3') == '%08X' % word(code), info()); view('base').select_option('memory'); check('... in memory', go('20000010') == '%08X' % word(code + 16) and 'file 0x%08X' % (code + 16) in info(), info())
    check('rows begin with addresses of the console', any(r.startswith('0x20000010') for r in rows()) or any(r.startswith('0x2000001') for r in rows()), rows()); check('... and a header has none', any(r.startswith('—') for r in rows()), rows())
    check('textures and sounds by number', go('T0+10') == '%08X' % word(tex + 4 + 16) and go('S0+1') == '%08X' % word(snd + 3 + 1) and 'left 300' in info() and 'right -300' in info(), info()); check('what is not there says so', go('30000000') is not None and 'there is no 30000000 here' in info(), info())
    view('as').select_option('bytes'); go('S0+2'); check('bytes in the order of the file', p.locator('.by-sel').inner_text() == ' '.join('%02X' % b for b in plain[4 * (snd + 5):4 * (snd + 6)]), p.locator('.by-sel').inner_text()); picture(p, 'bytes'); view('as').select_option('words')

    # the program as instructions
    view('code').check(); check('a function by its name', go('hello') is not None and any('hello:' in r for r in rows()) and any('CALL' in r and 'strcpy' in r for r in rows()), rows()); picture(p, 'code'); check('... with the line of the source', any('main.c:6' in r for r in rows()), rows())
    check('text is no instruction', any('Hello' in ''.join(r.split()) or r.rstrip().endswith('Hell') for r in (go('__literal_string_0') and rows())), rows()); check('a variable is not in the file', go('table') is not None and 'is a variable' in info(), info())
    go('main'); view('base').select_option('memory'); p.locator('.by-scroll').press('ArrowDown'); check('the keys go from instruction to instruction', 'MOV BP, SP' in info(), info()); p.locator('.by-info button').click(); check('... and the button to the source', until(lambda: by('file').text_content() == 'main.c' and p.locator('.cm-content').is_visible()))
    product('obj/parts.vbin').click(); check('the binary has the same addresses', until(lambda: p.locator('.by-list tr').count() == 1) and go('20000010') == '%08X' % word(code + 16)); p.locator('.by-scroll').press('Shift+ArrowRight'); p.locator('.by-scroll').press('Shift+ArrowRight'); check('Shift marks more', '3 words' in info(), info())
    go('20000004-2000000A'); check('a range is marked', '7 words' in info() and p.locator('.by-sel').count() == 7, (info(), p.locator('.by-sel').count()))

    product('obj/parts.asm').click(); check('the assembly is text', until(lambda: p.locator('.cm-content').is_visible()) and '__function_main' in p.locator('.cm-content').inner_text()); p.locator('.cm-content').click(); before = p.locator('.cm-content').inner_text(); p.keyboard.type('zzz'); check('... that cannot be changed', p.locator('.cm-content').inner_text() == before and 'obj/parts.asm' not in files()); picture(p, 'asm')
    build(); check('a build leaves it open', by('file').text_content() == 'obj/parts.asm' and p.locator('.cm-content').is_visible())
    product('obj/gfx/ship.vtex').click(); check('the converted picture', until(lambda: p.locator('.by-list canvas').count() == 1) and '64 × 64' in p.locator('.by-list').inner_text())
    write('main.c', MAIN.replace('hello( 3 );', 'helo( 3 );')); check('what does not build', build().startswith('Not built'), by('result').text_content()); check('... leaves no old products behind', 'parts.v32' not in made(), made())
    write('main.c', MAIN); build(); p.locator('[data-group=products]').click(); check('the group folds', not product('parts.v32').is_visible()); p.locator('[data-group=products]').click()

    # large files, and files of the project
    by('pick').set_input_files(kib('level.vmap', struct.pack('<6I', 1, 2, 3, 65, 0xFFFFFFFF, 67))); check('a .vmap of the project opens too, if its numbers are no tiles', until(lambda: p.locator('.by-root').is_visible() and by('file').text_content() == 'level.vmap') and any('00000041' in r for r in rows()), rows()); check('... and can be renamed', by('rename').is_visible() and not by('keep').is_visible())
    by('pick').set_input_files(kib('odd.dat', b'\0\1\2\3\4\5\6')); check('one that ends within a word', until(lambda: by('file').text_content() == 'odd.dat') and any('060504' in r for r in rows()), rows())
    big = b'V32-CART' + plain[8:88] + struct.pack('<2I', 1, 0) + plain[96:128] + plain[128:128 + 12 + 4 * n] + vtex
    by('pick').set_input_files(kib('big.v32', big)); until(lambda: by('file').text_content() == 'big.v32' and p.locator('.by-list tr').count() == 3); view('per').select_option('1'); view('base').select_option('file'); view('code').uncheck(); total = p.evaluate('window.v32ide.bytes().rows()'); check('a large one', total > 900000, total)
    last = len(big) // 4 - 1; check('... to its last word', go('%X' % last) == '%08X' % (0xFF000000 | W * H - 1), info()); check('... which is on the screen', p.locator('.by-sel').is_visible()); a = p.locator('.by-scroll'); a.press('ArrowUp'); check('... and the one before', '0x%08X' % (last - 1) in info(), info()); a.press('Home'); check('... and back', rows()[0].startswith('V32-CART'), rows()[:2])
    mid = p.evaluate("() => { const s = document.querySelector('.by-scroll'); s.scrollTop = (s.scrollHeight - s.clientHeight) / 2; return 1; }"); p.wait_for_timeout(300); first = int(rows()[0].split()[0], 16); check('the scroll bar reaches the middle', abs(first - last / 2) < last / 100, (first, last)); p.locator('.by-rows').hover(); p.mouse.wheel(0, 60); p.wait_for_timeout(300); check('... and the wheel goes on by lines', int(rows()[0].split()[0], 16) == first + 3, (first, rows()[0])); picture(p, 'big')

    p.reload(); until(lambda: p.evaluate('!!window.v32ide') and p.locator('[data-file="main.c"]').count() == 1, 30); check('the option is kept', p.locator('[data-group=products]').count() == 1); option(False); check('... and can be taken back', p.locator('[data-group=products]').count() == 0); p.locator('[data-file="level.vmap"]').click(); check('... with the viewer', not p.locator('.by-root').is_visible() and 'nothing to show' in by('view').inner_text())
    option(True); by('new').click(); name().fill('lua'); p.locator('dialog [value=lua]').check(); yes().click(); until(lambda: by('projects').input_value() == 'lua' and files() != []); build(); check('Lua: the assembly too', any(f.endswith('.asm') for f in made()) and any(f.endswith('.v32') for f in made()), made())
    p.set_viewport_size({'width': 420, 'height': 800}); p.locator('[data-product$=".v32"]').click(); p.wait_for_timeout(300); check('it fits a phone', p.evaluate('document.documentElement.scrollWidth <= innerWidth')); picture(p, 'phone')
    check('no errors in the page', not wrong, wrong); chromium.close()
print('%d failures' % failures); sys.exit(failures > 0)
