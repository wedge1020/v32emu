// v32emu in a page. embed.js is this file with page.css, StubBios and the emulator itself inside, so that any
// page can load it with one <script>, from any server or from disk. See docs/WEB.md for the attributes.
//
//   <div data-v32emu data-cart="game.v32" data-features="restart,fullscreen,sound"></div>
//   <script src="https://server/v32emu/embed.js"></script>
//
// Files are named relative to the page, not to embed.js. What must last (a BIOS, the memory cards) is kept in
// this browser's IndexedDB.
(() => {
const box = document.querySelector('[data-v32emu]') || document.body.appendChild(document.createElement('div'));
const set = { ...box.dataset };                        // cart, bios, card, features, fixedRng, hostMath, turbo, storage, options, title,
                                                       // keyboard, mouse, dev-0 to dev-3, debug, play, picture
if ('options' in set)                                  // the page lets its address choose: ?cart=game.v32&features=-panel
  for (const [k, v] of new URLSearchParams(location.search)) set[k.replace(/-(.)/g, (m, c) => c.toUpperCase())] = v;

const { tr } = V32LANG; V32LANG.choose(set.lang);

// ---- features: "a,b" only these, "-a,-b" all but these. A page with a cartridge of its own does not open others
// unless it says so ----
const all = ['open', 'reload', 'restart', 'panel', 'random', 'trace', 'fullscreen', 'sound', 'card', 'devices', 'debugger', 'status', 'pad', 'language'];
const list = (set.features || '').split(',').map(s => s.trim()).filter(Boolean);
const only = list.filter(s => s[0] !== '-');
const has = f => list.includes('-' + f) ? false : only.length ? only.includes(f) : f === 'open' ? !set.cart : f === 'language' ? !set.lang : true;

box.classList.add('v32emu');
if ('whole' in set) box.classList.add('whole');
const style = document.createElement('style');
style.textContent = V32EMU_CSS;
document.head.append(style);
const button = (f, id, text, title) => has(f) ? `<button data-id="${id}" title="${title || ''}">${text}</button>` : '';
// before a page's own cartridge, with data-play: the logo, the game's name, its picture faded behind them, the version
const splash = 'play' in set && !!set.cart, LOGO = '<svg class="logo" viewBox="0 0 15 5" role="img" aria-label="V32" shape-rendering="crispEdges"><path d="M0 0h1v1h-1zM4 0h1v1h-1zM0 1h1v1h-1zM4 1h1v1h-1zM0 2h1v1h-1zM4 2h1v1h-1zM1 3h1v1h-1zM3 3h1v1h-1zM2 4h1v1h-1z"/><path class="n" d="M6 0h1v1h-1zM7 0h1v1h-1zM8 0h1v1h-1zM9 0h1v1h-1zM9 1h1v1h-1zM7 2h1v1h-1zM8 2h1v1h-1zM9 2h1v1h-1zM9 3h1v1h-1zM6 4h1v1h-1zM7 4h1v1h-1zM8 4h1v1h-1zM9 4h1v1h-1zM11 0h1v1h-1zM12 0h1v1h-1zM13 0h1v1h-1zM14 0h1v1h-1zM14 1h1v1h-1zM11 2h1v1h-1zM12 2h1v1h-1zM13 2h1v1h-1zM14 2h1v1h-1zM11 3h1v1h-1zM11 4h1v1h-1zM12 4h1v1h-1zM13 4h1v1h-1zM14 4h1v1h-1z"/><path class="plus" d="M17 0h1v1h-1zM16 1h3v1h-3zM17 2h1v1h-1z"/></svg>';
box.innerHTML = `
<div class="screen">
  <canvas id="canvas" tabindex="0" aria-label="${tr('Vircon32 screen')}"></canvas>
  <div class="loading" data-id="loading" role="status" hidden><span></span><progress></progress></div>
  <button class="quiet" data-id="quiet" hidden>${tr('Click for sound')}</button>
  <div class="start${splash ? ' splash' : ''}" data-id="start">${splash ? `<img data-id="picture" alt="" hidden>${LOGO}<h2 data-id="name"></h2>` : ''}${button('open', 'open', tr('Open a cartridge (.v32)')).replace('<button', '<button class="main"')}<p data-id="hint">${tr('Loading the emulator…')}</p>${splash ? `<small>v32emu ${V32EMU_VERSION}</small>` : ''}</div>
</div>
${has('pad') ? `<div class="pad" aria-label="${tr('On-screen gamepad')}">
  <div class="cross"><button data-b="9">L</button><button data-b="2">▲</button><button data-b="10">R</button><button data-b="0">◀</button><button data-b="3">▼</button><button data-b="1">▶</button></div>
  <div class="mid"><button data-b="4">Start</button><button data-id="arrange" title="${tr('Arrange the buttons')}" aria-label="${tr('Arrange the buttons')}">⇄</button></div>
  <div class="four"><button data-b="7">X</button><button data-b="8">Y</button><button data-b="5">A</button><button data-b="6">B</button></div>
</div>
<div class="devices" data-id="padlist" hidden>
  ${[['dir', tr('Directions'), [['cross', tr('cross')], ['keys', tr('like the keys W A S D')]]],
     ['lr', tr('L and R'), [['sides', tr('one on each side')], ['left', tr('both with the directions')], ['right', tr('both with X Y A B')]]],
     ['four', 'X Y A B', [['diamond', tr('diamond')], ['square', tr('square, like the keys A S Z X')]]]].map(([id, name, l]) => `<label>${name}
    <select data-pad="${id}"><option value="">${tr('to suit the screen')}</option>${l.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label>`).join('')}
</div>` : ''}
<nav>
  ${button('open', 'cart', tr('Open…'), tr('A cartridge or BIOS; with a V32TRACE meta and labels file if you like'))}
  ${button('reload', 'reload', tr('Reload'), tr('Read the cartridge again and start it: after a new build'))}
  ${button('restart', 'restart', tr('Restart'), 'F2, Ctrl+R')}
  ${button('panel', 'panel', tr('Debug panel'), tr('` (the key left of 1)'))}
  ${button('fullscreen', 'full', tr('Full screen'))}
  ${button('sound', 'mute', tr('Mute'))}
  ${'download' in box.dataset && set.cart ? `<button data-id="download" title="${tr('This game as a cartridge (.v32), for the Vircon32 emulator on your computer')}">${tr('Download')}</button>` : ''}
  ${button('card', 'save', tr('Save card'), tr('The memory card, to a file'))}
  ${button('card', 'load', tr('Load card'), tr('The memory card, from a file'))}
  ${button('devices', 'devices', tr('Devices'), tr('Keyboard, mouse, disks and a terminal for programs that use v32io and v32dev'))}
  ${button('debugger', 'debugger', tr('Debugger'), tr("F9: v32sim's debugger. Open NAME.vbin.debug, NAME.asm.debug, NAME.vbin.vars and the sources together with the cartridge for names and lines"))}
  ${button('random', 'random', tr('Fix random'), tr('F6: the same random numbers whatever seed the program takes, for tests'))}
  ${button('trace', 'trace', tr('Record trace'), tr("V32TRACE (F7); F8 sets a marker. Needs the translator's .v32trace.meta and .labels.txt"))}
  <span class="status" data-id="status"></span>
  ${has('language') ? `<select data-id="language" title="${tr('Language')}" aria-label="${tr('Language')}">${V32LANG.options()}</select>` : ''}
</nav>
<div class="devices" data-id="devicelist" hidden>
  ${['keyboard', 'mouse'].map(d => `<label>${d === 'keyboard' ? tr('Keyboard (v32kbd)') : tr('Mouse (v32mouse)')}
    <select data-id="${d}"><option value="-1">${d === 'keyboard' ? tr('plays gamepad 1') : tr('not used')}</option>${[1, 2, 3, 4].map(n => `<option value="${n - 1}">${tr('on gamepad {0}', n)}</option>`).join('')}</select></label>`).join('')}
  ${[0, 1, 2, 3].map(n => `<label>${tr('v32dev channel {0}', n)}
    <select data-dev="${n}"><option value="">${tr('nothing')}</option><option value="host">${tr('terminal')}</option><option value="echo">${tr('echo')}</option>
      <option value="disk">${tr('disk image…')}</option><option value="bytes">${tr('file, a byte per word…')}</option><option value="new">${tr('new disk (8 MB)')}</option></select>
    <button data-saved="${n}" hidden>${tr('Save to a file')}</button></label>`).join('')}
</div>
<div class="terminal debugger" data-id="debugpane" hidden>
  <div><button data-do="b" data-id="go" title="F9">${tr('Continue')}</button><button data-do="z" title="${tr('Shift+F10: into calls')}">${tr('Step')}</button><button data-do="x" title="${tr('F10: over calls')}">${tr('Next')}</button><button data-do="g" title="${tr('Ctrl+F10: to the end of this function')}">${tr('Finish')}</button><button data-id="leave" title="${tr('Go on without the debugger')}">${tr('Close')}</button></div>
  <pre role="log" aria-label="${tr('Debugger')}"></pre><input data-id="debugline" aria-label="${tr('A debugger command')}" placeholder="${tr('v32sim&gt; a command (help lists them); Enter alone repeats a step')}" autocomplete="off" autocapitalize="off" spellcheck="false">
</div>
<div class="terminals" data-id="terminals"></div>
<input type="file" data-id="diskfile" hidden>
<input type="file" data-id="file" multiple hidden>
<input type="file" data-id="tracefiles" accept=".meta,.txt" multiple hidden>
<input type="file" data-id="cardfile" accept=".memc" hidden>`;
const $ = id => box.querySelector(`[data-id="${id}"]`), canvas = box.querySelector('canvas');
const click = (id, f) => { const b = $(id); if (b) b.onclick = f; };
if (!box.querySelector('nav button') && !has('status')) box.querySelector('nav').hidden = true;

// Pages of several people can share one server (and so one IndexedDB): each folder of pages has its own drawer
const storage = 'storage' in set ? set.storage : location.pathname.replace(/[^/]*$/, '');
const keepAt = '/keep' + (storage ? '/' + encodeURIComponent(storage) : '');
let cardFrom = '/cards/', cardName = null, ready = false, savedAt = '', waiting = null, haveBios = false, again = null;

window.Module = {
  canvas, noExitRuntime: true,
  printErr: t => console.warn(t),
  onAbort: why => { $('start').hidden = false; hint(tr('The emulator stopped: {0}. Reload the page to go on.', why)); },
  preRun: [() => {
    const { FS, IDBFS } = Module;
    FS.mkdir('/trace'); FS.mkdir('/trace/out');
    FS.mkdirTree(keepAt); FS.mount(IDBFS, {}, keepAt);
    Module.addRunDependency('keep');
    FS.syncfs(true, err => {
      if (err) console.warn('nothing can be kept in this browser:', err);
      if (!FS.analyzePath(keepAt + '/cards').exists) FS.mkdir(keepAt + '/cards');
      FS.symlink(keepAt + '/cards', '/cards');
      if (!FS.analyzePath(keepAt + '/disks').exists) FS.mkdir(keepAt + '/disks');
      FS.symlink(keepAt + '/disks', '/disks');
      Module.removeRunDependency('keep');
    });
  }],
  onRuntimeInitialized: () => setTimeout(started, 0)          // after main() has set the window up
};
const call = (name, type, ...args) => Module.ccall(name, type, args.map(a => typeof a === 'string' ? 'string' : 'number'), args);
const command = c => { call('v32web_command', null, c.charCodeAt(0)); canvas.focus(); };
// What is new here goes to the database. Not with FS.syncfs(false), which also deletes what this page does not know: another tab may have put it there
const keep = () => new Promise(done => {
  const { IDBFS } = Module, mount = { mountpoint: keepAt }, end = err => { if (err) console.warn(err); done(); };
  IDBFS.getLocalSet(mount, (e, local) => e ? end(e) : IDBFS.getRemoteSet(mount, (e, remote) => {
    if (e) return end(e);
    const fresh = Object.keys(local.entries).filter(p => !remote.entries[p] || +local.entries[p].timestamp > +remote.entries[p].timestamp);
    if (!fresh.length) return end();
    const t = remote.db.transaction([IDBFS.DB_STORE_NAME], 'readwrite'), store = t.objectStore(IDBFS.DB_STORE_NAME);
    t.oncomplete = () => end(); t.onerror = t.onabort = () => end(t.error);
    for (const p of fresh) IDBFS.loadLocalEntry(p, (e, entry) => e ? console.warn(e) : IDBFS.storeRemoteEntry(store, p, entry, e => e && console.warn(e)));
  }));
});
// ... and back: what another tab has kept since this page began
const renew = async () => { await keep(); await new Promise(done => Module.FS.syncfs(true, err => { if (err) console.warn(err); done(); })); };
const hint = t => { $('hint').textContent = t; return false; };
const signature = b => String.fromCharCode(...b.subarray(0, 8));
const stem = name => name.replace(/\.[^.]*$/, '');
const base = url => decodeURIComponent(url.split(/[?#]/)[0].split('/').pop());

function insert(name, bytes) {
  const p = Module._malloc(bytes.length);
  if (!p) return hint(tr('Not enough memory for this cartridge.'));
  Module.HEAPU8.set(bytes, p);
  const ok = call('v32web_insert', 'number', name, p, bytes.length);
  Module._free(p);
  return ok;
}

// A file named by the page. Pages opened from disk may not read their neighbours, so a file can also come as a
// script, made by tools/v32page.py: it puts the bytes into window.v32files.
async function fetchBytes(url, progress) {
  const built = (window.v32files || {})[url];
  if (built) return Uint8Array.from(atob(built), c => c.charCodeAt(0));
  try { const r = await fetch(url, { cache: 'no-cache' }); if (r.ok) return progress ? await follow(r, progress) : new Uint8Array(await r.arrayBuffer()); } catch (e) {}
  return null;
}
const cartTitle = b => signature(b) === 'V32-CART' ? new TextDecoder().decode(b.subarray(16, 80)).split('\0')[0].trim() : '';
// a compressed cartridge (v32pack): the logo gets a small plus
const compressed = b => b.length >= 128 && signature(b) === 'V32-CART' && b[12] === 1 && String.fromCharCode(...b.subarray(120, 123)) === 'PCK';
const named = b => { if (splash && compressed(b)) { const l = box.querySelector('.logo'); l.classList.add('packed'); l.setAttribute('aria-label', tr('V32, compressed cartridge')); } if (splash && !$('name').textContent) $('name').textContent = cartTitle(b); };
if (splash) {
  $('name').textContent = set.title || '';             // else the cartridge's own title, once its first bytes are here
  if (set.picture) {
    const built = (window.v32files || {})[set.picture], p = $('picture');
    p.onload = () => p.hidden = false;                 // one that is missing leaves the plain background
    p.src = built ? `data:image/${/\.svg$/i.test(set.picture) ? 'svg+xml' : 'png'};base64,${built}` : set.picture;
  }
}
async function follow(r, progress) {                   // the bytes, telling how many have come
  const total = r.headers.get('Content-Encoding') ? 0 : +r.headers.get('Content-Length') || 0, parts = [];
  let n = 0;
  for (const from = r.body.getReader(); ;) {
    const { done, value } = await from.read();
    if (done) break;
    parts.push(value); n += value.length; if (parts.length === 1 && n >= 128) named(value); progress(n, n <= total ? total : 0);
  }
  const all = new Uint8Array(n); n = 0;
  for (const p of parts) { all.set(p, n); n += p.length; }
  return all;
}
const mb = n => (n / 1048576).toFixed(1);
function loading(name, n = 0, total = 0) {             // '': no longer
  const l = $('loading'), bar = l.querySelector('progress');
  l.hidden = !name;
  if (!name) return;
  l.querySelector('span').textContent = tr('Loading {0}…', name) + (total ? ' ' + tr('{0} of {1} MB', mb(n), mb(total)) : n ? ' ' + tr('{0} MB', mb(n)) : '');
  if (total) { bar.max = total; bar.value = n; } else bar.removeAttribute('value');
}

async function started() {
  call('v32web_language', null, V32LANG.now());        // the program's own texts in the page's language
  if (list.length || set.cart) call('v32web_features', null, all.filter(has).join(',') || 'none');
  if (set.fixedRng !== undefined) call('v32web_fix_random', null, +set.fixedRng || 1);
  if ('hostMath' in set) call('v32web_host_math', null, 1);
  if ('turbo' in set) call('v32web_turbo', null, 1);
  if ('play' in set && set.cart) await new Promise(go => {      // a click first: only then do browsers let a page make a sound
    const b = document.createElement('button'); b.className = 'main'; b.textContent = set.play || tr('Play');
    b.onclick = () => { b.remove(); go(); };
    hint(''); $('hint').before(b); b.focus();
  });
  // the BIOS: the page's, else the one this browser was given, else StubBios
  let bios = await first.bios;
  if (!bios) try { bios = Module.FS.readFile(keepAt + '/bios.v32'); } catch (e) {}
  if (!bios) bios = new Uint8Array(await new Response(new Blob([Uint8Array.from(atob(V32EMU_BIOS), c => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  haveBios = !!insert('bios.v32', bios);
  ready = true;
  hint(has('open') ? tr('Or drop it anywhere on this page. Arrows, Enter = Start, X = A, Z = B, S = X, A = Y, Q = L, W = R. Controllers work too.') : '');
  if (waiting) return open(waiting.name, waiting.bytes, waiting.card);
  if (set.cart) loadCart();
}

// The page's own cartridge begins to load with the page, beside the emulator. If it is not there yet when the emulator is,
// the BIOS starts all the same, as if it were, and waits for it only when it gets to it
const fetchCart = () => { const name = stem(base(set.cart)), l = { bytes: null, done: false }; loading(name); l.coming = fetchBytes(set.cart, (n, total) => loading(name, n, total)).then(b => { l.done = true; loading(''); if (b) named(b); return l.bytes = b; }); return l; };
const first = { cart: set.cart ? fetchCart() : null, bios: set.bios ? fetchBytes(set.bios) : null };
let loads = 0;
async function loadCart() {                            // and its card the first time
  const load = first.cart || fetchCart(), name = base(set.cart), turn = ++loads;
  first.cart = null; again = null;
  const card = '/cards/' + stem(name) + '.memc';
  if (set.card && !Module.FS.analyzePath(card).exists) {
    const b = await fetchBytes(set.card);
    if (b && validCard(b)) Module.FS.writeFile(card, b); else console.warn('not a memory card:', set.card);
  }
  await pageDevices();
  if (!load.done && haveBios) {
    recallDevices(stem(name) + '.memc');
    call('v32web_expect', null, '/trace/' + name);
    cardName = null; $('start').hidden = true; canvas.focus();
  }
  const bytes = await load.coming;
  if (turn !== loads) return;                          // another one was opened, or Reload pressed again
  if (bytes) await open(name, bytes);
  else {
    if (haveBios) call('v32web_expect', null, '');
    cardName = null; $('start').hidden = false;
    hint(location.protocol === 'file:' ? tr('Could not load {0}. A page opened from disk cannot read files beside it: put both on a web server, or let tools/v32page.py make the page.', set.cart) : tr('Could not load {0}.', set.cart));
  }
  again = loadCart;
}

async function open(name, bytes, card) {
  if (!ready) { waiting = { name, bytes, card }; return; }
  const kind = signature(bytes);
  if (kind !== 'V32-CART' && kind !== 'V32-BIOS') { $('start').hidden = false; return hint(tr('{0} is not a Vircon32 ROM.', name)); }
  if (kind === 'V32-CART' && cardName !== null && stem(name) + '.memc' !== cardName) await renew();
  if (kind === 'V32-CART') {                           // a card that came with the cartridge is a copy for now, and not kept: the one kept here is left alone
    cardFrom = card ? '/given/' : '/cards/';
    if (card) { Module.FS.mkdirTree('/given'); Module.FS.writeFile('/given/' + stem(name) + '.memc', card); }
    call('v32web_card', null, card ? '/given/' + stem(name) + '.memc' : '');
  }
  if (kind === 'V32-CART') { placeTraceFiles(name); if (set.debug && !again) await pageDebugFiles(); recallDevices(stem(name) + '.memc'); }
  if (!insert(kind === 'V32-CART' ? '/trace/' + name : name, bytes)) { $('start').hidden = false; return hint(call('v32web_error', 'string')); }
  if (kind === 'V32-BIOS') {
    Module.FS.writeFile(keepAt + '/bios.v32', bytes); keep();
    haveBios = true;
    if (!cardName) return hint(tr('The BIOS is in. Now open a cartridge.'));
  } else {
    cardName = stem(name) + '.memc';
    if ('whole' in set) document.title = (set.title || stem(name)) + ' - v32emu';
  }
  $('start').hidden = true;
  canvas.focus();
}

// V32TRACE: the translator's two files, given with the cartridge or later, go where the recorder looks for them
let meta = null, labels = null;
function placeTraceFiles(name) {
  for (const [bytes, end] of [[meta, '.v32trace.meta'], [labels, '.labels.txt']])
    if (bytes) Module.FS.writeFile('/trace/' + stem(name) + end, bytes);
}
async function readFiles(list) {                       // any of: cartridge or BIOS, .v32trace.meta, .labels.txt, what the debugger reads
  const files = [...list], rom = files.find(f => /\.(v32z?|z32)$/i.test(f.name)) || (files.length === 1 && !/\.(meta|txt|debug|vars|sym|asm|c|h|lua)$/i.test(files[0].name) ? files[0] : null);
  if (rom && files.length === 1) meta = labels = null;
  for (const f of files) if (f !== rom) {
    const bytes = new Uint8Array(await f.arrayBuffer());
    if (/\.meta$/.test(f.name)) meta = bytes; else if (/\.labels\.txt$/.test(f.name)) labels = bytes;
    else Module.FS.writeFile('/trace/' + f.name, bytes);
  }
  if (!rom) { if (cardName) placeTraceFiles(cardName); return; }
  loads++; loading(stem(rom.name));
  try { await open(rom.name, new Uint8Array(await rom.arrayBuffer())); } finally { loading(''); }
}
let recording = false;
function traceChanged() {                              // also when F7 did it
  const now = !!call('v32web_recording', 'number');
  if (now === recording) return;
  recording = now;
  if ($('trace')) $('trace').textContent = now ? tr('Stop trace') : tr('Record trace');
  if (now) return;
  for (const f of Module.FS.readdir('/trace/out').filter(f => /_latest\./.test(f)))
    download(f, Module.FS.readFile('/trace/out/' + f));
}
const toggleTrace = () => { command('t'); traceChanged(); };
click('trace', () => { if (!cardName) return; if (recording || (meta && labels)) toggleTrace(); else $('tracefiles').click(); });
$('tracefiles').onchange = async e => { await readFiles(e.target.files); e.target.value = ''; if (meta && labels) toggleTrace(); };

function download(name, bytes) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([bytes]));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
// The game to take home, if the page offers it. data-download="FILE or address": that one, such as the ordinary cartridge where the page plays a compressed
// one. Without a value: what the page plays, and if that is compressed, the ordinary cartridge made from it here. Never from the page's address (data-options)
click('download', async () => {
  const want = box.dataset.download, b = $('download');
  if (want) {
    const built = (window.v32files || {})[want], a = document.createElement('a');
    if (built) return download(base(want), await fetchBytes(want));
    a.href = want; if (!/^https?:$|^file:$/.test(a.protocol)) return;
    a.download = base(want); if (!/\.(v32z?|z32|zip|7z|gz)$/i.test(base(want))) { a.target = '_blank'; a.rel = 'noopener'; }
    return a.click();
  }
  b.disabled = true;
  try {
    let bytes = await fetchBytes(set.cart);
    if (bytes) bytes = ordinary(bytes);
    if (bytes) download(stem(base(set.cart)) + '.v32', bytes); else alert(tr('Could not load {0}.', set.cart));
  } finally { b.disabled = false; }
});
function ordinary(bytes) {                             // format 1.0 as it is; null: it is damaged
  if (bytes[12] !== 1) return bytes;
  const p = Module._malloc(bytes.length); if (!p) return null;
  Module.HEAPU8.set(bytes, p);
  const n = call('v32web_expand', 'number', p, bytes.length), at = call('v32web_expanded', 'number');
  Module._free(p);
  const all = n > 0 ? Module.HEAPU8.slice(at, at + n) : null;
  call('v32web_expand_done', null);
  return all;
}

// ---- opening files. Browsers that can (Chrome, Edge) keep hold of the file itself, so that Reload reads the
// new build; the others hand over a copy ----
async function pick() {
  if (!window.showOpenFilePicker) return $('file').click();
  let handles;
  try { handles = await showOpenFilePicker({ multiple: true }); }
  catch (e) { if (e.name !== 'AbortError') $('file').click(); return; }
  const read = async () => readFiles(await Promise.all(handles.map(h => h.getFile())));
  await read();
  if (handles.some(h => /\.(v32z?|z32)$/i.test(h.name))) again = read;
}
click('open', pick); click('cart', pick);
click('reload', () => again ? again() : command('r'));
$('file').onchange = async e => { if (e.target.files[0]) { again = null; await readFiles(e.target.files); } e.target.value = ''; };
if (has('open')) {
  addEventListener('dragover', e => { e.preventDefault(); box.classList.add('drag'); });
  addEventListener('dragleave', () => box.classList.remove('drag'));
  addEventListener('drop', async e => {
    e.preventDefault(); box.classList.remove('drag');
    if (!e.dataTransfer.files[0]) return;
    again = null;
    const item = e.dataTransfer.items[0], held = item && item.getAsFileSystemHandle && e.dataTransfer.files.length === 1 ? item.getAsFileSystemHandle() : null;
    await readFiles(e.dataTransfer.files);
    const h = held && await held.catch(() => null);
    if (h && h.kind === 'file' && /\.(v32z?|z32)$/i.test(h.name)) again = async () => readFiles([await h.getFile()]);
  });
}

// ---- the other controls ----
// ---- for a page with more in it, such as the IDE: window.v32emu ----
window.v32emu = {
  box, bioses: () => haveBios,
  ready: () => new Promise(done => { const t = setInterval(() => { if (ready) { clearInterval(t); done(); } }, 30); }),
  // a cartridge made in the page, with what the debugger reads: { name: bytes }
  // CARD: the memory card to begin with, instead of the one that is kept here for this name
  async load(name, bytes, extra = {}, card) {
    for (const f of Module.FS.readdir('/trace')) if (f !== 'out' && f[0] !== '.') Module.FS.unlink('/trace/' + f);
    for (const f in extra) Module.FS.writeFile('/trace/' + f.replace(/.*\//, ''), extra[f]);
    again = null; loads++;
    this.pause(false);
    return open(name, bytes, card && validCard(card) ? card : undefined);
  },
  card: () => { try { return cardName && Module.FS.readFile(cardFrom + cardName); } catch (e) { return null; } },      // as the program has left it
  validCard: b => validCard(b),
  pause: yes => { if (ready) call('v32web_pause', null, +yes); },
  debug: {
    changed: null,                                      // called with the state when it changes: 0 off, 1 running, 2 stopped
    state: () => ready ? call('v32web_debug_state', 'number') : 0,
    where: () => call('v32web_debug_where', 'string'),  // 'main.c:12 in main', or ''
    open() { if (this.state() === 0) debugKey('b'); },  // it begins stopped
    stop() { if (this.state() === 1) call('v32web_command', null, 98); },
    say: debugLine,                                     // as if typed
    ask(line) {                                         // a command and its answer, out of the user's sight. Only while stopped
      debugChanged();
      call('v32web_debug_line', null, line);
      return call('v32web_debug_text', 'string');
    },
    key: debugKey
  }
};

if ($('language')) $('language').onchange = async e => { V32LANG.keep(e.target.value); if (ready) { keepCard(); await keep(); } location.reload(); };
for (const [id, c] of [['restart', 'r'], ['panel', 'd'], ['random', 'e']]) click(id, () => command(c));
click('full', () => { box.querySelector('.screen').requestFullscreen(); canvas.focus(); });
// Browsers keep a page silent until the visitor has clicked or pressed a key in it (a controller does not count)
let muted = false;
const sound = () => { const s = window.Module.SDL3; return s && s.audioContext; };
const wake = () => { const a = sound(); if (a && a.state !== 'running') a.resume().catch(() => {}); };
for (const e of ['pointerdown', 'pointerup', 'keydown', 'touchend']) addEventListener(e, wake, true);
$('quiet').onclick = () => { wake(); canvas.focus(); };
setInterval(() => { const a = sound(); $('quiet').hidden = !(a && a.state !== 'running' && $('start').hidden && !muted); $('loading').classList.toggle('held', ready && !!call('v32web_held', 'number')); }, 200);
click('mute', () => { muted = !muted; call('v32web_mute', null, +muted); $('mute').textContent = muted ? tr('Unmute') : tr('Mute'); canvas.focus(); });
for (const b of box.querySelectorAll('[data-b]')) {
  const press = down => e => { e.preventDefault(); call('v32web_button', null, +b.dataset.b, down); };
  b.onpointerdown = press(1); b.onpointerup = b.onpointercancel = b.onpointerleave = press(0);
}
// How they are arranged: the visitor's choice, the same for every page of this site; what is not chosen follows the screen.
// page.css has the places; L and R move into the group that they belong to
if (has('pad')) {
  const pad = box.querySelector('.pad'), selects = [...box.querySelectorAll('select[data-pad]')], small = matchMedia('(max-width: 600px), (max-height: 500px)'), low = matchMedia('(max-height: 500px)');
  let mine = {}; try { mine = JSON.parse(localStorage.getItem('v32emu-pad')) || {}; } catch (e) {}
  const arrange = () => {
    const now = { dir: mine.dir || (low.matches ? 'keys' : 'cross'), lr: mine.lr || (small.matches ? 'sides' : 'left'), four: mine.four || (low.matches ? 'square' : 'diamond') };
    Object.assign(pad.dataset, now);
    const [cross, four] = ['.cross', '.four'].map(c => pad.querySelector(c)), [l, r] = [9, 10].map(n => pad.querySelector(`[data-b="${n}"]`));
    (now.lr === 'right' ? four : cross).prepend(l); (now.lr === 'left' ? cross : four).append(r);
  };
  for (const s of selects) {
    s.value = mine[s.dataset.pad] || ''; if (s.selectedIndex < 0) { delete mine[s.dataset.pad]; s.value = ''; }
    s.onchange = () => { mine[s.dataset.pad] = s.value; try { localStorage.setItem('v32emu-pad', JSON.stringify(mine)); } catch (e) {} arrange(); };
  }
  small.addEventListener('change', arrange); low.addEventListener('change', arrange); arrange();
  click('arrange', () => { $('padlist').hidden = !$('padlist').hidden; });
  // Not beside a real keyboard. A browser does not tell whether there is one, so the first key says it, and a finger on the picture takes it back.
  // Keys in a text field do not count (the keyboard on the screen types there), nor do a phone's own buttons
  const show = yes => {
    if (pad.hidden === !yes) return;
    pad.hidden = !yes; if (!yes) { $('padlist').hidden = true; if (ready) for (const b of pad.querySelectorAll('[data-b]')) call('v32web_button', null, +b.dataset.b, 0); }
  };
  addEventListener('keydown', e => { if (e.code && !/^(Unidentified|Audio|Media|Volume|Power|Browser|Launch)/.test(e.code) && !e.target.closest?.('input, textarea, select, [contenteditable]')) show(false); }, true);
  box.querySelector('.screen').addEventListener('pointerdown', e => { if (e.pointerType === 'touch') show(true); }, true);
}

// ---- the debugger: v32sim's, whose answers and commands go through this pane ----
async function pageDebugFiles() {                      // data-debug="game.vbin.debug,game.asm.debug,game.c": beside the page
  for (const url of set.debug.split(',').map(s => s.trim()).filter(Boolean)) {
    const bytes = await fetchBytes(url);
    if (bytes) Module.FS.writeFile('/trace/' + base(url), bytes); else console.warn('could not load ' + url);
  }
}
const pane = $('debugpane'), log = pane.querySelector('pre'), line = $('debugline'), typed = [];
let debugState = 0, back = -1;
function tell(text) { log.textContent = (log.textContent + text).slice(-200000); log.scrollTop = log.scrollHeight; }
function debugChanged() {
  const text = call('v32web_debug_text', 'string'), now = call('v32web_debug_state', 'number');
  if (text) tell(text);
  if (now === debugState) return;
  const was = debugState; debugState = now;
  pane.hidden = !now;
  $('go').textContent = now === 2 ? tr('Continue') : tr('Stop');
  line.disabled = now !== 2;
  if (window.v32emu.debug.changed) window.v32emu.debug.changed(now); else if (now === 2) line.focus(); else if (was === 2) canvas.focus();
}
function debugKey(c) { call('v32web_command', null, c.charCodeAt(0)); debugChanged(); }
click('debugger', () => { if (cardName) debugKey('b'); });
for (const b of pane.querySelectorAll('[data-do]')) b.onclick = () => { if (debugState === 2 && b.dataset.do !== 'b') tell('v32sim> ' + { z: 'step', x: 'next', g: 'finish' }[b.dataset.do] + '\n'); debugKey(b.dataset.do); };
function debugLine(text) { tell('v32sim> ' + text + '\n'); call('v32web_debug_line', null, text); debugChanged(); }
$('leave').onclick = () => { if (debugState === 1) debugKey('b'); setTimeout(() => debugLine('quit'), debugState === 2 ? 0 : 100); };
line.onkeydown = e => {
  if (e.isComposing) return;
  if (e.key === 'Enter') {
    if (line.value && line.value !== typed[0]) typed.unshift(line.value);
    back = -1; const text = line.value; line.value = ''; debugLine(text);
  } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    back = Math.max(-1, Math.min(typed.length - 1, back + (e.key === 'ArrowUp' ? 1 : -1)));
    line.value = back < 0 ? '' : typed[back]; e.preventDefault();
  } else if (e.key === 'F9') { e.preventDefault(); debugKey('b'); }
  else if (e.key === 'F10') { e.preventDefault(); debugLine(e.shiftKey ? 'step' : e.ctrlKey ? 'finish' : 'next'); }
};
log.onclick = () => { if (!String(getSelection())) line.focus(); };

// ---- v32io and v32dev: the keyboard and mouse on gamepad ports, and four channels in the memory card, each a disk (a file
// in /disks, kept in IndexedDB) or a terminal. What was chosen for a cartridge is remembered, unless the page chooses ----
const spec = ['', '', '', ''], fixed = {}, terminals = [];
const notes = keepAt + '/devices.json';
const remembered = () => { try { return JSON.parse(Module.FS.readFile(notes, { encoding: 'utf8' })); } catch (e) { return {}; } };
const diskOf = n => { const m = /^storage:(\/disks\/.*?)((,(bytes|ro|sector=\w+|create=\w+))*)$/.exec(spec[n]); return m && m[1]; };
function remember() {
  if (!cardName) return;
  const all = remembered();
  all[cardName] = { keyboard: call('v32web_keyboard_port', 'number'), mouse: call('v32web_mouse_port', 'number'), dev: [...spec] };
  Module.FS.writeFile(notes, JSON.stringify(all)); keep();
}
function setChannel(n, to) {                           // what is wrong, or ''
  const wrong = call('v32web_channel', 'string', n, to);
  spec[n] = wrong ? '' : to;
  if (wrong) call('v32web_channel', 'string', n, '');
  terminal(n, /^serial:(.*,)?host\b/.test(spec[n]));
  showDevices();
  return wrong;
}
async function pageDevices() {                         // the page's own: data-keyboard, data-mouse (gamepads 1 to 4), data-dev-0="SPEC"
  for (const d of ['keyboard', 'mouse']) if (d in set) { fixed[d] = +set[d] || (d === 'mouse' ? 4 : 3); call('v32web_' + d, null, fixed[d] - 1); }
  for (let n = 0; n < 4; n++) {
    let want = set['dev-' + n] || set['dev' + n];
    if (want === undefined || spec[n]) continue;
    fixed[n] = true;
    const m = /^storage:(.*?)((,(bytes|ro|sector=\w+|create=\w+))*)$/.exec(want);
    if (m) {                                           // the page's file is what the disk starts as; a read-only one is always the page's
      const path = '/disks/' + base(m[1]);
      if (/,ro\b/.test(m[2]) || !Module.FS.analyzePath(path).exists) {
        const bytes = await fetchBytes(m[1]);
        if (bytes) Module.FS.writeFile(path, bytes);
        else if (!/,create=/.test(m[2])) { console.warn('could not load ' + m[1]); continue; }
      }
      want = 'storage:' + path + m[2];
    }
    const wrong = setChannel(n, want);
    if (wrong) console.warn(wrong);
  }
}
function recallDevices(cart) {                         // before this cartridge goes in: what was in use with it the last time
  const last = remembered()[cart] || {};
  for (const d of ['keyboard', 'mouse']) if (!(d in fixed)) call('v32web_' + d, null, last[d] === undefined ? -1 : last[d]);
  for (let n = 0; n < 4; n++) {
    const want = (last.dev || [])[n] || '';
    if (n in fixed || want === spec[n]) continue;
    const file = /^storage:([^,]*)/.exec(want);
    if (!file || Module.FS.analyzePath(file[1]).exists) setChannel(n, want); else setChannel(n, '');
  }
  showDevices();
}
function showDevices() {
  for (const d of ['keyboard', 'mouse']) $(d).value = call('v32web_' + d + '_port', 'number');
  for (let n = 0; n < 4; n++) {
    const choose = box.querySelector(`[data-dev="${n}"]`), disk = diskOf(n);
    const old = choose.querySelector('[data-now]'); if (old) old.remove();
    if (/^serial:(host|echo)$/.test(spec[n]) || !spec[n]) choose.value = spec[n].slice(7);
    else {
      const now = document.createElement('option');
      now.value = 'now'; now.dataset.now = ''; now.textContent = disk ? disk.slice(7) : spec[n];
      choose.prepend(now); choose.value = 'now';
    }
    box.querySelector(`[data-saved="${n}"]`).hidden = !disk;
  }
}
click('devices', () => { $('devicelist').hidden = !$('devicelist').hidden; if (ready) showDevices(); });
for (const d of ['keyboard', 'mouse']) $(d).onchange = e => { call('v32web_' + d, null, +e.target.value); showDevices(); remember(); canvas.focus(); };
let choosing = null;
for (const choose of box.querySelectorAll('[data-dev]')) choose.onchange = () => {
  const n = +choose.dataset.dev, v = choose.value;
  if (v === 'disk' || v === 'bytes') { choosing = [n, v]; showDevices(); $('diskfile').click(); return; }
  const wrong = setChannel(n, v === 'new' ? `storage:/disks/${cardName ? stem(cardName) : 'disk'}-${n}.img,create=16384` : v && 'serial:' + v);
  if (wrong) alert(wrong);
  remember();
};
$('diskfile').onchange = async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f || !choosing) return;
  const [n, kind] = choosing, path = '/disks/' + f.name;
  setChannel(n, '');                                   // it may be this very file
  Module.FS.writeFile(path, new Uint8Array(await f.arrayBuffer())); await keep();
  const wrong = setChannel(n, 'storage:' + path + (kind === 'bytes' ? ',bytes' : ''));
  if (wrong) alert(wrong);
  remember();
};
for (const b of box.querySelectorAll('[data-saved]')) b.onclick = () => { const f = diskOf(+b.dataset.saved); if (f) download(f.slice(7), Module.FS.readFile(f)); };

// A terminal like the one a program on the desktop gets from serial:stdio: a line is sent when it is finished. It shows
// text, and leaves out the escape sequences that color it or move the cursor
function terminal(n, on) {
  const old = terminals[n];
  if (!on) { if (old) { old.box.remove(); delete terminals[n]; } return; }
  if (old) return;
  const t = terminals[n] = { box: document.createElement('div'), text: '', decode: new TextDecoder(), put: [] };
  t.box.className = 'terminal';
  t.box.innerHTML = `<pre role="log" aria-label="${tr('Terminal on channel {0}', n)}"></pre><input aria-label="${tr('Type a line for channel {0}', n)}" placeholder="${tr('terminal, channel {0}', n)}" autocomplete="off" autocapitalize="off" spellcheck="false">`;
  $('terminals').append(t.box);
  t.pre = t.box.querySelector('pre');
  const line = t.box.querySelector('input');
  t.show = more => {
    const near = t.pre.scrollHeight - t.pre.scrollTop - t.pre.clientHeight < 40;
    let all = (t.text + more).replace(/\x1b\[[0-9;?]*[ -\/]*[@-~]|\x1b[()][A-Z0-9]|\x1b[=>78]|\r|\x07/g, '');
    for (let was; was !== all;) { was = all; all = all.replace(/[^\n\b]\x08/g, ''); }
    t.text = all.slice(-100000); t.pre.textContent = t.text;
    if (near) t.pre.scrollTop = t.pre.scrollHeight;
  };
  line.onkeydown = e => {
    if (e.key !== 'Enter' || e.isComposing) return;
    t.show(line.value + '\n');
    t.put.push(...new TextEncoder().encode(line.value + '\n'));
    line.value = '';
  };
  t.pre.onclick = () => { if (!String(getSelection())) line.focus(); };
}
let buffer = 0;
setInterval(() => {
  if (!ready) return;
  debugChanged();
  terminals.forEach((t, n) => {
    buffer = buffer || Module._malloc(4096);
    if (t.put.length) {
      const some = t.put.slice(0, 4096);
      Module.HEAPU8.set(some, buffer);
      t.put.splice(0, call('v32web_serial_put', 'number', n, buffer, some.length));
    }
    let got, more = '';
    while ((got = call('v32web_serial_get', 'number', n, buffer, 4096)) > 0) more += t.decode.decode(Module.HEAPU8.slice(buffer, buffer + got), { stream: true });
    if (more) t.show(more);
  });
}, 50);

// ---- the memory card: to and from a file, and into IndexedDB when the game has written it ----
const validCard = b => signature(b) === 'V32-MEMC' && b.length === 8 + 0x40000 * 4;
click('save', () => cardName && download(cardName, Module.FS.readFile(cardFrom + cardName)));
click('load', () => cardName && $('cardfile').click());
$('cardfile').onchange = async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  const b = new Uint8Array(await f.arrayBuffer());
  if (!validCard(b)) { alert(tr('{0} is not a Vircon32 memory card.', f.name)); return; }
  Module.FS.writeFile(cardFrom + cardName, b); await keep();
  if (!has('restart')) location.reload(); else command('r');
};
function keepCard() {
  if (!cardName) return;
  try {
    const t = [cardFrom + cardName, ...[0, 1, 2, 3].map(diskOf).filter(Boolean)].map(f => +Module.FS.stat(f).mtime).join();
    if (t !== savedAt) { savedAt = t; keep(); }
  } catch (e) {}
}
setInterval(keepCard, 2000);
addEventListener('visibilitychange', () => { if (document.hidden) keepCard(); });
setInterval(() => {
  if (!ready || !cardName) return;
  if (has('trace')) traceChanged();
  if (['keyboard', 'mouse'].some(d => +$(d).value !== call('v32web_' + d + '_port', 'number'))) { showDevices(); remember(); }     // Ctrl+Alt+K, M
  const fps = call('v32web_fps', 'number');
  if (has('status') && fps) $('status').textContent = tr('{0} fps, {1} ms per frame', fps.toFixed(0), call('v32web_ms', 'number').toFixed(1));
}, 1000);
})();
