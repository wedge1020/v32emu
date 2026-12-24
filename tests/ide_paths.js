// ide_paths.js TOOLS: projects whose converted files have other names than their pictures and sounds: only the build file says which is which.
const B = require('../ide/build.js'), tools = require('../ide/node-tools.js').load(process.argv[2]), e = s => new TextEncoder().encode(s), A = require('../ide/audio.js'), P = require('../ide/pixels.js');
let bad = 0; const check = (what, ok, more) => { bad += !ok; console.log((ok ? 'ok    ' : 'FAIL  ') + what + (ok ? '' : ': ' + more)); };
(async () => {
  const pic = n => P.encode({ width: n, height: 1, data: new Uint8Array(4 * n).fill(200) }), wide = r => { const v = new DataView(r.rom.buffer); let at = v.getUint32(104, true); return Array.from({ length: v.getUint32(88, true) }, () => { const w = v.getUint32(at + 8, true); at += 16 + 4 * w * v.getUint32(at + 12, true); return w; }).join(); };
  const xml = (...t) => e(`<rom-definition version="1.0"><rom type="cartridge" title="t" version="1.0" /><binary path="obj/game.vbin" /><textures>${t.map(p => `<texture path="${p}" />`).join('')}</textures><sounds><sound path="obj/hit.vsnd" /></sounds></rom-definition>`);
  const files = { 'src/game.c': e('int x;\nvoid main( void ) { x = 1; }\n'), 'game.xml': xml('obj\\\\b_all.vtex', 'obj\\\\a_all.vtex'), 'art/a/all.png': await pic(3), 'art/b/all.png': await pic(5), 'snd/punch.wav': A.wav(new Int16Array(200)) };
  const build = async (name, more) => { const f = { ...files, ...more }; for (const k in f) if (!f[k]) delete f[k]; const r = await B.build({ name: 'game', files: f }, tools, null); return r; };
  const bat = 'compile src\\game.c -o obj\\game.asm || goto :failed\r\npng2vircon art\\a\\all.png -o obj\\a_all.vtex || goto :failed\r\npng2vircon "art\\b\\all.png" -o obj\\b_all.vtex\r\nREM png2vircon art\\a\\all.png -o obj\\b_all.vtex\r\nwav2vircon snd\\punch.wav -o obj\\hit.vsnd\r\n';
  let r = await build('bat', { 'Make.bat': e(bat) }); check('Make.bat, paths with backslashes', r.ok && wide(r) === '5,3', r.log.at(-1)); check('... and its compiler is the stock one', r.log.some(l => /--stock-mode/.test(l)), r.log.join(' | '));
  r = await build('sh', { 'Make.sh': e('ART=art\nO=obj\npng2vircon "$ART/a/all.png" -o "$O/a_all.vtex"\npng2vircon ${ART}/b/all.png -o $O/b_all.vtex && wav2vircon snd/punch.wav \\\n  -o obj/hit.vsnd\n') }); check('Make.sh, with variables', r.ok && wide(r) === '5,3', r.log.at(-1));
  r = await build('make', { Makefile: e('PNG2VIRCON ?= png2vircon\nobj/a_all.vtex: art/a/all.png\n\t@$(PNG2VIRCON) art/a/all.png -o obj/a_all.vtex\nobj/b_all.vtex:\n\tMEDIAtoVIRCON art/b/all.png -o obj/b_all.vtex\nobj/hit.vsnd:\n\tWAVtoVSND snd/punch.wav -o obj/hit.vsnd\n') }); check('Makefile', r.ok && wide(r) === '5,3', r.log.at(-1)); check('... and v32cc\'s own dialect', !r.log.some(l => /--stock-mode/.test(l)), '');
  r = await build('none', { 'snd/hit.wav': files['snd/punch.wav'] }); check('no build file: FOLDER_FILE is guessed', r.ok && wide(r) === '5,3', r.log.at(-1));
  r = await build('lost', {}); check('a sound that cannot be found: says where it looked', !r.ok && /hit\.vsnd is not in the project.*Make\.bat/.test(r.log.at(-1)), r.log.at(-1));
  process.exit(bad ? 1 : 0);
})();
