// The IDE's worker: build.js and the tools, away from the page so that it stays responsive. V32IDE_TOOLS (gzip, base64) comes
// from tools/ide.py. Messages in: { id, build: project } or { id, headers: true }; out: { id, result } or { id, audio } to ask the page
const unpack = async s => new Uint8Array(await new Response(new Blob([Uint8Array.from(atob(s), c => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
let tools, waiting = {};
const ready = (async () => {
  const module = async s => WebAssembly.compile(await unpack(s));
  const [cc, as, lua, pack] = await Promise.all([module(V32IDE_TOOLS.cc), module(V32IDE_TOOLS.as), module(V32IDE_TOOLS.lua), unpack(V32IDE_TOOLS.sdk)]);
  const sdk = {}, list = JSON.parse(new TextDecoder().decode(pack.subarray(4, 4 + new DataView(pack.buffer).getUint32(0, true))));
  let at = 4 + new DataView(pack.buffer).getUint32(0, true);
  for (const [name, size] of list) { sdk[name] = pack.subarray(at, at + size); at += size; }
  const tool = (make, m) => o => make({ ...o, instantiateWasm: (imports, done) => { WebAssembly.instantiate(m, imports).then(x => done(x, m)); return {}; } });
  tools = { cc: tool(V32CC, cc), as: tool(V32AS, as), lua: tool(V32LUA, lua), sdk };
})();
const decodeAudio = data => new Promise((ok, no) => { const id = Math.random(); waiting[id] = { ok, no }; postMessage({ audio: id, data }); });
onmessage = async e => {
  const m = e.data;
  if (m.audio) { const w = waiting[m.audio]; delete waiting[m.audio]; m.error ? w.no(new Error(m.error)) : w.ok(m); return; }
  try {
    await ready;
    if (m.headers) {                                    // for completion: what the console's own headers declare
      const out = [];
      for (const p in tools.sdk) if (/^include\/vircon32\/\w+\.h$/.test(p)) {
        const t = new TextDecoder().decode(tools.sdk[p]).replace(/\/\*[^]*?\*\/|\/\/.*/g, ''), from = p.replace(/.*\//, '');
        for (const f of t.matchAll(/^((?:int|float|void|bool|\w+)\*?)\s+(\w+)\(([^)]*)\)/gm)) out.push({ label: f[2], detail: `(${f[3].trim().replace(/\s+/g, ' ')}) ${f[1]}`, info: from, type: 'function' });
        for (const f of t.matchAll(/^\s*#define\s+(\w+)\s+\S/gm)) out.push({ label: f[1], info: from, type: 'constant' });
      }
      return postMessage({ id: m.id, result: { c: out, lua: JSON.parse(new TextDecoder().decode(tools.sdk['lua/words.json'])) } });
    }
    const r = await V32BUILD.build(m.build, tools, decodeAudio);
    postMessage({ id: m.id, result: r }, r.rom ? [r.rom.buffer] : []);
  } catch (err) { postMessage({ id: m.id, result: { ok: false, log: ['The builder stopped: ' + err], messages: [], debug: {} } }); }
};
