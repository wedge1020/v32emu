// ide_asm_opt.js TOOLS V32REF HEADLESS BIOS [FILTER]: v32ref's assembly examples, built by the IDE's builder as they are and with v32opt, and played: the same pictures.
// Those that read the cycle counter only have to build and run: what they show is how long they took.
const fs = require('fs'), path = require('path'), os = require('os'), { spawnSync } = require('child_process');
const [toolsDir, ref, headless, bios, filter = ''] = process.argv.slice(2).map((p, i) => i < 4 ? path.resolve(p) : p), B = require('../ide/build.js'), tools = require('../ide/node-tools.js').load(toolsDir), T = fs.mkdtempSync(path.join(os.tmpdir(), 'ide-asm-'));
const text = b => new TextDecoder().decode(b), lib = JSON.parse(fs.readFileSync(path.join(ref, 'library.json'), 'utf8'));
function pictures(rom) {
  for (const f of fs.readdirSync(T)) fs.unlinkSync(path.join(T, f));
  fs.writeFileSync(T + '/g.v32', rom); const e = spawnSync(headless, ['-B', bios, '--max-frames=400', '--screenshot-at=20,90,240,390', '--screenshot-file=s%d.png', '--fixed-rng', '--fixed-clock', 'g.v32'], { cwd: T });
  return [e.status, ...fs.readdirSync(T).filter(f => /png$/.test(f)).sort().map(f => fs.readFileSync(path.join(T, f)).toString('base64'))].join();
}
(async () => {
  let failures = 0, same = 0, timed = 0;
  for (const [key, p] of Object.entries(lib.projects)) {
    if (!key.includes(filter) || !p.files.some(f => /\.asm$/.test(f)) || p.files.some(f => /\.(c|cpp|lua|cs|bas)$/.test(f))) continue;
    const files = Object.fromEntries(p.files.map(f => [f, new Uint8Array(fs.readFileSync(path.join(ref, p.root, f)))])), build = o => B.build({ name: p.name, files, options: { main: p.main, ...o } }, tools);
    const plain = await build({}); if (!plain.ok) continue;                             // it is there to show an error
    const shown = pictures(plain.rom), clock = Object.entries(files).some(([f, d]) => !/hw\.inc$/.test(f) && /\.(asm|inc)$/.test(f) && /\bin\s+\w+,\s*TIM_CycleCounter/i.test(text(d)));
    for (const optimize of ['-O1', '-O2', '-O3']) {
      const r = await build({ optimize }), seen = r.ok && pictures(r.rom), lines = r.ok && text(Object.entries(r.debug).find(([f]) => /vbin\.debug$/.test(f))[1]);
      const ok = r.ok && (clock ? seen.startsWith('0,') : seen === shown) && !/,obj\//.test(lines);         // its lines are those of the project's files
      if (!ok) { failures++; console.log(`FAIL  ${key} ${optimize}: ${r.ok ? /,obj\//.test(lines) ? 'lines of the expanded text' : 'another picture' : r.log.slice(-3).join(' | ')}`); } else clock ? timed++ : same++;
    }
  }
  fs.rmSync(T, { recursive: true }); console.log(`${same} with the same pictures, ${timed} that measure their time and run, ${failures} failures`); process.exit(failures ? 1 : 0);
})();
