**English** | [Español](02-building.es.md) | [Français](02-building.fr.md)

# 2. Building the desktop program

This chapter gets the sources, provides the two things the build needs from outside (a v32sim tree and SDL3), and goes through
what the Makefile does, target by target and step by step, installing included. The web build is
[chapter 7](07-building-for-the-web.md). Every component and library, with its version and license, is listed in
[docs/BUILD.md](../docs/BUILD.md).

The commands and outputs shown were run on Linux x86-64 with gcc 13 and GNU make 4.3, with SDL 3.4.22 built as a static
library. For this chapter macOS, Windows and the BSDs were not tried; the project's user has built the window program on macOS. The Windows program has been cross-compiled and run under Wine, not on Windows itself.

## Contents

- [What you need](#what-you-need)
- [The sources](#the-sources)
  - [v32sim beside v32emu](#v32sim-beside-v32emu)
  - [v32sim as a submodule](#v32sim-as-a-submodule)
  - [What is taken from v32sim](#what-is-taken-from-v32sim)
  - [tools/fetch.sh](#toolsfetchsh)
- [The first check: make test](#the-first-check-make-test)
- [SDL3](#sdl3)
  - [An SDL3 that the system has](#an-sdl3-that-the-system-has)
  - [Building SDL3 from source](#building-sdl3-from-source)
- [Make targets](#make-targets)
- [With CMake](#with-cmake)
- [Installing](#installing)
  - [What goes where](#what-goes-where)
  - [A package](#a-package)
  - [Uninstalling](#uninstalling)
- [What the Makefile does](#what-the-makefile-does)
  - [The three libraries](#the-three-libraries)
  - [The host objects and the link](#the-host-objects-and-the-link)
  - [Compile flags and determinism](#compile-flags-and-determinism)
  - [What gets rebuilt](#what-gets-rebuilt)
- [Version, archive, clean, langcheck](#version-archive-clean-langcheck)
- [Windows](#windows)
- [Other systems, with Zig](#other-systems-with-zig)
- [macOS and BSD](#macos-and-bsd)
- [Troubleshooting](#troubleshooting)
- [Try it](#try-it)

## What you need

| | for | required |
|---|---|---|
| a C compiler (gcc or clang) and GNU make | everything | yes |
| a v32sim source tree, 20261224 or later | the console, the devices, the debugger, save states | yes |
| SDL3 (headers and library), pkg-config | the window program | not for `make headless` |
| flex and bison | regenerating v32sim's parsers | no: v32sim carries generated copies in `gen/` |
| a BIOS file | running cartridges | v32sim's `bios/StubBios.v32` will do |

GNU readline, which v32sim itself needs, is **not** needed: the libraries made for v32emu are compiled without it.

## The sources

The build looks for v32sim in this order, and you can overrule both:

```makefile
V32SIM  ?= $(if $(wildcard v32sim/core),v32sim,../v32sim)
```

That is: `v32sim/` inside v32emu if it has a `core/` directory, else `../v32sim` beside it. `make V32SIM=DIR` names any other
place.

### v32sim beside v32emu

The layout used in the rest of this series:

```text
projects/
  v32emu/          <- you run make here
  v32sim/
  v32cc/  v32as/  ...    (only for the IDE and for making cartridges)
```

```sh
cd projects
git clone https://github.com/wedge1020/v32sim
cd v32emu && make
```

### v32sim as a submodule

If you want your copy of v32emu to record which v32sim it was built and tested with, add it as a submodule, once:

```sh
cd v32emu
git submodule add https://github.com/wedge1020/v32sim
git commit -m "v32sim as a submodule"
```

Anyone who then clones your repository uses `git clone --recurse-submodules`, or, after a plain clone,
`git submodule update --init`. The submodule pins one commit: `git -C v32sim pull` followed by `git add v32sim` moves the pin.
A submodule that was not checked out is an empty directory, so the `wildcard` test above fails and the build goes to
`../v32sim`.

### What is taken from v32sim

| v32sim path | used for |
|---|---|
| `Makefile` (its `core` target) | builds the libraries |
| `core/`, including `core/math/` | the console |
| `devices/` | v32kbd, v32mouse, storage, serial |
| `src/`, and `gen/` or flex and bison | the debugger, the recorder, scripted input, screenshots, the WAV writer |
| `inc/` | headers |
| `bios/StubBios.v32` | built into the web pages; useful everywhere |
| `tools/oracle/`, `tests/` | only for `make test` |

### tools/fetch.sh

To get everything at once, clone v32emu and let its script clone the rest beside it:

```sh
git clone https://github.com/wedge1020/v32emu
cd v32emu && sh tools/fetch.sh
```

It clones v32sim, v32cc, v32as, v32lua, v32csharp, v32cxx, V32BASIC, v32opt and v32ref into the folder above, leaves alone what is there already, and prints the commit each one is at. `sh tools/fetch.sh v32sim` gets only what the desktop program needs; `-b BRANCH` takes that branch where a repository has one, and `-d FOLDER` puts the clones elsewhere.

## The first check: make test

```sh
make test
```

It builds `v32emu-headless` and runs `tests/smoke.sh`, which needs no SDL and no other project than v32sim: a small cartridge that is in the repository plays for 400 frames, and its pictures, sound, RAM, memory card and load must be what `tests/smoke/smoke.sums` says, the same on every system. It ends with:

```text
smoke test: all the same, 7 files, and the debugger answers
```

Run it after the first build on a new computer. The longer tests are in [chapter 4](04-headless-and-tests.md).

## SDL3

The Makefile asks pkg-config for the compiler and linker flags:

```makefile
ifneq ($(SDL3),)
PCPATH   = PKG_CONFIG_PATH=$(SDL3)/lib/pkgconfig:$(SDL3)/lib64/pkgconfig:$(PKG_CONFIG_PATH)
PCSTATIC = --static
endif
SDLC    = $(shell $(PCPATH) pkg-config --cflags sdl3)
SDLL    = $(shell $(PCPATH) pkg-config $(PCSTATIC) --libs sdl3)
```

So there are two cases. Without `SDL3=`, pkg-config finds the system's SDL3 as it finds any library. With `SDL3=PREFIX`, the
directory that was SDL's install prefix, its `.pc` file is searched first and the libraries are requested with `--static`,
which adds what a static `libSDL3.a` depends on.

The code uses SDL 3 interfaces only; SDL2 will not do. One thing needs SDL 3.4: the sharp pixel-art scaling
(`SDL_SCALEMODE_PIXELART`); with an older SDL 3 the program uses nearest-neighbour scaling there.

### An SDL3 that the system has

Recent distributions package it (on Debian and its relatives the development package is `libsdl3-dev`, on Fedora
`SDL3-devel`, with Homebrew `sdl3`). Older ones, Ubuntu 24.04 among them, do not. Check with:

```sh
pkg-config --modversion sdl3
```

A version number means `make` alone will work. The package names above were not tried for this chapter.

### Building SDL3 from source

Get a release from <https://github.com/libsdl-org/SDL/releases>. SDL's `docs/README-linux.md` lists the development packages
to install first (X11, Wayland, ALSA, PulseAudio, PipeWire, udev headers and so on). This matters more than usual: SDL's
configure step leaves out any video or sound system whose headers it does not find, and the build still succeeds.

```sh
cmake -S SDL3-3.4.22 -B build-sdl -DCMAKE_BUILD_TYPE=Release \
      -DSDL_SHARED=OFF -DSDL_STATIC=ON -DCMAKE_INSTALL_PREFIX=$HOME/sdl3
cmake --build build-sdl --parallel
cmake --install build-sdl

cd v32emu
make SDL3=$HOME/sdl3
```

These SDL commands were not re-run for this chapter; the program was linked against a static SDL 3.4.22 built beforehand.

A static build is the convenient one here. SDL loads the X11, Wayland and sound libraries at run time with `dlopen`, so the
resulting `v32emu` is linked at build time against little more than libc and libm, and you can copy it to other machines of
the same distribution without installing SDL on them. If you build SDL as a shared library instead, the Makefile adds no
run-time search path: set `LD_LIBRARY_PATH`, or install SDL where the dynamic linker looks and run `ldconfig`.

## Make targets

| target | builds | needs |
|---|---|---|
| `make` (`all`) | `build/native/v32emu` and `v32emu-headless` | SDL3 |
| `make headless` | `build/native/v32emu-headless` only | no SDL |
| `make web` | `build/web/`: `index.html`, `embed.js`, `v32emu.html`, `v32emu-headless.js` | Emscripten, `SDL3_WEB=` |
| `make web-headless` | `build/web/v32emu-headless.js` and `.wasm`, for Node | Emscripten |
| `make ide` | `build/web/ide.js` and the pages around it | Emscripten, the tool projects |
| `make install`, `make sysinstall` | copies what has been built ([below](#installing)) | a finished `make` |
| `make uninstall`, `make sysuninstall` | removes those copies | |
| `make test` | the short test; with `ORACLE=` and more, all of them ([chapter 4](04-headless-and-tests.md)) | v32sim |
| `make dist`, `make dist-web` | zips as the releases have them ([docs/BUILD.md](../docs/BUILD.md#packages)) | a finished `make`, or `make web ide`; zip |
| `make dist-all` | every package that this computer can make ([docs/BUILD.md](../docs/BUILD.md#all-packages-at-once)) | Emscripten, Zig |
| `make version` | shows or sets the version | |
| `make langcheck` | checks the translations and links | python3 |
| `make archive` | a zip of the sources | zip |
| `make clean` | removes `build/` and `tests/build/` | |

Variables you can set on the command line:

| variable | default | meaning |
|---|---|---|
| `V32SIM` | `v32sim`, else `../v32sim` | the v32sim tree |
| `SDL3` | empty (pkg-config) | prefix of a native SDL3 |
| `OPT` | `-O2` | optimization flags, passed to v32sim's build too |
| `CC` | `cc` | the native compiler; a MinGW-w64 one builds the Windows programs |
| `WINDRES` | the compiler's own `windres` | Windows resources |
| `PREFIX` | `/usr/local` | where `sysinstall` puts things; also compiled into `v32emu` |
| `DESTDIR` | empty | a directory put in front of the places of `sysinstall` |
| `VROOT`, `USRLIB` | `PREFIX/Vircon32/v32tools`, `~/.local/lib/v32emu` | where the data go (see below) |
| `SDL3_WEB`, `EMCC`, `EMAR`, `NODE` | empty, `emcc`, beside `emcc`, `node` | web build |

## With CMake

The Makefile is the build that this tutorial describes. For an IDE or a packager that expects CMake there is a `CMakeLists.txt` as well, for the two programs. It needs the same things: v32sim beside this folder and SDL3, which it finds in the system; `-DCMAKE_PREFIX_PATH` names one that [`tools/sdl3-native.sh`](#building-sdl3-from-source) made.

```console
$ cmake -S . -B build/cmake -DCMAKE_PREFIX_PATH=$HOME/sdl3
...
-- v32sim: /home/you/v32sim
-- SDL3: 3.4.22
-- Build type: Release
-- Install prefix: /usr/local
--  * programs -> bin: v32emu-headless;v32emu
--  * data     -> Vircon32/v32tools/v32emu
$ cmake --build build/cmake -j4
...
[100%] Built target v32emu
$ ctest --test-dir build/cmake
1/2 Test #1: smoke ............................   Passed    0.15 sec
2/2 Test #2: start ............................   Passed    4.10 sec
$ build/cmake/v32emu CARTRIDGE.v32
$ cmake --install build/cmake --prefix ~/.local
```

Without SDL3 it says so and builds `v32emu-headless` alone. A build folder keeps its settings: delete `build/cmake` to begin again. The web pages and the release package stay the Makefile's, and the targets of the same names call it: `cmake --build build/cmake --target ide`. The other options are in [docs/BUILD.md](../docs/BUILD.md#cmake).

## Installing

```sh
make                       # first build, as yourself
sudo make sysinstall       # for everyone on the computer
make install               # or: for you alone
```

`install` and `sysinstall` only copy. They depend on no object file, so they build nothing, and `sudo make sysinstall` leaves no
files of root's in your tree. Without a finished build they stop with `run make first (with the same options)`; without a
v32sim, from which they take `bios/StubBios.v32`, with `no v32sim at V32SIM=...`.

### What goes where

| | `make install` | `make sysinstall` |
|---|---|---|
| `v32emu`, `v32emu-headless` | `~/bin/bin.ARCH/` if that directory exists (`ARCH` is `uname -m`), else `~/bin/` | `PREFIX/bin/` |
| the data | `~/.local/lib/v32emu/` | `PREFIX/Vircon32/v32tools/v32emu/` |

The data are `StubBios.v32`, the READMEs and `CHANGES.md`, `docs/`, `tutorial/`, `tools/v32page.py`, and `web/` with the
pages of `make web` and `make ide`, if those have been made. Check that `~/bin` is in your `PATH`.

`PREFIX` has to be the same when building, because `v32emu` carries the path `PREFIX/Vircon32` compiled in:

```sh
make clean && make PREFIX=/opt/v32
sudo make sysinstall PREFIX=/opt/v32
```

(A change of `PREFIX` alone makes nothing out of date.) The installed program looks for a StubBios in
`PREFIX/Vircon32/v32tools/v32emu/`, in the same place relative to itself, and in `~/.local/lib/v32emu/`
([chapter 3](03-using-the-desktop-program.md#the-bios)). Another `VROOT` has to be given to `make` as well
as to `sysinstall`: it is built in. With another `USRLIB` the files are copied there, but the program does not look there.

### A package

`DESTDIR` is put in front of every place of `sysinstall`, for a packager who collects the files before they go to their
machine:

```sh
make sysinstall DESTDIR=/tmp/pkg
```

```text
install -d /tmp/pkg/usr/local/bin && install -m 755 build/native/v32emu build/native/v32emu-headless /tmp/pkg/usr/local/bin/
Installed v32emu and v32emu-headless in /tmp/pkg/usr/local/bin, the data in /tmp/pkg/usr/local/Vircon32/v32tools/v32emu
```

```text
/tmp/pkg/usr/local/bin/v32emu
/tmp/pkg/usr/local/bin/v32emu-headless
/tmp/pkg/usr/local/Vircon32/v32tools/v32emu/
    CHANGES.md  README.md  README.es.md  README.fr.md  StubBios.v32
    docs/  tools/  tutorial/  web/
```

`DESTDIR` is not compiled into anything.

### Uninstalling

`make uninstall` and `sudo make sysuninstall` remove the two programs and the data directory, with the same `PREFIX`,
`DESTDIR`, `VROOT` and `USRLIB` as at installation. Directories above them stay. Nobody's memory cards, save states or
settings (`~/.local/v32emu/`) are touched.

## What the Makefile does

A full build from nothing:

```sh
make SDL3=$HOME/sdl3
```

```text
cc --std=gnu18 -O2 -funsigned-char -ffp-contract=off -fwrapv -fno-strict-aliasing -DVIRCON32_ROOT='"/usr/local/Vircon32"' -DV32EMU_DATA='"/usr/local/Vircon32/v32tools/v32emu"' -Wall -Wno-pointer-sign -I../v32sim/inc -I../v32sim/core -I.../include  -c host/main.c -o build/native/main.o
...
cc -o build/native/v32emu build/native/main.o build/native/devices.o build/native/panel.o build/native/console.o build/native/trace.o build/native/lang.o build/native/files.o build/native/menu.o build/native/lib/libv32debug.a build/native/lib/libv32devices.a build/native/lib/libv32core.a -L.../lib -lSDL3 -pthread -lm  -lm
...
```

It took about half a minute on two cores. You see the host files being compiled, but not v32sim's: that step runs silently.

### The three libraries

```makefile
$(N)/$(CORE): FORCE
	@$(MAKE) --no-print-directory -s -C $(V32SIM) core CC="$(CC)" OPT="$(OPT)" LIBDIR=$(CURDIR)/$(N)/lib
```

This is a recursive make into the v32sim tree, with its `core` target. `LIBDIR` points back into v32emu's `build/`, so the
objects and archives land in `build/native/lib/` and the native and web builds do not overwrite each other. (The one thing
that can be written inside the v32sim tree is its generated lexer and parser, under `obj/`.) `FORCE` is a target that is
never up to date: the sub-make runs every time and decides for itself what has changed.

| archive | from | contents |
|---|---|---|
| `libv32core.a` | `core/` | the console, and empty versions of its hooks (`hooks_none.c`) |
| `libv32devices.a` | `devices/` | v32kbd, v32mouse, v32dev |
| `libv32debug.a` | `src/` without the parts that only make sense in a terminal program (`main.c`, `args.c`, ...) | the debugger, the recorder, scripted input, screenshots, WAV writer |

A *hook* here is a function that the console calls to tell someone about an event (a GPU draw, a frame's sound, a trap). The
core ships do-nothing versions; a program that links the debugger library before the core gets the real ones, by ordinary
static-linking rules. That is why the order on the link line is debug, devices, core, and why the core is not built with
link-time optimization.

### The host objects and the link

`host/headless.c`, `devices.c` and `lang.c` are compiled without SDL's flags; `main.c`, `panel.c`, `console.c`, `trace.c`,
`files.c` (folders, cards, settings) and `menu.c` with them, and with `-DVIRCON32_ROOT` and `-DV32EMU_DATA`, the places where `files.c` looks for
what is installed. The web build leaves out the last two. Then two links: `v32emu` from the SDL objects, the three libraries and SDL; `v32emu-headless` from `headless.o`,
`devices.o`, `lang.o`, the libraries and `-lm`.

### Compile flags and determinism

The same cartridge with the same inputs must give the same memory, pictures and sound on every computer. Tests depend on it,
and so does the V32TRACE replay of a recorded session. C leaves several things to the compiler that would break this:

| flag | what it prevents |
|---|---|
| `-ffp-contract=off` | fusing `a * b + c` into one multiply-add instruction, which rounds once instead of twice. GCC does this by default in GNU C mode on targets that have the instruction (ARM64 among them), so a float result would differ in its last bit from x86-64 |
| `-fwrapv` | the optimizer assuming that signed integer arithmetic never overflows. The console's integers wrap around; with this flag the C code that imitates them does too |
| `-fno-strict-aliasing` | the optimizer assuming that a word seen as `float` and as `int` are unrelated objects. The console has one kind of word, and the code reinterprets it |
| `-funsigned-char` | `char` being signed on x86 and unsigned on ARM |
| `--std=gnu18` | a change of language dialect with a newer compiler |
| `-mno-nontrapping-fptoint` (web) | a float too large for an integer converting to the nearest integer limit; without it the result is `0x80000000`, as on x86 |

The math functions are the other source of difference: `sin`, `cos`, `log`, `pow`, `acos` and `atan2` in different C
libraries disagree in the last bit. The core therefore carries its own copies in `core/math/` (from Arm's optimized-routines
and from fdlibm), whose results are those of glibc 2.39. The `--host-math` option of the programs switches back to the host's
behaviour, for comparison with a stock ConsoleLogic built on the same machine.

v32sim's `core` target applies these flags to the libraries itself; v32emu's `CFLAGS_` applies them to the host files. If you
add flags through `OPT`, do not undo them: `OPT="-O3 -ffast-math"` would put `-ffast-math` on every line and give up the
guarantee.

### What gets rebuilt

Every host object depends on all host headers, v32sim's `inc/` and `core/` headers, and the Makefile. Changing **flags or the
compiler** on the command line does not make anything out of date. Run `make clean` between, for example, a gcc and a clang
build, or before changing `OPT` or `PREFIX`.

## Version, archive, clean, langcheck

```sh
make version
```

```text
v32emu 20261224-dev
```

`make version VERSION=20261225-dev` rewrites `host/version.h`, one line: `#define VERSION "..."`. The program prints it in its
usage text.

`make archive` runs `make clean` first, so it **deletes your build**, and then writes `../v32emu-project-YYYYMMDD.zip` with the
date part of the version. It leaves out `v32sim/`, other zips, patches and editor backup files.

What is in `build/dist` for this version, and the web pages if `make web ide` has made them, is put beside the archive first, as `../v32emu-VERSION-SYSTEM-CPU.zip` and `../v32emu-VERSION-web.zip`; an older package for the same system then goes.

`make clean` removes `build` and `tests/build`, and the archives of earlier days: `../v32emu-project-` with eight digits and `.zip`. An archive with a word of its own behind the date (`v32emu-project-20261226-before-sdl.zip`) stays.

`make langcheck` runs three scripts: `tools/lang.py check` (every text of the pages and the program has its Spanish and French
version), `tools/checki18n.py` (every Markdown page has its translations, with the same headings and number of code blocks)
and `tools/checklinks.py` (relative links and anchors lead somewhere). [Chapter 18](18-translating.md) has the details.

## Windows

The Windows programs are built with MinGW-w64, either in [MSYS2](https://www.msys2.org)'s UCRT64 shell or by a cross-compiler on another system. The Makefile asks the compiler what it builds for (`$(CC) -dumpmachine`); for Windows the names end in `.exe`, `host/windows/` adds an icon, version information and a manifest, and the link is static, so no DLL goes along.

In the UCRT64 shell:

```sh
pacman -S mingw-w64-ucrt-x86_64-gcc mingw-w64-ucrt-x86_64-cmake mingw-w64-ucrt-x86_64-ninja mingw-w64-ucrt-x86_64-pkgconf make
sh tools/sdl3-native.sh SDL_SOURCE $HOME/sdl3 -DCMAKE_C_COMPILER=gcc
make CC=gcc SDL3=$HOME/sdl3
make test CC=gcc
```

`tools/sdl3-native.sh` builds SDL3 as a static library. From Linux, give it SDL's toolchain file, and name the cross-compiler:

```sh
sh tools/sdl3-native.sh SDL_SOURCE $HOME/sdl3-win -DCMAKE_TOOLCHAIN_FILE=SDL_SOURCE/build-scripts/cmake-toolchain-mingw64-x86_64.cmake
make CC=x86_64-w64-mingw32-gcc SDL3=$HOME/sdl3-win
```

The installed program looks for the stock emulator's BIOS in `C:/Program Files/Vircon32`, and also in `../Emulator/Bios/` from its own folder. Your files are in `%APPDATA%\v32tools\v32emu\`. `serial:stdio` is not there. The cross-compiled program gave the same pictures, sound, RAM and memory cards as on Linux under Wine; it has not been run on Windows itself.

## Other systems, with Zig

On one computer you can make the packages for others: on a Mac those for Windows and Linux, for instance. A compiler for another system needs that system's headers and libraries as well. [Zig](https://ziglang.org) brings a C compiler (clang) with the C libraries of Windows and Linux in one download, called as `zig cc`.

```sh
brew install zig cmake pkg-config zstd                   # on a Mac; or: pip install ziglang, and ZIG="python3 -m ziglang" behind make
make release-build TARGET=windows-x86_64
make release-build TARGET="linux-x86_64 linux-arm64"
make release-build TARGET=all WEBFILES=v32emu-VERSION-web.zip
```

`TARGET` is `windows-x86_64`, `windows-arm64`, `linux-x86_64`, `linux-arm64` (a Raspberry Pi with a 64-bit system, too) or `linux-armv7-rpi` (one with a 32-bit system, from the Raspberry Pi 2 on), several of them, or `all`. The zips come into `build/dist/`, with the IDE in them as in this system's own package; `make release-upload` takes them all along.

```console
$ make release-build TARGET=windows-x86_64
== zig and SDL3 for windows-x86_64
SDL3 with zig 0.17.1, once, into ~/.cache/v32emu/cross/sdl3-3.4.22-windows-x86_64-zig0.17.1 (some minutes; ...)
== v32emu-VERSION-windows-x86_64
...
== the tests
NOT RUN: there is no Wine here
...
build/dist/v32emu-VERSION-windows-x86_64.zip is ready. Into the release on GitHub: make release-upload
```

What happens, in order:

1. `tools/zig-tools.sh` writes small scripts named like an ordinary cross-compiler, `x86_64-windows-gnu-gcc`, `-ar`, `-windres` and so on, each of which calls Zig. The Makefile and CMake then need to know nothing of Zig.
2. For Linux, `tools/linux-headers.py` fetches the headers of X11, Wayland, PipeWire, ALSA and the rest from the packages of Ubuntu 22.04, checked against known sums, and compiles `wayland-scanner` if there is none. SDL3 needs the headers only: the libraries themselves it loads when the program runs. Windows needs nothing here.
3. `tools/cross.sh` builds SDL3 with these, as a static library.
4. `tools/release-build.sh` builds v32emu, looks at what it needs beside it, and makes the zip.

Steps 1 to 3 take some minutes the first time. What they make stays in `~/.cache/v32emu/cross` (`SDL3_KEEP=` for another place) and is made anew for another version of Zig or SDL3. If something is wrong with it, delete that folder.

**A program for another system is not tried out, unless this computer can run it**: Windows x86_64 with [Wine](https://www.winehq.org), Linux of the other processor on Linux with `qemu-user` and that processor's C library (Debian: `qemu-user libc6-arm64-cross`). Then the smoke test runs, on the program and on the one in the zip, and compares pictures, sound and memory; the program with its window is not started. Otherwise the script says **NOT TRIED OUT** at the end. Start such a package once on its system before you give it to others.

- `GLIBC=2.31`, the default, is the oldest C library that the Linux programs run with: Debian 11 and Ubuntu 20.04 have it. For `linux-armv7-rpi` it is 2.36, that of Raspberry Pi OS 12. The packages of the release workflow need Debian 12's.
- Only the five targets above. A macOS program needs Apple's own headers, so it has to be made on a Mac; OpenBSD and Haiku are left to the workflow.
- The Windows programs use the C library that Windows 10 and later have built in.

To compile for another system without making a package, for a quick look:

```sh
sh tools/cross.sh windows-x86_64 ~/.cache/v32emu/cross   # its last two lines: CC=... and SDL3=...
make CC=... SDL3=... AR=...-ar N=build/windows           # AR: as CC, with -ar in place of -gcc
```

Tried with Zig 0.17.1 on Linux: Windows x86_64 under Wine, Linux x86_64, and Linux arm64 under QEMU gave the same pictures, sound and memory as the program made with gcc. Windows arm64 was compiled, not run. **A Mac as the computer that compiles was not tried for this chapter.**

## macOS and BSD

**Nothing in this section was tested for this chapter.**

- **macOS**: install Xcode's command-line tools, then SDL3 and pkg-config (for instance with Homebrew). `make` applies as
  written: the project's user has built and played the window program there.
- **OpenBSD, FreeBSD**: the Makefile uses GNU make constructs, so use `gmake`, and pass `CC=clang` if `cc` is not what you
  want. v32sim has its own BSD support.

## Troubleshooting

| message or symptom | cause and remedy |
|---|---|
| `Package 'sdl3', required by 'virtual:world', not found`, then `fatal error: SDL3/SDL.h: No such file or directory` | no SDL3 for pkg-config. Install it, or pass `SDL3=PREFIX`, or build only `make headless` |
| `make[1]: *** ../v32sim: No such file or directory.  Stop.` | no v32sim where the Makefile looks. Clone it, or pass `V32SIM=DIR` |
| `No rule to make target 'core'` | a v32sim that is too old |
| errors about names that do not exist in `v32core.h` or `v32debug.h` | v32sim older than this v32emu needs: update it |
| `make SDL3=...` still does not find SDL | the prefix must contain `lib/pkgconfig/sdl3.pc` or `lib64/pkgconfig/sdl3.pc` |
| `error while loading shared libraries: libSDL3.so.0` | a shared SDL outside the linker's path; see above |
| `video: No available video device` when starting | no display (an ssh session without forwarding), or SDL was built without the X11 and Wayland headers. Use the headless program on a server |
| `no sound: ...` | the same for audio; the program runs without sound |
| odd link errors after switching compiler or `OPT` | `make clean` |
| gray blocks in place of accented letters | v32emu before 20261226 with SDL 3.4.0 to 3.4.20: a mistake in SDL's font. A newer v32emu draws these letters itself |
| `cross.sh: no Zig here` | `brew install zig`, or `pip install ziglang` and `make ... ZIG="python3 -m ziglang"` |
| `linux-headers.py: ... does not come` | no network, or a mirror that is down: `UBUNTU=https://ADDRESS/ubuntu` names another |

**To say what a program was made of**, for a report of an error: `--version`, or **Options** in the menu, which has it on Windows too, where a program with a window has no standard output. Both name v32sim, SDL3 (the one that runs, and the one it was compiled with if that is another) and the compiler; Options also names the drivers that SDL uses for the window, the drawing and the sound.

## Try it

1. `make headless` on a machine without SDL. It should finish and leave `build/native/v32emu-headless`; running that with no
   arguments prints its usage text and exits with status 1.
2. `make` a second time without changing anything. make runs the v32sim sub-make, silently, and compiles nothing.
3. `make version VERSION=20300101-test`, then `make` and `build/native/v32emu --help`. All host files are recompiled (the
   header changed) and the new version is in the first line. Restore the old value.
4. `nm -C build/native/lib/libv32core.a | grep -c ' T '` and the same for the other two archives, to see how much each one
   exports.
5. Break it on purpose: `make V32SIM=/nowhere headless`. You should see the `No such file or directory` message of the table.

Previous: [Introduction](01-introduction.md) · Up: [Contents](README.md) · Next: [Using the desktop program](03-using-the-desktop-program.md)
