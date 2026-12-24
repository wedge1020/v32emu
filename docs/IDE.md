**English** | [Español](IDE.es.md) | [Français](IDE.fr.md)

# The IDE

An editor, `v32cc`, `v32c++`, `v32cs`, `V32BASIC`, `v32lua` and `v32as`, editors for textures, music and sounds, a cartridge packer, the emulator and its debugger in one web page. Everything runs in the browser: no
server program, nothing to install.

| file | what |
|---|---|
| `ide.html`, `ide.js`, `media.js` | for a web server, beside `embed.js`. `media.js` is optional: see "What is built" |
| `v32ide.html` | all in one file, also works from disk |

```
make ide V32CC=../v32cc V32AS=../v32as V32LUA=../v32lua V32CS=../v32cs V32CXX=../v32cxx V32BASIC=../V32BASIC     # with the options of `make web`; v32cc and v32as built before (make in each)
```

For `media.js`, once `tools/ffmpeg-web.sh FFMPEG_SOURCE PREFIX`, then `FFMPEG_WEB=PREFIX MEDIACONV=../MEDIAtoVIRCON` as well.

`v32cc`, `v32c++`, `v32cs`, `V32BASIC`, `v32lua` and `v32as` are those projects' own sources, compiled to WebAssembly, so what they accept and produce is what the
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

**Open folder** (Chrome, Edge) works on a folder of your computer instead: files are read from it and saved to it, and what another
editor has changed meanwhile is read before each build. Names beginning with a dot, and folders named `obj`, `bin`, `build` and
`node_modules`, are left out, and so are cartridges, archives and programs, and files of more than 64 MB. Everything else is read, whatever its
name ends in, since the program may be built from it. The browser asks again for each visit.
Firefox and Safari do not let a page do that. There the button is **Import folder**: it makes a project from a copy of the folder, as dropping a folder on the page does in
every browser. Changes stay in the browser until you **Export**.

## What is built

- **C**: all the `.c` files of the project, together (`v32cc -g -Wall`). With *Compile C as the stock compiler does* (Options) it is
  `main.c`, or the only `.c` file, and what it includes, in the stock dialect. *Use the C library* is `v32cc`'s hosted mode.
- **C++**: a project with `.cpp` files goes through `v32c++ -g`, all that no other one includes together, then `v32cc` and `v32as`. The headers `<v32/...>` are there, and folders
  called `inc`, `include` and `src` are searched for yours. v32c++ does not join C and C++ in one program, so `.c` files beside the `.cpp` files count only where they are included. Its
  libraries (`.v32a`) are not available here. *Compile C through v32c* (Options) takes old Unix C the same way, with v32c++'s C library.
- **BASIC**: a project with `.bas` files goes through `V32BASIC -g`, `v32cc` and `v32as`. The program is `main.bas`, or the only file that no other one names in `'$INCLUDE`.
- **C#**: a project with `.cs` files goes through `v32cs -g`, all of them together, then `v32cc` and `v32as`. `--exceptions`, `--alloc=gc` and the like
  go into Options. There is no `v32opt` in the IDE, so `-O2` and the like are left out.
- **Lua**: a project with `.lua` files and none of the above goes through `v32lua -g`. The program is `main.lua`, or the only file that no other one
  names in `--#include`. `--#texture`, `--#sound`, `--#tilemap` and `--#tone` work as on the command line; more options (`--int`, `--gc arena`...)
  go into Options. PICO-8 (`.p8`) and TIC-80 (`.tic`, or Lua) cartridges are compiled as well.
- **Assembly**: a project without any of these is assembled from `main.asm`, or the only `.asm`.
- **Textures and sounds**: `#title`, `#texture` and `#sound` lines in the source, or a `<rom-definition>` XML file in the project, which is then
  used as `packrom` would. `.png` and `.wav` are converted as `png2vircon` and `wav2vircon` do. The IDE reads WAV
  of every usual kind (8 to 64 bits, float, A-law, u-law, ADPCM, any sample rate, more than two channels), AIFF, MP3, Ogg Vorbis and FLAC by itself, so
  the samples are the same in every browser. Opus, M4A, Windows Media, AU and VOC, and pictures other than PNG (JPEG,
  GIF, BMP, WebP, TGA, TIFF, PCX...) go through **MEDIAtoVIRCON**, in `media.js` (1.4 MB), which a page loads when a project first needs it. Without that file the browser
  is asked, and not every browser knows them all.
- **Tiled maps**: each layer of a `.tmx` file becomes `obj/LAYER.vmap`, for `embed`-style includes.
- Makefiles and build scripts are not run, but some things are read from `Make.bat`, `Make.sh` and `Makefile`: which file a texture or sound of the ROM definition is
  converted from (`png2vircon art\ship\all.png -o obj\ship_all.vtex`), and whether C is compiled with the stock `compile`, whose dialect is then used,
  or through `v32c`; and the folders given with `-I`.

If a `.c` file is called like the program (`main.c`) and no `.cpp` file is, the project is a C project, and its `.cpp` files are not built.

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

They are kept in `NAME.regions`, a text file with one region a line. From it comes `NAME_regions.h` (`.hpp` in a C++ project, `.cs` in a C# one, `.bi` in a BASIC one, `.lua` in a Lua one, `.inc` in an assembly one),
written anew with each change:

```c
#include "ship_regions.h"

define_regions_ship( TEX_SHIP );        // once, at the start
select_region( SHIP_WALK_1 );           // the names from the editor
```

These are ordinary files of the project, so the command line builds it just the same.

## Music and effects: `.tone` files

A click on a `.tone` file opens the music editor; **+** with a name that ends in `.tone` makes a small song to begin with. These are V32SYNTH files, for `#tone`, `--#tone`
and `%tone`, and what is heard is what `v32tone render` makes; on the console the same notes differ from it by a few steps of 65,536 at most.

- Songs, effects and instruments are listed at the left. An instrument has its wave, envelope, vibrato, slide and arpeggio, and a keyboard to try it (also Z S X D C... and Q 2 W 3 E...).
- A song is a **piano roll** or the **MML** text of its channels. In the roll, click to add a note, drag to move it, drag its end for its length. A channel with repeats or
  other things that have no place in a roll is written out first, after asking.
- Only the lines that change are written; comments and spacing stay. **Text** opens the file as text, a click in the list brings the editor back.
- **Import MIDI** makes songs of a `.mid` file, **Save as WAV** renders one.

## Recorded sounds

`.wav` and other sound files open in the sound editor: select by dragging, then trim, cut and paste, fade, change volume or speed, reverse, make mono. **Record** takes the microphone
(pages from a server need https). **Loop here** gives the code for loop points at the selection. An edited `.wav` is saved as 16-bit stereo at 44100 Hz; an edited `.mp3` or other
kind stays as it is, and the result is a new `.wav`.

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
| `data-bios="FILE"`, `data-fixed-rng[="N"]`, `data-lang="LL"` | as in WEB.md |

`ide.js` finds `embed.js` in its own folder. Projects belong to the web address the *page* is on. On one server, pages of different people
share that address, so a script in one page could read the projects made in another, as with every kind of browser storage.

## Inside

`ide/build.js` makes a cartridge of a set of files and knows no page (`tests/ide.js` runs it in Node); `ide/worker.js` runs it off the page's thread;
`ide/pixels.js`, `ide/tone.js` and `ide/wave.js` are the texture, music and sound editors, with no dependencies; `ide/audio.js` and
`ide/audio/` decode sounds and run V32SYNTH in WebAssembly; `ide/editor.mjs` is CodeMirror 6, bundled by `tools/editor.sh` into the checked-in `editor.js`; `ide/ide.js` is the page. It drives the emulator through
`window.v32emu` (end of `web/page.js`), which other pages can use as well.
