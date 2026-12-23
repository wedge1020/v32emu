// The IDE's builder: a project (files by path) to a cartridge, with v32cc and v32as compiled to WebAssembly. No page in here:
// it runs in the IDE's worker (worker.js) and, for the tests, in Node (tests/ide.js).
//
//   build({ name, files: { 'main.c': Uint8Array, ... }, options: { cc: '', as: '', lua: '', cs: '', stock: false, hosted: false } }, tools, decodeAudio)
//     -> { ok, log, messages: [{ file, line, col, kind, text }], rom, debug: { name: Uint8Array }, words, title }
//   tools: { cc: () => instance, as: () => instance, lua: () => instance, cs: () => instance, audio: () => V32AUDIO's object, media: () => MEDIAtoVIRCON, or null, sdk: { path: Uint8Array } }, the instances fresh ones each time
const V32BUILD = (() => {
const text = b => new TextDecoder().decode(b), bytes = s => new TextEncoder().encode(s);
const nameOf = p => p.replace(/^.*\//, ''), stem = p => p.replace(/\.[^./]*$/, ''), extension = p => (/\.([^./]*)$/.exec(p) || ['', ''])[1].toLowerCase();
class Wrong extends Error { constructor(text, file) { super(text); this.file = file; } }

// ---- running a tool: main() on files in memory ----
function run(tool, args, files, sdk) {
  const said = [];
  return tool({ print: t => said.push(t), printErr: t => said.push(t) }).then(M => {
    const put = (path, data) => { M.FS.mkdirTree(path.replace(/\/[^/]*$/, '') || '/'); M.FS.writeFile(path, data); };
    for (const p in sdk) put('/sdk/' + p, sdk[p]);
    M.FS.mkdirTree('/p/obj');
    for (const p in files) put('/p/' + p, files[p]);
    M.FS.chdir('/p');
    let status;
    try { status = M.callMain(args); } catch (e) { if (e && e.name === 'ExitStatus') status = e.status; else { status = 99; said.push(args[0] + ' stopped: ' + e); } }
    const out = {};
    const walk = d => { for (const n of M.FS.readdir(d)) if (n !== '.' && n !== '..') { const p = d + '/' + n; if (M.FS.isDir(M.FS.stat(p).mode)) walk(p); else out[p.slice(3)] = M.FS.readFile(p); } };
    walk('/p');
    return { status, said, files: out };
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
  if (data.length < 33 || v.getUint32(0) !== 0x89504E47) throw new Wrong('not a PNG picture');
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
  if (w > 1024 || h > 1024) throw new Wrong(`the picture is ${w} x ${h}: a texture has at most 1024 x 1024 pixels`);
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
  if (status !== 0) throw new Wrong((/error: (.*)/.exec(said.join('\n')) || [0, 'MEDIAtoVIRCON cannot read it'])[1].replace(`"${from}"`, 'the file'));
  return new Uint8Array(M.FS.readFile('/out.' + to));
}

// other pictures with it, or else the way the browser reads them
async function drawn(data) {
  let b; try { b = await createImageBitmap(new Blob([data]), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); } catch (e) { throw new Wrong('neither the IDE nor this browser can read the picture. Save it as PNG'); }
  if (b.width > 1024 || b.height > 1024) throw new Wrong(`the picture is ${b.width} x ${b.height}: a texture has at most 1024 x 1024 pixels`);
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
  if (data.length && text(data.subarray(0, 40)).startsWith('version https://git-lfs')) throw new Wrong('this is not the sound but a note from Git LFS that stands for it. Get the real file first (git lfs pull)');
  const r = tools.audio ? (await tools.audio()).decode(data) : { error: '' };
  if (!r.error && r.samples) return container('V32-VSND', [r.samples.length / 2], new Uint8Array(r.samples.buffer));
  if (r.error) throw new Wrong(r.error);
  if (!data.length) throw new Wrong('the file is empty');
  const made = await convert(tools, data, name, 'vsnd');
  if (made) return made;
  if (!decodeAudio) throw new Wrong('a kind of sound file that is not known here');
  const heard = await decodeAudio(data).catch(() => { throw new Wrong(`${soundKind(data)}: neither the IDE nor this browser can read it. Save it as WAV, FLAC, Ogg Vorbis or MP3`); });
  const { left, right } = heard, out = new DataView(new ArrayBuffer(left.length * 4));
  const word = x => Math.max(-32768, Math.min(32767, Math.round(x * 32768)));
  for (let i = 0; i < left.length; i++) { out.setInt16(4 * i, word(left[i]), true); out.setInt16(4 * i + 2, word(right[i]), true); }
  return container('V32-VSND', [left.length], new Uint8Array(out.buffer));
}

// ---- the ROM definition and packrom ----
function definition(xml) {
  const plain = s => s.replace(/&(lt|gt|quot|apos|amp|#x?[0-9a-f]+);/gi, (m, e) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' }[e] || String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1))));
  const tags = [...xml.replace(/<!--[^]*?-->/g, '').matchAll(/<(\w[\w-]*)([^>]*?)\/?>/g)].map(m => ({ name: m[1], a: Object.fromEntries([...m[2].matchAll(/([\w-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)].map(a => [a[1], plain(a[3] === undefined ? a[4] : a[3])])) }));
  const rom = tags.find(t => t.name === 'rom'), binary = tags.find(t => t.name === 'binary');
  if (!tags.some(t => t.name === 'rom-definition') || !rom || !binary) throw new Wrong('not a ROM definition: it needs <rom-definition> with <rom> and <binary>');
  const paths = n => tags.filter(t => t.name === n).map(t => t.a.path || '');
  return { title: rom.a.title || '', bios: /^bios$/i.test(rom.a.type), version: rom.a.version || '1.0', binary: binary.a.path, textures: paths('texture'), sounds: paths('sound') };
}
function pack(def, vbin, textures, sounds) {
  const title = bytes(def.title), version = def.version.split('.').map(Number);
  if (title.length > 63) throw new Wrong('the title has more than 63 characters');
  if (def.bios && (textures.length !== 1 || sounds.length !== 1)) throw new Wrong('a BIOS has exactly one texture and one sound');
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

// ---- Tiled maps, as tiled2vircon does them: each layer to obj/LAYER.vmap ----
function maps(tmx) {
  const x = text(tmx), first = +(/<tileset[^>]*\bfirstgid="(\d+)"/.exec(x) || [0, 1])[1], out = {};
  for (const m of x.matchAll(/<layer([^>]*)>([^]*?)<\/layer>/g)) {
    const layer = /\bname="([^"]*)"/.exec(m[1])[1], d = /<data([^>]*)>([^]*?)<\/data>/.exec(m[2]);
    if (!d || !/encoding="csv"/.test(d[1])) throw new Wrong(`layer ${layer}: in Tiled, set the map's tile layer format to CSV`);
    const v = d[2].split(',').map(t => Math.max(first, parseInt(t, 10) || 0) - first), b = new DataView(new ArrayBuffer(v.length * 4));
    v.forEach((t, i) => b.setUint32(4 * i, t, true));
    out[`obj/${layer}.vmap`] = new Uint8Array(b.buffer);
  }
  return out;
}

// a path in a definition or a #texture line -> the project's file: as written, else the picture or sound it is made from,
// else the same name in another folder (definitions often name obj/ship.vtex for gfx/ship.png)
function find(files, path, folder, kinds) {
  const clean = p => { const out = []; for (const s of p.split(/[\\/]+/)) if (s === '..') out.pop(); else if (s && s !== '.') out.push(s); return out.join('/'); };
  const all = Object.keys(files), is = p => all.find(f => f.toLowerCase() === p.toLowerCase());
  for (const p of [clean(folder + '/' + path), clean(path)]) for (const e of ['', ...kinds]) { const f = is(e ? stem(p) + '.' + e : p); if (f) return f; }
  const want = stem(clean(path)).toLowerCase().split('/'), same = f => { const p = stem(f).toLowerCase().split('/'); let n = 0; while (n < p.length && p[p.length - 1 - n] === want[want.length - 1 - n]) n++; return n; };
  return all.filter(f => kinds.includes(extension(f)) && same(f)).sort((a, b) => same(b) - same(a))[0];     // of several, the one whose folders fit best
}

async function build({ name, files, options = {} }, tools, decodeAudio) {
  const log = [], messages = [], started = Date.now();
  const fail = (t, file) => { log.push(t); messages.push({ file: file || '', line: 0, col: 0, kind: 'error', text: t }); };
  const result = { ok: false, log, messages, debug: {} };
  const words = s => (s || '').match(/"[^"]*"|\S+/g)?.map(w => w.replace(/^"(.*)"$/, '$1')) || [];
  try {
    const all = Object.keys(files).filter(f => !/^obj\//.test(f)), kind = e => all.filter(f => extension(f) === e).sort();
    const given = kind('xml').map(f => ({ f, x: text(files[f]) })).filter(d => /<rom-definition/.test(d.x));
    const own = given.find(d => stem(nameOf(d.f)) === name) || given[0], cs = kind('cs'), c = cs.length ? [] : kind('c'), binary = own && stem(nameOf(definition(own.x).binary)).toLowerCase(),
      main = f => { const s = stem(nameOf(f)).toLowerCase(); return s === binary ? 0 : s === 'main' ? 1 : s === name.toLowerCase() ? 2 : 3; };
    c.sort((a, b) => main(a) - main(b) || (a < b ? -1 : 1));
    const base = own ? stem(nameOf(definition(own.x).binary)) : name, input = Object.fromEntries(Object.keys(files).map(f => [f, files[f]]));
    const layers = {};
    for (const f of kind('tmx')) try {
      for (const [m, data] of Object.entries(maps(files[f]))) {
        if (layers[m]) log.push(`(${layers[m].f} and ${f} both have the layer ${nameOf(stem(m))}: the second is used)`);
        layers[m] = { f, data };
      }
    } catch (e) { throw new Wrong(`${f}: ${e.message}`, f); }
    for (const m in layers) if (!files[m]) input[m] = layers[m].data;
    const bios = own && definition(own.x).bios ? ['-b'] : [];
    let made = input, xml = null, assembly;
    const lua = [...kind('lua'), ...kind('p8'), ...kind('tic')], byLua = !cs.length && !c.length && lua.length > 0;
    if (cs.length) {
      cs.sort((a, b) => main(a) - main(b) || (a < b ? -1 : 1));
      const more = words(options.cs), plain = more.filter(o => !/^-O[1-3s]?$/.test(o));
      if (plain.length < more.length) log.push('(there is no v32opt here: built without ' + more.filter(o => !plain.includes(o)).join(' ') + ')');
      const args = ['-g', '--no-build-scripts', '--keep-c', ...plain, ...cs, '-o', `obj/${base}.asm`, `--rom-xml=obj/${base}.xml`];
      log.push('v32cs ' + args.join(' '));
      let r = await run(tools.cs, args, input, tools.sdk);
      log.push(...r.said); messages.push(...understand(r.said));
      const next = r.files['obj/next'];                              // see ide/handover.c
      if (r.status !== 0 || !next) { if (!messages.some(m => m.kind === 'error')) fail(`v32cs failed (${r.status})`); return result; }
      const then = text(next).split('\n').slice(0, -1);
      delete r.files['obj/next'];
      log.push('v32cc ' + then.join(' '));
      r = await run(tools.cc, then, r.files, tools.sdk);
      log.push(...r.said); messages.push(...understand(r.said));
      if (r.status !== 0) { if (!messages.some(m => m.kind === 'error')) fail(`v32cc failed (${r.status})`); return result; }
      made = r.files; assembly = `obj/${base}.asm`;
    } else if (c.length) {
      if (kind('asm').length) log.push('(C project: the .asm files are not built by themselves)');
      const units = options.stock ? c.slice(0, 1) : c.filter(f => !c.some(g => g !== f && new RegExp('^[ \\t]*#[ \\t]*include[ \\t]*"[^"]*' + nameOf(f).replace(/[.+]/g, '\\$&') + '"', 'm').test(text(files[g]))));    // one that another includes is part of it; and the stock compiler takes one file
      const args = [...(options.stock ? ['--stock-mode'] : []), ...(options.hosted ? ['--hosted'] : []), ...bios, '-g', '-Wall', ...words(options.cc), ...units, '-o', `obj/${base}.asm`,
                    '--rom-xml', `obj/${base}.xml`, '--rom-xml-ext', '--no-build-scripts'];
      log.push('v32cc ' + args.join(' '));
      const r = await run(tools.cc, args, input, tools.sdk);
      log.push(...r.said); messages.push(...understand(r.said));
      if (r.status !== 0) { if (!messages.some(m => m.kind === 'error')) fail(`v32cc failed (${r.status})`); return result; }
      made = r.files; assembly = `obj/${base}.asm`;
    } else if (byLua) {
      const included = f => lua.some(g => g !== f && extension(g) === 'lua' && new RegExp('^[ \\t]*--#include[ \\t]+"[^"]*' + nameOf(f).replace(/[.+]/g, '\\$&') + '"', 'm').test(text(files[g])));
      const top = lua.filter(f => !included(f)).sort((a, b) => main(a) - main(b) || (a < b ? -1 : 1));
      if (top.length > 1 && main(top[0]) === 3) throw new Wrong(`which file is the program? Call it main.lua, or --#include the others (${top.join(', ')})`);
      const args = [...bios, '-g', '--no-build-scripts', '--xml-preserve-paths', ...words(options.lua), top[0], '-o', `obj/${base}.asm`];
      log.push('v32lua ' + args.join(' '));
      const r = await run(tools.lua, args, input, tools.sdk);
      log.push(...r.said.filter(l => l)); messages.push(...understand(r.said, top[0]));
      if (r.status !== 0) { if (!messages.some(m => m.kind === 'error')) fail(`v32lua failed (${r.status})`); return result; }
      made = r.files; assembly = `obj/${base}.asm`;
    } else {
      const a = kind('asm');
      if (!a.length) throw new Wrong('nothing to build: the project has no .c, .cs, .lua or .asm file');
      assembly = a.length === 1 ? a[0] : a.find(f => /^main\.asm$/i.test(nameOf(f))) || a.find(f => stem(nameOf(f)) === base);
      if (!assembly) throw new Wrong('several .asm files: call the one to build main.asm');
    }
    const args = ['-g', ...bios, ...words(options.as), assembly, '-o', `obj/${base}.vbin`, ...(made !== input ? [] : [`--rom-xml=obj/${base}.xml`]), '--no-build-scripts'];
    log.push('v32as ' + args.join(' '));
    const r = await run(tools.as, args, made, tools.sdk);
    log.push(...r.said); messages.push(...understand(r.said));
    if (r.status !== 0 || !r.files[`obj/${base}.vbin`]) { if (!messages.some(m => m.kind === 'error')) fail(`v32as failed (${r.status})`); return result; }
    // v32lua names the definition after the source and puts it in the project's folder, with the paths as they were written
    const at = own ? own.f : byLua ? Object.keys(made).find(f => extension(f) === 'xml' && !files[f] && !/Opt\.xml$/.test(f) && /<rom-definition/.test(text(made[f]))) : `obj/${base}.xml`;
    made = r.files; xml = own ? own.x : at && made[at] && text(made[at]);
    const there = { ...made, ...files };                 // with what the compilers made themselves (the waves of a .tone file, PICO-8 and TIC-80 art)

    result.assembly = assembly.startsWith('obj/') ? made[assembly] : null;
    const def = xml ? definition(xml) : { title: name, version: '1.0', textures: [], sounds: [] }, folder = own || byLua ? (at || '').replace(/[^/]*$/, '') : '';
    const resources = async (list, kinds, ready, make, what) => {
      const out = [];
      for (const path of list) {
        const f = find(there, path, folder, kinds);
        if (!f) throw new Wrong(`${what} ${path} is not in the project`);
        try { out.push(extension(f) === ready ? there[f] : await make(there[f], tools, decodeAudio, f)); } catch (e) { throw new Wrong(`${f}: ${e.message || e}`, f); }
      }
      return out;
    };
    const textures = await resources(def.textures, ['vtex', 'png', 'jpg', 'jpeg', 'gif', 'bmp', 'webp', 'tga', 'tif', 'tiff', 'pcx', 'ppm', 'pgm', 'pbm', 'xpm', 'ico'], 'vtex', texture, 'texture'), sounds = await resources(def.sounds, ['vsnd', 'wav', 'ogg', 'mp3', 'flac', 'aiff', 'aif', 'opus', 'm4a', 'mp4', 'aac', 'wma', 'au', 'voc'], 'vsnd', sound, 'sound');
    result.rom = pack(def, made[`obj/${base}.vbin`], textures, sounds);
    result.title = def.title; result.base = base; result.words = made[`obj/${base}.vbin`].length / 4 - 3;
    for (const f in made) if (/^obj\/.*\.(debug|vars|sym)$/.test(f)) result.debug[nameOf(f)] = made[f];
    result.ok = true;
    log.push(`${base}.v32: ${result.words} words of program, ${textures.length} texture${textures.length === 1 ? '' : 's'}, ${sounds.length} sound${sounds.length === 1 ? '' : 's'}, ${Math.ceil(result.rom.length / 1024)} KB, in ${((Date.now() - started) / 1000).toFixed(1)} s`);
  } catch (e) { fail(e.message || String(e), e.file); if (!(e instanceof Wrong)) console.error(e); }
  return result;
}
return { build, png, texture, sound, maps, definition, pack, extension, nameOf, stem, soundKind, convert };
})();
if (typeof module !== 'undefined') module.exports = V32BUILD;
