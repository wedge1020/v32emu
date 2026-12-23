# v32emu

A Vircon32 emulator for the desktop (Linux, macOS, Windows, OpenBSD) and the web browser, on SDL3.
The console itself is `v32core`, the library in v32sim's `core/`, so it behaves as v32sim does.

**State: phases 1 to 4 of the plan.** It plays cartridges natively and in a browser, with v32io's keyboard and mouse and
v32dev's storage and serial devices. Missing so far: v32sim's debugger, the IDE, a Windows build. See "Tested" for what was run where.

## Build

It needs a v32sim source tree, 20261223 or later: in `v32sim/` (a git submodule does well), beside it, or `V32SIM=DIR`.

```
git submodule add https://github.com/wedge1020/v32sim      # once, in the repository
git clone --recurse-submodules ...                         # for everyone after that
```

```
make                        # build/native/v32emu, v32emu-headless      (SDL3 through pkg-config, or SDL3=PREFIX)
make headless               # only the test program: no SDL needed

tools/sdl3-web.sh SDL_SOURCE PREFIX                  # once: SDL3 for the web, with Emscripten
make web EMCC=emcc SDL3_WEB=PREFIX                   # build/web/
```

`build/web/v32emu.html` is the whole emulator in one file, which can be opened from disk. `index.html` and `embed.js` are for a
web server. **Pages for one cartridge, pages with fewer controls, one emulator for the pages of many people:
[docs/WEB.md](docs/WEB.md)**, and `tools/v32page.py` makes them.

Use Emscripten 4.0 or later (tried: 4.0.9). Ubuntu's 3.1.6 is too old for SDL3.

## Use

```
v32emu [-B BIOS.v32] [-M CARD.memc] [options] [GAME.v32]

  --panel               start with the debug panel open
  --features=LIST       only these of open,restart,panel,random,trace,fullscreen,devices; or -panel,-trace: all but these
  --fixed-rng[=N]       the same random numbers (seed N, default 1) and clock in every run (F6)
  --host-math           float instructions as this computer does them, not the same everywhere
  --v32kbd[=PORT]       a v32io keyboard on gamepad port PORT (0-3, default 0)
  --v32mouse[=PORT]     a v32io mouse on port PORT (default 1)
  --mouse-counts=N      how far the mouse moves for one step, 1-16 (default 2)
  --v32dev-host=N=SPEC  channel N (0-3) of v32dev in the memory card
  --v32trace[=PREFIX]   record from the start (F7 switches it on and off, F8 sets a marker)
  --v32trace-meta=FILE  --v32trace-labels=FILE  --v32trace-norestart  --v32trace-continue
```

The BIOS is `-B`, else `$V32BIOS`, else `StandardBios.v32` beside the program. ROMs can also be dropped on the window.
Each cartridge gets its own memory card among your files (in a browser: kept in its IndexedDB, with buttons to save it to a
file and load it back). The browser page starts with StubBios, and remembers another BIOS once you open one.

| Gamepad 1 | key | | |
|---|---|---|---|
| directions | arrows | Start | Enter |
| A, B | X, Z | X, Y | S, A |
| L, R | Q, W | | |

Controllers take gamepads 1 to 4 in the order found. F2 restarts, F6 to F8 are described below, F11 is full screen, Esc quits (not in a browser).

## v32io: keyboard, mouse, storage, serial
For programs written with the libraries of the v32io project. The devices are v32sim's (`devices/`), the options have the
same names, and nothing needs a patched emulator or an adapter.

**Keyboard and mouse.** `Ctrl+Alt+K` puts a `v32kbd` on gamepad 1, 2, 3, 4 and none in turn, `Ctrl+Alt+M` does the same with a
`v32mouse`; or start with `--v32kbd=3 --v32mouse=2` (ports count from 0: port 3 is gamepad 4, where the v32io demos look).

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

The key left of `1` (`` ` ``) opens it beside the picture. `1` to `4` choose the page:

1. **CPU**: registers (those that changed are yellow), and the code from IP on, disassembled
2. **Memory**: PgUp and PgDn scroll, Home goes to the next region (RAM, BIOS, cartridge, memory card)
3. **Ports**: every IOPort by name
4. **Load**: CPU and GPU load with their history, and for cycles, GPU pixels, draws, sound channels and the time a frame costs this
   computer: now, average, 95th percentile and peak since the cartridge started. Also how many frames missed their WAIT or
   had draws dropped, and in which frame the peaks were. `R` starts the figures anew

`P` pauses; then `N` runs one frame and `I` one instruction. For breakpoints and everything beyond that there is v32sim.

## Runs that repeat
The console's random generator starts at 1 each time. Games differ from run to run because they seed it from the clock, or from
the frame in which a button is pressed. F6 or `--fixed-rng[=N]` gives them seed N whatever they ask for; with the option, or
after a restart, the clock starts at a fixed date too.

Float results and rotated drawing are the same on every computer and browser. `--host-math` leaves them to the computer, as the stock
ConsoleLogic does: for comparing with a ConsoleLogic built on the same machine.

## V32TRACE
For cartridges made by a translator (SYStoV32): with `NAME.v32trace.meta` and `NAME.labels.txt` beside `NAME.v32`, F7 starts and
stops a recording and F8 sets a marker, as in the DesktopEmulator's recorder patch. The recorder is v32sim's (spec 2.5), and writes the
same `.trace.txt`, `.traps.txt` and `.blocks.txt`. They go to `Traces/` among your files, with a copy named `NAME_latest`; `--v32trace=PREFIX`
names them yourself. In a browser, open the three files together (or press Record trace and pick two); stopping downloads the results.

F7 records from that moment. For a recording whose `V32_INPUT=` line can be replayed, start with `--v32trace`, or press F2 after F7.

## Tests

`make test ORACLE=DIR [V32SIM_BUILT=DIR] [BASELINE=DIR] [V32IO=DIR TC=DIR] [WEB=1]`. `ORACLE` is made by v32sim's `tools/oracle/build.sh`, `BASELINE`
by `tests/baseline.sh V32SIM_BINARY DIR` from two games.

- `tests/cpu.sh`: generated programs (opcodes on odd values, CPU errors, code in RAM) against v32sim and the stock ConsoleLogic
- `tests/gpu.sh`: random drawing, each frame's picture against v32sim's
- `tests/trace.sh`: V32TRACE files against v32sim's, on small carts of its own and, if given, translated ones
- `tests/compare.sh`: two games with scripted input: screenshots, sound, all of RAM, memory card, load per frame

### Tested (2026-12-23)
All of the above match exactly on Linux x86-64 (gcc) and in WebAssembly under Node. The version before (same console code, other
layout) also did on ARM64 (gcc, under qemu). Pages were run in Chromium at 60 fps. The user has played `v32emu.html` with sound.
Not run yet: macOS, Windows and OpenBSD builds, Firefox, Safari, phones, real controllers.

## Known limits
- The page has not been translated, nor has this file.

BSD 3-clause license. The console library brings math functions of Arm and Sun (`v32sim/core/math/README.md`). StubBios, built into the
pages, has the texture and sound of Vircon32's StandardBios (Copyright 2021-2024 Carra, BSD 3-clause). `embed.js` begins with these notices.
