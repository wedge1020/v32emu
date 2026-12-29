// The IDE's builder: a project (files by path) to a cartridge, with v32cc and v32as compiled to WebAssembly. No page in here:
// it runs in the IDE's worker (worker.js) and, for the tests, in Node (tests/ide.js).
//
//   build({ name, files: { 'main.c': Uint8Array, ... }, options: { cc: '', as: '', lua: '', cs: '', cxx: '', bas: '', optimize: '-O2', opt: '', stock: false, hosted: false, v32c: false, main: '' } }, tools, decodeAudio)
//     -> { ok, log, messages: [{ file, line, col, kind, text }], rom, debug: { name: Uint8Array }, words, title }
//   build({ ..., products: true }) -> also products: { path: Uint8Array }, all that the tools made on the way, as far as they came
//   tools: { cc: () => instance, as: () => instance, lua: () => instance, cs: () => instance, cxx: () => instance, bas: () => instance, opt: () => instance, audio: () => V32AUDIO's object, media: () => MEDIAtoVIRCON, or null, sdk: { path: Uint8Array } }, the instances fresh ones each time.
//   A tool that was left out of this IDE (make ide LANGS=..., no V32OPT) is not in `tools`
if (typeof V32LANG === 'undefined') globalThis.V32LANG = require('../lang/lang.js');         // in Node, for the tests
if (typeof V32TMX === 'undefined') globalThis.V32TMX = require('./tmx.js');
const V32BUILD = (() => {
const { tr, many } = V32LANG;
const text = b => new TextDecoder().decode(b), bytes = s => new TextEncoder().encode(s);
const nameOf = p => p.replace(/^.*\//, ''), stem = p => p.replace(/\.[^./]*$/, ''), extension = p => (/\.([^./]*)$/.exec(p) || ['', ''])[1].toLowerCase();
class Wrong extends Error { constructor(text, file) { super(text); this.file = file; } }

// ---- running a tool: main() on files in memory ----
function runTool(tool, args, files, sdk) {
  const said = [], printed = [];
  return tool({ print: t => { said.push(t); printed.push(t); }, printErr: t => said.push(t) }).then(M => {
    const put = (path, data) => { M.FS.mkdirTree(path.replace(/\/[^/]*$/, '') || '/'); M.FS.writeFile(path, data); };
    for (const p in sdk) put('/sdk/' + p, sdk[p]);
    M.FS.mkdirTree('/p/obj');
    for (const p in files) put('/p/' + p, files[p]);
    M.FS.chdir('/p');
    let status; args = [...args];                      // callMain() puts the program's name before them
    try { status = M.callMain(args); } catch (e) { if (e && e.name === 'ExitStatus') status = e.status; else { status = 99; said.push(tr('{0} stopped: {1}', args[0], e)); } }
    const out = {};
    const walk = d => { for (const n of M.FS.readdir(d)) if (n !== '.' && n !== '..') { const p = d + '/' + n; if (M.FS.isDir(M.FS.stat(p).mode)) walk(p); else out[p.slice(3)] = M.FS.readFile(p); } };
    walk('/p');
    return { status, said, printed, files: out };
  });
}

// "main.c:12:5: error: ..." , "error: ..." and the lines around them that belong to no place
function understand(lines, main) {
  const list = [];
  for (const l of lines) {
    const u = /^\[(?:Lexical|Syntax|Semantic|Internal Compiler|Unknown) (Error|Warning)\](?: in (.+?))?(?: on line (\d+))?: (.*)$/.exec(l);     // v32lua's
    if (u) { list.push({ file: (u[2] || main || '').replace(/^\.\//, ''), line: +(u[3] || 0), col: 0, kind: u[1].toLowerCase(), text: u[4] }); continue; }
    const m = /^(.+?):(\d+)(?::(\d+))?:\s*(fatal error|error|warning|note)?:?\s*(.*)$/i.exec(l);
    if (m) list.push({ file: m[1].replace(/^\.\//, ''), line: +m[2], col: +(m[3] || 0), kind: /warn/i.test(m[4] || l) ? 'warning' : /note/i.test(m[4] || '') ? 'note' : 'error', text: m[5] });
  }
  return list;
}

// ---- textures: PNG as png2vircon reads it (every channel to 8 bits, nothing premultiplied) ----
async function inflate(data) {
  return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
}
async function png(data) {
  const v = new DataView(data.buffer, data.byteOffset, data.length);
  if (data.length < 33 || v.getUint32(0) !== 0x89504E47) throw new Wrong(tr('not a PNG picture'));
  let at = 8, w, h, depth, type, interlaced, palette, clear; const parts = [];
  while (at + 8 <= data.length) {
    const n = v.getUint32(at), kind = String.fromCharCode(...data.subarray(at + 4, at + 8)), d = data.subarray(at + 8, at + 8 + n);
    if (kind === 'IHDR') { w = v.getUint32(at + 8); h = v.getUint32(at + 12); depth = d[8]; type = d[9]; interlaced = d[12]; }
    if (kind === 'PLTE') palette = d;
    if (kind === 'tRNS') clear = d;
    if (kind === 'IDAT') parts.push(d);
    if (kind === 'IEND') break;
    at += 12 + n;
  }
  if (w > 1024 || h > 1024) throw new Wrong(tr('the picture is {0} x {1}: a texture has at most 1024 x 1024 pixels', w, h));
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type], all = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let k = 0; for (const p of parts) { all.set(p, k); k += p.length; }
  const raw = await inflate(all), out = new Uint8Array(w * h * 4), step = Math.max(1, channels * depth >> 3);
  let from = 0;
  const pass = (pw, ph, place) => {
    if (!pw || !ph) return;
    const row = Math.ceil(pw * channels * depth / 8);
    let before = new Uint8Array(row);
    for (let y = 0; y < ph; y++) {
      const filter = raw[from++], line = raw.slice(from, from + row); from += row;
      for (let i = 0; i < row; i++) {
        const a = i >= step ? line[i - step] : 0, b = before[i], c = i >= step ? before[i - step] : 0;
        let add = 0;
        if (filter === 1) add = a; else if (filter === 2) add = b; else if (filter === 3) add = (a + b) >> 1;
        else if (filter === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
        line[i] += add;
      }
      before = line;
      const value = i => depth === 8 ? line[i] : depth === 16 ? line[2 * i] : line[i * depth >> 3] >> (8 - depth - i * depth % 8) & (1 << depth) - 1;
      const exact = i => depth === 16 ? line[2 * i] << 8 | line[2 * i + 1] : value(i);        // to compare with tRNS
      const key = i => clear && clear.length >= 2 * i + 2 ? clear[2 * i] << 8 | clear[2 * i + 1] : -1;
      for (let x = 0; x < pw; x++) {
        const i = x * channels, o = place(x, y) * 4, scale = depth < 8 ? 255 / ((1 << depth) - 1) : 1;
        let r, g, b, a = 255;
        if (type === 3) { const n = value(i); r = palette[3 * n]; g = palette[3 * n + 1]; b = palette[3 * n + 2]; if (clear && n < clear.length) a = clear[n]; }
        else if (channels < 3) { r = g = b = value(i) * scale; if (type === 4) a = value(i + 1); else if (exact(i) === key(0)) a = 0; }
        else { r = value(i); g = value(i + 1); b = value(i + 2); if (type === 6) a = value(i + 3); else if (exact(i) === key(0) && exact(i + 1) === key(1) && exact(i + 2) === key(2)) a = 0; }
        out[o] = r; out[o + 1] = g; out[o + 2] = b; out[o + 3] = a;
      }
    }
  };
  if (!interlaced) pass(w, h, (x, y) => y * w + x);
  else for (const [x0, y0, dx, dy] of [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]])
    pass(Math.ceil((w - x0) / dx), Math.ceil((h - y0) / dy), (x, y) => (y0 + y * dy) * w + x0 + x * dx);
  return { width: w, height: h, data: out };
}
function container(sign, words, data) {
  const b = new Uint8Array(8 + words.length * 4 + data.length), v = new DataView(b.buffer);
  b.set(bytes(sign));
  words.forEach((w, i) => v.setUint32(8 + i * 4, w, true));
  b.set(data, 8 + words.length * 4);
  return b;
}
// ---- MEDIAtoVIRCON, for the kinds that are not read here: the .vtex or .vsnd, or null if there is no such tool in this place ----
async function convert(tools, data, name, to) {
  const make = tools.media && await tools.media().catch(() => null);
  if (!make) return null;
  const said = [], M = await make({ print: t => said.push(t), printErr: t => said.push(t) }), from = 'in.' + (extension(name || '') || 'dat');
  M.FS.writeFile('/' + from, data); M.FS.chdir('/');
  let status; try { status = M.callMain([from, '-o', 'out.' + to]); } catch (e) { status = e && e.name === 'ExitStatus' ? e.status : 99; }
  if (status !== 0) throw new Wrong((/error: (.*)/.exec(said.join('\n')) || [0, tr('MEDIAtoVIRCON cannot read it')])[1].replace(`"${from}"`, 'the file'));
  return new Uint8Array(M.FS.readFile('/out.' + to));
}

// other pictures with it, or else the way the browser reads them
async function drawn(data) {
  let b; try { b = await createImageBitmap(new Blob([data]), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); } catch (e) { throw new Wrong(tr('neither the IDE nor this browser can read the picture. Save it as PNG')); }
  if (b.width > 1024 || b.height > 1024) throw new Wrong(tr('the picture is {0} x {1}: a texture has at most 1024 x 1024 pixels', b.width, b.height));
  const g = new OffscreenCanvas(b.width, b.height).getContext('2d'); g.drawImage(b, 0, 0);
  return { width: b.width, height: b.height, data: new Uint8Array(g.getImageData(0, 0, b.width, b.height).data.buffer) };
}
async function texture(data, tools = {}, decodeAudio, name) {
  const own = !name || /\.png$/i.test(name) || data[0] === 0x89 && data[1] === 0x50, made = own ? null : await convert(tools, data, name, 'vtex');
  if (made) return made;
  const p = own ? await png(data) : await drawn(data); return container('V32-VTEX', [p.width, p.height], p.data);
}

// ---- sounds: 16, 24 and 32-bit WAV at 44100 Hz sample by sample, as wav2vircon; other kinds with ide/audio/; what that does not know (Opus,
// AAC, WMA) is left to the browser ----
function soundKind(d) {
  const at = (i, s) => [...s].every((c, k) => d[i + k] === c.charCodeAt(0));
  return at(0, 'OggS') ? 'an Ogg file that is not Vorbis (Opus?)' : at(4, 'ftyp') ? 'an MP4 / M4A file (AAC)' : d[0] === 0x30 && d[1] === 0x26 && d[2] === 0xB2 ? 'a Windows Media file' : at(0, '<') ? 'a web page, not a sound' : 'a file of an unknown kind';
}
// soundKind() answers in English, which ide.js compares: this is what is shown
const kindShown = k => ({ 'an Ogg file that is not Vorbis (Opus?)': tr('an Ogg file that is not Vorbis (Opus?)'), 'an MP4 / M4A file (AAC)': tr('an MP4 / M4A file (AAC)'), 'a Windows Media file': tr('a Windows Media file'), 'a web page, not a sound': tr('a web page, not a sound'), 'a file of an unknown kind': tr('a file of an unknown kind') })[k];
async function sound(data, tools, decodeAudio, name) {
  const v = new DataView(data.buffer, data.byteOffset, data.length), tag = at => String.fromCharCode(...data.subarray(at, at + 4));
  if (data.length > 44 && tag(0) === 'RIFF' && tag(8) === 'WAVE') {
    let format = null;
    for (let at = 12; at + 8 <= data.length;) {
      const n = v.getUint32(at + 4, true), d = at + 8;
      if (tag(at) === 'fmt ') format = { kind: v.getUint16(d, true) === 0xFFFE && n >= 26 ? v.getUint16(d + 24, true) : v.getUint16(d, true), channels: v.getUint16(d + 2, true), rate: v.getUint32(d + 4, true), bits: v.getUint16(d + 14, true) };
      if (tag(at) === 'data' && format && format.kind === 1 && format.rate === 44100 && [16, 24, 32].includes(format.bits) && format.channels <= 2) {
        const wide = format.bits >> 3, pcm = data.subarray(d, Math.min(data.length, d + n)), samples = Math.floor(pcm.length / (wide * format.channels));
        if (format.channels === 2 && wide === 2) return container('V32-VSND', [samples], pcm.subarray(0, samples * 4));
        const both = new Uint8Array(samples * 4);
        for (let i = 0; i < samples; i++) for (let side = 0; side < 2; side++) {
          const from = (i * format.channels + (format.channels === 2 ? side : 0)) * wide + wide - 2;     // the upper 16 bits
          both[4 * i + 2 * side] = pcm[from]; both[4 * i + 2 * side + 1] = pcm[from + 1];
        }
        return container('V32-VSND', [samples], both);
      }
      at = d + n + (n & 1);
    }
  }
  if (data.length && text(data.subarray(0, 40)).startsWith('version https://git-lfs')) throw new Wrong(tr('this is not the sound but a note from Git LFS that stands for it. Get the real file first (git lfs pull)'));
  const r = tools.audio ? (await tools.audio()).decode(data) : { error: '' };
  if (!r.error && r.samples) return container('V32-VSND', [r.samples.length / 2], new Uint8Array(r.samples.buffer));
  if (r.error) throw new Wrong(r.error);
  if (!data.length) throw new Wrong(tr('the file is empty'));
  const made = await convert(tools, data, name, 'vsnd');
  if (made) return made;
  if (!decodeAudio) throw new Wrong(tr('a kind of sound file that is not known here'));
  const heard = await decodeAudio(data).catch(() => { throw new Wrong(tr('{0}: neither the IDE nor this browser can read it. Save it as WAV, FLAC, Ogg Vorbis or MP3', kindShown(soundKind(data)))); });
  const { left, right } = heard, out = new DataView(new ArrayBuffer(left.length * 4));
  const word = x => Math.max(-32768, Math.min(32767, Math.round(x * 32768)));
  for (let i = 0; i < left.length; i++) { out.setInt16(4 * i, word(left[i]), true); out.setInt16(4 * i + 2, word(right[i]), true); }
  return container('V32-VSND', [left.length], new Uint8Array(out.buffer));
}

// ---- the ROM definition and packrom ----
const inProject = p => p.replace(/^\/p\//, '');              // V32BASIC writes whole paths
function definition(xml) {
  const plain = s => s.replace(/&(lt|gt|quot|apos|amp|#x?[0-9a-f]+);/gi, (m, e) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' }[e] || String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1))));
  const tags = [...xml.replace(/<!--[^]*?-->/g, '').matchAll(/<(\w[\w-]*)([^>]*?)\/?>/g)].map(m => ({ name: m[1], a: Object.fromEntries([...m[2].matchAll(/([\w-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)].map(a => [a[1], plain(a[3] === undefined ? a[4] : a[3])])) }));
  const rom = tags.find(t => t.name === 'rom'), binary = tags.find(t => t.name === 'binary');
  if (!tags.some(t => t.name === 'rom-definition') || !rom || !binary) throw new Wrong(tr('not a ROM definition: it needs <rom-definition> with <rom> and <binary>'));
  const paths = n => tags.filter(t => t.name === n).map(t => t.a.path || '');
  return { title: rom.a.title || '', bios: /^bios$/i.test(rom.a.type), version: rom.a.version || '1.0', binary: binary.a.path, textures: paths('texture').map(inProject), sounds: paths('sound').map(inProject) };
}
function pack(def, vbin, textures, sounds) {
  const title = bytes(def.title), version = def.version.split('.').map(Number);
  if (title.length > 63) throw new Wrong(tr('the title has more than 63 characters'));
  if (def.bios && (textures.length !== 1 || sounds.length !== 1)) throw new Wrong(tr('a BIOS has exactly one texture and one sound'));
  const parts = [vbin, ...textures, ...sounds], size = l => l.reduce((s, b) => s + b.length, 0);
  const rom = new Uint8Array(128 + size(parts)), v = new DataView(rom.buffer), word = (at, w) => v.setUint32(at, w, true);
  rom.set(bytes(def.bios ? 'V32-BIOS' : 'V32-CART')); word(8, 1); word(12, 0);
  rom.set(title, 16);
  word(80, version[0] || 0); word(84, version[1] || 0); word(88, textures.length); word(92, sounds.length);
  word(96, 128); word(100, vbin.length);
  word(104, 128 + vbin.length); word(108, size(textures));
  word(112, 128 + vbin.length + size(textures)); word(116, size(sounds));
  let at = 128; for (const p of parts) { rom.set(p, at); at += p.length; }
  return rom;
}

// ---- Tiled maps, as tiled2vircon does them: each layer to LAYER.vmap ----
async function maps(tmx) {
  const map = await V32TMX.read(tmx), out = {};
  for (const l of map.layers) {
    out[`${l.name}.vmap`] = V32TMX.words(V32TMX.numbers(map, l));
  }
  return out;
}
// All maps of a project: a layer goes to obj/LAYER.vmap, to the folder that a build file here gives tiled2vircon, and to obj/MAP/LAYER.vmap, which
// keeps apart what several maps call the same
async function layers(files, log) {
  const out = {}, from = {}, recipes = conversions(files);
  for (const f of Object.keys(files).filter(f => extension(f) === 'tmx' && !/^obj\//.test(f)).sort()) {
    let made; try { made = await maps(files[f]); } catch (e) { throw new Wrong(`${f}: ${e.message}`, f); }
    const own = recipes.maps[f.toLowerCase()];
    for (const m in made) {
      out[`obj/${stem(nameOf(f))}/${m}`] = made[m];
      if (own !== undefined) out[clean(own + '/' + m)] = made[m];
      if (own !== undefined && from[m]) continue;
      if (from[m] && log) log.push(tr('({0} and {1} both have the layer {2}: obj/{3} is from {1}. obj/{4}/{3} is from {0}, whatever other maps there are)', from[m], f, stem(m), m, stem(nameOf(from[m]))));
      from[m] = f; out[`obj/${m}`] = made[m];
    }
  }
  return out;
}

// a path in a definition or a #texture line -> the project's file: as written, else the picture or sound it is made from,
// else the same name in another folder (definitions often name obj/ship.vtex for gfx/ship.png)
// Which file is made from which other: only the project's own Make.bat, Make.sh or Makefile knows when the names differ. They are not run, but
// their conversion lines are read: png2vircon assets\\graphics\\kenney\\all.png -o obj\\kenney_all.vtex, whatever stands for png2vircon
const clean = p => { const out = []; for (const s of p.split(/[\\/]+/)) if (s === '..') out.pop(); else if (s && s !== '.') out.push(s); return out.join('/'); };
// tiled2vircon assets/level.tmx -o obj/level gives a folder: that is in .maps
function conversions(files) {
  const made = Object.defineProperty({}, 'maps', { value: {} });
  for (const f of Object.keys(files)) {
    if (!/^(make.*|build.*|.*\.(bat|cmd|sh|mk))$/i.test(nameOf(f)) || /\.(c|h|cs|lua|asm|png|wav|xml|md)$/i.test(f)) continue;
    const folder = f.replace(/[^/]*$/, ''), values = {};
    const plain = s => { for (let i = 0; i < 5 && /[$%]/.test(s); i++) s = s.replace(/\$[({](\w+)[)}]|\$(\w+)|%(\w+)%/g, (m, a, b, c) => values[a || b || c] ?? m); return s; };
    for (const line of text(files[f]).replace(/\\\r?\n/g, ' ').split(/\r?\n/)) {
      const v = /^\s*(?:set\s+"?|export\s+)?(\w+)\s*[:?]?=\s*"?([^"]*?)"?\s*$/i.exec(line);
      if (v) { values[v[1]] = v[2]; continue; }
      if (/^\s*(rem\b|::|#)/i.test(line)) continue;
      for (const part of plain(line).split(/&&|\|\||;|&/)) {
        const w = (part.match(/"[^"]*"|[^\s"]+/g) || []).map(x => x.replace(/^"(.*)"$/, '$1')), o = w.indexOf('-o');
        if (o < 0 || !w[o + 1] || !/\.(vtex|vsnd)$/i.test(w[o + 1]) && !w.slice(0, o + 1).some(x => /(2vircon|tovircon|to(vtex|vsnd|vmap))(\.exe)?$/i.test(x.replace(/[)}]$/, '')))) continue;
        const map = w.find(x => /\.tmx$/i.test(x));
        if (map) { made.maps[clean(folder + map).toLowerCase()] = clean(folder + w[o + 1]); continue; }
        const from = w.find((x, i) => i !== o + 1 && /\.(png|wav|jpe?g|gif|bmp|webp|tga|ogg|mp3|flac|aiff?|m4a|opus)$/i.test(x));
        if (from) made[clean(folder + w[o + 1]).toLowerCase()] = clean(folder + from).toLowerCase();
      }
    }
  }
  return made;
}
// Is this project written for the stock compiler? Its build file says so by calling `compile`
const forStock = files => Object.keys(files).some(f => /^(make.*|build.*|.*\.(bat|cmd|sh|mk))$/i.test(nameOf(f)) && /^[ \t@]*(call\s+)?"?([^\s"]*[\\/])?compile(\.exe)?"?\s+[^\n]*\.c\b/im.test(text(files[f])) && !/\bv32cc\b/i.test(text(files[f])));
// ... or goes through v32c, the translator of old C? And which folders does it give a compiler with -I?
const recipe = f => /^(make.*|build.*|.*\.(bat|cmd|sh|mk))$/i.test(nameOf(f)) && !/\.(c|h|cs|cpp|hpp|bas|lua|asm|png|wav|xml|md)$/i.test(f);
const forV32c = files => Object.keys(files).some(f => recipe(f) && /\bv32c(\+\+|xx)?(\.exe)?["\s]/im.test(text(files[f]).replace(/^[ \t]*(#|rem\b|::).*$/gim, '')));
function headerFolders(files) {
  const out = [], all = Object.keys(files), add = d => { if (d && !out.includes(d) && all.some(f => f.startsWith(d + '/'))) out.push(d); };
  for (const f of all) if (recipe(f)) for (const m of text(files[f]).replace(/^[ \t]*(#|rem\b|::).*$/gim, '').matchAll(/(?:^|\s)-I\s*("[^"\n]+"|[^\s"]+)/gm)) if (!/\.\.[\\/]/.test(m[1])) add(clean(f.replace(/[^/]*$/, '') + m[1].replace(/"/g, '')));
  return out;
}
// unsure(list) is told when nothing decides between several files
function find(files, path, folder, kinds, made = {}, unsure = () => {}) {
  const all = Object.keys(files), is = p => all.find(f => f.toLowerCase() === p.toLowerCase());
  for (const p of [clean(folder + '/' + path), clean(path)]) for (const e of ['', ...kinds]) { const f = is(e ? stem(p) + '.' + e : p); if (f) return f; }
  for (const p of [clean(folder + '/' + path), clean(path)]) { const f = made[p.toLowerCase()] && is(made[p.toLowerCase()]); if (f) return f; }
  const want = stem(clean(path)).toLowerCase().split('/'), same = f => { const p = stem(f).toLowerCase().split('/'); let n = 0; while (n < p.length && p[p.length - 1 - n] === want[want.length - 1 - n]) n++; return n; };
  const fits = all.filter(f => kinds.includes(extension(f)) && same(f)).sort((a, b) => same(b) - same(a));         // of several, the one whose folders fit best
  if (fits[1] && same(fits[0]) === same(fits[1])) unsure(fits.filter(f => same(f) === same(fits[0])));
  if (fits.length) return fits[0];
  // kenney_all for graphics/kenney/all.png, if there is only one such file
  const joined = all.filter(f => kinds.includes(extension(f)) && stem(f).includes('/') && ('/' + stem(f)).toLowerCase().replace(/[\/_. -]+/g, '_').endsWith('_' + want[want.length - 1].replace(/[_. -]+/g, '_')));
  return joined.length === 1 ? joined[0] : undefined;
}

// What there is to build, and in which language: the first of these that has files
function sources(files, name, program) {              // program: the file that is the program, if the project says so (options.main)
  const all = Object.keys(files).filter(f => !/^obj\//.test(f)), kind = e => all.filter(f => extension(f) === e).sort();
  const given = kind('xml').map(f => ({ f, x: text(files[f]) })).filter(d => /<rom-definition/.test(d.x));
  const own = given.find(d => stem(nameOf(d.f)) === name) || given[0], binary = own && stem(nameOf(definition(own.x).binary)).toLowerCase(),
    main = f => { if (f === program) return -1; const s = stem(nameOf(f)).toLowerCase(); return s === binary ? 0 : s === 'main' ? 1 : s === name.toLowerCase() ? 2 : 3; };
  // the language: C# before C++ before BASIC before C before Lua before assembly. But C, if a .c file is called like the program and no .cpp file is
  const cs = kind('cs'), plusplus = [...kind('cpp'), ...kind('cc'), ...kind('cxx')], first = l => Math.min(...l.map(main), 3);
  const cxx = cs.length || first(kind('c')) < first(plusplus) ? [] : plusplus, bas = cs.length || cxx.length ? [] : kind('bas'), c = cs.length || cxx.length || bas.length ? [] : kind('c');
  const lua = cs.length || cxx.length || bas.length || c.length ? [] : [...kind('lua'), ...kind('p8'), ...kind('tic')];
  return { all, kind, own, main, plusplus, cs, cxx, bas, c, lua, language: cs.length ? 'cs' : cxx.length ? 'cpp' : bas.length ? 'bas' : c.length ? 'c' : lua.length ? 'lua' : kind('asm').length ? 'asm' : '' };
}

// `# 12 "ship.asm"` of v32as -E (the next line is that one, and so on) as `;@src ship.asm:12`, which v32opt keeps and v32as -g reads
function sourceMarks(t) {
  const out = []; let file = '', line = 0, last = '';
  for (const l of t.split('\n')) {
    const m = /^# (\d+) "(.*)"/.exec(l);
    if (m) { line = +m[1]; file = m[2]; continue; }
    if (/^\s*[^\s;%]/.test(l)) { const here = `;@src ${file}:${line}`; if (here !== last) out.push(last = here); }
    out.push(l); line++;
  }
  return new TextEncoder().encode(out.join('\n'));
}
const LEVELS = ['-O1', '-O2', '-O3', '-Os'];             // of v32opt
async function build({ name, files, options: chosen = {}, only, products }, tools, decodeAudio) {
  const options = { ...chosen, stock: chosen.stock ?? forStock(files), v32c: chosen.v32c ?? forV32c(files) };
  const log = [], messages = [], started = Date.now();
  const fail = (t, file) => { log.push(t); messages.push({ file: file || '', line: 0, col: 0, kind: 'error', text: t }); };
  const result = { ok: false, log, messages, debug: {}, ...(products ? { products: {} } : {}) };
  const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  const run = async (...a) => {                         // what a tool leaves behind and was not in the project
    const r = await runTool(...a);
    if (products) for (const f in r.files) if (!/(^|\/)(next|scan\.\w+)$/.test(f) && r.files[f].length && !(files[f] && same(files[f], r.files[f]))) result.products[f] = r.files[f];
    return r;
  };
  // v32c++ with libraries wants to run itself a second time: see ide/handover.c
  const plusplus_ = async (args, files_) => {
    let r = await run(tools.cxx, args, files_, tools.sdk); const asked = r.files['obj/scan.cmd'];
    if (asked) {
      const scan = await run(tools.cxx, text(asked).split('\n').slice(0, -1).filter(a => !/^2>/.test(a)), files_, tools.sdk);
      r = await run(tools.cxx, args, { ...files_, 'obj/scan.out': bytes(scan.printed.join('\n') + '\n'), 'obj/scan.status': bytes(String(scan.status)) }, tools.sdk);
      if (r.status !== 0 && scan.status !== 0 && !r.said.some(l => /error/.test(l) && /:\d+:/.test(l))) r.said.unshift(...scan.said.filter(l => /error/.test(l)));
    }
    return r;
  };
  const words = s => (s || '').match(/"[^"]*"|\S+/g)?.map(w => w.replace(/^"(.*)"$/, '$1')) || [];
  try {
    const { all, kind, own, main, plusplus, cs, cxx, bas, c, lua, language } = sources(files, name, options.main);
    if (language && !offered(tools).includes(language)) throw new Wrong(tr('this IDE was made without {0}', title(language)));
    if (language && only && !only.includes(language)) throw new Wrong(tr('this is a program in {0}, and this page builds only {1}', title(language), only.map(title).join(', ')));
    if (plusplus.length && c.length) log.push(tr('(a .c file is the program here, so this is a C project: {0} not built)', plusplus.join(', ')));
    c.sort((a, b) => main(a) - main(b) || (a < b ? -1 : 1));
    const base = own ? stem(nameOf(definition(own.x).binary)) : name, input = Object.fromEntries(Object.keys(files).map(f => [f, files[f]]));
    const mapped = await layers(files, log);
    for (const m in mapped) if (!files[m]) input[m] = mapped[m];
    // the optimizer: a level in Options, or -O2 among the options of v32csharp, v32cc or V32BASIC as on their command lines
    const typed = (options.typed === false ? [] : words([options.cs, options.cc, options.cxx, options.bas, options.lua].join(' '))).filter(o => LEVELS.includes(o)).pop(), level = LEVELS.includes(options.optimize) ? options.optimize : typed;
    const optimize = level && language && tools.opt ? level : '', free = s => words(s).filter(o => !LEVELS.includes(o) && o !== '-O' && o !== '-O0'), hints = optimize ? ['--emit-hints'] : [];
    if (level && !optimize) log.push(tr('(this IDE was made without v32opt: built without {0})', level));
    const bios = own && definition(own.x).bios ? ['-b'] : [];
    // Objects and libraries of the project: v32cc's (.v32o, .v32a: compiled) and v32c++'s (.v32a: a list of source files)
    const starts = (f, s) => text(files[f].subarray(0, s.length)) === s, hasSource = f => all.some(g => /^(c|cc|cpp|cxx)$/.test(extension(g)) && stem(g) === stem(f));
    const objects = kind('v32o').filter(f => starts(f, 'V32O ') && !hasSource(f)), archives = kind('v32a').filter(f => starts(f, 'V32A ')), compiled = [...objects, ...archives];
    const indexes = kind('v32a').filter(f => starts(f, 'v32a 1')).map(f => ({ f, members: [...text(files[f]).matchAll(/^member \d+ (.*?)\r?$/gm)].map(m => clean(f.replace(/[^/]*$/, '') + m[1])) }));
    const odd = [...kind('v32o'), ...kind('v32a')].filter(f => !/^v32[oa] /i.test(text(files[f].subarray(0, 5)))); if (odd.length) throw new Wrong(tr('{0} is neither an object nor a library of v32cc or v32c++', odd[0]), odd[0]);
    if (kind('v32o').some(hasSource)) log.push(tr('({0}: compiled anew from the source beside it)', kind('v32o').filter(hasSource).join(', ')));
    let made = input, xml = null, assembly;
    const byLua = lua.length > 0, byCxx = cxx.length > 0 || c.length > 0 && options.v32c;
    if (cs.length) {
      cs.sort((a, b) => main(a) - main(b) || (a < b ? -1 : 1));
      const args = ['-g', '--no-build-scripts', '--keep-c', ...free(options.cs), ...cs, '-o', `obj/${base}.asm`, `--rom-xml=obj/${base}.xml`];
      log.push('v32csharp ' + args.join(' '));
      let r = await run(tools.cs, args, input, tools.sdk);
      log.push(...r.said); messages.push(...understand(r.said));
      const next = r.files['obj/next'];                              // see ide/handover.c
      if (r.status !== 0 || !next) { if (!messages.some(m => m.kind === 'error')) fail(tr('{0} failed ({1})', 'v32csharp', r.status)); return result; }
      const then = text(next).split('\n').slice(0, -1);
      then.splice(then.indexOf('--rom-xml') + 2, 0, '--rom-xml-ext', ...hints);
      delete r.files['obj/next'];
      log.push('v32cc ' + then.join(' '));
      r = await run(tools.cc, then, r.files, tools.sdk);
      log.push(...r.said); messages.push(...understand(r.said));
      if (r.status !== 0) { if (!messages.some(m => m.kind === 'error')) fail(tr('{0} failed ({1})', 'v32cc', r.status)); return result; }
      made = r.files; assembly = `obj/${base}.asm`;
    } else if (cxx.length || c.length && options.v32c) {
      // v32c++ (v32c for C) to the C that v32cc takes, as in the Make.sh that v32c++ writes. All files at once are one program
      const inside = (f, others) => others.some(g => g !== f && new RegExp('^[ \\t]*#[ \\t]*include[ \\t]*"[^"]*' + nameOf(f).replace(/[.+]/g, '\\$&') + '"', 'm').test(text(files[g])));
      const sources = all.filter(f => /\.(c|cc|cpp|cxx|h|hh|hpp|hxx)$/i.test(f)), apart = kind('c').filter(f => cxx.length && !inside(f, sources) && !cxx.some(g => stem(g) === stem(f)));      // game.c beside game.cpp is what v32c++ made
      // C beside C++ is compiled by v32cc and linked; a C file with a main() of its own is another program
      const program = f => /(^|[^\w.>])main\s*\(/.test(text(files[f]).replace(/\/\*[^]*?\*\/|\/\/.*|"(\\.|[^"\\\n])*"/g, ' ')), others = apart.filter(program), joined = apart.filter(f => !program(f));
      if (others.length) log.push(tr('({0}: not built, since it has a main() of its own)', others.join(', ')));
      const libraries = indexes.filter(l => l.members.some(m => extension(m) === 'c') === !cxx.length), members = libraries.flatMap(l => l.members);      // a library of C files in a C++ program: its files are joined like others
      const units = (cxx.length ? cxx : c).filter(f => !inside(f, sources) && !members.includes(f)).sort((a, b) => main(a) - main(b) || (a < b ? -1 : 1));
      const headers = headerFolders(files); for (const d of ['inc', 'include', 'src']) if (!headers.includes(d) && all.some(f => f.startsWith(d + '/'))) headers.push(d);
      if (!tools.cxx) throw new Wrong(tr('this IDE was made without {0}', 'v32c'));
      const more = free(options.cxx), args = ['-g', '--compiler=v32cc', '--no-build-scripts', '--xml-preserve-paths', ...bios, ...headers.flatMap(d => ['-I', d]), ...more, ...(cxx.length || !compiled.length ? [] : ['--allow-undefined']), ...units, ...libraries.map(l => l.f), '-o', `obj/${base}.c`];
      const by = cxx.length ? 'v32c++' : 'v32c', from = { ...input };
      for (const l of libraries) {                      // the list of a library says what its files had in them: made anew, since they may have been changed here
        const make = ['--mklib', l.f, ...headers.flatMap(d => ['-I', d]), ...more.filter(o => /^-[DUI]/.test(o)), ...l.members];
        log.push(by + ' ' + make.join(' '));
        const r = await plusplus_(make, from);
        log.push(...r.said); messages.push(...understand(r.said));
        if (r.status !== 0) { if (!messages.some(m => m.kind === 'error')) fail(r.said.find(l => /error/.test(l))?.replace(/^-+ *error: *| *-+$/g, '') || tr('{0} failed ({1})', by, r.status), l.f); return result; }
        from[l.f] = r.files[l.f];
      }
      log.push(by + ' ' + args.join(' '));
      let r = await plusplus_(args, from);
      log.push(...r.said); messages.push(...understand(r.said));
      if (r.status !== 0 || !r.files[`obj/${base}.c`]) { if (!messages.some(m => m.kind === 'error')) fail(tr('{0} failed ({1})', by, r.status)); return result; }
      const more_ = [];
      if (joined.length) {                              // through a library, so that only what is called gets in, as with a file nobody uses
        const own = f => `obj/c/${stem(f).replace(/\//g, '_')}.v32o`, good = [], failed = [], c_ = free(options.cc).filter(o => /^-[DUIWf]/.test(o));
        for (const f of joined) {
          const a = ['-c', '-g', '--target-compat=v32cxx', ...headers.flatMap(d => ['-I', d]), ...hints, ...c_, f, '-o', own(f)];
          log.push('v32cc ' + a.join(' '));
          const o = await run(tools.cc, a, r.files, tools.sdk);
          log.push(...o.said); const m = understand(o.said); messages.push(...m);
          if (o.status === 0) { good.push(own(f)); r = { ...r, files: o.files }; } else { failed.push(f); if (!m.some(x => x.kind === 'error')) fail(tr('{0} failed ({1})', 'v32cc ' + f, o.status), f); }
        }
        // as with any compiler: a program is not made without one of its files, whether something calls it or not
        if (failed.length) { log.push(tr('({0}: does not compile, so the program is not built)', failed.join(', '))); return result; }
        if (good.length) {
          const a = ['--archive', '-o', 'obj/c.v32a', ...good]; log.push('v32cc ' + a.join(' '));
          const o = await run(tools.cc, a, r.files, tools.sdk); log.push(...o.said); messages.push(...understand(o.said));
          if (o.status !== 0) { if (!messages.some(m => m.kind === 'error')) fail(tr('{0} failed ({1})', 'v32cc --archive', o.status)); return result; }
          r = { ...r, files: o.files }; more_.push('obj/c.v32a');
        }
      }
      // the C that v32c++ writes still includes the project's own .h files, and lies in obj/: so all folders that such a line could have meant
      const seen = [...new Set(['.', ...headers, ...sources.map(f => f.replace(/\/?[^/]*$/, '') || '.')])];
      const then = ['-g', '--target-compat=v32cxx', ...seen.flatMap(d => ['-I', d]), ...hints, ...free(options.cc), `obj/${base}.c`, ...objects, ...more_, ...archives, '-o', `obj/${base}.asm`, '--no-build-scripts'];
      log.push('v32cc ' + then.join(' '));
      r = await run(tools.cc, then, r.files, tools.sdk);
      log.push(...r.said); messages.push(...understand(r.said));
      if (r.status !== 0) { if (!messages.some(m => m.kind === 'error')) fail(tr('{0} failed ({1})', 'v32cc', r.status)); return result; }
      made = r.files; assembly = `obj/${base}.asm`;
    } else if (bas.length) {
      const basic = all.filter(f => /\.(bas|bi)$/i.test(f)), top = bas.filter(f => !basic.some(g => g !== f && new RegExp("\\$include[ \\t]*:[ \\t]*'[^'\\n]*" + nameOf(f).replace(/[.+]/g, '\\$&') + "'", 'i').test(text(files[g])))).sort((a, b) => main(a) - main(b) || (a < b ? -1 : 1));
      if (!top.length || top.length > 1 && main(top[0]) === 3) throw new Wrong(tr("which file is the program? Call it main.bas, or '$INCLUDE the others ({0})", top.join(', ')));
      const args = ['-g', '--no-build-scripts', '--keep-c', ...free(options.bas), ...free(options.cc).map(o => '--cc-opt=' + o), top[0], '-o', `obj/${base}.asm`, `--rom-xml=obj/${base}.xml`];
      log.push('V32BASIC ' + args.join(' '));
      let r = await run(tools.bas, args, input, tools.sdk);
      log.push(...r.said); messages.push(...understand(r.said));
      const next = r.files['obj/next'];
      if (r.status !== 0 || !next) { if (!messages.some(m => m.kind === 'error')) fail(tr('{0} failed ({1})', 'V32BASIC', r.status)); return result; }
      const then = text(next).split('\n').slice(0, -1);
      then.splice(then.indexOf('--rom-xml') + 2, 0, '--rom-xml-ext', ...hints);
      delete r.files['obj/next'];
      log.push('v32cc ' + then.join(' '));
      r = await run(tools.cc, then, r.files, tools.sdk);
      log.push(...r.said); messages.push(...understand(r.said));
      if (r.status !== 0) { if (!messages.some(m => m.kind === 'error')) fail(tr('{0} failed ({1})', 'v32cc', r.status)); return result; }
      made = r.files; assembly = `obj/${base}.asm`;
    } else if (c.length) {
      if (kind('asm').length) log.push(tr('(C project: the .asm files are not built by themselves)'));
      if (options.stock && chosen.stock === undefined) log.push(tr('(the build file here calls the stock compiler, so this is compiled in its dialect: see Options)'));
      const units = options.stock ? c.slice(0, 1) : c.filter(f => !c.some(g => g !== f && new RegExp('^[ \\t]*#[ \\t]*include[ \\t]*"[^"]*' + nameOf(f).replace(/[.+]/g, '\\$&') + '"', 'm').test(text(files[g]))));    // one that another includes is part of it; and the stock compiler takes one file
      const linked = options.stock ? [] : compiled, left = [...(options.stock ? compiled : []), ...indexes.map(l => l.f)];
      if (left.length) log.push(tr('({0}: not used. The stock dialect has no objects and libraries, and the libraries of v32c need its option)', left.join(', ')));
      const args = [...(options.stock ? ['--stock-mode'] : []), ...(options.hosted ? ['--hosted'] : []), ...bios, '-g', '-Wall', ...headerFolders(files).flatMap(d => ['-I', d]), ...hints, ...free(options.cc), ...units, ...linked, '-o', `obj/${base}.asm`,
                    '--rom-xml', `obj/${base}.xml`, '--rom-xml-ext', '--no-build-scripts'];
      log.push('v32cc ' + args.join(' '));
      const r = await run(tools.cc, args, input, tools.sdk);
      log.push(...r.said); messages.push(...understand(r.said));
      if (r.status !== 0) { if (!messages.some(m => m.kind === 'error')) fail(tr('{0} failed ({1})', 'v32cc', r.status)); return result; }
      made = r.files; assembly = `obj/${base}.asm`;
    } else if (byLua) {
      const included = f => lua.some(g => g !== f && extension(g) === 'lua' && new RegExp('^[ \\t]*--#include[ \\t]+"[^"]*' + nameOf(f).replace(/[.+]/g, '\\$&') + '"', 'm').test(text(files[g])));
      const top = lua.filter(f => !included(f)).sort((a, b) => main(a) - main(b) || (a < b ? -1 : 1));
      if (top.length > 1 && main(top[0]) === 3) throw new Wrong(tr('which file is the program? Call it main.lua, or --#include the others ({0})', top.join(', ')));
      const args = [...bios, '-g', '--no-build-scripts', '--xml-preserve-paths', ...free(options.lua), top[0], '-o', `obj/${base}.asm`];
      log.push('v32lua ' + args.join(' '));
      const r = await run(tools.lua, args, input, tools.sdk);
      log.push(...r.said.filter(l => l)); messages.push(...understand(r.said, top[0]));
      if (r.status !== 0) { if (!messages.some(m => m.kind === 'error')) fail(tr('{0} failed ({1})', 'v32lua', r.status)); return result; }
      made = r.files; assembly = `obj/${base}.asm`;
    } else {
      const a = kind('asm');
      if (!a.length) throw new Wrong(tr('nothing to build: the project has no .c, .cpp, .cs, .bas, .lua or .asm file'));
      assembly = a.length === 1 ? a[0] : a.find(f => f === options.main) || a.find(f => /^main\.asm$/i.test(nameOf(f))) || a.find(f => stem(nameOf(f)) === base);
      if (!assembly) throw new Wrong(tr('several .asm files: call the one to build main.asm'));
    }
    let checked = null, beside = [];                    // an assembly project that is optimized: what v32as made of it as it is written
    if (optimize && language === 'asm') {               // v32opt knows no macros and conditions: it gets the text after v32as's preprocessor, each line marked with where it is from
      const pre = `obj/${base}.pre.asm`, go = async args => { log.push('v32as ' + args.join(' ')); const r = await run(tools.as, args, made, tools.sdk); log.push(...r.said); messages.push(...understand(r.said)); return r; };
      checked = await go(['-g', ...bios, ...words(options.as), assembly, '-o', `obj/${base}.vbin`, `--rom-xml=obj/${base}.xml`, '--no-build-scripts']);
      if (checked.status !== 0 || !checked.files[`obj/${base}.vbin`]) { if (!messages.some(m => m.kind === 'error')) fail(tr('{0} failed ({1})', 'v32as', checked.status)); return result; }
      const had = messages.length, r = await go(['-E', '--keep-locals', ...bios, ...words(options.as), assembly, '-o', pre]);
      messages.length = had;                             // the same warnings again
      if (r.status !== 0 || !r.files[pre]) { fail(tr('{0} failed ({1})', 'v32as', r.status)); return result; }
      made = { ...checked.files, [`obj/${base}.asm`]: sourceMarks(text(r.files[pre])) };
      beside = [...new Set([...text(r.files[pre]).matchAll(/^# \d+ "(.*)\/[^\/"]*"/gm)].map(m => m[1]))].flatMap(d => ['-I', d]);      // a data file is looked for beside the source that names it, and the text is in obj/ now
      delete made[`obj/${base}.vbin`]; assembly = `obj/${base}.asm`;
    }
    if (optimize) {
      const plain = `obj/${base}.unopt.asm`, said = [];
      made = { ...made, [plain]: made[assembly] };
      let args = [optimize, ...words(options.opt), plain, '-o', assembly], r;
      for (;;) {
        log.push('v32opt ' + args.join(' '));
        delete made['obj/next'];
        r = await run(tools.opt, args, { [plain]: made[plain] }, {});
        log.push(...r.said.filter(l => l)); said.push(...r.said);
        if (r.status !== 0 || !r.files['obj/next']) break;
        args = text(r.files['obj/next']).split('\n').slice(0, -1);         // it starts itself again without the hints that did not hold
      }
      if (r.status !== 0 || !r.files[assembly]) { fail(tr('{0} failed ({1})', 'v32opt', r.status)); return result; }
      made = { ...made, [assembly]: r.files[assembly] };
      for (const f in made) if (f.startsWith(assembly + '.')) delete made[f];                // v32cc's line tables, of the text before; v32as makes them anew from the ;@src marks
    }
    const args = ['-g', ...bios, ...words(options.as), ...beside, assembly, '-o', `obj/${base}.vbin`, ...(made !== input ? [] : [`--rom-xml=obj/${base}.xml`]), '--no-build-scripts'];
    log.push('v32as ' + args.join(' '));
    const r = await run(tools.as, args, made, tools.sdk);
    log.push(...r.said); messages.push(...understand(r.said).filter(m => !checked || m.kind === 'error'));        // the warnings came the first time
    if (r.status !== 0 || !r.files[`obj/${base}.vbin`]) { if (!messages.some(m => m.kind === 'error')) fail(tr('{0} failed ({1})', 'v32as', r.status)); return result; }
    // v32lua names the definition after the source and puts it in the project's folder, with the paths as they were written
    const at = own ? own.f : byLua || byCxx ? Object.keys(made).find(f => extension(f) === 'xml' && !files[f] && !/Opt\.xml$/.test(f) && /<rom-definition/.test(text(made[f]))) : `obj/${base}.xml`;
    made = r.files; xml = own ? own.x : at && made[at] && text(made[at]);
    const there = { ...made, ...files };                 // with what the compilers made themselves (the waves of a .tone file, PICO-8 and TIC-80 art)

    result.assembly = assembly.startsWith('obj/') ? made[assembly] : null;
    const def = xml ? definition(xml) : { title: name, version: '1.0', textures: [], sounds: [] }, folder = own || byLua || byCxx ? (at || '').replace(/[^/]*$/, '') : '';
    const recipes = conversions(files);
    const converted = [];
    const resources = async (list, kinds, ready, make, what) => {
      const out = [];
      for (const path of list) {
        const f = find(there, path, folder, kinds, recipes, several => {
          const t = tr('{0} {1}: {2} are all called that; {3} is used. Give the path in the definition (for example {4}), or convert them in a Make.bat, Make.sh or Makefile', what, path, several.join(', '), several[0], stem(several[several.length - 1]) + '.' + ready);
          log.push(t); messages.push({ file: at || '', line: 0, col: 0, kind: 'warning', text: t });
        });
        if (!f) throw new Wrong(tr('{0} {1} is not in the project, nor a file it could be made from: the ROM definition names it, and no Make.bat, Make.sh or Makefile here says which file is converted into it', what, path));
        try { out.push(extension(f) === ready ? there[f] : await make(there[f], tools, decodeAudio, f)); } catch (e) { throw new Wrong(`${f}: ${e.message || e}`, f); }
        if (products && extension(f) !== ready) converted.push([`obj/${stem(clean(path)).replace(/^obj\//, '')}.${ready}`, out[out.length - 1]]);
        else if (products) converted.push([null, out[out.length - 1]]);
      }
      return out;
    };
    const textures = await resources(def.textures, ['vtex', 'png', 'jpg', 'jpeg', 'gif', 'bmp', 'webp', 'tga', 'tif', 'tiff', 'pcx', 'ppm', 'pgm', 'pbm', 'xpm', 'ico'], 'vtex', texture, tr('texture')), sounds = await resources(def.sounds, ['vsnd', 'wav', 'ogg', 'mp3', 'flac', 'aiff', 'aif', 'opus', 'm4a', 'mp4', 'aac', 'wma', 'au', 'voc'], 'vsnd', sound, tr('sound'));
    result.rom = pack(def, made[`obj/${base}.vbin`], textures, sounds);
    if (products) {                                     // as views of the cartridge, so that nothing is sent to the page twice
      let at = 128 + made[`obj/${base}.vbin`].length;
      result.products[`obj/${base}.vbin`] = result.rom.subarray(128, at);
      for (const [f, data] of converted) { if (f) result.products[f] = result.rom.subarray(at, at + data.length); at += data.length; }
      for (const f in result.products) { const m = /^obj\/[^/]+\/([^/]+\.vmap)$/.exec(f), other = m && result.products['obj/' + m[1]]; if (other && same(other, result.products[f])) delete result.products[f]; }
      result.products[base + '.v32'] = result.rom; result.bios = def.bios;
    }
    result.title = def.title; result.base = base; result.words = made[`obj/${base}.vbin`].length / 4 - 3;
    for (const f in made) if (/^obj\/.*\.(debug|vars|sym)$/.test(f)) result.debug[nameOf(f)] = made[f];
    result.ok = true;
    log.push(tr('{0}.v32: {1} words of program, {2}, {3}, {4} KB, in {5} s', base, result.words, many(textures.length, '{0} texture', '{0} textures'), many(sounds.length, '{0} sound', '{0} sounds'), Math.ceil(result.rom.length / 1024), ((Date.now() - started) / 1000).toFixed(1)));
  } catch (e) { fail(e.message || String(e), e.file); if (!(e instanceof Wrong)) console.error(e); }
  return result;
}
// The cartridge compressed by v32pack (v32sim's docs/PACKED-ROM.md): how is { pack: 'lossless', 'qoa' or 'vorbis', packq: Vorbis's quality, packfrom: only sounds of at least so many
// seconds, packleast: decibels that QOA must reach }, as in Options. -> { rom, said } or { error, said }
const PACK = { packq: [4, -1, 10], packfrom: [5, 0, 600], packleast: [20, 0, 90] };      // as v32pack has them, and what makes sense
const packNumber = (how, k) => { const [usual, lo, hi] = PACK[k], n = parseFloat(how[k]); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : usual; };
function packArguments(how) {
  const lossy = how.pack === 'qoa' || how.pack === 'vorbis';
  return ['pack', ...(how.pack === 'vorbis' ? [`--lossy=vorbis:${packNumber(how, 'packq')}`] : how.pack === 'qoa' ? ['--lossy=qoa', `--least=${packNumber(how, 'packleast')}`] : []), ...(lossy ? [`--from=${packNumber(how, 'packfrom')}`] : [])];
}
async function compress(rom, how, tools, name = 'game') {
  if (!tools.pack) return { error: tr('this IDE was made without {0}', 'v32pack'), said: [] };
  const args = [...packArguments(how), name + '.v32', name + '.v32z'], r = await runTool(tools.pack, args, { [name + '.v32']: rom }, {}), out = r.files[name + '.v32z'], said = ['v32pack ' + args.join(' '), ...r.said];
  return r.status === 0 && out ? { rom: out, said } : { error: r.said.filter(l => /^v32pack:/.test(l)).pop() || tr('{0} failed ({1})', 'v32pack', r.status), said };
}
// The languages there are tools for, of a list that begins with the ones a visitor most likely wants
const TITLES = { c: 'C', cpp: 'C++', cs: 'C#', bas: 'BASIC', lua: 'Lua', asm: '' };
const title = l => l === 'asm' ? tr('assembly') : TITLES[l];
const offered = tools => Object.keys(TITLES).filter(l => l === 'asm' || (l === 'lua' ? tools.lua : tools.cc && tools[{ c: 'cc', cpp: 'cxx', cs: 'cs', bas: 'bas' }[l]]));
return { clean, build, compress, PACK, packNumber, LEVELS, title, offered, png, texture, sound, maps, layers, definition, pack, extension, nameOf, stem, soundKind, convert, forStock, forV32c, sources };
})();
if (typeof module !== 'undefined') module.exports = V32BUILD;
