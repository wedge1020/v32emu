// library.js TOOLS V32REF [NATIVE] [FILTER]: every example that v32ref's library.json offers, built by the IDE's builder: it has to build, or not to if it is there to show
// an error. NATIVE: a copy of v32ref in which `make examples` was run; its cartridges (bin/NAME.v32) are compared with the IDE's. TOOLS: build/ide
const fs = require('fs'), path = require('path'), B = require('../ide/build.js'), { load } = require('../ide/node-tools.js');
const [toolsDir, ref, native, filter] = process.argv.slice(2), read = f => new Uint8Array(fs.readFileSync(f));
(async () => {
  const tools = load(toolsDir), lib = JSON.parse(fs.readFileSync(path.join(ref, 'library.json'), 'utf8'));
  let good = 0, bad = 0, same = 0, other = 0, alone = 0;
  for (const [key, p] of Object.entries(lib.projects)) {
    if (filter && !key.includes(filter)) continue;
    const files = Object.fromEntries(p.files.map(f => [f, read(path.join(ref, p.root, f))]));
    const r = await B.build({ name: p.name, files, options: { ...(p.files.length > 1 ? { main: p.main } : {}), ...p.options } }, tools).catch(e => ({ ok: false, messages: [{ kind: 'error', file: '', text: String(e) }], log: [] }));
    if (r.ok === !p.fails) good++; else { bad++; const m = r.messages.find(m => m.kind === 'error') || {}; console.log(`${r.ok ? 'BUILDS ' : 'FAILS  '} ${key}: ${m.file}:${m.line} ${m.text || r.log.slice(-2).join(' | ')}`); }
    if (native && r.ok) {
      const f = path.join(native, path.dirname(key), 'bin', path.basename(key).replace(/\.\w+$/, '.v32'));
      if (!fs.existsSync(f)) alone++; else if (Buffer.compare(Buffer.from(r.rom), fs.readFileSync(f)) === 0) same++; else { other++; if (other < 40) console.log(`differs ${key} (${r.rom.length}, natively ${fs.statSync(f).size})`); }
    }
  }
  console.log(`examples: ${good} as they should be, ${bad} not` + (native ? `; cartridges: ${same} the same as natively, ${other} different, ${alone} with nothing to compare` : ''));
  process.exit(bad ? 1 : 0);
})();
