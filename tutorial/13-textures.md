**English** | [Español](13-textures.es.md) | [Français](13-textures.fr.md)

# 13. The texture editor and pictures

The IDE has a picture editor for textures and their regions, written from scratch in one file,
[`ide/pixels.js`](../ide/pixels.js). This chapter shows how to work with it, then how it is made: where the pixels live, why
it writes PNG files itself, how a picture becomes a `VTEX` in the cartridge, and how to add a drawing tool.

The console's side of textures, regions and hotspots is in [v32ref](https://github.com/wedge1020/v32ref).

## Contents

- [Using the editor](#using-the-editor)
  - [Opening, making and saving](#opening-making-and-saving)
  - [Tools and keys](#tools-and-keys)
  - [Colors and transparency](#colors-and-transparency)
  - [The selection](#the-selection)
  - [Size and view](#size-and-view)
- [Regions](#regions)
  - [Making them](#making-them)
  - [Hotspots, order and animation](#hotspots-order-and-animation)
  - [The .regions file](#the-regions-file)
  - [The generated source](#the-generated-source)
- [How it is made](#how-it-is-made)
  - [Canvas layers](#canvas-layers)
  - [Pixels are bytes in one array](#pixels-are-bytes-in-one-array)
  - [Why the editor has its own PNG code](#why-the-editor-has-its-own-png-code)
  - [Pointer events and zoom](#pointer-events-and-zoom)
  - [Undo](#undo)
  - [Telling the IDE](#telling-the-ide)
- [From PNG to VTEX](#from-png-to-vtex)
  - [Other picture formats](#other-picture-formats)
- [Adding a drawing tool](#adding-a-drawing-tool)
- [Try it](#try-it)

## Using the editor

### Opening, making and saving

A click on a `.png` file in the IDE's file list opens it in the editor. **+** with a new name that ends in `.png` makes a
transparent picture of 64 x 64 pixels. **Wide** puts the emulator away to give the editor the whole width, until the next Run.

There is no save button. About 0.4 seconds after a change the editor encodes the picture as a PNG and hands it to the IDE,
which stores it in the project (or in the folder you opened; see [chapter 12](12-editor-and-projects.md)).

A texture of the console is at most 1024 x 1024 pixels. The editor refuses to open a larger picture, and its size fields stop
at 1024.

### Tools and keys

Keys work while the focus is inside the editor (click the picture first). *Focus* is the browser's notion of which element
gets the keyboard, like the focused window of a window manager, one level down.

| Tool | Key | What it does |
|---|---|---|
| Pencil | `B` | draws with the brush (1 to 16 pixels, a square) |
| Eraser | `E` | writes fully transparent black, `0,0,0,0` |
| Line, rectangle, ellipse | `L`, `R`, `O` | drag from one end or corner to the other. **Filled** fills the two shapes. With Shift: lines at multiples of 45 degrees, squares and circles |
| Fill | `F` | flood fill of the touching pixels of exactly one value (up, down, left, right) |
| Pick a color | `I` | takes the color under the pointer. Alt+click does it from any drawing tool |
| Select | `S` | [the selection](#the-selection) |
| Regions | `G` | [regions](#regions) |

| Keys | |
|---|---|
| `X` | swap the two colors |
| Ctrl+Z; Ctrl+Y or Ctrl+Shift+Z | undo; redo |
| `+` `=` and `-`, or the mouse wheel | zoom |
| Space+drag, or drag with the middle button | move the picture |
| Ctrl+A, Ctrl+C, Ctrl+X, Ctrl+V | select all, copy, cut, paste |
| Delete or Backspace | clear the selection (in the region tool: delete the region) |
| arrows; with Shift | move the selection by 1 pixel; by 8 |
| Esc | drop the selection |

On a Mac, Cmd stands for Ctrl.

### Colors and transparency

There are two colors. The left button draws with the first, the right button with the second. Each has an alpha from 0
(invisible) to 255 (opaque); the hex field takes `#RRGGBB` or `#RRGGBBAA`. **In this picture** lists up to 64 of the visible
colors the picture uses, the most frequent first; **General** is a fixed palette of 32. In both, a right click sets the second color.

Drawing replaces pixels; it does not blend. A stroke with alpha 128 leaves pixels of alpha 128, however often you go over
them. A color with alpha 0 can be drawn too, and its red, green and blue are kept in the file. The checkered background is
only on the screen.

### The selection

Drag with `S` to select a rectangle. Drag inside it to move its pixels; hold Ctrl or Alt while you start the drag to move a
copy. The moved pixels *float*: what was under them is kept aside, so moving again restores it. Fully empty pixels
(`0,0,0,0`) of the floating part let what is below show through. The selection settles when you choose another tool, press
Esc or start a new selection.

The flip and rotate buttons act on the selection if there is one, else on the whole picture. Rotating a picture that is not
square swaps its width and height.

### Size and view

**Size…** changes the picture size, either keeping the pixels at the top left or scaling them by nearest neighbor (each new
pixel copies one old pixel, no blending). Scaling moves the regions with it. **Fit** picks the largest zoom step that shows the
whole picture; the steps are 1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48 and 64. From 8x up a pixel grid appears. **Tiles** draws a
second grid of the tile size you set.

## Regions

A region is the rectangle of a texture that the GPU draws, plus a *hotspot*, the point that lands on the coordinates you draw
at. Press `G`.

### Making them

| | |
|---|---|
| drag on empty space | a new region; with **Tiles** on, its edges snap to the tile grid |
| Shift+drag | a new region inside an existing one |
| drag a region | move it (its hotspot goes along) |
| drag its handles | resize the chosen region |
| drag its cross | move the hotspot, also outside the rectangle |
| **Find sprites** | one region around each separate drawing (pixels with alpha above 0, touching by edge or corner; boxes with at most 1 empty pixel between them are joined), numbered in reading order |
| **Cut into tiles** | one region for each tile that is not empty |

The last two ask before they replace regions that exist. A new region has its hotspot at its top left, and at most 4096
regions are kept.

### Hotspots, order and animation

The buttons under **Hotspot** put it at the top left, the center (`(x0+x1+1)/2`, rounded down, and the same for y) or the
bottom center of the region. The fields take numbers from -1024 to 2047.

The order of the list is the numbering: the first region is region 0. **Move up** and **Move down** renumber. Names are made
unique without regard to case.

The **Animation** preview plays the chosen region and the ones after it, as many as **Pictures** says, each for **Frames
each** console frames (60 a second), with the hotspots on top of each other. It is a preview only; nothing of it is saved.

### The .regions file

Regions are stored beside the picture: `ship.png` has `ship.regions`. It is a text file of the project, and you may edit it
by hand:

```text
# name  minx miny maxx maxy  hotx hoty   (the order of the lines numbers the regions, from 0)
walk_0  0 0 15 15  8 15
walk_1  16 0 31 15  24 15
```

Each line is a name and six integers. `#` starts a comment. A line that does not have exactly seven words, or whose name is
not an identifier, is skipped without a message (`parse()` in `pixels.js`). Minimum and maximum are both inside the region, so
a 16-pixel tile is `0 ... 15`. The editor rewrites the whole file when regions change, so your own comments are lost.

### The generated source

With each change the IDE also writes a source file for your program (`regionsChanged()` in `ide/ide.js`). The language
follows the files of the project:

| Project has | File written | Define it with |
|---|---|---|
| `.cs` | `ship_regions.cs` | `ShipRegions.Define(texture)` |
| `.cpp`, `.cc`, `.cxx` | `ship_regions.hpp` | `define_regions_ship( texture );` |
| `.bas` | `ship_regions.bi` | `define_regions_ship TEXTURE("ship.png")` |
| `.c` (and none of the above), or nothing else | `ship_regions.h` | `define_regions_ship( texture );` |
| `.lua`, `.p8` | `ship_regions.lua` | `define_regions_ship(texture)` |
| `.asm` only | `ship_regions.inc` | `call _define_regions_ship`, texture number in R0 |

For the two regions above, the C file is:

```c
// made from ship.regions by the IDE: changes made here will be lost
#ifndef SHIP_REGIONS_H
#define SHIP_REGIONS_H

#include "video.h"

#define SHIP_WALK_0 0
#define SHIP_WALK_1 1

#ifdef __V32CC__              // several source files may include this; the stock compiler has one, and no static
static
#endif
void define_regions_ship( int texture )
{
    select_texture( texture );
    select_region( SHIP_WALK_0 );
    define_region( 0,0, 15,15, 8,15 );
    select_region( SHIP_WALK_1 );
    define_region( 16,0, 31,15, 24,15 );
}

#endif
```

and in assembly the same data becomes `out` instructions:

```text
_define_regions_ship:
  out GPU_SelectedTexture, R0
  out GPU_SelectedRegion, SHIP_WALK_0
  out GPU_RegionMinX, 0
  ...
  ret
```

The names are the picture's name and the region's name in capitals (C# uses `PascalCase` constants instead). BASIC counts the
sprites of all pictures in one sequence, so each picture's constants start at a multiple of 256. These are ordinary source
files: an export of the project builds with the command-line tools too.

## How it is made

`V32PIXELS.make(parent, callbacks)` builds the editor's buttons and fields as HTML inside `parent` and returns an object with
`show`, `flush`, `hide` and a few readers. It knows nothing of projects or the emulator, which is why
[`tests/pixels_page.py`](../tests/pixels_page.py) can test it on a page of its own.

### Canvas layers

A `<canvas>` element is a rectangle of the page that a script can paint into, much as an X client paints into a window. Its
*2D context* is the object with the drawing calls. A canvas need not be on the page at all; then it is an off-screen bitmap,
like a pixmap. The editor uses four:

| Canvas | On the page | Size | Holds |
|---|---|---|---|
| visible | yes | the stage, in device pixels | checkerboard, zoomed picture, grids, region boxes, handles |
| `off` | no | the picture, 1:1 | a copy of the pixels, for scaling |
| `checker` | no | 16 x 16 | the pattern behind transparent pixels |
| preview | yes | 160 x 112 | the animation |

`draw()` paints from scratch each time: checkerboard, then `off` scaled up with `imageSmoothingEnabled = false` (so that
pixels stay square blocks), then the grids and overlays. It is never called directly by the tools. They call `redraw()`,
which asks for `draw()` with `requestAnimationFrame`, the browser's "call me just before you next repaint". Many changes
between two repaints cost one repaint, like coalesced expose events.

`devicePixelRatio` is the number of physical pixels per CSS pixel (2 on a high-density screen). The visible canvas is sized in
physical pixels, so that a zoomed pixel has sharp edges.

### Pixels are bytes in one array

The picture is **not** kept in a canvas. It is one `Uint8ClampedArray` of `width * height * 4` bytes, in the order R, G, B, A,
row by row from the top. (A *typed array* is a flat block of memory with an element type, the nearest thing JavaScript has to
a C array.) A second view, `S.u32`, is a `Uint32Array` over the same memory, so a whole pixel can be compared or stored as one
word; the machines that run browsers are little-endian, so the word is `0xAABBGGRR`, which is also how the console writes
colors.

Every tool writes into this array: `stamp()` for the brush, `line()` (Bresenham), `shape()`, `fill()` (a scanline flood fill
with its own stack, no recursion). Then `touch(rectangle)` records what changed, and `refresh()` copies only that rectangle
into `off` with `putImageData`, the call that writes raw bytes into a canvas.

### Why the editor has its own PNG code

A browser can already read and write PNG: draw the image into a canvas, read it back with `getImageData`. That path does not
preserve bytes. A canvas may store colors **premultiplied** by alpha (red stored as `red * alpha / 255`), and reading back
divides again. The rounding is lossy, and at alpha 0 there is nothing left to divide. Four pixels of color 200,100,50 with
alpha 255, 128, 3 and 0, written with `putImageData` and read back at once in Chromium 159:

```text
200 100 50 255   199 100 50 128   170 85 85 3   0 0 0 0
```

A browser may also convert colors when it decodes an image that carries a color profile or gamma value
(*color management*), so that it looks right on your monitor. For a photograph that is correct; for sprite data it changes the
numbers the console will get. `png2vircon` does neither, and the IDE must produce what it produces. So the editor's canvases
are only for showing, and files go through two functions of the IDE's own:

- `encode()` in `pixels.js` writes an 8-bit RGBA PNG: for each row it tries the filters None, Sub and Up and keeps the one
  with the smallest sum, then compresses with `CompressionStream('deflate')`, the zlib built into the browser, and adds the
  chunk headers and CRCs itself.
- `png()` in [`ide/build.js`](../ide/build.js) reads any PNG: all color types, depths 1 to 16, palette, `tRNS`, the five
  filters and Adam7 interlacing, inflating with `DecompressionStream`. The builder uses the same function, so the editor shows
  what goes into the cartridge.

Both are `async`. An `async` function returns at once with a *promise*, a handle for a result that comes later; `await`
suspends the function until it has arrived, and other events are handled meanwhile. `encode()` also gives up the thread every
12 ms (`await new Promise(ok => setTimeout(ok))`, a cooperative yield), because the page has one thread for your script, the
mouse and the screen.

The price of doing it this way: the decoder reads nothing but the pixels. Color profiles, gamma and text chunks are ignored,
and are not in the file the editor writes. A picture you only view is left alone; after the first edit the file is the
editor's own encoding.

### Pointer events and zoom

*Pointer events* (`pointerdown`, `pointermove`, `pointerup`) are one interface for mouse, pen and finger. An *event listener*
is a callback registered on an element, like a signal handler in a GUI toolkit. On `pointerdown`, `down()` calls
`setPointerCapture`, so that the canvas keeps getting the events while the button is held even when the pointer leaves it (the
equivalent of an X pointer grab), and creates a `drag` object with `move(point)` and `up()`. Each tool is a different pair of
these two functions.

`point()` turns window coordinates into picture coordinates: `floor((sx - ox) / zoom)`, where `ox, oy` is the screen position
of the picture's corner. Zooming with the wheel keeps the picture pixel under the pointer where it is, by computing the new
origin from it. The wheel listener is registered with `passive: false`, which is needed to call `preventDefault()` and stop the
page from scrolling; wheel deltas are summed until they reach 40, so that a touchpad does not jump through all zoom steps.

The line, rectangle and ellipse tools redraw while you drag: `show()` restores the rectangle of the last attempt from a
snapshot taken at the start, then draws the shape again.

### Undo

`begin()` copies the whole picture into `snap`; `end()` compares and keeps, for the changed rectangle only, the bytes before
and after. That pair is one history entry, so a long stroke is one undo. A change of size keeps both whole pictures, and a
change of regions keeps both region lists. The history holds at most 200 entries, and drops the oldest ones beyond 100 million
bytes. It belongs to the open picture: opening another one starts a new history.

### Telling the IDE

`later()` (re)starts a 400 ms timer; when it expires, `emit()` encodes a copy of the pixels and calls `changed(bytes, name)`,
and `regions(text, name)` for the region file. The calls are chained on one promise (`queue`), so they arrive in order even
when an encoding takes longer than the next change. `flush()` does the same at once and is what the IDE awaits before it
builds or switches files.

## From PNG to VTEX

At build time `texture()` in `ide/build.js` decodes the PNG with `png()` and wraps the bytes:

| Offset | Size | Content |
|---|---|---|
| 0 | 8 | `V32-VTEX` |
| 8 | 4 | width, 32-bit little-endian |
| 12 | 4 | height |
| 16 | 4 x width x height | pixels R, G, B, A, rows from the top |

A 2 x 2 picture with red, half-transparent green, a transparent pixel of color 17,34,51 and blue gives these 32 bytes:

```text
5633322d565445580200000002000000
ff0000ff00ff0080112233000000ffff
```

Nothing is padded to 1024 x 1024 and nothing is premultiplied. The packer in the same file (`pack()`) puts the `VTEX` blocks
after the program, in the order of the ROM definition.

### Other picture formats

The editor edits PNG, and `.vtex` files, which it writes as `.vtex` again; the builder takes those as they are. The builder also takes JPEG, GIF, BMP, WebP, TGA, TIFF, PCX and the Netpbm, XPM and ICO family as
textures. For those, `texture()` calls **MEDIAtoVIRCON** compiled to WebAssembly (a compiled form of C that the browser can
run; [chapter 6](06-emscripten.md)), from the optional `media.js` that a page loads when a project first needs it. Without
that file, `drawn()` asks the browser to decode the picture (`createImageBitmap` with premultiplication and color conversion
turned off), but the bytes are then read back from a canvas, with the losses shown above for see-through pixels. A JPEG has no
transparency, so for it that does not matter.

## Adding a drawing tool

As a worked example: a tool that replaces every pixel of one color, anywhere in the picture, with the pen color. A click tool
needs three things: an entry in the table `TOOLS` (identifier, key, name, icon), a function that changes `S.u32` between
`begin()` and `end()`, and a branch in `down()`. The toolbar button, the key, the tooltip and the pressed state come from the
table. The key must be free: `B E L R O F I S G` and `X` are taken.

```text
--- a/ide/pixels.js
+++ b/ide/pixels.js
   ['fill', 'F', () => tr('Fill'), ...], ['pick', 'I', () => tr('Pick a colour'), ...],
+  ['swapfill', 'P', () => tr('Replace a colour'), '<path d="M3 5h9l-3-3M13 11H4l3 3"/>'],
   ['select', 'S', () => tr('Select'), ...], ['regions', 'G', () => tr('Regions'), ...]];

     dirty = union(dirty, changedBox); redraw(); end();
   }
 
+  function recolour(x, y, v) {          // every pixel equal to the one at x, y, anywhere in the picture
+    const { w, u32 } = S, from = u32[y * w + x]; if (from === v) return;
+    begin();
+    for (let i = 0; i < u32.length; i++) if (u32[i] === from) {
+      const px = i % w, py = i / w | 0;
+      u32[i] = v; changedBox = union(changedBox, { x0: px, y0: py, x1: px, y1: py });
+    }
+    dirty = union(dirty, changedBox); redraw(); end();
+  }
+
   // ---- the selection ----

     else if (t === 'fill') { if (...) fill(p.x, p.y, word(colour(right))); }
+    else if (t === 'swapfill') { if (p.x >= 0 && p.y >= 0 && p.x < S.w && p.y < S.h) recolour(p.x, p.y, word(colour(right))); }
     else if (t === 'regions') { if (!right) drag = regionDrag(p); }
```

(The unchanged lines are shortened with `...`.) `begin()`, `end()` and `changedBox` give the tool undo and saving without
further code. The new name in `tr()` is shown in English until the other languages have it
([chapter 18](18-translating.md)).

This patch was tried in Chromium on an 8 x 8 picture with three red pixels and one blue: key `P`, one click on a red pixel:

```text
before      red 3 black 0 blue 1
tool swapfill
after click red 0 black 3 blue 1
after undo  red 3 black 0 blue 1
```

A tool that is dragged instead returns a `drag` object from its branch; copy the pencil's. After a change, run `make ide`
([chapter 10](10-the-ide.md)) and `python3 tests/pixels_page.py`, and add your checks to that script.

## Try it

1. Make `ball.png` with **+**. Press `O`, check **Filled**, drag a circle. Press `G`, then **Find sprites**: one region
   appears around the circle. Press **Center**: the cross moves to its middle, and `ball_regions.h` (or the file of your
   language) holds the new numbers.
2. Type `#11223300` into the hex field and click one pixel. Nothing visible changes. Move the pointer over the pixel: the
   status line shows `#11223300`, and it still does after you switch to another file and back.
3. Draw a stroke, press Ctrl+Z, then Ctrl+Y. The whole stroke goes and comes back in one step.
4. Drop a PNG of 1025 x 16 pixels on the IDE and open it. Instead of the picture you get a message that a texture has at most
   1024 x 1024 pixels.
5. Apply the patch above, run `make ide`, and check that the toolbar has one more button and that Ctrl+Z undoes its work.

Previous: [Inside the IDE: the editor and the projects](12-editor-and-projects.md) · Up: [Contents](README.md) · Next: [The sound editors and decoders](14-sound.md)
