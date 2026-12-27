// ide_cs.js TOOLS V32CSHARP V32CC V32AS: v32csharp's samples and tests, built by the IDE and by the native tools: the same .vbin. (Build that
// v32csharp with clang, as the IDE's: gcc puts two prototypes of strings.cs in another order.)
const fs = require('fs'), path = require('path'), os = require('os'), { spawnSync } = require('child_process');
const [toolsDir, csDir, ccDir, asDir] = process.argv.slice(2).map(p => path.resolve(p)), B = require('../ide/build.js'), tools = require('../ide/node-tools.js').load(toolsDir);
const walk = (d, to = '') => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name), to + e.name + '/') : [to + e.name]);
(async () => {
  let same = 0, refused = 0, bad = 0, slowest = 0;
  for (const dir of ['samples', 'tests']) for (const f of fs.readdirSync(path.join(csDir, dir)).filter(f => /\.cs$/.test(f))) for (const more of [['--exceptions'], ['--alloc=gc', '--exceptions']]) {
    const at = path.join(csDir, dir), w = fs.mkdtempSync(path.join(os.tmpdir(), 'idecs-')), n = f.slice(0, -3), files = {};
    for (const g of walk(at)) if (g === f || !/\.cs$|^out\/|^expected\//.test(g)) { files[g] = new Uint8Array(fs.readFileSync(path.join(at, g))); fs.mkdirSync(path.dirname(path.join(w, g)), { recursive: true }); fs.writeFileSync(path.join(w, g), files[g]); }
    const r = spawnSync(path.join(csDir, 'bin/v32csharp'), ['-g', '--no-build-scripts', '--keep-c', ...more, f, '-o', `obj/${n}.asm`, `--rom-xml=obj/${n}.xml`, `--cc=${ccDir}/bin/v32cc`], { cwd: w, encoding: 'utf8' });
    const ok = r.status === 0 && spawnSync(asDir + '/bin/v32as', ['-g', `obj/${n}.asm`, '-o', `obj/${n}.vbin`, '--no-build-scripts'], { cwd: w }).status === 0;
    const t = Date.now(), x = await B.build({ name: n, files, options: { cs: more.join(' ') } }, tools, null); slowest = Math.max(slowest, Date.now() - t);
    if (!ok && !x.ok) refused++;
    else if (ok && x.ok && Buffer.from(x.rom).subarray(128, 128 + (x.words + 3) * 4).equals(fs.readFileSync(path.join(w, `obj/${n}.vbin`)))) same++;
    else { bad++; console.log('DIFFERS', f, more.join(' '), ok, x.ok, x.log.slice(-3).join(' | ').slice(0, 500), r.stderr.slice(-300)); }
    fs.rmSync(w, { recursive: true });
  }
  console.log(`v32csharp in the IDE: ${same} programs the same, ${refused} refused by both, ${bad} different; the slowest took ${slowest} ms`);
  process.exit(bad ? 1 : 0);
})();
