**English** | [Español](BUILD.es.md) | [Français](BUILD.fr.md)

# What v32emu is made of, and what building it needs

Every part that is not written in this repository, where it comes from, and which command needs it. How to build is in the [README](../README.md#build) and, step by step, in the tutorial: chapters
[2](../tutorial/02-building.md) (desktop), [6](../tutorial/06-emscripten.md) and [7](../tutorial/07-building-for-the-web.md) (web), [10](../tutorial/10-the-ide.md) (IDE).

## At a glance

| command | makes | needs, besides a shell, `make` and `python3` |
|---|---|---|
| `make headless` | `v32emu-headless` | a C compiler, v32sim |
| `make` | that and `v32emu` | also SDL3 and pkg-config |
| `make web-headless` | `v32emu-headless.js` for Node | Emscripten, v32sim |
| `make web` | the emulator's pages | also SDL3 built for the web |
| `make ide` | the IDE's pages | also the source trees of the languages that go in (`LANGS=`), and v32opt unless `V32OPT=` |
| `make ide FFMPEG_WEB=... MEDIACONV=...` | also `media.js`: rare picture and sound files | FFmpeg built for the web, MEDIAtoVIRCON |
| `make install`, `make sysinstall` | copies | what `make` has made, v32sim (for its StubBios) |
| `tools/editor.sh` | `ide/editor.js`, which is in the repository already | Node with npm, and the network |

`python3` is not needed for `make` and `make headless`. Nothing is downloaded by the Makefile.

## Tools

| | version | for | get it |
|---|---|---|---|
| a C compiler: gcc or clang | with `--std=gnu18` | the desktop program | the system |
| GNU make (`gmake` on BSD) | 3.81 or later | everything | the system |
| pkg-config | any | finding SDL3 | the system |
| CMake | what SDL asks for | only to build SDL3 yourself | the system |
| Python | 3.8 or later, standard library only | putting pages together, `v32page.py`, checks | the system |
| Emscripten (emcc, with its own clang, musl and binaryen) | 4.0 or later; tried: 4.0.9. Ubuntu's 3.1.6 is too old | `make web`, `make ide` | [emsdk](https://emscripten.org/docs/getting_started/downloads.html) |
| Node.js | 18 or later | running `v32emu-headless.js`, the tests of the IDE's builder, `tools/editor.sh` | emsdk brings one |
| zip | any | `make archive` | the system |

## Libraries

| | version tried | license | where it ends up | in this repository? |
|---|---|---|---|---|
| [SDL3](https://libsdl.org) | 3.4.22; 3.2 has what is used | zlib | `v32emu` (window, drawing, sound, controllers, files, the small font); the pages, as a static library made by `tools/sdl3-web.sh` | no |
| v32sim's `core/`, `devices/`, `src/`: the console, the v32io and v32dev devices, the debugger, V32TRACE, save states | 20261224 or later | BSD 3-clause | everything | no: beside it, or as the submodule `v32sim/` |
| in it: sinf, cosf, logf, powf of Arm's [optimized-routines](https://github.com/ARM-software/optimized-routines) | v24.05 | MIT | everything | in v32sim, `core/math/` |
| in it: acosf, atan2f, atanf of Sun's fdlibm, NetBSD's copy | | Sun's permissive license | everything | in v32sim, `core/math/` |
| in it: StubBios, with the texture and sound of Vircon32's StandardBios | | BSD 3-clause (Carra) | the pages; beside an installed `v32emu` | in v32sim, `bios/` |
| [CodeMirror 6](https://codemirror.net) and its parser Lezer | see below | MIT | the IDE: the text editor | yes, bundled: `ide/editor.js`. `ide/editor.mjs` is what we wrote around it |
| [dr_libs](https://github.com/mackron/dr_libs): dr_wav, dr_mp3, dr_flac | dr_wav 0.14.7 | public domain or MIT-0 | the IDE: reading sound files | yes: `ide/audio/` |
| [stb_vorbis](https://github.com/nothings/stb) | 1.25 | public domain or MIT | the IDE: Ogg Vorbis | yes: `ide/audio/` |
| [FFmpeg](https://ffmpeg.org) (libavformat, libavcodec, libswscale, libswresample, libavutil), cut down by `tools/ffmpeg-web.sh` | 7.1.1 | LGPL 2.1 or later | only `media.js`, a file of its own that the IDE loads when it needs it | no |

The desktop program links with SDL3, libm and the C library, and with nothing else. SDL3 itself finds X11, Wayland, PipeWire, PulseAudio and others when it starts. **readline, flex and bison**, which v32sim's own program is built
with, are not needed here: v32sim carries the generated parsers, and the libraries for v32emu leave readline out.

What goes with the pages: whoever passes on `media.js` also says where FFmpeg's source is (the file begins with that). The notices of the others stand at the top of `embed.js` and `ide.js`.

### What is in `ide/editor.js`

`tools/editor.sh` fetches these from npm and bundles them; only somebody who changes `ide/editor.mjs` needs to run it.

| package | asked for |
|---|---|
| `@codemirror/state`, `view`, `commands`, `language`, `autocomplete`, `search`, `lint` | 6 |
| `@codemirror/lang-cpp` (C and C++) | 6 |
| `@codemirror/legacy-modes` (Lua and C#) | 6 |
| `@lezer/highlight`, and with it `@lezer/common`, `lr`, `cpp` | 1 |
| `style-mod`, `w3c-keyname`, `crelt`, `@marijn/find-cluster-break` | come along |
| `esbuild`, the bundler | not part of the result |

Assembly and BASIC are colored by small tokenizers in `editor.mjs`. The other editors (textures, tile maps, music, sounds) use no library.

## The v32 tools in the IDE

Their sources are compiled to WebAssembly by `make ide`, those of the languages in `LANGS`. The trees stand beside v32emu, or are named: `V32CC=DIR` and so on. Take 20261224 or later of each.

| tree | what is used | must be built before? |
|---|---|---|
| `V32CC` v32cc (C, C++, C#, BASIC) | the compiler; its headers and the C library, compiled by the native v32cc | yes, natively |
| `V32AS` v32as (every IDE) | the assembler, and its includes | only for v32cc's library: that needs the native v32as |
| `V32LUA` v32lua | the compiler and `lib/`; `v32synth.c`, for sound in **every** IDE; its API document, for completion | no, but its generated parser must be there (`src/parser.c`, `src/lexer.c`: `make` in it once) |
| `V32CS` v32cs | the compiler and `lib/v32cs/` | no |
| `V32CXX` v32c++ and v32c | the compiler, `v32/` and `libc/` | the same |
| `V32BASIC` | the compiler and `lib/V32BASIC/` | no |
| `V32OPT` v32opt | the optimizer | no |
| `MEDIACONV` MEDIAtoVIRCON | the converter, only for `media.js` | no |

For the console's headers v32cc's tree has those of Vircon32's DevTools (Copyright 2021-2024 Carra, BSD 3-clause).

## Only for the tests

| | for |
|---|---|
| Python packages [Playwright](https://playwright.dev/python/) with its Chromium, Pillow | `tests/*_page.py` |
| Python package Selenium, Firefox, geckodriver | `tests/ide_firefox.py` |
| Python package NumPy | `tests/wave_page.py` |
| Python package python-xlib; Xvfb; ImageMagick's `import` | `tests/menu/menu.py` |
| Vircon32's DevTools (`compile`, `assemble`, `packrom`, `wav2vircon`), or v32cc and v32as in their place | building test cartridges |
| v32sim's `tools/oracle/`: the stock ConsoleLogic, compiled as a reference | `make test` |

## What each file you hand out contains

| file | v32emu's own | from others |
|---|---|---|
| `v32emu` | `host/` | v32sim's libraries; SDL3 (linked, or inside if it was static) |
| `v32emu-headless` | `host/headless.c` | v32sim's libraries |
| `embed.js`, `v32emu.html` | `host/`, `web/`, `lang/` | v32sim's libraries, SDL3, StubBios, Emscripten's runtime (MIT) and its C library musl (MIT) |
| `ide.js` | `ide/`, `lang/` | CodeMirror, dr_libs, stb_vorbis, the v32 tools with their libraries, V32SYNTH, Emscripten's runtime and musl |
| `v32ide.html` | | `embed.js`, `ide.js`, and `media.js` if it was built |
| `media.js` | | MEDIAtoVIRCON, FFmpeg |
