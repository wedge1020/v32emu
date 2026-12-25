**English** | [Español](07-building-for-the-web.es.md) | [Français](07-building-for-the-web.fr.md)

# 7. Building v32emu for the web

`make web` turns the C of v32emu and of v32sim's console into files that a plain web server can hand out. This chapter goes through it step by step: SDL3 for the web, v32sim's libraries, the objects, the linked emulator, what is glued around it to make `embed.js`, the pages, and the Node program that tests it all. Then how one source serves desktop and browser, how to check a build, what is rebuilt when, and how to change something and see it.

It uses the tools of [chapter 6](06-emscripten.md), and takes for granted the native build of [chapter 2](02-building.md). Commands were run on Linux with Emscripten 4.0.9 and SDL 3.4.22, from the v32emu directory, with v32sim beside it in `../v32sim`.

## Contents

- [What comes out](#what-comes-out)
- [Before you start](#before-you-start)
- [Step 1: SDL3 for the web](#step-1-sdl3-for-the-web)
- [Step 2: make web](#step-2-make-web)
  - [v32sim's libraries](#v32sims-libraries)
  - [The host objects](#the-host-objects)
  - [single.js](#singlejs)
  - [embed.js](#embedjs)
  - [index.html and v32emu.html](#indexhtml-and-v32emuhtml)
  - [The headless program for Node](#the-headless-program-for-node)
- [One source, desktop and web](#one-source-desktop-and-web)
- [Checking the result](#checking-the-result)
  - [Under Node](#under-node)
  - [In a browser](#in-a-browser)
  - [When the screen is black](#when-the-screen-is-black)
- [What is rebuilt when](#what-is-rebuilt-when)
- [Changing something and seeing it](#changing-something-and-seeing-it)
- [Try it](#try-it)

## What comes out

```mermaid
flowchart LR
    core["../v32sim<br/>core, devices, src"] -->|"emcc, emar"| libs["build/web/lib/*.a"]
    host["host/*.c"] -->|emcc| objs["build/web/*.o"]
    sdl["SDL3 source"] -->|"tools/sdl3-web.sh"| sdlA["libSDL3.a (wasm)"]
    libs --> single["single.js"]
    objs --> single
    sdlA --> single
    single -->|"web/embed.sh"| embed["embed.js"]
    css["page.css, page.js,<br/>StubBios, lang/"] --> embed
    idx["web/index.html"] -->|cp| index["index.html"]
    embed -->|"tools/v32page.py"| one["v32emu.html"]
    libs --> head["v32emu-headless.js<br/>+ .wasm"]
    objs --> head
```

In `build/web/`, with approximate sizes (the translations in `embed.js` grow as texts are added):

| File | Size | What it is | Deploy it? |
|---|---|---|---|
| `embed.js` | 2.7 MB (1.2 MB gzipped) | the whole emulator with its page controls and StubBios | yes |
| `index.html` | 503 bytes | a page that loads `embed.js` | yes |
| `v32emu.html` | 2.7 MB | that page with `embed.js` inside; works from disk | for handing out |
| `v32emu-headless.js`, `.wasm` | 79 KB, 464 KB | the test program, for Node | no |
| `single.js` | 2.1 MB | the linked emulator, an intermediate | no |
| `*.o`, `lib/` | | objects and libraries | no |

[Chapter 8](08-deploying.md) puts the first two on a server.

## Before you start

| Need | Check |
|---|---|
| Emscripten 4.0 or later | `emcc --version` |
| the SDL3 **source** (an SDL release or checkout) | it holds `CMakeLists.txt` |
| CMake | `cmake --version` |
| a v32sim source tree, 20261224 or later | `../v32sim/core` exists, or a submodule `v32sim/`, or `V32SIM=DIR` |
| Python 3 and a POSIX shell | for `embed.sh` and the tools |

No native SDL3 is needed for the web build.

The Makefile takes `emcc` from the variable `EMCC` (default: `emcc` on the `PATH`) and derives `emar` from it. A distribution's old `/usr/bin/emcc` is the usual surprise ([chapter 6](06-emscripten.md#the-distributions-package)); `make web EMCC=/path/to/emsdk/upstream/emscripten/emcc` settles it.

## Step 1: SDL3 for the web

The SDL3 your system has is native code. The link needs one compiled to WebAssembly, as a static library, once:

```sh
tools/sdl3-web.sh ~/src/SDL3 ~/sdl3-web        # SDL source, install prefix
```

Or let it fetch SDL's source itself: `make sdl3-web` runs the same script into `~/sdl3-web`, which is where `make web` looks when `SDL3_WEB` is not given.

At its heart the script is four commands:

```sh
B=$(mktemp -d); trap 'rm -rf "$B"' EXIT
emcmake cmake -S "$1" -B "$B" -DCMAKE_BUILD_TYPE=Release -DSDL_SHARED=OFF -DSDL_STATIC=ON -DSDL_TEST_LIBRARY=OFF -DCMAKE_INSTALL_PREFIX="$2"
cmake --build "$B" --target install --parallel
```

`emcmake` points CMake at Emscripten's toolchain file, SDL's configuration detects the target `Emscripten` and chooses its browser back ends (canvas and WebGL for video, WebAudio, DOM events, the Gamepad API), and the result is installed under the prefix: `include/SDL3/` and `lib/libSDL3.a`, about 2 MB. Here it compiled 211 files in a little over a minute on two cores. `emcmake` must be on the `PATH` for this step, whatever `EMCC` says.

Emscripten also offers ready-made "ports" of some libraries (`-sUSE_SDL=2`); v32emu does not use them.

## Step 2: make web

```sh
make web SDL3_WEB=~/sdl3-web                  # add V32SIM=DIR if v32sim is elsewhere
```

`web` asks for `index.html`, `embed.js`, `v32emu.html` and `web-headless`, and make works out the rest. Without `SDL3_WEB` the first object fails with `fatal error: 'SDL3/SDL.h' file not found`.

### v32sim's libraries

The console is not copied into v32emu. The Makefile calls v32sim's own makefile and tells it which compiler to use and where to put the result:

```makefile
$(W)/$(CORE): FORCE
	@$(MAKE) --no-print-directory -s -C $(V32SIM) core CC="$(EMCC)" AR="$(EMAR)" OPT="$(OPT)" CORE_CFLAGS="-mno-nontrapping-fptoint -msimd128" LIBDIR=$(CURDIR)/$(W)/lib
```

It is silent (`-s`) and makes three archives in `build/web/lib/`:

| Archive | From | Holds |
|---|---|---|
| `libv32core.a` | `core/` | CPU, GPU, SPU, memory, the console API (`v32core.h`) |
| `libv32devices.a` | `devices/` | v32io's keyboard and mouse, v32dev's storage and serial |
| `libv32debug.a` | `src/` | v32sim's debugger, without what makes it a terminal program |

The `FORCE` prerequisite means the sub-make is asked every time; it knows which of its files changed. Make then compares the archive's time stamp, so nothing is relinked when nothing was rebuilt. The native build does the same with `CC` into `build/native/lib/`, and the two do not disturb each other. (v32sim writes its generated scanners and headers into its own `obj/`.)

### The host objects

`host/*.c` becomes `build/web/*.o`:

```text
emcc --std=gnu18 -O2 -funsigned-char -ffp-contract=off -fwrapv -fno-strict-aliasing
     -mno-nontrapping-fptoint -msimd128 -Wall -Wno-pointer-sign
     -I../v32sim/inc -I../v32sim/core -I$HOME/sdl3-web/include -c host/main.c -o build/web/main.o
```

(one line in the real output). The flags are [chapter 6](06-emscripten.md#code-generation)'s. `main.o`, `panel.o`, `console.o` and `trace.o` get SDL's headers; `headless.o`, `devices.o` and `lang.o` do not, which keeps SDL out of the headless program.

### single.js

The link. It is one command, broken up here:

```text
emcc -O2 -mno-nontrapping-fptoint -msimd128
     -sALLOW_MEMORY_GROWTH -sMAXIMUM_MEMORY=4GB -sINITIAL_MEMORY=64MB -sSTACK_SIZE=1MB
     -sENVIRONMENT=web -lidbfs.js -sFORCE_FILESYSTEM
     -sEXPORTED_RUNTIME_METHODS=FS,IDBFS,ccall,HEAPU8,addRunDependency,removeRunDependency
     -sEXPORTED_FUNCTIONS=_main,_malloc,_free
     -sSINGLE_FILE -o build/web/single.js
     build/web/main.o build/web/devices.o build/web/panel.o build/web/console.o
     build/web/trace.o build/web/lang.o
     build/web/lib/libv32debug.a build/web/lib/libv32devices.a build/web/lib/libv32core.a
     $HOME/sdl3-web/lib/libSDL3.a
```

The order of the archives is that of a traditional linker: users before providers. Each flag is explained in [chapter 6](06-emscripten.md#the-flags-v32emu-uses). The result is JavaScript with the WebAssembly inside it as a base64 string. You can see the string:

```sh
grep -o 'base64Decode("AGFzbQ' build/web/single.js      # "AGFzbQ" is "\0asm" in base64
```

### embed.js

[web/embed.sh](../web/embed.sh) is a `cat` with a few `printf`s, and its output is piped through one filter:

| Order | Part | Made from | About |
|---|---|---|---|
| 1 | a licence comment: v32emu, SDL, the Arm and Sun math functions, the StandardBios material | here-document | 0.4 KB |
| 2 | ``const V32EMU_CSS = `...`;`` | `web/page.css` | 4 KB |
| 3 | `const V32EMU_BIOS = '...';` | `gzip` and `base64` of v32sim's `bios/StubBios.v32` | 0.6 MB |
| 4 | `V32LANG` and its tables | `tools/lang.py js page` from `lang/` | 10 KB |
| 5 | the page's controls | `web/page.js` | 33 KB |
| 6 | the emulator | `single.js` | 2.1 MB |

The filter, `tools/lang.py ascii`, replaces every non-ASCII character with a `\uXXXX` escape, so that `Español` comes out right even in a page that does not declare its character set.

The order matters because these are classic scripts, run top to bottom ([chapter 5](05-the-browser-as-a-platform.md#loading-scripts-and-scope)). page.js uses `V32EMU_CSS`, `V32EMU_BIOS` and `V32LANG`, so they come first. It also comes **before** the emulator: the glue looks for an existing global `Module` when it starts, and page.js has by then built one with the canvas, the `preRun` steps and `onRuntimeInitialized`.

The BIOS is inside because a page opened from disk may not fetch it, and so that one file is enough to play. It is compressed, and page.js unpacks it with the browser's `DecompressionStream`.

### index.html and v32emu.html

`index.html` is copied from [web/index.html](../web/index.html):

```html
<div data-v32emu data-whole data-options data-storage=""><p ...>Loading the emulator…</p></div>
<script src="embed.js"></script>
```

The paragraph is what shows until the script replaces it. `data-options` lets the address set attributes (`index.html?cart=game.v32`); [docs/WEB.md](../docs/WEB.md) lists them all.

`v32emu.html` is written by [tools/v32page.py](../tools/v32page.py), the same program you use to make a page for a cartridge:

```sh
python3 -I tools/v32page.py --embed build/web/embed.js -o build/web/v32emu.html
```

With no cartridge it emits a page with `embed.js` inline in a `<script>`, escaping any `</script` inside it, which would otherwise end the element early.

### The headless program for Node

`web-headless` links `headless.o`, `devices.o`, `lang.o` and the three libraries, without SDL:

```text
emcc ... -sNODERAWFS -sENVIRONMENT=node -sEXIT_RUNTIME --pre-js web/node.js
     -o build/web/v32emu-headless.js ...
```

It is the program of [chapter 4](04-headless-and-tests.md) under another compiler. `NODERAWFS` gives it the real file system, `EXIT_RUNTIME` makes it end like a command, and `web/node.js` passes the `V32...` environment variables through. `make web-headless` alone builds it and needs no SDL at all.

## One source, desktop and web

There is no web fork of the emulator. SDL covers video, sound, input and the main loop (the callbacks of [chapter 6](06-emscripten.md#the-main-loop-is-a-callback)), and `#ifdef __EMSCRIPTEN__` marks the rest. In [host/main.c](../host/main.c):

| Where | Desktop | Web |
|---|---|---|
| includes | `EMSCRIPTEN_KEEPALIVE` defined as nothing | `<emscripten.h>` |
| `captured()` | SDL knows if the mouse is taken | also asks `document.pointerLockElement`: Esc releases it without telling SDL |
| `choose_card()` | `files.c`: `cards/` in the user's folder | `own_card()`: `/cards/`, which the page keeps in IndexedDB |
| the menu, save states, settings (`menu.c`, `files.c`) | built in | not compiled: the page has its own controls |
| the view's height, `size_window()` | room for the debugger console under the picture; the window is resized | the page has the console; no window to resize |
| `hear()`, `debug_line()`, `v32web_debug_text()` | debugger output drawn in the window | collected, and fetched by the page |
| `choose_language()` | `--lang`, `$V32EMU_LANG`, the system's locale | the page calls `v32web_language` |
| `SDL_AppInit` | reads the BIOS and the cartridge named on the command line | sets SDL to take keys from the canvas only; files arrive from the page |
| key handling in `SDL_AppEvent` | keys go to the drawn console; Esc opens the menu | the page's input line takes them; no quitting |

In v32sim, `devices/hostio.c` has stubs for the web where the desktop uses standard input and TCP sockets.

The other direction, page to C, is the block of `EMSCRIPTEN_KEEPALIVE` functions named `v32web_*`: insert a ROM, press a button, run a command key, ask for the frame count. They compile natively too and are unused there, so the compiler checks them on every desktop build.

Keeping the differences small is what makes testing possible: a bug in the console reproduces natively, under `gdb`.

## Checking the result

### Under Node

The headless program runs a cartridge and writes what you ask for. Take any cartridge of yours as `game.v32` and compare with the native build (`make headless`):

```sh
B=../v32sim/bios/StubBios.v32
opts="-B $B --max-frames=600 --fixed-rng"
./build/native/v32emu-headless $opts --screenshot-at=300 --screenshot-file=native-%05d.png --dump=native.dump game.v32
node build/web/v32emu-headless.js $opts --screenshot-at=300 --screenshot-file=wasm-%05d.png --dump=wasm.dump game.v32
cmp native.dump wasm.dump && cmp native-00300.png wasm-00300.png && echo identical
```

```text
[screenshot] frame 300: wrote native-00300.png
[screenshot] frame 300: wrote wasm-00300.png
identical
```

`--fixed-rng` fixes the random numbers and the clock; without it two runs may differ for good reasons. The full comparison is `make test ... WEB=1` ([chapter 4](04-headless-and-tests.md)).

### In a browser

```sh
cd build/web && python3 -m http.server 8000 --bind 127.0.0.1
```

Open `http://127.0.0.1:8000/`. You should see **Open a cartridge (.v32)** and a row of buttons. Open the console (F12) before you do anything else. In the Chromium used here these lines are normal:

- a 404 for `favicon.ico` (there is none),
- `The ScriptProcessorNode is deprecated` (SDL's audio),
- on some machines, warnings from the graphics driver about WebGL.

For a page made for one cartridge, put `game.v32` and `embed.js` in one folder and:

```sh
python3 -I tools/v32page.py DIR/game.v32 --server . -o DIR/game.html
```

`--server .` writes `<script src="./embed.js">`. Served over HTTP the cartridge starts; the server's log shows `game.html`, `embed.js`, `game.v32`.

### When the screen is black

Type at the console prompt:

```js
Module.ccall('v32web_frames', 'number', [], [])
```

Run it twice, a second apart. It is the number of frames the console has run.

| What you find | Look at |
|---|---|
| `Module is not defined` | the script never ran: Network tab, is `embed.js` a 404? wrong `src`? |
| `Loading the emulator…` stays | the first red line in the console. A very old browser rejects the module (WebAssembly, SIMD) |
| `Could not load game.v32. A page opened from disk...` | the page was opened as `file://`; serve it, or make a one-file page |
| `Could not load game.v32.` | the name in `data-cart` is relative to the page; check the server's log |
| `... is not a Vircon32 ROM.` | the server sent something else, such as an HTML error page with status 200 |
| `The emulator stopped: ...` | an abort, most often out of memory; rebuild with `-sASSERTIONS` to read more |
| frames rise by about 60 a second, picture black | the program draws nothing: open the debugger or the debug panel. This is the cartridge, not the web |
| frames do not rise | the tab is hidden, the console is paused, or the debugger has stopped it |
| picture, no sound | click in the page ([chapter 5](05-the-browser-as-a-platform.md#webaudio-and-the-autoplay-rule)); check **Mute** |
| old behaviour after a rebuild | the cache: reload with the tools open and **Disable cache** ticked |

If the same cartridge misbehaves in the native program too, debug it there ([chapter 15](15-the-debugger.md)).

## What is rebuilt when

| You change | make does |
|---|---|
| `web/page.js`, `web/page.css`, `lang/`, `tools/lang.py`, the BIOS | `embed.js` and `v32emu.html`; no compiling |
| one `host/*.c` | that object, then the links that use it |
| a `host/*.h`, a header of v32sim, or the `Makefile` | all host objects |
| a source file of v32sim | its library, then the links |
| `OPT`, `EMCC`, `SDL3_WEB` on the command line | **not noticed**: run `make clean` first |

The last row is the trap. Make compares files, not commands. After changing compiler or flags, the old objects in `build/web/` and in `build/web/lib/` look current. `make clean` removes `build/`, native and web.

A second `make web` with nothing changed prints nothing and takes a fraction of a second.

## Changing something and seeing it

**The colour of the page's accent.** In [web/page.css](../web/page.css) the first rule defines variables, among them `--mark: #ffd060;`. Change it to `#60d0ff` and:

```text
$ make web SDL3_WEB=~/sdl3-web
sh web/embed.sh build/web/single.js ../v32sim/bios/StubBios.v32 > build/web/embed.js
python3 -I tools/v32page.py --embed build/web/embed.js -o build/web/v32emu.html
wrote build/web/v32emu.html (2686 KB)
```

Reload the page: the **Open a cartridge** button is blue. For quick experiments with CSS, edit the rule live in the browser's Elements panel first.

**Something in the C.** In [host/main.c](../host/main.c), `SDL_AppIterate` draws the notice bar at the bottom of the picture. Its text colour is set just before the text:

```c
        SDL_SetRenderDrawColor(renderer, 255, 208, 96, 255);
```

Make it `96, 255, 144` and run make again. Now it compiles `main.c`, links `single.js` and remakes the two files that contain it; here that took about 12 seconds. Reload, open a cartridge, press **Fix random**: the notice is green. The same edit changes the desktop program at the next `make`.

While you work on page.js alone, you do not wait for the compiler at all. To step through it, use the Sources panel: it is near the middle of `embed.js`, after the long BIOS line and the language tables.

## Try it

1. Build with `make web`, then run `make web` again: the second run prints nothing. `touch web/page.js` and run it once more: only `embed.sh` and `v32page.py` run.
2. Run the Node comparison above with a cartridge of yours. You should read `identical`. Then give only one of the two runs `--host-math`: a cartridge that uses `sin` or `pow` may now differ.
3. Serve `build/web`, open the console and type `Module.ccall('v32web_frames','number',[],[])` twice. The second number is larger by about 60 per second. Switch to another tab for ten seconds and try again: it has hardly moved.
4. Copy `build/web/v32emu.html` somewhere else and open it from disk. It works alone. Do the same with `index.html` without `embed.js`: the loading text stays, and the console reports the missing file.
5. Do the colour change in `page.css`, rebuild, and see that `build/web/main.o` kept its time stamp.

Previous: [Emscripten, a C compiler for the browser](06-emscripten.md) · Up: [Contents](README.md) · Next: [Deploying it on a server](08-deploying.md)
