**English** | [Español](README.es.md) | [Français](README.fr.md)

# v32emu

A Vircon32 emulator for the desktop (Linux, macOS, Windows, OpenBSD) and the web browser, on SDL3.
The console itself is `v32core`, the library in v32sim's `core/`, so it behaves as v32sim does.

**Try it:** [wedge1020.github.io/v32emu](https://wedge1020.github.io/v32emu/), the emulator, and [its IDE](https://wedge1020.github.io/v32emu/ide.html); or [the IDE with a tutorial for each language](https://wedge1020.github.io/v32ref/).

**State: phases 1 to 7 of the plan.** It plays cartridges natively and in a browser, with v32io's keyboard and mouse,
v32dev's storage and serial devices, and v32sim's debugger. An **IDE** runs in the browser, for C, C++, C#, BASIC, Lua and assembly, with v32opt and editors for textures, tile maps, music and sounds:
[docs/IDE.md](docs/IDE.md). The program and the pages speak English, Spanish and French. The IDE can show the tutorials of v32ref beside the program. **`v32emu --ide`** opens the same IDE from the desktop program, working on folders of your disk. See "Tested" for what was run where.

**[The tutorial](tutorial/README.md)** explains all of it from the ground up: building, hosting it for a class, how the web part and the IDE work inside, and how to add a language to it.

## Get it

[The releases](https://github.com/wedge1020/v32emu/releases) have a zip for each system. Unpack it into the folder of your v32tools (`/usr/local/Vircon32/v32tools`, or `C:\Program Files\Vircon32\v32tools` on Windows), or anywhere else: `v32emu` needs nothing installed, and finds the stock emulator's
BIOS if that is there. `v32emu-VERSION-web.zip` is a folder for a web server, with the emulator's page, the IDE and the tutorials.

## Build

It needs a v32sim source tree, 20261226 or later: in `v32sim/` (a git submodule does well), beside it, or `V32SIM=DIR`.

```
git submodule add https://github.com/wedge1020/v32sim      # once, in the repository
git clone --recurse-submodules ...                         # for everyone after that
```

```
make                        # build/native/v32emu, v32emu-headless      (SDL3 through pkg-config, or SDL3=PREFIX)
make headless               # only the test program: no SDL needed
sudo make sysinstall        # for everyone: /usr/local/bin and /usr/local/Vircon32/v32tools/v32emu/
make install                # or for you alone: ~/bin and ~/.local/lib/v32emu/
make test                   # a short test that needs nothing else
make dist                   # a zip as the releases have it
make release-build          # this system's package from start to end, tested, as the release workflow makes it
make release-build TARGET=all   # the packages for Windows and Linux, compiled here with Zig (docs/BUILD.md)
make dist-all archive       # every package this computer can make (web and IDE, macOS on a Mac, Windows, Linux), and all of them beside this folder (docs/BUILD.md)
cmake -S . -B build/cmake && cmake --build build/cmake     # the programs with CMake instead (docs/BUILD.md)

make sdl3-web               # once: SDL3 for the web, with Emscripten, into ~/sdl3-web (SDL3_WEB=PREFIX: elsewhere). The SDL3 of Homebrew or the system is not for this
make web                    # build/web/
```

`build/web/v32emu.html` is the whole emulator in one file, which can be opened from disk. `index.html` and `embed.js` are for a
web server. **Pages for one cartridge, pages with fewer controls, one emulator for the pages of many people:
[docs/WEB.md](docs/WEB.md)**, and `tools/v32page.py` makes them.

```
make ide V32CC=../v32cc V32AS=../v32as V32LUA=../v32lua V32CSHARP=../v32csharp V32CXX=../v32cxx V32BASIC=../V32BASIC V32OPT=../v32opt     # with the same options: ide.html, ide.js, v32ide.html (all in one file)
```

On **Windows** use MSYS2's UCRT64 shell, with `mingw-w64-ucrt-x86_64-gcc`, `-cmake`, `-ninja`, `-pkgconf` and `make`: `sh tools/sdl3-native.sh SDL_SOURCE PREFIX`, then `make CC=gcc SDL3=PREFIX`. The program has SDL3 inside. The same works on every system, for a program that runs
where no SDL3 is installed. `tools/fetch.sh` clones v32sim and what the IDE is made of, side by side.

**[docs/BUILD.md](docs/BUILD.md)** lists every component and library, with version, license and which command needs it (SDL3, CodeMirror, FFmpeg, the v32 tools...).

Use Emscripten 4.0 or later (tried: 4.0.9). Ubuntu's 3.1.6 is too old for SDL3 and for `make ide`.

`install` and `sysinstall` copy what is built and build nothing. Beside the programs they put StubBios (used when no StandardBios is found), the documents and the tutorial, `v32page.py`, and
the pages of `make web` and `make ide` if they are there. `PREFIX=`, `DESTDIR=` and `V32SIM=` work as in v32sim; `uninstall` and `sysuninstall` take it out again. None of them touches anyone's cards and settings.

## Use

```
v32emu [-B BIOS.v32] [-M CARD.memc] [options] [GAME.v32]

  --ide [FOLDER...]     the IDE in your browser, with these folders as projects (docs/IDE.md). --no-browser only shows its address,
                        --ide-port=N takes that port (default 23232), --ide-files=DIR has ide.js and embed.js
  --panel               start with the debug panel open
  --lang=en|es|fr       the language of the program (default: $V32EMU_LANG, else the system's)
  --features=LIST       only these of open,restart,panel,random,trace,fullscreen,devices,debugger,menu; or -panel,-trace: all but these
  --fixed-rng[=N]       the same random numbers (seed N, default 1) and clock in every run (F6)
  --host-math           float instructions as this computer does them, not the same everywhere
  --turbo               up to 500000 cycles a frame, twice what the console has
  --version             print the version and end
  --v32kbd[=PORT]       a v32io keyboard on gamepad port PORT (0-3, default 2: gamepad 3)
  --v32mouse[=PORT]     a v32io mouse on port PORT (default 3: gamepad 4)
  --mouse-counts=N      how far the mouse moves for one step, 1-16 (default 2)
  --v32dev-host=N=SPEC  channel N (0-3) of v32dev in the memory card
  --v32trace[=PREFIX]   record from the start (F7 switches it on and off, F8 sets a marker)
  --v32trace-meta=FILE  --v32trace-labels=FILE  --v32trace-norestart  --v32trace-continue
```

The BIOS is `-B`, else `$V32BIOS`, else the one in the settings (`bios=` in `~/.local/v32emu/settings`: the one chosen in the menu, or the first that was found), else `StandardBios.v32` beside the program, in `~/.local/v32emu/bios/`, or where the stock emulator has it
(`/usr/local/Vircon32/Emulator/Bios/`), else the StubBios that was installed with v32emu. ROMs can also be dropped on the window.
Each cartridge gets its own memory card, made by itself (see "Your files"; in a browser it is kept in its IndexedDB, with buttons to save it to a
file and load it back). The browser page starts with StubBios, and remembers another BIOS once you open one.

| Gamepad 1 | key | | |
|---|---|---|---|
| directions | arrows | Start | Enter |
| A, B | X, Z | X, Y | S, A |
| L, R | Q, W | | |

Controllers take gamepads 1 to 4 in the order found; the menu gives each its own gamepad, and v32emu remembers it. F2 or Ctrl+R restarts, **F3 shows CPU and GPU load over the picture** (not in a browser), F6 to F8 are described below, F11 or Ctrl+F is full screen and back, Ctrl+1, Ctrl+2, Ctrl+3 (to 9) make the window so many times the console's 640 x 360, **Esc opens the menu** (not in a browser, whose page has its buttons).

## The menu

Esc, or Back on a controller, stops the game and opens it; Esc again goes on. **Ctrl+Esc** opens it also while the program or the debugger has the keyboard (Windows keeps Ctrl+Esc for itself: there
Ctrl+Alt+Esc). It works with the arrow keys and Enter, the mouse, or a controller. Without a cartridge v32emu starts with it.

| | |
|---|---|
| Restart, Cartridge | load one, those played last, take it out |
| Memory card | each game its own, another file, a new empty one, or none. It changes at once and the game goes on, as on the console: the program sees it in `MEM_Connected` |
| Save, Load the state | nine slots for each cartridge (left and right choose). The files are v32sim's: `restore FILE` reads them there too. A state has the memory card in it, so loading one also puts the card back |
| Controls | which gamepad the keyboard plays, which controller is on which gamepad (kept for each controller), keys and controller buttons, the v32io keyboard and mouse |
| Picture and sound | full screen, size, smooth, volume |
| Options | CPU and GPU over the picture, language, BIOS (another one restarts the console, with the same cartridge), debug panel and debugger, fixed random numbers, this computer's float arithmetic, V32TRACE |
| Save a picture of the screen | 640 x 360, as the console draws it |
| The IDE, in the browser | opens it ([docs/IDE.md](docs/IDE.md#on-your-own-computer-v32emu---ide)); closing the window then leaves it running |

Settings are kept, but for those that make a run different (random numbers, float arithmetic, trace, v32io devices, another card): these last until v32emu ends. What the command line says goes first and is not kept.
`--features=-menu` leaves the menu out, and Esc quits.

## Your files

They are in `~/.local/v32emu/` (on Windows `%APPDATA%\v32tools\v32emu\`), or in `$V32EMU_HOME`:

| | |
|---|---|
| `~/.local/v32emu/bios/` | BIOSes of your own; the menu lists them |
| `~/.local/v32emu/cards/GAME.memc` | the memory card of `GAME.v32`, made empty the first time, and written while the game plays, at the end of each frame in which it saved |
| `~/.local/v32emu/states/GAME-N.state` | slot N |
| `~/.local/v32emu/screenshots/`, `.../traces/` | pictures, and V32TRACE recordings |
| `~/.local/v32emu/projects/`, `.../ide/` | what the IDE (`--ide`) makes: new projects; their options and breakpoints, the list of projects, the cartridge last run in the window |
| `~/.local/v32emu/settings` | the BIOS, the controllers and all else that the menu keeps: lines `name=value` that can be written by hand too; comments (`#`) stay |

Nothing is written to the folder v32emu is started in. `/usr/local/Vircon32/v32tools/v32emu/settings` (`PREFIX`), if you make one, holds the same lines for everyone on the computer; a user's own go first. A controller that SDL does not know can be
described in `~/.local/v32emu/gamecontrollerdb.txt`, in the format of the SDL_GameControllerDB project.

If two cartridges with different titles have the same file name, the second gets a card `GAME (TITLE).memc`, so that they do not read each other's. (The title is the one in the ROM definition. A program whose title you change
therefore starts with an empty card; the old one can be chosen in the menu.) Cards of v32emu before 20261224, in `~/.local/share/v32tools/v32emu/`, are copied when their cartridge is next played. A `.memc` that is not a card is left
as it is, and the game plays without one.

## v32io: keyboard, mouse, storage, serial
For programs written with the libraries of the v32io project. The devices are v32sim's (`devices/`), the options have the
same names, and nothing needs a patched emulator or an adapter.

**Keyboard and mouse.** `Ctrl+Alt+K` puts a `v32kbd` on gamepad 3, and pressed again on 4, 1, 2 and none in turn; `Ctrl+Alt+M` puts a
`v32mouse` on gamepad 4, then 1, 2, 3 and none. Or start with `--v32kbd` and `--v32mouse`. Their ports count from 0:
`--v32kbd` alone is `--v32kbd=2`, the third gamepad. (The keyboard demo of a v32io before 20261223 looks at the fourth.)

- With a v32kbd every key goes to the program, F2 and Esc included. v32emu's own keys then need Ctrl and Alt, the left ones,
  held (`Ctrl+Alt+F2`, `` Ctrl+Alt+` ``, `Ctrl+Alt+P` ...), or a pause. The keyboard layout is your system's: `ñ`, `é` and dead keys arrive as
  typed characters, by the same rules as in the DesktopEmulator patch.
- With a v32mouse, click the picture to begin; Ctrl+Alt (or Esc in a browser) gives the pointer back.
- Controllers keep to the ports that are left.

**Storage and serial.** `--v32dev-host=N=SPEC` puts a device on channel N of the memory card's mailbox, on any card whose last
64 KiB are empty; nothing of it is written to the card file. `V32DEV_SERVER=1` with `V32DEV_CH0` to `V32DEV_CH3` works too,
as in the DesktopEmulator.

| SPEC | what the program gets |
|---|---|
| `storage:FILE[,bytes][,ro][,sector=N][,create=SECTORS]` | a disk (`storage.h`): the file, 4 bytes a word, or with `bytes` one |
| `serial:stdio` | a terminal (`serial.h`): the one v32emu was started from. Not on Windows |
| `serial:tcp=PORT` | the same through a TCP port of this computer (127.0.0.1 only): `nc 127.0.0.1 PORT` |
| `serial:echo[,hup=N]` | its own output back |
| `serial:host` | a terminal below the picture; only in a browser |

In a browser the **Devices** button has all of this, and the page remembers it for each cartridge. Disks are kept in the browser
(IndexedDB) and can be saved to a file. There is no TCP there.

## Debug panel

The key left of `1` (`` ` ``) opens it beside the picture. `1` to `5` choose the page; with a v32kbd, `Ctrl+Alt+1` to `5`
(while the panel is open, those are its pages and not the window's size):

1. **CPU**: registers (those that changed are yellow), and the code from IP on, disassembled
2. **Memory**: PgUp and PgDn scroll, Home goes to the next region (RAM, BIOS, cartridge, memory card)
3. **Ports**: every IOPort by name
4. **Load**: CPU and GPU load with their history, and for cycles, GPU pixels, draws, sound channels and the time a frame costs this
   computer: now, average, 95th percentile and peak since the cartridge started. Also how many frames missed their WAIT or
   had draws dropped, and in which frame the peaks were. `R` starts the figures anew
5. **Devices**: what is on each gamepad port: a gamepad, with what plays it (the keyboard, a controller) and its buttons held lit, a
   v32kbd or a v32mouse, or nothing

`P` pauses; then `N` runs one frame and `I` one instruction.

## Debugger
**F9** stops the program and opens v32sim's debugger below the picture (in a browser: the **Debugger** button, and a pane with
buttons). It is v32sim's own code, so its commands, abbreviations and answers are the same: `help`, `break`, `watch`, `step`, `next`,
`finish`, `until`, `list`, `backtrace`, `locals`, `print`, `x`, `display`, `set`, `asm`, `expect`, `stats`, `save`, `restore`, ... v32sim's
manual describes them.

| key | |
|---|---|
| F9 | stop, or go on (`continue`) |
| F10, Shift+F10, Ctrl+F10 | `next`, `step`, `finish` |
| Enter alone | the last step again |
| up, down; PgUp, PgDn; Esc | earlier commands; scroll; clear the line |

- While it is stopped, what you type is for the debugger; while it runs, for the program. `quit` closes the debugger and the
  program goes on.
- F2 restarts the program and keeps breakpoints, so that something at the very start can be caught.
- Names and lines come from the files v32as, v32cc and v32lua write with `-g` (`NAME.vbin.debug`, `NAME.asm.debug`,
  `NAME.vbin.vars`...), looked for where v32sim looks: beside the cartridge and in `obj/`. In a browser, open them and the sources
  together with the cartridge. `set mode = src` steps by source line.
- `load`, `save` and other commands with files use the emulator's folder; in a browser, one in memory that is gone with the page.
- With the debugger open the program runs on v32sim's CPU, with the same results but slower: still far faster than the console.
- Not here: `kbd source`, and v32sim's command-line options.

## Runs that repeat
The console's random generator starts at 1 each time. Games differ from run to run because they seed it from the clock, or from
the frame in which a button is pressed. F6 or `--fixed-rng[=N]` gives them seed N whatever they ask for; with the option, or
after a restart, the clock starts at a fixed date too.

Float results and rotated drawing are the same on every computer and browser. `--host-math` leaves them to the computer, as the stock
ConsoleLogic does: for comparing with a ConsoleLogic built on the same machine.

## V32TRACE
For cartridges made by a translator (SYStoV32): with `NAME.v32trace.meta` and `NAME.labels.txt` beside `NAME.v32`, F7 starts and
stops a recording and F8 sets a marker, as in the DesktopEmulator's recorder patch. The recorder is v32sim's (spec 2.5), and writes the
same `.trace.txt`, `.traps.txt` and `.blocks.txt`. They go to `traces/` among your files, with a copy named `NAME_latest`; `--v32trace=PREFIX`
names them yourself. In a browser, open the three files together (or press Record trace and pick two); stopping downloads the results.

F7 records from that moment. For a recording whose `V32_INPUT=` line can be replayed, start with `--v32trace`, or press F2 after F7.

## Tests

`make test` alone runs `tests/smoke.sh`: a small cartridge that is here, whose pictures, sound, RAM, memory card and load must be the same on every system. With more at hand:
`make test ORACLE=DIR [V32SIM_BUILT=DIR] [BASELINE=DIR] [V32IO=DIR TC=DIR] [WEB=1]`. `ORACLE` is made by v32sim's `tools/oracle/build.sh`, `BASELINE`
by `tests/baseline.sh V32SIM_BINARY DIR` from two games.

- `tests/cpu.sh`: generated programs (opcodes on odd values, CPU errors, code in RAM) against v32sim and the stock ConsoleLogic
- `tests/gpu.sh`: random drawing, each frame's picture against v32sim's
- `tests/trace.sh`: V32TRACE files against v32sim's, on small carts of its own and, if given, translated ones
- `tests/v32io.sh`: the v32io project's test cartridges with the built-in storage and serial devices, its keyboard and mouse vectors
- `tests/debug.sh`: the debugger's answers against v32sim's; games that change between the two CPUs while they run
- `tests/page.py`: the web page in Chromium: devices, disks, terminal, debugger (needs playwright)
- `tests/ide.js`: a folder of projects built by the IDE's builder and by the native tools: the same cartridges
- `tests/ide_lua.js`: v32lua's tests and demos, compiled by the IDE and natively: the same assembly and `.vbin`
- `tests/ide_cs.js`: the same for v32csharp
- `tests/ide_cxx.js`: v32c++'s demos and tests, V32BASIC's samples and tests, likewise
- `tests/ide_libs.js`: C beside C++, objects (`.v32o`) and libraries (`.v32a`) of both compilers, run in the headless emulator
- `tests/ide_asm_opt.js`: v32ref's assembly examples with and without v32opt, played
- `tests/ide_paths.js`: which picture or sound a build file converts into which `.vtex` or `.vsnd`, equal names in several folders, tile maps, v32opt
- `tests/tiles_page.py`: the tile map editor, v32opt with a breakpoint, and what a page can decide, in Chromium
- `tests/panes_page.py`: the borders between the panes, in Chromium
- `tests/menu/menu.py`: the desktop program's menu, folders, cards and states, with real keys and clicks under Xvfb
- `tests/cards_page.py`: two tabs of one folder keep each other's memory cards
- `tests/ide_firefox.py`: the IDE in Firefox (needs geckodriver)
- `make langcheck`: every text has its Spanish and French, and so has every document
- `tests/audio.js`, `tests/sounds.sh`: every kind of sound file the IDE reads, and `.tone` songs against `v32tone`
- `tests/pixels_page.py`, `tests/tone_page.py`, `tests/wave_page.py`: the texture, music and sound editors in Chromium
- `tests/start.sh`: the desktop program starts, with SDL's drivers that need no screen
- `tests/reader_page.py`, `tests/site_page.py`: the tutorials in the IDE, every page of them, and the vi keys; v32ref's web pages
- `tests/library.js`: every example of v32ref built by the IDE's builder, and compared with the native tools' cartridges
- `tests/ide_page.py`: the IDE in Chromium: writing, errors, breakpoints, projects, folders
- `tests/files_page.py`: the list of files, the kinds that **+** offers, MIDI files
- `tests/bytes_page.py`: what a build makes, and its viewer
- `tests/local_page.py`: `v32emu --ide`: who may use it, folders on the disk, changes by other programs, running in the window (Chromium, Xvfb)
- `tests/store_apache.py`: projects on the web server ([docs/STORE.md](docs/STORE.md)), with Apache, suEXEC and Chromium; only in a container
- `tests/compare.sh`: two games with scripted input: screenshots, sound, all of RAM, memory card, load per frame

### Tested (2026-12-24)
All of the above match exactly on Linux x86-64 (gcc) and in WebAssembly under Node. The version before (same console code, other
layout) also did on ARM64 (gcc, under qemu). The window's keyboard, mouse and debugger were tried under Xvfb. Pages were run in Chromium at 60 fps. The user has played `v32emu.html` with sound.
The IDE was run in Chromium and in Firefox 162; users report it working on Windows, and on macOS in Safari and Chrome. The user has built and played the desktop program on macOS, with a Bluetooth controller. The Windows program was cross-compiled with MinGW and run under Wine: 25 cartridges gave the same pictures, sound, RAM and memory cards as on Linux, and the window, menu and debugger were tried. Not run yet: on Windows itself, on OpenBSD, on phones.

## Known limits
- Messages of the compilers and of the debugger (v32sim's) are in English in every language; so are `CHANGES.md` and the help of `v32page.py`.

BSD 3-clause license. The console library brings math functions of Arm and Sun (`v32sim/core/math/README.md`). StubBios, built into the
pages, has the texture and sound of Vircon32's StandardBios (Copyright 2021-2024 Carra, BSD 3-clause). `embed.js` begins with these notices.
The IDE has sound decoders by David Reid (dr_libs) and Sean Barrett (stb_vorbis), public domain. The optional `media.js` is MEDIAtoVIRCON with parts of FFmpeg, LGPL 2.1 or later:
who passes it on also passes on where its source is (ffmpeg.org, 7.1.1, built by `tools/ffmpeg-web.sh`).
