#!/usr/bin/env python3
"""ide_firefox.py WEB_BUILD FIREFOX GECKODRIVER [SOUNDS_DIR [PICTURES_DIR]]: the IDE in Firefox (needs selenium): it starts, every template builds and runs,
a folder is imported, sound files of many kinds build, the three editors open."""
import base64, functools, http.server, os, sys, threading, time
from selenium import webdriver
from selenium.webdriver.common.by import By
web, firefox, gecko = sys.argv[1:4]; sounds = sys.argv[4] if len(sys.argv) > 4 else None; pictures = sys.argv[5] if len(sys.argv) > 5 else None
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=web)); threading.Thread(target=server.serve_forever, daemon=True).start()
o = webdriver.FirefoxOptions(); o.add_argument('-headless'); o.binary_location = firefox; o.set_preference('media.autoplay.default', 0)
d = webdriver.Firefox(options=o, service=webdriver.FirefoxService(executable_path=gecko)); d.set_window_size(1440, 980); d.set_script_timeout(60)
failures = 0
def check(what, ok, detail=''):
    global failures
    failures += not ok; print('%-6s%s%s' % ('ok' if ok else 'FAIL', what, '' if ok else ': %r' % (detail,)), flush=True)
def until(f, seconds=30):
    end = time.time() + seconds
    while time.time() < end:
        try:
            if f(): return True
        except Exception as e: last = e
        time.sleep(.1)
    return False
js = d.execute_script
by = lambda i: [e for e in d.find_elements(By.CSS_SELECTOR, '[data-id="%s"]' % i) if not js('return !!arguments[0].closest(".machine")', e)][0]
result = lambda: by('result').text; frames = lambda: js('return window.Module && Module.ccall ? Module.ccall("v32web_frames", "number", [], []) : 0')
picture = lambda n: pictures and d.save_screenshot(os.path.join(pictures, 'ff-%s.png' % n))
def new(name, kind):
    by('new').click(); e = d.find_element(By.CSS_SELECTOR, 'dialog [name=name]'); e.clear(); e.send_keys(name); d.find_element(By.CSS_SELECTOR, 'dialog [value="%s"]' % kind).click()
    d.find_element(By.CSS_SELECTOR, 'dialog button[value=yes]').click(); until(lambda: by('projects').get_property('value') == name)
d.get('http://127.0.0.1:%d/ide.html' % server.server_port)
check('Firefox ' + d.capabilities['browserVersion'] + ': starts', until(lambda: js('return !!window.v32ide')))
for kind in ('c', 'sprite', 'cs', 'lua', 'luasprite', 'asm'):
    new('t-' + kind, kind); by('run').click(); check('%s builds and runs' % kind, until(lambda: result() == 'Built') and until(lambda: frames() > 30), result() + by('log').text)
    time.sleep(.5); picture(kind)
check('the folder button is there, as Import folder', by('folder').is_displayed() and 'Import folder' in by('folder').text, by('folder').text)
# (WebDriver cannot choose a folder: this is what the browser hands over after one is chosen. tests/ide_page.py chooses a real one, in Chromium)
js('''const list = Object.entries({ 'main.c': '#include "src/a.h"\\nvoid main( void ) { a(); }\\n', 'src/a.h': 'void a() {}\\n', 'obj/old.asm': 'x' }).map(([p, t]) => { const f = new File([t], p.split('/').pop()); Object.defineProperty(f, 'webkitRelativePath', { value: 'mygame/' + p }); return f; });
      document.querySelector('[data-id=pickfolder]').onchange({ target: { files: list, value: '' } });''')
check('a folder is imported, without its obj/', until(lambda: by('projects').get_property('value') == 'mygame' and js('return Object.keys(window.v32ide.files()).sort().join()') == 'main.c,src/a.h'), js('return Object.keys(window.v32ide.files()).join()'))
by('build').click(); check('... and builds', until(lambda: result() == 'Built'), result())

by('projects').find_element(By.XPATH, './option[.="t-cs"]').click(); until(lambda: d.find_elements(By.CSS_SELECTOR, '[data-file="tunes.tone"]'))
for f, k in (('ball.png', 'pixels'), ('tunes.tone', 'tone'), ('bounce.wav', 'wave')):
    d.find_element(By.CSS_SELECTOR, '[data-file="%s"]' % f).click(); check(f + ' opens in its editor', until(lambda: d.find_element(By.CSS_SELECTOR, '[data-studio=%s]' % k).is_displayed())); time.sleep(1); picture(k)
if sounds:
    for f in sorted(os.listdir(sounds)):
        r = d.execute_async_script('''const [name, data, done] = arguments; (async () => { const bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0)); const main = new TextEncoder().encode(`#sound S "${name}"\\nvoid main( void ) {}\\n`);
            const all = window.v32ide.files(); for (const f in all) delete all[f]; all['main.c'] = main; all[name] = bytes; const r = await window.v32ide.build(); done([r.ok, r.log.at(-1)]); })()''', f, base64.b64encode(open(os.path.join(sounds, f), 'rb').read()).decode())
        check('sound file %s: %s' % (f, 'built' if r[0] else r[1]), r[0] != f.startswith('bad-'), r[1])
d.quit(); sys.exit(failures != 0)
