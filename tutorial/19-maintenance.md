**English** | [Español](19-maintenance.es.md) | [Français](19-maintenance.fr.md)

# 19. Keeping it running

This chapter is for whoever looks after an installation or a copy of the source: what to rebuild and test after a change, how to
replace a tool, a library or the Emscripten compiler, how to make a release, and what to look at when something is wrong.

Commands are run in `v32emu/`, with the other projects beside it (`../v32sim`, `../v32cc` and so on). The full build line is
long, so this chapter assumes a shell function for it:

```sh
build() {
  make web ide SDL3_WEB=$HOME/sdl3-web V32CC=../v32cc V32AS=../v32as V32LUA=../v32lua V32CSHARP=../v32csharp \
       V32CXX=../v32cxx V32BASIC=../V32BASIC V32OPT=../v32opt MEDIACONV=../MEDIAtoVIRCON FFMPEG_WEB=$HOME/ffmpeg-web "$@"
}
```

[Chapter 7](07-building-for-the-web.md) explains `SDL3_WEB`, [chapter 10](10-the-ide.md) the rest.

## Contents

- [What to rebuild and what to test](#what-to-rebuild-and-what-to-test)
  - [Changes that make does not notice](#changes-that-make-does-not-notice)
- [Replacing the parts](#replacing-the-parts)
  - [A tool in the IDE](#a-tool-in-the-ide)
  - [v32sim](#v32sim)
  - [Emscripten](#emscripten)
  - [SDL3](#sdl3)
  - [CodeMirror](#codemirror)
  - [MEDIAtoVIRCON and FFmpeg](#mediatovircon-and-ffmpeg)
- [Versions that are known to work](#versions-that-are-known-to-work)
- [The tests](#the-tests)
  - [Without anything else](#without-anything-else)
  - [The console](#the-console)
  - [The IDE in Node](#the-ide-in-node)
  - [In Chromium and Firefox](#in-chromium-and-firefox)
  - [Translations and links](#translations-and-links)
- [Releasing](#releasing)
  - [A release on GitHub](#a-release-on-github)
- [Measuring size and speed](#measuring-size-and-speed)
- [Troubleshooting](#troubleshooting)
  - [Building](#building)
  - [Serving](#serving)
  - [Using](#using)
  - [Testing](#testing)
- [Try it](#try-it)

## What to rebuild and what to test

The test names are explained under [The tests](#the-tests). "IDE tests" means the `tests/ide_*.js` scripts.

| You changed | Rebuild | Test |
|---|---|---|
| `host/devices.c`, `host/headless.c` | `make` and `build` | `make test`, `make test WEB=1` |
| `host/main.c`, `console.c`, `panel.c`, `trace.c` | `make` and `build` | by hand in a window and a page; `tests/page.py`, `tests/menu/menu.py` |
| `host/menu.c`, `host/files.c` | `make` | `tests/menu/menu.py` |
| `host/serve.c`, `ide/local.js` | `make` and `build` | `tests/local_page.py` |
| a text in `host/*.c` | `make` and `build` | `make langcheck`; add it to `host/lang.c` |
| `web/page.js`, `web/page.css` | `build` (no compiling) | `tests/page.py`, `tests/cards_page.py` |
| `tools/v32page.py` | `build` | write a page and open it |
| `ide/build.js` | `build` | all IDE tests, `tests/ide_page.py`, `tests/tiles_page.py` |
| `ide/tmx.js`, `ide/tiles.js`, `ide/tiles.css` | `build` | `tests/ide_paths.js`, `tests/tiles_page.py` |
| `ide/panes.js` | `build` | `tests/panes_page.py` |
| the `data-` attributes of the IDE, `LANGS`, `WITHOUT` | `build` | `tests/tiles_page.py`; [chapter 21](21-configuring-the-ide.md) |
| `ide/ide.js`, `ide/ide.css`, `ide/templates.js`, `ide/worker.js` | `build` | `tests/ide_page.py`, `tests/files_page.py`, `tests/ide_firefox.py` |
| `ide/pixels.js`, `ide/tone.js`, `ide/wave.js` | `build` | `pixels_page.py`, `tone_page.py`, `wave_page.py` |
| `ide/editor.mjs` | `sh tools/editor.sh`, then `build` | `tests/ide_page.py` |
| `ide/vi.mjs` | `sh tools/editor.sh`, then `build` | `tests/reader_page.py` |
| `ide/bytes.js`, `ide/bytes.css` | `build` | `tests/bytes_page.py` |
| `ide/vorbis.c`, `tools/versions.py` | `build` | `tests/pack_page.py`, `tests/ide_paths.js` |
| `ide/reader.js`, `ide/markdown.js`, `ide/reader.css` | `build` | `tests/reader_page.py` |
| `host/windows/` | `make` for Windows | look at the `.exe`'s properties |
| `ide/handover.c` | `build` (v32csharp, V32BASIC and v32c++ are recompiled) | `ide_cs.js`, `ide_cxx.js`, `ide_libs.js` |
| `ide/audio/` | `build` | `tests/audio.js`, `wave_page.py`, `tone_page.py` |
| `lang/` | `build` | `make langcheck`, `tests/ide_page.py` |
| a compiler or the assembler | `build`, see [below](#a-tool-in-the-ide) | that tool's IDE test |
| v32sim | `make clean`, `make`, `build` | everything, with a new baseline |
| Emscripten | `make clean`, SDL3 and FFmpeg again, `build` | everything |
| a `.md` file | nothing | `make langcheck` |

### Changes that make does not notice

`make` compares modification times of the files that a rule lists. Four things fall outside that.

| Change | Why it is missed | What to do |
|---|---|---|
| `EMCC`, `OPT`, `SDL3_WEB` or `SDL3` with another value | a value on the command line is not a file | `make clean` |
| a new SDL3 installed under the same prefix | `libSDL3.a` is not a prerequisite | `rm -rf build/web` |
| compiler flags in the `Makefile` for the IDE's tools (`TOOLF`) | the rules for `build/ide/*.js` do not list the `Makefile` | `rm -rf build/ide` |
| a tool's source tree replaced by one whose files are **older** than your build | the output looks newer than every input | `rm -rf build/ide` |

The last one is the usual surprise, because unpacking an archive keeps the times the files had when the archive was made.

> [!CAUTION]
> After replacing a tool, v32sim or MEDIAtoVIRCON by an unpacked archive, or by another directory, remove what was built from
> it. A build that says `Nothing to be done` has not compiled your new compiler.

## Replacing the parts

### A tool in the IDE

v32cc, v32as, v32lua, v32csharp, v32c++, V32BASIC and v32opt are compiled from their own trees; v32emu holds no copy of their source. To
take a new version:

1. Keep the old build, to compare with: `cp -a build/ide /tmp/ide.old`.
2. Unpack or pull the new tree. Build it natively (`make` in its directory): the IDE needs v32cc's `libc.v32a` and v32as's
   generated `parser.tab.c` and `lexer.c`, and the IDE tests need the native programs.
3. `rm -rf build/ide && build`. The SDK (headers and libraries, `build/ide/sdk/`) is made again too.
4. Run the IDE test of that tool. It checks that the WebAssembly copy gives what the native program gives.

Step 4 says the port is faithful. It does not say that the new version produces what the old one did. For that, build the same
projects with both and compare the cartridges. `build.js` and `node-tools.js` can be used from a script, so this takes a page
of JavaScript. Save it as `/tmp/same.js`:

```js
// same.js OLD NEW PROJECT...: build each project folder with two sets of tools, compare the cartridges. Run in v32emu/.
const fs = require('fs'), path = require('path');
const B = require(path.resolve('ide/build.js')), { load } = require(path.resolve('ide/node-tools.js'));
const [oldDir, newDir, ...projects] = process.argv.slice(2);
const files = (d, to = '') => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ?
    files(path.join(d, e.name), to + e.name + '/') : [[to + e.name, new Uint8Array(fs.readFileSync(path.join(d, e.name)))]]);
(async () => {
  const [a, b] = [load(oldDir), load(newDir)];
  let bad = 0;
  for (const p of projects) {
    const project = { name: path.basename(path.resolve(p)), files: Object.fromEntries(files(p)) };
    const x = await B.build(project, a, null), y = await B.build(project, b, null);
    const same = x.ok === y.ok && (!x.ok || Buffer.compare(Buffer.from(x.rom), Buffer.from(y.rom)) === 0);
    console.log((same ? x.ok ? 'same     ' : 'neither  ' : 'DIFFERS  ') + p);
    if (!same) { bad++; console.log([...x.log, '---', ...y.log].join('\n')); }
  }
  process.exit(bad ? 1 : 0);
})();
```

```sh
node /tmp/same.js /tmp/ide.old build/ide projects/*/
```

It prints one line a project: `same` (identical cartridges), `neither` (both refused it) or `DIFFERS`, followed by both build
logs. `neither` is not a pass: see why the project does not build. A change of a compiler's code generator will of course show
`DIFFERS`; then compare behaviour, for instance with screenshots from `v32emu-headless`
([chapter 4](04-headless-and-tests.md)).

If the new tool has new messages, options or file kinds, `build.js` may need to learn them
([chapter 16](16-adding-a-language.md) lists the places).

### v32sim

The console in v32emu **is** v32sim's: `core/`, `devices/` and the debugger are compiled from that tree
([chapter 2](02-building.md#what-is-taken-from-v32sim)). Updating it changes the emulator.

```sh
git -C v32sim pull          # if v32sim/ is a submodule of your repository; then: git add v32sim
git -C ../v32sim pull       # or if it is a clone beside v32emu
make -C ../v32sim           # its own simulator, which the tests compare with
make clean && make && build
```

Then run `make test` for both builds, with a baseline made by the **new** v32sim ([The console](#the-console)). A compile
error naming something in `v32core.h` or `v32debug.h` means that the two trees do not match: take the newer one of whichever
is behind.

### Emscripten

Emscripten changes defaults and removes settings between releases, so treat a new one as a port, however small.

```sh
./emsdk install X.Y.Z && ./emsdk activate X.Y.Z && . ./emsdk_env.sh       # in the emsdk directory
emcc --version                                                             # the one you meant?
make clean
sh tools/sdl3-web.sh ../SDL $HOME/sdl3-web                                 # libraries made by the old compiler go
sh tools/ffmpeg-web.sh ../ffmpeg-7.1.1 $HOME/ffmpeg-web
build
```

Remove the old `sdl3-web` and `ffmpeg-web` directories first. These are the places that lean on details of Emscripten or SDL,
and so the first suspects:

| Where | What it relies on | Symptom if it changes |
|---|---|---|
| `sound()` in `web/page.js` | `Module.SDL3.audioContext`, not a public interface | silent page, no "Click for sound" |
| `ide/worker.js`, `ide/node-tools.js` | the `instantiateWasm` hook, to compile a tool's module once | no build works |
| `Makefile`, v32lua's rule | `--embed-dir`, for `#embed` (clang 19 or later) | the compile of v32lua fails |
| `Makefile`, all web rules | `-mno-nontrapping-fptoint` | `make test WEB=1` differs on float conversions |
| `Makefile`, `TOOLF` and `PAGEL` | the names of the `-s` settings and exported methods | link errors, or `... is not a function` at run time |

Run everything. `make test WEB=1` is the one that shows a change of arithmetic. Then open a page in each browser you support
and listen.

### SDL3

For the desktop program, a newer system SDL3 needs nothing but `make`; an SDL3 under your own prefix needs `make clean` first.
For the web, build it again with `tools/sdl3-web.sh`, then `rm -rf build/web` and `build`. SDL is the window, sound and input
layer, which no automated test of the console covers, since `v32emu-headless` does not use it. Run `tests/page.py`, then try
keyboard, a controller, sound and full screen by hand.

### CodeMirror

The editor is bundled into `ide/editor.js`, which is checked in ([chapter 12](12-editor-and-projects.md)). `tools/editor.sh`
asks npm for the newest 6.x of each CodeMirror package and the newest esbuild, and keeps no lock file, so two runs on two days
can give two different files. Keep the old one until the new one has passed:

```sh
cp ide/editor.js /tmp/editor.js.old
sh tools/editor.sh            # needs node, npm and the network
build && python3 tests/ide_page.py build/web
```

To go back, copy the old file over `ide/editor.js` and `build`. A new major version (7) would mean editing the version numbers
in `tools/editor.sh` and reading CodeMirror's change notes against `ide/editor.mjs`.

### MEDIAtoVIRCON and FFmpeg

`media.js` is optional. After a new MEDIAtoVIRCON: `rm build/ide/v32media.*`, then `build`. After a new FFmpeg, also run
`tools/ffmpeg-web.sh` again; it was written for 7.1.1, and its lists of demuxers and decoders may need names added or removed.
Test with sounds from `tests/sounds.sh` and a few pictures that are not PNG. FFmpeg is LGPL: if you pass `media.js` on, say
which FFmpeg it contains and where its source is.

## Versions that are known to work

These are what the figures in this chapter were measured with, on Linux x86-64. Other versions may work as well.

| Part | Version |
|---|---|
| v32emu | 20261224-dev |
| v32sim | 20261224-dev |
| v32cc, v32as | 20261224-dev |
| v32lua, v32csharp, v32c++, V32BASIC | 20261224-dev |
| v32opt | 20261219-dev |
| MEDIAtoVIRCON | 20261224-dev |
| Emscripten | 4.0.9 (3.1.6 is too old) |
| SDL3 | 3.4.22 |
| FFmpeg (for `media.js`) | 7.1.1 |
| gcc, clang (native) | 13.3, 18.1 |
| flex, bison | 2.6.4, 3.8.2 |
| Node, Python | 22.24, 3.13 |
| Playwright, Chromium | 1.63, 159 |

The [README](../README.md) records what else was tried (ARM64, Firefox, a window under Xvfb; users report the IDE working on Windows,
and on macOS in Safari and Chrome; the desktop program on macOS with a Bluetooth controller) and what was not (Windows and OpenBSD
builds of the desktop program on those systems themselves, phones).

## The tests

All exit with a non-zero status when something fails. The times are wall clock on two cores of a shared x86-64 machine,
with the builds already made.

### Without anything else

| Command | What it does |
|---|---|
| `make test` | `tests/smoke.sh`: builds `v32emu-headless` if needed, plays `tests/smoke/smoke.v32` for 400 frames, compares three screenshots, the sound, all of RAM, the memory card and the load of every frame with `tests/smoke/smoke.sums`, and asks the debugger something |
| `sh tests/start.sh ../v32sim/bios/StubBios.v32 ./build/native/v32emu` | does the window program start, run for four seconds and make its memory card? It needs no screen |

The sums are the same on every system, so a difference on one of them is a fault to find, not a number to replace. Renew them only when what the test sees is meant to change, for instance after a change of the console in v32sim or of the cartridge itself, and after the full tests below agree with the stock console:

```sh
sh tests/smoke.sh -w ../v32sim/bios/StubBios.v32 ./build/native/v32emu-headless
```

`-w` writes `smoke.sums` and prints it. Commit it with the change that caused it.

### The console

```sh
make test V32SIM=../v32sim ORACLE=DIR BASELINE=DIR V32IO=../v32io TC=DIR
make test V32SIM=../v32sim ORACLE=DIR BASELINE=DIR V32IO=../v32io TC=DIR WEB=1
```

| Variable | What it names |
|---|---|
| `ORACLE` | what v32sim's `tools/oracle/build.sh` made: the stock ConsoleLogic as a program (`v32orun`), `assemble`, `packrom`. Required |
| `V32SIM_BUILT` | a v32sim tree with `bin/v32sim` built; `V32SIM` if not given |
| `BASELINE` | a directory written by `tests/baseline.sh` |
| `V32IO` | the v32io project |
| `TC` | a directory with `compile`, `assemble`, `packrom`, `v32as` and `include/` |

| Script | Compares | Runs if |
|---|---|---|
| `cpu.sh` | 28 generated programs on the stock console, v32sim and v32emu | always |
| `gpu.sh` | 249 frames of random drawing for each of 3 seeds | always |
| `trace.sh` | the trace recorder's three files | always |
| `debug.sh` | the debugger's answers to the same commands | `TC` and `BASELINE` |
| `v32io.sh` | disks, terminals, keyboard, mouse | `V32IO` (needs `TC`) |
| `compare.sh`, twice | screenshots, sound, RAM, card and load of games; the second time with `--late-cart` | `BASELINE` |

The native run took 66 s, the WebAssembly one 83 s. The second runs fewer v32dev checks (80 rather than 98), because a
cartridge's terminal on standard input or TCP does not exist there.

A **baseline** is a recording of what v32sim does with games of your choice. No games come with v32emu; name your own:

```sh
CARTS="$HOME/games/one.v32 $HOME/games/two.v32" BIOS=$HOME/StandardBios.v32 \
  bash tests/baseline.sh ../v32sim/bin/v32sim ~/baseline
```

`tests/input/NAME.txt`, if there is one for `NAME.v32`, is the gamepad script of that game. The recording stores the paths of
the cartridges and the BIOS; `CARTS` and `BIOS` override them when comparing. Record again after updating v32sim or changing
what a run prints.

### The IDE in Node

Each builds projects with the IDE's builder under Node and with the native tools, and compares. They need `build/ide/` (from
`build`) and the named trees built natively.

| Command | Needs | Time | Result here |
|---|---|---|---|
| `node tests/ide_lua.js build/ide ../v32lua ../v32as` | | 6 min 50 s | 245 the same, 33 refused by both |
| `node tests/ide_cs.js build/ide ../v32csharp ../v32cc ../v32as` | | 18 s | 36 the same, 4 refused by both |
| `node tests/ide_cxx.js build/ide ../v32cxx ../V32BASIC ../v32cc ../v32as` | | 75 s | 217 the same, 49 refused by both |
| `node tests/ide_libs.js build/ide ../v32cc build/native/v32emu-headless ../v32sim/bios/StubBios.v32` | | 10 s | 23 checks |
| `node tests/ide.js build/ide ../v32cc ../v32as ../ConsoleSoftware PACKROM` | Pillow; `PACKROM` is the path of `packrom` | 24 s | 46 the same, 6 built only by the IDE, 10 by neither |
| `node tests/ide_paths.js build/ide` | | 2 s | all ok |
| `node tests/library.js build/ide ../v32ref` | a v32ref tree; give a copy in which `make examples` was run as a third argument to compare cartridges | | |
| `sh tests/sounds.sh /tmp/sounds` | ffmpeg | 2 s | makes the files for the next |
| `node tests/audio.js build/ide /tmp/sounds ../v32lua` | v32lua's `v32tone` | 1 s | all ok |

### In Chromium and Firefox

The Python tests drive a real browser through **Playwright**, a library that starts a browser without a window and operates
it from a script, as `expect` does a terminal program. Install it with `pip install playwright` and
`playwright install chromium`. Some scripts serve `build/web` themselves on a free local port.

The three editor tests look for the tools beside the folder of v32emu. If they are elsewhere, set the variables:

```sh
export V32_TOOLS_SRC=$(cd .. && pwd)          # holds v32cc/, v32as/, v32lua/
export V32CSHARP=$V32_TOOLS_SRC/v32csharp V32SIM=$V32_TOOLS_SRC/v32sim V32_SOUNDS=/tmp/sounds
```

| Command | Also needs | Time |
|---|---|---|
| `python3 tests/pixels_page.py` | Pillow, native compilers | 21 s |
| `python3 tests/tone_page.py` | `build/ide/v32sound.js` | 34 s |
| `python3 tests/wave_page.py` | numpy, the sounds, v32csharp | 49 s |
| `python3 tests/ide_page.py build/web` | | 48 s |
| `python3 tests/local_page.py build/native/v32emu ../v32sim/bios/StubBios.v32` | Xvfb, ImageMagick, xwininfo, python-xlib | 60 s |
| `python3 tests/tiles_page.py build/web` | Pillow | 15 s |
| `python3 tests/pack_page.py build/web` | | 30 s |
| `python3 tests/panes_page.py build/web` | Pillow | 20 s |
| `python3 tests/reader_page.py build/web ../v32ref` | a v32ref tree | |
| `python3 tests/site_page.py FOLDER` | `FOLDER/v32ref` from `make site SITE=FOLDER/v32ref` in v32ref, and a web build in `FOLDER/v32emu` | |
| `python3 tests/page.py build/web ROMS ../v32io BENCH` | cartridges made as the script's first lines describe | 94 s |
| `python3 tests/cards_page.py build/web` | | 16 s |
| `python3 tests/ide_firefox.py build/web FIREFOX GECKODRIVER` | selenium, a Firefox | not run for this chapter |

### Translations and links

`make langcheck` takes under a second and needs no build ([chapter 18](18-translating.md)).

## Releasing

1. Set the version: `make version VERSION=YYYYMMDD-dev`. It rewrites `host/version.h`; `make version` alone prints it.
2. Add a section at the top of `CHANGES.md`. If another tool's version is now required, say so there.
3. `make langcheck`, then the tests above.
4. Build from nothing and install the web files: `make clean && build`.
5. Make the source archive: `make archive`.

> [!WARNING]
> `make archive` runs `make clean` first. It deletes `build/` and `tests/build/`, after putting this version's packages from `build/dist`, and the web pages
> as a zip, beside the archive. It also deletes the older archives, `../v32emu-project-` with eight digits; give one that you want to keep another name.

The archive is `../v32emu-project-YYYYMMDD.zip`, named from the date part of the version. It holds the source, with the
checked-in `ide/editor.js` and this tutorial, and leaves out `v32sim/`, zips, patches and files ending in `~`. Two things to
know: names starting with a dot are not packed except `.gitignore` (so not a `.gitmodules`).

For a server, copy from `build/web/` only `embed.js`, `ide.js`, `media.js`, `index.html` and `ide.html`, plus
`tools/v32page.py`. The rest of that directory is object files, libraries and the Node program.
`v32emu.html` and `v32ide.html` are for handing out. [Chapter 8](08-deploying.md#what-goes-on-the-server) has the layout: a
directory named after the version and a symbolic link to it. The IDE shows its version below the files, and a play screen in its corner;
for other pages that name is how you tell what a server runs. Going back is moving the link.

### A release on GitHub

The workflow [`release-builds.yml`](../.github/workflows/release-builds.yml) makes the packages. Before running it:

1. The version in `host/version.h` (`make version VERSION=...`).
2. A section `## VERSION` in `CHANGES.md`, and `.github/release-notes.md`, which becomes the text of the release.
3. The other projects pushed to the branch you are going to build from.

Then, in the repository's Actions, run it with these inputs:

| Input | Default | |
|---|---|---|
| `build_type` | `test` | `test` builds, tests and keeps the zips for two days, named `...-test`. `release` also makes the release. Run `test` first |
| `tools_branch` | `main` | the branch of v32sim, the compilers and v32ref; where a repository has none of that name, its usual one |
| `publish_release` | off | off leaves a draft to look over; on publishes at once |
| `with_macos` | on | off leaves the macOS packages out: for days when GitHub has no Macs to spare |

A release gets the tag `v` and the version, at the commit that was built, and is a pre-release if the version ends in `-dev`. Run again for the same version, it replaces the zips.

What stops a release:

- no usable version, no section for it in `CHANGES.md`, no `release-notes.md`, or a failing `make langcheck` (in a test run the last three are warnings)
- a failing test, of the web pages or of a required system
- a missing package: web, Windows x86_64, Linux x86_64 and arm64 are required

Windows on ARM, the 32-bit Raspberry Pi, OpenBSD (x86_64, arm64) and Haiku are optional: if they fail, the release goes on without them.

macOS is optional too. At times GitHub has too few Macs: a job then waits, and is cancelled without having begun. The release is made without these packages and the run says so. Make them on a Mac, from the same commit, with the web zip of the draft beside it:

```sh
make release-build WEBFILES=v32emu-VERSION-web.zip                      # this Mac's kind
make release-build WEBFILES=v32emu-VERSION-web.zip MAC_ARCH=x86_64      # on Apple silicon: for Intel
make release-upload                                                     # both, and their checksums
```

For the same reason the everyday test on macOS has a workflow of its own, `ci-macos.yml`, so that its queue does not cancel `ci.yml`.

**`make release-build`** makes the package of the system you are on, start to end, with the script that the workflow runs too. It is the way to try a change to the packages before GitHub does:

```console
$ make release-build SDL3=$HOME/sdl3 V32REF=../v32ref
== v32emu-VERSION-linux-x86_64
...
smoke test: all the same, 7 files, and the debugger answers
start: it runs, and made its memory card
== the package
...
wrote build/dist/v32emu-VERSION-linux-x86_64.zip
build/dist/v32emu-VERSION-linux-x86_64.zip is ready. Into the release on GitHub: make release-upload
```

It compiles into `build/release` and leaves what `make` has built alone. The tests run twice: on the new programs, and on those that come out of the zip again. `SDL3=` spares it the time to make an SDL3 of its own, which it otherwise keeps in `~/.cache/v32emu`. `make release-upload` asks `gh` for the release `vVERSION`, which must exist; `gh auth login` first. `WITHOUT_IDE=1` makes a package without the IDE, for a machine without Emscripten.

**For other systems**, `make release-build TARGET=windows-x86_64` (or `linux-x86_64`, `linux-arm64`, `windows-arm64`, `all`) compiles their packages on this computer with Zig: [chapter 2](02-building.md#other-systems-with-zig). They are tried out only as far as this computer can run them, so for a release the workflow's packages, each tested on its own system, are the ones to prefer.

The two steps can be made one by one, without those tests:

```sh
make && make dist
make web ide V32REF=../v32ref && make dist-web
```

`make` and `make web ide` take their usual variables (`SDL3=`, `SDL3_WEB=`); the zips are in `build/dist/` ([docs/BUILD.md](../docs/BUILD.md#packages)).

## Measuring size and speed

Sizes, raw and as a server would send them:

```sh
cd build/web
for f in embed.js ide.js media.js v32emu.html v32ide.html; do
  echo "$f $(stat -c %s $f) $(gzip -9c $f | wc -c) $(brotli -c $f | wc -c)"
done
```

| File | Bytes | gzip -9 | brotli |
|---|---|---|---|
| `embed.js` | 2,750,211 | 1,150,514 | 1,002,686 |
| `ide.js` | 4,238,580 | 2,399,108 | 2,165,221 |
| `media.js` | 1,412,950 | 1,034,152 | 1,021,478 |
| `v32emu.html` | 2,750,701 | 1,150,734 | 1,002,788 |
| `v32ide.html`, without `media.js` | 6,993,179 | 3,549,843 | 3,154,837 |

`ide.js` compresses badly for a script because most of it is the tools, already compressed and written as text. Compare the
table with the previous release: a jump usually means a library was linked in whole, or a debug flag stayed on.
`ls -l build/ide/*.wasm` shows which tool grew.

Speed is measured without a window. `v32emu-headless` runs as fast as it can:

```sh
time ./build/native/v32emu-headless -B StandardBios.v32 --max-frames=2000 --fixed-clock --seed=1 game.v32
time node build/web/v32emu-headless.js -B StandardBios.v32 --max-frames=2000 --fixed-clock --seed=1 game.v32
```

For one game, 2000 frames (33 s of console time) took 3.3 to 4.2 s natively, using 28 MB of memory, and 6.3 to 7.8 s in
Node, using about 100 MB. Repeat a measurement several times; on a busy machine the spread is as large as what you are looking
for. `--frame-stats=frames.csv` writes the load of every frame, from which the worst one is:

```sh
awk -F, 'NR>1 && $3>max {max=$3; line=$0} END {print line}' frames.csv
```

```text
251,250000,100.00,0,0.00,b,0
```

The columns are `frame,cycles,cpu_pct,gpu_pixels,gpu_pct,end,draws`. In a page, the status line shows frames per second and
milliseconds a frame, and the **Debug panel**'s Load page gives averages and peaks. A frame has 16.7 ms.

## Troubleshooting

Before anything else: `which emcc; emcc --version` for a build, and the browser's console (F12) for a page.

### Building

The native build's messages are in [chapter 2's table](02-building.md#troubleshooting).

| Symptom | Cause | What to do |
|---|---|---|
| `invalid preprocessing directive` at `#embed`, or other errors from Emscripten's own headers | an old `emcc`, often the distribution's in `/usr/bin` | load the emsdk environment; [chapter 6](06-emscripten.md) |
| `'SDL3/SDL.h' file not found` while compiling into `build/web/` | `SDL3_WEB` unset or wrong | build it with `tools/sdl3-web.sh` and pass the prefix |
| `make ide: no v32cc at V32CC=...` (and the like for other tools) | no tree there | pass the right directory |
| `make ide: no v32opt at V32OPT=...` | no v32opt there | pass the directory, or `V32OPT=` to build the IDE without the optimizer |
| `make ide: no v32as, built, at V32AS=...` | v32as has not been built natively | `make -C ../v32as` |
| `No rule to make target '.../bin/lib/libc.v32a', needed by 'build/ide/sdk.made'` | v32cc not built, or `V32CC` wrong | `make -C ../v32cc` |
| `No rule to make target '../v32lua/src/v32synth.c'` | no v32lua there | pass `V32LUA=DIR` |
| a new tool version changes nothing | its files are older than your build | `rm -rf build/ide` |
| a new `EMCC` or SDL changes nothing, or odd link errors | make did not notice | `make clean` |
| rare sound and picture formats are refused | built without `FFMPEG_WEB`, or `media.js` not copied | build with it, and put `media.js` beside `ide.js` |

### Serving

| Symptom | Cause | What to do |
|---|---|---|
| an empty space where the emulator should be; the console shows 404 for `embed.js` | wrong path in `<script src>` | fix it; [chapter 8](08-deploying.md) |
| "Could not load game.v32." | 404 or 403: name, case, or the permissions of a directory on the way | the server's error log; [permissions](08-deploying.md#permissions) |
| "A page opened from disk cannot read files beside it" | a `file://` page with `data-cart` | serve it, or make it with `v32page.py` (`--js`, or all in one file) |
| "embed.js did not load; it belongs beside ide.js." | only `ide.js` was copied | copy both into one directory |
| "media.js is not beside ide.js" | the optional file is missing | copy it, or convert to WAV and PNG |
| the old version still runs after an update | cached | [chapter 8, caching](08-deploying.md#caching) |
| page unstyled, or the IDE never builds | a Content-Security-Policy that is too strict | [the CSP table](08-deploying.md#content-security-policy) names each token's symptom |
| no **Open folder**, no **Record** | plain `http` to another machine | use HTTPS |
| projects and cards gone after moving the pages | storage belongs to the origin and, for cards, the folder | export before moving; `data-storage` keeps one name |
| `/~ann/` and `/%7Eann/` show different cards | two different strings | link one spelling |

### Using

| Symptom | Cause | What to do |
|---|---|---|
| no sound; "Click for sound" | browsers keep a page silent until a click or key | click, or give the page `data-play` |
| "... is not a Vircon32 ROM." | a wrong file, or a truncated download | compare sizes and checksums |
| "this is not the sound but a note from Git LFS" | the repository was cloned without the large files | `git lfs pull` |
| "Not enough memory for this cartridge." | the browser refused to grow the emulator's memory | close other tabs; try a desktop browser |
| "The emulator stopped: ... Reload the page to go on." | a crash in the emulator | reload; keep the cartridge and the console's message for a report |
| "This browser does not let the page store files" | private window, or site data blocked | a normal window |
| Esc opens the menu where you wanted to quit | it is the menu's key | **Quit** in it, or close the window |
| F2 or Esc do nothing | a v32kbd is in: keys go to the program | Ctrl+Alt with the left keys |
| a keyboard demo ignores typing | a v32io before 20261223 looks at gamepad 4 | `--v32kbd=3`, or update v32io |
| Ctrl+W closes the tab | the browser keeps some keys | full screen, or the desktop program |
| "No BIOS: use -B, or drop StandardBios.v32 on the window" | none given or found in [the places looked at](03-using-the-desktop-program.md#the-bios) | `-B` or `$V32BIOS` |
| "This file is not a memory card: playing without one" | the card file has another size or beginning; it was left alone | name another, or move it away |
| saves are gone after loading a save state | a state holds the card, and loading writes it back | copy the card file before experimenting |
| `make install` says "run make first" | nothing built yet; installing builds nothing | `make`, then install |
| "video: No available video device" | no display | `v32emu-headless` |
| "Could not make a memory card: progress will not be saved" | the card's directory cannot be written | check it, or name another with `-M` |
| IDE: "this IDE was made without ...", or "this page builds only ..." | `LANGS` at build time, or `data-languages` on the page | [chapter 21](21-configuring-the-ide.md) |
| IDE: "nothing to build" | no source of a known kind | check the extensions |
| IDE: "... is not in the project, nor a file it could be made from" | the ROM definition names a converted file, and no source for it is found | add the picture or sound, or the conversion line in `Make.sh` |
| IDE: "(a .c file is the program here...)" | `main.c` makes it a C project | rename it, or `#include` what is needed |
| IDE: "no breakpoint at FILE:LINE" | no code there, or two files of one name in different folders | [chapter 15](15-the-debugger.md) |

Behaviour that was fixed in 20261224-dev, and so means an old copy: `-M` with a new file left the window black;
`v32emu-headless --exit-status` gave 0 after a hardware error; a tab could delete the cards that another tab had saved; the IDE
could write generated code in another language than the one it built.

### Testing

| Symptom | Cause | What to do |
|---|---|---|
| `trace.sh: no .../bin/v32sim` | v32sim not built | `make -C ../v32sim` |
| `no baseline in DIR` | `BASELINE` is not a `baseline.sh` directory | record one |
| every `compare.sh` item differs after a move | the recorded paths of cartridges or BIOS are stale | set `CARTS` and `BIOS` |
| an editor test cannot find a compiler or a `.tone` file | `V32_TOOLS_SRC` unset | [set it](#in-chromium-and-firefox) |
| `make langcheck` lists missing files | a page without its translations | [chapter 18](18-translating.md) |

## Try it

1. Build, then `touch web/page.css` and run `build` again. Only `embed.js`, the pages made from it and `ide.js` are written
   again; nothing is compiled.
2. `cp -a build/ide /tmp/ide.old`, save `same.js`, and compare `/tmp/ide.old` with `build/ide` on two of your projects. Each
   line says `same` (or `neither`). Two builds of the same
   sources giving the same bytes is what makes the comparison usable after a real update.
3. Copy a tool tree keeping the times (`cp -a ../v32cc /tmp/v32cc-copy`) and ask what would be built:
   `build -n V32CC=/tmp/v32cc-copy | grep -c 'o build/ide/v32cc.js'` prints 0. After `touch /tmp/v32cc-copy/src/link.c` it
   prints 1.
4. Make the size table for your build and compare it with the one above.
5. Run one of your games with `--frame-stats` and find its busiest frame.
6. `make headless V32SIM=../v32sim` and then `bash tests/cpu.sh ../v32sim ORACLE -- ./build/native/v32emu-headless`. The last
   line says `28 of 28 cases agree`.

Previous: [Translating the pages and the program](18-translating.md) · Up: [Contents](README.md) · Next: [Tile maps and Tiled](20-tile-maps.md)
