// The IDE's picture editor: textures of up to 1024 x 1024 pixels and their regions.
//
//   const editor = V32PIXELS.make(parent, { changed(pngBytes, name), regions(text, name), error(text) });
//   await editor.show('ball.png', pngBytes, regionsText);   ...   await editor.flush();   editor.hide();
//
// The pixels live in one plain array that always holds what will be saved (a moved selection is already written into it);
// the canvases only show it, because a canvas would spoil the colour of see-through pixels.
if (typeof V32LANG === 'undefined') globalThis.V32LANG = require('../lang/lang.js');
const V32PIXELS = (() => {
const { tr, many } = V32LANG;

// ---- PNG, written here so that every byte of every pixel survives ----
const crcs = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ n >>> 1 : n >>> 1; return n; });
const crc = b => { let c = -1; for (let i = 0; i < b.length; i++) c = crcs[(c ^ b[i]) & 255] ^ c >>> 8; return ~c >>> 0; };
async function encode({ width: w, height: h, data }) {
  const row = w * 4, raw = new Uint8Array(h * (row + 1)), tries = [0, 1, 2].map(() => new Uint8Array(row));
  let since = Date.now();
  for (let y = 0; y < h; y++) {
    const at = y * row, sums = [0, 0, 0];
    for (let i = 0; i < row; i++) {
      const v = data[at + i], a = i >= 4 ? data[at + i - 4] : 0, b = y ? data[at + i - row] : 0;
      for (let f = 0; f < 3; f++) { const d = v - (f === 0 ? 0 : f === 1 ? a : b) & 255; tries[f][i] = d; sums[f] += d < 128 ? d : 256 - d; }
    }
    const best = sums.indexOf(Math.min(...sums));
    raw[y * (row + 1)] = best; raw.set(tries[best], y * (row + 1) + 1);
    if (Date.now() - since > 12) { await new Promise(ok => setTimeout(ok)); since = Date.now(); }        // let the page breathe
  }
  const packed = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  const chunk = (kind, d) => {
    const c = new Uint8Array(12 + d.length), v = new DataView(c.buffer);
    v.setUint32(0, d.length); for (let i = 0; i < 4; i++) c[4 + i] = kind.charCodeAt(i);
    c.set(d, 8); v.setUint32(8 + d.length, crc(c.subarray(4, 8 + d.length)));
    return c;
  };
  const head = new Uint8Array(13), v = new DataView(head.buffer); v.setUint32(0, w); v.setUint32(4, h); head[8] = 8; head[9] = 6;
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', packed), chunk('IEND', new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0)); let k = 0;
  for (const p of parts) { out.set(p, k); k += p.length; }
  return out;
}

// ---- the regions file and the source made from it ----
const FIELDS = ['x0', 'y0', 'x1', 'y1', 'hx', 'hy'];
function parse(text) {
  const list = [];
  for (const line of String(text || '').split('\n')) {
    const w = line.replace(/#.*/, '').trim().split(/\s+/);
    if (w.length !== 7 || !/^[A-Za-z_]\w*$/.test(w[0]) || !w.slice(1).every(n => /^-?\d+$/.test(n)) || list.length >= 4096) continue;
    list.push({ name: w[0], ...Object.fromEntries(FIELDS.map((f, i) => [f, +w[i + 1]])) });
  }
  return list;
}
function write(list) {
  const wide = Math.max(4, ...list.map(r => r.name.length));
  return '# ' + tr('name  minx miny maxx maxy  hotx hoty   (the order of the lines numbers the regions, from 0)') + '\n' +
    list.map(r => `${r.name.padEnd(wide)}  ${r.x0} ${r.y0} ${r.x1} ${r.y1}  ${r.hx} ${r.hy}\n`).join('');
}
const identifier = s => String(s).replace(/\W/g, '_').replace(/^(?=\d|$)/, '_');
function code(list, base, language, from = 0) {
  const file = String(base).replace(/^.*\//, ''), id = identifier(file.replace(/\.[^.]*$/, '')), up = id.toUpperCase(), used = new Set([up + '_REGIONS_H']);
  const names = list.map(r => { const want = up + '_' + identifier(r.name).toUpperCase(); let n = want, k = 2; while (used.has(n)) n = want + '_' + k++; used.add(n); return n; });
  const note = tr('made from {0}.regions by the IDE: changes made here will be lost', file.replace(/\.(png|regions)$/i, ''));
  const out = [];
  if (language === 'c' || language === 'cpp') {
    out.push('// ' + note, `#ifndef ${up}_REGIONS_H`, `#define ${up}_REGIONS_H`, '', '#include "video.h"', '', ...names.map((n, i) => `#define ${n} ${i}`), '',
      '#ifdef __V32CC__              // ' + tr('several source files may include this; the stock compiler has one, and no static'), 'static', '#endif', `void define_regions_${id}( int texture )`, '{', '    select_texture( texture );',
      ...list.flatMap((r, i) => [`    select_region( ${names[i]} );`, `    define_region( ${r.x0},${r.y0}, ${r.x1},${r.y1}, ${r.hx},${r.hy} );`]), '}', '', '#endif');
  } else if (language === 'cs') {
    const type = id.split('_').filter(Boolean).map(w => w[0].toUpperCase() + w.slice(1)).join('') + 'Regions', used = new Set(['Define', type]);
    const cs = list.map(r => { const want = identifier(r.name).split('_').filter(Boolean).map(w => (/[a-z]/.test(w) ? w[0].toUpperCase() + w.slice(1) : w[0].toUpperCase() + w.slice(1).toLowerCase())).join('').replace(/^(?=\d|$)/, '_'); let n = want, k = 2; while (used.has(n)) n = want + '_' + k++; used.add(n); return n; });
    out.push('// ' + note, 'using Vircon32;', '', `static class ${type}`, '{', ...cs.map((n, i) => `    public const int ${n} = ${i};`), '',
      '    public static void Define(int texture)', '    {', '        Video.SelectTexture(texture);',
      ...list.flatMap((r, i) => [`        Video.SelectRegion(${cs[i]});`, `        Video.DefineRegion(${r.x0}, ${r.y0}, ${r.x1}, ${r.y1}, ${r.hx}, ${r.hy});`]), '    }', '}');
  } else if (language === 'lua') {
    out.push('-- ' + note, ...names.map((n, i) => `${n} = ${i}`), '', `function define_regions_${id}(texture)`, '    ioports.gpu.texture = texture');
    list.forEach((r, i) => out.push(`    ioports.gpu.region = ${names[i]}`, ...[['minX', 'x0'], ['minY', 'y0'], ['maxX', 'x1'], ['maxY', 'y1'], ['hotX', 'hx'], ['hotY', 'hy']].map(([p, f]) => `    ioports.gpu.${p} = ${r[f]}`)));
    out.push('end');
  } else if (language === 'bas') {
    out.push("' " + note, "' " + tr('{0} this file, and call {1} before the first SPRITE', "'$INCLUDE", `define_regions_${id} TEXTURE("${file.replace(/\.(png|regions)$/i, '')}.png")`), ...names.map((n, i) => `CONST ${n} = ${from + i}`), '', `SUB define_regions_${id} (picture)`,
      ...list.map((r, i) => `    SPRITEDEF ${names[i]}, picture, (${r.x0}, ${r.y0})-(${r.x1}, ${r.y1}), (${r.hx}, ${r.hy})`), 'END SUB');
  } else if (language === 'asm') {
    out.push('; ' + note, ...names.map((n, i) => `%define ${n} ${i}`), '', '; ' + tr('call with the texture number in R0; no register is changed, so nothing needs saving'), `_define_regions_${id}:`, '  out GPU_SelectedTexture, R0');
    list.forEach((r, i) => out.push(`  out GPU_SelectedRegion, ${names[i]}`, ...[['MinX', 'x0'], ['MinY', 'y0'], ['MaxX', 'x1'], ['MaxY', 'y1'], ['HotSpotX', 'hx'], ['HotSpotY', 'hy']].map(([p, f]) => `  out GPU_Region${p}, ${r[f]}`)));
    out.push('  ret');
  } else throw new Error('no such language: ' + language);
  return out.join('\n') + '\n';
}

// ---- finding sprites ----
// label the set pixels of a mask by runs along rows, joining runs that touch (also at corners); gives a label getter and boxes
function pieces(w, h, set) {
  let parent = new Int32Array(1024), n = 0;
  const x0 = [], x1 = [], ys = [], first = new Int32Array(h + 1);
  const root = i => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  for (let y = 0; y < h; y++) {
    first[y] = n;
    let p = y ? first[y - 1] : 0;
    for (let x = 0; x < w; x++) {
      if (!set(y * w + x)) continue;
      const a = x; while (x + 1 < w && set(y * w + x + 1)) x++;
      if (n === parent.length) { const more = new Int32Array(n * 2); more.set(parent); parent = more; }
      parent[n] = n; x0[n] = a; x1[n] = x; ys[n] = y;
      while (p < first[y] && x1[p] < a - 1) p++;
      for (let q = p; q < first[y] && x0[q] <= x + 1; q++) { const i = root(q), j = root(n); if (i !== j) parent[j] = i; }
      n++;
    }
  }
  first[h] = n;
  const boxes = new Map();
  for (let i = 0; i < n; i++) {
    const r = root(i), b = boxes.get(r);
    if (!b) boxes.set(r, { x0: x0[i], y0: ys[i], x1: x1[i], y1: ys[i] });
    else { b.x0 = Math.min(b.x0, x0[i]); b.x1 = Math.max(b.x1, x1[i]); b.y1 = ys[i]; }
  }
  const label = (x, y) => { let lo = first[y], hi = first[y + 1] - 1; while (lo < hi) { const m = lo + hi + 1 >> 1; if (x0[m] <= x) lo = m; else hi = m - 1; } return root(lo); };
  return { boxes, label };
}
function find({ width: w, height: h, data }, gap = 1) {
  let list = [...pieces(w, h, i => data[4 * i + 3] > 0).boxes.values()];
  // Boxes are within the gap exactly when, each stretched by the gap to the right and downwards, they touch. Painting them all
  // and labelling again costs the same however many there are; repeat, since a merged box can reach further ones.
  gap = Math.max(0, gap | 0);
  for (let before = 0; list.length !== before;) {
    before = list.length;
    const W = w + gap, H = h + gap, sum = new Int32Array((W + 1) * (H + 1));
    for (const b of list) {
      const l = b.x0, r = b.x1 + gap + 1, t = b.y0 * (W + 1), u = (b.y1 + gap + 1) * (W + 1);
      sum[t + l]++; sum[t + r]--; sum[u + l]--; sum[u + r]++;
    }
    const mask = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0, i = y * (W + 1); x < W; x++, i++) {
      sum[i] += (x ? sum[i - 1] : 0) + (y ? sum[i - W - 1] : 0) - (x && y ? sum[i - W - 2] : 0);
      mask[y * W + x] = sum[i] > 0;
    }
    const found = pieces(W, H, i => mask[i]), merged = new Map();
    for (const b of list) {
      const key = found.label(b.x0, b.y0), m = merged.get(key);
      if (!m) merged.set(key, { ...b });
      else { m.x0 = Math.min(m.x0, b.x0); m.y0 = Math.min(m.y0, b.y0); m.x1 = Math.max(m.x1, b.x1); m.y1 = Math.max(m.y1, b.y1); }
    }
    list = [...merged.values()];
  }
  // reading order: a row is what starts beside the topmost sprite left over
  list.sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
  const out = [];
  for (let i = 0; i < list.length;) {
    let j = i + 1; while (j < list.length && (list[j].y0 + list[j].y1) / 2 <= list[i].y1) j++;
    for (const b of list.slice(i, j).sort((a, b) => a.x0 - b.x0)) out.push(b);
    i = j;
  }
  return out;
}

// ---- the editor ----
const ZOOMS = [1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64];
const PALETTE = ('#000000 #222034 #45283c #663931 #8f563b #df7126 #d9a066 #eec39a #fbf236 #99e550 #6abe30 #37946e #4b692f #524b24 #323c39 #3f3f74 ' +
  '#306082 #5b6ee1 #639bff #5fcde4 #cbdbfc #ffffff #9badb7 #847e87 #696a6a #595652 #76428a #ac3232 #d95763 #d77bba #8f974a #8a6f30').split(' ');
const icon = d => `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5">${d}</svg>`;
const TOOLS = [
  ['pencil', 'B', () => tr('Pencil'), '<path d="M2 14l1-4 8-8 3 3-8 8z"/>'], ['eraser', 'E', () => tr('Eraser'), '<path d="M2 11l7-8 5 4-6 7H5zM6 7l5 5"/>'],
  ['line', 'L', () => tr('Line'), '<path d="M3 13L13 3"/>'], ['rect', 'R', () => tr('Rectangle'), '<path d="M2 3h12v10H2z"/>'], ['ellipse', 'O', () => tr('Ellipse'), '<ellipse cx="8" cy="8" rx="6" ry="5"/>'],
  ['fill', 'F', () => tr('Fill'), '<path d="M3 8l5-6 5 6-5 5zM3 8h10M14 11v3"/>'], ['pick', 'I', () => tr('Pick a colour'), '<path d="M2 14l1-3 6-6 2 2-6 6zM8 3l5 5M10 5l3-3 1 1-3 3"/>'],
  ['select', 'S', () => tr('Select'), '<path stroke-dasharray="3 2" d="M2 3h12v10H2z"/>'], ['regions', 'G', () => tr('Regions'), '<path d="M2 2h5v5H2zM9 2h5v5H9zM2 9h5v5H2zM9 9h5v5H9z"/>']];
const hex = c => '#' + c.slice(0, c[3] === 255 ? 3 : 4).map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase();
const unhex = s => { const m = /^#?([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(s.trim()); return m && [0, 2, 4, 6].map(i => i < 6 ? parseInt(m[1].slice(i, i + 2), 16) : m[2] ? parseInt(m[2], 16) : 255); };
const word = c => (c[3] << 24 | c[2] << 16 | c[1] << 8 | c[0]) >>> 0;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const union = (a, b) => !a ? b : !b ? a : { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) };

function make(parent, on = {}) {
  const button = (act, label, inside, title = label) => `<button type="button" data-px="${act}" title="${title}" aria-label="${label}">${inside}</button>`;
  const number = (key, label, value, lo, hi) => `<input type="number" data-px="${key}" aria-label="${label}" value="${value}" min="${lo}" max="${hi}">`;
  const root = document.createElement('div');
  root.className = 'px-root';
  root.innerHTML = `
<div class="px-bar" role="toolbar" aria-label="${tr('Picture tools')}">
  <span class="px-group">${TOOLS.map(([t, k, name, d]) => { const label = name(); return `<button type="button" data-tool="${t}" title="${label} (${k})" aria-label="${label}" aria-pressed="false">${icon(d)}</button>`; }).join('')}</span>
  <span class="px-group"><label>${tr('Brush')} ${number('brush', tr('Brush size'), 1, 1, 16)}</label><label><input type="checkbox" data-px="filled"> ${tr('Filled')}</label></span>
  <span class="px-group">${button('undo', tr('Undo'), icon('<path d="M6 3L3 6l3 3M3 6h6a4 4 0 010 8H6"/>'), tr('Undo (Ctrl+Z)'))}${button('redo', tr('Redo'), icon('<path d="M10 3l3 3-3 3M13 6H7a4 4 0 000 8h3"/>'), tr('Redo (Ctrl+Y)'))}</span>
  <span class="px-group">${button('fliph', tr('Flip horizontally'), icon('<path d="M8 2v12M6 5L2 11h4zM10 5l4 6h-4z"/>'))}${button('flipv', tr('Flip vertically'), icon('<path d="M2 8h12M5 6l6-4v4zM5 10l6 4v-4z"/>'))}${button('rotate', tr('Rotate 90 degrees'), icon('<path d="M13 8a5 5 0 11-2-4M11 1v3.5H7.500"/>'))}</span>
  <span class="px-group">${button('out', tr('Zoom out'), '−', tr('Zoom out (-)'))}${button('in', tr('Zoom in'), '+', tr('Zoom in (+)'))}${button('fit', tr('Fit'), tr('Fit'), tr('Show the whole picture'))}</span>
  <span class="px-group"><label><input type="checkbox" data-px="tiles"> ${tr('Tiles')}</label>${number('tw', tr('Tile width'), 16, 1, 1024)}×${number('th', tr('Tile height'), 16, 1, 1024)}</span>
  <span class="px-group">${button('size', tr('Picture size'), tr('Size…'), tr('Change the picture size'))}</span>
</div>
<form class="px-size" hidden aria-label="${tr('Picture size')}">
  <label>${tr('Width')} ${number('w', tr('Width'), 16, 1, 1024)}</label><label>${tr('Height')} ${number('h', tr('Height'), 16, 1, 1024)}</label>
  <label><input type="radio" name="px-how" value="keep" checked> ${tr('Keep the pixels at the top left')}</label><label><input type="radio" name="px-how" value="scale"> ${tr('Scale (nearest)')}</label>
  <span class="px-group"><button type="submit">${tr('Apply')}</button><button type="button" data-px="nosize">${tr('Cancel')}</button></span>
</form>
<div class="px-middle">
  <div class="px-stage"><canvas tabindex="0" aria-label="${tr('Picture')}"></canvas><p class="px-message" role="alert" hidden></p></div>
  <div class="px-side">
    <div class="px-colours">
      <div class="px-row"><button type="button" class="px-swatch" data-px="first" aria-label="${tr('First colour')}" title="${tr('First colour (left button)')}"><i></i></button><button type="button" class="px-swatch" data-px="second" aria-label="${tr('Second colour, click to swap')}" title="${tr('Second colour (right button); click to swap (X)')}"><i></i></button>${button('swap', tr('Swap colours'), '⇄', tr('Swap colours (X)'))}</div>
      <div class="px-row"><input type="color" data-px="colour" aria-label="${tr('Colour')}"><input type="text" data-px="hex" aria-label="${tr('Colour as hex')}" spellcheck="false" maxlength="9"></div>
      <label class="px-row">${tr('Alpha')} <input type="range" data-px="alpha" aria-label="${tr('Alpha')}" min="0" max="255"><output data-px="alphaout"></output></label>
      <h3>${tr('In this picture')}</h3><div class="px-palette" data-px="used"></div>
      <h3>${tr('General')}</h3><div class="px-palette" data-px="general"></div>
    </div>
    <div class="px-regions" hidden>
      <div class="px-row"><button type="button" data-px="find">${tr('Find sprites')}</button><button type="button" data-px="cut" title="${tr('One region for each tile that is not empty')}">${tr('Cut into tiles')}</button></div>
      <div class="px-ask" data-px="ask" role="alert" hidden><span>${tr('Replace the regions that are there?')}</span><button type="button" data-px="yes">${tr('Replace')}</button><button type="button" data-px="no">${tr('Keep them')}</button></div>
      <p class="px-hint">${tr('Drag on the picture to make a region. Shift+drag makes one inside another.')}</p>
      <ol data-px="list" aria-label="${tr('Regions')}"></ol>
      <div data-px="one" hidden>
        <label class="px-field">${tr('Name')} <input type="text" data-px="name" aria-label="${tr('Region name')}" spellcheck="false"></label>
        <div class="px-numbers">${[['x0', tr('Min x')], ['y0', tr('Min y')], ['x1', tr('Max x')], ['y1', tr('Max y')], ['hx', tr('Hot x')], ['hy', tr('Hot y')]].map(([f, l]) => `<label>${l} <input type="number" data-field="${f}" aria-label="${l}"></label>`).join('')}</div>
        <h3>${tr('Hotspot')}</h3><div class="px-row"><button type="button" data-hot="tl">${tr('Top left')}</button><button type="button" data-hot="c">${tr('Center')}</button><button type="button" data-hot="bc">${tr('Bottom center')}</button></div>
        <div class="px-row"><button type="button" data-px="up" title="${tr('Earlier in the order, a lower number')}">${tr('Move up')}</button><button type="button" data-px="down" title="${tr('Later in the order, a higher number')}">${tr('Move down')}</button><button type="button" data-px="drop">${tr('Delete')}</button></div>
        <h3>${tr('Animation')}</h3>
        <div class="px-numbers"><label>${tr('Pictures')} ${number('count', tr('Number of animation pictures'), 4, 1, 4096)}</label><label>${tr('Frames each')} ${number('speed', tr('Console frames per picture'), 8, 1, 600)}</label></div>
        <canvas class="px-preview" data-px="preview" width="160" height="112" role="img" aria-label="${tr('Animation preview')}"></canvas>
      </div>
    </div>
  </div>
</div>
<div class="px-status"><span data-px="at"></span><span data-px="under"></span><span data-px="selsize"></span><span data-px="picsize"></span><span data-px="zoom"></span></div>`;
  parent.append(root);
  const $ = k => root.querySelector(`[data-px="${k}"]`), stage = root.querySelector('.px-stage'), canvas = stage.querySelector('canvas'), g = canvas.getContext('2d');
  const off = document.createElement('canvas'), og = off.getContext('2d'), floatless = () => { S.float = null; S.sel = null; };
  const checker = document.createElement('canvas'); checker.width = checker.height = 16;          // squares of 8 device pixels
  { const c = checker.getContext('2d'); c.fillStyle = '#1c232b'; c.fillRect(0, 0, 16, 16); c.fillStyle = '#252e38'; c.fillRect(0, 0, 8, 8); c.fillRect(8, 8, 8, 8); }

  const S = { name: null, w: 0, h: 0, data: null, u32: null, regions: [], at: -1, tool: 'pencil', colours: [[0, 0, 0, 255], [255, 255, 255, 255]], zoom: 8, ox: 0, oy: 0, sel: null, float: null, undo: [], redo: [] };
  let given = null, givenText, hidden = true, imageData, dirty = null, frame = 0, needFit = false, drag = null, hover = null, space = false, clip = null, snap = null, changedBox = null;
  let pixelsPending = false, regionsPending = false, timer = 0, queue = Promise.resolve(), anim = 0, step = 0, wheel = 0, asked = null, shows = 0, tickets = 0;

  // ---- the pixels and telling the IDE ----
  function adopt(w, h, data) {
    S.w = w; S.h = h; S.data = data; S.u32 = new Uint32Array(data.buffer);
    off.width = w; off.height = h; imageData = new ImageData(data, w, h); dirty = { x0: 0, y0: 0, x1: w - 1, y1: h - 1 };
  }
  const inside = r => { const c = r && { x0: Math.max(0, r.x0), y0: Math.max(0, r.y0), x1: Math.min(S.w - 1, r.x1), y1: Math.min(S.h - 1, r.y1) }; return c && c.x0 <= c.x1 && c.y0 <= c.y1 ? c : null; };
  const crop = (data, width, x, y, w, h) => { const out = new Uint8ClampedArray(w * h * 4); for (let j = 0; j < h; j++) { const a = ((y + j) * width + x) * 4; out.set(data.subarray(a, a + w * 4), j * w * 4); } return out; };
  const place = (data, width, x, y, w, h, from) => { for (let j = 0; j < h; j++) data.set(from.subarray(j * w * 4, (j + 1) * w * 4), ((y + j) * width + x) * 4); };
  function touch(r) { r = inside(r); if (!r) return; dirty = union(dirty, r); changedBox = union(changedBox, r); redraw(); }
  function begin() { snap = S.data.slice(); changedBox = null; }
  function end() {          // the changed rectangle, before and after, is one step of history
    const r = changedBox, old = snap; snap = null; changedBox = null;
    if (!r || !old) return;
    const w = r.x1 - r.x0 + 1, h = r.y1 - r.y0 + 1, a = crop(old, S.w, r.x0, r.y0, w, h), b = crop(S.data, S.w, r.x0, r.y0, w, h);
    if (a.every((v, i) => v === b[i])) return;
    remember({ x: r.x0, y: r.y0, w, h, a, b }); later(true, false);
  }
  function remember(entry) {
    S.undo.push(entry); S.redo.length = 0;
    const cost = e => (e.a ? 2 * e.a.length : 0) + (e.size ? e.size[0].data.length + e.size[1].data.length : 0) + (e.list ? (e.list[0].length + e.list[1].length) * 100 : 0);
    let total = S.undo.reduce((s, e) => s + cost(e), 0);
    while (S.undo.length > 1 && (S.undo.length > 200 || total > 1e8)) total -= cost(S.undo.shift());
    buttons();
  }
  function travel(back) {
    const e = !drag && (back ? S.undo : S.redo).pop(); if (!e) return;
    (back ? S.redo : S.undo).push(e); floatless();
    const k = back ? 0 : 1;
    if (e.a) { place(S.data, S.w, e.x, e.y, e.w, e.h, back ? e.a : e.b); dirty = union(dirty, { x0: e.x, y0: e.y, x1: e.x + e.w - 1, y1: e.y + e.h - 1 }); later(true, false); }
    if (e.size) { adopt(e.size[k].w, e.size[k].h, e.size[k].data.slice()); later(true, false); }
    if (e.list) { S.regions = e.list[k].map(r => ({ ...r })); S.at = Math.min(S.at, S.regions.length - 1); later(false, true); regionPanel(); }
    buttons(); redraw();
  }
  function later(pixels, regions) {
    pixelsPending ||= pixels; regionsPending ||= regions;
    clearTimeout(timer); timer = setTimeout(emit, 400);
  }
  function emit() {
    clearTimeout(timer);
    const name = S.name, failed = e => on.error?.(`${name}: ${e.message || e}`);
    if (pixelsPending) {
      pixelsPending = false; usedColours();
      const picture = { width: S.w, height: S.h, data: S.data.slice() }, mine = shows;
      queue = queue.then(async () => { const b = await encode(picture); if (mine === shows) given = b; await on.changed?.(b, name); }).catch(failed);
    }
    if (regionsPending) {
      regionsPending = false;
      const t = write(S.regions); givenText = t;
      queue = queue.then(() => on.regions?.(t, name)).catch(failed);
    }
    return queue;
  }
  const flush = () => emit();

  // ---- drawing ----
  const colour = right => S.colours[right ? 1 : 0];
  function stamp(x, y, v, size) {
    const a = x - (size >> 1), b = y - (size >> 1), r = inside({ x0: a, y0: b, x1: a + size - 1, y1: b + size - 1 }); if (!r) return;
    for (let j = r.y0; j <= r.y1; j++) S.u32.fill(v, j * S.w + r.x0, j * S.w + r.x1 + 1);
    touch(r);
  }
  function line(a, b, v, size) {
    let { x, y } = a; const dx = Math.abs(b.x - x), dy = -Math.abs(b.y - y), sx = x < b.x ? 1 : -1, sy = y < b.y ? 1 : -1;
    for (let err = dx + dy; ;) {
      stamp(x, y, v, size);
      if (x === b.x && y === b.y) return;
      const e = 2 * err; if (e >= dy) { err += dy; x += sx; } if (e <= dx) { err += dx; y += sy; }
    }
  }
  function shape(tool, a, b, v, size, filled, shift) {
    if (shift) {
      const dx = b.x - a.x, dy = b.y - a.y, n = Math.max(Math.abs(dx), Math.abs(dy));
      if (tool === 'line') { const t = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * Math.PI / 4; b = { x: a.x + Math.round(Math.cos(t)) * n, y: a.y + Math.round(Math.sin(t)) * n }; }
      else b = { x: a.x + (dx < 0 ? -n : n), y: a.y + (dy < 0 ? -n : n) };
    }
    if (tool === 'line') return line(a, b, v, size);
    const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
    const span = (l, r, y) => { if (filled) { for (let x = Math.max(0, l); x <= Math.min(S.w - 1, r); x++) stamp(x, y, v, 1); } else for (let x = l; x <= r; x++) stamp(x, y, v, size); };
    if (tool === 'rect') {
      if (filled) { for (let y = y0; y <= y1; y++) span(x0, x1, y); }
      else { span(x0, x1, y0); span(x0, x1, y1); for (let y = y0 + 1; y < y1; y++) { stamp(x0, y, v, size); stamp(x1, y, v, size); } }
      return;
    }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = (x1 - x0 + 1) / 2, ry = (y1 - y0 + 1) / 2;
    const rows = []; for (let y = y0; y <= y1; y++) { const t = (y - cy) / ry, half = rx * Math.sqrt(Math.max(0, 1 - t * t)), l = Math.ceil(cx - half - .001); rows.push([Math.min(l, Math.floor(cx)), Math.max(x0 + x1 - l, Math.ceil(cx))]); }
    rows.forEach(([l, r], i) => {       // the outline is what has no neighbour above, below or beside it inside the ellipse
      const p = rows[i - 1], q = rows[i + 1], y = y0 + i;
      if (filled || !p || !q) return span(l, r, y);
      const left = Math.max(l, p[0] - 1, q[0] - 1), right = Math.min(r, p[1] + 1, q[1] + 1);
      if (left >= right) span(l, r, y); else { span(l, left, y); span(right, r, y); }
    });
  }
  function fill(x, y, v) {
    const { w, h, u32 } = S, from = u32[y * w + x]; if (from === v) return;
    begin();
    const stack = [y * w + x];
    while (stack.length) {
      const i = stack.pop(); if (u32[i] !== from) continue;
      const row = i - i % w, yy = row / w;
      let l = i, r = i; while (l > row && u32[l - 1] === from) l--; while (r < row + w - 1 && u32[r + 1] === from) r++;
      u32.fill(v, l, r + 1); changedBox = union(changedBox, { x0: l - row, y0: yy, x1: r - row, y1: yy });
      for (const d of [-w, w]) if (d < 0 ? yy > 0 : yy < h - 1) for (let k = l + d, open = false; k <= r + d; k++) { if (u32[k] !== from) open = false; else if (!open) { stack.push(k); open = true; } }
    }
    dirty = union(dirty, changedBox); redraw(); end();
  }

  // ---- the selection ----
  const selBox = s => ({ x0: s.x, y0: s.y, x1: s.x + s.w - 1, y1: s.y + s.h - 1 });
  const cut = s => crop(S.data, S.w, s.x, s.y, s.w, s.h);
  function lift(copy) {
    const s = S.sel;
    if (S.float) { if (copy) S.float.under = S.data.slice(); return; }
    S.float = { data: cut(s), under: S.data.slice() };
    if (!copy) { for (let j = 0; j < s.h; j++) S.float.under.fill(0, ((s.y + j) * S.w + s.x) * 4, ((s.y + j) * S.w + s.x + s.w) * 4); }
  }
  function unput() {          // put back what is under the floating pixels
    const r = inside(selBox(S.sel)); if (!r) return;
    for (let y = r.y0; y <= r.y1; y++) { const a = (y * S.w + r.x0) * 4; S.data.set(S.float.under.subarray(a, a + (r.x1 - r.x0 + 1) * 4), a); }
    touch(r);
  }
  function put() {            // pixels that are wholly empty let what is under them show
    const s = S.sel, r = inside(selBox(s)); if (!r) return;
    const from = new Uint32Array(S.float.data.buffer);
    for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) { const v = from[(y - s.y) * s.w + x - s.x]; if (v) S.u32[y * S.w + x] = v; }
    touch(r);
  }
  function moveTo(x, y) {
    const s = S.sel; if (x === s.x && y === s.y) return;
    unput(); s.x = x; s.y = y; put(); status(); redraw();
  }
  const keepNear = (x, y) => [clamp(x, 1 - S.sel.w, S.w - 1), clamp(y, 1 - S.sel.h, S.h - 1)];       // never wholly outside
  function nudge(dx, dy) { begin(); lift(false); moveTo(...keepNear(S.sel.x + dx, S.sel.y + dy)); end(); }
  function erase() {
    if (!S.sel) return;
    begin();
    if (S.float) { unput(); S.float = null; const r = inside(selBox(S.sel)); S.sel = r && { x: r.x0, y: r.y0, w: r.x1 - r.x0 + 1, h: r.y1 - r.y0 + 1 }; }
    else { for (let y = S.sel.y; y < S.sel.y + S.sel.h; y++) S.u32.fill(0, y * S.w + S.sel.x, y * S.w + S.sel.x + S.sel.w); touch(selBox(S.sel)); }
    end(); status(); redraw();
  }
  function copy() { if (S.sel) clip = { w: S.sel.w, h: S.sel.h, data: S.float ? S.float.data.slice() : cut(S.sel) }; }
  function paste() {
    if (!clip || !S.data) return;
    floatless(); tool('select'); begin();
    const x = clamp(Math.ceil(-S.ox / S.zoom), 0, S.w - 1), y = clamp(Math.ceil(-S.oy / S.zoom), 0, S.h - 1);
    S.sel = { x, y, w: clip.w, h: clip.h }; S.float = { data: clip.data.slice(), under: S.data.slice() }; put(); end(); status();
  }
  function turned(data, w, h, how) {
    const from = new Uint32Array(data.buffer), out = new Uint32Array(w * h), W = how === 'rotate' ? h : w;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++)
      out[how === 'fliph' ? y * w + w - 1 - x : how === 'flipv' ? (h - 1 - y) * w + x : x * W + h - 1 - y] = from[y * w + x];
    return new Uint8ClampedArray(out.buffer);
  }
  function transform(how) {
    if (!S.data || drag) return;
    if (S.sel) {
      begin(); lift(false); unput();
      const s = S.sel; S.float.data = turned(S.float.data, s.w, s.h, how);
      if (how === 'rotate') { const d = s.w - s.h >> 1; [s.x, s.y, s.w, s.h] = [s.x + d, s.y - d, s.h, s.w]; [s.x, s.y] = keepNear(s.x, s.y); }
      put(); end(); status(); redraw();
    } else if (how !== 'rotate' || S.w === S.h) {
      begin(); S.data.set(turned(S.data, S.w, S.h, how)); touch({ x0: 0, y0: 0, x1: S.w - 1, y1: S.h - 1 }); end();
    } else resized(S.h, S.w, turned(S.data, S.w, S.h, how), S.regions);
  }
  function resized(w, h, data, regions) {
    const e = { size: [{ w: S.w, h: S.h, data: S.data.slice() }, { w, h, data: data.slice() }] };
    if (regions !== S.regions) { e.list = [S.regions, regions].map(l => l.map(r => ({ ...r }))); S.regions = regions; }
    floatless(); adopt(w, h, data); remember(e); later(true, !!e.list); needFit = true; regionPanel(); redraw();
  }
  function resize(w, h, scale) {
    if (!S.data || (w === S.w && h === S.h)) return;
    const data = new Uint8ClampedArray(w * h * 4), to = new Uint32Array(data.buffer);
    for (let y = 0; y < (scale ? h : Math.min(h, S.h)); y++) {
      if (scale) { const row = Math.floor(y * S.h / h) * S.w; for (let x = 0; x < w; x++) to[y * w + x] = S.u32[row + Math.floor(x * S.w / w)]; }
      else to.set(S.u32.subarray(y * S.w, y * S.w + Math.min(w, S.w)), y * w);
    }
    const sx = v => Math.round(v * w / S.w), sy = v => Math.round(v * h / S.h);
    resized(w, h, data, scale && S.regions.length ? S.regions.map(r => ({ name: r.name, x0: sx(r.x0), y0: sy(r.y0), x1: Math.max(sx(r.x0), sx(r.x1 + 1) - 1), y1: Math.max(sy(r.y0), sy(r.y1 + 1) - 1), hx: sx(r.hx), hy: sy(r.hy) })) : S.regions);
  }

  // ---- regions ----
  const tileOn = () => $('tiles').checked, tileSize = () => [clamp(+$('tw').value | 0 || 16, 1, 1024), clamp(+$('th').value | 0 || 16, 1, 1024)];
  const copyList = () => S.regions.map(r => ({ ...r }));
  function edit(f) {          // one undoable change of the regions
    const before = copyList(); f(); regionsDone(before);
  }
  function regionsDone(before) {
    if (write(before) !== write(S.regions)) { remember({ list: [before, copyList()] }); later(false, true); }
    regionPanel(); redraw();
  }
  function unique(want, self) {
    const base = identifier(want.trim() || 'region'), used = new Set(S.regions.filter((_, i) => i !== self).map(r => r.name.toUpperCase()));
    let n = base, k = 2; while (used.has(n.toUpperCase())) n = base + '_' + k++;
    return n;
  }
  const fresh = () => { const used = new Set(S.regions.map(r => r.name.toUpperCase())); let k = S.regions.length; while (used.has('REGION_' + k)) k++; return 'region_' + k; };
  function many(boxes) {
    edit(() => { S.regions = boxes.slice(0, 4096).map((b, i) => ({ name: 'region_' + i, x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1, hx: b.x0, hy: b.y0 })); S.at = S.regions.length ? 0 : -1; });
  }
  function tiles() {
    const [tw, th] = tileSize(), out = [];
    for (let y = 0; y < S.h; y += th) for (let x = 0; x < S.w && out.length < 4096; x += tw) {
      const box = { x0: x, y0: y, x1: Math.min(S.w, x + tw) - 1, y1: Math.min(S.h, y + th) - 1 };
      let any = false;
      for (let j = y; j <= box.y1 && !any; j++) for (let i = x; i <= box.x1; i++) if (S.data[(j * S.w + i) * 4 + 3]) { any = true; break; }
      if (any) out.push(box);
    }
    return out;
  }
  function replacing(action) {
    if (!S.data) return;
    asked = S.regions.length ? action : null; $('ask').hidden = !asked;
    if (asked) $('yes').focus(); else action();
  }
  function select(i) { S.at = i; step = 0; regionPanel(); redraw(); }
  function regionPanel(listToo = true) {
    const ol = $('list'), r = S.regions[S.at];
    if (listToo) {
      ol.innerHTML = S.regions.map((r, i) => `<li><button type="button" data-region="${i}" aria-current="${i === S.at}"><span>${i}</span><span>${r.name}</span><span>${r.x1 - r.x0 + 1}×${r.y1 - r.y0 + 1}</span></button></li>`).join('');
      const b = ol.querySelector('[aria-current=true]');
      if (b) { const li = b.parentNode; if (li.offsetTop < ol.scrollTop || li.offsetTop + li.offsetHeight > ol.scrollTop + ol.clientHeight) ol.scrollTop = li.offsetTop - ol.clientHeight / 2; }
    }
    $('one').hidden = !r;
    if (r) {
      for (const input of [$('name'), ...root.querySelectorAll('[data-field]')]) { if (input !== document.activeElement) input.value = r[input.dataset.field || 'name']; }
      $('name').title = r.name;
      $('up').disabled = S.at === 0; $('down').disabled = S.at === S.regions.length - 1;
    }
    animate();
  }
  function animate() {
    clearTimeout(anim);
    const r = S.regions[S.at]; if (!r || hidden || S.tool !== 'regions') return;
    const list = S.regions.slice(S.at, S.at + Math.max(1, +$('count').value | 0)), view = $('preview'), c = view.getContext('2d');
    const left = Math.min(...list.map(r => r.x0 - r.hx)), top = Math.min(...list.map(r => r.y0 - r.hy)), w = Math.max(...list.map(r => r.x1 + 1 - r.hx)) - left, h = Math.max(...list.map(r => r.y1 + 1 - r.hy)) - top;
    let s = Math.min(view.width / w, view.height / h); if (s >= 1) s = Math.min(8, Math.floor(s));
    const f = list[step % list.length], x = Math.round((view.width - w * s) / 2 + (f.x0 - f.hx - left) * s), y = Math.round((view.height - h * s) / 2 + (f.y0 - f.hy - top) * s);
    refresh(); c.clearRect(0, 0, view.width, view.height); c.imageSmoothingEnabled = false;
    if (f.x1 >= f.x0 && f.y1 >= f.y0) c.drawImage(off, f.x0, f.y0, f.x1 - f.x0 + 1, f.y1 - f.y0 + 1, x, y, (f.x1 - f.x0 + 1) * s, (f.y1 - f.y0 + 1) * s);
    view.dataset.frame = step % list.length;
    anim = setTimeout(() => { step++; animate(); }, clamp(+$('speed').value || 8, 1, 600) * 1000 / 60);
  }
  // what the pointer is on: the hotspot or a handle of the chosen region, else a region
  function hit(p) {
    const r = S.regions[S.at], z = S.zoom, near = (x, y) => Math.abs(p.sx - (S.ox + x * z)) <= 7 && Math.abs(p.sy - (S.oy + y * z)) <= 7;
    if (r) {
      if (near(r.hx + .5, r.hy + .5) && !p.shift) return { kind: 'hot', i: S.at };
      for (const [ex, ey] of [[0, 0], [2, 0], [0, 2], [2, 2], [1, 0], [1, 2], [0, 1], [2, 1]])
        if (near([r.x0, (r.x0 + r.x1 + 1) / 2, r.x1 + 1][ex], [r.y0, (r.y0 + r.y1 + 1) / 2, r.y1 + 1][ey])) return { kind: 'size', i: S.at, ex, ey };
    }
    if (p.shift) return null;
    const has = r => p.x >= r.x0 && p.x <= r.x1 && p.y >= r.y0 && p.y <= r.y1, area = r => (r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1);
    if (r && has(r)) return { kind: 'move', i: S.at };
    let best = -1; S.regions.forEach((q, i) => { if (has(q) && (best < 0 || area(q) < area(S.regions[best]))) best = i; });
    return best < 0 ? null : { kind: 'move', i: best };
  }
  function regionDrag(p) {
    const h = hit(p), before = copyList(), [tw, th] = tileOn() ? tileSize() : [1, 1];
    const px = q => clamp(q.x, 0, S.w - 1), py = q => clamp(q.y, 0, S.h - 1);
    const lo = (v, t) => Math.floor(v / t) * t, hi = (v, t, most) => Math.min(most - 1, lo(v, t) + t - 1);
    if (h) select(h.i);
    const start = h && { ...S.regions[h.i] };
    let made = null;
    return {
      move(q) {
        if (!h) {
          if (!made && q.x === p.x && q.y === p.y) return;
          if (!made) { if (S.regions.length >= 4096) return; S.regions.push(made = { name: fresh() }); S.at = S.regions.length - 1; }
          made.x0 = made.hx = lo(Math.min(px(p), px(q)), tw); made.y0 = made.hy = lo(Math.min(py(p), py(q)), th);
          made.x1 = hi(Math.max(px(p), px(q)), tw, S.w); made.y1 = hi(Math.max(py(p), py(q)), th, S.h);
        } else {
          const r = S.regions[h.i];
          if (h.kind === 'hot') { r.hx = q.x; r.hy = q.y; }
          else if (h.kind === 'move') {
            const dx = clamp(Math.round((q.x - p.x) / tw) * tw, -start.x0, Math.max(-start.x0, S.w - 1 - start.x1)), dy = clamp(Math.round((q.y - p.y) / th) * th, -start.y0, Math.max(-start.y0, S.h - 1 - start.y1));
            Object.assign(r, { x0: start.x0 + dx, x1: start.x1 + dx, hx: start.hx + dx, y0: start.y0 + dy, y1: start.y1 + dy, hy: start.hy + dy });
          } else {
            if (h.ex === 0) r.x0 = Math.min(lo(px(q), tw), start.x1); if (h.ex === 2) r.x1 = Math.max(hi(px(q), tw, S.w), start.x0);
            if (h.ey === 0) r.y0 = Math.min(lo(py(q), th), start.y1); if (h.ey === 2) r.y1 = Math.max(hi(py(q), th, S.h), start.y0);
            if (start.hx === start.x0 && start.hy === start.y0) { r.hx = r.x0; r.hy = r.y0; }      // a top left hotspot stays one
          }
        }
        regionPanel(false); redraw();
      },
      up() { if (!h && !made) select(-1); else regionsDone(before); }
    };
  }

  // ---- showing ----
  function redraw() { if (!frame && !hidden) frame = requestAnimationFrame(draw); }
  function refresh() {
    if (!dirty || !S.data) return;
    og.putImageData(imageData, 0, 0, dirty.x0, dirty.y0, dirty.x1 - dirty.x0 + 1, dirty.y1 - dirty.y0 + 1); dirty = null;
  }
  function fit() {
    const cw = stage.clientWidth, ch = stage.clientHeight; if (!cw || !ch || !S.data) { needFit = true; return; }
    needFit = false; fitted = true;
    S.zoom = ZOOMS.filter(z => S.w * z <= cw - 16 && S.h * z <= ch - 16).pop() || 1;
    S.ox = Math.round((cw - S.w * S.zoom) / 2); S.oy = Math.round((ch - S.h * S.zoom) / 2);
    status(); redraw();
  }
  let fitted = false;           // shown whole: keep it so when there is more or less room
  function pan(x, y) {          // some of the picture always stays in sight
    const cw = stage.clientWidth, ch = stage.clientHeight, z = S.zoom; fitted = false;
    S.ox = Math.round(clamp(x, 32 - S.w * z, cw - 32)); S.oy = Math.round(clamp(y, 32 - S.h * z, ch - 32)); redraw();
  }
  function zoom(dir, px = stage.clientWidth / 2, py = stage.clientHeight / 2) {
    if (!S.data) return;
    const z = ZOOMS[clamp(ZOOMS.indexOf(S.zoom) + dir, 0, ZOOMS.length - 1)], tx = (px - S.ox) / S.zoom, ty = (py - S.oy) / S.zoom;
    S.zoom = z; pan(px - tx * z, py - ty * z); status();
  }
  function draw() {
    frame = 0;
    const dpr = window.devicePixelRatio || 1, cw = stage.clientWidth, ch = stage.clientHeight;
    if (hidden || !cw || !ch) return;
    if (needFit) fit();
    const W = Math.round(cw * dpr), H = Math.round(ch * dpr);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    g.clearRect(0, 0, W, H);
    if (!S.data) return;
    refresh();
    const z = S.zoom, X = v => Math.round((S.ox + v * z) * dpr), Y = v => Math.round((S.oy + v * z) * dpr), one = Math.max(1, Math.round(dpr));
    const sx = clamp(Math.floor(-S.ox / z), 0, S.w), sy = clamp(Math.floor(-S.oy / z), 0, S.h), ex = clamp(Math.ceil((cw - S.ox) / z), 0, S.w), ey = clamp(Math.ceil((ch - S.oy) / z), 0, S.h);
    if (ex <= sx || ey <= sy) return;
    g.fillStyle = g.createPattern(checker, 'repeat'); g.fillRect(X(sx), Y(sy), X(ex) - X(sx), Y(ey) - Y(sy));
    g.imageSmoothingEnabled = false; g.drawImage(off, sx, sy, ex - sx, ey - sy, X(sx), Y(sy), X(ex) - X(sx), Y(ey) - Y(sy));
    const grid = (tw, th, style) => {
      g.fillStyle = style;
      for (let x = Math.ceil(sx / tw) * tw; x <= ex; x += tw) g.fillRect(X(x), Y(sy), one, Y(ey) - Y(sy));
      for (let y = Math.ceil(sy / th) * th; y <= ey; y += th) g.fillRect(X(sx), Y(y), X(ex) - X(sx), one);
    };
    if (z >= 8) grid(1, 1, '#80808038');
    if (tileOn()) { const [tw, th] = tileSize(); if (tw * z >= 4 && th * z >= 4) grid(tw, th, '#5fcde4aa'); }
    const box = (x0, y0, x1, y1, style, dash) => {
      const a = X(x0) + .5, b = Y(y0) + .5, w = X(x1 + 1) - X(x0), h = Y(y1 + 1) - Y(y0);
      g.lineWidth = one; g.setLineDash([]); g.strokeStyle = dash ? '#000' : style; g.strokeRect(a, b, w, h);
      if (dash) { g.setLineDash([4 * dpr, 4 * dpr]); g.strokeStyle = style; g.strokeRect(a, b, w, h); g.setLineDash([]); }
    };
    if (S.tool === 'regions') {
      S.regions.forEach((r, i) => { if (i !== S.at) box(r.x0, r.y0, r.x1, r.y1, '#ff7a6ecc'); });
      const r = S.regions[S.at];
      if (r) {
        box(r.x0, r.y0, r.x1, r.y1, '#ffd060');
        const s = 6 * dpr; g.fillStyle = '#ffd060';
        for (const x of [X(r.x0), (X(r.x0) + X(r.x1 + 1)) / 2, X(r.x1 + 1)]) for (const y of [Y(r.y0), (Y(r.y0) + Y(r.y1 + 1)) / 2, Y(r.y1 + 1)])
          if (!(x === (X(r.x0) + X(r.x1 + 1)) / 2 && y === (Y(r.y0) + Y(r.y1 + 1)) / 2)) g.fillRect(Math.round(x - s / 2), Math.round(y - s / 2), s, s);
        const hx = X(r.hx + .5), hy = Y(r.hy + .5), arm = 8 * dpr;
        for (const [style, wide] of [['#000', 3 * one], ['#fff', one]]) { g.strokeStyle = style; g.lineWidth = wide; g.beginPath(); g.moveTo(hx - arm, hy); g.lineTo(hx + arm, hy); g.moveTo(hx, hy - arm); g.lineTo(hx, hy + arm); g.stroke(); }
      }
    }
    if (S.sel) box(S.sel.x, S.sel.y, S.sel.x + S.sel.w - 1, S.sel.y + S.sel.h - 1, '#fff', true);
    if (hover && !drag && ['pencil', 'eraser', 'line', 'rect', 'ellipse'].includes(S.tool)) {
      const n = +$('brush').value || 1, a = hover.x - (n >> 1), b = hover.y - (n >> 1); box(a, b, a + n - 1, b + n - 1, '#ffffff99');
    }
  }
  function status() {
    const p = hover && S.data && hover.x >= 0 && hover.y >= 0 && hover.x < S.w && hover.y < S.h ? hover : null;
    $('at').textContent = p ? `${p.x}, ${p.y}` : '';
    $('under').textContent = p ? hex([...S.data.subarray((p.y * S.w + p.x) * 4, (p.y * S.w + p.x) * 4 + 4)]) : '';
    $('selsize').textContent = S.sel ? tr('Selection {0} × {1}', S.sel.w, S.sel.h) : '';
    $('picsize').textContent = S.data ? tr('Picture {0} × {1}', S.w, S.h) : '';
    $('zoom').textContent = S.data ? `${S.zoom}×` : '';
  }
  function buttons() { $('undo').disabled = !S.undo.length; $('redo').disabled = !S.redo.length; }
  function tool(t) {
    if (drag) return;
    if (t !== 'select') floatless();
    S.tool = t; asked = null; $('ask').hidden = true;
    for (const b of root.querySelectorAll('[data-tool]')) b.setAttribute('aria-pressed', b.dataset.tool === t);
    root.querySelector('.px-colours').hidden = t === 'regions'; root.querySelector('.px-regions').hidden = t !== 'regions';
    regionPanel(); status(); redraw();
  }

  // ---- colours ----
  const chip = c => `linear-gradient(rgba(${c[0]},${c[1]},${c[2]},${c[3] / 255}),rgba(${c[0]},${c[1]},${c[2]},${c[3] / 255}))`;
  function setColour(c, i = 0) {
    S.colours[i] = [...c];
    ['first', 'second'].forEach((k, i) => $(k).firstChild.style.backgroundImage = chip(S.colours[i]));
    const a = S.colours[0];
    $('colour').value = hex([a[0], a[1], a[2], 255]).toLowerCase(); $('alpha').value = a[3]; $('alphaout').textContent = a[3];
    if (document.activeElement !== $('hex')) $('hex').value = hex(a);
  }
  const swap = () => { const [a, b] = S.colours; setColour(b, 0); setColour(a, 1); };
  const swatches = (box, list) => { box.innerHTML = list.map(c => `<button type="button" data-colour="${hex(c)}" aria-label="${hex(c)}" title="${hex(c)}"><i style="background-image:${chip(c)}"></i></button>`).join(''); };
  let table, counts;
  function usedColours() {      // counted in a fixed table, so that a big picture does not stall the page
    const SIZE = 1 << 17; table ||= new Uint32Array(SIZE); counts ||= new Uint32Array(SIZE); table.fill(0); counts.fill(0);
    let kinds = 0, last = 0, slot = -1;
    const u = S.u32;
    for (let i = 0; u && i < u.length; i++) {
      const v = u[i]; if (v >>> 24 === 0) continue;
      if (v !== last) {
        slot = Math.imul(v, 0x9E3779B1) >>> 15;
        while (table[slot] && table[slot] !== v) slot = slot + 1 & SIZE - 1;
        if (!table[slot]) { if (kinds >= SIZE / 2) continue; table[slot] = v; kinds++; }
        last = v;
      }
      counts[slot]++;
    }
    const found = []; for (let i = 0; i < SIZE; i++) if (counts[i]) found.push(i);
    found.sort((a, b) => counts[b] - counts[a]);
    swatches($('used'), found.slice(0, 64).map(i => [0, 8, 16, 24].map(s => table[i] >>> s & 255)));
  }

  // ---- pointer ----
  function point(e) {
    const b = canvas.getBoundingClientRect(), sx = e.clientX - b.left, sy = e.clientY - b.top;
    return { sx, sy, x: Math.floor((sx - S.ox) / S.zoom), y: Math.floor((sy - S.oy) / S.zoom), shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey };
  }
  function pickAt(p, right) { if (p.x >= 0 && p.y >= 0 && p.x < S.w && p.y < S.h) { const i = (p.y * S.w + p.x) * 4; setColour([...S.data.subarray(i, i + 4)], right ? 1 : 0); } }
  function down(e) {
    if (drag || !S.data || !e.isPrimary) return;
    e.preventDefault(); canvas.focus({ preventScroll: true });
    try { canvas.setPointerCapture(e.pointerId); } catch { /* a pointer the browser no longer knows */ }
    const p = point(e), right = e.button === 2, t = S.tool;
    if (e.button === 1 || space) { const x = S.ox - p.sx, y = S.oy - p.sy; drag = { move: q => pan(x + q.sx, y + q.sy), up() {} }; }
    else if (e.button !== 0 && !right) return;
    else if (t === 'pick' || (p.alt && t !== 'select' && t !== 'regions')) { pickAt(p, right); drag = { move: q => pickAt(q, right), up() {} }; }
    else if (t === 'fill') { if (p.x >= 0 && p.y >= 0 && p.x < S.w && p.y < S.h) fill(p.x, p.y, word(colour(right))); }
    else if (t === 'regions') { if (!right) drag = regionDrag(p); }
    else if (t === 'select') {
      const s = S.sel;
      if (s && p.x >= s.x && p.y >= s.y && p.x < s.x + s.w && p.y < s.y + s.h) {
        const dx = s.x - p.x, dy = s.y - p.y, copying = p.ctrl || p.alt;
        let moved = false;
        begin();
        drag = { move(q) { const [x, y] = keepNear(q.x + dx, q.y + dy); if (!moved && (x !== s.x || y !== s.y)) { moved = true; lift(copying); } if (moved) moveTo(x, y); }, up: end };
      } else {
        floatless(); status(); redraw();
        const clip = q => ({ x: clamp(q.x, 0, S.w - 1), y: clamp(q.y, 0, S.h - 1) }), a = clip(p);
        drag = { move(q) { const b = clip(q); if (!S.sel && b.x === a.x && b.y === a.y) return; S.sel = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x) + 1, h: Math.abs(a.y - b.y) + 1 }; status(); redraw(); }, up() {} };
      }
    } else {
      const v = t === 'eraser' ? 0 : word(colour(right)), size = clamp(+$('brush').value | 0 || 1, 1, 16), filled = $('filled').checked;
      begin();
      if (t === 'pencil' || t === 'eraser') { let last = p; stamp(p.x, p.y, v, size); drag = { move(q) { line(last, q, v, size); last = q; }, up: end }; }
      else {
        const show = q => {     // take the last try away, then draw the shape as it is now
          const r = changedBox;
          if (r) { for (let y = r.y0; y <= r.y1; y++) { const a = (y * S.w + r.x0) * 4; S.data.set(snap.subarray(a, a + (r.x1 - r.x0 + 1) * 4), a); } dirty = union(dirty, r); }
          changedBox = null; shape(t, p, q, v, size, filled && t !== 'line', q.shift);
        };
        show(p); drag = { move: show, up: end };
      }
    }
    redraw();
  }
  function move(e) {
    if (!e.isPrimary) return;
    const p = point(e); hover = p;
    if (drag) drag.move(p);
    else if (S.tool === 'regions' && S.data) { const h = hit(p); canvas.style.cursor = !h ? 'crosshair' : h.kind === 'move' ? 'move' : h.kind === 'hot' ? 'grab' : ['nwse', 'ns', 'nesw', 'ew', '', 'ew', 'nesw', 'ns', 'nwse'][h.ey * 3 + h.ex] + '-resize'; }
    else canvas.style.cursor = space ? 'grab' : S.tool === 'select' && S.sel && p.x >= S.sel.x && p.y >= S.sel.y && p.x < S.sel.x + S.sel.w && p.y < S.sel.y + S.sel.h ? 'move' : 'crosshair';
    status(); redraw();
  }
  function up() { if (drag) { const d = drag; drag = null; d.up(); status(); redraw(); } }
  canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up); canvas.addEventListener('lostpointercapture', up);
  canvas.addEventListener('pointerleave', () => { if (!drag) { hover = null; status(); redraw(); } });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });       // no autoscroll
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    wheel += e.deltaY * (e.deltaMode ? 40 : 1);
    if (Math.abs(wheel) < 40) return;
    const p = point(e); zoom(wheel < 0 ? 1 : -1, p.sx, p.sy); wheel = 0;
  }, { passive: false });

  // ---- keys: only those typed inside the editor, and only ours are kept from the page ----
  root.addEventListener('keydown', e => {
    const t = e.target;
    if (hidden || !S.data || (t.matches('input:not([type=checkbox], [type=radio], [type=range]), textarea, select'))) return;
    const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey, onCanvas = t === canvas;
    let act;
    if (ctrl) act = e.altKey ? null : k === 'z' ? () => travel(!e.shiftKey) : k === 'y' ? () => travel(false) : k === 'c' && S.sel ? copy : k === 'x' && S.sel ? () => { copy(); erase(); } : k === 'v' && clip ? paste
      : k === 'a' ? () => { floatless(); tool('select'); S.sel = { x: 0, y: 0, w: S.w, h: S.h }; status(); redraw(); } : null;
    else if (!e.altKey) {
      const found = TOOLS.find(x => x[1].toLowerCase() === k), d = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k];
      act = found ? () => tool(found[0]) : k === 'x' ? swap : k === '+' || k === '=' ? () => zoom(1) : k === '-' ? () => zoom(-1)
        : k === 'escape' && (S.sel || asked || !form.hidden) ? () => { floatless(); asked = null; $('ask').hidden = true; form.hidden = true; status(); redraw(); }
        : (k === 'delete' || k === 'backspace') && S.tool === 'regions' && S.regions[S.at] ? () => $('drop').click() : (k === 'delete' || k === 'backspace') && S.sel ? erase
        : d && S.sel && onCanvas ? () => nudge(d[0] * (e.shiftKey ? 8 : 1), d[1] * (e.shiftKey ? 8 : 1))
        : k === ' ' && onCanvas ? () => { space = true; canvas.style.cursor = 'grab'; } : null;
    }
    if (!act) return;
    e.preventDefault(); e.stopPropagation();
    if (!drag) act();
  });
  root.addEventListener('keyup', e => { if (e.key === ' ') space = false; });
  root.addEventListener('focusout', e => { if (!root.contains(e.relatedTarget)) space = false; });

  // ---- buttons and fields ----
  const form = root.querySelector('.px-size');
  form.onsubmit = e => {
    e.preventDefault();
    resize(clamp(+$('w').value | 0 || S.w, 1, 1024), clamp(+$('h').value | 0 || S.h, 1, 1024), form.querySelector('[value=scale]').checked);
    form.hidden = true; canvas.focus();
  };
  const actions = {
    undo: () => travel(true), redo: () => travel(false), fliph: () => transform('fliph'), flipv: () => transform('flipv'), rotate: () => transform('rotate'),
    in: () => zoom(1), out: () => zoom(-1), fit, swap, second: swap, first: () => $('colour').click(),
    size: () => { if (!S.data) return; form.hidden = !form.hidden; $('w').value = S.w; $('h').value = S.h; }, nosize: () => { form.hidden = true; },
    find: () => replacing(() => many(find({ width: S.w, height: S.h, data: S.data }))), cut: () => replacing(() => many(tiles())),
    yes: () => { const a = asked; asked = null; $('ask').hidden = true; if (a) a(); }, no: () => { asked = null; $('ask').hidden = true; },
    drop: () => edit(() => { S.regions.splice(S.at, 1); S.at = Math.min(S.at, S.regions.length - 1); }),
    up: () => edit(() => { if (S.at > 0) { S.regions.splice(S.at - 1, 0, ...S.regions.splice(S.at, 1)); S.at--; } }),
    down: () => edit(() => { if (S.at < S.regions.length - 1) { S.regions.splice(S.at + 1, 0, ...S.regions.splice(S.at, 1)); S.at++; } })
  };
  root.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || drag) return;
    const d = b.dataset;
    if (d.tool) tool(d.tool);
    else if (d.colour) setColour(unhex(d.colour));
    else if (d.region) { select(+d.region); $('list').querySelector('[aria-current=true]').focus(); }
    else if (d.hot) edit(() => { const r = S.regions[S.at]; r.hx = d.hot === 'tl' ? r.x0 : r.x0 + r.x1 + 1 >> 1; r.hy = d.hot === 'tl' ? r.y0 : d.hot === 'c' ? r.y0 + r.y1 + 1 >> 1 : r.y1; });
    else actions[d.px]?.();
  });
  root.addEventListener('contextmenu', e => { const b = e.target.closest('[data-colour]'); if (b) { e.preventDefault(); setColour(unhex(b.dataset.colour), 1); } });
  root.addEventListener('input', e => {
    const k = e.target.dataset.px, a = S.colours[0];
    if (k === 'colour') setColour([...unhex(e.target.value).slice(0, 3), a[3]]);
    if (k === 'alpha') setColour([a[0], a[1], a[2], +e.target.value]);
    if (k === 'tw' || k === 'th' || k === 'tiles' || k === 'brush') redraw();
    if (k === 'count' || k === 'speed') animate();
  });
  root.addEventListener('change', e => {
    const k = e.target.dataset.px, f = e.target.dataset.field, v = e.target.value;
    if (k === 'hex') { const c = unhex(v); if (c) setColour(c); e.target.value = hex(S.colours[0]); }
    if (k === 'brush') e.target.value = clamp(+v | 0 || 1, 1, 16);
    if (!S.regions[S.at]) return;
    if (k === 'name') { edit(() => { S.regions[S.at].name = unique(v, S.at); }); e.target.value = S.regions[S.at].name; }
    if (f) { edit(() => { if (/^-?\d+$/.test(v)) S.regions[S.at][f] = clamp(+v, -1024, 2047); }); e.target.value = S.regions[S.at][f]; }
  });
  const narrow = () => root.classList.toggle('px-narrow', root.clientWidth > 0 && root.clientWidth < 480);
  const middle = root.querySelector('.px-middle'), split = V32PANES.side({ root, middle, pane: root.querySelector('.px-side'), key: 'pixels', narrow: 'px-narrow', label: tr('Size of the tools') });
  new ResizeObserver(() => { narrow(); if (root.clientWidth) split.place(); redraw(); }).observe(middle);
  new ResizeObserver(() => { if (needFit || fitted) fit(); redraw(); }).observe(stage);

  // ---- opening ----
  const same = (a, b) => a && b && a.length === b.length && a.every((v, i) => v === b[i]);
  async function show(name, pngBytes, regionsText) {
    const ticket = ++tickets; up(); await flush();
    hidden = false;
    const message = root.querySelector('.px-message');
    if (S.data && name === S.name && same(pngBytes, given)) {
      if (regionsText !== givenText) { givenText = regionsText; edit(() => { S.regions = parse(regionsText); S.at = Math.min(S.at, S.regions.length - 1); }); regionsPending = false; }
      regionPanel(); redraw(); return;
    }
    let picture = null, failure = '';
    try { picture = await V32BUILD.png(pngBytes); if (!picture.width || !picture.height) throw new Error(tr('the picture is empty')); }
    catch (e) { failure = tr('{0} cannot be shown: {1}', name, e.message || e); }
    if (ticket !== tickets) return;
    up(); emit(); shows++;          // what was drawn while this one was being read still belongs to the last one
    floatless(); S.name = name; S.undo = []; S.redo = []; S.regions = parse(regionsText); S.at = S.regions.length ? 0 : -1;
    given = pngBytes.slice(); givenText = regionsText; form.hidden = true; asked = null; $('ask').hidden = true; step = 0;
    message.hidden = !failure; message.textContent = failure;
    if (failure) { S.data = S.u32 = null; S.w = S.h = 0; on.error?.(failure); }
    else adopt(picture.width, picture.height, new Uint8ClampedArray(picture.data.buffer));
    narrow(); buttons(); usedColours(); regionPanel(); needFit = true; fit(); status(); redraw();
  }
  function hide() { up(); flush(); hidden = true; space = false; clearTimeout(anim); cancelAnimationFrame(frame); frame = 0; }

  swatches($('general'), PALETTE.map(unhex)); setColour(S.colours[0]); tool('pencil'); buttons();
  return {
    show, flush, hide, state: S,
    size: () => ({ width: S.w, height: S.h }),
    image: () => S.data && { width: S.w, height: S.h, data: S.data.slice() },
    regions: copyList
  };
}

return { make, encode, code, parse, find };
})();
if (typeof module !== 'undefined') module.exports = V32PIXELS;
