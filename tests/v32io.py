"""v32io.py WORKDIR BIOS CARTDIR VECTORDIR COMMAND...: the keyboard and mouse checks of v32io.sh"""
import glob, os, struct, subprocess, sys
work, bios, carts, vectors, command = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4], sys.argv[5:]
START = 30                                           # the cartridge is reading the gamepad by then
done = bad = 0

def run(cart, script, frames, *options):
    path, dump = os.path.join(work, 'script.txt'), os.path.join(work, 'ram.bin')
    with open(path, 'w', encoding='utf-8') as f: f.write('frame %d\n%s\n' % (START, '\n'.join(script)))
    subprocess.run(command + ['-B', bios, '--max-frames=%d' % (START + frames), '--v32io=' + path, '--dump=' + dump, *options,
                              os.path.join(carts, cart + '.v32')], check=True)
    with open(dump, 'rb') as f: data = f.read()
    return struct.unpack('<%dI' % (len(data) // 4), data)

def check(name, ok, detail):
    global done, bad
    done += 1
    if not ok: bad += 1; print('FAIL %s: %s' % (name, detail))

# what a program gets from v32kbd_getkey(): +256 pressed, +512 a typed character. The same checks as v32sim's
def events(ram):
    at = next(i for i in range(4096) if ram[i] == 0x7E57AB1E and ram[i + 1] == 0x0B5E55ED)
    return ' '.join('%dT' % (e & 255) if e & 512 else '%d%s' % (e & 255, '+' if e & 256 else '-') for e in ram[at + 4:at + 4 + ram[at + 3]])
for name, script, want in (
    ('type', ['kbd type Hi!\\n', 'kbd key ctrl+c'], '6+ 104+ 104- 6- 105+ 105- 6+ 49+ 49- 6- 13+ 13- 10+ 99+ 99- 10-'),
    ('characters', ['kbd type \\xe9\u2500'], '233T 21T'),
    ('named keys', ['kbd key f5', 'kbd key shift+tab', 'kbd key a down', 'kbd key a up'], '18+ 18- 6+ 9+ 9- 6- 97+ 97-')):
    got = events(run('t_kbd', script, 60, '--v32kbd=1'))
    check(name, got == want, 'got %s, want %s' % (got, want))
long = 'The quick brown fox jumps over the lazy dog. ' * 20          # more than the event queue holds: nothing is lost
got = events(run('t_kbd', ['kbd type ' + long], 6000, '--v32kbd=1')).split()
text, shift = '', False
for e in got:
    if e in ('6+', '6-'): shift = e == '6+'
    elif e[-1] == '+': c = chr(int(e[:-1])); text += c.upper() if shift else c
check('long text', text == long, 'got %d characters: %r...' % (len(text), text[:60]))

# the golden vectors: the 11 controls of gamepad 1 in every frame
for path in sorted(glob.glob(os.path.join(vectors, '*.vec'))):
    script, want, options, part = [], [], [], ''
    ports = {l.split()[1] for l in open(path, encoding='utf-8') if l.startswith('connect')}
    if len(ports) > 1: print('skipped  %s: two of the same device' % os.path.basename(path)); continue
    for line in open(path, encoding='utf-8'):
        w = line.split()
        if not w or w[0][0] == '#': continue
        if w[0][0] == '[': part = w[0]
        elif part == '[frames]' and w[1] in ports: want.append(int(w[2], 2))
        elif part != '[actions]': pass
        elif w[0] in ('kbd', 'mouse'):
            option = '--v32%s=1' % w[0]           # the cartridge reads gamepad 1
            if option not in options: options.append(option)
            rest = line.strip().split(None, 2)[2]
            if w[0] == 'mouse': script.append('mouse ' + rest)
            elif w[2] == 'type': script.append('kbd ' + rest)
            elif w[2] in ('tap', 'press', 'release'): script.append('kbd key %s %s' % (w[3], {'tap': 'tap', 'press': 'down', 'release': 'up'}[w[2]]))
            else: script.append('? ' + line.strip())
    name = os.path.basename(path)
    if any(s[0] == '?' for s in script): print('skipped  %s: %s' % (name, script)); continue
    while want and want[0] == 0: want.pop(0)          # the cartridge records from the first control pressed on
    want = want[:64]
    ram = run('pad_bits', script, 200, *options)
    n = len(want)
    check(name, any(ram[i] == want[0] and list(ram[i:i + n]) == want for i in range(4096)), 'want %s' % want)
print('v32kbd, v32mouse: %d checks, %d failures' % (done, bad))
sys.exit(bad != 0)
