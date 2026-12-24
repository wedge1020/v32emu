#!/usr/bin/env node
// v32build.js PROJECT_FOLDER: a project folder to NAME.v32, with the IDE's builder. V32EMU: the v32emu tree.
const fs = require('fs'), path = require('path');
const emu = process.env.V32EMU || '../v32emu';
const V32BUILD = require(path.resolve(emu, 'ide/build.js'));
const tools = require(path.resolve(emu, 'ide/node-tools.js')).load(path.resolve(emu, 'build/ide'));

function read(dir, to = '', out = {}) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (/^(\.|obj$|bin$|build$|node_modules$)/.test(e.name)) continue;
    const at = path.join(dir, e.name);
    if (e.isDirectory()) read(at, to + e.name + '/', out);
    else if (!/\.v32$/i.test(e.name)) out[to + e.name] = new Uint8Array(fs.readFileSync(at));
  }
  return out;
}

(async () => {
  const folder = path.resolve(process.argv[2] || '.'), name = path.basename(folder);
  const r = await V32BUILD.build({ name, files: read(folder) }, tools);
  for (const line of r.log) console.log(line);
  if (!r.ok) process.exit(1);
  fs.mkdirSync(path.join(folder, 'obj'), { recursive: true });
  fs.writeFileSync(path.join(folder, r.base + '.v32'), r.rom);
  for (const f in r.debug) fs.writeFileSync(path.join(folder, 'obj', f), r.debug[f]);
})();
