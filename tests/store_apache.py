#!/usr/bin/env python3
"""store_apache.py V32STORE IDE_DIR [PICTURES_DIR]: v32store (docs/STORE.md) behind a real Apache with suEXEC, and the IDE that saves through it. IDE_DIR has ide.js and embed.js.

Only as root, and ONLY ON A COMPUTER THAT IS THROWN AWAY AFTERWARDS (a container): it makes the accounts v32alice, v32bob and v32carol, and writes /etc/v32store.conf and Apache's
configuration. Debian or Ubuntu with apache2, apache2-suexec-pristine (or -custom), apache2-utils, playwright. Set V32_THROWAWAY=yes to say that it is one."""
import http.client, json, os, pwd, re, shutil, stat, subprocess, sys, threading, time, urllib.parse
from playwright.sync_api import sync_playwright
if os.geteuid() or os.environ.get('V32_THROWAWAY') != 'yes': sys.exit(__doc__)
program, ide = map(os.path.abspath, sys.argv[1:3]); pictures = sys.argv[3] if len(sys.argv) > 3 else None; failures = 0; PORT = 8123
def check(what, ok, detail=''):
    global failures
    failures += not ok
    print('%-6s%s%s' % ('ok' if ok else 'FAIL', what, '' if ok else ': %r' % (detail,)), flush=True)
def until(f, seconds=20):
    end = time.time() + seconds
    while time.time() < end:
        if f(): return True
        time.sleep(.1)
    return False
def sh(*a, **k): return subprocess.run(a, capture_output=True, text=True, **k)
def read(p):
    try:
        with open(p) as f: return f.read()
    except OSError: return None
def write(p, t, owner=None, mode=0o644):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, 'w') as f: f.write(t)
    os.chmod(p, mode)
    if owner: shutil.chown(p, owner, owner)
def as_user(u, *a): return sh('runuser', '-u', u, '--', *a)
A, B, C = 'v32alice', 'v32bob', 'v32carol'
for u in (A, B, C): sh('userdel', '-rf', u); sh('useradd', '-m', '-k', '/dev/null', '-s', '/bin/sh', u); os.chmod('/home/' + u, 0o711)
shutil.copy(program, '/usr/local/bin/v32store'); os.chmod('/usr/local/bin/v32store', 0o755)
def conf(t): write('/etc/v32store.conf', t)
KEYCONF = 'login = key\nmax-file = 1M\nmax-total = 3M\nkeep-deleted = 2\nide = /v32emu/ide.js\n'
conf(KEYCONF)
W = '/var/www/html'; shutil.rmtree(W + '/v32emu', True); shutil.copytree(ide, W + '/v32emu'); shutil.rmtree('/srv/v32', True)
page = lambda more: '<!DOCTYPE html>\n<meta charset="utf-8">\n<title>t</title>\n<body style="margin:0">\n<div data-v32ide %s></div>\n<script src="/v32emu/ide.js"></script>\n' % more
write(W + '/week5/index.html', page('data-server="/~{user}/cgi-bin/v32store.cgi" data-server-folder="cs1320" data-project="week5" data-files="main.asm" data-languages="asm" data-actions="-read"')); write(W + '/week5/main.asm', '; week 5\nhlt\n')
write(W + '/signed/index.html', page('data-server="/cgi-bin/v32store" data-languages="asm" data-actions="-read"'))
write('/usr/lib/cgi-bin/v32store', '#!/bin/sh\nexport V32STORE_CONF=/etc/v32store-login.conf\nexec /usr/local/bin/v32store\n', mode=0o755)
write('/etc/v32store-login.conf', 'login = server\nfolder = /srv/v32/%u\n'); os.makedirs('/srv/v32'); shutil.chown('/srv/v32', 'www-data', 'www-data')
sh('htpasswd', '-bc', '/etc/apache2/v32.htpasswd', A, 'pa'); sh('htpasswd', '-b', '/etc/apache2/v32.htpasswd', B, 'pb')
write('/etc/apache2/conf-available/v32store.conf', '''# as in docs/STORE.md
<Directory "/home/*/public_html/cgi-bin">
    <Files "v32store.cgi">
        Options +ExecCGI
        SetHandler cgi-script
    </Files>
</Directory>
<Location "/cgi-bin/v32store">
    AuthType Basic
    AuthName "test"
    AuthUserFile /etc/apache2/v32.htpasswd
    Require valid-user
</Location>
<Location "/signed">
    AuthType Basic
    AuthName "test"
    AuthUserFile /etc/apache2/v32.htpasswd
    Require valid-user
</Location>
''')
write('/etc/apache2/ports.conf', 'Listen 127.0.0.1:%d\n' % PORT); s = read('/etc/apache2/sites-available/000-default.conf'); write('/etc/apache2/sites-available/000-default.conf', re.sub(r'<VirtualHost .*?>', '<VirtualHost *:%d>' % PORT, s))
sh('a2enmod', '-q', 'userdir', 'suexec', 'cgid', 'auth_basic'); sh('a2enconf', '-q', 'v32store', 'serve-cgi-bin'); sh('apache2ctl', 'stop'); time.sleep(1); r = sh('apache2ctl', 'start'); time.sleep(1)
log = lambda: (read('/var/log/apache2/error.log') or '')[-1500:] + (read('/var/log/apache2/suexec.log') or '')[-600:]
def ask(method, url, body=None, headers=None):
    c = http.client.HTTPConnection('127.0.0.1', PORT, timeout=20); c.request(method, url, body, headers or {}); r = c.getresponse(); d = r.read(); c.close(); return r.status, d
def store(u, key, method, what, args=None, body=None, **h):
    return ask(method, '/~%s/cgi-bin/v32store.cgi?do=%s%s' % (u, what, ''.join('&%s=%s' % (k, urllib.parse.quote(v, safe='')) for k, v in (args or {}).items())), body, {'X-V32-Store': '1', 'X-V32-Key': key, **{k.replace('_', '-'): v for k, v in h.items()}})
try:
    # ---- setting it up ----
    r = as_user(A, 'v32store', 'setup'); key = as_user(A, 'v32store', 'key').stdout.strip(); H = '/home/%s/' % A; V = H + 'public_html/v32/'
    check('setup makes a key, the folder, the program, a page', re.fullmatch(r'(\w{4}-){3}\w{4}', key) and key in r.stdout and all(os.path.exists(H + 'public_html/' + f) for f in ('v32', 'cgi-bin/v32store.cgi', 'v32ide.html')), (r.stdout, r.stderr))
    mode = lambda p: stat.S_IMODE(os.stat(p).st_mode)
    check('others cannot read the key or the projects', (mode(H + '.local/v32emu/store/key'), mode(V)) == (0o600, 0o700), oct(mode(V)))
    as_user(A, 'v32store', 'setup'); check('setup again keeps the key', as_user(A, 'v32store', 'key').stdout.strip() == key)
    check('not as root', sh('v32store', 'setup').returncode == 1)
    as_user(B, 'v32store', 'setup'); bkey = as_user(B, 'v32store', 'key').stdout.strip()
    a = lambda *x, **h: store(A, key, *x, **h)
    # ---- who may ----
    r = a('POST', 'start'); check('it runs, with the key', r[0] == 200 and json.loads(r[1])['user'] == A, (r, log()))
    check('not without, with another, or with that of another student', [store(A, k, 'POST', 'start')[0] for k in ('', 'x', bkey)] == [403] * 3 and store(A, key.replace('-', '').upper(), 'POST', 'start')[0] == 200)
    check('not without the header that another site cannot send', ask('GET', '/~%s/cgi-bin/v32store.cgi?do=projects' % A, headers={'X-V32-Key': key})[0] == 403)
    check('what is in the address is no command', ask('GET', '/~%s/cgi-bin/v32store.cgi?newkey' % A)[0] == 403 and as_user(A, 'v32store', 'key').stdout.strip() == key)
    # ---- files ----
    check('a new project, and one more of that name', [json.loads(a('POST', 'new', {'p': 'game one'})[1]) for _ in 'ab'] == ['game one', 'game one-2'] and os.path.isdir(V + 'game one'))
    p = {'p': 'game one'}; put = lambda f, d, t='new', **o: a('POST', 'put', {**p, 'f': f}, d, X_V32_Time=t)
    t = put('gfx/é & +.c', b'one\0\n'); s = os.stat(V + 'game one/gfx/é & +.c')
    check('a file is there, and is the student\'s', t[0] == 200 and pwd.getpwuid(s.st_uid).pw_name == A and stat.S_IMODE(s.st_mode) == 0o600 and open(V + 'game one/gfx/é & +.c', 'rb').read() == b'one\0\n', t)
    check('... and comes back the same', a('GET', 'file', {**p, 'f': 'gfx/é & +.c'}) == (200, b'one\0\n') and json.loads(a('GET', 'list', p)[1]) == [['gfx/é & +.c', 5, t[1].decode()]], a('GET', 'list', p))
    t2 = put('gfx/é & +.c', b'two', t[1].decode()); r = put('gfx/é & +.c', b'three', t[1].decode())
    check('not over what somebody else wrote', t2[0] == 200 and r == (412, t2[1]) and open(V + 'game one/gfx/é & +.c').read() == 'two', (t2, r))
    write(V + 'game one/run.sh', 'x', A, 0o750); put('run.sh', b'y', 'any'); check('writing keeps the file\'s rights, and leaves nothing beside it', mode(V + 'game one/run.sh') == 0o750 and sorted(os.listdir(V + 'game one')) == ['gfx', 'run.sh'], os.listdir(V + 'game one'))
    write(H + 'secret', 'secret', A); os.symlink(H + 'secret', V + 'game one/link.c'); os.symlink(H, V + 'game one/up'); os.symlink(H, V + 'out'); write(V + 'game one/.hidden', 'x', A); write(V + 'game one/obj/x.asm', 'x', A)
    check('no links, hidden files or build folders in the list', [f[0] for f in json.loads(a('GET', 'list', p)[1])] and sorted(f[0] for f in json.loads(a('GET', 'list', p)[1])) == ['gfx/é & +.c', 'run.sh'] and 'out' not in json.loads(a('GET', 'projects')[1]))
    bad = ['../../../secret', '/etc/passwd', 'link.c', 'up/secret', '.hidden', 'a//b', '', 'a\\b', 'a/', 'a/../b', '.', '..', 'x\n', '\xff'.encode('latin1')]
    said = [(f, m, w, store(A, key, m, w, {**p, 'f': f}, b'x' if w == 'put' else None, X_V32_Time='any')[0]) for f in bad for m, w in (('GET', 'file'), ('POST', 'put'), ('POST', 'drop')) if not (f == 'link.c' and w == 'put')]
    put('link.c', b'mine', 'any'); check('no way out by a name or a link', all(x[3] in (400, 403, 404) for x in said) and read(H + 'secret') == 'secret', [x for x in said if x[3] not in (400, 403, 404)])
    check('... nor by a project\'s name', all(store(A, key, 'GET', 'list', {'p': n})[0] in (400, 404) for n in ('..', '.v32ide', 'out', 'a/b', '')))
    check('a deleted file takes its empty folder along', a('POST', 'drop', {**p, 'f': 'gfx/é & +.c'})[0] == 200 and not os.path.exists(V + 'game one/gfx'))
    check('too large a file', put('big', b'x' * (1 << 20 | 1)) == (413, b'1048576') and put('big', b'x' * (1 << 20))[0] == 200)
    put('big2', b'x' * (1 << 20)); r = put('big3', b'x' * (1 << 20)); check('too much altogether, of which nothing stays', r[0] == 507 and not os.path.exists(V + 'game one/big3'), r); check('... but smaller is possible', put('big2', b'x', 'any')[0] == 200)
    t = put('race', b'0')[1].decode(); got = []; l = [threading.Thread(target=lambda i=i: got.append(put('race', b'%d' % i, t)[0])) for i in range(8)]; [x.start() for x in l]; [x.join() for x in l]
    check('eight at the same moment: one wins', sorted(got) == [200] + [412] * 7, got)
    check('options are kept beside the projects', a('POST', 'keep', p, b'{"options":{}}')[0] == 200 and a('GET', 'about', p)[1] == b'{"options":{}}' and a('GET', 'about', {'p': 'other'})[1] == b'{}')
    for n in ('d1', 'd2', 'd3'): a('POST', 'new', {'p': n}); a('POST', 'put', {'p': n, 'f': 'x/y'}, b'x'); a('POST', 'forget', {'p': n}); time.sleep(1.1)
    check('deleted projects are kept, the last two', [n.split('.')[0] for n in sorted(os.listdir(V + '.v32ide/deleted'))] == ['d2', 'd3'], os.listdir(V + '.v32ide/deleted'))
    check('the projects of a course are apart', json.loads(a('POST', 'new', {'p': 'game one', 'd': 'cs1320'})[1]) == 'game one' and json.loads(a('GET', 'projects', {'d': 'cs1320'})[1]) == ['game one'] and json.loads(a('GET', 'projects')[1]) == ['game one', 'game one-2'], a('GET', 'projects'))
    N = {'d': '2027/cs1320'}; a('POST', 'new', {'p': 'deep', **N}); a('POST', 'put', {'p': 'deep', 'f': 'a.c', **N}, b'x')
    check('... in folders within folders too, none of which is a project', open(V + '2027/cs1320/deep/a.c').read() == 'x' and json.loads(a('GET', 'projects', N)[1]) == ['deep'] and json.loads(a('GET', 'projects', {'d': '2027'})[1]) == [] and '2027' not in json.loads(a('GET', 'projects')[1]))
    check('... nor deleted as one', a('POST', 'forget', {'p': '2027'})[0] == 404 and a('POST', 'forget', {'p': 'cs1320', 'd': '2027'})[0] == 404 and [a('GET', 'projects', {'d': d})[0] for d in ('../x', '/etc', 'a//b', 'a/../b', '.v32ide', 'out/x')] == [400, 400, 400, 400, 400, 404], [a('GET', 'projects', {'d': d}) for d in ('../x', '/etc', 'a//b', 'a/../b', '.v32ide', 'out/x')])
    check('visitors do not see them', ask('GET', '/~%s/v32/game%%20one/run.sh' % A)[0] == 403 and ask('GET', '/~%s/v32/' % A)[0] == 403)
    check('another student does not either', as_user(B, 'cat', V + 'game one/run.sh').returncode != 0)
    conf(KEYCONF + 'visble = yes\n'); r = a('POST', 'start'); check('a misspelled setting is not passed over', r[0] == 500 and b'visble' in r[1], r); conf(KEYCONF)
    # ---- where the web server asks for the name ----
    import base64
    def login(u, pw, method, what, q='', body=None, **h): return ask(method, '/cgi-bin/v32store?do=' + what + q, body, {'X-V32-Store': '1', 'Authorization': 'Basic ' + base64.b64encode(('%s:%s' % (u, pw)).encode()).decode(), **{k.replace('_', '-'): v for k, v in h.items()}})
    r = login(A, 'pa', 'POST', 'start'); check('login = server: the folder of who signed in', r[0] == 200 and json.loads(r[1])['made'] == '/srv/v32/' + A, (r, log()))
    login(A, 'pa', 'POST', 'new', '&p=one'); login(A, 'pa', 'POST', 'put', '&p=one&f=a.c', b'alice'); login(B, 'pb', 'POST', 'start')
    check('... and of nobody else', login(B, 'pb', 'GET', 'file', '&p=one&f=a.c')[0] == 404 and login(B, 'wrong', 'GET', 'projects')[0] == 401)
    shutil.rmtree('/srv/v32/' + B); os.symlink('/srv/v32/' + A, '/srv/v32/' + B); r = login(B, 'pb', 'GET', 'file', '&p=one&f=a.c'); check('... also not when one folder is a link to the other', r[0] == 500 and b'alice' != r[1], r); os.remove('/srv/v32/' + B)

    # ---- the page ----
    with sync_playwright() as pw:
        chromium = pw.chromium.launch(); context = chromium.new_context(viewport={'width': 1300, 'height': 800}); URL = 'http://127.0.0.1:%d' % PORT
        def open_page(url, ctx=None):
            p = (ctx or context).new_page(); p.set_default_timeout(8000); p.on('pageerror', lambda x: print('  page error:', str(x)[:200])); p.goto(URL + url); return p
        by = lambda p, i: p.locator(':not(.machine *)[data-id="%s"]' % i); ready = lambda p: until(lambda: p.evaluate('!!window.v32ide'), 15)
        def sign(p, key, user=None):
            if user is not None: p.locator('dialog [name=user]').fill(user)
            p.locator('dialog [name=key]').fill(key); p.locator('dialog button[value=yes]').click()
        def edit(p, new): p.evaluate('t => { const v = window.v32ide.editor.view; v.dispatch({ changes: { from: 0, insert: t } }); }', new)
        def shot(p, n):
            if pictures: p.screenshot(path='%s/%s.png' % (pictures, n))
        p = open_page('/week5/'); check('an assignment\'s page asks for name and key', until(lambda: p.locator('dialog[open] [name=user]').count() == 1)); shot(p, 'sign-in')
        sign(p, 'nonsense', A); check('a wrong key: again', until(lambda: 'not right' in p.locator('dialog').text_content()), p.locator('dialog').text_content())
        sign(p, key, 'nobody-here'); check('a name that is not there', until(lambda: 'nobody-here' in (p.locator('dialog .wrong').text_content() if p.locator('dialog .wrong').count() else '')), p.locator('dialog').text_content())
        sign(p, key, A); F = V + 'cs1320/week5/main.asm'
        check('the right one: the given files are in the student\'s folder', ready(p) and read(F) == '; week 5\nhlt\n' and by(p, 'projects').input_value() == 'week5', (read(F), log())); shot(p, 'week5')
        edit(p, '; mine\n'); check('what is typed is on the server', until(lambda: (read(F) or '').startswith('; mine')), read(F)); check('... and the page says so', until(lambda: by(p, 'saved').text_content() == 'saved'), by(p, 'saved').text_content())
        check('nothing in this browser\'s own storage', p.evaluate("new Promise(ok => { const r = indexedDB.open('v32ide'); r.onsuccess = () => { const q = r.result.transaction('files').objectStore('files').count(); q.onsuccess = () => ok(q.result); }; })") == 0)
        p.reload(); check('a reload does not ask again', ready(p) and p.evaluate('window.v32ide.editor.text()').startswith('; mine'))
        other = chromium.new_context(); q = open_page('/week5/', other); until(lambda: q.locator('dialog[open] [name=user]').count() == 1); sign(q, key, A); check('another computer has the same', ready(q) and q.evaluate('window.v32ide.editor.text()').startswith('; mine'))
        edit(q, '; from the other\n'); until(lambda: read(F).startswith('; from the other')); check('the first page sees that', until(lambda: p.evaluate('window.v32ide.editor.text()').startswith('; from the other'), 25))
        write(F, '; by an editor\n', A); edit(q, '; both\n'); check('changed in two places: it asks', until(lambda: q.locator('dialog[open] [name=which]').count() == 2) and read(F) == '; by an editor\n', read(F)); shot(q, 'conflict')
        q.locator('dialog [value=mine]').check(); q.locator('dialog button[value=yes]').click(); check('... and keeps what was chosen', until(lambda: read(F).startswith('; both')), read(F)); other.close()
        # the server away, and back
        sh('apache2ctl', 'stop'); time.sleep(1); edit(p, '; meanwhile\n'); check('without the server the page says so', until(lambda: 'could not save' in by(p, 'saved').text_content() or 'does not answer' in by(p, 'saved').text_content()), by(p, 'saved').text_content())
        sh('apache2ctl', 'start'); check('the server is back: the file differs there, and it asks', until(lambda: p.locator('dialog[open] [name=which]').count(), 40))
        p.wait_for_timeout(17000); check('... while the question is open nothing replaces what was typed', p.evaluate('window.v32ide.editor.text()').startswith('; meanwhile'), p.evaluate('window.v32ide.editor.text()'))
        p.locator('dialog button[value=yes]').click(); check('... and it is saved', until(lambda: '; meanwhile' in read(F)), read(F))
        for i in range(12): edit(p, '; %d\n' % i); p.evaluate('window.v32ide.settled()'); p.keyboard.press('Control+s'); p.evaluate("dispatchEvent(new Event('visibilitychange'))"); p.wait_for_timeout(30)
        p.evaluate('window.v32ide.editor.focus()'); p.keyboard.press('Control+s'); check('saves in quick succession do not get in each other\'s way', until(lambda: read(F).startswith('; 11\n; 10\n')) and not p.locator('dialog[open]').count(), read(F)[:40])
        by(p, 'new').click(); p.locator('dialog [name=name]').fill('second'); p.locator('dialog button[value=yes]').click(); check('New: a folder on the server', until(lambda: os.path.exists(V + 'cs1320/second/main.asm') and by(p, 'projects').input_value() == 'second'))
        by(p, 'add').click(); p.wait_for_timeout(200); p.locator('dialog [name=name]').fill('lib/more.asm'); p.locator('dialog button[value=yes]').click(); check('a new file in a folder', until(lambda: os.path.exists(V + 'cs1320/second/lib/more.asm')), os.listdir(V + 'cs1320/second'))
        by(p, 'options').click(); p.locator('dialog [name=gone]').check(); p.locator('dialog button[value=yes]').click(); p.wait_for_timeout(300); t = p.locator('dialog').text_content(); shot(p, 'delete'); p.locator('dialog button[value=yes]').click()
        check('Delete says where it goes, and it goes there', '.v32ide/deleted' in t and until(lambda: by(p, 'projects').input_value() == 'game one') and not os.path.exists(V + 'cs1320/second') and os.listdir(V + 'cs1320/.v32ide/deleted'), t)
        k2 = as_user(A, 'v32store', 'newkey').stdout.split()[-1]; edit(p, '; late\n'); check('a new key ends the other pages\' access, and they say so', until(lambda: 'sign in' in by(p, 'saved').text_content()) and '; late' not in read(F), by(p, 'saved').text_content())
        p2 = open_page('/~%s/v32ide.html' % A, chromium.new_context()); until(lambda: p2.locator('dialog[open] [name=key]').count() == 1); check('the student\'s own page asks only for the key', p2.locator('dialog [name=user]').count() == 0); sign(p2, k2); check('... and has the projects', ready(p2) and 'game one' in by(p2, 'projects').text_content(), log())
        c = chromium.new_context(http_credentials={'username': B, 'password': 'pb'}); p3 = open_page('/signed/', c); check('signed in with the web server: no question', ready(p3) and p3.locator('dialog[open]').count() == 0 and os.path.isdir('/srv/v32/' + B), log())
        chromium.close()
finally:
    sh('apache2ctl', 'stop')
print('%d failed' % failures); sys.exit(failures > 0)
