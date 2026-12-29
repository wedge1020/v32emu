**English** | [Español](IDE.es.md) | [Français](IDE.fr.md)

# The IDE

An editor, `v32cc`, `v32c++`, `v32csharp`, `V32BASIC`, `v32lua`, `v32as` and `v32opt`, editors for textures, tile maps, music and sounds, a cartridge packer, the emulator and its debugger in one web page. Everything runs in the browser: no
server program, nothing to install.

| file | what |
|---|---|
| `ide.html`, `ide.js`, `media.js` | for a web server, beside `embed.js`. `media.js` is optional: see "What is built" |
| `v32ide.html` | all in one file, also works from disk |

```
make ide V32CC=../v32cc V32AS=../v32as V32LUA=../v32lua V32CSHARP=../v32csharp V32CXX=../v32cxx V32BASIC=../V32BASIC V32OPT=../v32opt     # with the options of `make web`; v32cc and v32as built before (make in each)
```

A smaller IDE, or several: see "What goes into ide.js". A page can offer fewer things still: see "What a page can decide".

For `media.js`, once `tools/ffmpeg-web.sh FFMPEG_SOURCE PREFIX`, then `FFMPEG_WEB=PREFIX MEDIACONV=../MEDIAtoVIRCON` as well.

`v32cc`, `v32c++`, `v32csharp`, `V32BASIC`, `v32lua`, `v32as` and `v32opt` are those projects' own sources, compiled to WebAssembly, so what they accept and produce is what the
command line does.

## What goes into ide.js

`make ide` says at the end what each part weighs. With everything, in KB (the tools are compressed in the file already):

| part | KB | left out by |
|---|---|---|
| C: v32cc, its library and headers | 690 | `LANGS`, if none of C, C++, C# and BASIC is in it |
| Lua | 620 | `LANGS` |
| the text editor, CodeMirror | 550 | |
| C++ | 450 | `LANGS` |
| C# | 260 | `LANGS` |
| assembly, which all languages need | 240 | |
| BASIC | 220 | `LANGS` |
| v32opt | 210 | `V32OPT=` |
| compressed cartridges: v32pack, libvorbis | 350 | `PACK=`; `VORBIS=` leaves out only libvorbis |
| the page itself, the builder | 180 | |
| sound: decoders and V32SYNTH | 180 | |
| vi keys | 120 | `WITHOUT=vi` |
| Spanish, French | 70 each | `WITHOUT="es fr"` |
| the music, texture, sound and tile map editors | 85, 60, 45, 40 | `WITHOUT="tone pixels wave tiles"`, or some of them |
| the tutorial reader | 30 | `WITHOUT=reader` |
| the viewer of what a build makes | 35 | `WITHOUT=bytes` |

That is 4.6 MB, or 2.7 MB as a web server sends it with gzip. `LANGS="c asm" WITHOUT="tone wave" V32OPT= PACK=` makes 2.4 MB (1.2 with gzip), and assembly alone with nothing else 1.1 MB (0.5). `embed.js`, the emulator, is
another 2.7 MB.

The choices can stand in a file, one for each IDE that is handed out, with a folder of its own. `conf/example.mk` explains them:

```
make ide CONF=conf/cs1320.mk          # LANGS = c cpp / WITHOUT = tone wave / IDEOUT = build/cs1320
```

What is left out here is gone from the file. What a page hides (below) is still in it, so one `ide.js` serves pages that differ.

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

**Projects…** lists them all, to clear some out: tick them, or let **Examples** tick what came from the tutorials and **Unchanged examples** only those that are still as they came, then **Delete**. A project that is a folder on your disk only leaves the list; the folder stays.

**Files** are made with **+**, which lists the kinds: a source in each of the page's languages, a C header, a picture, a tile map, music, a recording, a text, and **Other**, where the name decides. A name typed with its ending chooses the kind itself. What ends in **…**
takes a file of your computer: a picture, a sound, or a MIDI file, which becomes a `.tone` file. A name with a folder (`gfx/ship.png`) puts it there; folders come
and go with the files in them. **Rename** moves a file the same way.

The list is in groups: **Program** (sources, headers), **Graphics** (pictures, regions, tile maps), **Sound**, **Data** (everything else) and **Project files** (build files, a ROM definition, texts). It goes by the kind of file, not by folders, and moves nothing. The first three are always there, each with a **+** of its own, for its kinds only; a click on the name folds a group.

A `.mid` file that is dropped on the page or chosen with **Import** becomes music: in a `.tone` file of its own or, if you say so, as one more song of one that is there.

A `.vtex` or `.vsnd` file, the console's own form of a texture and of a sound, can be loaded like any other: with **+**, **Import** or by dropping it. `#texture SHIP "ship.vtex"` and `#sound HIT "hit.vsnd"` put it into the cartridge byte for byte. A click opens it in the texture or the sound editor, which save it as what it is.

**Open folder** (Chrome, Edge) works on a folder of your computer instead: files are read from it and saved to it, and what another
editor has changed meanwhile is read before each build. Names beginning with a dot, and folders named `obj`, `bin`, `build` and
`node_modules`, are left out, and so are cartridges, archives and programs, and files of more than 64 MB. Everything else is read, whatever its
name ends in, since the program may be built from it. The browser asks again for each visit.
Firefox and Safari do not let a page do that. There the button is **Import folder**: it makes a project from a copy of the folder, as dropping a folder on the page does in
every browser. Changes stay in the browser until you **Export**.

**vi keys**: Options, *vi keys in the editor*. It is a choice of the person, for all projects in this browser. Modes, motions, registers, visual mode, `/`, `:s` and macros are those of [codemirror-vim](https://github.com/replit/codemirror-vim). Of the
IDE there are `:w` (save), `:make` (build), `:run`, `:e FILE`, `:cn` and `:cp` (next and previous message), and `K`, which looks the word up in the tutorials. Where Ctrl is the command key, Ctrl with a letter belongs to vi: Ctrl+B is a page up, and
`:make` builds. Ctrl+Enter still runs. Browsers keep Ctrl+W, Ctrl+N and Ctrl+T for themselves. The other editors, for pictures and the rest, are as always.

**On a web server**, projects can be kept in each student's own folder there instead of in the browser: `data-server`, with the program `v32store`. See [STORE.md](STORE.md).

## On your own computer: `v32emu --ide`

```
v32emu --ide [FOLDER...]
```

The desktop program serves the IDE itself and opens it in your browser. Nothing comes from the network, and it differs from the web page in this:

- **Every project is a folder on your disk**, in every browser, Firefox and Safari too. The folders named on the command line are the first in the list; without one it opens the project used last. **Open folder**
  shows the system's own dialog. **New**, **Import** and the examples of the tutorials make folders in `~/.local/v32emu/projects/`, or where `ide.projects=` in `~/.local/v32emu/settings` says.
- **Other programs can work on the same files.** What git, `make` or another editor changes is in the IDE within a second. If a file has changed in both places, the IDE asks which one to keep.
- **Run in window** (Ctrl+Shift+Enter) starts the cartridge in v32emu's own window, with your controllers, memory cards, menu and debugger. The next time it goes into the same window. Breakpoints set in the editor hold there
  too: the debugger is on from the start then, and has the sources. They go along with each start; to change one while the program runs, type `break` or `unbreak` in the window. Without any, F9 opens the debugger.

Breakpoints and options are kept in `~/.local/v32emu/ide/`, not in the project. What is left out of a folder is the same as for a web page (above); links that lead out of the folder are left out too. Up to 5000 files and 512 MB make a project.

Started in a terminal, v32emu goes on until Ctrl+C; otherwise (from the menu, for instance: **The IDE, in the browser**) it ends a minute after its last page and its window are closed. Closing the window alone leaves the IDE as it is.
`--no-browser` only prints the address, for another browser. `--ide-port=N` chooses the port; the usual one is 23232, or one of the next ten. The IDE's files come from `make web ide`, and are part of the release packages.

Who can use it: only programs on your computer reach the port, and the folders open only with the key in the address, which is another one each time v32emu starts. The address that v32emu hands to the browser works
once; the printed one works as long as v32emu runs, so it is not one to pass on. The page can reach the folders in its list and nothing else, and cannot add one by itself. For a class on a server, use the web pages, not this.

## Reading beside the program

**Tutorials** opens a pane with the tutorials of [v32ref](https://github.com/wedge1020/v32ref), in the language of the page. They are the same Markdown files that GitHub shows.

- **An example opens as a project**: click a link to one in the text, or its button under the page's title. The project gets the files that the program needs, and nothing else. Opened again, it asks whether to go on with your copy.
- Listings have **Copy**, and **Insert**, which puts them into your program at the cursor.
- **F1** in the editor explains the word at the cursor: instructions and I/O ports in the assembly reference, and the functions of the Lua libraries.
- The pane remembers the page and the place. Diagrams are shown as text, with a link to GitHub, which draws them.

Where they come from: `make ide V32REF=../v32ref` puts a copy into `library/` beside `ide.html`, about 12 MB, of which a page loads only what is opened. Without that, and in `v32ide.html` opened from a disk, the pane offers to load them from GitHub, or from a
`.zip` that `make library-zip` makes in v32ref and that stays in the browser.

`#read=v32cc/07-graphics.md` after the page's address opens a chapter, and `#open=v32cc/examples/hello/hello.c` an example, so that other pages can link to them.

**Your own pages** work the same way: `data-library="FOLDER/"` names a folder with Markdown files and a `library.json`. This one is enough for a course:

```json
{ "format": 1, "name": "CS 1320", "languages": ["en"],
  "shelves": [{ "dir": "", "kind": "", "title": { "en": "Labs" }, "pages": [{ "file": "lab1.md", "title": { "en": "Lab 1" } }] }],
  "projects": { "lab1/main.c": { "name": "lab1", "root": "lab1", "main": "main.c", "files": ["main.c", "ball.png"] } } }
```

A link to `lab1/main.c` in `lab1.md` then opens that project. `tools/library.py` in v32ref describes the format in full. The folder may be on another server, if that one allows it (CORS; GitHub Pages does). HTML in the pages is shown as text, but for a few plain tags.

## What is built

- **C**: all the `.c` files of the project, together (`v32cc -g -Wall`). With *Compile C as the stock compiler does* (Options) it is
  `main.c`, or the only `.c` file, and what it includes, in the stock dialect. *Use the C library* is `v32cc`'s hosted mode.
- **C++**: a project with `.cpp` files goes through `v32c++ -g`, all that no other one includes together, then `v32cc` and `v32as`. The headers `<v32/...>` are there, and folders
  called `inc`, `include` and `src` are searched for yours. `.c` files beside the `.cpp` files are compiled by `v32cc` and joined with
  them, as far as the program uses them; a header needs nothing special for that. One that does not compile stops the build and shows its errors, also if nothing calls it. A `.c` file with a `main()` of its own stays out. *Compile C through v32c* (Options) takes old Unix C the same way, with v32c++'s C library.
- **Objects and libraries**: `.v32o` files and `.v32a` libraries in the project are linked with C and C++. Those of `v32cc` (`v32cc -c`, `v32cc --archive`) are for both; for a C++ program compile them with `--target-compat=v32cxx`. A library of
  `v32c++` or `v32c` (`--mklib`) is a list of source files, which have to be in the project where it says. Of a library only what the program needs goes in. An object beside its source (`calc.v32o`, `calc.c`) is not used: the source is compiled anew. The
  stock dialect has neither.
- **BASIC**: a project with `.bas` files goes through `V32BASIC -g`, `v32cc` and `v32as`. The program is `main.bas`, or the only file that no other one names in `'$INCLUDE`.
- **C#**: a project with `.cs` files goes through `v32csharp -g`, all of them together, then `v32cc` and `v32as`. `--exceptions`, `--alloc=gc` and the like
  go into Options.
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
- **Optimizing**: *Optimize with v32opt* in Options puts `v32opt` between the compiler and `v32as`, with the level chosen there; the compilers then write their hints for it (`--emit-hints`). `-O2` and the
  like typed among the options of a compiler mean the same. Breakpoints, stepping and variables work in the optimized program too, as far as the lines still exist. The build scripts of the command line make both
  cartridges, `NAME.v32` and `NAMEOpt.v32`; the IDE makes the one you chose.
  An assembly project is optimized too if you choose a level: `v32as` assembles it as it is written, for its messages, and then expands its macros (`v32as -E --keep-locals`) for `v32opt`. Do not expect much of code that was written by hand. Only routines
  called `__function_NAME` are removed or put in place of their calls, and a program that measures its own cycles, computes addresses of code or changes itself can behave differently.
- **Tile maps**: `#tilemap` and its likes name a layer of a `.tmx` file (below). For `embedded` and `datafile` lines each layer is also there as `tiled2vircon` writes it: `obj/LAYER.vmap`, the
  folder that a build file of the project gives `tiled2vircon`, and `obj/MAP/LAYER.vmap`, which keeps apart what several maps call the same.
- **The same name in several folders** (`a/ball.png`, `b/ball.png`): sources that name the files (`#texture A "a/ball.png"`) always get the right ones. A `<rom-definition>` that only says `obj/ball.vtex` fits both. Then the
  conversion lines of the project's `Make.bat`, `Make.sh` or `Makefile` decide (they are read, not run), and without any the IDE takes the first and warns, naming the others.
- Makefiles and build scripts are not run, but some things are read from `Make.bat`, `Make.sh` and `Makefile`: which file a texture or sound of the ROM definition is
  converted from (`png2vircon art\ship\all.png -o obj\ship_all.vtex`), and whether C is compiled with the stock `compile`, whose dialect is then used,
  or through `v32c`; and the folders given with `-I`.

If a `.c` file is called like the program (`main.c`) and no `.cpp` file is, the project is a C project, and its `.cpp` files are not built.

The debugger knows files by name without their folder: two files of one name in different folders are the same to it.

## A memory card in the project
Without one, the browser keeps a card for each project, and the program finds what it wrote the last time. A `.memc` file in the project changes that: **every Run starts with a
copy of it**, always the same. That suits a program that needs saved data to be tested, or an assignment that comes with some.

- **Card to project**, below the picture, puts the card into the project as the program has left it. If there is one already it asks first.
- **+**, Memory card makes an empty one; Import takes one from a file, v32sim's too. Of several, the one called as the cartridge counts, else the first by name.
- What the program writes stays in the emulator. The file only changes with Card to project, and the card that the browser keeps is left alone.
- **Run in window** takes a copy along as well. Card to project works with the emulator in the page only.
- `data-readonly="*.memc"` keeps visitors of a page from replacing it.

## What a build makes: the assembly, the binary, the cartridge

Options, *Show what a build makes*, adds a group **Build products** below the files. It is off until somebody turns it on: a choice of the person, for all projects in this browser. After a build the group has the cartridge (`game.v32`), the binary (`obj/game.vbin`), the
assembly that the compiler wrote (also the C that `v32c++`, `v32csharp` and `V32BASIC` write, and the assembly before v32opt), the pictures and sounds that were converted (`.vtex`, `.vsnd`), the layers of tile maps (`.vmap`), the ROM definition and the debug files. They can be read and saved
(**Save a copy**), not changed. They are not files of the project: they are not exported, they are not written into a folder, and the next build replaces them. If a build fails halfway, what was made until then is there, and an error in generated assembly opens it at the line.

Text opens in the editor. `.v32`, `.vbin`, `.vtex`, `.vsnd` and `.vmap` open in a viewer that shows them word by word, after `v32ls` and `v32cat`:

- **The sections** at the top, each with its place and size; a click goes there. The headers are shown field by field.
- **Offsets**: *in the file*, from its first word; *in the section*, from the first word of its own header (`V32-VBIN` is 0); *in the console's memory*: the program at `0x20000000` (a BIOS at `0x10000000`), a memory card at `0x30000000`. Headers are in no memory and have a dash. Textures and
  sounds have no address on the CPU's bus, so they are named by number: `T0+000010` is the seventeenth pixel of texture 0, `S2+000000` the first sample of sound 2. Offsets count words, as the console does; the line below also says which byte of the file it is.
- **Show**: *words*, as the CPU reads them, or *bytes* in the order of the file.
- **Colors**: instructions blue, their immediate values orange, data white, headers violet, and the channels of pixels and sounds in their own colors.
- **Instructions**: one a line, with the names of functions and variables and the line of the source. A file does not say which words are instructions. The viewer follows the program from its start and from the functions that `v32as -g` lists; what it does not reach is shown as data.
- **A click on a word** says below where it is in each way of counting, and what it is: number, float, character, the fields of an instruction in binary, a pixel's place and color, a sample's time. The button with a file and a line goes to the source. Shift+click or Shift with the arrows marks more.
- **Go to**: an offset as they are shown now, in hexadecimal; a range (`20-2F`), which is marked; or a name (`main`).

With the option on, a `.v32` or `.vbin` that was put into the project with **Import**, and any other file that is not text and has no editor, opens in the viewer too.

## The panes

Drag the borders to give a pane more or less room: between the files, the editor, the output and the emulator, and in the texture, tile map and
music editors between the work and its tools (beside it, or below it when the editor is narrow). A double-click gives the usual size back. With
the keyboard: Tab to a border, then the arrow keys (Shift for larger steps), and Enter for the usual size. The browser remembers the sizes, for all
projects. In a window less than 1000 pixels wide the panes are below each other, and only the borders inside the editors are left.

## Pictures and their regions

A click on a `.png` file opens it in the texture editor; **+** with a name that ends in `.png` makes a new one. **Wide** puts the
emulator away for more room, until the next Run. The borders between the panes can be [moved](#the-panes). Pictures are saved exactly, the color of see-through pixels too.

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

## Compressed cartridges

Options has an **Advanced** part at its end: the cartridge can be compressed with v32sim's `v32pack` (its `docs/PACKED-ROM.md`). **Get .v32z** then appears beside **Get .v32**. The build itself makes the ordinary cartridge as before.

| choice | |
|---|---|
| lossless | the console sees the same cartridge, byte for byte |
| lossy, QOA | long sounds take about a fifth. A sound that would come out with fewer decibels than you allow (20) stays lossless |
| lossy, Ogg Vorbis | long sounds take about a tenth. The quality goes from -1 to 10 (4). Only in an IDE made with libvorbis, as `make ide` does unless told `VORBIS=` |

Both lossy ones leave sounds shorter than 5 seconds alone; that number can be changed too. **Run plays the compressed one too** is for hearing what is left. v32emu and v32sim play such a cartridge, other emulators need the `.v32`. A page made for a `.v32z` ([WEB.md](WEB.md)) shows a small plus at the V32 logo of its play screen.

## Which version is this?

The version of the IDE stands below the files. A click shows those of the tools in it, and copies the list, for a report of something that went wrong. It also says when `embed.js` beside `ide.js` is of another version.

## Tile maps: `.tmx` files

A `.tmx` file is a map of [Tiled](https://www.mapeditor.org), and opens in an editor of its own; **+** with a name that ends in `.tmx` makes one of 40 x 23 tiles. Choose the picture that holds
the tiles, side by side, and their size; click a tile, or drag over several, and paint.

| | | |
|---|---|---|
| brush, eraser, fill, rectangle | B E F R | with the tile or the block of tiles that was chosen |
| select | S | Delete empties it; Ctrl+C, Ctrl+X and Ctrl+V make a brush of it |
| pick | I, or the right button | takes a tile, or by dragging several, from the map |
| view | + - wheel, H, Space+drag | **Numbers** shows what the program reads |

Layers are listed as they lie, the upper one first; those above the one being painted are shown pale. **Size** changes the map's size, and Ctrl+Z undoes that too. At the bottom of the panel stands the line that brings the
layer into the program, in the project's language:

| | | a tile |
|---|---|---|
| C, C++ | `#tilemap LEVEL "level.tmx" "Walls"` | `LEVEL[y][x]` |
| C#  | `#tilemap level "level.tmx" "Walls"` | `level[y, x]` |
| BASIC | `TILEMAP level, "level.tmx", "Walls"` | `level(y, x)` |
| Lua | `--#tilemap LEVEL "level.tmx" "Walls"` | `tilemap.get(LEVEL, x, y)` |
| assembly | `%tilemap _level "level.tmx" "Walls"` | the label `_level`, row by row |

(In assembly the names begin with `_`, as all labels do, and the line stands before the code that uses its constants, behind a jump over it.)

Without a layer's name it is the map's first layer. `LEVEL_WIDTH`, `LEVEL_HEIGHT` (in tiles), `LEVEL_TILE_WIDTH` and `LEVEL_TILE_HEIGHT` (in pixels) come with it. The tools read the `.tmx` themselves, on the command line
too. In the stock compiler's dialect the line is an `embedded` array of the `.vmap`, which `tiled2vircon` makes on the command line.

The numbers are `tiled2vircon`'s: the tiles count from 0, and an empty place is 0 as well. So leave the picture's first tile empty. Tiles flipped in Tiled are shown flipped, but the program gets only their number.
Everything else that Tiled keeps in the file (objects, properties, groups, more tilesets) stays as it is. Layers may be stored as CSV, XML or Base64, plain, zlib or gzip; what is changed here is written as CSV. Infinite maps and
Zstandard are not read.

### Maps that are already converted: `.vmap`

A `.vmap` is what `tiled2vircon` makes of one layer: the numbers of the tiles, and nothing else. It opens in the same editor. Since it does not say how wide it is, the width comes from the line of the program that names it, else from the
`.tmx` with a layer of that name, else it is a guess; the panel has a list to choose another one. The picture is only for looking at it: which one was chosen is kept with the project in this browser, not in the file. A `.vmap` has no layers, and
painting writes the numbers back. One with numbers that are no tiles, such as -1, opens in the viewer instead.

The line for it has the size, width first: `#tilemap GROUND "ground.vmap" 40 23`, in BASIC `TILEMAP ground, "ground.vmap", 40, 23`, and likewise in the others. The height may be left out, but it is checked if it is there, and a wrong width
is then noticed. `GROUND_WIDTH` and `GROUND_HEIGHT` come with it; the size of a tile does not. If the map changes its size in the editor, change the line too. The layers of the project's own `.tmx` files can be named this way as well
(`"obj/ground.vmap"`), but naming the `.tmx` is simpler.

## Music and effects: `.tone` files

A click on a `.tone` file opens the music editor; **+** with a name that ends in `.tone` makes a small song to begin with. These are V32SYNTH files, for `#tone`, `--#tone`
and `%tone`, and what is heard is what `v32tone render` makes; on the console the same notes differ from it by a few steps of 65,536 at most.

- Songs, effects and instruments are listed at the left. An instrument has its wave, envelope, vibrato, slide and arpeggio, and a keyboard to try it (also Z S X D C... and Q 2 W 3 E...).
- A song is a **piano roll** or the **MML** text of its channels. In the roll, click to add a note, drag to move it, drag its end for its length. A channel with repeats or
  other things that have no place in a roll is written out first, after asking.
- Only the lines that change are written; comments and spacing stay. **Text** opens the file as text, a click in the list brings the editor back.
- **Import MIDI** makes a song of a `.mid` file, **Save as WAV** renders one. A song plays 8 notes at once; the editor says when a MIDI file has more, and comments in the file say what is left out of each channel.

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
| `data-library="FOLDER/"`, `data-read="PAGE"` | where the tutorials are, and the page of theirs that is open for a new visitor: see "Reading beside the program" |
| `data-open="PROGRAM"` | the example of the tutorials that a new visitor begins with, `v32cc/examples/hello/hello.c`, in place of a template |
| `data-languages`, `data-options` and more | see the next section |
| `data-bios="FILE"`, `data-fixed-rng[="N"]`, `data-lang="LL"` | as in WEB.md |

`ide.js` finds `embed.js` in its own folder. Projects belong to the web address the *page* is on. On one server, pages of different people
share that address, so a script in one page could read the projects made in another, as with every kind of browser storage.

## What a page can decide

By default everything is open. These attributes of the same `<div>` leave things out, fix them, or add to them:

| attribute | |
|---|---|
| `data-languages="c,asm"` | the languages of this page, of `c`, `cpp`, `cs`, `bas`, `lua`, `asm`. The first one is what a new visitor begins with. Files of the others cannot be made, and projects in them are not built |
| `data-templates="c,lab3.zip"` | what **New** offers: names of the built-in beginnings (`c`, `sprite`, `map`, `cxx`, `cs`, `bas`, `lua`, `luasprite`, `asm`), and `.zip` files beside the page, shown under their name. The first is what a new visitor begins with |
| `data-actions="-import,-folder"` | the buttons: `projects` (the list), `new`, `import`, `folder`, `export`, `options`, `get` (the cartridge), `build`, `add`, `rename`, `delete`, `wide`, `log` (the tools' output), `read` (the tutorials), and `about` (the version) |
| `data-editors="pixels,tiles"` | the editors: `pixels`, `tiles`, `tone`, `wave`. A file whose editor is left out opens as text, or is only shown |
| `data-options="optimize,cc"` | what Options shows: `name`, `delete`, `stock`, `hosted`, `v32c`, `optimize`, `pack`, `vi`, `products` (what a build makes), and the option lines `cc`, `cxx`, `bas`, `lua`, `cs`, `as`, `opt` |
| `data-defaults='{"hosted":true}'` | how a new project is set, by the same names |
| `data-fixed='{"cc":"-Wextra","optimize":"-O2"}'` | how every project is built, whatever was chosen before. Options shows these greyed, or not at all if `data-options` leaves them out |
| `data-readonly="given.*,lib/*"` | files that can be read but not changed, renamed or deleted here |
| `data-features="LIST"` | the emulator's own controls, as in [WEB.md](WEB.md) |

A list is either what there is to be (`"c,asm"`) or, with a minus before each, what is left out (`"-cs,-bas"`); an empty one leaves out all (not `data-features`: empty is its default). Leaving `debugger` out of `data-features` takes the breakpoints away as well. `data-options` and `data-fixed` are independent: a page can fix `cc` and not mention it. For
`data-defaults` and `data-fixed`, `stock`, `hosted`, `v32c`, `vi` and `products` are `true` or `false`, `main` is the file that is the program where there are several, `optimize` is `""`, `"-O1"`, `"-O2"`, `"-O3"` or `"-Os"`, and the others are text. `pack` is `""`, `"lossless"`, `"qoa"` or `"vorbis"`; with it go the numbers `packq` (quality), `packleast` (decibels) and `packfrom` (seconds), and `packrun`, `true` or `false`.

Three pages from one `ide.js`:

```html
<!-- machine-level course: assembly only, no optimizer, the debugger and nothing that distracts -->
<div data-v32ide data-languages="asm" data-options="name,delete" data-actions="-folder,-get" data-editors=""></div>

<!-- week 5: the skeleton is given, its header cannot be changed, warnings are on for everyone -->
<div data-v32ide data-languages="c" data-project="week5" data-files="main.c,week5.h,tiles.png,level.tmx"
     data-readonly="week5.h" data-fixed='{"cc":"-Wall -Wextra","hosted":false}' data-options="optimize"></div>

<!-- an open workshop: all languages, own beginnings first, optimized unless someone turns it off -->
<div data-v32ide data-templates="platformer.zip,shooter.zip,c,cxx,lua,bas" data-defaults='{"optimize":"-O2"}'></div>
```

This makes a page simpler; it does not make it secure. All of it runs in the visitor's browser: whoever wants to can open the browser's tools or another copy of the IDE. What is handed in has to be built and checked again on
your side.

## Inside

`ide/build.js` makes a cartridge of a set of files and knows no page (`tests/ide.js` runs it in Node); `ide/worker.js` runs it off the page's thread;
`ide/panes.js` has the borders that can be moved; `ide/bytes.js` is the viewer of what a build makes, with the disassembler; `ide/reader.js` is the pane with the tutorials and `ide/markdown.js` what turns them into HTML; `ide/pixels.js`, `ide/tiles.js`, `ide/tone.js` and `ide/wave.js` are the texture, tile map, music and sound editors, with no dependencies; `ide/tmx.js` reads and writes Tiled's files; `ide/audio.js` and
`ide/audio/` decode sounds and run V32SYNTH in WebAssembly; `ide/editor.mjs` is CodeMirror 6, bundled by `tools/editor.sh` into the checked-in `editor.js`, with the vi keys apart in `vi.js`; `ide/ide.js` is the page, and `ide/local.js` what it says to v32emu's own server (`host/serve.c`) under `--ide`. It drives the emulator through
`window.v32emu` (end of `web/page.js`), which other pages can use as well.
