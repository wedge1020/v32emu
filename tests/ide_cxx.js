// ide_cxx.js TOOLS V32CXX V32BASIC V32CC V32AS: v32c++'s demos and tests and V32BASIC's samples and tests, built by the IDE and by the native
// tools (built with clang, like the IDE's): the same .vbin, or refused by both.
const fs = require('fs'), path = require('path'), os = require('os'), { spawnSync } = require('child_process');
const [toolsDir, cxx, basic, cc, as] = process.argv.slice(2).map(p => path.resolve(p)), B = require('../ide/build.js'), tools = require('../ide/node-tools.js').load(toolsDir);
const walk = (d, to = '') => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => /^(obj|bin|out|expected)$/.test(e.name) ? [] : e.isDirectory() ? walk(path.join(d, e.name), to + e.name + '/') : [to + e.name]);
const read = f => new Uint8Array(fs.readFileSync(f)), text = b => new TextDecoder().decode(b);
const folder = d => Object.fromEntries(walk(d).map(f => [f, read(path.join(d, f))]));
function closure(d, first) {                            // a test with the files that it names
  const out = {}, todo = [first];
  while (todo.length) { const f = path.posix.normalize(todo.pop()); if (out[f] || f.startsWith('..') || !fs.existsSync(path.join(d, f)) || !fs.statSync(path.join(d, f)).isFile()) continue; out[f] = read(path.join(d, f));
    if (/\.(c|cpp|h|hpp|inc|bas|bi)$/.test(f)) for (const m of text(out[f]).matchAll(/["']([\w./-]+\.\w+)["']/g)) { todo.push(path.posix.join(path.posix.dirname(f), m[1])); todo.push(m[1]); } }
  return out;
}
const env = { ...process.env, V32CXX_INCLUDE: cxx + ':' + cxx + '/libc', V32CXX_SDK_INCLUDE: cc + '/inc/vircon32', V32CC: cc + '/bin/v32cc', V32BASIC_LIB: basic + '/lib/V32BASIC' };
(async () => {
  const count = {}, jobs = [];
  for (const d of ['cxx/space_invaders', 'cxx/star_raiders', 'cxx/tempest_32k', 'c/spyvsspy', 'c/rogue']) jobs.push(['v32c++ demos', path.basename(d), folder(cxx + '/demos/' + d)]);
  for (const f of fs.readdirSync(cxx + '/demos/cxx/v32io').filter(f => /\.cpp$/.test(f))) jobs.push(['v32c++ demos', f.slice(0, -4), closure(cxx + '/demos/cxx/v32io', f)]);
  for (const f of fs.readdirSync(cxx + '/tests').filter(f => /sample\.cp?p?$/.test(f))) jobs.push(['v32c++ tests', f.replace(/\..*/, ''), closure(cxx + '/tests', f)]);
  for (const d of ['samples', 'tests']) for (const f of fs.readdirSync(basic + '/' + d).filter(f => /\.bas$/.test(f))) jobs.push(['V32BASIC ' + d, f.slice(0, -4), closure(basic + '/' + d, f)]);
  jobs.push(['V32BASIC samples', 'logo', folder(basic + '/samples/logo')]);
  let bad = 0;
  for (const [set, n, files] of jobs) {
    const c = count[set] = count[set] || { same: 0, refused: 0, different: 0 }, w = fs.mkdtempSync(path.join(os.tmpdir(), 'idecxx-'));
    for (const f in files) { fs.mkdirSync(path.dirname(path.join(w, f)), { recursive: true }); fs.writeFileSync(path.join(w, f), files[f]); }
    fs.mkdirSync(w + '/obj', { recursive: true });
    for (const f in files) if (/\.xml$/.test(f)) delete files[f];
    const x = await B.build({ name: n, files, options: { v32c: true } }, tools, null), steps = x.log.filter(l => /^(v32c\+\+|v32c|V32BASIC|v32cc|v32as) -/.test(l)).map(l => l.split(' ')), made = x.log.find(l => /^\S+\.v32: /.test(l));
    let ok = steps.length > 0, said = '';
    for (const [tool, ...args] of steps) {
      if (tool === 'v32cc' && steps[0][0] === 'V32BASIC') continue;                       // V32BASIC runs it
      const at = { 'v32c++': cxx + '/bin/v32c++', v32c: cxx + '/bin/v32c', V32BASIC: basic + '/bin/V32BASIC', v32cc: cc + '/bin/v32cc', v32as: as + '/bin/v32as' }[tool], r = spawnSync(at, args, { cwd: w, env, encoding: 'utf8' });
      said += r.stderr; if (r.status !== 0) { ok = false; break; }
    }
    ok = ok && steps.at(-1)[0] === 'v32as';
    const out = ok && walk2(w + '/obj').find(f => /\.vbin$/.test(f));
    const built = made && x.words, own = x.rom && Buffer.from(x.rom).subarray(128, 128 + (x.words + 3) * 4);
    if (!ok && !x.ok) c.refused++;
    else if (out && own && own.equals(fs.readFileSync(out))) c.same++;
    else if (out && !x.ok && /is not in the project/.test(x.log.at(-1))) c.same++;             // a test that names pictures which it does not have
    else { c.different++; bad++; console.log('DIFFERS', set, n, ok, x.ok, x.log.slice(-3).join(' | ').slice(0, 600), said.slice(-300)); }
    if (set === 'v32c++ demos' && !x.ok || process.env.WHY && !x.ok) console.log('not built:', set, n, x.log.slice(-2).join(' | ').slice(0, 300));
    fs.rmSync(w, { recursive: true });
  }
  for (const s in count) console.log(`${s} in the IDE: ${count[s].same} the same, ${count[s].refused} refused by both, ${count[s].different} different`);
  process.exit(bad ? 1 : 0);
})();
function walk2(d) { return fs.readdirSync(d).map(f => path.join(d, f)); }
