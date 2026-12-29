// The IDE's page: projects, files, building, and the emulator beside the editor. See docs/IDE.md.
//
//   <div data-v32ide></div>
//   <script src="https://server/v32emu/ide.js"></script>        embed.js is loaded from the same folder
//
// Projects live in this browser (IndexedDB), each folder of pages with its own drawer, as embed.js does with memory cards; or, in browsers
// that can, in a folder of the visitor's own disk. data-local: v32emu itself serves the page (v32emu --ide), and every project is a folder; see local.js.
// data-server: projects are folders on the web server; see store.js. LOCAL is either of the two, STORE only the second.
(() => {
const here = document.currentScript, box = document.querySelector('[data-v32ide]') || document.body.appendChild(document.createElement('div')), set = { ...box.dataset };
const drawer = 'storage' in set ? set.storage : location.pathname.replace(/[^/]*$/, '');
const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const { tr, many } = V32LANG; V32LANG.choose(set.lang);

// ---- what this page allows: attributes of the <div>, see docs/IDE.md, "What a page can decide". They make a page simpler, not secure ----
// "a,b": only these; "-a,-b": all but these
const some = (list, all) => { if (list === undefined) return all; const l = list.split(',').map(s => s.trim()).filter(Boolean); return l.length && l.every(s => s[0] === '-') ? all.filter(x => !l.includes('-' + x)) : all.filter(x => l.includes(x)); };
const wrongs = [], settings = key => { try { const o = JSON.parse(set[key] || '{}'); for (const k in o) if (o[k] === 'true' || o[k] === 'false') o[k] = o[k] === 'true'; return o; } catch (e) { wrongs.push(`data-${key}: ${e.message}`); return {}; } };
const LANGUAGES = some(set.languages, ['c', 'cpp', 'cs', 'bas', 'lua', 'asm']).filter(l => V32IDE_HAS.includes(l)), HAS_OPT = V32IDE_HAS.includes('opt'), HAS_PACK = V32IDE_HAS.includes('pack');
if (set.languages && set.languages[0] !== '-') { const order = set.languages.split(',').map(s => s.trim()); LANGUAGES.sort((a, b) => order.indexOf(a) - order.indexOf(b)); }
const ACTIONS = ['projects', 'new', 'import', 'folder', 'export', 'options', 'get', 'build', 'add', 'rename', 'delete', 'wide', 'log', 'read', 'about'], may = Object.fromEntries(some(set.actions, ACTIONS).map(a => [a, true]));
const OPTIONS = ['name', 'delete', 'stock', 'hosted', 'v32c', 'optimize', 'cc', 'cxx', 'bas', 'lua', 'cs', 'as', 'opt', 'pack', 'vi', 'products'], shown = some(set.options, OPTIONS), FIXED = settings('fixed'), DEFAULTS = settings('defaults');
const server = 'local' in set ? '' : set.server ?? (location.protocol === 'file:' ? '' : V32IDE_SERVER), STORE = server ? V32STORE.make(tr, server, (set.serverFolder || '').replace(/^\/+|\/+$/g, '')) : null, LOCAL = 'local' in set ? V32LOCAL.make(tr) : STORE; let localIs = {};
if (LOCAL && shown.includes('name')) shown.splice(shown.indexOf('name'), 1);      // a project is called as its folder is
const PART = k => V32IDE_PARTS.includes(k);              // what `make ide` was asked to put in
const EDITORS = some(set.editors, ['pixels', 'tiles', 'tone', 'wave']).filter(PART);
const LOCKED = (set.readonly || '').split(',').map(s => s.trim()).filter(Boolean).map(p => new RegExp('^' + p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i')), locked = f => LOCKED.some(r => r.test(f));
const kindOf = f => ({ c: 'c', cpp: 'cpp', cc: 'cpp', cxx: 'cpp', cs: 'cs', bas: 'bas', bi: 'bas', lua: 'lua', p8: 'lua', tic: 'lua', asm: 'asm' })[extension(f)];
const barred = f => { const k = kindOf(f); return !!k && !LANGUAGES.includes(k); };
const titles = () => LANGUAGES.map(V32BUILD.title).join(', ');

const { extension, nameOf, stem } = V32BUILD, bytes = s => new TextEncoder().encode(s), text = b => new TextDecoder().decode(b);
const textual = /^(c|h|cs|cpp|cc|cxx|hpp|hh|hxx|bas|bi|asm|inc|p8|regions|xml|txt|md|tone|csv|tmx|tsx|json|lua|py|sh|bat|mk|meta)$/, opaque = /^(png|jpe?g|gif|bmp|webp|tga|tiff?|pcx|p[pgb]m|xpm|ico|wav|ogg|mp3|flac|aiff?|opus|m4a|aac|wma|au|voc|vtex|vsnd|vmap|tic|zip)$/;
const isText = f => textual.test(extension(f)) || /^(makefile|readme|license)$/i.test(nameOf(f)) || !opaque.test(extension(f)) && !!files[f] && looksText(files[f]);
const looksText = d => {                               // a file of the project's own kind, level.lev perhaps: is it something to read?
  const some = d.subarray(0, 4000); if (some.some(b => b < 32 && b !== 9 && b !== 10 && b !== 13 || b === 127)) return false;
  try { new TextDecoder('utf-8', { fatal: true }).decode(some.length < d.length ? some.subarray(0, some.lastIndexOf(10) + 1) : some); return some.length === d.length || some.includes(10); } catch (e) { return false; }
};
const usable = p => p.replace(/\\/g, '/').split('/').filter(s => s && s !== '.' && s !== '..').join('/').replace(/[\0-\x1f:*?"<>|]/g, '_');

const style = document.createElement('style'); style.textContent = V32IDE_CSS; document.head.append(style);
box.classList.add('v32ide');
box.innerHTML = `
<header>
  <button data-id="read" aria-pressed="false" title="${tr('The tutorials, beside your program')}">${tr('Tutorials')}</button>
  <select data-id="projects" aria-label="${tr('Project')}"></select>
  <button data-id="manage" title="${tr('All your projects: delete those that are done with')}">${tr('Projects…')}</button>
  <button data-id="new" title="${tr('A new project')}">${tr('New…')}</button>
  <button data-id="import" title="${tr('Files of this computer: sources, pictures, sounds, MIDI; or a .zip with a project')}">${tr('Import…')}</button>
  <button data-id="folder" title="${tr('Work on a folder of this computer: files are read from it and saved to it')}" hidden>${tr('Open folder…')}</button>
  <button data-id="zip" title="${tr('The whole project as a .zip')}">${tr('Export')}</button>
  <button data-id="options" title="${tr('How it is built; rename or delete the project')}">${tr('Options…')}</button>
  <span class="gap"></span>
  <span data-id="saved" class="dim" role="status"></span>
  <button data-id="rom" title="${tr('The built cartridge, as a file')}" disabled>${tr('Get .v32')}</button>
  <button data-id="romz" title="${tr('The built cartridge, compressed by v32pack as Options say. v32emu and v32sim play it; other emulators need the .v32')}" disabled hidden>${tr('Get .v32z')}</button>
  <button data-id="build" title="Ctrl+B">${tr('Build')}</button>
  <button data-id="run" class="main" title="${tr('Ctrl+Enter: build it, and run it with your breakpoints')}">${tr('Run')}</button>
  <button data-id="window" title="${tr('Ctrl+Shift+Enter: build it, and run it in v32emu’s own window, with your controllers and memory cards')}" hidden>${tr('Run in window')}</button>
  <select data-id="language" ${set.lang ? 'hidden' : ''} title="${tr('Language')}" aria-label="${tr('Language')}">${V32LANG.options()}</select>
</header>
<main>
  <section class="read" data-id="reader" hidden></section>
  <aside>
    <div class="title">${tr('Files')} <button data-id="add" title="${tr('A new file')}" aria-label="${tr('New file')}">+</button></div>
    <ul data-id="files"></ul>
    <button class="about" data-id="about" title="${tr('The versions of the IDE and of the tools in it')}">v32emu ${esc(V32IDE_VERSIONS.v32emu || '')}</button>
  </aside>
  <section class="edit">
    <div class="name"><span data-id="file"></span><span class="gap"></span><button data-id="wide" aria-pressed="false" title="${tr('More room here: the emulator is put away until Run')}">${tr('Wide')}</button><button data-id="keep" title="${tr('Save this file on your computer')}" hidden>${tr('Save a copy')}</button><button data-id="rename" title="${tr('Rename or move this file')}">${tr('Rename')}</button><button data-id="remove" title="${tr('Delete this file')}">${tr('Delete')}</button></div>
    <div class="editor" data-id="editor"></div>
    <div class="view" data-id="view" hidden></div>
    <div class="bytes" data-id="bytes" hidden></div>
    <div class="art" data-id="art" hidden></div>
  </section>
  <section class="machine" data-id="machine"></section>
  <section class="output"><div class="title"><span data-id="result">${tr('Output')}</span></div><ol data-id="messages"></ol><pre data-id="log" tabindex="0" aria-label="${tr('Build output')}"></pre></section>
</main>
<input type="file" data-id="pick" multiple hidden>
<input type="file" data-id="pickfolder" webkitdirectory hidden>
<dialog data-id="ask"><form method="dialog"></form></dialog>`;
if (!may.projects) box.querySelector('[data-id=projects]').hidden = true;
if (!may.projects || !may.options || !shown.includes('delete')) box.querySelector('[data-id=manage]').hidden = true;
for (const [a, id] of [['new', 'new'], ['import', 'import'], ['export', 'zip'], ['options', 'options'], ['get', 'rom'], ['build', 'build'], ['add', 'add'], ['wide', 'wide'], ['log', 'log'], ['read', 'read'], ['about', 'about']]) if (!may[a] || a === 'read' && !PART('reader')) box.querySelector(`[data-id=${id}]`).hidden = true;
const parts = Object.fromEntries([...box.querySelectorAll('[data-id]')].map(e => [e.dataset.id, e]));      // the emulator, added later, has ids of its own
const $ = id => parts[id], on = (id, f) => { $(id).onclick = f; };
{ // the borders between the files, the editor, the output and the emulator
  const main = box.querySelector('main'), files = main.querySelector('aside'), output = main.querySelector('.output'), wideNow = () => box.classList.contains('wide');
  const width = e => e.getBoundingClientRect().width, common = { on: main }, read = $('reader'), reading = () => read.hidden ? 0 : width(read), key = k => read.hidden ? k : k + '-reading';
  const borders = [
    V32PANES.border({ pane: read, className: 'split-read', label: tr('Width of the tutorials'), at: () => ({ ...common, key: 'read', down: false, sign: 1, lo: 200, hi: main.clientWidth - 240 - width(files) - (wideNow() ? 0 : width($('machine'))), name: '--read' }) }),
    V32PANES.border({ pane: files, className: 'split-files', label: tr('Width of the files'), at: () => ({ ...common, key: key('files'), down: false, sign: 1, lo: 80, hi: main.clientWidth - 240 - reading() - (wideNow() ? 0 : width($('machine'))), name: '--files' }) }),
    V32PANES.border({ pane: $('machine'), className: 'split-machine', label: tr('Width of the emulator'), at: () => ({ ...common, key: key('machine'), down: false, sign: -1, lo: 200, hi: main.clientWidth - 240 - reading() - width(files), name: '--machine' }) }),
    V32PANES.border({ pane: output, className: 'split-output', label: tr('Height of the output'), at: () => ({ ...common, key: 'output', down: true, sign: -1, lo: 37, hi: main.clientHeight - 160, name: '--output' }) })];
  main.append(...borders);
  const place = () => { if (main.clientWidth) for (const b of borders) if (b.offsetParent) b.place(); };
  new ResizeObserver(place).observe(main);
  borders[0].hidden = true;
  box.addEventListener('v32reading', () => { borders[0].hidden = read.hidden; place(); });
}

// ---- what is kept: files by [drawer, project, path], projects by [drawer, name] ----
let db;
const open = () => new Promise((ok, no) => { const r = indexedDB.open('v32ide', 1); r.onupgradeneeded = () => { r.result.createObjectStore('files'); r.result.createObjectStore('projects'); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const store = (name, mode, f) => new Promise((ok, no) => { const t = db.transaction(name, mode), r = f(t.objectStore(name)); t.oncomplete = () => ok(r && r.result); t.onerror = t.onabort = () => no(t.error); });
const range = (...k) => IDBKeyRange.bound(k, [...k, []]);
const kept = {
  projects: async () => (await store('projects', 'readonly', s => s.getAllKeys(range(drawer)))).map(k => k[1]),
  project: n => store('projects', 'readonly', s => s.get([drawer, n])),
  keep: (n, v) => store('projects', 'readwrite', s => s.put(v, [drawer, n])),
  async files(n) { const [k, v] = await Promise.all([store('files', 'readonly', s => s.getAllKeys(range(drawer, n))), store('files', 'readonly', s => s.getAll(range(drawer, n)))]); return Object.fromEntries(k.map((x, i) => [x[2], v[i]])); },
  put: (n, f, data) => store('files', 'readwrite', s => s.put(data, [drawer, n, f])),
  drop: (n, f) => store('files', 'readwrite', s => s.delete(f === undefined ? range(drawer, n) : [drawer, n, f])),
  forget: n => store('projects', 'readwrite', s => s.delete([drawer, n]))
};
if (LOCAL) {
  const at = n => ({ local: true, name: n, queryPermission: async () => 'granted' });      // in place of a folder that the browser gives
  let places = {};
  Object.assign(kept, {
    async projects() { const l = await LOCAL.projects(); if (STORE) return l; places = Object.fromEntries(l); return l.map(p => p[0]); },
    project: async n => ({ ...await LOCAL.about(n), folder: at(n) }),
    keep: (n, v) => { const { folder: _, ...rest } = v; return LOCAL.about(n, rest); },
    files: async () => ({}),
    put: (n, f, data) => LOCAL.put(n, f, data, 'any'),
    drop: async (n, f) => { if (f !== undefined) await LOCAL.drop(n, f); },
    forget: n => LOCAL.forget(n),
    place: n => places[n] || ''
  });
}

// ---- dialogs: ask('title', html, 'OK') -> the form's values, or null ----
function ask(title, inside, yes = 'OK', danger) {
  const d = $('ask'), form = d.querySelector('form');
  form.innerHTML = `<h2>${esc(title)}</h2>${inside}<div class="buttons"><button value="no" formnovalidate>${tr('Cancel')}</button><button value="yes" class="${danger ? 'danger' : 'main'}">${yes}</button></div>`;
  const last = form.querySelector('[value=yes]');
  form.onkeydown = e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); last.click(); } };
  d.returnValue = 'no'; d.showModal();
  const first = form.querySelector('input:not([type=radio]), select'); if (first) { first.focus(); if (first.select) first.select(); }
  return new Promise(done => { d.onclose = () => done(d.returnValue === 'yes' ? Object.fromEntries(new FormData(form)) : null); });
}
const tell = (title, t) => { const d = $('ask'), form = d.querySelector('form'); form.innerHTML = `<h2>${esc(title)}</h2><p>${esc(t)}</p><div class="buttons"><button class="main">OK</button></div>`; d.showModal(); };

// ---- the project that is open ----
let name = '', files = {}, about = {}, file = null, product = null, folder = null, times = {}, dirty = new Set(), timer = 0, editor, builds = 0;
const breaks = () => about.breaks || (about.breaks = {});
const remember = () => kept.keep(name, about);
function changed() {                                   // the editor's file: kept half a second after the last key, on a server a second and a half
  if (!asText) return;
  files[file] = bytes(editor.text()); dirty.add(file); $('saved').textContent = tr('saving…');
  clearTimeout(timer); timer = setTimeout(save, STORE ? 1500 : 500);
}
// One after the other: a second one that overtook the first would find the file changed, by the first. `saving`: on their way, or waiting for an answer
let queue = Promise.resolve(), asked = false; const saving = new Set(), touched = p => dirty.has(p) || saving.has(p);
const save = () => { clearTimeout(timer); return queue = queue.then(saveNow); };
async function saveNow() {
  const list = [...dirty]; dirty.clear(); for (const f of list) saving.add(f); asked = false;
  try {
    for (const f of list) if (files[f]) { if (folder) await toDisk(f); else await kept.put(name, f, files[f]); }
    if (list.length && about.example && !about.edited) { about.edited = true; remember(); }
    $('saved').textContent = list.length ? tr('saved') : '';
  } catch (e) { for (const f of list) dirty.add(f); asked = !!e.asked; $('saved').textContent = tr('could not save: {0}', e.message || e); } finally { saving.clear(); }
}
if (STORE) setInterval(() => { if (dirty.size && !asked && !document.hidden && !$('ask').open) save(); }, 10000);      // what the server did not take: again
addEventListener('visibilitychange', () => { if (document.hidden) save(); });
addEventListener('beforeunload', e => { if (dirty.size) { save(); e.preventDefault(); } });

// ---- a folder of the visitor's disk (Chrome, Edge) ----
// Any file may be one that the program is built from (level.lev), so all are read but what a build makes and what is no use here
const skip = /^(\.|node_modules$|obj$|bin$|build$)/, useless = /~$|\.(v32z?|z32|exe|dll|so|dylib|o|obj|zip|7z|rar|gz|tar|psd|xcf|blend|mov|avi|mkv|webm|pdf)$/i, TOO_MUCH = 64 << 20;
const MOST_FILES = 5000, MOST_BYTES = 512 << 20;
async function readFolder(dir, to = '', out = {}) {
  if (dir.local) {
    const l = (await LOCAL.list(dir.name)).filter(([p, size]) => !useless.test(p) && size <= TOO_MUCH), all = l.reduce((s, f) => s + f[1], 0);
    if (l.length > MOST_FILES || all > MOST_BYTES) throw new Error(tr('{0} files, {1} MB: too much for one project. Choose the folder of the program itself', l.length, Math.round(all / (1 << 20))));
    await several(l, async ([p, , time]) => { out[p] = files[p] && times[p] === time ? files[p] : await LOCAL.get(dir.name, p); times[p] = time; });
    return out;
  }
  for await (const h of dir.values()) {
    if (skip.test(h.name)) continue;
    if (h.kind === 'directory') { await readFolder(h, to + h.name + '/', out); continue; }
    if (useless.test(h.name)) continue;
    const f = await h.getFile(), p = to + h.name;
    if (files[p] && times[p] === f.lastModified) { out[p] = files[p]; continue; }
    if (f.size > TOO_MUCH) continue;
    out[p] = new Uint8Array(await f.arrayBuffer()); times[p] = f.lastModified;
  }
  return out;
}
const several = async (list, f) => { let i = 0; await Promise.all(Array.from({ length: 4 }, async () => { while (i < list.length) await f(list[i++]); })); };      // four at a time
async function place(p, make) {
  let d = folder; const parts = p.split('/'), last = parts.pop();
  for (const s of parts) d = await d.getDirectoryHandle(s, { create: make });
  return [d, last];
}
const differs = p => STORE ? tr('{0} has changed on the server', p) : tr('{0} has changed on the disk', p);
async function toDisk(p) {
  if (folder.local) {
    const of = folder.name; let r = await LOCAL.put(of, p, files[p], times[p]);
    if (r.other !== undefined) {                       // another program has written it meanwhile
      if ($('ask').open) throw new Error(differs(p));
      const v = await ask(differs(p), `<p>${STORE ? tr('Another page, or a program on the server, has written it while you were changing it here.') : tr('Another program has written it while you were changing it here.')}</p><fieldset><label class="row"><input type="radio" name="which" value="mine" checked> ${tr('Keep what is here')}</label><label class="row"><input type="radio" name="which" value="theirs"> ${STORE ? tr('Take what is on the server') : tr('Take what is on the disk')}</label></fieldset>`, 'OK');
      if (!v) throw Object.assign(new Error(differs(p)), { asked: true });
      if (v.which === 'theirs') { dirty.delete(p); saving.delete(p); times[p] = null; if (folder && folder.name === of) await pull(); return; }
      r = await LOCAL.put(of, p, files[p], r.other);
      if (r.other !== undefined) throw new Error(differs(p));
    }
    if (folder && folder.name === of) times[p] = r.time;
    return;
  }
  const [d, n] = await place(p, true), h = await d.getFileHandle(n, { create: true }), w = await h.createWritable();
  await w.write(files[p]); await w.close();
  times[p] = (await h.getFile()).lastModified;
}
// Pictures, .tone files and recordings have editors of their own, which hand their changes over a moment later. One thing after the
// other, so that they reach the right file. asText: a .tone file is in the text editor for now
let audio = null, opened = null, asText = null, art = Promise.resolve();
const sounds = () => audio = audio || (async () => {
  const packed = Uint8Array.from(atob(V32IDE_SOUND), c => c.charCodeAt(0)), m = await WebAssembly.compile(await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const a = await V32AUDIO.make(o => V32SOUND({ ...o, instantiateWasm: (imports, done) => { WebAssembly.instantiate(m, imports).then(x => done(x, m)); return {}; } }));
  return { ...a, async decode(data, name) {                // for the sound editor: other kinds through MEDIAtoVIRCON
    const r = a.decode(data);
    if (r.error !== '' || !data.length || V32BUILD.soundKind(data) === 'a web page, not a sound' || text(data.subarray(0, 16)).startsWith('version https:')) return r;
    const b = await request({ convert: data, name, to: 'vsnd' });
    return b && b.length > 12 ? { samples: new Int16Array(b.slice(12).buffer), rate: 44100, kind: extension(name).toUpperCase(), from: { rate: 44100, channels: 2 } } : r;
  } };
})();
const instead = {};                                     // an .mp3 that was edited is saved as .wav: under a name that is still free
function nameFor(name) {
  if (!opened || name === opened.f || extension(opened.f) === 'wav' || extension(name) !== 'wav') return name;
  if (instead[opened.f]) return instead[opened.f];
  let n = name; for (let i = 2; files[n]; i++) n = `${stem(name)}-${i}.wav`;
  setTimeout(() => tell(tr('Saved as {0}', n), tr('{0} is unchanged. Where the program names it, write {1} to use the edited sound.', opened.f, n)));
  return instead[opened.f] = n;
}
const also = { audio: sounds, error: t => tell(tr('Not possible'), t), language: () => language(), changed: async (data, given) => { const name = nameFor(given), whole = typeof data === 'string' ? bytes(data) : await vircon.made(name, data), fresh = !files[name]; changedElsewhere(name, whole); editor.forget(name); if (fresh) listFiles(); } };
// The console's own files are edited as what they were made from, and written as what they are: pictures as PNG, sounds as WAV
const vircon = {
  pack(sign, words, data) { const b = new Uint8Array(8 + 4 * words.length + data.length), v = new DataView(b.buffer); b.set(bytes(sign)); words.forEach((w, i) => v.setUint32(8 + 4 * i, w, true)); b.set(data, 8 + 4 * words.length); return b; },
  picture(b) {                                          // null: not a whole texture
    const v = new DataView(b.buffer, b.byteOffset, b.length); if (b.length < 20 || text(b.subarray(0, 8)) !== 'V32-VTEX') return null;
    const width = v.getUint32(8, true), height = v.getUint32(12, true); return width && height && width <= 1024 && height <= 1024 && b.length >= 16 + 4 * width * height ? { width, height, data: b.slice(16, 16 + 4 * width * height) } : null;
  },
  samples(b) { const v = new DataView(b.buffer, b.byteOffset, b.length); if (b.length < 12 || text(b.subarray(0, 8)) !== 'V32-VSND') return null; const n = v.getUint32(8, true); return b.length >= 12 + 4 * n ? new Int16Array(b.slice(12, 12 + 4 * n).buffer) : null; },
  async made(name, data) {                              // what an editor hands over, as the file it is for
    if (/\.vtex$/i.test(name)) { const p = await V32BUILD.png(data); return this.pack('V32-VTEX', [p.width, p.height], p.data); }
    return /\.vsnd$/i.test(name) ? this.pack('V32-VSND', [(data.length - 44) / 4], data.subarray(44)) : data;
  },
  async png(f) { const p = /\.vtex$/i.test(f) && this.picture(files[f]); return p ? V32PIXELS.encode(p) : files[f]; },
  wav(f) { const s = /\.vsnd$/i.test(f) && this.samples(files[f]); return s ? V32AUDIO.wav(s) : files[f]; }
};
const studios = {
  pixels: { files: /\.(png|vtex)$/i, make: at => V32PIXELS.make(at, { ...also, regions: regionsChanged }), show: async (s, f) => s.show(f, await vircon.png(f), files[stem(f) + '.regions'] && text(files[stem(f) + '.regions'])) },
  tone: { files: /\.tone$/i, make: at => V32TONE.make(at, { ...also, wav: (data, name) => addFile(folderOf(opened.f) + name, data), edit: (name, line) => { showFile(name, true); editor.go(line || 1); } }), show: (s, f) => s.show(f, text(files[f])) },
  tiles: { files: /\.(tmx|vmap)$/i, make: at => V32TILES.make(at, { ...also, frame: frameOf, framed: (f, count, frame) => { const m = about.maps || (about.maps = {}); m[f] = { ...frame, count, said: widthSaid(f) }; remember(); }, files: () => files, stock: () => language() === 'c' && !!chosen().stock }), show: (s, f) => s.show(f, files[f]) },
  wave: { files: /\.(wav|vsnd|ogg|mp3|flac|aiff?|opus|m4a|aac|wma|au|voc)$/i, make: at => V32WAVE.make(at, also), show: (s, f) => s.show(f, vircon.wav(f)) }
};
// A .vmap does not say how wide it is, nor what its tiles look like: the line of the program that names it has the width; what was chosen in the editor is kept with the project
function widthSaid(f) {
  let near = 0; const last = p => nameOf(p.replace(/\\+/g, '/')).toLowerCase();
  for (const s in files) if (/\.(c|h|cpp|cc|cxx|hpp|hh|hxx|cs|lua|asm|inc|bas|bi)$/i.test(s))
    for (const m of text(files[s]).matchAll(/\btilemap\s+[\w$]+\s*,?\s*"([^"\n]+\.vmap)"\s*,?\s*(\d+)|\bembedded\s+int\s*\[\s*\d+\s*\]\s*\[\s*(\d+)\s*\]\s*\w+\s*=\s*"([^"\n]+\.vmap)"/gi)) {
      const p = m[1] || m[4], w = +(m[2] || m[3]); if (last(p) !== last(f)) continue;
      if (V32BUILD.clean(folderOf(s) + p).toLowerCase() === f.toLowerCase()) return w;
      near = near || w;
    }
  return near;
}
function frameOf(f, count) {
  const own = about.maps && about.maps[f], said = widthSaid(f), fits = w => w > 0 && count % w === 0;
  const frame = own ? { tw: own.tw, th: own.th, set: own.set } : {};
  if (own && own.count === count && own.said === said) return { ...frame, width: own.width };
  if (fits(said)) return { ...frame, width: said };
  if (own && fits(own.width)) return { ...frame, width: own.width };
  for (const t in files) if (/\.tmx$/i.test(t)) for (const [l] of text(files[t]).matchAll(/<layer\s[^>]*>/g)) {      // the map it was made of
    const a = k => (new RegExp(`\\s${k}="([^"]*)"`).exec(l) || [])[1], size = k => +(new RegExp(`<map\\s[^>]*\\s${k}="(\\d+)"`).exec(text(files[t])) || [])[1] || 16;
    if (a('name') === nameOf(stem(f)) && a('width') * a('height') === count) return { tw: size('tilewidth'), th: size('tileheight'), ...frame, width: +a('width') };
  }
  let width = count; for (let w = 1; w <= count; w++) if (fits(w) && Math.abs(w - Math.sqrt(count * 16 / 9)) < Math.abs(width - Math.sqrt(count * 16 / 9))) width = w;       // about as wide as a screen
  return { ...frame, width };
}
const folderOf = f => f.replace(/[^/]*$/, ''), studioOf = f => locked(f) || /\.vmap$/i.test(f) && !V32TMX.tilesIn(files[f]) ? undefined : EDITORS.find(k => studios[k].files.test(f));
const studio = k => { const s = studios[k]; if (!s.at) { s.at = $('art').appendChild(el(`<div class="studio" data-studio="${k}"></div>`)); s.it = s.make(s.at); } return s.it; };
const flushed = async () => { if (opened) await studio(opened.k).flush(); };
const show = f => art = art.then(async () => {
  await flushed();
  const k = f && studioOf(f);
  if (opened && opened.k !== k) studio(opened.k).hide();
  opened = f ? { f, k } : null;
  if (!f) return;
  studio(k); for (const n in studios) if (studios[n].at) studios[n].at.hidden = n !== k;
  await studios[k].show(studios[k].it, f);
}).catch(e => tell(f || tr('The editor'), e.message));
const settled = async () => { await art; await flushed(); };
function changedElsewhere(f, data) { files[f] = data; dirty.add(f); $('saved').textContent = tr('saving…'); clearTimeout(timer); timer = setTimeout(save, 200); }
const language = () => V32BUILD.sources(files, name).language || 'c';      // of the project: what generated code is written in
function regionsChanged(t, name) {                     // NAME.regions is what the editor reads; NAME_regions.h, .hpp, .cs, .bi, .lua or .inc is for the program
  const l = language(), s = stem(name), code = `${s}_regions.${{ c: 'h', cpp: 'hpp', bas: 'bi', cs: 'cs', lua: 'lua', asm: 'inc' }[l]}`, fresh = !files[s + '.regions'] || !files[code];
  // BASIC counts the sprites of all pictures together, so each picture's begin at a number of their own, which stays
  const numbers = f => [...text(files[f]).matchAll(/^CONST \w+ = (\d+)$/gm)].map(m => +m[1]), others = l === 'bas' ? Object.keys(files).filter(f => f !== code && /_regions\.bi$/.test(f)).flatMap(numbers) : [];
  const from = l !== 'bas' ? 0 : files[code] && numbers(code).length ? numbers(code)[0] : others.length ? (Math.max(...others) >> 8) + 1 << 8 : 0;
  changedElsewhere(s + '.regions', bytes(t)); changedElsewhere(code, bytes(V32PIXELS.code(V32PIXELS.parse(t), nameOf(s), l, from)));
  for (const f of [s + '.regions', code]) editor.forget(f);
  if (fresh) listFiles();
}

// The same for a folder that v32emu watches: it says when something has changed, perhaps while somebody types here. Only what really differs is touched
let pulling = Promise.resolve();
const pull = () => pulling = pulling.then(pullNow).catch(e => { $('saved').textContent = e.message; });
async function pullNow() {
  const of = folder; if (!of || !of.local) return;
  await settled();
  const l = (await LOCAL.list(of.name)).filter(([p, size]) => !useless.test(p) && size <= TOO_MUCH), there = new Set(l.map(f => f[0])), fresh = new Set();
  let other = false;
  await several(l.filter(([p, , time]) => times[p] !== time), async ([p, , time]) => {
    const was = files[p]; if (touched(p)) return;
    const data = await LOCAL.get(of.name, p);
    if (folder !== of || touched(p) || files[p] !== was) return;      // being changed here: saving will find out
    times[p] = time;
    if (was && was.length === data.length && was.every((b, i) => b === data[i])) return;
    if (!was) other = true;
    files[p] = data; fresh.add(p);
  });
  if (folder !== of) return;
  for (const p in files) if (!there.has(p) && times[p] && !touched(p)) { delete files[p]; delete times[p]; editor.forget(p); other = true; if (file === p) file = null; }
  for (const p of fresh) if (p !== file) editor.forget(p);
  if (other) listFiles();
  if (!file && !product) showFile(first()); else if (fresh.has(file) || opened && fresh.has(stem(file) + '.regions')) { if (asText) showFile(file, true); else if (opened) show(file); }
}
async function fromDisk() {                            // what another editor has changed in the meantime
  if (!folder) return;
  if (folder.local) { await settled(); await save(); return pull(); }
  await settled(); await save();
  const now = await readFolder(folder), before = files;
  files = now;
  if (file && !now[file]) { editor.forget(file); file = null; }
  if (Object.keys(now).join('\n') !== Object.keys(before).join('\n')) listFiles();
  if (file && opened && opened.f === file && now[file] !== before[file]) show(file);
  if (!file && !product) showFile(first()); else if (asText && text(now[file]) !== editor.text()) showFile(file, true);
}

// ---- opening ----
async function openProject(n) {
  await settled(); if (opened) studio(opened.k).hide(); opened = null; for (const f in instead) delete instead[f]; await save();
  about = await kept.project(n) || {}; name = n; folder = null; times = {}; files = {}; file = null; product = null; editor.forget(); last = null; $('rom').disabled = true; packButton();
  report(null);
  if (about.folder) {
    folder = about.folder;
    if (await folder.queryPermission({ mode: 'readwrite' }) !== 'granted') {
      const yes = await ask(tr('Open the folder again?'), `<p>${tr('The browser asks each time before this page may use “{0}”.', esc(folder.name))}</p>`, tr('Open'));
      if (!yes || await folder.requestPermission({ mode: 'readwrite' }) !== 'granted') { folder = null; await listProjects(); return tell(tr('Folder not open'), tr('Choose the project again to try once more.')); }
    }
    try { files = await readFolder(folder); } catch (e) { tell(tr('Cannot read the folder'), e.message); }
  } else files = await kept.files(n);
  try { localStorage.setItem('v32ide:' + drawer, n); } catch (e) {}
  if (LOCAL) LOCAL.watch(n, pull, (lost, why) => { $('saved').textContent = lost ? why : ''; $('saved').classList.toggle('lost', lost); if (!lost && dirty.size) save(); });
  await listProjects(); if (LOCAL) $('projects').title = STORE ? `${localIs.made}/${n}` : kept.place(n);
  listFiles(); showFile(files[about.file] ? about.file : first());
}
const first = () => { const l = Object.keys(files).sort(); return l.find(f => /^(main|program)\.(c|cs|cpp|bas|lua|asm)$/i.test(nameOf(f))) || l.find(f => /\.(c|cs|cpp|cc|cxx|bas|lua|p8|asm)$/i.test(f)) || l.find(isText) || l[0] || null; };
async function listProjects() {
  const l = await kept.projects(); $('projects').innerHTML = l.map(n => `<option>${esc(n)}</option>`).join(''); $('projects').value = name;
}
// Which part of a game a file is. The first three are always there where files can be made, each with a + of its own: they say what there can be
const picture = /^(png|jpe?g|gif|bmp|webp|tga|tiff?|pcx|p[pgb]m|xpm|ico|tmx|tsx|regions|vtex|vmap)$/, sound = /^(tone|midi?|wav|ogg|mp3|flac|aiff?|opus|m4a|aac|wma|au|voc|vsnd)$/;
const groupOf = f => {
  const x = extension(f);
  if (kindOf(f) || /^(h|hpp|hh|hxx|inc|v32o|v32a)$/.test(x)) return 'program';
  if (picture.test(x)) return 'graphics';
  if (sound.test(x)) return 'sound';
  return /^(xml|mk|bat|cmd|sh|py|md|txt|pdf|html?|yml|yaml)$/.test(x) || /^(makefile|readme|license|copying|authors|changes|changelog|cmakelists\.txt)$/i.test(nameOf(f)) ? 'project' : 'data';
};
const GROUPS = [['program', tr('Program')], ['graphics', tr('Graphics')], ['sound', tr('Sound')], ['data', tr('Data')], ['project', tr('Project files')]];
let closed = []; try { closed = JSON.parse(localStorage.getItem('v32ide-closed')) || []; } catch (e) {}
const made = f => /_regions\.(h|lua|inc|cs)$/.test(f) && files[f.replace(/_regions\.\w+$/, '.regions')];      // by the texture editor
function listFiles() {
  const l = Object.keys(files).sort((a, b) => a.includes('/') - b.includes('/') || (a < b ? -1 : 1)), can = { program: may.add, graphics: may.add && TYPES().some(t => t.group === 'graphics'), sound: may.add && TYPES().some(t => t.group === 'sound') };
  $('files').innerHTML = GROUPS.map(([g, title]) => {
    const of = l.filter(f => groupOf(f) === g), shut = closed.includes(g);
    return of.length || can[g] ? `<li class="group"><div class="head"><button data-group="${g}" aria-expanded="${!shut}">${title}${shut && of.length ? ` <span class="dim">${of.length}</span>` : ''}</button>${may.add ? `<button data-add="${g}" title="${tr('New file: {0}', title)}" aria-label="${tr('New file: {0}', title)}">+</button>` : ''}</div>
      <ul ${shut ? 'hidden' : ''}>${of.map(f => `<li><button data-file="${esc(f)}" title="${esc(f)}${made(f) ? '\n' + tr('Written by the texture editor') : ''}">${f.includes('/') ? `<span class="dim">${esc(f.replace(/[^/]*$/, ''))}</span>` : ''}${made(f) ? `<span class="dim">${esc(nameOf(f))}</span>` : esc(nameOf(f))}</button></li>`).join('')}</ul></li>` : '';
  }).join('') + (personal('products') ? listProducts() : '');
  mark();
}
// ---- what the last build made on its way to the cartridge: a group of its own below the files, if somebody wants to see it (Options). Nothing of it is kept ----
const BUILT = 'build:', products = () => personal('products') && last && last.products || {};
const PLACES = [/\.v32$/i, /\.vbin$/i, /\.asm$/i, /\.(c|h)$/i, /\.vtex$/i, /\.vsnd$/i, /\.vmap$/i, /\.xml$/i], placeOf = f => { const i = PLACES.findIndex(r => r.test(f)); return i < 0 ? PLACES.length : i; };
function listProducts() {
  const all = products(), l = Object.keys(all).sort((a, b) => placeOf(a) - placeOf(b) || (a < b ? -1 : 1)), shut = closed.includes('products');
  return `<li class="group"><div class="head"><button data-group="products" aria-expanded="${!shut}">${tr('Build products')}${shut && l.length ? ` <span class="dim">${l.length}</span>` : ''}</button></div>
    <ul ${shut ? 'hidden' : ''}>${l.length ? l.map(f => `<li><button data-product="${esc(f)}" title="${esc(f)}\n${tr('{0} KB', (all[f].length / 1024).toFixed(1))}">${f.includes('/') ? `<span class="dim">${esc(folderOf(f))}</span>` : ''}${esc(nameOf(f))}</button></li>`).join('') : `<li class="none dim">${last ? tr('The last build made none.') : tr('Build makes them.')}</li>`}</ul></li>`;
}
let viewer = null, wanted = null;
const say_packed = (f, data, r) => { $('file').title = r.error ? tr('This compressed cartridge cannot be read: {0}', r.error) : tr('Compressed cartridge: {0} KB in the file, {1} KB in the console, shown here', (data.length / 1024).toFixed(1), (r.rom.length / 1024).toFixed(1)); };
function showBytes(f, data, more) {                     // a file word by word: see bytes.js
  viewer = viewer || V32BYTES.make($('bytes'), { go: (f, line) => go(f, line), has: f => !!files[f] || Object.keys(files).some(x => same(x, f)) });
  $('view').hidden = true; $('bytes').hidden = false;
  if (!V32AUDIO.packed(data)) { wanted = null; return viewer.show(f, data, more); }
  wanted = data; viewer.hide();                          // a compressed cartridge: as it is in the console
  sounds().then(a => { const r = a.unpack(data); if (wanted !== data) return; wanted = null; viewer.show(f, r.rom || data, more); say_packed(f, data, r); }).catch(() => { if (wanted === data) viewer.show(f, data, more); });
}
function showProduct(f, line, col) {
  const data = products()[f]; if (!data) return false;
  if (closed.includes('products')) fold('products');
  if (file && dirty.has(file)) save();
  if (opened) show(null);
  file = null; asText = null; product = f; $('file').textContent = f; $('file').title = tr('Made by the build: it can be read and saved, not changed'); $('file').classList.add('locked');
  $('rename').hidden = $('remove').hidden = true; $('keep').hidden = !may.get; $('view').innerHTML = '';
  const reads = !/\.(v32|vbin|vtex|vsnd|vmap)$/i.test(f) && looksText(data); $('editor').hidden = !reads; $('art').hidden = $('bytes').hidden = true; $('view').hidden = reads; $('editor').classList.toggle('product', reads);
  if (reads) { editor.show(BUILT + f, text(data)); editor.lock(true); paint(); if (line) editor.go(line, col || 1); }
  else if (PART('bytes')) { const r = last.debug || {}, of = x => r[last.base + '.vbin.' + x] ? text(r[last.base + '.vbin.' + x]) : ''; showBytes(BUILT + f, data, /\.(v32|vbin)$/i.test(f) ? { sym: of('sym'), debug: of('debug'), bios: last.bios } : {}); }
  else $('view').append(el(`<p class="dim">${tr('{0} KB. There is nothing to show for this kind of file.', (data.length / 1024).toFixed(1))}</p>`));
  mark(); return true;
}
on('keep', () => { const d = products()[product]; if (d) download(nameOf(product), d); });
function mark() {
  for (const b of $('files').querySelectorAll('[data-file]')) {
    b.setAttribute('aria-current', b.dataset.file === file);
    const bad = last && last.messages.filter(m => m.file === b.dataset.file);
    b.className = bad && bad.some(m => m.kind === 'error') ? 'error' : bad && bad.length ? 'warning' : '';
  }
  for (const b of $('files').querySelectorAll('[data-product]')) b.setAttribute('aria-current', b.dataset.product === product);
}
function fold(g) {                                      // open or closed, whichever it is not
  closed = closed.includes(g) ? closed.filter(x => x !== g) : [...closed, g];
  try { localStorage.setItem('v32ide-closed', JSON.stringify(closed)); } catch (e) {}
  listFiles();
}
$('files').onclick = e => {
  const b = e.target.closest('button'), d = b && b.dataset; if (!b) return;
  if (d.file) showFile(d.file);
  else if (d.product) showProduct(d.product);
  else if (d.add) newFile(d.add);
  else if (d.group) {
    fold(d.group); $('files').querySelector(`[data-group=${d.group}]`).focus();
  }
};
function showFile(f, plain = false) {
  if (f && closed.includes(groupOf(f))) { fold(groupOf(f)); }
  if (file && isText(file) && dirty.has(file)) save();
  file = f; product = null; $('keep').hidden = $('bytes').hidden = true; $('editor').classList.remove('product'); $('file').textContent = f || ''; $('rename').hidden = !f || !may.rename || locked(f); $('remove').hidden = !f || !may.delete || locked(f); $('file').title = f && locked(f) ? tr('This file cannot be changed on this page') : ''; $('file').classList.toggle('locked', !!f && locked(f));
  const special = f && studioOf(f) && !(plain && isText(f)), readable = f && isText(f) && !special;
  asText = readable ? f : null;
  $('editor').hidden = !readable; $('art').hidden = !special; $('view').hidden = !!(readable || special);
  if (special) show(f); else if (opened) show(null);
  $('view').innerHTML = '';
  if (readable) { editor.show(f, text(files[f]), breaks()[f]); editor.lock(locked(f)); paint(); }
  else if (f && /\.(png|jpe?g|gif|bmp|webp)$/i.test(f)) { const i = new Image(), u = URL.createObjectURL(new Blob([files[f]])); i.alt = f; i.style.maxWidth = '100%'; i.onload = () => URL.revokeObjectURL(u); i.src = u; $('view').append(i, ...(/\.png$/i.test(f) ? [] : [el(`<p class="dim">${tr('The texture editor opens .png files. This one is built as it is.')}</p>`)])); }
  else if (f && /\.vtex$/i.test(f) && !special && vircon.picture(files[f])) { const p = vircon.picture(files[f]), c = el('<canvas></canvas>'); c.width = p.width; c.height = p.height; c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(p.data.buffer), p.width, p.height), 0, 0); c.style.cssText = 'max-width: 100%; image-rendering: pixelated'; $('view').append(c); }
  else if (f && /\.midi?$/i.test(f) && EDITORS.includes('tone')) {
    const p = el(`<p>${tr('A MIDI file. The music editor makes notes of it that a program can play, in a .tone file.')}</p>`), b = el(`<button class="main">${tr('Make music of it')}</button>`); $('view').append(p, ...(may.add ? [b] : []));
    b.onclick = () => midi(nameOf(f), files[f], folderOf(f));
  }
  else if (f && isCard(f) && !(personal('products') && PART('bytes'))) $('view').append(el(`<p class="dim">${esc(aboutCard(f))}</p>`));
  else if (f && !special && personal('products') && PART('bytes') && files[f].length) showBytes(f, files[f]);
  else if (f && !special) $('view').append(el(`<p class="dim">${tr('{0} KB. There is nothing to show for this kind of file.', (files[f].length / 1024).toFixed(1))}</p>`));
  else if (!f) $('view').append(el(`<p class="dim">${tr('This project has no files yet. + makes one: a program, a picture, a tile map, music, a sound. Files can be dropped here too.')}</p>`));
  if (f && about.file !== f) { about.file = f; remember(); }
  mark();
}
function paint() {                                     // build messages and the debugger's line in the file that is shown
  editor.messages(last ? last.messages.filter(m => m.file === (product || file)) : []);
  editor.here(stoppedAt && same(stoppedAt.file, file) ? stoppedAt.line : 0);
}
const same = (a, b) => nameOf(a || '').toLowerCase() === nameOf(b || '').toLowerCase();
const go = (f, line, col) => { const real = files[f] ? f : products()[f] ? null : Object.keys(files).find(x => same(x, f)); if (!real) return showProduct(f, line || 1, col); if (real !== asText) showFile(real, true); editor.go(line || 1, col || 1); return true; };

// ---- projects and files: new, import, export ----
async function create(n, what, more = {}) {
  n = usable(n).replace(/\//g, '-') || 'project';
  const taken = await kept.projects(); let free = n; for (let i = 2; taken.includes(free); i++) free = `${n}-${i}`;
  if (LOCAL) free = await LOCAL.fresh(n.replace(/^\.+/, '') || 'project');      // a new folder
  await kept.keep(free, { breaks: {}, ...more, options: { ...DEFAULTS, ...more.options } });
  for (const f in what) await kept.put(free, f, typeof what[f] === 'string' ? bytes(what[f]) : what[f]);
  await openProject(free);
}
// The beginnings a page offers: those of the languages it has, or data-templates="c,lab3.zip": some of them, and projects of its own beside the page
const beginnings = () => {
  const own = Object.keys(V32TEMPLATES).filter(k => LANGUAGES.includes(V32TEMPLATES[k].language || k) && (V32TEMPLATES[k].needs || []).every(PART)).sort((a, b) => LANGUAGES.indexOf(V32TEMPLATES[a].language || a) - LANGUAGES.indexOf(V32TEMPLATES[b].language || b));
  if (set.templates === undefined) return own;
  return set.templates.split(',').map(s => s.trim()).filter(s => /\.zip$/i.test(s) || own.includes(s));
};
const template = k => /\.zip$/i.test(k) ? { what: stem(nameOf(k)).replace(/_/g, ' '), files: async () => { const r = await fetch(k, { cache: 'no-cache' }); if (!r.ok) throw new Error(tr('{0} did not load', k)); return unzip(new Uint8Array(await r.arrayBuffer())); } } : V32TEMPLATES[k];
// data-server, the first time in a tab. A field for a password, so that the browser offers to remember it
const signIn = ({ name, user, wrong }) => ask(tr('Sign in to your projects'), `${wrong ? `<p class="wrong" role="alert">${esc(wrong)}</p>` : `<p>${tr('They are kept on the server. v32store key, on the server, shows your key.')}</p>`}
  ${name ? `<label>${tr('Your name on the server')} <input name="user" value="${esc(user)}" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>` : ''}<label>${tr('Key')} <input name="key" type="password" autocomplete="current-password" required></label>
  ${location.protocol === 'http:' && !/^(localhost|127\.|\[::1\])/.test(location.hostname) ? `<p class="dim">${tr('This page came without encryption (http): others in the network could read the key.')}</p>` : ''}`, tr('Sign in'));
on('new', async () => {
  const v = await ask(tr('New project'), `<label>${tr('Name')} <input name="name" value="game" required></label><fieldset><legend>${tr('Begin with')}</legend>${beginnings().map((k, i) => `<label class="row"><input type="radio" name="kind" value="${esc(k)}" ${i ? '' : 'checked'}> ${esc(template(k).what)}</label>`).join('')}<label class="row"><input type="radio" name="kind" value="" ${beginnings().length ? '' : 'checked'}> ${tr('Nothing')}</label></fieldset>`, tr('Create'));
  if (v) try { await create(v.name, v.kind ? await template(v.kind).files() : {}); } catch (e) { tell(tr('Not created'), e.message); }
});
$('projects').onchange = e => openProject(e.target.value);
const begin = async () => { const [k] = beginnings(); try { await create(k && /\.zip$/i.test(k) ? stem(nameOf(k)) : 'hello', k ? await template(k).files() : {}); } catch (e) { tell(tr('Not created'), e.message); await create('hello', {}); } };
// What + offers: the kinds of file, by group. ext: '' = whatever the name says; pick: from a file of this computer, of these kinds
const TYPES = () => {
  const now = files && Object.keys(files).length ? language() : LANGUAGES[0], languages = [...LANGUAGES].sort((a, b) => (b === now) - (a === now)), editor = k => EDITORS.includes(k);
  return [
    ...languages.flatMap(k => [{ group: 'program', ext: k, name: Object.keys(files).some(kindOf) ? 'more' : 'main', what: V32BUILD.title(k).replace(/^./, c => c.toUpperCase()) }, ...(k === 'c' || k === 'cpp' && !LANGUAGES.includes('c') ? [{ group: 'program', ext: 'h', name: 'more', what: tr('C header'), dim: tr('for #include') }] : [])]),
    ...(editor('pixels') ? [{ group: 'graphics', ext: 'png', name: 'picture', what: tr('Picture'), dim: tr('sprites, tiles, a background') }] : []),
    ...(editor('tiles') ? [{ group: 'graphics', ext: 'tmx', name: 'level', what: tr('Tile map'), dim: tr('a level made of tiles') }] : []),
    { group: 'graphics', id: 'pick-graphics', pick: '.png,.jpg,.jpeg,.gif,.bmp,.webp,.tmx,.tsx,.regions,.vtex,.vmap', what: tr('From a file…'), dim: 'PNG, VTEX, Tiled, VMAP' },
    ...(editor('tone') ? [{ group: 'sound', ext: 'tone', name: 'music', what: tr('Music and effects'), dim: tr('as notes, for V32SYNTH') }, { group: 'sound', id: 'pick-midi', pick: '.mid,.midi,audio/midi', what: tr('Music from a MIDI file…'), dim: '' }] : []),
    ...(editor('wave') ? [{ group: 'sound', ext: 'wav', name: 'sound', what: tr('Recording'), dim: tr('from the microphone') }] : []),
    { group: 'sound', id: 'pick-sound', pick: '.wav,.mp3,.ogg,.flac,.aiff,.aif,.opus,.m4a,.vsnd,audio/*', what: tr('From a sound file…'), dim: 'WAV, MP3, Ogg, FLAC, VSND' },
    { group: 'other', ext: 'txt', name: 'notes', what: tr('Text'), dim: '' },
    { group: 'other', ext: 'memc', name: 'game', what: tr('Memory card'), dim: tr('an empty one, for Run to start with') },
    { group: 'other', id: 'other', ext: '', name: '', what: tr('Other'), dim: tr('its name says what it is: level1.dat, Makefile') },
    { group: 'other', id: 'pick-any', pick: '', what: tr('From a file…'), dim: tr('of any kind') }
  ].map(t => ({ id: t.ext, ...t })).filter(t => !t.pick && t.pick !== '' || may.import);
};
const bare = /^(makefile|readme|license|copying)$/i;
const freeName = p => { let n = p; for (let i = 2; files[n]; i++) n = p.replace(/(\.[^./]*)?$/, x => `-${i}${x}`); return n; };
const usualFolder = x => { const c = {}; for (const f in files) if (extension(f) === x) c[folderOf(f)] = (c[folderOf(f)] || 0) + 1; return Object.keys(c).sort((a, b) => c[b] - c[a])[0] || ''; };      // where the project has its others of this kind
const empty = async p => /\.tmx$/i.test(p) ? bytes(V32TMX.blank(40, 23, 16, 16)) : /\.vmap$/i.test(p) ? new Uint8Array(40 * 23 * 4) : /\.png$/i.test(p) && PART('pixels') ? V32PIXELS.encode({ width: 64, height: 64, data: new Uint8Array(64 * 64 * 4) })
  : /\.vtex$/i.test(p) ? vircon.pack('V32-VTEX', [64, 64], new Uint8Array(64 * 64 * 4)) : /\.vsnd$/i.test(p) ? vircon.pack('V32-VSND', [4410], new Uint8Array(4410 * 4)) : /\.tone$/i.test(p) && PART('tone') ? bytes(V32TONE.blank()) : /\.wav$/i.test(p) && PART('wave') ? V32AUDIO.wav(new Int16Array(8820)) : new Uint8Array(0);
async function newFile(group) {
  // the + of a group has its own kinds; Program has Other as well, for a language of one's own
  const mine = { program: t => t.group === 'program' || t.id === 'other', graphics: t => t.group === 'graphics', sound: t => t.group === 'sound', data: t => t.group === 'other', project: t => t.group === 'other' }[group] || (() => true);
  const types = TYPES().filter(mine), titles_ = { program: tr('Program'), graphics: tr('Graphics'), sound: tr('Sound'), other: tr('Other files') }, first = group === 'data' || group === 'project' ? types.find(t => t.id === 'other') : types[0];
  const answer = ask(group ? tr('New file: {0}', GROUPS.find(g => g[0] === group)[1]) : tr('New file'), `<div class="kinds ${group ? 'few' : ''}">${Object.entries(titles_).map(([g, title]) => { const l = types.filter(t => t.group === g); return l.length ? `<fieldset data-kinds="${g}">${group ? '' : `<legend>${title}</legend>`}${l.map(t => `<label class="row"><input type="radio" name="type" value="${t.id}" ${t === first ? 'checked' : ''}> <span>${esc(t.what)}${t.ext ? ` <span class="dim">.${t.ext}</span>` : ''}${t.dim ? `<small class="dim">${esc(t.dim)}</small>` : ''}</span></label>`).join('')}</fieldset>` : ''; }).join('')}</div>
    <label data-named>${tr('Name')} <input name="name" value="" required></label><p class="dim" data-named>${tr('gfx/ship.png puts it into a folder gfx, which is made if it is not there.')}</p>`, tr('Create'));
  const form = $('ask').querySelector('form'), field = form.elements.name, type = () => types.find(t => t.id === form.elements.type.value), yes = form.querySelector('[value=yes]');
  let own = false;                                      // has a name been typed?
  const chosenType = () => {
    const t = type(), named = !('pick' in t);
    for (const e of form.querySelectorAll('[data-named]')) e.hidden = !named;
    field.disabled = !named; yes.textContent = named ? tr('Create') : tr('Choose…');
    if (!named) return;
    if (!own) field.value = t.name ? freeName(`${usualFolder(t.ext)}${t.name}.${t.ext}`) : ''; else if (t.ext && field.value) field.value = stem(field.value) + '.' + t.ext;
  };
  const select = () => { field.focus(); field.setSelectionRange(folderOf(field.value).length, stem(field.value).length); };
  let byKey = false; form.querySelector('.kinds').onkeydown = () => { byKey = true; }; form.querySelector('.kinds').onpointerdown = () => { byKey = false; };      // the arrows go on through the list
  form.classList.add('new'); chosenType();
  form.onchange = e => { if (e.target.name === 'type') { chosenType(); if (!field.disabled && matchMedia('(pointer: fine)').matches && !byKey) select(); } };
  field.oninput = () => {                               // the name knows better
    own = !!field.value; const x = extension(field.value), t = bare.test(nameOf(field.value)) ? types.find(t => t.id === 'other') : x && (types.find(t => t.ext === x) || types.find(t => t.id === 'other'));
    if (t) form.elements.type.value = t.id;
  };
  if (field.disabled) form.querySelector('[name=type]:checked').focus(); else select();
  const v = await answer; form.classList.remove('new'); form.onchange = null;
  if (!v) return;
  const t = types.find(t => t.id === v.type);
  if ('pick' in t) { $('pick').accept = t.pick; $('pick').click(); return; }
  let p = usable(v.name || ''); if (!p) return;
  if (t.ext && !nameOf(p).includes('.') && !bare.test(nameOf(p))) p += '.' + t.ext;
  if (barred(p)) return tell(tr('Not created'), tr('Programs on this page are written in {0}.', titles()));
  await addFile(p, files[p] ? new Uint8Array(0) : await empty(p));
}
on('add', () => newFile());
// A MIDI file as music: into a .tone file of its own, or into one that is there
async function midi(from, data, where) {
  const there = Object.keys(files).filter(f => /\.tone$/i.test(f) && !locked(f)), own = freeName((where || usualFolder('tone')) + stem(from).replace(/[^\w.-]+/g, '_') + '.tone'); let to = own;
  if (there.length) {
    const v = await ask(tr('Music from {0}', from), `<fieldset><legend>${tr('Into')}</legend>${[own, ...there].map((f, i) => `<label class="row"><input type="radio" name="to" value="${esc(f)}" ${i ? '' : 'checked'}> <span>${esc(f)}${i ? `<small class="dim">${tr('as one more song')}</small>` : `<small class="dim">${tr('a new file')}</small>`}</span></label>`).join('')}</fieldset>`, tr('Import')); if (!v) return;
    to = v.to;
  }
  const before = file, fresh = to === own;
  if (fresh) await addFile(to, new Uint8Array(0)); else showFile(to);
  await settled();
  const wrong = await studio('tone').importMidi(new File([data], from));
  if (wrong && fresh) { studio('tone').hide(); opened = null; await dropFile(to); editor.forget(to); file = null; listFiles(); showFile(files[before] ? before : first()); tell(tr('Not imported'), wrong); }
}
async function addFile(p, data) {
  if (files[p] && (!data.length || locked(p))) return showFile(p);
  files[p] = data; dirty.add(p); editor.forget(p); await save(); listFiles(); showFile(p);
}
async function dropFile(p) { if (folder && folder.local) { await kept.drop(name, p); delete times[p]; } else if (folder) { const [d, n] = await place(p, false); await d.removeEntry(n); } else await kept.drop(name, p); delete files[p]; dirty.delete(p); }
on('rename', async () => {
  const was = file, v = await ask(tr('Rename'), `<label>${tr('Name')} <input name="name" value="${esc(was)}" required></label>`, tr('Rename')), to = v && usable(v.name);
  if (!to || to === was) return;
  if (barred(to) && !barred(was)) return tell(tr('Not renamed'), tr('Programs on this page are written in {0}.', titles()));
  if (files[to]) return tell(tr('Not renamed'), tr('{0} is there already.', to));
  await settled(); if (opened) studio(opened.k).hide(); opened = null; await save(); const data = files[was]; if (breaks()[was]) { breaks()[to] = breaks()[was]; delete breaks()[was]; remember(); }
  if (about.maps && about.maps[was]) { about.maps[to] = about.maps[was]; delete about.maps[was]; remember(); }
  if (about.options && about.options.main === was) { about.options = { ...about.options, main: to }; remember(); }
  file = null; await dropFile(was); editor.forget(was); await addFile(to, data);
});
on('remove', async () => { const f = file; if (locked(f)) return; if (await ask(tr('Delete {0}?', f), `<p>${folder ? tr('It is deleted from the folder on your disk.') : tr('There is no way back, except from an export.')}</p>`, tr('Delete'), true)) { await settled(); if (opened) studio(opened.k).hide(); opened = null; await dropFile(f); editor.forget(f); file = null; listFiles(); showFile(first()); } });
on('import', () => { $('pick').accept = ''; $('pick').click(); });
$('pick').onchange = e => { take([...e.target.files]); e.target.value = ''; };
// A folder that is dropped becomes a project, as a zip does
async function readEntry(entry, to = '', out = {}) {
  if (entry.isFile) { if (!/^\.|~$/.test(entry.name)) out[to + entry.name] = new Uint8Array(await (await new Promise((ok, no) => entry.file(ok, no))).arrayBuffer()); return out; }
  if (to && skip.test(entry.name)) return out;
  const r = entry.createReader();
  for (let some; (some = await new Promise((ok, no) => r.readEntries(ok, no))).length;) for (const e of some) await readEntry(e, to + entry.name + '/', out);
  return out;
}
async function dropped(data) {
  const entries = [...data.items].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean), list = [...data.files];
  if (!entries.some(e => e.isDirectory)) return take(list);
  for (const e of entries) if (e.isDirectory) { const all = await readEntry(e); await create(e.name, Object.fromEntries(Object.entries(all).map(([p, d]) => [p.slice(e.name.length + 1), d]))); }
}
async function take(list) {                            // zips become projects, other files join this one
  for (const f of list) {
    const data = new Uint8Array(await f.arrayBuffer());
    if (/\.zip$/i.test(f.name)) { try { await create(stem(f.name), await unzip(data)); } catch (e) { tell(tr('Not imported'), `${f.name}: ${e.message}`); } }
    else if (/\.midi?$/i.test(f.name) && EDITORS.includes('tone')) await midi(f.name, data);
    else await addFile(usable(f.name), data);
  }
}
box.addEventListener('dragover', e => { if (!e.target.closest('.machine')) e.preventDefault(); });
box.addEventListener('drop', e => { if (e.target.closest('.machine') || !e.dataTransfer.files.length) return; e.preventDefault(); e.stopPropagation(); if (may.import) dropped(e.dataTransfer).catch(x => tell(tr('Not imported'), x.message)); }, true);
$('folder').hidden = !may.folder;
if (LOCAL && !STORE) on('folder', async () => { try { const n = await LOCAL.choose(); if (n) await openProject(n); } catch (e) { tell(tr('Folder not open'), e.message); } });
else if (window.showDirectoryPicker && !STORE) {
  on('folder', async () => {
    let h; try { h = await showDirectoryPicker({ mode: 'readwrite' }); } catch (e) { return; }
    const taken = await kept.projects();
    for (const n of taken) { const p = await kept.project(n); if (p && p.folder && await p.folder.isSameEntry(h)) return openProject(n); }
    await create(h.name, {}, { folder: h });
  });
}
else {                                                 // Firefox and Safari do not let a page work in a folder: a copy of it, then. The same where the projects are on a server
  $('folder').textContent = tr('Import folder…'); $('folder').title = STORE ? tr('A copy of a folder of this computer becomes a project on the server') : tr('A copy of a folder of this computer becomes a project here; Export gives it back. (Working in the folder itself needs Chrome or Edge)');
  on('folder', () => $('pickfolder').click());
  $('pickfolder').onchange = async e => {
    const list = [...e.target.files]; e.target.value = '';
    if (!list.length) return;
    const top = list[0].webkitRelativePath.split('/')[0], all = {};
    for (const f of list) { const p = f.webkitRelativePath.slice(top.length + 1); if (!p.split('/').some(s => skip.test(s))) all[usable(p)] = new Uint8Array(await f.arrayBuffer()); }
    create(top, all).catch(x => tell(tr('Not imported'), x.message));
  };
}
const download = (n, data) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data])); a.download = n; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
on('zip', async () => { await settled(); await save(); download(name + '.zip', zip(files)); });
on('rom', () => last && last.rom && download(last.base + '.v32', last.rom));
// ---- the cartridge compressed (v32pack), if Options say so: for Get .v32z, and for Run if it is to play that one ----
const packing = () => { const o = chosen(); return HAS_PACK && ['lossless', 'qoa', 'vorbis'].includes(o.pack) ? o : null; };
function packButton() { $('romz').hidden = !may.get || !packing(); $('romz').disabled = !last || !last.ok; }
async function compressed(r) {                          // -> the bytes, or null: it has said why. The same cartridge is done once
  const o = packing(), key = JSON.stringify([o.pack, ...Object.keys(V32BUILD.PACK).map(k => V32BUILD.packNumber(o, k))]);
  if (r.packed && r.packed.key === key) return r.packed.rom;
  if (busy) return null;
  busy = true; $('build').disabled = $('run').disabled = $('romz').disabled = true; $('result').textContent = tr('Compressing…');
  try {
    const p = await request({ pack: { rom: r.rom, how: { ...o }, name: r.base } });
    $('log').textContent += '\n' + p.said.join('\n'); $('log').scrollTop = $('log').scrollHeight;
    if (!p.rom) { $('result').textContent = tr('Not compressed'); tell(tr('Not compressed'), p.error || ''); return null; }
    $('result').textContent = tr('Compressed: {0} KB instead of {1} KB', (p.rom.length / 1024).toFixed(1), (r.rom.length / 1024).toFixed(1));
    r.packed = { key, rom: p.rom }; return p.rom;
  } finally { busy = false; $('build').disabled = $('run').disabled = false; packButton(); }
}
on('romz', async () => { const r = last, z = r && r.ok && await compressed(r); if (z) download(r.base + '.v32z', z); });
// ---- what is in here, and of which version ----
on('about', async () => {
  const v = V32IDE_VERSIONS, l = reader && await Promise.race([reader.ready(), new Promise(ok => setTimeout(ok, 1500))]).catch(() => null), page = typeof V32EMU_VERSION === 'undefined' ? '' : V32EMU_VERSION;
  const what = { v32emu: tr('the emulator and this IDE'), v32sim: tr('the console in it, and its debugger'), v32cc: tr('C compiler, linker, library'), v32as: tr('assembler'), 'v32c++': tr('C++ compiler; also v32c'), v32csharp: tr('C# compiler'), V32BASIC: tr('BASIC compiler'),
    v32lua: tr('Lua compiler, and V32SYNTH'), v32opt: tr('optimizer'), v32pack: tr('compressed cartridges; part of v32sim'), MEDIAtoVIRCON: tr('rarer kinds of pictures and sounds'), v32ref: tr('the tutorials'), SDL3: tr('window, picture, sound and controllers'), libvorbis: tr('for lossy sound in compressed cartridges') };
  const all = { ...v, ...(l && l.name && l.version ? { [l.name]: l.version } : {}) }, rows = Object.keys(what).filter(k => all[k]).concat(Object.keys(all).filter(k => !what[k]));
  const answer = ask('v32emu', `<table class="versions"><tbody>${rows.map(k => `<tr><th scope="row">${esc(k)}</th><td>${esc(all[k])}</td><td class="dim">${esc(what[k] || '')}</td></tr>`).join('')}</tbody></table>
    ${page && page !== v.v32emu ? `<p class="wrong">${tr('embed.js, the emulator beside it, is of another version: {0}. Copy both files from the same build.', esc(page))}</p>` : ''}
    <p class="dim">${tr('v32emu is free software (BSD 3-clause), by Matthew Haas. Vircon32 is by Carra. Also in here: CodeMirror, dr_libs, stb_vorbis, qoa and others; docs/BUILD.md lists them with their licenses.')}</p>
    <p><a href="https://github.com/wedge1020/v32emu" target="_blank" rel="noopener">github.com/wedge1020/v32emu</a></p>`, tr('Copy the list'));
  $('ask').querySelector('[value=no]').textContent = tr('Close');
  if (!await answer) return;
  try { await navigator.clipboard.writeText([...rows.map(k => `${k} ${all[k]}`), ...(page && page !== v.v32emu ? [`embed.js ${page}`] : []), navigator.userAgent].join('\n')); } catch (e) { tell(tr('Not possible'), tr('This browser does not let the page copy.')); }
});
// How the project is built: what it says, and what this page has fixed
const chosen = () => ({ ...about.options, ...FIXED, typed: !('optimize' in FIXED) });      // typed: a -O2 among a compiler's options counts
async function dropProjects(list) {
  const open = list.includes(name);
  if (open) { await settled(); clearTimeout(timer); dirty.clear(); }
  for (const n of list) { await kept.drop(n); await kept.forget(n); }
  if (!open) return listProjects();
  if (opened) studio(opened.k).hide(); opened = null; name = '';
  const rest = await kept.projects(); return rest.length ? openProject(rest[0]) : begin();
}
// All projects, to clear some out
on('manage', async () => {
  await settled(); await save();
  const all = await Promise.all((await kept.projects()).map(async n => ({ n, p: await kept.project(n).catch(() => null) || {} })));
  all.sort((a, b) => a.n.localeCompare(b.n, undefined, { numeric: true, sensitivity: 'base' }));
  const row = ({ n, p }) => {
    const notes = [n === name && tr('open now'), p.example && (p.edited ? tr('example, changed') : tr('example')), LOCAL && !STORE ? kept.place(n) : p.folder && !STORE && tr('a folder on your disk')].filter(Boolean);
    return `<label class="row"><input type="checkbox" name="which" value="${esc(n)}" ${p.example ? 'data-example' : ''} ${p.edited === false ? 'data-same' : ''}> <span>${esc(n)}${notes.length ? `<small class="dim">${esc(notes.join(' · '))}</small>` : ''}</span></label>`;
  };
  const answer = ask(tr('Projects'), `<p class="picks"><button type="button" data-pick="all">${tr('All')}</button> ${all.some(({ p }) => p.example) ? `<button type="button" data-pick="example">${tr('Examples')}</button>` : ''} ${all.some(({ p }) => p.edited === false) ? `<button type="button" data-pick="same">${tr('Unchanged examples')}</button>` : ''} <button type="button" data-pick="none">${tr('None')}</button></p><div class="projects">${all.map(row).join('')}</div>`, tr('Delete…'), true);
  const form = $('ask').querySelector('form'), ticks = [...form.querySelectorAll('[name=which]')], yes = form.querySelector('[value=yes]'); let list = [];
  const count = () => { list = ticks.filter(t => t.checked).map(t => t.value); yes.disabled = !list.length; yes.textContent = list.length ? tr('Delete {0}…', list.length) : tr('Delete…'); };
  form.onchange = count; count();
  form.querySelector('.picks').onclick = e => { const k = e.target.dataset.pick; if (!k) return; for (const t of ticks) t.checked = k === 'all' || k in t.dataset; count(); };
  const v = await answer; form.onchange = null; if (!v || !list.length) return;
  const gone = STORE ? tr('The server keeps what was deleted for a while, in the folder {0}.', localIs.made + '/.v32ide/deleted') : '', kinds = STORE ? [] : all.filter(({ n }) => list.includes(n)).map(({ p }) => !!(LOCAL || p.folder));
  if (await ask(list.length === 1 ? tr('Delete {0}?', list[0]) : tr('Delete {0} projects?', list.length), `${list.length > 1 ? `<p class="projects">${esc(list.join(', '))}</p>` : ''}${gone ? `<p>${esc(gone)}</p>` : ''}${kinds.includes(false) ? `<p>${tr('There is no way back, except from an export.')}</p>` : ''}${kinds.includes(true) ? `<p>${tr('Folders on your disk stay as they are: they only leave this list.')}</p>` : ''}`, tr('Delete'), true)) await dropProjects(list);
});
on('options', async () => {
  const o = chosen(), l = language(), has = (...k) => k.includes(l), is = n => shown.includes(n), fixed = n => n in FIXED ? 'disabled' : '';
  const more = (n, what, hint = '') => is(n) ? `<label>${tr('More options for {0}', what)} <input name="${n}" value="${esc(String(o[n] || ''))}" spellcheck="false" placeholder="${hint}" ${fixed(n)}></label>` : '';
  const tick = (n, yes, what) => is(n) ? `<label class="row"><input type="checkbox" name="${n}" ${yes ? 'checked' : ''} ${fixed(n)}> ${what}</label>` : '';
  const mine = [PART('vi') && is('vi') && ['vi', tr('vi keys in the editor. :w saves, :make builds, :run runs, :e opens a file')], is('products') && ['products', tr('Show what a build makes: the assembly, the binary, the converted pictures and sounds, the cartridge')]].filter(Boolean);
  const answer = ask(tr('Options'), `${is('name') ? `<label>${tr('Project name')} <input name="name" value="${esc(name)}" required></label>` : ''}
    ${has('c') ? tick('stock', o.stock ?? V32BUILD.forStock(files), tr('Compile C as the stock compiler does: its dialect, one source file and what it includes')) + tick('hosted', o.hosted, tr('Use the C library (stdio.h, stdlib.h and the rest)')) + (V32IDE_HAS.includes('cpp') ? tick('v32c', o.v32c ?? V32BUILD.forV32c(files), tr('Compile C through v32c: old Unix C, with its own C library')) : '') : ''}
    ${HAS_OPT && is('optimize') ? `<label>${tr('Optimize with v32opt')} <select name="optimize" ${fixed('optimize')}>${[['', has('asm') ? tr('no: the program as you wrote it') : tr('no: the program as the compiler wrote it')], ['-O1', tr('-O1: small changes in place')], ['-O2', tr('-O2: and variables in registers, unused code left out')], ['-O3', tr('-O3: and loops and functions unfolded, for speed')], ['-Os', tr('-Os: as -O3, but small')]].map(([v, t]) => `<option value="${v}" ${v === (o.optimize || '') ? 'selected' : ''}>${t}</option>`).join('')}</select></label>` : ''}
    ${has('cpp') || has('c') && V32IDE_HAS.includes('cpp') ? more('cxx', has('c') ? 'v32c' : 'v32c++', '--alloc=gc') : ''}${has('bas') ? more('bas', 'V32BASIC', '--no-bounds-check') : ''}${has('lua') ? more('lua', 'v32lua') : ''}${has('cs') ? more('cs', 'v32csharp', '--exceptions --alloc=gc') : ''}
    ${has('c', 'cpp', 'bas') ? more('cc', 'v32cc') : ''}${more('as', 'v32as')}${HAS_OPT ? more('opt', 'v32opt', '-fno-inline') : ''}
    ${HAS_PACK && is('pack') ? `<details data-pack ${o.pack ? 'open' : ''}><summary>${tr('Advanced: compressed cartridge')}</summary>
      <label>${tr('Compress with v32pack')} <select name="pack" ${fixed('pack')}>${[['', tr('no')], ['lossless', tr('lossless: in the console it is the same, byte for byte')], ['qoa', tr('lossy, QOA: long sounds take about a fifth')], ...(V32IDE_VERSIONS.libvorbis ? [['vorbis', tr('lossy, Ogg Vorbis: long sounds take about a tenth')]] : [])].map(([v, t]) => `<option value="${v}" ${v === (o.pack || '') ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      ${[['packq', 'vorbis', tr('Quality, from -1 (small) to 10 (good)'), .5], ['packleast', 'qoa', tr('Leave a sound as it is if QOA has less than so many decibels'), 1], ['packfrom', 'qoa vorbis', tr('Only sounds of at least so many seconds'), .5]].map(([k, w, t, step]) => `<label data-with="${w}">${t} <input type="number" name="${k}" value="${V32BUILD.packNumber(o, k)}" min="${V32BUILD.PACK[k][1]}" max="${V32BUILD.PACK[k][2]}" step="${step}" ${fixed(k)}></label>`).join('')}
      <label class="row" data-with="lossless qoa vorbis"><input type="checkbox" name="packrun" ${o.packrun ? 'checked' : ''} ${fixed('packrun')}> ${tr('Run plays the compressed one too, to hear what it sounds like')}</label>
      <p class="dim" data-with="lossless qoa vorbis">${tr('Get .v32z, beside Get .v32, saves it. v32emu and v32sim play such a cartridge; for other emulators give people the .v32.')}</p></details>` : ''}
    ${mine.length ? `<fieldset><legend>${tr('In this browser, for all projects')}</legend>${mine.map(([k, t]) => `<label class="row"><input type="checkbox" name="${k}" ${personal(k) ? 'checked' : ''} ${fixed(k)}> ${t}</label>`).join('')}</fieldset>` : ''}
    ${is('delete') ? `<label class="row"><input type="checkbox" name="gone"> ${folder && !STORE ? tr('Delete this project from the list (the folder on your disk stays)') : tr('Delete this project and its files')}</label>` : ''}`, tr('Save'));
  const pack = $('ask').querySelector('[data-pack]');
  if (pack) {                                          // only what belongs to the choice; the rest is not sent, and stays as it was
    const s = pack.querySelector('[name=pack]'), fit = () => { for (const e of pack.querySelectorAll('[data-with]')) { e.hidden = !e.dataset.with.split(' ').includes(s.value); const i = e.querySelector('input'); if (i) i.disabled = e.hidden || i.name in FIXED; } };
    s.onchange = fit; fit();
  }
  const v = await answer;
  if (!v) return;
  for (const [k] of mine) if (!(k in FIXED)) { const was = personal(k); try { localStorage.setItem('v32ide-' + k, v[k] ? '1' : ''); } catch (e) {} if (k === 'vi') vi(!!v.vi); else if (was !== personal(k)) { if (last && !last.products) { last = null; report(null); $('rom').disabled = true; packButton(); } listFiles(); showFile(file || first()); } }
  if (v.gone) {
    if (!await ask(tr('Delete {0}?', name), `<p>${STORE ? esc(tr('The server keeps what was deleted for a while, in the folder {0}.', localIs.made + '/.v32ide/deleted')) : folder ? tr('Your folder is not touched.') : tr('There is no way back, except from an export.')}</p>`, tr('Delete'), true)) return;
    return dropProjects([name]);
  }
  about.options = { ...about.options };                // what the form did not show, or only showed, stays
  if (has('c')) for (const n of ['stock', 'hosted', 'v32c']) if (is(n) && !(n in FIXED)) {
    const itself = n === 'stock' ? V32BUILD.forStock(files) : n === 'v32c' ? V32BUILD.forV32c(files) : false;
    if (!!v[n] === itself) delete about.options[n]; else about.options[n] = !!v[n];      // only what differs: the build file may change its mind
  }
  if ('pack' in v && v.pack) about.options.packrun = 'packrun' in FIXED ? about.options.packrun : !!v.packrun;
  for (const n of ['cc', 'cxx', 'bas', 'lua', 'cs', 'as', 'opt', 'optimize', 'pack', 'packq', 'packleast', 'packfrom']) if (n in v) about.options[n] = v[n].trim();
  const to = usable(v.name || name).replace(/\//g, '-');
  if (to && to !== name) {
    if ((await kept.projects()).includes(to)) return tell(tr('Not renamed'), tr('There is a project {0} already.', to));
    await save(); const old = name, all = files; await kept.keep(to, about);
    if (!folder) for (const f in all) await kept.put(to, f, all[f]);
    await kept.drop(old); await kept.forget(old); return openProject(to);
  }
  remember(); packButton();
});

// ---- choices of the person, not of the project: the vi keys, and whether what a build makes is shown ----
function personal(what) { if (what in FIXED) return !!FIXED[what]; let k = null; try { k = localStorage.getItem('v32ide-' + what); } catch (e) {} return k === null ? !!DEFAULTS[what] : k === '1'; }
const viWanted = () => PART('vi') && personal('vi');
let viKeys = null, viNow = false, seenMessage = -1;
function vi(yes) {
  if (yes === viNow) return;
  viNow = yes;
  if (yes) viKeys = viKeys || V32VI.make({ save, build, run, look: () => look(), missing: f => tr('{0} is not in the project', f),
    open: f => { const l = Object.keys(files), p = files[f] ? f : l.find(x => same(x, f)); if (p) showFile(p, isText(p)); return !!p; },
    next: step => { const l = last ? last.messages.filter(m => m.line) : []; if (l.length) { seenMessage = (seenMessage + step + l.length) % l.length; const m = l[seenMessage]; go(m.file, m.line, m.col); } } });
  editor.vi(yes ? viKeys : null);
}

// ---- the tutorials, beside the program ----
const GITHUB = ['main', 'dev'].map(b => `https://raw.githubusercontent.com/wedge1020/v32ref/${b}/`);     // dev: until a release has library.json on main
let reader = null;
function reading(yes) {
  if (!PART('reader')) return;
  if (yes && !reader) reader = V32READER.make($('reader'), { home: set.library || '', web: GITHUB, place: drawer, first: set.read || '', kind: () => language(), color: V32EDITOR.color, unzip, open: reading, project: openExample,
    error: t => tell(tr('Not possible'), t), insert: t => { if (asText && !locked(file)) editor.insert(t); else tell(tr('Not possible'), tr('Open the source file it should go into first.')); },
    kept: { get: () => store('files', 'readonly', s => s.get(['v32ide library'])), put: d => store('files', 'readwrite', s => d ? s.put(d, ['v32ide library']) : s.delete(['v32ide library'])) } });
  $('reader').hidden = !yes; box.classList.toggle('reading', yes); $('read').setAttribute('aria-pressed', yes); box.dispatchEvent(new Event('v32reading'));
  try { localStorage.setItem('v32ide-reading:' + drawer, yes ? '1' : ''); } catch (e) {}
}
on('read', () => { const yes = $('reader').hidden; reading(yes); if (yes) reader.show(); });
async function look() {                                // F1: what the word at the cursor is
  if (!PART('reader') || !may.read) return;
  const w = editor.word(); reading(true);
  if (!w) return reader.show();
  if (!await reader.look(w)) { await reader.show(); $('result').textContent = tr('Nothing about “{0}” in the tutorials', w); }
}
// data-open="v32cc/examples/hello/hello.c": what a new visitor of this page begins with, in place of a template
async function firstExample() {
  reading(true); const l = await reader.ready(), s = l && l.projects[set.open];
  if (!s) { reading(false); return false; }
  await openExample(set.open, s, l); return !!name;
}
// A program of the tutorials, as a project of its own: only the files it needs. Opened again, the visitor's own copy is there still
async function openExample(key, spec, lib) {
  const all = await Promise.all((await kept.projects()).map(async n => [n, await kept.project(n)])), mine = all.filter(([, p]) => p && p.example === lib.name + ':' + key).map(([n]) => n).pop();
  if (spec.files.some(barred)) return tell(tr('Not opened'), tr('Programs on this page are written in {0}.', titles()));
  if (mine) {
    const v = await ask(tr('Open {0}?', spec.name), `<fieldset><label class="row"><input type="radio" name="which" value="mine" checked> ${tr('Your copy, as you left it: {0}', esc(mine))}</label><label class="row"><input type="radio" name="which" value="new"> ${tr('A new one, as it is in the tutorial')}</label></fieldset>`, tr('Open'));
    if (!v) return; if (v.which === 'mine') return openProject(mine);
  }
  try {
    const at = spec.root ? spec.root + '/' : '', got = await Promise.all(spec.files.map(f => reader.get(at + f)));
    await create(spec.name, Object.fromEntries(spec.files.map((f, i) => [usable(f), got[i]])), { example: lib.name + ':' + key, edited: false, options: { ...(spec.files.length > 1 && spec.main ? { main: usable(spec.main) } : {}), ...spec.options } });
    const main = usable(spec.main || key.slice(at.length)); if (files[main]) showFile(main);
    if (spec.fails) tell(tr('This program does not build, on purpose'), tr('It is there to show what the tools say about its mistakes.'));
  } catch (e) { tell(tr('Not opened'), e.message); }
}

// ---- .zip: written without compression; read with or without ----
function zip(all) {
  const table = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ n >>> 1 : n >>> 1; return n >>> 0; });
  const crc = b => { let c = ~0; for (const x of b) c = table[(c ^ x) & 255] ^ c >>> 8; return ~c >>> 0; };
  const d = new Date(), time = d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, date = d.getFullYear() - 1980 << 9 | d.getMonth() + 1 << 5 | d.getDate();
  const parts = [], central = []; let at = 0;
  const head = (sign, size, fields) => { const v = new DataView(new ArrayBuffer(size)); v.setUint32(0, sign, true); for (const [o, n, x] of fields) n === 2 ? v.setUint16(o, x, true) : v.setUint32(o, x, true); return new Uint8Array(v.buffer); };
  for (const f of Object.keys(all).sort()) {
    const b = all[f], n = bytes(f), c = crc(b);
    parts.push(head(0x04034B50, 30, [[4, 2, 20], [6, 2, 0x800], [10, 2, time], [12, 2, date], [14, 4, c], [18, 4, b.length], [22, 4, b.length], [26, 2, n.length]]), n, b);
    central.push(head(0x02014B50, 46, [[4, 2, 20], [6, 2, 20], [8, 2, 0x800], [12, 2, time], [14, 2, date], [16, 4, c], [20, 4, b.length], [24, 4, b.length], [28, 2, n.length], [42, 4, at]]), n);
    at += 30 + n.length + b.length;
  }
  const size = central.reduce((s, p) => s + p.length, 0), count = central.length / 2;
  return new Blob([...parts, ...central, head(0x06054B50, 22, [[8, 2, count], [10, 2, count], [12, 4, size], [16, 4, at]])]);
}
async function unzip(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.length); let end = b.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054B50) end--;
  if (end < 0) throw new Error(tr('not a .zip file'));
  const out = {}; let at = v.getUint32(end + 16, true);
  for (let i = v.getUint16(end + 10, true); i > 0; i--) {
    const how = v.getUint16(at + 10, true), size = v.getUint32(at + 20, true), n = v.getUint16(at + 28, true), from = v.getUint32(at + 42, true), p = usable(text(b.subarray(at + 46, at + 46 + n)));
    const start = from + 30 + v.getUint16(from + 26, true) + v.getUint16(from + 28, true), data = b.subarray(start, start + size);
    if (!text(b.subarray(at + 46, at + 46 + n)).endsWith('/')) {
      if (how !== 0 && how !== 8) throw new Error(tr('compressed in a way browsers do not read'));
      out[p] = how ? new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()) : data.slice();
    }
    at += 46 + n + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
  }
  // one folder around everything is left out
  for (const f in out) if (/^__MACOSX\/|(^|\/)(\._|\.DS_Store$)/.test(f)) delete out[f];           // what a Mac adds
  const names = Object.keys(out), top = names.length && names[0].includes('/') ? names[0].split('/')[0] + '/' : '';
  return top && names.every(f => f.startsWith(top)) ? Object.fromEntries(names.map(f => [f.slice(top.length), out[f]])) : out;
}

// ---- building ----
let worker, number = 0, last = null, busy = false; const answers = {};
let words, known = V32EDITOR.opcodes.map(o => ({ label: o.toUpperCase(), type: 'keyword' })), headers = [], luaWords = [], csWords = [], cxxWords = [], basWords = [];
let media = null;
const loadMedia = () => window.V32IDE_MEDIA ? Promise.resolve(window.V32IDE_MEDIA) : new Promise((ok, no) => {
  const s = document.createElement('script'); s.src = new URL('media.js', here.src || location.href).href;
  s.onload = () => ok(window.V32IDE_MEDIA); s.onerror = () => no(new Error(tr('media.js is not beside ide.js'))); document.head.append(s);
});
function startWorker() {
  worker = new Worker(URL.createObjectURL(new Blob([V32IDE_WORKER], { type: 'text/javascript' })));
  worker.onmessage = async e => {
    if (e.data.media) {
      try { const m = await (media = media || loadMedia()); worker.postMessage({ audio: e.data.audio, ...m }); } catch (x) { worker.postMessage({ audio: e.data.audio, error: x.message }); }
    } else if (e.data.audio) {                                 // ogg, mp3, other rates: only the page can decode them
      try {
        const a = await new OfflineAudioContext(2, 1, 44100).decodeAudioData(e.data.data.slice().buffer), left = a.getChannelData(0), right = a.numberOfChannels > 1 ? a.getChannelData(1) : left;
        worker.postMessage({ audio: e.data.audio, left, right });
      } catch (x) { worker.postMessage({ audio: e.data.audio, error: 'browser' }); }
    } else { answers[e.data.id](e.data.result); delete answers[e.data.id]; }
  };
}
const request = m => new Promise(ok => { const id = ++number; answers[id] = ok; worker.postMessage({ id, lang: V32LANG.now(), ...m }); });
function report(r, title) {
  $('result').textContent = title || tr('Output'); $('log').textContent = r ? r.log.join('\n') : '';
  $('messages').innerHTML = r ? r.messages.map((m, i) => `<li class="${m.kind}"><button data-n="${i}"${m.line && (files[m.file] || products()[m.file] || Object.keys(files).some(f => same(f, m.file))) ? '' : ' disabled'}><span class="dim">${m.line ? `${esc(m.file)}:${m.line}` : esc(m.file)}</span> ${esc(m.text)}</button></li>`).join('') : '';
}
$('messages').onclick = e => { const b = e.target.closest('[data-n]'); if (b) { const m = last.messages[+b.dataset.n]; go(m.file, m.line, m.col); } };
async function build() {
  if (busy) return null;
  busy = true; $('build').disabled = $('run').disabled = true; $('result').textContent = tr('Building…');
  try {
    await fromDisk(); await settled(); await save();
    const r = await request({ build: { name: name.replace(/\s+/g, '_'), files: Object.fromEntries(Object.entries(files).filter(([f]) => !isCard(f))), options: chosen(), only: LANGUAGES, products: personal('products') } });
    last = r;
    if (personal('products')) { listFiles(); if (product) products()[product] ? showProduct(product) : showFile(first()); }
    const errors = r.messages.filter(m => m.kind === 'error').length, warnings = r.messages.filter(m => m.kind === 'warning').length, nw = many(warnings, '{0} warning', '{0} warnings'), failed = many(errors, '{0} error', '{0} errors');
    report(r, r.ok ? warnings ? tr('Built, {0}', nw) : tr('Built') : tr('Not built: {0}', warnings ? `${failed}, ${nw}` : failed));
    $('rom').disabled = !r.ok; packButton(); mark(); if (asText) paint();
    if (!r.ok) { const m = r.messages.find(m => m.kind === 'error' && m.line); if (m) go(m.file, m.line, m.col); }
    return r;
  } catch (e) { $('result').textContent = tr('Not built: {0}', e.message || e); return null; }
  finally { busy = false; $('build').disabled = $('run').disabled = false; }
}
on('build', build);
$('language').onchange = async e => { V32LANG.keep(e.target.value); await settled(); await save(); location.reload(); };
const wide = yes => { box.classList.toggle('wide', yes); $('wide').setAttribute('aria-pressed', yes); };
on('wide', () => wide(!box.classList.contains('wide')));

// ---- the memory card in the project: a .memc file. Run starts with a copy of it, the same each time; what the program writes gets into the file only when asked ----
const isCard = f => /\.memc$/i.test(f), CARD_BYTES = 8 + 0x40000 * 4;
const fineCard = d => d.length === CARD_BYTES && String.fromCharCode(...d.subarray(0, 8)) === 'V32-MEMC';
const emptyCard = () => { const d = new Uint8Array(CARD_BYTES); d.set(bytes('V32-MEMC')); return d; };
const cardFile = base => { const l = Object.keys(files).filter(isCard).sort(); return l.find(f => same(f, base + '.memc')) || l[0]; };      // of several, the one called as the cartridge
function cardFor(base) {
  const f = cardFile(base); if (!f) return undefined;
  $('log').textContent += '\n' + (fineCard(files[f]) ? tr('memory card: a copy of {0}', f) : tr('{0} is not a Vircon32 memory card: it is not used', f));
  return fineCard(files[f]) ? files[f] : undefined;
}
async function takeCard() {
  const card = last && emulator() && emulator().card(); if (!card) return tell(tr('No memory card'), tr('Run the program first.'));
  const there = cardFile(last.base), f = there || last.base + '.memc';
  if (locked(f)) return tell(tr('Not saved'), tr('This file cannot be changed on this page'));
  if (there && !await ask(tr('Replace {0}?', f), `<p>${tr('Run will start with the card as it is now.')}</p>`, tr('Replace'))) return;
  files[f] = card.slice(); dirty.add(f); await save(); listFiles(); if (file === f) showFile(f);
  $('result').textContent = tr('The memory card is in {0}', f);
}
function aboutCard(f) {
  const d = files[f]; if (!fineCard(d)) return tr('{0} is not a Vircon32 memory card: it is not used', f);
  const w = new Uint32Array(d.slice(8).buffer), n = w.reduce((n, x) => n + (x !== 0), 0);
  return (n ? tr('A memory card. {0} of its {1} words are not zero.', n, w.length) : tr('An empty memory card.')) + ' ' + tr('Run starts with a copy of it, each time the same. Card to project, below the picture, puts the card here as the program has left it.');
}

// ---- running, and the debugger ----
const emulator = () => window.v32emu;
let stoppedAt = null, starting;
async function run() {
  const r = await build();
  if (!r || !r.ok) return;
  wide(false); await starting;
  if (!emulator()) return tell(tr('No emulator'), tr('embed.js did not load; it belongs beside ide.js.'));
  const rom = packing() && packing().packrun ? await compressed(r) : r.rom; if (!rom) return;
  stoppedAt = null;
  const d = emulator().debug, extra = { ...r.debug };
  for (const f in files) if (isText(f)) extra[nameOf(f)] = files[f];
  if (d.state() === 1) d.stop();
  if (d.state() !== 0) { d.key('b'); }                  // a new cartridge begins without what was set for the old one
  await emulator().load(r.base + '.v32', rom, extra, cardFor(r.base));
  await sync(true);
}
on('run', run);
// In the window of the v32emu that serves this page: the cartridge, and for its debugger the maps and the sources
async function runInWindow() {
  const r = await build();
  if (!r || !r.ok) return;
  const rom = packing() && packing().packrun ? await compressed(r) : r.rom; if (!rom) return;
  if (emulator()) emulator().pause(true);               // one of the two at a time, or both would be heard
  const extra = { ...r.debug };
  for (const f in files) if (isText(f)) extra[nameOf(f)] = files[f];
  const stops = Object.entries(breaks()).flatMap(([f, l]) => l.map(n => `${nameOf(f)}:${n}\n`)).join('');
  if (stops) extra[r.base + '.breakpoints'] = new TextEncoder().encode(stops);
  const card = cardFor(r.base); if (card) extra[r.base + '.memc'] = card;
  try { await LOCAL.run([[r.base + '.v32', rom], ...Object.entries(extra).filter(([f]) => f[0] !== '.')]); $('result').textContent = tr('Built, and running in v32emu’s window'); } catch (e) { tell(tr('Not started'), e.message); }
}
if (LOCAL && !STORE) on('window', runInWindow);
// The editor's breakpoints to the debugger's list. It takes commands only while stopped, so a running program is stopped for a moment
let syncing = Promise.resolve();
const sync = after => syncing = syncing.then(() => syncNow(after)).catch(e => console.warn(e));
async function syncNow(after) {
  const d = emulator().debug, was = d.state();
  if (was === 0 && (!Object.values(breaks()).some(l => l.length) || !last || !last.ok)) return;
  quiet = true;
  if (was === 0) d.open(); else if (was === 1) d.stop();
  for (let i = 0; i < 100 && d.state() !== 2; i++) await new Promise(ok => setTimeout(ok, 10));
  if (d.state() !== 2) { quiet = false; return; }
  d.ask('set mode = src');
  for (let i = (d.ask('break').match(/^\s*\[\d+\]/gm) || []).length; i > 0; i--) d.ask('unbreak 0');
  for (const f in breaks()) for (const n of breaks()[f]) {
    const said = d.ask(`break ${nameOf(f)}:${n}`), m = /using line (\d+)/.exec(said);
    if (!/\[break\] 0x/.test(said)) $('log').textContent += '\n' + tr('no breakpoint at {0}:{1}: {2}', f, n, said.split('\n')[0]);
    else if (m) $('log').textContent += '\n' + tr('the breakpoint at {0}:{1} stops at line {2}, the next one with code', f, n, m[1]);
  }
  quiet = false;
  if (after || was !== 2) d.ask('continue');
}
let quiet = false;
function debugState(state) {
  if (quiet) return;
  const w = state === 2 ? emulator().debug.where() : '', m = /^(.*):(\d+)/.exec(w);
  stoppedAt = m ? { file: m[1], line: +m[2] } : null;
  if (stoppedAt) go(stoppedAt.file, stoppedAt.line);
  if (asText) paint();
}
function debugKey(c) { return () => { const d = emulator() && emulator().debug; if (d && (d.state() || c === 'b')) d.key(c); return true; }; }

// ---- the emulator, from embed.js, in its own part of the page ----
function startEmulator() {
  const slot = el(`<div data-v32emu data-features="${esc((set.features || '-open,-reload') + (/^[^-]/.test(set.features || '') ? '' : ',-language'))}" data-storage="${esc(drawer ? drawer + '#ide' : 'ide')}"></div>`);
  if (set.bios) slot.dataset.bios = set.bios;
  if (set.lang) slot.dataset.lang = set.lang;
  if ('fixedRng' in set) slot.dataset.fixedRng = set.fixedRng;
  $('machine').append(slot);
  return new Promise((ok, no) => {
    const s = document.createElement('script');
    if (window.V32EMU_EMBED) s.textContent = window.V32EMU_EMBED; else { s.src = new URL('embed.js', here.src || location.href).href; s.onerror = () => no(new Error(tr('embed.js is not beside ide.js'))); }
    s.onload = ok; document.head.append(s); if (window.V32EMU_EMBED) ok();
  }).then(() => {
    let seen = '';
    emulator().debug.changed = debugState;
    const after = slot.querySelector('[data-id=save]');
    if (after && may.add) { const b = el(`<button title="${tr('The memory card, as a file of the project: Run then starts with it')}">${tr('Card to project')}</button>`); b.onclick = () => takeCard(); after.after(b); }
    setInterval(() => {                                 // a step ends where it began for the emulator: stopped. So look where
      const d = emulator().debug, w = d.state() === 2 && !quiet ? d.where() : '';
      if (w !== seen) { seen = w; if (w) debugState(2); }
    }, 100);
    return emulator().ready();
  });
}

(async () => {
  const names = shown => { const mine = new Set(), lua = /\.(lua|p8)$/i.test(shown), basic = /\.(bas|bi)$/i.test(shown); for (const f in files) if (basic) { if (/\.(bas|bi)$/i.test(f)) for (const m of text(files[f]).matchAll(/^[ \t]*(?:SUB|FUNCTION|CONST|TYPE|DIM(?:[ \t]+SHARED)?)[ \t]+(\w+[$%&!#]?)/gmi)) mine.add(m[1]); } else if (lua && /\.(lua|p8)$/i.test(f)) for (const m of text(files[f]).matchAll(/\bfunction\s+([\w.:]+)|^[ \t]*(?:local\s+)?(\w+)\s*=[^=]|^--#(?:texture|sound|tilemap|tone)\s+(\w+)/gm)) mine.add(m[1] || m[2] || m[3]); else if (!lua && /\.(c|h|cs|cpp|cc|cxx|hpp|hh|hxx|asm|inc)$/i.test(f)) for (const m of text(files[f]).matchAll(/^[ \t]*(?:#\s*define\s+(\w+)|(?:[\w*]+\s+)+\*?(\w+)\s*\(|(\w+):)/gm)) mine.add(m[1] || m[2] || m[3]); return [...mine].map(label => ({ label, type: 'variable' })); };
  editor = V32EDITOR.make($('editor'), {
    changed, breaksChanged(lines) { if (!file) return; if (lines.length) breaks()[file] = lines; else delete breaks()[file]; remember(); if (emulator() && last && last.ok) sync(false); },
    words: words = f => [...(/\.(asm|inc)$/i.test(f) ? known : /\.(lua|p8)$/i.test(f) ? luaWords : /\.cs$/i.test(f) ? csWords : /\.(bas|bi)$/i.test(f) ? basWords : /\.(cpp|cc|cxx|hpp|hh|hxx)$/i.test(f) ? [...headers, ...cxxWords] : headers), ...names(f)],
    keys: { ...(LOCAL ? { 'Mod-Shift-Enter': () => { localIs.window ? runInWindow() : run(); } } : {}), 'Mod-Enter': run, 'Mod-b': build, 'Mod-s': () => { save(); }, F1: () => { look(); }, F9: debugKey('b'), F10: debugKey('x'), 'Shift-F10': debugKey('z'), 'Ctrl-F10': debugKey('g') }
  });
  addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && !e.defaultPrevented && (e.key === 'Enter' || e.key === 'b' && !(viNow && !e.metaKey && e.target.closest('.editor'))) && !e.target.closest('.machine, dialog')) { e.preventDefault(); e.key === 'b' ? build() : e.shiftKey && LOCAL && localIs.window ? runInWindow() : run(); } });
  if (viWanted()) vi(true);
  startWorker(); request({ headers: true }).then(h => { if (h.c) { headers = h.c; luaWords = h.lua; csWords = h.cs; cxxWords = h.cxx; basWords = h.bas; } });
  try { db = await open(); } catch (e) { if (!STORE) return tell(tr('Nothing can be kept here'), tr('This browser does not let the page store files ({0}). A private window may be the reason.', e && e.message)); }
  if (LOCAL) {
    const without = t => { $('saved').textContent = t; $('saved').classList.add('lost'); if (STORE) box.querySelector('main').inert = true; };      // nothing typed that could not be saved
    try { localIs = await LOCAL.start(signIn); } catch (e) { without(e.message); return tell(STORE ? tr('The server’s folders are not there') : tr('No folders'), e.message); }
    if (!localIs) return without(tr('Not signed in: load the page again to do it'));
    if (localIs.user) $('projects').setAttribute('aria-label', tr('Projects of {0} on the server', localIs.user));
    $('window').hidden = !localIs.window || !may.build; $('new').title = tr('A new project, as a folder in {0}', localIs.made);
  }
  // a page for an assignment: data-project="NAME" data-files="main.c,ball.png", beside the page; copied into the browser the first time
  if (set.project && set.files && !(await kept.projects()).includes(set.project)) {
    const got = {}, missing = [];
    for (const u of set.files.split(',').map(s => s.trim()).filter(Boolean)) {
      const built = (window.v32files || {})[u];
      if (built) got[usable(u)] = Uint8Array.from(atob(built), c => c.charCodeAt(0));
      else try { const r = await fetch(u, { cache: 'no-cache' }); if (!r.ok) throw 0; got[usable(u)] = new Uint8Array(await r.arrayBuffer()); } catch (e) { missing.push(u); }
    }
    if (missing.length) tell(tr('Some files did not load'), missing.join(', '));
    if (Object.keys(got).length) await create(set.project, got, { options: 'stock' in set ? { stock: true } : {} });
  }
  if (!name) {
    const l = await kept.projects(); let recent; try { recent = localStorage.getItem('v32ide:' + drawer); } catch (e) {}
    if (l.length) await openProject(set.project && l.includes(set.project) ? set.project : LOCAL && !STORE && localIs.asked ? l[0] : l.includes(recent) ? recent : l[0]); else if (!(PART('reader') && set.open && await firstExample())) await begin();
if (wrongs.length) tell(tr('This page has a mistake'), wrongs.join('\n'));
  }
  // #read=v32cc/07-graphics.md opens the tutorials there, #open=v32cc/examples/hello/hello.c a program of theirs; data-read="PAGE" on the page's <div> the tutorials for a new visitor
  if (PART('reader') && may.read) {
    const said = new URLSearchParams(location.hash.slice(1)), to = said.get('read'); let was = null; try { was = localStorage.getItem('v32ide-reading:' + drawer); } catch (e) {}
    if (to || was || was === null && set.read || said.get('open') || !$('reader').hidden) { reading(true); reader.show(to || undefined); }
    if (said.get('open')) reader.ready().then(l => { const s = l && l.projects[said.get('open')]; if (s) openExample(said.get('open'), s, l); });
  }
  starting = startEmulator().catch(e => { $('machine').append(el(`<p class="dim">${esc(e.message)}</p>`)); });
  window.v32ide = { build, run, files: () => files, result: () => last, studio, settled, reader: () => reader, look, stoppedAt: () => stoppedAt, editor, words, products, bytes: () => viewer };
})();
})();
