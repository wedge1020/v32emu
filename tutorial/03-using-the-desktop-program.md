**English** | [Español](03-using-the-desktop-program.es.md) | [Français](03-using-the-desktop-program.fr.md)

# 3. Using the desktop program

This chapter is the manual of `v32emu`, the window program: how to start it, its options and keys, where it keeps files,
controllers and the extra devices, the debug panel, the debugger and the recorder. Most of it applies to the web page too,
which is the same code; where the page differs, chapters [7](07-building-for-the-web.md) to [9](09-inside-the-page.md) say
how.

On Linux under a virtual X server (Xvfb), with simulated key presses, the panel, the debugger, the recorder key, the
keyboard device, the Spanish texts and a new memory card were tried. The rest is taken from `host/*.c`. Real controllers,
a real mouse, drag and drop, sound, macOS and Windows were not tried.

## Contents

- [Starting it](#starting-it)
  - [The BIOS](#the-bios)
  - [All options](#all-options)
  - [Language](#language)
- [Keys](#keys)
- [Loading files](#loading-files)
- [Memory cards](#memory-cards)
- [Gamepads](#gamepads)
- [Keyboard and mouse devices](#keyboard-and-mouse-devices)
- [v32dev: storage and serial](#v32dev-storage-and-serial)
- [The debug panel](#the-debug-panel)
  - [1 CPU](#1-cpu)
  - [2 Memory](#2-memory)
  - [3 Ports](#3-ports)
  - [4 Load](#4-load)
- [Restricting features](#restricting-features)
- [Runs that repeat](#runs-that-repeat)
  - [Fixed random numbers and clock](#fixed-random-numbers-and-clock)
  - [Host math](#host-math)
- [The debugger in the window](#the-debugger-in-the-window)
- [V32TRACE recording](#v32trace-recording)
- [Try it](#try-it)

## Starting it

```sh
build/native/v32emu -B ../v32sim/bios/StubBios.v32 game.v32
```

The window opens at twice the console's resolution, 1280 x 720, and can be resized. The picture keeps its shape, with black
bars where needed. It is scaled as sharp pixel art; a window smaller than 640 x 360 is filtered smoothly instead, so that no
lines of pixels get lost. Emulation runs at 60 frames per second whatever the screen's refresh rate; after a stall of more
than about four frames it does not try to catch up.

The title of the window is the cartridge's file name. Short notices (a controller found, a recording started, an error)
appear for six seconds at the bottom of the picture.

### The BIOS

Vircon32 does nothing without a BIOS. The program takes the first of:

1. `-B FILE`
2. the environment variable `V32BIOS`
3. `StandardBios.v32` in the directory of the program itself (not the current directory)

Nothing is installed beside a freshly built program, so either copy your `StandardBios.v32` to `build/native/`, or set

```sh
export V32BIOS=$HOME/projects/v32sim/bios/StubBios.v32
```

StubBios shows no logo, so the cartridge starts at once. Without any BIOS the window says
`No BIOS: use -B, or drop StandardBios.v32 on the window`. A cartridge named on the command line is discarded in that case:
drop the BIOS, then the cartridge.

### All options

| option | meaning |
|---|---|
| `-B FILE` | the BIOS |
| `-M FILE` | the memory card, instead of the per-cartridge one. It is made if it is not there |
| `--panel` | start with the debug panel open |
| `--features=LIST` | allow only some things ([below](#restricting-features)) |
| `--fixed-rng[=N]` | the same random numbers (seed `N`, default 1) and clock in every run |
| `--host-math` | float instructions as this computer does them |
| `--v32kbd[=PORT]` | a v32io keyboard on gamepad port `PORT`, 0 to 3, default 2 |
| `--v32mouse[=PORT]` | a v32io mouse on port `PORT`, default 3 |
| `--mouse-counts=N` | how far the real mouse moves for one step of the v32mouse, 1 to 16, default 2 |
| `--v32dev-host=N=SPEC` | a storage or serial device on v32dev channel `N`, 0 to 3 |
| `--v32trace[=PREFIX]` | record from the start |
| `--v32trace-meta=FILE`, `--v32trace-labels=FILE` | where the recorder's two input files are |
| `--v32trace-norestart`, `--v32trace-continue` | what the recorder does at a trap |
| `--lang=en\|es\|fr` | the language of v32emu's own texts |
| a name not starting with `-` | the cartridge |

There is no `--help` option as such: any option the program does not know, `--help` included, prints the usage text and exits
with status 1.

### Language

v32emu's own texts (notices, the panel, the usage text) exist in English, Spanish and French. The choice is, in order:
`--lang=es`, the environment variable `V32EMU_LANG`, the languages the operating system says you prefer (the first of them
that is one of the three). Only the first two letters count, so `fr_FR.UTF-8` is French, and anything unknown is English.

```sh
V32EMU_LANG=es build/native/v32emu game.v32
build/native/v32emu --lang=fr --help
```

The debugger is v32sim's own code and answers in English, as do most messages about a file that cannot be loaded.

## Keys

| key | does |
|---|---|
| arrows, Enter | gamepad 1: directions, Start |
| X, Z | buttons A, B |
| S, A | buttons X, Y |
| Q, W | buttons L, R |
| `` ` `` (left of `1`) | debug panel on and off |
| F2 | restart (power off and on) |
| F6 | fixed random numbers on and off |
| F7, F8 | recording on and off; set a marker |
| F9 | debugger: stop, or continue |
| F10, Shift+F10, Ctrl+F10 | debugger: `next`, `step`, `finish` |
| F11 | full screen on and off |
| Ctrl+Alt+K, Ctrl+Alt+M | move the v32kbd or v32mouse to the next port |
| Esc | quit |
| with the panel open: 1 to 4 | choose the page |
| with the panel open: P, then N or I | pause; while paused, one frame or one instruction |

The gamepad keys are taken by position (SDL *scancodes*, the physical key, whatever letter your layout prints on it), so
on a French AZERTY keyboard button B is the key marked W.

## Loading files

A cartridge or a BIOS can be dropped on the window. The program tells them apart by their first eight bytes (`V32-BIOS`),
not by name. Either way the console is powered on again with the new file. A cartridge that cannot be used is taken out
again, and the reason is shown.

## Memory cards

With no `-M`, every cartridge gets its own card, named after the cartridge file (`game.v32` gets `game.memc`), in the
directory SDL gives an application for its data. On Linux:

```text
~/.local/share/v32tools/v32emu/game.memc
```

(`$XDG_DATA_HOME` changes the start of that path. On macOS and Windows SDL uses the usual places of those systems; not
tried.) The card is made blank the first time and written as the program saves, at the end of the frame.

> [!IMPORTANT]
> The card is chosen by **file name only**. Two different cartridges that are both called `game.v32`, such as two students'
> submissions, share one card. Use `-M` to keep them apart.

`-M card.memc` uses one file for whatever is loaded, and makes it if it is not there. A blank card is the eight bytes
`V32-MEMC` followed by 1 MiB of zeros, so a script can make one too:

```sh
{ printf 'V32-MEMC'; head -c 1048576 /dev/zero; } > card.memc
```

## Gamepads

Gamepad 1 is always connected and always answers to the keyboard (unless a v32kbd has taken the keyboard). Controllers that
SDL recognizes take gamepads 1 to 4 in the order they are found, so the first one shares gamepad 1 with the keys. Unplugging
one disconnects its gamepad, except gamepad 1. A notice gives the port and the controller's name.

Buttons are mapped **by position**, as on a SNES pad, not by the letters printed on your controller:

| Vircon32 | controller |
|---|---|
| A | right face button |
| B | bottom face button |
| X | top face button |
| Y | left face button |
| L, R | shoulder buttons |
| Start | Start |
| directions | d-pad, or left stick pushed about half way |

## Keyboard and mouse devices

Vircon32 has four gamepad ports and no keyboard. The v32io project defines a keyboard (**v32kbd**) and a mouse
(**v32mouse**) that occupy gamepad ports and send their data as button states, so programs written with its libraries need no
change to the console. Ports are numbered from 0 in options and notices count gamepads from 1: `--v32kbd` alone is
`--v32kbd=2`, the third gamepad. The mouse defaults to port 3, the fourth.

`Ctrl+Alt+K` cycles the keyboard through gamepads 3, 4, 1, 2 and none; `Ctrl+Alt+M` cycles the mouse through 4, 1, 2, 3 and
none. A port taken by the other device is skipped, and controllers move to the ports that are left.

With a keyboard attached, every key goes to the program, F2 and Esc included. v32emu's own keys then work with the **left**
Ctrl and Alt held (`Ctrl+Alt+F2`, `` Ctrl+Alt+` ``, `Ctrl+Alt+P`), or while paused. Typed characters follow your system's
keyboard layout, so `ñ`, `é` and dead keys arrive as characters.

With a mouse attached, click the picture to give it the pointer (that click is not passed on); `Ctrl+Alt` gives it back, as
does switching to another window.

## v32dev: storage and serial

**v32dev** is a protocol by which a program talks to the outside through a mailbox in the last 64 KiB of the memory card.
v32emu provides the other end itself. So a card must be present, and those 64 KiB must be empty; otherwise a notice says so
and the devices are not there. None of the mailbox traffic is written to the card file.

| SPEC | what the program gets |
|---|---|
| `storage:FILE[,bytes][,ro][,sector=N][,create=SECTORS]` | a disk backed by `FILE`: four bytes of the file to a word, or one with `bytes`; `ro` is read-only; `create` makes the file if missing |
| `serial:stdio` | the terminal you started v32emu from. Not on Windows |
| `serial:tcp=PORT` | a TCP port on 127.0.0.1 only, one client at a time |
| `serial:echo[,hup=N]` | the program's own output back |
| `serial:host` | a terminal under the picture; web page only |

```sh
build/native/v32emu --v32dev-host=0=storage:disk.img,create=64 --v32dev-host=1=serial:tcp=4000 game.v32
# in another terminal:
nc 127.0.0.1 4000
```

The variables `V32DEV_SERVER=1` and `V32DEV_CH0` to `V32DEV_CH3` do the same, as in the DesktopEmulator's v32io patch.

## The debug panel

`` ` `` opens a panel to the right of the picture; the window widens if the screen has room. The panel only looks: reading
never changes the machine.

### 1 CPU

The 16 registers in hexadecimal and signed decimal, and as a float when the bits could plausibly be one. A register that
changed since the instruction pointer last moved is yellow. Below them, the instruction pointer, the cycle within the frame,
and the code from that address on, disassembled.

### 2 Memory

93 words, three to a line. `PgUp` and `PgDn` scroll by a screenful; `Home` jumps to the start of the next region: RAM
(`00000000`), BIOS (`10000000`), cartridge (`20000000`), memory card (`30000000`). Dashes mark addresses with nothing behind
them.

### 3 Ports

Every IOPort with its number, name and value. `PgUp` and `PgDn` scroll.

### 4 Load

This page says how close a program is to the console's limits. Two graphs show CPU and GPU load over the last 160 frames.
Under them is a table:

| row | what it counts in one frame | the console's limit |
|---|---|---|
| CPU %, cycles | instructions executed | 250000 |
| GPU %, pixels | pixels the GPU was charged for | 2073600 (9 screens) |
| draws | drawing commands | |
| sounds | sound channels playing | 16 |
| host ms | milliseconds **your computer** spent emulating and painting the frame | about 16.6 to keep 60 fps |

| column | meaning |
|---|---|
| now | the last frame (for host ms, a smoothed value) |
| avg | the mean over all frames measured |
| p95 | the 95th percentile: 95 of 100 frames were at or below this. It comes from a histogram of 1000 bins, so it is rounded up to a thousandth of the limit |
| peak | the largest single frame |

The average tells you the normal cost, p95 what a bad moment looks like, and the peak whether there ever was a spike, such as
loading a level. A program can average 20 % and still stutter because its peak is 100 %.

Under the table: the number of frames measured; **missed WAIT**, frames that ran out of cycles before the program executed
`WAIT`, so its logic took more than 1/60 second; **dropped draws**, frames in which the GPU's budget ran out and draw
commands were discarded; the frames in which the CPU and GPU peaks happened; the frame number and the host's frame rate; and
the number of screen clears and texture changes in the last frame.

Measuring starts with the first frame of the cartridge, so the BIOS logo does not count, and starts anew at a restart or when
you press `R`.

## Restricting features

`--features` takes a list of names: `open`, `restart`, `panel`, `random`, `trace`, `fullscreen`, `devices`, `debugger`.

```sh
build/native/v32emu --features=restart,fullscreen game.v32        # only these
build/native/v32emu --features=-debugger,-trace game.v32          # all but these
```

A feature left out loses its key: `open` is drag and drop, `panel` covers the panel, pause and stepping, `devices` the two
`Ctrl+Alt` cycles, and so on. Options on the command line still work. It tidies a kiosk or a demonstration; it is not a lock.

## Runs that repeat

### Fixed random numbers and clock

The console's random generator starts from 1 at each power-on. Games differ from run to run because they seed it from the
clock, or from the frame in which you press a button. `--fixed-rng[=N]`, or F6, makes the console use seed `N` whatever the
program writes. With the option, or after a restart following F6, the clock also starts at a fixed date (year 2026, day 0,
second 0).

### Host math

By default float results and rotated drawing are the same on every computer and browser ([chapter
2](02-building.md#compile-flags-and-determinism)). `--host-math` computes them with your system's math library and compiler
behaviour, as the stock ConsoleLogic does. Use it to compare with a ConsoleLogic built on the same machine.

## The debugger in the window

F9 stops the program and opens v32sim's debugger in a text area below the picture. The commands, their abbreviations and
answers are v32sim's: `help`, `break`, `watch`, `step`, `next`, `finish`, `until`, `list`, `backtrace`, `locals`, `print`,
`x`, `set`, `asm`, `save`, `restore` and the rest. [Chapter 15](15-the-debugger.md) treats it in full.

- While the program is stopped, what you type is for the debugger. While it runs, for the program.
- Up and Down recall earlier commands, PgUp and PgDn scroll the text, Esc clears the line, Enter on an empty line repeats the
  last step.
- F2 restarts and keeps the breakpoints, so you can catch something that happens at the very start.
- `quit` closes the debugger; the program continues.
- Names and source lines come from the debug files that v32as, v32cc and v32lua write with `-g`, looked for beside the
  cartridge and in `obj/`.

While the debugger is open the program runs on the debugger's CPU, with the same results, more slowly, and still far faster
than the console.

## V32TRACE recording

This is for cartridges produced by a translator such as SYStoV32. The recorder needs two files beside the cartridge,
`NAME.v32trace.meta` and `NAME.labels.txt`, which the translator writes. Then F7 starts and stops a recording, and F8 puts a
marker in it; `REC` shows in the corner meanwhile. The result is `.trace.txt`, `.traps.txt` and `.blocks.txt`, in the
`Traces/` directory beside the memory cards, named after the cartridge and the time, plus a copy named `NAME_latest`.
`--v32trace=PREFIX` chooses the names yourself (and makes no `latest` copy).

For a cartridge without those files, F7 only shows `Not recording: ...`. F7 records from that moment on. If you want a
recording whose input line can be replayed from the start, use `--v32trace`, or press F2 after F7.

## Try it

1. Start any cartridge with `--panel`, press `4`, and watch CPU % while you play. Press `R` and note how the peak falls to the
   current level.
2. Press `P`, then `1`, then `I` a few times. The disassembly moves down one instruction each time, and the registers that
   instruction wrote turn yellow. `N` advances a whole frame.
3. Press F9, type `backtrace`, then `continue`. The text area shows where the program was, and the game goes on.
4. Run `build/native/v32emu --lang=es --panel game.v32`. The page names and load figures are in Spanish.
5. Start with `-M new.memc`. The file appears, 1048584 bytes long; compare it with the one the command above makes (`cmp`).
6. Start with `--v32kbd` and press F2: nothing restarts, because the key went to the program. `Ctrl+Alt+F2` restarts.

Previous: [Building the desktop program](02-building.md) · Up: [Contents](README.md) · Next: [The headless program and the tests](04-headless-and-tests.md)
