**English** | [Español](BUILD.es.md) | [Français](BUILD.fr.md)

# What v32emu is made of, and what building it needs

Every part that is not written in this repository, where it comes from, and which command needs it. How to build is in the [README](../README.md#build) and, step by step, in the tutorial: chapters
[2](../tutorial/02-building.md) (desktop), [6](../tutorial/06-emscripten.md) and [7](../tutorial/07-building-for-the-web.md) (web), [10](../tutorial/10-the-ide.md) (IDE).

## At a glance

| command | makes | needs, besides a shell, `make` and `python3` |
|---|---|---|
| `make headless` | `v32emu-headless` | a C compiler, v32sim |
| `make` | that and `v32emu` | also SDL3 and pkg-config |
| `make` for [Windows](#windows) | `v32emu.exe`, `v32emu-headless.exe` | MinGW-w64 with its `windres`, v32sim, SDL3 |
| `make test` | runs the short test | what `make headless` needs |
| `make dist` | a zip of the programs, as the releases have it | what `make` has made, zip |
| `make dist-web` | a zip of the web pages | what `make web ide` has made, zip |
| `make release-build` | [this system's package](#packages), from start to end | also CMake, curl, zip, unzip; Emscripten or the release's web zip for the IDE |
| `make dist-all` | [every package](#all-packages-at-once) this computer can make | Emscripten and Zig, and what `make release-build` needs |
| `make release-upload` | puts it into the release on GitHub | GitHub's `gh` |
| [CMake](#cmake) | `v32emu`, `v32emu-headless` | CMake 3.16, SDL3, v32sim |
| `make web-headless` | `v32emu-headless.js` for Node | Emscripten, v32sim |
| `make web` | the emulator's pages | also SDL3 built for the web: `make sdl3-web`, once |
| `make ide` | the IDE's pages | also the source trees of the languages that go in (`LANGS=`), and v32opt unless `V32OPT=` |
| `make ide V32REF=../v32ref` | also [the tutorials](#the-tutorials-in-the-ide), in `library/` | v32ref 20261226 or later |
| `make ide FFMPEG_WEB=... MEDIACONV=...` | also `media.js`: rare picture and sound files | FFmpeg built for the web, MEDIAtoVIRCON |
| `make install`, `make sysinstall` | copies | what `make` has made, v32sim (for its StubBios) |
| `tools/editor.sh` | `ide/editor.js` and `ide/vi.js`, which are in the repository already | Node with npm, and the network |
| `tools/fetch.sh` | clones of v32sim, the compilers and v32ref, side by side | git, and the network |

`python3` is not needed for `make` and `make headless`. The Makefile downloads SDL3's sources, for `make sdl3-web` and `make release-build`, and for `TARGET=linux-...` the packages of Ubuntu 22.04 that have the headers SDL3 needs.

## Tools

| | version | for | get it |
|---|---|---|---|
| a C compiler: gcc or clang | with `--std=gnu18` | the desktop program | the system |
| GNU make (`gmake` on BSD) | 3.81 or later | everything | the system |
| pkg-config | any | finding SDL3 | the system |
| CMake | what SDL asks for | only to build SDL3 yourself | the system |
| MinGW-w64: gcc or clang, `windres` | | the Windows programs | [MSYS2](https://www.msys2.org), or a cross-compiler |
| git | any | `tools/fetch.sh` | the system |
| Python | 3.8 or later, standard library only | putting pages together, `v32page.py`, checks | the system |
| Emscripten (emcc, with its own clang, musl and binaryen) | 4.0 or later; tried: 4.0.9. Ubuntu's 3.1.6 is too old | `make web`, `make ide` | [emsdk](https://emscripten.org/docs/getting_started/downloads.html) |
| Node.js | 18 or later | running `v32emu-headless.js`, the tests of the IDE's builder, `tools/editor.sh` | emsdk brings one |
| zip | any | `make archive`, `make dist`, `make dist-web` | the system |
| [Zig](https://ziglang.org) | tried: 0.17.1 | packages for other systems: `make release-build TARGET=` | `brew install zig`, `pip install ziglang`, or its site |
| zstd | any | the same, for Linux: unpacking Ubuntu's packages (Python 3.14 can do it itself) | the system |

## Libraries

| | version tried | license | where it ends up | in this repository? |
|---|---|---|---|---|
| [SDL3](https://libsdl.org) | 3.4.22; 3.2 has what is used | zlib | `v32emu` (window, drawing, sound, controllers, files, the small font); the pages, as a static library made by `tools/sdl3-web.sh` | no |
| v32sim's `core/`, `devices/`, `src/`: the console, the v32io and v32dev devices, the debugger, V32TRACE, save states | 20261226 or later | BSD 3-clause | everything | no: beside it, or as the submodule `v32sim/` |
| in it: sinf, cosf, logf, powf of Arm's [optimized-routines](https://github.com/ARM-software/optimized-routines) | v24.05 | MIT | everything | in v32sim, `core/math/` |
| in it: acosf, atan2f, atanf of Sun's fdlibm, NetBSD's copy | | Sun's permissive license | everything | in v32sim, `core/math/` |
| in it: StubBios, with the texture and sound of Vircon32's StandardBios | | BSD 3-clause (Carra) | the pages; beside an installed `v32emu` | in v32sim, `bios/` |
| [CodeMirror 6](https://codemirror.net) and its parser Lezer | see below | MIT | the IDE: the text editor | yes, bundled: `ide/editor.js`. `ide/editor.mjs` is what we wrote around it |
| [@replit/codemirror-vim](https://github.com/replit/codemirror-vim), with its core | 6.4.0, core 0.1.0 | MIT | the IDE: the vi keys | yes, bundled: `ide/vi.js`. `ide/vi.mjs` is what we wrote around it |
| [dr_libs](https://github.com/mackron/dr_libs): dr_wav, dr_mp3, dr_flac | dr_wav 0.14.7 | public domain or MIT-0 | the IDE: reading sound files | yes: `ide/audio/` |
| [stb_vorbis](https://github.com/nothings/stb) | 1.25 | public domain or MIT | the IDE: Ogg Vorbis | yes: `ide/audio/` |
| [libogg and libvorbis](https://xiph.org/vorbis/), the encoder | Emscripten's port of them, `-sUSE_VORBIS` | BSD 3-clause | the IDE: `--lossy=vorbis` of v32pack. `VORBIS=` leaves them out | no: Emscripten fetches them from GitHub the first time. `ide/vorbis.c` is what we wrote around them |
| [qoa](https://qoaformat.org), Dominic Szablewski's `qoa.h` | v32sim's copy | MIT | the IDE: `--lossy=qoa` of v32pack | in v32sim, `tools/qoa/` |
| [FFmpeg](https://ffmpeg.org) (libavformat, libavcodec, libswscale, libswresample, libavutil), cut down by `tools/ffmpeg-web.sh` | 7.1.1 | LGPL 2.1 or later | only `media.js`, a file of its own that the IDE loads when it needs it | no |

The desktop program links with SDL3, libm and the C library, and with nothing else (on Windows also with `ws2_32` and `pthread`, all of it static). SDL3 itself finds X11, Wayland, PipeWire, PulseAudio and others when it starts. **readline, flex and bison**, which v32sim's own program is built
with, are not needed here: v32sim carries the generated parsers, and the libraries for v32emu leave readline out.

What goes with the pages: whoever passes on `media.js` also says where FFmpeg's source is (the file begins with that). The notices of the others stand at the top of `embed.js` and `ide.js`.

### What is in `ide/editor.js`

`tools/editor.sh` fetches these from npm and bundles them; only somebody who changes `ide/editor.mjs` or `ide/vi.mjs` needs to run it.

| package | asked for |
|---|---|
| `@codemirror/state`, `view`, `commands`, `language`, `autocomplete`, `search`, `lint` | 6 |
| `@codemirror/lang-cpp` (C and C++) | 6 |
| `@codemirror/legacy-modes` (Lua and C#) | 6 |
| `@lezer/highlight`, and with it `@lezer/common`, `lr`, `cpp` | 1 |
| `style-mod`, `w3c-keyname`, `crelt`, `@marijn/find-cluster-break` | come along |
| `esbuild`, the bundler | not part of the result |

Assembly and BASIC are colored by small tokenizers in `editor.mjs`. The other editors (textures, tile maps, music, sounds) use no library.

### What is in `ide/vi.js`

`@replit/codemirror-vim` 6.4.0 and `@replit/codemirror-vim-core` 0.1.0, both MIT; the license stands at the top of the file. The CodeMirror modules that they import are not bundled a second time: `vi.js` takes them from `editor.js`. `WITHOUT=vi` leaves the file out of `ide.js`.

## Windows

The program is built with MinGW-w64 and needs nothing beside it: SDL3 is linked in. In [MSYS2](https://www.msys2.org)'s UCRT64 shell:

```
pacman -S mingw-w64-ucrt-x86_64-gcc mingw-w64-ucrt-x86_64-cmake mingw-w64-ucrt-x86_64-ninja mingw-w64-ucrt-x86_64-pkgconf make
sh tools/sdl3-native.sh SDL_SOURCE PREFIX -DCMAKE_C_COMPILER=gcc
make CC=gcc SDL3=PREFIX
```

SDL3 can also be MSYS2's own package, which saves the second line: `pacman -S mingw-w64-ucrt-x86_64-sdl3`, then `make CC=gcc`. It is linked in as well.

From another system, with the mingw-w64 cross-compiler:

```
sh tools/sdl3-native.sh SDL_SOURCE PREFIX -DCMAKE_TOOLCHAIN_FILE=SDL_SOURCE/build-scripts/cmake-toolchain-mingw64-x86_64.cmake
make CC=x86_64-w64-mingw32-gcc SDL3=PREFIX
```

The icon, the version information and the manifest come from `host/windows/`, compiled by `windres`. The Makefile takes the one that belongs to a `...-gcc` compiler; with another compiler name it with `WINDRES=`.

## Linux: what SDL3 needs

To build SDL3 yourself on Linux, install the development packages of everything it should be able to use. SDL's configuration leaves out what it finds no headers for, without stopping. The releases are built on Debian 12 with [`.github/linux-packages.txt`](../.github/linux-packages.txt):

| for | Debian packages |
|---|---|
| building | `build-essential cmake ninja-build pkg-config zip unzip python3` |
| sound | `libasound2-dev libpulse-dev libpipewire-0.3-dev libsndio-dev` |
| X11 | `libx11-dev libxext-dev libxrandr-dev libxcursor-dev libxfixes-dev libxi-dev libxss-dev libxtst-dev` |
| Wayland | `libxkbcommon-dev libwayland-dev wayland-protocols libdecor-0-dev` |
| drawing | `libdrm-dev libgbm-dev libgl1-mesa-dev libgles2-mesa-dev libegl1-mesa-dev` |
| controllers, input methods, the desktop | `libdbus-1-dev libibus-1.0-dev libudev-dev libusb-1.0-0-dev` |

The libraries are loaded when the program starts, if they are there. With an SDL3 from the system's own packages, none of this is needed.

## Packages

```
make SDL3=PREFIX && make dist SDL3=PREFIX                      # build/dist/v32emu-VERSION-SYSTEM-CPU.zip
make web ide V32REF=../v32ref && make dist-web                 # build/dist/v32emu-VERSION-web.zip
```

`make dist` copies what `make` has made, strips the programs, and lays the zip out as the other v32tools are, to be unpacked into `Vircon32/v32tools/`: the two programs, `StubBios.v32` and `v32page.py` in `library/v32emu/`, the documents in `docs/v32emu/`, the licenses (SDL3's too, when it is inside). `make dist-web` makes a folder for a web server, with `library/` if the tutorials are in `build/web/`. Give `make web` and `make ide` the variables they always need (`SDL3_WEB=` and so on). `DISTNAME=` and `WEBNAME=` name the zips otherwise.

**`make release-build`** makes the package of the system it runs on from start to end, as the release workflow does; that runs the same script (`tools/release-build.sh`). It builds SDL3 into the program (once, kept in `~/.cache/v32emu`), runs the tests, looks at what the program needs beside it, makes the zip, and tries what is in the zip. Its objects are in `build/release`, so what `make` has built stays.

- The IDE's pages: `make web ide` makes them, or `WEBFILES=v32emu-VERSION-web.zip` takes them from the release's own web package, which gives the same files as in the other packages. `WITHOUT_IDE=1` goes without.
- On a Mac, `MAC_ARCH=x86_64` on Apple silicon makes the package for Intel (its tests need Rosetta). Both need macOS 11 or later.
- On Linux the program needs the C library of the system it was made on, or a later one. The workflow uses Debian 12 for that reason.

**`make release-upload`** puts this version's packages from `build/dist` (or `FILES=`) into the release on GitHub, a draft too, and their checksums into its `SHA256SUMS.txt`. It asks first, and needs [`gh`](https://cli.github.com), signed in.

## Packages for other systems, with Zig

```
make release-build TARGET=windows-x86_64                       # or windows-arm64, linux-x86_64, linux-arm64, linux-armv7-rpi, several in quotes, all
```

compiles the package of another system on this one, a Mac for instance, with `zig cc`. It needs `zig` (or `ZIG="python3 -m ziglang"`), CMake, curl, pkg-config and Python, and zstd for Linux. The tutorial explains it step by step: [Other systems, with Zig](../tutorial/02-building.md#other-systems-with-zig).

| file | what |
|---|---|
| `tools/cross.sh TARGET FOLDER` | the compiler and SDL3 for a target; `make release-build` calls it |
| `tools/zig-tools.sh FOLDER TRIPLE` | Zig under the names of a usual cross-compiler: `TRIPLE-gcc`, `-ar`, `-ranlib`, `-windres`, `-strip` |
| `tools/linux-headers.py FOLDER ARCH` | the headers that SDL3 needs for Linux, from the packages of Ubuntu 22.04 with fixed checksums |

- All is kept in `~/.cache/v32emu/cross`; objects are in `build/release-TARGET`.
- The tests run only if this computer can run the program: Wine for `windows-x86_64`, `qemu-user` for the other kind of Linux. Else the script ends with NOT TRIED OUT.
- `GLIBC=` is the oldest glibc for the Linux programs, 2.31 by default (2.36 for `linux-armv7-rpi`).
- macOS programs can only be made on a Mac. The release workflow does not use Zig: it builds and tests each package on its own system.

## All packages at once

```
make dist-all archive
```

**`make dist-all`** makes every package that this computer can, into `build/dist`: first the web pages with the IDE, which go into all the others; on a Mac those for macOS, Apple silicon and Intel; and those for Windows and Linux with Zig, as above. On Linux there is no macOS package. It needs what the parts need: Emscripten, Zig, CMake, curl, pkg-config, zstd; on Apple silicon also Rosetta, for the tests of the Intel package. The SDL3 for the web is made if it is missing.

- What does not work is said, and the others are made all the same. The end lists them, and is an error if one is missing. What each step said is in `build/dist-all/`.
- `TARGETS="web windows-x86_64"`: only these, of `web`, `macos-arm64`, `macos-x86_64`, `windows-x86_64`, `windows-arm64`, `linux-x86_64`, `linux-arm64`, `linux-armv7-rpi`, and `native` for a system without a name here, OpenBSD for instance. `WEBFILES=` and `WITHOUT_IDE=1` are those of `release-build`.
- OpenBSD and Haiku are left to the release workflow: Zig has no C library for Haiku, and for OpenBSD SDL3 comes from that system's own packages.

**`make archive`** puts this version's packages from `build/dist` beside the project's folder, next to the archive of the sources, before it deletes `build/`. If `make web ide` has made pages that are in no package yet, that package is made as well. An older package there goes when a new one for the same system takes its place; a `-release` one stays until the next release.

## CMake

```
cmake -S . -B build/cmake
cmake --build build/cmake
ctest --test-dir build/cmake
cmake --install build/cmake
```

An alternative to the Makefile, with nothing in common but the sources. It compiles the two programs, with v32sim's core; pictures, sound and memory are the same to the last bit. SDL3 is found by its own CMake files or by pkg-config; `-DCMAKE_PREFIX_PATH=PREFIX` names one that `tools/sdl3-native.sh` made. Without SDL3, or with `-DV32EMU_DESKTOP=OFF`, only `v32emu-headless` is built. `-DV32SIM_DIR=DIR` says where v32sim is. On Windows use MSYS2, as [above](#windows).

What is made with Emscripten and Python stays the Makefile's. The targets `web`, `ide`, `sdl3-web` and `release-build` call it, with the options in `-DV32EMU_MAKE_ARGS="V32REF=../v32ref"`.

## The tutorials in the IDE

`make ide V32REF=../v32ref` runs v32ref's `tools/library.py` and puts the pages, pictures and examples into `library/` beside `ide.html`. It takes v32ref 20261226 or later. They are v32ref's files, not part of `ide.js`; see [IDE.md](IDE.md#reading-beside-the-program).

## The v32 tools in the IDE

Their sources are compiled to WebAssembly by `make ide`, those of the languages in `LANGS`. The trees stand beside v32emu, or are named: `V32CC=DIR` and so on. Take 20261226 or later of each.

| tree | what is used | must be built before? |
|---|---|---|
| `V32CC` v32cc (C, C++, C#, BASIC) | the compiler; its headers and the C library, compiled by the native v32cc | yes; `make ide` does it |
| `V32AS` v32as (every IDE) | the assembler, and its includes | yes, for its generated parser; `make ide` does it |
| `V32LUA` v32lua | the compiler and `lib/`; `v32synth.c`, for sound in **every** IDE; its API document, for completion | no, but its generated parser must be there (`src/parser.c`, `src/lexer.c`: `make` in it once) |
| `V32CSHARP` v32csharp | the compiler and `lib/v32csharp/` | no |
| `V32CXX` v32c++ and v32c | the compiler, `v32/` and `libc/` | the same |
| `V32BASIC` | the compiler and `lib/V32BASIC/` | no |
| `V32OPT` v32opt | the optimizer | no |
| `MEDIACONV` MEDIAtoVIRCON | the converter, only for `media.js` | no |

For the console's headers v32cc's tree has those of Vircon32's DevTools (Copyright 2021-2024 Carra, BSD 3-clause).

## Only for the tests

| | for |
|---|---|
| nothing more than `make headless`, or `make` | `make test` alone (`tests/smoke.sh`), `tests/start.sh` |
| Python packages [Playwright](https://playwright.dev/python/) with its Chromium, Pillow | `tests/*_page.py` |
| Node.js and a v32ref tree | `tests/library.js` |
| Python package Selenium, Firefox, geckodriver | `tests/ide_firefox.py` |
| Python package NumPy | `tests/wave_page.py` |
| Python package python-xlib; Xvfb; ImageMagick's `import` | `tests/menu/menu.py` |
| Vircon32's DevTools (`compile`, `assemble`, `packrom`, `wav2vircon`), or v32cc and v32as in their place | building test cartridges |
| v32sim's `tools/oracle/`: the stock ConsoleLogic, compiled as a reference | `make test ORACLE=DIR` |

## What each file you hand out contains

| file | v32emu's own | from others |
|---|---|---|
| `v32emu`, `v32emu.exe` | `host/` | v32sim's libraries; SDL3 (linked, or inside if it was static) |
| `v32emu-headless` | `host/headless.c` | v32sim's libraries |
| `embed.js`, `v32emu.html` | `host/`, `web/`, `lang/` | v32sim's libraries, SDL3, StubBios, Emscripten's runtime (MIT) and its C library musl (MIT) |
| `ide.js` | `ide/`, `lang/` | CodeMirror, codemirror-vim, dr_libs, stb_vorbis, the v32 tools with their libraries, V32SYNTH, Emscripten's runtime and musl |
| `v32ide.html` | | `embed.js`, `ide.js`, and `media.js` if it was built |
| `media.js` | | MEDIAtoVIRCON, FFmpeg |
| `library/` | | v32ref's pages, pictures and examples |
