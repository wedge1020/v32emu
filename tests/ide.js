// ide.js TOOLS V32CC V32AS FOLDER PACKROM: every project of FOLDER (a tree with ROM definitions, such as ConsoleSoftware), built by the
// IDE's builder and by the native tools, and the two cartridges compared. TOOLS: build/ide, made by `make ide`;
// V32CC, V32AS: the projects' trees, built. Needs python3 with Pillow, for the native side's textures. (Maps are converted by the same code on both sides.)
const fs = require('fs'), path = require('path'), os = require('os'), { spawnSync } = require('child_process');
const B = require('../ide/build.js'), [toolsDir, ccDir, asDir, corpus, packrom] = process.argv.slice(2).map(p => path.resolve(p));
const { load } = require('../ide/node-tools.js');
const files = (d, to = '') => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(path.join(d, e.name), to + e.name + '/') : [[to + e.name, new Uint8Array(fs.readFileSync(path.join(d, e.name)))]]);
const convert = `
import sys, struct, os
from PIL import Image
import wave
for src, dst in zip(sys.argv[1::2], sys.argv[2::2]):
    os.makedirs(os.path.dirname(dst) or '.', exist_ok=True)
    if src.lower().endswith('.png'):
        i = Image.open(src).convert('RGBA'); d = b'V32-VTEX' + struct.pack('<II', *i.size) + i.tobytes()
    else:
        w = wave.open(src); assert (w.getsampwidth(), w.getframerate()) == (2, 44100), src
        d = w.readframes(w.getnframes())
        if w.getnchannels() == 1: d = b''.join(d[i:i + 2] * 2 for i in range(0, len(d), 2))
        d = b'V32-VSND' + struct.pack('<I', len(d) // 4) + d
    open(dst, 'wb').write(d)
`;
(async () => {
  const tools = load(toolsDir);
  let same = 0, different = 0, neither = 0, other = 0;
  const xmls = files(corpus).filter(([f, d]) => /\.xml$/i.test(f) && /<rom-definition/.test(Buffer.from(d).toString()));
  for (const [xml, data] of xmls) {
    const dir = path.join(corpus, path.dirname(xml)), def = B.definition(Buffer.from(data).toString());
    const project = Object.fromEntries(files(dir)), c = Object.keys(project).filter(f => /\.c$/.test(f));
    if (!c.length) continue;
    const name = path.basename(xml, path.extname(xml));
    // one definition of several in a folder: only its own sources
    if (xmls.filter(([f]) => path.dirname(f) === path.dirname(xml)).length > 1) for (const f of [...c, ...Object.keys(project).filter(f => /\.xml$/i.test(f))]) if (B.stem(B.nameOf(f)).toLowerCase() !== B.stem(B.nameOf(f.endsWith('.c') ? def.binary : xml)).toLowerCase()) delete project[f];
    const r = await B.build({ name, files: project, options: { stock: true } }, tools);
    // natively, with the command lines from the builder's own log
    const w = fs.mkdtempSync(path.join(os.tmpdir(), 'ide-')), sh = (cmd, args) => spawnSync(cmd, args, { cwd: w, encoding: 'utf8' });
    for (const [f, d] of Object.entries(project)) { fs.mkdirSync(path.dirname(path.join(w, f)), { recursive: true }); fs.writeFileSync(path.join(w, f), d); }
    fs.mkdirSync(path.join(w, 'obj'), { recursive: true });
    for (const f in project) if (/\.tmx$/.test(f)) try { for (const [m, d] of Object.entries(B.maps(project[f]))) fs.writeFileSync(path.join(w, m), d); } catch (e) {}
    let ok = true;
    for (const l of r.log.filter(l => /^v32(cc|as) -/.test(l))) { const [t, ...a] = l.split(' '); if (sh(path.join(t === 'v32cc' ? ccDir : asDir, 'bin', t), a).status !== 0) ok = false; }
    let native = null;
    if (ok && r.log.some(l => /^v32as -/.test(l))) {
      const pairs = [], seek = (p, e) => { const s = path.basename(p).replace(/\.[^.]*$/, '').toLowerCase(); const l = Object.keys(project); const same = l.find(f => f.toLowerCase() === path.normalize(p).replace(/\.[^.]*$/, '.' + e).toLowerCase()); return same || l.find(f => f.toLowerCase().endsWith('.' + e) && B.stem(B.nameOf(f)).toLowerCase() === s); };
      const copy = { ...def, binary: `obj/${B.stem(B.nameOf(def.binary))}.vbin` };
      copy.textures = def.textures.map((p, i) => { const f = seek(p, 'vtex'); if (f) return f; pairs.push(seek(p, 'png') || p, `obj/t${i}.vtex`); return `obj/t${i}.vtex`; });
      copy.sounds = def.sounds.map((p, i) => { const f = seek(p, 'vsnd'); if (f) return f; pairs.push(seek(p, 'wav') || p, `obj/s${i}.vsnd`); return `obj/s${i}.vsnd`; });
      fs.writeFileSync(path.join(w, 'convert.py'), convert);
      const cv = sh('python3', ['-I', 'convert.py', ...pairs]);
      const q = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
      fs.writeFileSync(path.join(w, 'x.xml'), `<rom-definition version="1.0"><rom type="${def.bios ? 'bios' : 'cartridge'}" title="${q(def.title)}" version="${def.version}" /><binary path="${copy.binary}" /><textures>${copy.textures.map(p => `<texture path="${q(p)}" />`).join('')}</textures><sounds>${copy.sounds.map(p => `<sound path="${q(p)}" />`).join('')}</sounds></rom-definition>`);
      const pk = sh(packrom, ['x.xml', '-o', 'x.v32']);
      if (pk.status === 0) native = fs.readFileSync(path.join(w, 'x.v32')); else console.log('  native packing: ' + (cv.stderr.split('\n').slice(-2)[0] || pk.stderr.trim()));
    }
    if (r.ok && native && Buffer.compare(Buffer.from(r.rom), native) === 0) same++;
    else if (!r.ok && !native) { neither++; console.log('neither  ' + xml + ': ' + (r.messages.find(m => m.kind === 'error') || {}).text); }
    else if (r.ok && !native) { other++; console.log('only IDE ' + xml); }
    else { different++; console.log('DIFFERS  ' + xml + (r.ok ? '' : ': ' + r.log.slice(-1)[0])); }
    fs.rmSync(w, { recursive: true });
  }
  console.log(`projects: ${same} the same, ${different} different, ${other} only in the IDE, ${neither} built by neither`);
  process.exit(different ? 1 : 0);
})();
