# The IDE

An editor, `v32cc`, `v32lua` and `v32as`, a texture editor, a cartridge packer, the emulator and its debugger in one web page. Everything runs in the browser: no
server program, nothing to install.

| file | what |
|---|---|
| `ide.html`, `ide.js` | for a web server, beside `embed.js` |
| `v32ide.html` | all in one file, also works from disk |

```
make ide V32CC=../v32cc V32AS=../v32as V32LUA=../v32lua     # with the options of `make web`; v32cc and v32as built before (make in each)
```

`v32cc`, `v32lua` and `v32as` are those projects' own sources, compiled to WebAssembly, so what they accept and produce is what the
command line does.

## Working in it

**Run** (Ctrl+Enter, on a Mac Cmd) builds and starts the program; **Build** (Ctrl+B) only builds. Errors and warnings are underlined in the
source, and listed below it: a click goes to the line. Ctrl+F searches, Ctrl+Space completes: functions of the headers, your own names, and
in assembly the opcodes. Once the picture has the keyboard, click the source to have it back.

**A click left of a line number sets a breakpoint.** With breakpoints, Run starts under the debugger (v32sim's, below the picture); without, the
program runs at full speed. Where the program stops, the editor shows the line. F9 stops and goes on, F10 is `next`, Shift+F10 `step`, Ctrl+F10
`finish`, in the editor too, and the debugger's line takes all its other commands (`print x`, `watch`, `backtrace`...). Breakpoints can be set
and taken away while the program runs; it is stopped for a moment.

**Projects** are kept in the browser as you type. **Export** gives a `.zip`, **Import** (or dropping files on the page) takes one, or single
files. A browser's storage is lost with "clear site data", and is another one on each computer: export what matters, or use a folder.

**Open folder** (Chrome and Edge) works on a folder of your computer instead: files are read from it and saved to it, and what another
editor has changed meanwhile is read before each build. Names beginning with a dot, and folders named `obj`, `bin`, `build` and
`node_modules`, are left out. The browser asks again for each visit.

## What is built

- **C**: all the `.c` files of the project, together (`v32cc -g -Wall`). With *Compile C as the stock compiler does* (Options) it is
  `main.c`, or the only `.c` file, and what it includes, in the stock dialect. *Use the C library* is `v32cc`'s hosted mode.
- **Lua**: a project with `.lua` files and no `.c` files goes through `v32lua -g`. The program is `main.lua`, or the only file that no other one
  names in `--#include`. `--#texture`, `--#sound`, `--#tilemap` and `--#tone` work as on the command line; more options (`--int`, `--gc arena`...)
  go into Options. PICO-8 (`.p8`) and TIC-80 (`.tic`, or Lua) cartridges are compiled as well.
- **Assembly**: a project without `.c` and `.lua` files is assembled from `main.asm`, or the only `.asm`.
- **Textures and sounds**: `#title`, `#texture` and `#sound` lines in the source, or a `<rom-definition>` XML file in the project, which is then
  used as `packrom` would. `.png` and `.wav` are converted as `png2vircon` and `wav2vircon` do. Sounds that are not 44100 Hz WAV
  (other rates, `.ogg`, `.mp3`) go through the browser's own decoder: handy, but their samples may differ between browsers.
- **Tiled maps**: each layer of a `.tmx` file becomes `obj/LAYER.vmap`, for `embed`-style includes.
- Makefiles and build scripts are not run.

The debugger knows files by name without their folder: two files of one name in different folders are the same to it.

## Pictures and their regions

A click on a `.png` file opens it in the texture editor; **+** with a name that ends in `.png` makes a new one. **Wide** puts the
emulator away for more room, until the next Run. Pictures are saved exactly, the color of see-through pixels too.

| tool | key | |
|---|---|---|
| pencil, eraser, line, rectangle, ellipse | B E L R O | Shift: straight or square. The right button draws with the second color |
| fill, color picker | F, I | Alt+click picks with any tool |
| select | S | drag the inside to move it, with Ctrl to copy; arrows, Delete, Ctrl+A, C, X, V. Flip and rotate act on it, else on the picture |
| regions | G | below |
| view | + - wheel, Space+drag | X swaps the colors, Ctrl+Z and Ctrl+Y undo and redo |

**Regions** are what the GPU draws of a texture. Drag on the picture to make one, drag its edges, and drag its cross, the hotspot.
**Find sprites** makes one for each separate drawing, **Cut into tiles** one for each tile. The list's order gives the numbers, and the small picture
plays an animation from the selected region on.

They are kept in `NAME.regions`, a text file with one region a line. From it comes `NAME_regions.h` (`.lua` in a Lua project, `.inc` in an assembly one),
written anew with each change:

```c
#include "ship_regions.h"

define_regions_ship( TEX_SHIP );        // once, at the start
select_region( SHIP_WALK_1 );           // the names from the editor
```

These are ordinary files of the project, so the command line builds it just the same.

## A page for an assignment

```html
<!DOCTYPE html>
<meta charset="utf-8">
<title>Lab 3</title>
<body style="margin:0">
<div data-v32ide data-project="lab3" data-files="main.c,ball.png,bounce.wav"></div>
<script src="/v32emu/ide.js"></script>
```

The files are looked up beside that page and copied into the visitor's browser the first time; after that the visitor's own copy
is opened. Deleting the project (Options) and reloading the page starts over. The page's folder has its own list of projects.

| attribute | |
|---|---|
| `data-project="NAME"`, `data-files="LIST"` | the project to begin with |
| `data-stock` | that project is compiled in the stock compiler's dialect |
| `data-storage="NAME"` | pages with the same name share their projects, instead of those in the same folder |
| `data-features="LIST"` | the emulator's controls, as in [WEB.md](WEB.md) (default `-open,-reload`) |
| `data-bios="FILE"`, `data-fixed-rng[="N"]` | as in WEB.md |

`ide.js` finds `embed.js` in its own folder. Projects belong to the web address the *page* is on. On one server, pages of different people
share that address, so a script in one page could read the projects made in another, as with every kind of browser storage.

## Inside

`ide/build.js` makes a cartridge of a set of files and knows no page (`tests/ide.js` runs it in Node); `ide/worker.js` runs it off the page's thread;
`ide/pixels.js` is the texture editor, with no dependencies; `ide/editor.mjs` is CodeMirror 6, bundled by `tools/editor.sh` into the checked-in `editor.js`; `ide/ide.js` is the page. It drives the emulator through
`window.v32emu` (end of `web/page.js`), which other pages can use as well.
