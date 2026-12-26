// ide_libs.js TOOLS V32CC HEADLESS BIOS: programs of several kinds of parts, built by the IDE's builder and played: C beside C++, objects and libraries of v32cc, libraries of v32c++.
// TOOLS: build/ide, made by `make ide`; V32CC: its tree, built (it makes the objects); HEADLESS: v32emu-headless; BIOS: v32sim's StubBios.v32. Each program leaves its answer in a word of RAM.
const fs = require('fs'), path = require('path'), os = require('os'), { spawnSync } = require('child_process');
const B = require('../ide/build.js'), [toolsDir, ccDir, headless, bios] = process.argv.slice(2).map(p => path.resolve(p));
const tools = require('../ide/node-tools.js').load(toolsDir), T = fs.mkdtempSync(path.join(os.tmpdir(), 'ide-libs-')), text = b => new TextDecoder().decode(b), cc = ccDir + '/bin/v32cc';
let failures = 0; const check = (what, ok, detail = '') => { if (!ok) failures++; console.log((ok ? 'ok    ' : 'FAIL  ') + what + (ok ? '' : ': ' + String(detail).slice(0, 1500))); };
const build = (files, options = {}, name = 'game') => B.build({ name, files: Object.fromEntries(Object.entries(files).map(([f, d]) => [f, typeof d === 'string' ? new TextEncoder().encode(d) : d])), options, products: true }, tools);
function answer(r) {
  if (!r.ok) return r.log.join('\n');
  fs.writeFileSync(T + '/game.v32', r.rom); const e = spawnSync(headless, ['-B', bios, '--max-frames=200', '--dump=' + T + '/ram.bin', T + '/game.v32'], { cwd: T });
  return e.status === 0 || fs.existsSync(T + '/ram.bin') ? fs.readFileSync(T + '/ram.bin').readInt32LE(4 * 1000000) : String(e.stderr);
}
const functions = r => !r.ok ? [] : (text(Object.entries(r.debug).find(([f]) => /\.vbin\.sym$/.test(f))[1]).match(/^F,\w+/gm) || []).map(l => l.slice(2));
const errors = r => r.messages.filter(m => m.kind === 'error').map(m => `${m.file}:${m.line} ${m.text}`), warnings = r => r.messages.filter(m => m.kind === 'warning').map(m => `${m.file}:${m.line} ${m.text}`);
const END = '*(int *)1000000 = r; while( 1 ) ;';
const H = 'int add( int a, int b );\nint twice( int a );\nextern int calls;\n', C = '#include "calc.h"\nint calls = 0;\nstatic int bump( int x ) { calls++; return x; }\nint add( int a, int b ) { return bump( a + b ); }\nint twice( int a ) { return 2 * a; }\nint nobody( void ) { return 77; }\n';
const CPP = `#include "calc.h"\nclass Counter { int n; public: Counter() { n = 5; } int next() { return add( n, 1 ); } };\nCounter c;\nint main() { int r = c.next(); r = r + twice( r ) + 100 * calls; ${END} return 0; }\n`;
function native(files, make) {                          // objects, as somebody would bring them along
  const d = fs.mkdtempSync(T + '/n'); for (const f in files) fs.writeFileSync(path.join(d, f), files[f]);
  for (const a of make) { const r = spawnSync(cc, a, { cwd: d }); if (r.status) throw new Error(String(r.stderr)); }
  return f => new Uint8Array(fs.readFileSync(path.join(d, f)));
}
(async () => {
  let r = await build({ 'main.cpp': CPP, 'calc.h': H, 'calc.c': C });
  check('C beside C++', answer(r) === 118, answer(r)); check('... only what is called', functions(r).includes('add') && !functions(r).includes('nobody'), functions(r)); check('... with the lines of both', r.ok && /,main\.cpp,/.test(text(r.debug['game.vbin.debug'])) && /,calc\.c,4,add/.test(text(r.debug['game.vbin.debug'])), text(r.debug['game.vbin.debug']));
  r = await build({ 'main.cpp': CPP, 'calc.h': H, 'calc.c': C }, { optimize: '-O2' }); check('... optimized', answer(r) === 118, answer(r));
  r = await build({ 'main.cpp': CPP, 'inc/calc.h': H, 'src/calc.c': C, 'other.c': '/* main( */ void main( void ) { }', 'old/calc.c': 'int old( void ) { return 1; }' }); check('... in folders, beside another program in C', answer(r) === 118 && /other\.c: not built/.test(r.log.join('\n')), answer(r));
  r = await build({ 'main.cpp': CPP, 'calc.h': H, 'calc.c': C, 'broken.c': 'int f( { }' }); check('a broken C file that nothing needs is a warning', answer(r) === 118 && warnings(r).some(w => w.startsWith('broken.c:1')), [answer(r), warnings(r)]);
  r = await build({ 'main.cpp': CPP, 'calc.h': H, 'calc.c': C.replace('2 * a;', '2 * a') }); check('... one that is needed an error in its place', !r.ok && errors(r).some(e => e.startsWith('calc.c:5')), errors(r));
  r = await build({ 'main.cpp': CPP, 'calc.h': H }); check('a missing function is an error', !r.ok && errors(r).some(e => /add/.test(e)), [errors(r), r.log.join('\n')]);

  const n = native({ 'calc.h': H, 'calc.c': C, 'more.c': 'int more( void ) { return 1000; }\n' }, [['-c', '-g', 'calc.c'], ['-c', '-g', '--target-compat=v32cxx', 'calc.c', '-o', 'xx.v32o'], ['-c', 'more.c'], ['--archive', '-o', 'libcalc.v32a', 'calc.v32o', 'more.v32o'], ['--archive', '-o', 'libxx.v32a', 'xx.v32o']]);
  const M = `#include "calc.h"\nvoid main( void ) { int r = add( 2, 3 ); r = twice( r ) + calls; ${END} }\n`;
  r = await build({ 'main.c': M, 'calc.h': H, 'calc.v32o': n('calc.v32o') }); check('C with an object', answer(r) === 11, answer(r)); r = await build({ 'main.c': M, 'calc.h': H, 'lib/libcalc.v32a': n('libcalc.v32a') }); check('C with a library of v32cc', answer(r) === 11 && !functions(r).includes('more'), answer(r));
  r = await build({ 'main.c': M, 'calc.h': H, 'calc.c': C, 'calc.v32o': n('calc.v32o') }); check('an object beside its source: the source', answer(r) === 11 && /compiled anew/.test(r.log.join('\n')), answer(r)); r = await build({ 'main.cpp': CPP, 'calc.h': H, 'libxx.v32a': n('libxx.v32a') }); check('C++ with a library of v32cc', answer(r) === 118, answer(r));
  r = await build({ 'main.c': M, 'calc.h': H, 'calc.v32o': n('calc.v32o') }, { stock: true }); check('the stock dialect says that it has none', !r.ok && /not used/.test(r.log.join('\n')), r.log.join('\n')); r = await build({ 'main.c': M, 'calc.h': H, 'x.v32a': 'something else' }); check('a file that is no library', !r.ok && errors(r).some(e => /x\.v32a/.test(e)), errors(r));

  const L = 'v32a 1\nmember 0 src/one.cpp\nmember 0 src/two.cpp\nmember 0 src/three.cpp\n', S = { 'lib/src/lib.hpp': 'class Box { public: int w; Box( int x ); int area(); };\nint helper( int x );\nint never( int x );\n', 'lib/src/one.cpp': '#include "lib.hpp"\nBox::Box( int x ) { w = x; }\nint Box::area() { return helper( w ); }\n', 'lib/src/two.cpp': '#include "lib.hpp"\nint helper( int x ) { return x * x; }\n', 'lib/src/three.cpp': '#include "lib.hpp"\nint never( int x ) { return x; }\n' };
  const P = `#include "lib/src/lib.hpp"\nint main() { Box b( 7 ); int r = b.area(); ${END} return 0; }\n`;
  r = await build({ 'main.cpp': P, 'lib/libbox.v32a': L, ...S }); check('C++ with a library of v32c++, listed by hand', answer(r) === 49, answer(r)); check('... only the files it needs', !functions(r).some(f => f.startsWith('never')) && functions(r).includes('helper__int'), r.ok && functions(r)); check('... whose list is among the products', r.products['lib/libbox.v32a'] && /^d helper\(int\)$/m.test(text(r.products['lib/libbox.v32a'])), r.products && Object.keys(r.products)); check('... and nothing of the two runs', !Object.keys(r.products).some(f => /scan/.test(f)), Object.keys(r.products));
  const made = text(r.products['lib/libbox.v32a']); r = await build({ 'main.cpp': P, 'lib/libbox.v32a': made, ...S, 'lib/src/two.cpp': S['lib/src/two.cpp'].replace('x * x', 'x * x + 1') }); check('... a file of it changed since', answer(r) === 50, answer(r));
  r = await build({ 'main.cpp': P, 'lib/libbox.v32a': L, ...S, 'lib/src/two.cpp': '#include "lib.hpp"\nint helper( int x ) { return x * ; }\n' }); check('... a mistake in it is shown there', !r.ok && errors(r).some(e => /two\.cpp:2/.test(e)), [errors(r), r.log.join('\n')]); r = await build({ 'main.cpp': P, 'lib/libbox.v32a': L + 'member 0 src/gone.cpp\n', ...S }); check('... a file that is not there', !r.ok && errors(r).some(e => /gone\.cpp/.test(e)), errors(r));
  r = await build({ 'main.c': `#include "calc.h"\nint main( void ) { int r = add( 2, 3 ); r = twice( r ) + calls; ${END} return 0; }\n`, 'calc.h': H, 'calc.c': C, 'libcalc.v32a': 'v32a 1\nmember 0 calc.c\n' }, { v32c: true }); check('C through v32c with a library', answer(r) === 11, answer(r)); r = await build({ 'main.cpp': CPP, 'calc.h': H, 'calc.c': C, 'libcalc.v32a': 'v32a 1\nmember 0 calc.c\n' }); check('C++ with a library of C files', answer(r) === 118, answer(r));
  fs.rmSync(T, { recursive: true }); console.log(failures + ' failures'); process.exit(failures ? 1 : 0);
})();
