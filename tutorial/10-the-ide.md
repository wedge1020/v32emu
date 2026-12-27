**English** | [Español](10-the-ide.es.md) | [Français](10-the-ide.fr.md)

# 10. The IDE: building it and working in it

The IDE is one web page that holds an editor, the compilers and the assembler of the v32tools, editors for textures, tile maps, music and sounds, the optimizer v32opt, a cartridge packer, the emulator and v32sim's debugger. All of it runs in the visitor's browser. A server only hands out files.

This chapter builds it from the tool projects' sources and then works through it: a first project, an error, a breakpoint, a project of several files, the rules by which the IDE decides what it is compiling, and where your work is kept. How it does these things inside is the subject of chapters [11](11-inside-the-ide.md) and [12](12-editor-and-projects.md). The reference page is [docs/IDE.md](../docs/IDE.md). What a page can leave out, fix or add is the subject of chapter [21](21-configuring-the-ide.md).

## Contents

- [What is needed to build it](#what-is-needed-to-build-it)
  - [The source trees](#the-source-trees)
  - [The make line](#the-make-line)
  - [media.js, the optional converter](#mediajs-the-optional-converter)
  - [The result files](#the-result-files)
- [A first project](#a-first-project)
- [Run, an error](#run-an-error)
- [A breakpoint](#a-breakpoint)
- [A project of several files](#a-project-of-several-files)
- [From nothing: a picture, a MIDI file, a program](#from-nothing-a-picture-a-midi-file-a-program)
- [On your own computer: v32emu --ide](#on-your-own-computer-v32emu---ide)
- [How the IDE decides what a project is](#how-the-ide-decides-what-a-project-is)
- [Options](#options)
- [What is read from build files](#what-is-read-from-build-files)
- [Textures, sounds and the ROM definition](#textures-sounds-and-the-rom-definition)
- [Open folder, Import and Export](#open-folder-import-and-export)
- [Storage and its limits](#storage-and-its-limits)
- [A page for an assignment](#a-page-for-an-assignment)
- [Try it](#try-it)

## What is needed to build it

You need what `make web` needs (chapter [7](07-building-for-the-web.md)): Emscripten (chapter [6](06-emscripten.md)), SDL3 built for the web, a v32sim source tree and Python 3. In addition you need the source trees of the tools that go into the page. Nothing is downloaded during the build.

The Emscripten must be recent enough that its clang knows the C23 directive `#embed` (clang 19 or later), because v32lua's runtime is included that way. An `emcc` 3.1.6, as some distributions package it, stops with `invalid preprocessing directive`. The build shown here used Emscripten 4.0.9.

### The source trees

The `Makefile` expects the projects side by side. Each has a variable for another place.

| variable | default | what the IDE takes from it | to be built there first? |
|---|---|---|---|
| `V32SIM` | `v32sim/` or `../v32sim` | the console core and the debugger, for the emulator | no |
| `V32CC` | `../v32cc` | compiler sources, headers, C libraries (`bin/lib/*.v32a`) | **yes**: the libraries are made by its own build |
| `V32AS` | `../v32as` | assembler sources, `.inc` files | **yes**: `build/parser.tab.c` and `build/lexer.c` are made by bison and flex |
| `V32LUA` | `../v32lua` | compiler and runtime sources, Lua libraries, `doc/API.md`, the synthesizer `v32synth.c` | no |
| `V32CSHARP` | `../v32csharp` | compiler sources, C# library | no |
| `V32CXX` | `../v32cxx` | v32c++ sources, its headers and C library | `src/parser.c` and `src/lexer.c` must exist |
| `V32OPT` | `../v32opt` | optimizer sources; set it empty (`V32OPT=`) to leave the optimizer out | no |
| `V32BASIC` | `../V32BASIC` | translator sources, runtime, `docs/USAGE.md` | no |
| `MEDIACONV` | `../MEDIAtoVIRCON` | converter sources, only for `media.js` | no |
| `V32REF` | none | the tutorials and examples, copied into `library/`; only when you name it | no |

The `Makefile` asks for tool trees dated 20261224 or later. `LANGS="c asm"` puts in only these languages. That makes a smaller `ide.js`, and only the trees of these languages are needed, plus v32as and v32lua ([chapter 21](21-configuring-the-ide.md#what-make-ide-puts-in)).

The reason two trees need a native build first: the C libraries of v32cc are Vircon32 object archives, made by running v32cc itself, and v32as's parser is generated code. The IDE's build compiles C to WebAssembly; it does not run the native steps of other projects. `make ide` therefore runs `make` in these two first, with none of the options given to it; `BUILD_TOOLS=` leaves that out.

A missing or unprepared tree is reported by name. The checks are lines such as this one from the `Makefile`:

```makefile
	@test -f $(V32AS)/build/parser.tab.c || { echo "make ide: no v32as, built, at V32AS=$(V32AS)"; exit 2; }
```

### The make line

```sh
make ide SDL3_WEB=$HOME/sdl3-web
```

`SDL3_WEB` is the prefix of the web build of SDL3 (chapter [7](07-building-for-the-web.md)). Without it, `~/sdl3-web`. The other trees are looked for as `../NAME` and `../NAME.git`; if they are elsewhere, name them:

```sh
make ide SDL3_WEB=$HOME/sdl3-web V32CC=/src/v32cc V32AS=/src/v32as V32LUA=/src/v32lua \
         V32CSHARP=/src/v32csharp V32CXX=/src/v32cxx V32BASIC=/src/V32BASIC V32OPT=/src/v32opt
```

`make ide` builds `embed.js` as well, since the IDE needs the emulator. Intermediate files go into `build/ide/`: one `.js` and `.wasm` pair per tool (`.wasm` is the compiled program, `.js` is the code that loads it; chapter [6](06-emscripten.md)) and `sdk/`, the headers and libraries the tools will see. The last step is a Python program, `tools/ide.py`, which puts everything together and prints the sizes:

```text
ide.js: 4143 KB
ide.html: 0 KB
v32ide.html: 6833 KB
```

A table of what each part of `ide.js` weighs follows. A build with `FFMPEG_WEB` also writes `media.js`, 1379 KB, which `v32ide.html` then holds too.

`LANGS=` chooses the languages, `V32OPT=` leaves out the optimizer, and `WITHOUT=` leaves out parts: `pixels tiles tone wave` (the editors), `vi`, `reader` (the tutorials), `es fr`. `CONF=FILE` reads such lines from a file, and `IDEOUT=DIR` puts that IDE into a folder of its own, so that one tree makes several ([`conf/example.mk`](../conf/example.mk)). The sizes are in [docs/IDE.md](../docs/IDE.md#what-goes-into-idejs).

### media.js, the optional converter

The IDE reads PNG pictures, and WAV, AIFF, MP3, Ogg Vorbis and FLAC sounds, with code of its own. Opus, AAC (M4A), Windows Media, AU and VOC sounds, and pictures such as JPEG, GIF, BMP or TIFF, go through MEDIAtoVIRCON, which is built on FFmpeg's libraries. That is large, so it is a separate file that a page loads only when a project first needs it.

FFmpeg has to be compiled for WebAssembly once. `tools/ffmpeg-web.sh` configures it with everything disabled except the formats MEDIAtoVIRCON reads; the script says it was tried with FFmpeg 7.1.1:

```sh
tools/ffmpeg-web.sh ~/src/ffmpeg-7.1.1 $HOME/ffmpeg-web
make ide SDL3_WEB=$HOME/sdl3-web FFMPEG_WEB=$HOME/ffmpeg-web MEDIACONV=../MEDIAtoVIRCON
```

Without `media.js` the IDE asks the browser to decode what it cannot read itself, and browsers differ in what they know.

> [!NOTE]
> `media.js` is written only by a build with `FFMPEG_WEB`. One from an earlier build stays in `build/web/`, not updated, until `make clean`.

> [!IMPORTANT]
> `media.js` contains parts of FFmpeg, under the LGPL 2.1 or later. If you give the file to others, that license applies to it. The banner at its top says so.

### The result files

All four are in `build/web/`.

| file | what it is | where it goes |
|---|---|---|
| `ide.html` | a page of a few hundred bytes that loads `ide.js` | web server |
| `ide.js` | the whole IDE: editor, studios, and the tools packed inside | the same folder |
| `media.js` | the converter, optional | the same folder |
| `v32ide.html` | `embed.js`, `ide.js` and `media.js` in one file | anywhere, also opened from disk |

For a server, copy `ide.html`, `ide.js`, `media.js` and `embed.js` into one directory: `ide.js` looks for the other two beside itself. Chapter [8](08-deploying.md) covers the server side. A quick local server is enough to try it:

```sh
cd build/web && python3 -m http.server 8000      # then http://localhost:8000/ide.html
```

`v32ide.html` can be handed to a student who has no network. Opened from disk in Chromium it starts, builds and runs. Other browsers opening it from disk were not tried.

## A first project

Open `ide.html`. A project named `hello` is there, made from the C template, with one file, `main.c`. The page has a row of buttons on top, the files at the left, the editor in the middle with the build output below it, and the emulator at the right.

**Run**, or Ctrl+Enter (Cmd on a Mac), saves, builds and starts the program. The output pane shows the command lines, which are the ones you would type natively:

```text
v32cc -g -Wall main.c -o obj/hello.asm --rom-xml obj/hello.xml --rom-xml-ext --no-build-scripts
v32as -g obj/hello.asm -o obj/hello.vbin --no-build-scripts
hello.v32: 376 words of program, 0 textures, 0 sounds, 2 KB, in 0.8 s
```

The files exist only in the page's memory; `obj/` is a directory inside each tool's private file system (chapter [11](11-inside-the-ide.md#the-project-folder-in-memory)).

**Build** (Ctrl+B) builds without starting. **Get .v32** downloads the last cartridge built. **New…** offers the templates: C (text and gamepad, sprite and sound, or a tile map to walk on), Lua (the same two), C++, BASIC, C#, assembly, or nothing.

Once the emulator's picture has the keyboard, keys go to the game. Click in the source to give the keyboard back to the editor.

Completion is on Ctrl+Space, and appears by itself after two letters: functions and `#define`s from the console's headers, the names you defined in the project, and in assembly the opcodes. Ctrl+F searches.

## Run, an error

Change `y += 3 * dy;` to `y += 3 * speed;` and run. Nothing starts. The heading of the output pane says `Not built: 1 error`, the list under it says `main.c:19 'speed' undeclared`, the place is underlined in the source and the file's name is marked in the file list. A click on the message goes to the line. The messages are v32cc's own; the IDE only reads the `file:line:column` at their start.

Warnings are listed the same way and do not stop the build.

## A breakpoint

A click left of a line number sets a breakpoint, a red dot. Put one on `x += 3 * dx;` and run. Because there is now a breakpoint, the program starts under the debugger: the emulator stops at the line, the editor marks it, and a pane under the picture shows the debugger's text. Its command line takes v32sim's commands:

```text
[breakpoint] triggered on 0x20000113 (main.c:18 in main)
...
v32sim> print x
x(0x003FFFED): 0x00000118
...
v32sim> backtrace
#0  main (main.c:18)
#1  ?? [0x20000002]
#2  ?? [0x10000008]
```

`0x118` is 280, the starting value of `x`. The two unnamed frames are the cartridge's start code and the BIOS.

| key | debugger command | |
|---|---|---|
| F9 | | stop a running program, go on from a stop |
| F10 | `next` | to the next line |
| Shift+F10 | `step` | into a call |
| Ctrl+F10 | `finish` | to the end of the function |

The keys work in the editor too. Breakpoints can be set and removed while the program runs; the IDE stops it for a moment to tell the debugger. On a line with no code, the debugger takes the next line that has some, and the output pane says so. Without any breakpoint, Run starts the program at full speed with no debugger. Chapter [15](15-the-debugger.md) is about the debugger.

## A project of several files

**+** beside *Files* lists the kinds of file there are: a source in each language of the page, a C header, a picture, a tile map ([chapter 20](20-tile-maps.md)), music, a recording, a text, and **Other**, whose name says what it is. The name may contain a folder, such as `src/square.c`. Folders come and go with the files in them, and **Rename** moves a file from one to another. If you type a whole name, the kind follows its ending, so `gfx/ship.png` and Enter is enough. The entries that end in **…** take a file of your computer instead: a picture, a sound, or a MIDI file, which becomes music.

The list shows the files in groups. The names of the folders play no part in it, and nothing on the disk changes:

| Group | What is in it |
|---|---|
| **Program** | sources and headers, also what the texture editor writes (`ship_regions.h`, in grey) |
| **Graphics** | pictures, their `.regions`, tile maps |
| **Sound** | `.tone`, recordings, MIDI files |
| **Data** | everything else: levels and tables of your own |
| **Project files** | `Makefile`, build scripts, a ROM definition in XML, texts |

The first three are there in an empty project too, each with a **+** of its own that offers only what belongs there, and for Program also **Other**. A click on a group's name folds it.

Take a project laid out like this:

```text
art/square.png
src/main.c          #include "square.h", #texture TEX_SQUARE "art/square.png"
src/square.c        defines draw_square()
src/square.h
```

Zipped and dropped on the page, or chosen with **Import…**, it becomes a project named after the zip. Its build log:

```text
v32cc -g -Wall src/main.c src/square.c -o obj/game.asm --rom-xml obj/game.xml --rom-xml-ext --no-build-scripts
v32as -g obj/game.asm -o obj/game.vbin --no-build-scripts
game.v32: 147 words of program, 1 texture, 0 sounds, 2 KB, in 0.2 s
```

Both `.c` files went to one v32cc, which links them. A `.c` file that another one `#include`s is left off the command line, because it is already part of that one.

A file dropped by itself (not a zip) is added to the current project under its own name.

> [!NOTE]
> The debugger knows source files by their name without the folder. Two files called `util.c` in different folders cannot be told apart in it.

## From nothing: a picture, a MIDI file, a program

A project need not begin with a template. **New…**, the name `ship`, *Begin with*: nothing. Then:

1. **+** beside **Graphics**. *Picture* is chosen already; type `gfx/ship` and press Enter. `gfx/ship.png` opens in the texture editor, 64 x 64 pixels: draw something ([chapter 13](13-textures.md)).
2. **+** beside **Sound**, *Music from a MIDI file…*, **Choose…**, and a `.mid` file of yours; here it is `CANYON.MID`, which came with Windows 3.1. It becomes `CANYON.tone` and opens in the music editor, where **Play** plays it. Dropping the `.mid` on the page, or **Import…**, does the same. Once the project has a `.tone` file, you are asked whether the tune goes into a new file or into that one, as one more song.
3. **+** beside **Program**, *C*, Enter. The first source is called `main.c`. Its text:

```c
#include "video.h"
#include "time.h"

#title "Ship"
#texture SHIP "gfx/ship.png"
#tone tunes "CANYON.tone"

void main( void )
{
    define_region_topleft( 0, 0, 63, 63 );     // region 0 of texture 0
    synth_play( tunes_main );

    while( 1 )
    {
        clear_screen( color_blue );
        select_texture( SHIP );
        select_region( 0 );
        draw_region_at( 288, 148 );
        synth_update();
        end_frame();
    }
}
```

A song that comes from MIDI is called `main`; `#tone tunes` makes that `tunes_main`. **Run**:

```text
v32cc -g -Wall main.c -o obj/ship.asm --rom-xml obj/ship.xml --rom-xml-ext --no-build-scripts
v32as -g obj/ship.asm -o obj/ship.vbin --no-build-scripts
ship.v32: 10702 words of program, 1 texture, 9 sounds, 82 KB, in 0.3 s
```

## On your own computer: v32emu --ide

The desktop program has the same IDE inside, for work on files of your own with git and other editors beside it. No web server and no network are needed. After `make && make web ide && make install`, or with a release package:

```console
$ mkdir game && cd game && git init -q
$ cp ../v32ref/v32cc/examples/hello/hello.c main.c
$ git add . && git commit -qm "hello"
$ v32emu --ide .
The IDE is at http://127.0.0.1:23232/#key=...
```

The browser opens with the project `game`: the folder itself, not a copy. It works the same in Chrome, Firefox and Safari, which cannot all open a folder by themselves.

1. **Run**. The program starts in the page.
2. Leave v32emu running, and change the file in a second terminal. Within a second the editor shows red:

   ```console
   $ sed -i.bak 's/color_blue/color_red/' main.c && rm main.c.bak
   ```

3. Change the text `HELLO, WORLD` in the IDE. It is saved as you type, and `git diff` shows both changes.
4. **Run in window**, or Ctrl+Shift+Enter. The cartridge starts in v32emu's own window, with the controllers, memory cards and menu of [chapter 3](03-using-the-desktop-program.md). There Ctrl+2 doubles its size and Ctrl+F is full screen and back. Change something and press it again: the new cartridge goes into the same window. With breakpoints set in the editor, the debugger is there from the start and stops at them.
5. Set a breakpoint on the `print_at` line. It holds for **Run**, in the page. In the window F9 opens the debugger, where `break` sets one ([chapter 15](15-the-debugger.md)).
6. Ctrl+C in the terminal ends it. The next `v32emu --ide`, without a folder, opens the project used last.

If you and another program change the same file at the same time, the IDE asks which one to keep. **Open folder…** adds more folders; new projects get theirs in `~/.local/v32emu/projects/`. The menu of the window has the IDE as well: **The IDE, in the browser**. The options are in [docs/IDE.md](../docs/IDE.md#on-your-own-computer-v32emu---ide).

## How the IDE decides what a project is

There is no project setting for the language. At each build, `build()` in `ide/build.js` looks at the file names. Files under a top folder `obj/` are ignored.

**Which file is the main one.** Several rules below need to rank files. A file's rank is, by its name without folder and extension, ignoring case:

| rank | the file is called |
|---|---|
| 0 | like the `<binary>` of the ROM definition, when the project has one |
| 1 | `main` |
| 2 | like the project |
| 3 | anything else |

A ROM definition is any `.xml` file containing `<rom-definition`. With several, the one named like the project is used, else the first in alphabetical order.

**Which language.** The first rule that applies:

| # | condition | language |
|---|---|---|
| 1 | there is a `.cs` file | C# |
| 2 | there is a `.cpp`, `.cc` or `.cxx` file, and no `.c` file ranks ahead of all of them | C++ |
| 3 | there is a `.bas` file | BASIC |
| 4 | there is a `.c` file | C |
| 5 | there is a `.lua`, `.p8` or `.tic` file | Lua (also PICO-8 and TIC-80) |
| 6 | otherwise, there is a `.asm` file | assembly |
| 7 | otherwise | the build fails: nothing to build |

Rule 2 has a case worth knowing: with `main.c` and `helper.cpp`, the `.c` file ranks ahead (1 against 3), so this is a C project and `helper.cpp` is not compiled; a note in the log says so. With `game.cpp` and `helper.c`, it is a C++ project, and the log says that `helper.c` is only compiled where something includes it.

**Which files are compiled.**

| language | what is handed to the compiler | then |
|---|---|---|
| C# | all `.cs` files | v32csharp, v32cc, v32as |
| C++ | every `.cpp` file that no other file includes; `.c` files without a `main()` go through v32cc and are linked in | v32c++, v32cc, v32as |
| BASIC | the one `.bas` file that no other names in `'$INCLUDE`; of several, `main.bas` or the best-ranked | V32BASIC, v32cc, v32as |
| C | every `.c` file that no other `.c` file includes | v32cc, v32as |
| C, stock dialect | only the best-ranked `.c` file (the stock compiler takes one) | v32cc `--stock-mode`, v32as |
| C through v32c | every `.c` file that no other file includes | v32c, v32cc, v32as |
| Lua | the one program that no `.lua` names in `--#include`; of several, `main.lua` or the best-ranked | v32lua, v32as |
| assembly | the only `.asm` file, else `main.asm`, else the one with the program's name | v32as |

When BASIC or Lua has several candidates and none is `main` or named like the project or binary, the build stops and asks:

```text
which file is the program? Call it main.lua, or --#include the others (a.lua, b.lua)
```

Every `.tmx` map is converted before any of this, whatever the language: each layer becomes `obj/LAYER.vmap` and `obj/MAP/LAYER.vmap`, for sources that include the converter's output. `#tilemap` and its likes read the `.tmx` itself ([chapter 20](20-tile-maps.md)).

## Options

**Options…** shows the settings of the current project. Which fields appear depends on the language.

| field | effect |
|---|---|
| Project name | renaming moves the files to the new name |
| Compile C as the stock compiler does | `v32cc --stock-mode`, one source file and what it includes |
| Use the C library | `v32cc --hosted` |
| Compile C through v32c | old Unix C, with v32c++'s C library |
| Optimize with v32opt | no, `-O1`, `-O2`, `-O3` or `-Os`: `v32opt` between the compiler and `v32as` (for assembly: between `v32as`'s preprocessor and `v32as`) |
| More options for v32c, v32c++, V32BASIC, v32lua, v32csharp, v32cc, v32as, v32opt | added to that tool's command line; double quotes keep a word with spaces together |
| vi keys in the editor | the keys of the editor, for all projects in this browser ([chapter 12](12-editor-and-projects.md#vi-keys)) |
| Delete this project | removes it and its files; for an opened folder, only the list entry |

`-O2` and the like typed among the options of v32cc, v32csharp, v32c++, V32BASIC or v32lua turn the optimizer on as well, if the menu says no (unless the page fixes the level). With it, the compilers write their hints (`--emit-hints`), the output pane has a `v32opt` line, and breakpoints still work as far as the lines still exist.

A page can show only some of these fields, set them beforehand or fix them; a fixed one is greyed ([chapter 21](21-configuring-the-ide.md#data-options-data-defaults-data-fixed)).

The two boxes for the stock dialect and v32c start ticked when the build files call for them (next section). **Save** stores such a box only if you changed it; otherwise the build files keep deciding.

## What is read from build files

The IDE does not run `make`, `Make.sh` or `Make.bat`: there is no shell and there are no processes in a browser. It reads a few facts from them. A file counts as a build file when its name starts with `make` or `build`, or ends in `.bat`, `.cmd`, `.sh` or `.mk`, and it is not a source file of another kind.

| fact | how it is recognised | effect |
|---|---|---|
| written for the stock compiler | a line that runs `compile ... .c`, in a file that never says `v32cc` | stock dialect |
| goes through v32c | the word `v32c`, `v32c++` or `v32cxx` outside comment lines | C is compiled through v32c |
| header folders | `-I FOLDER` (without `..`) naming a folder of the project | `-I` for v32cc and v32c++ |
| what a converted file is made from | a command with a picture or sound and `-o` whose output ends in `.vtex` or `.vsnd`, or that is a `...2vircon` or similar converter | used to find textures and sounds |
| where a map's layers go | such a command with a `.tmx` file (`tiled2vircon level.tmx -o obj/level`) | the layers are also made in that folder |

For the last one, variables set in the same file are substituted (`set X=`, `X=`, `X ?=`, `export X=`), `\` continues a line, and `&&`, `||`, `;` separate commands. This line in a `Make.bat` tells the IDE that the definition's `obj\ship_all.vtex` is made from `art\ship\all.png`:

```text
png2vircon art\ship\all.png -o obj\ship_all.vtex
```

For C++ projects, folders called `inc`, `include` and `src` are searched for headers even without any `-I`.

## Textures, sounds and the ROM definition

A cartridge's title, textures and sounds are named in one of two places.

1. **In the source**: `#title`, `#texture` and `#sound` in C, C++ and C#; `--#title`, `--#texture`, `--#sound` in Lua; `'$TITLE`, `TEXTURE("...")` and `SOUNDFILE("...")` in BASIC; `%title`, `%texture`, `%sound` in assembly. The compiler or assembler writes the XML, as it does natively.
2. **A ROM definition** in the project, the XML file that `packrom` reads. It is then used in place of what the compiler writes.

Natively you would first run `png2vircon` and `wav2vircon`. In the IDE the definition may name either the converted file (`.vtex`, `.vsnd`) or the original, and the IDE converts. For each path it looks, in order, for:

1. the path as written, then the same path with each picture or sound extension;
2. the source named by a conversion line of a build file;
3. a file with the same name in another folder, preferring the one whose folder names match best (if several match equally, the first is taken and a warning names them all);
4. for `kenney_all`, a single file such as `graphics/kenney/all.png`.

Textures are at most 1024 x 1024 pixels, a title at most 63 characters, and a BIOS has exactly one texture and one sound. A file that is not found gives an error that names it and says that no build file explains where it comes from.

The texture, tile map, music and sound editors open when you click a `.png`, `.tmx`, `.tone` or sound file. Chapters [13](13-textures.md), [20](20-tile-maps.md) and [14](14-sound.md) are about them. **Wide** puts the emulator away to give them room, and the borders between the panes, inside the editors too, can be dragged; a double-click gives the usual size back.

## Open folder, Import and Export

**Export** downloads the project as `NAME.zip`, uncompressed. **Import…** takes files or zips; a single folder wrapping the whole zip is removed. Dropping a folder on the page makes a project of a copy of it.

**Open folder…** works on a directory of your disk in place: files are read from it and saved into it. Before each build the IDE reads again what has changed, so you can edit in vim in one window and press Run in the other. This needs the File System Access interface, which Chromium browsers have (Chrome, Edge) and Firefox and Safari do not. There the button reads **Import folder…** and makes a copy, which stays in the browser until you export it. The browser asks for permission to the folder again on each visit.

Left out when reading a folder:

| | Open folder | dropped folder, Import folder |
|---|---|---|
| names beginning with `.`; folders `obj`, `bin`, `build`, `node_modules` | yes | yes |
| names ending in `~` | yes | dropped folder only |
| cartridges, archives, executables, object files, videos, `.pdf`, `.psd`, `.memc` | yes | no |
| files over 64 MB | yes | no |

Every other file is read, whatever its extension, because a program may be built from it: a level file `level1.lev` that an `#embed` names, for instance. A file of an unknown extension that looks like UTF-8 text opens in the editor.

The automated test of the IDE exercises Open folder with the browser's private file system standing in for a disk folder, and Import folder with the interface removed. The real folder dialog was not tried for this chapter. Users report that the IDE works on Windows, and on macOS in Safari and Chrome; its author has tried Chromium and Firefox on Linux.

## Storage and its limits

To clear out projects you are done with, press **Projects…**: it lists them all, says which came from the tutorials and whether you changed them, and deletes those you tick. One at a time goes in **Options…** too.

Without an opened folder, projects live in **IndexedDB**, a key-value database that the browser keeps on the visitor's disk, inside the browser profile. What separates one site's data from another's is the **origin**: scheme, host and port of the page's address. Compare it with a Unix user's home directory that other users cannot read, with this difference: there are no permissions finer than that. Every page of one origin can open every database of the origin.

Within an origin, the IDE keeps a list of projects per folder of pages, so `/lab3/` and `/lab4/` show different lists. That is for order, not protection.

| what happens | consequence |
|---|---|
| "clear site data", or removing the browser profile | the projects are gone |
| private window | some browsers refuse storage (the IDE says so), others delete it when the window closes |
| another computer, another browser, another address for the same server | an empty list |
| disk pressure | a browser may evict a site's storage; the IDE does not ask for persistent storage |
| quota | set by the browser, usually a fraction of the disk; a failed write shows `could not save` in the header |

Export what matters, or work in a folder.

> [!WARNING]
> On a server where students publish their own pages under one host name (`https://lab.example/~ann/` and `/~bob/` are one origin), a script in one student's page can read the projects that a visitor made in another's.

## A page for an assignment

A page can start the IDE with files already in place:

```html
<!DOCTYPE html>
<meta charset="utf-8">
<title>Lab 3</title>
<body style="margin:0">
<div data-v32ide data-project="lab3" data-files="main.c,square.h,square.c,square.png"></div>
<script src="/v32emu/ide.js"></script>
```

The listed files are fetched from beside this page and copied into the visitor's browser the first time. From then on the visitor's copy opens, so changing the files on the server does not change what a returning student sees. Deleting the project (in Options) and reloading starts over; a new project name in `data-project` has the same effect for everyone.

| attribute | meaning |
|---|---|
| `data-project`, `data-files` | the project to begin with |
| `data-stock` | compile that project in the stock dialect |
| `data-storage="NAME"` | pages with the same name share a project list |
| `data-features` | the emulator's controls, as in [docs/WEB.md](../docs/WEB.md); default `-open,-reload` |
| `data-bios`, `data-fixed-rng`, `data-lang` | BIOS file, repeatable random numbers, language of the page |

`data-files` needs a server: a page opened from disk may not read the files beside it. A page may instead define `window.v32files["main.c"]` with the file in base64 in a script before `ide.js`, which the IDE looks at first.

Other attributes leave out languages, buttons and editors, fix compiler options and lock given files: chapter [21](21-configuring-the-ide.md), with complete pages.

To collect the work, have students use **Export** and submit the zip.

## Try it

1. Build with `make ide`, serve `build/web`, open `ide.html` and press Run. The output shows two command lines and a size; a movable "Hello!" appears.
2. In the `hello` project add a file `extra.lua` with any text. Run. It is still built as C: rule 4 comes before rule 5.
3. Add `twice.cpp` containing `int twice(int x) { return 2 * x; }`. Run. The log still shows `v32cc` on `main.c` only, because `main.c` ranks ahead. Rename `main.c` to `start.c`: now the log begins with a note that `start.c` is not built, since it has a `main()` of its own, and v32c++ fails with `no 'main' function found in twice.cpp`.
4. Make a project from the assembly template, set a breakpoint on the `WAIT` line, run, and type `print R1` in the debugger. The value is the letter's x position, `0x0000013C` (316) before any key is pressed.
5. Export a project, delete it in Options, and import the zip. It comes back under the zip's name, without its breakpoints: those are not part of the files.

Previous: [Inside the emulator page](09-inside-the-page.md) · Up: [Contents](README.md) · Next: [Inside the IDE: tools in a worker](11-inside-the-ide.md)
