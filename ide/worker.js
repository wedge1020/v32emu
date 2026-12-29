// The IDE's worker: build.js and the tools, away from the page so that it stays responsive. V32IDE_TOOLS (gzip, base64) comes
// from tools/ide.py. Messages in: { id, build: project } or { id, headers: true }; out: { id, result } or { id, audio } to ask the page
const unpack = async s => new Uint8Array(await new Response(new Blob([Uint8Array.from(atob(s), c => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
let tools, waiting = {};
const ready = (async () => {
  const module = async s => WebAssembly.compile(await unpack(s));
  // tools/ide.py puts in what `make ide` was asked for, and a function for each tool: V32IDE_MAKE
  const names = Object.keys(V32IDE_MAKE), [snd, pack, ...modules] = await Promise.all([module(V32IDE_TOOLS.sound), unpack(V32IDE_TOOLS.sdk), ...names.map(n => module(V32IDE_TOOLS[n]))]);
  const sdk = {}, list = JSON.parse(new TextDecoder().decode(pack.subarray(4, 4 + new DataView(pack.buffer).getUint32(0, true))));
  let at = 4 + new DataView(pack.buffer).getUint32(0, true);
  for (const [name, size] of list) { sdk[name] = pack.subarray(at, at + size); at += size; }
  const tool = (make, m) => o => make({ ...o, instantiateWasm: (imports, done) => { WebAssembly.instantiate(m, imports).then(x => done(x, m)); return {}; } });
  let audio;
  // MEDIAtoVIRCON is a file of its own, which the page fetches when the first file needs it
  let media; const ask = () => new Promise((ok, no) => { const id = Math.random(); waiting[id] = { ok, no }; postMessage({ audio: id, media: true }); });
  tools = { media: () => media = media || ask().then(async m => { importScripts(URL.createObjectURL(new Blob([m.js], { type: 'text/javascript' }))); return tool(V32MEDIA, await module(m.wasm)); }), audio: () => audio = audio || V32AUDIO.make(tool(V32SOUND, snd)), ...Object.fromEntries(names.map((n, i) => [n, tool(V32IDE_MAKE[n], modules[i])])), sdk };
})();
const decodeAudio = data => new Promise((ok, no) => { const id = Math.random(); waiting[id] = { ok, no }; postMessage({ audio: id, data }); });
// C#: what the console's library and the usual classes offer, from the library's own source
function csharp(read) {
  const out = 'abstract as base bool break case catch char class const continue default delegate do else enum extern false finally float for foreach get if in int interface is long new null object out override params private protected public readonly ref return set static string struct switch this throw true try uint using value var virtual void while yield'.split(' ').map(label => ({ label, type: 'keyword' }));
  for (const file of ['Vircon32.cs', 'System.cs', 'Collections.cs']) {
    let type = '', info = '';
    for (const l of read(file).split('\n')) {
      let m;
      if (m = /^\s*\/\/\/ ?(.*)/.exec(l)) { info += (info && ' ') + m[1]; continue; }
      if (m = /^    public (?:static |sealed |abstract |partial )*(class|struct|enum|interface) (\w+)/.exec(l)) {
        type = m[2]; out.push({ label: type, type: 'class', info: info || file });
        const e = /\{(.*)\}/.exec(l); if (m[1] === 'enum' && e) for (const v of e[1].split(',')) out.push({ label: type + '.' + v.replace(/=.*/, '').trim(), type: 'constant' });
      } else if (type && (m = /^        (?:\[[^\]]*\] ?)?public (static |const )(?:static |extern |readonly )*([\w<>\[\], ]+?) (\w+)\s*(\([^)]*\))?/.exec(l))) out.push({ label: `${type}.${m[3]}`, detail: (m[4] || '') + ' ' + m[2], info, type: m[4] ? 'function' : 'constant' });
      info = '';
    }
  }
  return out;
}
// C++: the console's headers for it, by their qualified names. BASIC: the words of the language, from the translator's own table
function cplusplus(sdk) {
  const out = 'auto bool break case catch char class const continue default delete do double else enum explicit extern false float for friend goto if inline int long namespace new nullptr operator private protected public return short signed sizeof static struct switch template this true typedef union unsigned using virtual void while'.split(' ').map(label => ({ label, type: 'keyword' }));
  for (const p in sdk) if (/^cxx\/v32\/\w+\.hpp$/.test(p)) {
    const from = '<' + p.slice(4) + '>', t = new TextDecoder().decode(sdk[p]).replace(/\/\*[^]*?\*\/|\/\/.*/g, ''), space = (/^namespace (\w+)/m.exec(t) || [])[1];
    if (!space) continue;
    for (const m of t.matchAll(/^    (?:(class|struct|enum) (\w+)\s*(?=[{:\n])|(?:static |inline )*([\w:]+[ *&]+)(\w+)\(([^)]*)\)\s*\{?)/gm)) if (m[2] || m[4]) out.push(m[2] ? { label: m[2], type: 'class', info: from + ' ' + space + '::' + m[2] } : { label: m[4], detail: `(${m[5].trim().replace(/\s+/g, ' ')}) ${m[3].trim()}`, info: from + ' ' + space + '::' + m[4], type: 'function' });
  }
  return out;
}
onmessage = async e => {
  const m = e.data;
  if (m.lang) V32LANG.use(m.lang);
  if (m.audio) { const w = waiting[m.audio]; delete waiting[m.audio]; m.error ? w.no(new Error(m.error)) : w.ok(m); return; }
  try {
    await ready;
    if (m.pack) { const r = await V32BUILD.compress(m.pack.rom, m.pack.how, tools, m.pack.name); return postMessage({ id: m.id, result: r }, r.rom ? [r.rom.buffer] : []); }
    if (m.convert) { const b = await V32BUILD.convert(tools, m.convert, m.name, m.to); return postMessage({ id: m.id, result: b }); }
    if (m.headers) {                                    // for completion: what the console's own headers declare
      const out = [], words = f => tools.sdk[f] ? JSON.parse(new TextDecoder().decode(tools.sdk[f])) : [];
      for (const p in tools.sdk) if (/^include\/vircon32\/\w+\.h$/.test(p)) {
        const t = new TextDecoder().decode(tools.sdk[p]).replace(/\/\*[^]*?\*\/|\/\/.*/g, ''), from = p.replace(/.*\//, '');
        for (const f of t.matchAll(/^((?:int|float|void|bool|\w+)\*?)\s+(\w+)\(([^)]*)\)/gm)) out.push({ label: f[2], detail: `(${f[3].trim().replace(/\s+/g, ' ')}) ${f[1]}`, info: from, type: 'function' });
        for (const f of t.matchAll(/^\s*#define\s+(\w+)\s+\S/gm)) out.push({ label: f[1], info: from, type: 'constant' });
      }
      return postMessage({ id: m.id, result: { c: out, lua: words('lua/words.json'), cxx: tools.cxx ? cplusplus(tools.sdk) : [], bas: words('basic/words.json'), cs: tools.cs ? csharp(n => new TextDecoder().decode(tools.sdk['cs/' + n])) : [] } });
    }
    const r = await V32BUILD.build(m.build, tools, decodeAudio);
    postMessage({ id: m.id, result: r }, r.rom ? [r.rom.buffer] : []);
  } catch (err) { postMessage({ id: m.id, result: { ok: false, error: String(err.message || err), log: [V32LANG.tr('The builder stopped: {0}', err)], messages: [], debug: {} } }); }
};
