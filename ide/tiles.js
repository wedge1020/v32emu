// The IDE's tile map editor: the tile layers of a Tiled map (.tmx), or a .vmap, painted with the tiles of a picture.
//
//   const editor = V32TILES.make(parent, { changed(text, name), files(), language(), stock(), error(text) });
//   await editor.show('level.tmx', bytes);   ...   await editor.flush();   editor.hide();
//
// tmx.js reads and writes the file; whatever else is in it (objects, properties, more tilesets) stays. The look is pixels.css's, with a little more in tiles.css.
const V32TILES = (() => {
const { tr, many } = V32LANG;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const icon = d => `<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const TOOLS = [
  ['brush', 'B', () => tr('Brush'), '<path d="M13.5 2.500L7 9M7 9c-2-.5-3.5.5-3.5 2.5 0 1-.7 1.7-1.5 2 2.5.8 6 .3 6.2-2.300C8.3 10 7.8 9.3 7 9z"/>'],
  ['eraser', 'E', () => tr('Eraser'), '<path d="M6 13h7M9.5 3L14 7.5 8.5 13H6L2.5 9.500zM6 6.500l4.5 4.5"/>'],
  ['fill', 'F', () => tr('Fill'), '<path d="M7 2l6 6-5.5 5.500L2 8zM7 2L5.5.8M2.5 8h10M14 11c1 1.5 1 3 0 3s-1-1.5 0-3z"/>'],
  ['rect', 'R', () => tr('Rectangle'), '<rect x="2.5" y="3.5" width="11" height="9"/>'],
  ['select', 'S', () => tr('Select'), '<path stroke-dasharray="2.5 2" d="M2.5 3.500h11v9h-11z"/>'],
  ['pick', 'I', () => tr('Pick a tile from the map'), '<path d="M9 4l3 3M2.5 13.500l.5-2.5 6-6 2 2-6 6zM10 3.500l1-1a1.4 1.4 0 012.5 2.500l-1 1z"/>'],
  ['hand', 'H', () => tr('Move the view'), '<path d="M8 1.500v13M1.5 8h13M8 1.500L6 3.500M8 1.500l2 2M8 14.500l-2-2M8 14.500l2-2M1.5 8l2-2M1.5 8l2 2M14.5 8l-2-2M14.5 8l-2 2"/>']
];
const FLIPS = V32TMX.FLIPS, bare = t => (t & ~FLIPS) >>> 0;
const identifier = s => String(s).replace(/\W/g, '_').replace(/^(?=\d|$)/, '_');
const from = (file, path) => { const out = file.split('/').slice(0, -1); for (const s of String(path).split(/[\\/]+/)) if (s === '..') out.pop(); else if (s && s !== '.') out.push(s); return out.join('/'); };       // a path in a map, from the map's folder
const to = (file, path) => { const a = file.split('/').slice(0, -1), b = path.split('/'); while (a.length && b.length > 1 && a[0] === b[0]) { a.shift(); b.shift(); } return '../'.repeat(a.length) + b.join('/'); };

// The line that brings a layer into a program, and how a tile of it is read there. That of a .vmap has the size, which the file does not say
function line(file, layer, language, { stock = false, first = true, width = 0, height = 0 } = {}) {
  const base = file.replace(/^.*\//, '').replace(/\.[^.]*$/, ''), id = identifier(first ? base : base + '_' + layer), up = id.toUpperCase(), raw = /\.vmap$/i.test(file), which = raw ? ` ${width} ${height}` : first ? '' : ` "${layer}"`;
  if (stock) return [`embedded int[ ${height} ][ ${width} ] ${id} = "${raw ? file : `obj/${base}/${layer}.vmap`}";`, `${id}[ y ][ x ]`];
  switch (language) {
    case 'lua': return [`--#tilemap ${id} "${file}"${which}`, `tilemap.get(${id}, x, y)`];
    case 'asm': return [`%tilemap _${id} "${file}"${which}`, `_${id} + y * _${id}_WIDTH + x`];
    case 'bas': return [`TILEMAP ${id}, "${file}"${raw ? `, ${width}, ${height}` : first ? '' : `, "${layer}"`}`, `${id}(y, x)`];
    case 'cs': return [`#tilemap ${id} "${file}"${which}`, `${id}[y, x]`];
    default: return [`#tilemap ${up} "${file}"${which}`, `${up}[y][x]`];
  }
}

function make(parent, on = {}) {
  const button = (act, label, inside, title = label) => `<button type="button" data-tm="${act}" title="${title}" aria-label="${label}">${inside}</button>`;
  const number = (key, label, value, lo, hi) => `<input type="number" data-tm="${key}" aria-label="${label}" value="${value}" min="${lo}" max="${hi}">`;
  const root = document.createElement('div');
  root.className = 'px-root tm-root';
  root.innerHTML = `
<div class="px-bar" role="toolbar" aria-label="${tr('Map tools')}">
  <span class="px-group">${TOOLS.map(([t, k, name, d]) => { const label = name(); return `<button type="button" data-tool="${t}" title="${label} (${k})" aria-label="${label}" aria-pressed="false">${icon(d)}</button>`; }).join('')}</span>
  <span class="px-group">${button('undo', tr('Undo'), icon('<path d="M6 3L3 6l3 3M3 6h6a4 4 0 010 8H6"/>'), tr('Undo (Ctrl+Z)'))}${button('redo', tr('Redo'), icon('<path d="M10 3l3 3-3 3M13 6H7a4 4 0 000 8h3"/>'), tr('Redo (Ctrl+Y)'))}</span>
  <span class="px-group">${button('out', tr('Zoom out'), '−', tr('Zoom out (-)'))}${button('in', tr('Zoom in'), '+', tr('Zoom in (+)'))}${button('fit', tr('Fit'), tr('Fit'), tr('Show the whole map'))}</span>
  <span class="px-group"><label><input type="checkbox" data-tm="grid" checked> ${tr('Grid')}</label><label title="${tr('The number of each tile, as the program gets it')}"><input type="checkbox" data-tm="nums"> ${tr('Numbers')}</label></span>
  <span class="px-group">${button('size', tr('Map size'), tr('Size…'), tr('Change the size of the map'))}</span>
</div>
<form class="px-size" data-tm="sizes" hidden aria-label="${tr('Map size')}">
  <label>${tr('Width')} ${number('w', tr('Width in tiles'), 40, 1, 4096)}</label><label>${tr('Height')} ${number('h', tr('Height in tiles'), 23, 1, 4096)}</label><span class="px-hint">${tr('in tiles; what is there stays at the top left')}</span>
  <span class="px-group"><button type="submit">${tr('Apply')}</button><button type="button" data-tm="nosize">${tr('Cancel')}</button></span>
</form>
<div class="px-middle">
  <div class="px-stage"><canvas tabindex="0" aria-label="${tr('Map')}"></canvas><p class="px-message" role="alert" hidden></p></div>
  <div class="px-side">
    <h3>${tr('Tiles')}</h3>
    <form class="px-row" data-tm="setform"><select data-tm="picture" aria-label="${tr('Picture with the tiles')}"></select><span class="px-group">${number('tw', tr('Tile width'), 16, 1, 1024)}×${number('th', tr('Tile height'), 16, 1, 1024)}</span></form>
    <p class="px-hint" data-tm="note" hidden></p>
    <div class="tm-pick" data-tm="palette"><canvas tabindex="0" aria-label="${tr('Tiles: drag to take several as the brush')}"></canvas></div>
    <div class="tm-part" data-tm="unsaid" hidden><h3>${tr('Width')}</h3><div class="px-row"><select data-tm="wide" aria-label="${tr('Width in tiles')}"></select></div><p class="px-hint">${tr('A .vmap does not say how wide its map is. If the rows look shifted, choose another width.')}</p></div>
    <div class="tm-part" data-tm="layered"><h3>${tr('Layers')}</h3>
    <ol data-tm="layers" aria-label="${tr('Layers')}"></ol>
    <div class="px-row">${button('add', tr('New layer'), '+', tr('New layer'))}${button('up', tr('Move up'), '↑', tr('Draw it above the next one'))}${button('down', tr('Move down'), '↓', tr('Draw it below the one before'))}${button('drop', tr('Delete layer'), tr('Delete'), tr('Delete layer'))}</div>
    <label class="px-field">${tr('Name')} <input type="text" data-tm="name" aria-label="${tr('Layer name')}" spellcheck="false"></label></div>
    <h3>${tr('In the program')}</h3>
    <pre class="tm-line" data-tm="line" tabindex="0"></pre>
    <div class="px-row">${button('copy', tr('Copy the line'), tr('Copy'), tr('Copy the line'))}<span class="px-hint" data-tm="how"></span></div>
  </div>
</div>
<div class="px-status"><span data-tm="at"></span><span data-tm="under"></span><span data-tm="mapsize"></span><span data-tm="zoom"></span></div>`;
  parent.append(root);
  const $ = k => root.querySelector(`[data-tm="${k}"]`), stage = root.querySelector('.px-stage'), canvas = stage.querySelector('canvas'), g = canvas.getContext('2d'), pal = $('palette').querySelector('canvas'), pg = pal.getContext('2d'), message = stage.querySelector('.px-message');
  const S = { name: null, map: null, at: 0, tool: 'brush', brush: { w: 1, h: 1, ids: new Uint32Array(1) }, zoom: 2, ox: 0, oy: 0, sel: null, undo: [], redo: [] };
  let given = null, hidden = true, frame = 0, needFit = false, drag = null, hover = null, space = false, pending = false, timer = 0, queue = Promise.resolve(), art = [], step = null, chosen = null, palStep = 1, wheel = 0;
  const layer = () => S.map && S.map.layers[S.at], W = () => S.map.width, H = () => S.map.height;

  // ---- history: a step holds the tiles that changed, or the whole list of layers ----
  const whole = () => ({ width: S.map.width, height: S.map.height, tw: S.map.tw, th: S.map.th, at: S.at, sets: S.map.sets.slice(), layers: S.map.layers.map(l => ({ of: l, name: l.name, visible: l.visible, tiles: l.tiles })) });
  function take(w) { Object.assign(S.map, { width: w.width, height: w.height, tw: w.tw, th: w.th, sets: w.sets.slice(), layers: w.layers.map(k => Object.assign(k.of, { name: k.name, visible: k.visible, tiles: k.tiles })) }); S.at = clamp(w.at, 0, w.layers.length - 1); }
  function remember(e) { S.undo.push(e); S.redo.length = 0; let n = 0; for (let i = S.undo.length - 1; i >= 0; i--) { n += S.undo[i].cells ? S.undo[i].cells.length : 0; if (n > 4e6 || S.undo.length - i > 300) { S.undo.splice(0, i); break; } } later(); buttons(); }
  function change(f) { const a = whole(); for (const l of S.map.layers) l.tiles = l.tiles.slice(); f(); remember({ a, b: whole() }); S.sel = null; panel(); redraw(); }
  function begin() { step = new Map(); }
  function set(x, y, id) { if (x < 0 || y < 0 || x >= W() || y >= H()) return; const i = y * W() + x, t = layer().tiles; if (t[i] === id) return; if (!step.has(i)) step.set(i, t[i]); t[i] = id; }
  function end() {
    const s = step, l = layer(); step = null; if (!s || !l) return;
    const cells = [...s.keys()].filter(i => s.get(i) !== l.tiles[i]);
    if (cells.length) remember({ layer: l, cells, a: cells.map(i => s.get(i)), b: cells.map(i => l.tiles[i]) });
    redraw();
  }
  function travel(back) {
    const e = !drag && (back ? S.undo : S.redo).pop(); if (!e) return;
    (back ? S.redo : S.undo).push(e);
    const v = back ? e.a : e.b;
    if (e.cells) e.cells.forEach((i, k) => { e.layer.tiles[i] = v[k]; }); else { take(v); S.sel = null; }
    later(); pictures().then(panel); buttons(); redraw();
  }
  function buttons() { $('undo').disabled = !S.undo.length; $('redo').disabled = !S.redo.length; }
  function later() { pending = true; clearTimeout(timer); timer = setTimeout(flush, 400); }
  const raw = () => /\.vmap$/i.test(S.name || '');
  function flush() {
    clearTimeout(timer);
    if (pending && S.map) { pending = false; const name = S.name; try { if (raw()) { const { width, tw, th, sets: [s] } = S.map; given = V32TMX.words(V32TMX.numbers(S.map, S.map.layers[0])); on.framed?.(name, given.length / 4, { width, tw, th, set: s ? { ...s, node: null } : null }); } else given = V32TMX.write(S.map); queue = queue.then(() => on.changed?.(given, name)); } catch (e) { on.error?.(`${name}: ${e.message}`); } }
    return queue;
  }

  // ---- the pictures of the tiles ----
  const pictureCache = new Map();
  async function picture(path, data) {
    const had = pictureCache.get(path); if (had && had.data === data) return had;
    let p, c = document.createElement('canvas');
    if (/\.png$/i.test(path)) { p = await V32BUILD.png(data); c.width = p.width; c.height = p.height; c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(p.data.buffer, p.data.byteOffset, p.data.length), p.width, p.height), 0, 0); }
    else { const b = await createImageBitmap(new Blob([data])); c.width = b.width; c.height = b.height; c.getContext('2d').drawImage(b, 0, 0); }
    const made = { data, c, w: c.width, h: c.height }; pictureCache.set(path, made); return made;
  }
  async function pictures() {                          // art: for each tileset { first, count, columns, tw, th, ..., c } or why there is no picture
    const files = on.files ? on.files() : {}, same = p => files[p] ? p : Object.keys(files).find(f => f.toLowerCase() === p.toLowerCase()), out = [];
    for (const s of S.map ? S.map.sets : []) {
      let set = s, path = S.name; const a = { first: s.first, tw: s.tw || S.map.tw, th: s.th || S.map.th, columns: 0, count: 0, why: '' };
      try {
        if (s.source) { const p = same(from(S.name, s.source)); if (!p) throw new Error(tr('{0} is not in the project', from(S.name, s.source))); set = V32TMX.tileset(files[p]); path = p; Object.assign(a, { tw: set.tw, th: set.th }); }
        if (!set.image) throw new Error(tr('a tileset without one picture'));
        const p = same(from(path, set.image)); if (!p) throw new Error(tr('{0} is not in the project', from(path, set.image)));
        const i = await picture(p, files[p]), gap = set.spacing || 0, edge = set.margin || 0;
        Object.assign(a, { path: p, c: i.c, w: i.w, h: i.h, gap, edge, columns: Math.max(1, Math.floor((i.w - edge + gap) / (a.tw + gap))) });
        a.count = a.columns * Math.floor((i.h - edge + gap) / (a.th + gap));
      } catch (e) { a.why = e.message; }
      out.push(a);
    }
    art = out; average = null;
  }
  const artOf = id => { let best = null; for (const a of art) if (a.first <= id && (!best || a.first > best.first)) best = a; return best; };
  const hue = n => `hsl(${n * 47 % 360} 45% 38%)`;
  function tile(ctx, t, x, y, w, h) {                  // one tile, flipped as Tiled says
    const id = bare(t), a = artOf(id), n = a ? id - a.first : 0;
    if (!a || !a.c || n >= a.count) { ctx.fillStyle = hue(id); ctx.fillRect(x, y, w, h); return; }
    const sx = a.edge + n % a.columns * (a.tw + a.gap), sy = a.edge + Math.floor(n / a.columns) * (a.th + a.gap);
    if (t === id) { ctx.drawImage(a.c, sx, sy, a.tw, a.th, x, y, w, h); return; }
    ctx.save(); ctx.translate(x + w / 2, y + h / 2);
    ctx.scale(t & 0x80000000 ? -1 : 1, t & 0x40000000 ? -1 : 1); if (t & 0x20000000) ctx.transform(0, 1, 1, 0, 0, 0);
    ctx.drawImage(a.c, sx, sy, a.tw, a.th, -w / 2, -h / 2, w, h); ctx.restore();
  }
  let average = null;                                  // of each tile one colour, for a map seen from far away
  function averages() {
    average = new Map();
    for (const a of art) if (a.c) { const c = document.createElement('canvas'); c.width = a.columns; c.height = Math.max(1, a.count / a.columns); const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high';
      for (let n = 0; n < a.count; n++) x.drawImage(a.c, a.edge + n % a.columns * (a.tw + a.gap), a.edge + Math.floor(n / a.columns) * (a.th + a.gap), a.tw, a.th, n % a.columns, Math.floor(n / a.columns), 1, 1);
      const v = new Uint32Array(x.getImageData(0, 0, c.width, c.height).data.buffer); for (let n = 0; n < a.count; n++) average.set(a.first + n, v[n]); }
  }

  // ---- drawing the map ----
  const cell = () => [S.map.tw * S.zoom, S.map.th * S.zoom];
  function redraw() { if (!frame && !hidden) frame = requestAnimationFrame(() => { frame = 0; draw(); }); }
  let fitted = [];              // where fit() put it. If it is still there when the room changes, it is fitted again
  function fit() { const w = stage.clientWidth, h = stage.clientHeight; if (!w || !S.map) return; const z = Math.min((w - 24) / (W() * S.map.tw), (h - 24) / (H() * S.map.th)); S.zoom = z >= 1 ? Math.min(8, Math.floor(z)) : z; const [cw, ch] = cell(); S.ox = Math.round((w - W() * cw) / 2); S.oy = Math.round((h - H() * ch) / 2); needFit = false; fitted = [S.zoom, S.ox, S.oy]; }
  function draw() {
    const w = stage.clientWidth, h = stage.clientHeight, r = devicePixelRatio || 1; if (!w || !h) return;
    if (canvas.width !== Math.round(w * r) || canvas.height !== Math.round(h * r)) { canvas.width = Math.round(w * r); canvas.height = Math.round(h * r); }
    g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h); if (!S.map) return;
    if (needFit) fit();
    const [cw, ch] = cell(), x0 = clamp(Math.floor(-S.ox / cw), 0, W()), y0 = clamp(Math.floor(-S.oy / ch), 0, H()), x1 = clamp(Math.ceil((w - S.ox) / cw), 0, W()), y1 = clamp(Math.ceil((h - S.oy) / ch), 0, H());
    const X = x => Math.round(S.ox + x * cw), Y = y => Math.round(S.oy + y * ch), far = (x1 - x0) * (y1 - y0) > 30000;
    g.fillStyle = '#1c232b'; g.fillRect(X(0), Y(0), X(W()) - X(0), Y(H()) - Y(0)); g.imageSmoothingEnabled = S.zoom < 1;
    if (far && !average) averages();
    S.map.layers.forEach((l, k) => {
      if (!l.visible) return;
      g.globalAlpha = k > S.at ? .45 : 1;              // what lies above the layer being drawn on is seen through
      if (far) {
        const c = document.createElement('canvas'); c.width = W(); c.height = H(); const v = new Uint32Array(W() * H()); for (let i = 0; i < v.length; i++) if (l.tiles[i]) v[i] = average.get(bare(l.tiles[i])) ?? 0xFF806050;
        c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(v.buffer), W(), H()), 0, 0); g.drawImage(c, X(0), Y(0), X(W()) - X(0), Y(H()) - Y(0)); return;
      }
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const t = l.tiles[y * W() + x]; if (t) tile(g, t, X(x), Y(y), X(x + 1) - X(x), Y(y + 1) - Y(y)); }
    });
    g.globalAlpha = 1;
    if ($('grid').checked && Math.min(cw, ch) >= 6) {
      g.strokeStyle = '#ffffff2b'; g.lineWidth = 1; g.beginPath();
      for (let x = x0; x <= x1; x++) { g.moveTo(X(x) + .5, Y(y0)); g.lineTo(X(x) + .5, Y(y1)); }
      for (let y = y0; y <= y1; y++) { g.moveTo(X(x0), Y(y) + .5); g.lineTo(X(x1), Y(y) + .5); }
      g.stroke();
    }
    if ($('nums').checked && layer() && cw >= 14 && ch >= 9) {
      const f = V32TMX.first(S.map), size = clamp(Math.min(ch * .5, cw * .36), 8, 15); g.font = `${size}px ui-monospace, Menlo, Consolas, monospace`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 3; g.strokeStyle = '#000c'; g.fillStyle = '#fff';
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const t = layer().tiles[y * W() + x]; if (!t) continue; const s = Math.max(bare(t), f) - f; g.strokeText(s, (X(x) + X(x + 1)) / 2, (Y(y) + Y(y + 1)) / 2); g.fillText(s, (X(x) + X(x + 1)) / 2, (Y(y) + Y(y + 1)) / 2); }
    }
    const frameAt = (x, y, w, h, colour, dash = []) => { g.setLineDash(dash); g.lineWidth = 2; g.strokeStyle = '#000a'; g.strokeRect(X(x), Y(y), X(x + w) - X(x), Y(y + h) - Y(y)); g.lineWidth = 1; g.strokeStyle = colour; g.strokeRect(X(x) + .5, Y(y) + .5, X(x + w) - X(x) - 1, Y(y + h) - Y(y) - 1); g.setLineDash([]); };
    if (S.sel) frameAt(S.sel.x, S.sel.y, S.sel.w, S.sel.h, '#ffd060', [5, 4]);
    if (drag && drag.box) { const b = drag.box(); frameAt(b.x, b.y, b.w, b.h, '#ffd060'); }
    else if (hover && !drag && S.tool !== 'hand' && S.tool !== 'select' && layer()) {
      const b = S.tool === 'brush' ? S.brush : { w: 1, h: 1 }, [x, y] = S.tool === 'brush' ? corner(hover) : [hover.x, hover.y];
      if (S.tool === 'brush') { g.globalAlpha = .6; for (let j = 0; j < b.h; j++) for (let i = 0; i < b.w; i++) { const t = b.ids[j * b.w + i], u = x + i, v = y + j; if (t && u >= 0 && v >= 0 && u < W() && v < H()) tile(g, t, X(u), Y(v), X(u + 1) - X(u), Y(v + 1) - Y(v)); } g.globalAlpha = 1; }
      frameAt(x, y, b.w, b.h, '#ffd060');
    }
    status();
  }
  function status() {
    const f = S.map ? V32TMX.first(S.map) : 1, t = hover && layer() && hover.x >= 0 && hover.y >= 0 && hover.x < W() && hover.y < H() ? layer().tiles[hover.y * W() + hover.x] : null;
    $('at').textContent = t === null ? '' : `x ${hover.x}, y ${hover.y}`;
    $('under').textContent = t === null ? '' : t ? tr('tile {0}', bare(t) - f) + (t !== bare(t) ? ' ' + tr('(flipped in Tiled: the program does not see that)') : '') : tr('empty (0)');
    $('mapsize').textContent = S.map ? tr('{0} × {1} tiles, {2} × {3} pixels', W(), H(), W() * S.map.tw, H() * S.map.th) : '';
    $('zoom').textContent = S.map ? Math.round(S.zoom * 100) + ' %' : '';
  }

  // ---- the tools ----
  const corner = p => [p.x - (S.brush.w - 1 >> 1), p.y - (S.brush.h - 1 >> 1)];
  function stamp(p) { const [x, y] = corner(p), b = S.brush; for (let j = 0; j < b.h; j++) for (let i = 0; i < b.w; i++) if (b.ids[j * b.w + i] || b.w * b.h === 1) set(x + i, y + j, b.ids[j * b.w + i]); }
  function along(a, b, f) { let { x, y } = a; const dx = Math.abs(b.x - x), dy = -Math.abs(b.y - y), sx = x < b.x ? 1 : -1, sy = y < b.y ? 1 : -1; for (let e = dx + dy; ;) { f({ x, y }); if (x === b.x && y === b.y) return; const d = 2 * e; if (d >= dy) { e += dy; x += sx; } if (d <= dx) { e += dx; y += sy; } } }
  const pattern = (x, y) => { const b = S.brush; return b.ids[(y % b.h + b.h) % b.h * b.w + (x % b.w + b.w) % b.w]; };
  function fill(p) {
    const w = W(), h = H(), t = layer().tiles; if (p.x < 0 || p.y < 0 || p.x >= w || p.y >= h) return;
    const is = t[p.y * w + p.x], seen = new Uint8Array(w * h), todo = [p.y * w + p.x], all = []; seen[todo[0]] = 1;
    while (todo.length) { const i = todo.pop(), x = i % w; all.push(i); for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < w * h && !seen[j] && t[j] === is) { seen[j] = 1; todo.push(j); } }
    begin(); for (const i of all) set(i % w, Math.floor(i / w), pattern(i % w - p.x, Math.floor(i / w) - p.y)); end();
  }
  const box = (a, b) => { const x = clamp(Math.min(a.x, b.x), 0, W()), y = clamp(Math.min(a.y, b.y), 0, H()); return { x, y, w: clamp(Math.max(a.x, b.x) + 1, 0, W()) - x, h: clamp(Math.max(a.y, b.y) + 1, 0, H()) - y }; };
  function grab(b) { if (b.w < 1 || b.h < 1) return; const ids = new Uint32Array(b.w * b.h); for (let j = 0; j < b.h; j++) ids.set(layer().tiles.subarray((b.y + j) * W() + b.x, (b.y + j) * W() + b.x + b.w), j * b.w); S.brush = { w: b.w, h: b.h, ids }; chosen = null; palette(); }
  function wipe(b) { begin(); for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) set(x, y, 0); end(); }
  function tool(t) { S.tool = t; if (t !== 'select') S.sel = null; for (const b of root.querySelectorAll('[data-tool]')) b.setAttribute('aria-pressed', b.dataset.tool === t); redraw(); }
  const place = e => { const r = canvas.getBoundingClientRect(), [cw, ch] = cell(), sx = e.clientX - r.left, sy = e.clientY - r.top; return { sx, sy, x: Math.floor((sx - S.ox) / cw), y: Math.floor((sy - S.oy) / ch) }; };
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('pointerdown', e => {
    if (!S.map || drag) return;
    canvas.focus({ preventScroll: true }); canvas.setPointerCapture(e.pointerId); e.preventDefault();
    const p = hover = place(e), t = S.tool;
    if (t === 'hand' || space || e.button === 1) { const ox = S.ox - p.sx, oy = S.oy - p.sy; drag = { move(q) { S.ox = ox + q.sx; S.oy = oy + q.sy; }, end() {} }; }
    else if (!layer()) return;
    else if (e.button === 2 || t === 'pick') { let q = p; drag = { move(n) { q = n; }, end() { grab(box(p, q)); if (t === 'pick' || t === 'eraser' || t === 'select') tool('brush'); }, box: () => box(p, q) }; }
    else if (!layer().visible) return on.error?.(tr('The layer {0} is hidden: show it to change it', layer().name));
    else if (t === 'brush') { let was = p; begin(); stamp(p); drag = { move(q) { along(was, q, stamp); was = q; }, end }; }
    else if (t === 'eraser') { let was = p; begin(); set(p.x, p.y, 0); drag = { move(q) { along(was, q, n => set(n.x, n.y, 0)); was = q; }, end }; }
    else if (t === 'fill') fill(p);
    else if (t === 'rect') { let q = p; drag = { move(n) { q = n; }, end() { const b = box(p, q); begin(); for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) set(x, y, pattern(x - b.x, y - b.y)); end(); }, box: () => box(p, q) }; }
    else if (t === 'select') { let q = null; S.sel = null; drag = { move(n) { q = n; }, end() { const b = box(p, q || p); S.sel = b.w && b.h ? b : null; }, box: () => box(p, q || p) }; }
    redraw();
  });
  canvas.addEventListener('pointermove', e => { if (!S.map) return; hover = place(e); if (drag) for (const c of e.getCoalescedEvents && e.getCoalescedEvents().length ? e.getCoalescedEvents() : [e]) drag.move(place(c)); redraw(); });
  const up = () => { const d = drag; drag = null; if (d) { d.end(); redraw(); } };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('pointerleave', () => { if (!drag) { hover = null; redraw(); } });
  function zoom(z, sx = stage.clientWidth / 2, sy = stage.clientHeight / 2) { if (!S.map) return; z = clamp(z, 1 / 64, 16); const k = z / S.zoom; S.ox = sx - (sx - S.ox) * k; S.oy = sy - (sy - S.oy) * k; S.zoom = z; redraw(); }
  const closer = (sx, sy) => zoom(S.zoom >= 1 ? Math.floor(S.zoom) + 1 : Math.min(1, S.zoom * 1.5), sx, sy), further = (sx, sy) => zoom(S.zoom > 1 ? Math.ceil(S.zoom) - 1 : S.zoom / 1.5, sx, sy);
  canvas.addEventListener('wheel', e => {
    if (!S.map) return; e.preventDefault();
    if (e.shiftKey || e.deltaX && !e.ctrlKey) { S.ox -= e.deltaX || e.deltaY; S.oy -= e.deltaX ? e.deltaY : 0; return redraw(); }
    wheel += e.deltaMode ? e.deltaY * 40 : e.deltaY; if (Math.abs(wheel) < 40) return; const p = place(e); wheel < 0 ? closer(p.sx, p.sy) : further(p.sx, p.sy); wheel = 0;
  }, { passive: false });
  root.addEventListener('keydown', e => {
    if (e.target.closest('input, select, pre') && !(e.key === 'Escape')) return;
    const c = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(); let did = true;
    if (c && k === 'z') travel(!e.shiftKey); else if (c && k === 'y') travel(false);
    else if (c && (k === 'c' || k === 'x') && S.sel && S.map) { const s = S.sel; grab(s); if (k === 'x') wipe(s); }
    else if (c && k === 'v') tool('brush');
    else if (c || e.altKey) did = false;
    else if ((k === 'delete' || k === 'backspace') && S.sel) wipe(S.sel);
    else if (k === 'escape') { S.sel = null; $('sizes').hidden = true; redraw(); }
    else if (k === ' ' && e.target === canvas) space = true;
    else if (k === '+' || k === '=') closer(); else if (k === '-') further();
    else if (/^arrow/.test(k) && e.target === canvas) { const n = 48; S.ox += k === 'arrowleft' ? n : k === 'arrowright' ? -n : 0; S.oy += k === 'arrowup' ? n : k === 'arrowdown' ? -n : 0; redraw(); }
    else { const t = TOOLS.find(t => t[1].toLowerCase() === k); if (t) tool(t[0]); else did = false; }
    if (did) { e.preventDefault(); e.stopPropagation(); }
  });
  root.addEventListener('keyup', e => { if (e.key === ' ') space = false; });

  // ---- the tiles to choose from: all tilesets, one below the other ----
  function palette() {
    const shown = art.filter(a => a.c); let y = 0;
    $('palette').hidden = !shown.length; const wide = Math.max(1, $('palette').clientWidth - 2);
    for (const a of shown) { const w = a.columns * (a.tw + 1) + 1; a.scale = w * 2 <= wide ? Math.min(4, Math.floor(wide / w)) : Math.max(wide / w, 10 / Math.min(a.tw, a.th)); a.top = y; a.pw = a.tw * a.scale + 1; a.ph = a.th * a.scale + 1; y += Math.ceil(a.count / a.columns) * a.ph + 4; }
    const w = Math.ceil(Math.max(wide, ...shown.map(a => a.columns * a.pw + 1))), r = devicePixelRatio || 1; palStep = r;
    pal.width = w * r; pal.height = Math.max(1, y) * r; pal.style.width = w + 'px'; pal.style.height = y + 'px';
    pg.setTransform(r, 0, 0, r, 0, 0); pg.imageSmoothingEnabled = false; pg.fillStyle = '#0c1116'; pg.fillRect(0, 0, w, y);
    for (const a of shown) for (let n = 0; n < a.count; n++) { const x = 1 + n % a.columns * a.pw, v = a.top + 1 + Math.floor(n / a.columns) * a.ph; pg.fillStyle = '#26303a'; pg.fillRect(x, v, a.pw - 1, a.ph - 1); tile(pg, a.first + n, x, v, a.pw - 1, a.ph - 1); }
    const one = !chosen && S.brush.w * S.brush.h === 1 && artOf(bare(S.brush.ids[0])), c = chosen || (one && one.c && S.brush.ids[0] ? { a: one, x: (bare(S.brush.ids[0]) - one.first) % one.columns, y: Math.floor((bare(S.brush.ids[0]) - one.first) / one.columns), w: 1, h: 1 } : null);
    if (c && c.a.pw) { pg.lineWidth = 2; pg.strokeStyle = '#ffd060'; pg.strokeRect(c.x * c.a.pw + 1, c.a.top + c.y * c.a.ph + 1, c.w * c.a.pw - 1, c.h * c.a.ph - 1); }
  }
  function choose(a, x0, y0, x1, y1) {
    const x = Math.min(x0, x1), y = Math.min(y0, y1), w = Math.abs(x1 - x0) + 1, h = Math.abs(y1 - y0) + 1, ids = new Uint32Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const n = (y + j) * a.columns + x + i; ids[j * w + i] = n < a.count ? a.first + n : 0; }
    S.brush = { w, h, ids }; chosen = { a, x, y, w, h }; if (!/^(brush|fill|rect)$/.test(S.tool)) tool('brush'); palette(); redraw();
  }
  const tileAt = (e, only) => { const r = pal.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, a = only || art.filter(a => a.c && y >= a.top).pop(); return a && { a, x: clamp(Math.floor(x / a.pw), 0, a.columns - 1), y: clamp(Math.floor((y - a.top) / a.ph), 0, Math.ceil(a.count / a.columns) - 1) }; };
  let taking = null;
  pal.addEventListener('pointerdown', e => { const p = tileAt(e); if (!p) return; taking = p; pal.setPointerCapture(e.pointerId); choose(p.a, p.x, p.y, p.x, p.y); });
  pal.addEventListener('pointermove', e => { const p = tileAt(e, taking && taking.a); if (taking && p) choose(taking.a, taking.x, taking.y, p.x, p.y); if (p) pal.title = tr('tile {0}', p.a.first + p.y * p.a.columns + p.x - V32TMX.first(S.map)); });
  pal.addEventListener('pointerup', () => { taking = null; }); pal.addEventListener('pointercancel', () => { taking = null; });
  pal.addEventListener('keydown', e => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], a = chosen ? chosen.a : art.find(a => a.c); if (!d || !a) return;
    e.preventDefault(); e.stopPropagation(); const x = clamp((chosen ? chosen.x : 0) + d[0], 0, a.columns - 1), y = clamp((chosen ? chosen.y : 0) + d[1], 0, Math.ceil(a.count / a.columns) - 1); choose(a, x, y, x, y);
  });

  // ---- the panel at the side ----
  function panel() {
    const m = S.map; for (const b of root.querySelectorAll('.px-side button, .px-side input, .px-side select, [data-tm=size]')) b.disabled = !m; if (!m) return;
    const files = on.files ? on.files() : {}, pngs = Object.keys(files).filter(f => /\.(png|jpe?g|gif|bmp|webp)$/i.test(f) && !/^obj\//.test(f)).sort(), a = art[0], s = m.sets[0], own = m.sets.length <= 1 && !(s && s.source);
    $('setform').hidden = !own;
    $('picture').innerHTML = (a && a.path ? '' : `<option value="">${pngs.length ? tr('choose a picture…') : tr('no picture in the project')}</option>`) + pngs.map(f => `<option${a && a.path === f ? ' selected' : ''}>${esc(f)}</option>`).join('');
    for (const [k, v] of [['tw', m.tw], ['th', m.th]]) if ($(k) !== document.activeElement) $(k).value = v;
    const why = art.filter(a => a.why).map(a => a.why), note = !m.sets.length ? (pngs.length ? tr('Choose the picture that holds the tiles, and their size.') : tr('First make or import a picture with the tiles, side by side.')) : why.length ? why.join('; ') : !m.flat ? tr('This map is not orthogonal: it is shown as if it were.') : tr('For the program, empty places and the first tile are both 0: best leave the first tile empty.');
    $('note').textContent = note; $('note').hidden = !note;
    $('layers').innerHTML = m.layers.map((l, i) => `<li><input type="checkbox" data-show="${i}" ${l.visible ? 'checked' : ''} aria-label="${tr('Show {0}', esc(l.name))}"><button type="button" data-layer="${i}" aria-current="${i === S.at}">${esc(l.name) || '&nbsp;'}</button></li>`).reverse().join('');      // the upper one first, as they lie
    $('unsaid').hidden = !raw(); $('layered').hidden = raw();
    if (raw()) { const n = m.width * m.height, all = []; for (let w = 1; w <= Math.min(n, 4096); w++) if (n % w === 0 && n / w <= 4096 || w === m.width) all.push(w); $('wide').innerHTML = all.map(w => `<option value="${w}"${w === m.width ? ' selected' : ''}>${tr('{0} × {1} tiles', w, n / w)}</option>`).join(''); }
    const l = layer(), near = d => m.layers[S.at + d] && m.layers[S.at + d].parent === l.parent;
    $('up').disabled = !l || !near(1); $('down').disabled = !l || !near(-1); $('drop').disabled = m.layers.length < 2; $('name').disabled = !l; if (l && $('name') !== document.activeElement) $('name').value = l.name;
    if (l) { const [a, b] = line(S.name, l.name, on.language ? on.language() : 'c', { stock: on.stock && on.stock(), first: m.layers[0] === l, width: m.width, height: m.height }); $('line').textContent = a; $('how').innerHTML = tr('then {0}', `<code>${esc(b)}</code>`); }
    else $('line').textContent = $('how').textContent = '';
    palette(); status();
  }
  async function tiled() {                             // another picture or another size of tile
    const m = S.map, path = $('picture').value, tw = clamp(+$('tw').value | 0 || 16, 1, 1024), th = clamp(+$('th').value | 0 || 16, 1, 1024), files = on.files(), old = m.sets[0]; if (!path && tw === m.tw && th === m.th) return;
    let set = null;
    if (path) try { const i = await picture(path, files[path]), gap = old ? old.spacing : 0, edge = old ? old.margin : 0, columns = Math.floor((i.w - edge + gap) / (tw + gap)), rows = Math.floor((i.h - edge + gap) / (th + gap)); if (columns < 1 || rows < 1) throw new Error(tr('the picture is {0} x {1}, smaller than a tile', i.w, i.h)); set = { node: old && old.node, first: old ? old.first : 1, name: path.replace(/^.*\//, '').replace(/\.[^.]*$/, ''), tw, th, columns, count: columns * rows, image: to(S.name, path), width: i.w, height: i.h, spacing: gap, margin: edge, source: null }; } catch (e) { panel(); return on.error?.(`${path}: ${e.message}`); }
    change(() => { m.tw = tw; m.th = th; if (set) m.sets = [set]; }); chosen = null; await pictures(); if (set && !S.brush.ids.some(Boolean)) S.brush = { w: 1, h: 1, ids: Uint32Array.of(set.first + Math.min(1, set.count - 1)) }; needFit = true; panel(); redraw();
  }
  $('setform').onsubmit = e => { e.preventDefault(); tiled(); }; $('picture').onchange = tiled; $('tw').onchange = $('th').onchange = tiled;
  $('layers').onclick = e => { const b = e.target.closest('[data-layer]'), c = e.target.closest('[data-show]'); if (b) { S.at = +b.dataset.layer; S.sel = null; panel(); redraw(); } if (c) { const l = S.map.layers[+c.dataset.show]; l.visible = c.checked; later(); redraw(); } };
  const freshName = want => { const has = n => S.map.layers.some(l => l.name === n); let n = want, k = 2; while (has(n)) n = `${want} ${k++}`; return n; };
  $('add').onclick = () => change(() => { S.map.layers.splice(S.at + 1, 0, { name: freshName(tr('Layer')), visible: true, tiles: new Uint32Array(W() * H()), parent: layer() ? layer().parent : S.map.root }); S.at = Math.min(S.at + 1, S.map.layers.length - 1); });
  $('drop').onclick = () => change(() => { S.map.layers.splice(S.at, 1); S.at = Math.max(0, S.at - 1); });
  const swap = d => change(() => { const l = S.map.layers; [l[S.at], l[S.at + d]] = [l[S.at + d], l[S.at]]; S.at += d; });
  $('up').onclick = () => swap(1); $('down').onclick = () => swap(-1);
  $('name').onchange = () => { const n = $('name').value.trim().replace(/["\\/:*?<>|]/g, '_'), l = layer(); if (n && n !== l.name) change(() => { l.name = ''; l.name = freshName(n); }); else $('name').value = l.name; };
  $('copy').onclick = async () => { const t = $('line').textContent; try { await navigator.clipboard.writeText(t); } catch (e) { const r = document.createRange(); r.selectNodeContents($('line')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); document.execCommand('copy'); } $('copy').textContent = tr('Copied'); setTimeout(() => { $('copy').textContent = tr('Copy'); }, 1500); };
  for (const b of root.querySelectorAll('[data-tool]')) b.onclick = () => tool(b.dataset.tool);
  $('undo').onclick = () => travel(true); $('redo').onclick = () => travel(false); $('in').onclick = () => closer(); $('out').onclick = () => further(); $('fit').onclick = () => { fit(); redraw(); };
  $('wide').onchange = () => { const w = +$('wide').value, n = W() * H(); if (w && w !== W()) { change(() => { S.map.width = w; S.map.height = n / w; }); needFit = true; redraw(); } };
  $('grid').onchange = $('nums').onchange = redraw;
  $('size').onclick = () => { $('sizes').hidden = !$('sizes').hidden; $('w').value = W(); $('h').value = H(); if (!$('sizes').hidden) $('w').focus(); }; $('nosize').onclick = () => { $('sizes').hidden = true; };
  $('sizes').onsubmit = e => {
    e.preventDefault(); const w = clamp(+$('w').value | 0, 1, 4096), h = clamp(+$('h').value | 0, 1, 4096), ow = W(), oh = H(); $('sizes').hidden = true; if (w === ow && h === oh) return;
    if (w * h > V32TMX.MOST) return on.error?.(tr('{0} x {1} tiles are too many: at most {2}', w, h, V32TMX.MOST));
    change(() => { for (const l of S.map.layers) { const t = new Uint32Array(w * h); for (let y = 0; y < Math.min(h, oh); y++) t.set(l.tiles.subarray(y * ow, y * ow + Math.min(w, ow)), y * w); l.tiles = t; } S.map.width = w; S.map.height = h; }); needFit = true;
  };
  const middle = root.querySelector('.px-middle'), split = V32PANES.side({ root, middle, pane: root.querySelector('.px-side'), key: 'tiles', narrow: 'px-narrow', label: tr('Size of the tools'), changed: () => { palette(); redraw(); } });
  new ResizeObserver(() => { root.classList.toggle('px-narrow', root.clientWidth < 560); if (!hidden && root.clientWidth) { split.place(); palette(); redraw(); } }).observe(middle);
  new ResizeObserver(() => { if (S.map && !drag && S.zoom === fitted[0] && S.ox === fitted[1] && S.oy === fitted[2]) needFit = true; redraw(); }).observe(stage);

  async function show(name, data) {
    up(); await flush(); hidden = false;
    const own = /\.vmap$/i.test(name), t = own ? data : new TextDecoder().decode(data), same = name === S.name && S.map && (own ? given.length === t.length && t.every((b, i) => b === given[i]) : t === given);
    if (!same) {
      Object.assign(S, { name, map: null, at: 0, undo: [], redo: [], sel: null, brush: { w: 1, h: 1, ids: new Uint32Array(1) } }); given = t; chosen = null; art = [];
      try { const m = own ? await V32TMX.raw(data, on.frame(name, data.length / 4)) : await V32TMX.read(data); if (!m.layers.length) m.layers.push({ name: tr('Layer'), visible: true, tiles: new Uint32Array(m.width * m.height), parent: m.root }); S.map = m; message.hidden = true; } catch (e) { message.textContent = `${name}: ${e.message}`; message.hidden = false; }
      needFit = true;
    }
    await pictures();
    if (!same && S.map && art[0] && art[0].count) S.brush = { w: 1, h: 1, ids: Uint32Array.of(art[0].first + Math.min(1, art[0].count - 1)) };
    tool(same ? S.tool : 'brush'); buttons(); panel(); redraw(); if (!S.map) status();
  }
  return { show, flush, hide() { up(); flush(); hidden = true; space = false; cancelAnimationFrame(frame); frame = 0; }, state: S, map: () => S.map, palette: () => art.map(a => ({ top: a.top, pw: a.pw, ph: a.ph, columns: a.columns, count: a.count, why: a.why })) };
}
return { make, line };
})();
if (typeof module !== 'undefined') module.exports = V32TILES;
