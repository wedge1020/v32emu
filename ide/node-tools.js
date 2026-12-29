// the IDE's tools in Node, for the tests: load(FOLDER) as build.js wants them. FOLDER has v32cc.js, v32as.js, v32lua.js, v32csharp.js, v32cxx.js, v32basic.js, v32opt.js, v32pack.js (those there are), v32sound.js and sdk/ (make ide)
const fs = require('fs'), path = require('path');
exports.load = dir => {
  dir = path.resolve(dir);
  const sdk = {}, walk = (d, to) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) e.isDirectory() ? walk(path.join(d, e.name), to + e.name + '/') : sdk[to + e.name] = new Uint8Array(fs.readFileSync(path.join(d, e.name))); };
  walk(path.join(dir, 'sdk'), '');
  const tool = n => {
    if (!fs.existsSync(path.join(dir, n + '.js'))) return undefined;
    const make = require(path.join(dir, n + '.js')), module = new WebAssembly.Module(fs.readFileSync(path.join(dir, n + '.wasm')));
    return o => make({ ...o, instantiateWasm: (imports, ready) => { const x = new WebAssembly.Instance(module, imports); ready(x, module); return x.exports; } });
  };
  return { cc: tool('v32cc'), as: tool('v32as'), lua: tool('v32lua'), cs: tool('v32csharp'), cxx: tool('v32cxx'), bas: tool('v32basic'), opt: tool('v32opt'), pack: tool('v32pack'), sdk, media: fs.existsSync(path.join(dir, 'v32media.js')) ? async () => tool('v32media') : null, audio: () => require('./audio.js').make(tool('v32sound')) };
};
