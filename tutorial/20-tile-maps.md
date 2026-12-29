**English** | [Español](20-tile-maps.es.md) | [Français](20-tile-maps.fr.md)

# 20. Tile maps and Tiled

A tile map is a two-dimensional array of small integers, one for each square of a level, and a picture that holds the squares. This chapter gives the part of Tiled's `.tmx` format that the tools and the IDE read,
the numbers a program gets, the IDE's map editor, the line that brings a layer into a program in each language, the `.vmap` files that the stock way needs, and the two sources behind it: `ide/tmx.js`, which reads and
writes the file, and `ide/tiles.js`, which is the editor.

## Contents

- [The file](#the-file)
  - [Tile ids and firstgid](#tile-ids-and-firstgid)
  - [Flip bits](#flip-bits)
  - [How a layer's data is written](#how-a-layers-data-is-written)
  - [A tileset in its own file](#a-tileset-in-its-own-file)
- [The numbers a program gets](#the-numbers-a-program-gets)
- [The editor](#the-editor)
- [Into the program](#into-the-program)
- [The .vmap files](#the-vmap-files)
  - [A .vmap in `#tilemap`](#a-vmap-in-tilemap)
  - [Build scripts and layers with the same name](#build-scripts-and-layers-with-the-same-name)
- [Inside tmx.js](#inside-tmxjs)
  - [The XML tree](#the-xml-tree)
  - [Writing it back](#writing-it-back)
- [Inside tiles.js](#inside-tilesjs)
  - [State and brushes](#state-and-brushes)
  - [History](#history)
  - [Drawing](#drawing)
- [How the editor is hooked in](#how-the-editor-is-hooked-in)
- [Try it](#try-it)

## The file

[Tiled](https://www.mapeditor.org) is a desktop map editor. Its `.tmx` file is XML, so it can be read, compared and kept under version control like any text. This is a whole map of 8 x 4 squares:

```text
<?xml version="1.0" encoding="UTF-8"?>
<map version="1.10" orientation="orthogonal" width="8" height="4" tilewidth="16" tileheight="16" infinite="0">
 <tileset firstgid="1" name="tiles" tilewidth="16" tileheight="16" tilecount="4" columns="4">
  <image source="tiles.png" width="64" height="16"/>
 </tileset>
 <layer id="1" name="Walls" width="8" height="4">
  <data encoding="csv">
2,2,2,2,2,2,2,2,
2,0,0,0,0,0,0,2,
2,0,0,0,0,0,0,2,
2,2,2,2,2,2,2,2
</data>
 </layer>
</map>
```

| Element | What the tools take from it |
|---|---|
| `map` | `width` and `height` in squares, `tilewidth` and `tileheight` in pixels |
| `tileset` | `firstgid`; for the editor also the picture, the tile size, `spacing` and `margin` |
| `image` | `source`, a path **relative to the file that names it** |
| `layer` | `name`, `visible`, and its `data` |
| `group` | a folder of layers; the layers inside count |

Objects, object groups, image layers, custom properties and everything else are of no interest to the program's array. They are kept as they are (see [Writing it back](#writing-it-back)).

### Tile ids and firstgid

A number in a layer is a **gid**, a global tile id. `0` means that nothing is there. Every tileset of a map has a `firstgid`, and owns the gids from there on: with `firstgid="1"`, gid 1 is the picture's first tile (top
left), gid 2 the second, row by row. A map with two tilesets might have `firstgid="1"` and `firstgid="65"`; gid 66 is then the second tile of the second picture.

### Flip bits

Tiled can show a tile mirrored or turned without a second copy of its picture. It stores this in the upper bits of the gid:

| Bit | Meaning |
|---|---|
| `0x80000000` | mirrored left to right |
| `0x40000000` | mirrored top to bottom |
| `0x20000000` | mirrored about the diagonal (with one of the others: turned by 90 degrees) |

So `2147483650` is tile 2, mirrored left to right. `tmx.js` treats the upper four bits, `0xF0000000`, as marks and not as part of the number.

### How a layer's data is written

Tiled's map property "Tile Layer Format" decides what stands inside `<data>`:

| `encoding`, `compression` | Content | Read by the IDE and the v32tools |
|---|---|---|
| `csv` | decimal gids separated by commas | yes |
| none | one `<tile gid="..."/>` element per square | yes |
| `base64` | 4 bytes per square, little-endian, as Base64 text | yes |
| `base64` with `zlib` or `gzip` | the same, compressed first | yes |
| `base64` with `zstd` | Zstandard | no |
| `<chunk>` elements | an "infinite" map | no |

For the two that are not read, change the property in Tiled. The editor writes a layer that you changed as CSV.

### A tileset in its own file

A map may say `<tileset firstgid="1" source="terrain.tsx"/>`. The `.tsx` file is the `<tileset>` element alone, with its `<image>`, and can be shared between maps. The path of `source` counts from the map's folder, and the
path of the picture inside the `.tsx` from the `.tsx` file's folder. The editor follows both, shows the tiles, and does not offer to change the picture or the tile size, since that would be a change to the shared file.

## The numbers a program gets

The stock converter, `tiled2vircon`, writes one file per layer: 32 bits per square, row by row, the top row first. The number is the gid minus the map's `firstgid`, and a gid below `firstgid` (so also 0) counts as
`firstgid`. The v32tools and the IDE use the same rule:

```js
const numbers = (map, layer) => { const f = first(map); return layer.tiles.map(t => Math.max((t & ~FLIPS) >>> 0, f) - f); };
```

The consequence to remember: **an empty square and the picture's first tile are both 0.** Leave the first tile of the picture empty, and tile *n* of the picture is number *n* in the program.

Where a map is unusual, the two ways differ. This table is for `tiled2vircon` v26.11.05, from its source:

| | `tiled2vircon` | IDE and v32tools |
|---|---|---|
| several tilesets | subtracts the `firstgid` of the first `<tileset>` element | subtracts the smallest `firstgid` |
| layers inside a group | skipped | read |
| `<data>` | CSV only | CSV, XML, Base64 |
| flipped or turned tiles | the marks are not removed: left-to-right gave 0, the other two stayed in the number | marks removed, with a warning from the compiler or assembler |

A flipped tile is therefore drawn unflipped by a program built with the v32tools. A program that wants a mirrored tile needs it in the picture, or draws that region with a negative x scale.

## The editor

A click on a `.tmx` file in the IDE opens the editor. **+** with a name that ends in `.tmx` makes a map of 40 x 23 squares of 16 x 16 pixels, which covers the 640 x 360 screen.

1. Choose the picture at the right. The tiles stand side by side in it; give their width and height.
2. Click a tile, or drag over several, to make the brush.
3. Paint.

| Tool | Key | |
|---|---|---|
| brush | B | paints the chosen tile or block; a drag paints a line |
| eraser | E | sets squares to empty |
| fill | F | the connected area of one gid; a block brush repeats as a pattern |
| rectangle | R | filled with the brush, repeated |
| select | S | Delete empties it; Ctrl+C and Ctrl+X make it the brush, the cut one empties it too |
| pick | I, or the right button | takes a tile, or by dragging several, from the map |
| move the view | H, Space+drag, the middle button | + and - and the wheel zoom |

**Numbers** writes in each square of the current layer what the program will read. The status line under the map says the same for the square under the mouse, and says so when the tile is flipped.

Layers are listed as they lie, the upper one first. The layers above the one you paint are drawn pale. A hidden layer cannot be painted. **Size** adds or removes squares at the right and at the bottom; what is there stays at the
top left. Undo (Ctrl+Z, Ctrl+Y) covers painting, layers and size. The check box that hides a layer is written to the file (`visible="0"`) and is not an undo step.

> [!NOTE]
> Choosing another picture, or changing the tile size, changes attributes of the `<tileset>` element and of its `<image>`. The rest stays, per-tile data (properties, collision shapes, animations), `spacing` and `margin`
> among it. Per-tile data goes by tile number, and after the change a number can stand for another tile: check such a map in Tiled.

The changes are saved by themselves, as with the other editors.

## Into the program

At the bottom of the panel stands the line that brings the current layer into the program, in the language of the project, with a **Copy** button. The name is the file's name without `.tmx`, in upper case for C and C++ and as it is for the others; for the
second and later layers the layer's name is added to it, and to the line.

| | | a tile |
|---|---|---|
| C, C++ | `#tilemap LEVEL "level.tmx" "Walls"` | `LEVEL[y][x]` |
| C# | `#tilemap level "level.tmx" "Walls"` | `level[y, x]` |
| BASIC | `TILEMAP level, "level.tmx", "Walls"` | `level(y, x)` |
| Lua | `--#tilemap level "level.tmx" "Walls"` | `tilemap.get(level, x, y)` |
| assembly | `%tilemap _level "level.tmx" "Walls"` | `_level + y * _level_WIDTH + x` is its address |

Without a layer's name it is the map's first tile layer. With the array come the constants (here for C; they take the array's name) `LEVEL_WIDTH` and `LEVEL_HEIGHT` (in squares) and `LEVEL_TILE_WIDTH` and `LEVEL_TILE_HEIGHT` (in pixels); in assembly they begin with
the underscore of the name. No conversion step and no ROM definition entry are needed: the compiler or assembler reads the `.tmx` file itself, on the command line too. `v32cc -E` shows what a `#tilemap` line stands for (the map above):

```text
$ v32cc -E m.c
# 1 "m.c"
static const __attribute__((__v32cc_rom__)) int LEVEL[4][8] = {{1,1,1,1,1,1,1,1,},{1,0,0,0,0,0,0,1,},{1,0,0,0,0,0,0,1,},{1,1,1,1,1,1,1,1,},};
void main( void ) { int t = LEVEL[1][0]; }
```

The data is in the cartridge's ROM. The template "C: a tile map to walk on" in **New** is a complete program around such a line: it draws the layer each frame and stops a figure at the brick tiles.

## The .vmap files

A program written for the stock compiler has no `#tilemap`. It includes the converter's output:

```c
embedded int[ 4 ][ 8 ] level = "obj/level/Walls.vmap";
```

and in assembly, `datafile _level "obj/level/Walls.vmap"`. On the command line `tiled2vircon` must have run first. In the IDE nothing runs `tiled2vircon`; `layers()` in `ide/build.js` produces the same files in memory
before the compiler starts, from every `.tmx` of the project:

| Path | Why |
|---|---|
| `obj/LAYER.vmap` | what most sources name |
| `obj/MAP/LAYER.vmap` | keeps apart layers of the same name in several maps |
| `FOLDER/LAYER.vmap` | when a build file of the project gives `tiled2vircon MAP.tmx -o FOLDER` |

When C is compiled in the stock dialect (the Options tick, or a build file that calls `compile`), the editor's panel shows the `embedded` line in place of `#tilemap`.

Two consequences:

- A `.tmx` file that cannot be read (infinite, Zstandard) stops the build, even if no source names it.
- A file of the project wins over the generated one. A stale `obj/Walls.vmap` that came in with an imported `.zip` is used instead of the map. Delete it. (**Open folder** leaves `obj/` out.)

### A .vmap in `#tilemap`

The directives take a `.vmap` as well, with its size, because the file has none: `#tilemap LEVEL "ground.vmap" 40 23` (in BASIC with commas). `ide/tiles.js`'s `line()` writes that line when a `.vmap` is open. The editor
turns the file into a map with one layer (`V32TMX.raw()`: tile *n* gets the id *n* + 1, and 0 is an empty place), and back into numbers when it is saved (`V32TMX.words()`). `frameOf()` in `ide/ide.js` finds the width, and
keeps the picture and the tile size with the project. See [IDE.md](../docs/IDE.md#tile-maps-tmx-files).

### Build scripts and layers with the same name

The build files (`Make.bat`, `Make.sh`, `Makefile` and relatives) are not run. `conversions()` reads their lines, and for a line with a `.tmx` file and `-o FOLDER` it remembers the folder.

If two maps both have a layer `Ground`, `obj/one/Ground.vmap` and `obj/two/Ground.vmap` are each right. `obj/Ground.vmap` can only be one of them: the map that comes last in alphabetical order, unless the maps have their
own folders from a build file. The build log names both.

## Inside tmx.js

`tmx.js` has no page in it. The editor, the builder (in the worker) and the tests under Node all load it.

### The XML tree

A browser has an XML parser, `DOMParser`, but not in a worker and not in Node, and writing a parsed document back changes spacing and quoting. `tmx.js` has its own small one. A node is an object `{ name, a, in }`: the element's
name, its attributes, and its content, where content is a list of nodes **and strings**. Everything between tags (indentation, line breaks, comments, the XML declaration) stays a string in that list. Printing is one line:

```js
const print = n => typeof n === 'string' ? n : n.name ? `<${n.name}${Object.entries(n.a).map(([k, v]) => ` ${k}="${coded(v)}"`).join('')}${n.in.length ? `>${n.in.map(print).join('')}</${n.name}>` : '/>'}` : n.in.map(print).join('');
```

`read()` returns an object for programs (`width`, `height`, `tw`, `th`, `sets`, `layers`) in which each layer and tileset keeps a reference to its node, `doc` being the whole tree. A layer's `tiles` is a `Uint32Array` (a C
`uint32_t[]`) of raw gids, flip bits included, so that they survive editing. Compressed data is inflated with the browser's `DecompressionStream`, which is why `read()` is asynchronous: it returns a promise, and the caller
writes `await`.

The regular expression is not a validating XML parser. It reads what Tiled writes; a damaged file (an element closed by another name, or not closed) is reported.

### Writing it back

`write(map)` changes the tree where the object differs from it, then prints the tree. The data of a layer is rewritten only if its tiles changed:

```js
    if (!l.was || l.was.length !== l.tiles.length || l.tiles.some((t, i) => t !== l.was[i])) {
      let d = kid(l.node, 'data'); if (!d) l.node.in.push('\n  ', d = { name: 'data', a: {}, in: [] }, '\n ');
      d.a = { encoding: 'csv' }; d.in = [csv(l, map.width)]; l.was = l.tiles.slice();
    }
```

So a layer that was stored compressed, and that you did not touch, stays compressed. Besides that, `write()` sets the map's size attributes, adds or removes `layer` and `tileset` elements, puts the layers in their order, and
sets `nextlayerid`, which Tiled uses to number new layers. Attribute values are written with double quotes and the usual entities, so a file that used another form for them differs in that, too.

## Inside tiles.js

`V32TILES.make(parent, on)` builds the editor's elements inside `parent` and returns `{ show, flush, hide, ... }`. It knows nothing of projects: what it needs from the IDE it gets as functions in `on` (`files()`, `language()`,
`stock()`, `changed(text, name)`, `error(text)`).

### State and brushes

All that the editor knows is in one object, `S`: the file's name, the `map` from `tmx.js`, the current layer `at`, the `tool`, the `brush`, zoom and scroll offset, the selection, and the undo and redo lists. A brush is
`{ w, h, ids }`, a small map of its own, whether it came from the palette, from picking on the map or from Ctrl+C. An eraser and a one-tile brush differ only in the gid they write. In a block brush the empty places are
skipped, so a block with holes can be stamped over a background:

```js
  function stamp(p) { const [x, y] = corner(p), b = S.brush; for (let j = 0; j < b.h; j++) for (let i = 0; i < b.w; i++) if (b.ids[j * b.w + i] || b.w * b.h === 1) set(x + i, y + j, b.ids[j * b.w + i]); }
```

The mouse reports positions less often than it moves, so a drag paints the squares on the line from the last one to this one (`along()`, Bresenham's algorithm).

### History

There are two kinds of step. A stroke, a fill or a rectangle records only the squares that changed: `{ layer, cells, a, b }`, the indices and the gids before and after. `set()` notes the old value the first time a stroke
touches a square. A change to the structure (size, layers, tileset) records the whole list of layers before and after; the arrays are copied first, so the old ones stay as they were. The list is cut at 300 steps or 4 million
recorded squares.

After a change, `later()` waits 400 ms of quiet, then `flush()` calls `write()` and hands the text to the IDE. Switching to another file, or building, flushes at once.

### Drawing

The map is drawn on a `<canvas>`, a rectangle of pixels that the script paints. Nothing is redrawn at once: `redraw()` asks the browser to call `draw()` before the next screen refresh, and further requests until then are
dropped. `draw()` computes which squares are inside the view, `x0` to `x1` and `y0` to `y1`, and draws only those, with `drawImage`, which copies a rectangle of the tiles' picture. A map may have up to 2^20 squares.

Zoomed far out, more than 30,000 squares are in view and one `drawImage` each is too slow. `averages()` shrinks every tile to one pixel once, and then each layer is painted as a picture of one pixel per square, scaled up.

The palette at the right is a second canvas, with all tilesets one below the other. A tile whose picture is missing is drawn as a plain colour derived from its number, so a map with a lost picture can still be read.

## How the editor is hooked in

The IDE calls an editor for one kind of file a *studio* ([chapter 12](12-editor-and-projects.md)). The map editor is one entry of the table in `ide/ide.js`:

```js
  tiles: { files: /\.tmx$/i, make: at => V32TILES.make(at, { ...also, files: () => files, stock: () => language() === 'c' && !!chosen().stock }), show: (s, f) => s.show(f, files[f]) },
```

The rest is in these places:

| Where | What |
|---|---|
| `ide/ide.js` | `EDITORS` has `tiles`, so a page can leave it out ([chapter 21](21-configuring-the-ide.md)); **+** makes `V32TMX.blank(40, 23, 16, 16)`; `tmx` and `tsx` are text files |
| `ide/tiles.css` | added to the style sheet after `pixels.css`, whose classes it reuses |
| `ide/build.js` | `maps()` and `layers()` |
| `tools/ide.py` | `tmx.js` goes into the worker and into the page, `tiles.js` into the page |
| `tests/tiles_page.py` | drives the editor in Chromium |

Without the editor (`data-editors` without `tiles`) a `.tmx` file opens as text in the ordinary editor.

## Try it

1. **New**, "C: a tile map to walk on", **Run**. Open `level.tmx` and tick **Numbers**: grass shows 1 and the brick walls 2. Paint a wall across the way, run again: the figure stops at it.
2. In `level.tmx` press **+** under Layers. The line at the bottom now names the new layer and a second name, `LEVEL_LAYER`. Undo, and it is gone.
3. **Export**, unpack the `.zip`, and compare `level.tmx` before and after painting one square (export twice). Only the `<data>` text differs, and on the first change `nextlayerid` may be added.
4. On a page with `data-editors=""`, open `level.tmx` as text and change one `2` to `2147483650`. **Build**: a warning says that flip marks were dropped, and the program shows the tile unflipped.
5. Put this in a folder `game` beside `v32emu`, with a copy of the map above as `level.tmx`, and run `node n.js`:

   ```js
   const T = require('../v32emu/ide/tmx.js'), fs = require('fs');
   T.read(fs.readFileSync('level.tmx')).then(m => {
     for (const l of m.layers) console.log(l.name, m.width, 'x', m.height, Array.from(T.numbers(m, l).subarray(0, m.width)).join(' '), '...');
   });
   ```

   It prints `Walls 8 x 4 1 1 1 1 1 1 1 1 ...`: gid 2 with `firstgid="1"` is tile 1.

Previous: [Keeping it running](19-maintenance.md) · Up: [Contents](README.md) · Next: [Deciding what a page offers](21-configuring-the-ide.md)
