// Tiled maps (.tmx) for the builder and the tile map editor: the tiles of each layer, and everything else in the file kept as it was.
//
//   const map = await V32TMX.read(bytes);        map.width, .height, .tw, .th (a tile's size), .sets, .layers: [{ name, tiles, visible }]
//   V32TMX.numbers(map, map.layers[0])           what a program gets: tiled2vircon's numbers
//   V32TMX.write(map) -> text                    the layers and tilesets as they are in `map` now
//   V32TMX.words(tiles), V32TMX.raw(bytes, frame)   a .vmap: the numbers of one layer, which do not say its width: frame is { width, tw, th, set }
//
// `tiles` holds Tiled's own ids: 0 is empty, the rest count from the tileset's first id, the upper bits say flipped or turned.
if (typeof V32LANG === 'undefined') globalThis.V32LANG = require('../lang/lang.js');
const V32TMX = (() => {
const { tr } = V32LANG;
const FLIPS = 0xF0000000, MOST = 1 << 20;

// ---- XML as a tree. What is between the tags stays as strings, so that writing it again changes nothing ----
const plain = s => s.replace(/&(lt|gt|quot|apos|amp|#x?[0-9a-f]+);/gi, (m, e) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' }[e] || String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1))));
const coded = s => String(s).replace(/[&<>"\n]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\n': '&#10;' }[c]));
function tree(text) {
  const root = { name: '', a: {}, in: [] }, open = [root];
  for (const m of text.matchAll(/<!--[^]*?-->|<[?!][^>]*>|<\/\s*([\w:-]+)\s*>|<([\w:-]+)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|[^<]+/g)) {
    const at = open[open.length - 1];
    if (m[1]) { if (open.length > 1 && at.name === m[1]) open.pop(); else throw new Error(tr('damaged: </{0}> closes nothing', m[1])); }
    else if (m[2]) {
      const n = { name: m[2], a: {}, in: [] };
      for (const a of m[3].matchAll(/([\w:.-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) n.a[a[1]] = plain(a[3] ?? a[4]);
      at.in.push(n); if (!m[4]) open.push(n);
    } else at.in.push(m[0]);
  }
  if (open.length > 1) throw new Error(tr('damaged: <{0}> is not closed', open[open.length - 1].name));
  return root;
}
const print = n => typeof n === 'string' ? n : n.name ? `<${n.name}${Object.entries(n.a).map(([k, v]) => ` ${k}="${coded(v)}"`).join('')}${n.in.length ? `>${n.in.map(print).join('')}</${n.name}>` : '/>'}` : n.in.map(print).join('');
const kids = (n, name) => n.in.filter(k => k.name === name), kid = (n, name) => kids(n, name)[0];

// ---- reading ----
async function tilesOf(data, count, layer) {
  if (!data) throw new Error(tr('layer {0} has no tiles', layer));
  if (kid(data, 'chunk')) throw new Error(tr("the map is infinite: turn that off in Tiled's map properties"));
  const how = data.a.encoding, text = data.in.filter(s => typeof s === 'string').join('');
  let ids;
  if (!how) ids = Uint32Array.from(kids(data, 'tile'), t => +t.a.gid || 0);
  else if (how === 'csv') ids = Uint32Array.from(text.match(/\d+/g) || [], Number);
  else if (how === 'base64' && (!data.a.compression || /^(zlib|gzip)$/.test(data.a.compression))) {
    let b = Uint8Array.from(atob(text.replace(/\s+/g, '')), c => c.charCodeAt(0));
    if (data.a.compression) try { b = new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream(data.a.compression === 'gzip' ? 'gzip' : 'deflate'))).arrayBuffer()); } catch (e) { throw new Error(tr('the tiles of layer {0} are damaged', layer)); }
    const v = new DataView(b.buffer); ids = Uint32Array.from({ length: b.length >> 2 }, (_, i) => v.getUint32(4 * i, true));
  } else throw new Error(tr("layer {0}: in Tiled, set the map's tile layer format to CSV", layer));
  if (ids.length !== count) throw new Error(tr('layer {0} has {1} tiles, not {2}', layer, ids.length, count));
  return ids;
}
const setOf = n => { const i = kid(n, 'image'); return { name: n.a.name || '', tw: +n.a.tilewidth || 0, th: +n.a.tileheight || 0, columns: +n.a.columns || 0, count: +n.a.tilecount || 0, spacing: +n.a.spacing || 0, margin: +n.a.margin || 0, image: i ? i.a.source : null, width: i ? +i.a.width || 0 : 0, height: i ? +i.a.height || 0 : 0 }; };
function tileset(bytes) {                              // a .tsx file
  const n = kid(tree(new TextDecoder().decode(bytes)), 'tileset'); if (!n) throw new Error(tr('not a tileset of Tiled'));
  return setOf(n);
}
async function read(bytes) {
  const doc = tree(new TextDecoder().decode(bytes)), root = kid(doc, 'map');
  if (!root) throw new Error(tr('not a map of Tiled (.tmx)'));
  const map = { doc, root, width: +root.a.width || 0, height: +root.a.height || 0, tw: +root.a.tilewidth || 16, th: +root.a.tileheight || 16, flat: (root.a.orientation || 'orthogonal') === 'orthogonal', layers: [] };
  if (+root.a.infinite) throw new Error(tr("the map is infinite: turn that off in Tiled's map properties"));
  if (map.width < 1 || map.height < 1 || map.width * map.height > MOST) throw new Error(tr('a map of {0} x {1} tiles', map.width, map.height));
  map.sets = kids(root, 'tileset').map(n => ({ node: n, first: +n.a.firstgid || 1, source: n.a.source || null, ...setOf(n) }));
  const walk = async n => { for (const k of n.in) if (k.name === 'layer') map.layers.push({ node: k, parent: n, name: k.a.name || '', visible: k.a.visible !== '0', tiles: await tilesOf(kid(k, 'data'), map.width * map.height, k.a.name || '') }); else if (k.name === 'group') await walk(k); };
  await walk(root);
  for (const l of map.layers) l.was = l.tiles.slice();
  return map;
}
const first = map => map.sets.length ? Math.min(...map.sets.map(s => s.first)) : 1;
const numbers = (map, layer) => { const f = first(map); return layer.tiles.map(t => Math.max((t & ~FLIPS) >>> 0, f) - f); };

// ---- writing: only what the editor changes; the rest of the file is the text it was ----
function csv(layer, width) {
  const rows = []; for (let i = 0; i < layer.tiles.length; i += width) rows.push(layer.tiles.subarray(i, i + width).join(','));
  return '\n' + rows.join(',\n') + '\n';
}
function write(map) {
  const { root, layers } = map, all = [];
  Object.assign(root.a, { width: map.width, height: map.height, tilewidth: map.tw, tileheight: map.th });
  // tilesets: only the first one, and only when it was made here, is ever a new node
  const put = (parent, n, after) => { const at = Math.max(-1, ...parent.in.map((k, i) => after(k) ? i : -1)); parent.in.splice(at + 1, 0, '\n ', n); if (at < 0 && typeof parent.in[2] !== 'string') parent.in.splice(2, 0, '\n'); };
  const cut = (parent, n) => { const i = parent.in.indexOf(n), space = i > 0 && typeof parent.in[i - 1] === 'string' && !parent.in[i - 1].trim(); parent.in.splice(space ? i - 1 : i, space ? 2 : 1); };
  for (const n of kids(root, 'tileset')) if (!map.sets.some(s => s.node === n)) cut(root, n);
  for (const s of map.sets) if (!kids(root, 'tileset').includes(s.node)) {
    s.node = s.node || { name: 'tileset', a: { firstgid: s.first, name: s.name, tilewidth: s.tw, tileheight: s.th, tilecount: s.count, columns: s.columns }, in: ['\n  ', { name: 'image', a: { source: s.image, width: s.width, height: s.height }, in: [] }, '\n '] };
    put(root, s.node, k => k.name === 'properties' || k.name === 'editorsettings' || k.name === 'tileset');
  }
  for (const s of map.sets) if (!s.source) {           // one whose picture or tile size was changed keeps what else it has
    const i = kid(s.node, 'image'), to = (n, a) => { for (const k in a) if (a[k] && plain(String(n.a[k] ?? '')) !== String(a[k])) n.a[k] = a[k]; };
    to(s.node, { firstgid: s.first, name: s.name, tilewidth: s.tw, tileheight: s.th, tilecount: s.count, columns: s.columns });
    if (i) to(i, { source: s.image, width: s.width, height: s.height });
  }
  const walk = n => { for (const k of n.in) if (k.name === 'layer') all.push([n, k]); else if (k.name === 'group') walk(k); };
  walk(root);
  for (const [parent, n] of all) if (!layers.some(l => l.node === n)) cut(parent, n);
  let id = Math.max(+root.a.nextlayerid || 1, ...all.map(([, n]) => (+n.a.id || 0) + 1));
  for (const l of layers) {
    if (!l.node) { l.node = { name: 'layer', a: { id: id++, name: l.name, width: map.width, height: map.height }, in: [] }; l.parent = l.parent || root; }
    if (!l.parent.in.includes(l.node)) put(l.parent, l.node, k => k.name === 'layer' || k.name === 'tileset' || k.name === 'properties' || k.name === 'editorsettings');
    Object.assign(l.node.a, { name: l.name, width: map.width, height: map.height });
    if (l.visible) delete l.node.a.visible; else l.node.a.visible = 0;
    if (!l.was || l.was.length !== l.tiles.length || l.tiles.some((t, i) => t !== l.was[i])) {
      let d = kid(l.node, 'data'); if (!d) l.node.in.push('\n  ', d = { name: 'data', a: {}, in: [] }, '\n ');
      d.a = { encoding: 'csv' }; d.in = [csv(l, map.width)]; l.was = l.tiles.slice();
    }
  }
  root.a.nextlayerid = id;
  for (const parent of new Set(layers.map(l => l.parent))) {          // their order
    const mine = layers.filter(l => l.parent === parent), at = parent.in.flatMap((k, i) => k.name === 'layer' ? [i] : []);
    mine.forEach((l, i) => { parent.in[at[i]] = l.node; });
  }
  return print(map.doc);
}
const blank = (width, height, tw, th) => `<?xml version="1.0" encoding="UTF-8"?>
<map version="1.10" orientation="orthogonal" renderorder="right-down" width="${width}" height="${height}" tilewidth="${tw}" tileheight="${th}" infinite="0" nextlayerid="2" nextobjectid="1">
 <layer id="1" name="Map" width="${width}" height="${height}">
  <data encoding="csv">${csv({ tiles: new Uint32Array(width * height) }, width)}</data>
 </layer>
</map>
`;
// ---- .vmap: what tiled2vircon makes of a layer. Whole little-endian words, a number for each tile ----
function words(tiles) { const b = new DataView(new ArrayBuffer(tiles.length * 4)); tiles.forEach((t, i) => b.setUint32(4 * i, t, true)); return new Uint8Array(b.buffer); }
function tilesIn(bytes) {                              // null: not a .vmap, or one with numbers that are no tiles, such as -1
  const n = bytes.length / 4, v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length); if (!n || n % 1 || n > MOST) return null;
  const t = Uint32Array.from({ length: n }, (_, i) => v.getUint32(4 * i, true)); return t.every(x => x < 0x0FFFFFFF) ? t : null;
}
async function raw(bytes, { width, tw = 16, th = 16, set = null }) {      // as a map with one layer. 0 is shown as an empty place
  const t = tilesIn(bytes), map = await read(new TextEncoder().encode(blank(width, t.length / width, tw, th)));
  map.layers[0].tiles = t.map(x => x && x + 1); if (set) map.sets = [{ ...set, node: null, first: 1, source: null }];
  return map;
}
return { read, write, numbers, tileset, blank, first, words, tilesIn, raw, FLIPS, MOST };
})();
if (typeof module !== 'undefined') module.exports = V32TMX;
