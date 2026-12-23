// ide_lua.js TOOLS V32LUA V32AS: v32lua's own test programs and demos, compiled by the IDE's builder and by the native v32lua and v32as:
// the same assembly, the same .vbin. TOOLS: build/ide; V32LUA, V32AS: the projects' trees, built.
const fs = require('fs'), path = require('path'), os = require('os'), { spawnSync } = require('child_process');
const [, , toolsDir, luaDir, asDir] = process.argv, B = require('../ide/build.js'), tools = require('../ide/node-tools.js').load(toolsDir);
const walk = (d, to = '') => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name), to + e.name + '/') : [to + e.name]);
const read = d => Object.fromEntries(walk(d).filter(f => !/^(obj|bin)\//.test(f) && !/\.mp3$/.test(f)).map(f => [f, new Uint8Array(fs.readFileSync(path.join(d, f)))]));
const jobs = [];                                         // [what it is called, its files, the program]
for (const d of fs.readdirSync(path.join(luaDir, 'testing'))) {
  const at = path.join(luaDir, 'testing', d);
  if (/\.lua$/.test(d)) jobs.push([d, { [d]: new Uint8Array(fs.readFileSync(at)) }, d]);
  else if (fs.statSync(at).isDirectory()) { const all = read(at); for (const f of Object.keys(all)) if (/^[^/]*\.(lua|p8|tic)$/.test(f)) jobs.push([d + '/' + f, all, f]); }
}
for (const f of walk(path.join(luaDir, 'demos'))) if (/\.(lua|p8|tic)$/.test(f) && !/src\//.test(f)) jobs.push(['demos/' + f, read(path.dirname(path.join(luaDir, 'demos', f))), path.basename(f)]);
(async () => {
  let same = 0, refused = 0, bad = 0;
  for (const [what, files, main] of jobs) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'idelua-'));
    for (const f in files) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), files[f]); }
    fs.mkdirSync(path.join(dir, 'obj'), { recursive: true });
    const n = path.basename(main).replace(/\.[^.]*$/, '');
    const run = (exe, ...args) => spawnSync(path.resolve(exe), args, { cwd: dir, env: { ...process.env, V32LUA_INCLUDE: path.resolve(luaDir, 'lib') } }).status === 0;
    const ok = run(luaDir + '/bin/v32lua', '-g', '--no-build-scripts', '--xml-preserve-paths', main, '-o', `obj/${n}.asm`) && run(asDir + '/bin/v32as', '-g', `obj/${n}.asm`, '-o', `obj/${n}.vbin`, '--no-build-scripts');
    // only this program: the others in the folder are not part of it, unless they are included
    const mine = Object.fromEntries(Object.entries(files).filter(([f]) => f === main || !/^[^/]*\.(lua|p8|tic)$/.test(f) || Object.values(files).some(t => new TextDecoder().decode(t).includes('"' + f + '"'))));
    const r = await B.build({ name: n, files: mine }, tools, null), asm = r.assembly && Buffer.from(r.assembly);
    if (!ok && !asm) refused++;
    else if (ok && asm && asm.equals(fs.readFileSync(path.join(dir, `obj/${n}.asm`))) && (!r.rom || Buffer.from(r.rom).subarray(128, 128 + (r.words + 3) * 4).equals(fs.readFileSync(path.join(dir, `obj/${n}.vbin`))))) { same++; if (!r.rom) console.log('not packed', what + ':', r.log.at(-1)); }
    else { bad++; console.log('DIFFERS', what, ok, asm && asm.length, r.log.slice(-2).join(' | ').slice(0, 300)); }
    fs.rmSync(dir, { recursive: true });
  }
  console.log(`v32lua in the IDE: ${same} programs the same, ${refused} refused by both, ${bad} different`);
  process.exit(bad ? 1 : 0);
})();
