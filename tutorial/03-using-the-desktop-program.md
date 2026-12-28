**English** | [Español](03-using-the-desktop-program.es.md) | [Français](03-using-the-desktop-program.fr.md)

# 3. Using the desktop program

This chapter is the manual of `v32emu`, the window program: how to start it, its options and keys, the menu, where it keeps
files and memory cards, controllers and the extra devices, the debug panel, the debugger and the recorder. Most of it applies to the web page too,
which is the same code; where the page differs, chapters [7](07-building-for-the-web.md) to [9](09-inside-the-page.md) say
how.

On Linux under a virtual X server (Xvfb), with simulated keys and mouse clicks, the menu, save states, memory cards, the
folders and the settings were run by `tests/menu/menu.py` ([chapter 4](04-headless-and-tests.md)); the panel, the debugger,
the recorder key, the keyboard device and the Spanish texts were tried the same way; controllers were simulated ones. The rest is
taken from `host/*.c`. The project's user has built the program on macOS and played with a Bluetooth controller. A real mouse,
drag and drop and sound were not tried, and Windows only under Wine.

## Contents

- [Starting it](#starting-it)
  - [The BIOS](#the-bios)
  - [All options](#all-options)
  - [Language](#language)
- [Keys](#keys)
- [Loading files](#loading-files)
- [The menu](#the-menu)
  - [Moving in it](#moving-in-it)
  - [Its pages](#its-pages)
  - [Save states](#save-states)
- [Your files](#your-files)
  - [The settings file](#the-settings-file)
- [Memory cards](#memory-cards)
  - [Which card a game gets](#which-card-a-game-gets)
  - [Changing the card while the game runs](#changing-the-card-while-the-game-runs)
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
  - [Turbo](#turbo)
- [The debugger in the window](#the-debugger-in-the-window)
- [V32TRACE recording](#v32trace-recording)
- [Inside: the menu and the files](#inside-the-menu-and-the-files)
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
appear for six seconds at the bottom of the picture. Started without a cartridge, the program runs the BIOS with the
[menu](#the-menu) open. After [`make install` or `make sysinstall`](02-building.md#installing) the command is just `v32emu`.

### The BIOS

Vircon32 does nothing without a BIOS. The program takes the first of:

1. `-B FILE`
2. the environment variable `V32BIOS`
3. the one in the [settings](#the-settings-file), `bios=`: chosen in the menu, or the first `StandardBios.v32` that was found
4. `StandardBios.v32` in the directory of the program itself (not the current directory)
5. `StandardBios.v32` in `~/.local/v32emu/bios/`, the place for BIOSes of your own; the menu lists every `.v32` there
6. where the stock emulator has it: `/usr/local/Vircon32/Emulator/Bios/StandardBios.v32` (with another `PREFIX` at build
   time, under that), or the same relative to the program, `../Vircon32/Emulator/Bios/`
7. the StubBios that was installed with v32emu

The first two are taken as given: if the file is not a BIOS, nothing else is tried. StubBios shows no logo, so the cartridge
starts at once. A program built and not installed has only the places 1 to 6, so on a computer without the stock emulator set

```sh
export V32BIOS=$HOME/projects/v32sim/bios/StubBios.v32
```

At the first start the file that was found is written into the settings, so the BIOS stays the same until you choose another one. If
that file is gone, the search begins again. **Options**, **BIOS** in the menu shows the file in use, lists those in the places above
and opens any other. A new BIOS means a new start: the console is powered on again, with the cartridge that was in. If the file is not a
BIOS, or does not load, the old one stays.

Without any BIOS the window says `No BIOS: use -B, or drop StandardBios.v32 on the window`. A cartridge named on the command
line is discarded in that case: drop the BIOS, then the cartridge.

### All options

| option | meaning |
|---|---|
| `-B FILE` | the BIOS |
| `-M FILE` | the memory card, instead of each game's own. It is made if it is not there |
| `--panel` | start with the debug panel open |
| `--features=LIST` | allow only some things ([below](#restricting-features)) |
| `--fixed-rng[=N]` | the same random numbers (seed `N`, default 1) and clock in every run |
| `--host-math` | float instructions as this computer does them |
| `--turbo` | up to 500000 cycles a frame, twice what the console has ([turbo](#turbo)) |
| `--ide [FOLDER...]` | the IDE in your browser, with these folders as projects ([docs/IDE.md](../docs/IDE.md#on-your-own-computer-v32emu---ide)). With it: `--no-browser`, `--ide-port=N`, `--ide-files=DIR` |
| `--version` | print the versions of v32emu, of the v32sim inside it, of SDL3 and of the compiler, and end. **Options** in the menu shows them too |
| `--v32kbd[=PORT]` | a v32io keyboard on gamepad port `PORT`, 0 to 3, default 2 |
| `--v32mouse[=PORT]` | a v32io mouse on port `PORT`, default 3 |
| `--mouse-counts=N` | how far the real mouse moves for one step of the v32mouse, 1 to 16, default 2 |
| `--v32dev-host=N=SPEC` | a storage or serial device on v32dev channel `N`, 0 to 3 |
| `--v32trace[=PREFIX]` | record from the start |
| `--v32trace-meta=FILE`, `--v32trace-labels=FILE` | where the recorder's two input files are |
| `--v32trace-norestart`, `--v32trace-continue` | what the recorder does at a trap |
| `--lang=en\|es\|fr` | the language of v32emu's own texts, the menu included |
| a name not starting with `-` | the cartridge |

There is no `--help` option as such: any option the program does not know, `--help` included, prints the usage text and exits
with status 1.

### Language

v32emu's own texts (the menu, notices, the panel, the usage text) exist in English, Spanish and French. The choice is, in
order: `--lang=es`, the environment variable `V32EMU_LANG`, the language chosen in the menu, the languages the operating system says you prefer (the first of them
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
| F2, Ctrl+R | restart (power off and on) |
| F3 | [CPU and GPU over the picture](#cpu-and-gpu-over-the-picture) on and off |
| F6 | fixed random numbers on and off |
| F7, F8 | recording on and off; set a marker |
| F9 | debugger: stop, or continue |
| F10, Shift+F10, Ctrl+F10 | debugger: `next`, `step`, `finish` |
| F11, Ctrl+F | full screen, and back to the window as it was |
| Ctrl+1, Ctrl+2, Ctrl+3 ... | the window 640 x 360 times 1, 2, 3 (to 9), from the full screen too. What is too large for the screen becomes the largest that fits. With a v32kbd: Ctrl+Alt+1 and so on; while the debug panel is open, Ctrl+Alt+1 to 4 are its pages |
| Esc | the [menu](#the-menu); Esc again goes on with the game |
| Ctrl+Esc | the menu, also while the program or the debugger has the keyboard |
| Ctrl+Alt+K, Ctrl+Alt+M | move the v32kbd or v32mouse to the next port |
| with the panel open: 1 to 4 | choose the page |
| with the panel open: P, then N or I | pause; while paused, one frame or one instruction |

The gamepad keys are taken by position (SDL *scancodes*, the physical key, whatever letter your layout prints on it), so
on a French AZERTY keyboard button B is the key marked W. The gamepad's keys can be changed in the menu. To leave the
program, choose **Quit** in the menu or close the window.

## Loading files

A cartridge or a BIOS can be dropped on the window. The program tells them apart by their first eight bytes (`V32-BIOS`),
not by name. Either way the console is powered on again with the new file. A cartridge that cannot be used is taken out
again, and the reason is shown. A cartridge can also be chosen in the menu, from the list of those played last or from a list
of files.

## The menu

Esc, or the Back button of a controller (Guide too), stops the game and opens a menu over the picture.

| main page | does |
|---|---|
| **Go on playing** | closes the menu (**Close the menu** without a cartridge) |
| **Restart (F2, Ctrl+R)** | power off and on |
| **Cartridge** | a page: load one, take it out, those played last |
| **Memory card** | a page: [which card is in](#memory-cards) |
| **Save the state**, **Load the state** | [nine slots](#save-states) for each cartridge; Left and Right choose the slot |
| **Controls**, **Picture and sound**, **Options** | pages |
| **Save a picture of the screen** | a 640 x 360 picture, as the console draws it, into `screenshots/` |
| **Quit** | ends the program |

### Moving in it

| keyboard | controller | mouse | does |
|---|---|---|---|
| Up, Down | d-pad | move, wheel | choose a line |
| Enter, Space | bottom button, Start | left click | do it, or open the page |
| Left, Right | d-pad | | change the value of a line that shows `< >` when chosen |
| Esc, Backspace | right button | right click | back; from the main page, to the game |
| PgUp, PgDn, Home, End | | | jump |
| a letter or digit | | | the next line that begins with it |
| | Back, Guide | | close the menu from any page |

When the menu closes, keys and buttons that are still held are not passed to the game until all are let go, so the Enter that
chose **Go on playing** does not press Start.

### Its pages

| page | lines |
|---|---|
| **Cartridge** | **Load a cartridge** (a list of files), **Take it out**, up to nine **Played last**, **Forget this list** |
| **Memory card** | **Now:** the file in use; **Each game its own card, made by itself**; **Another card**; **A new, empty card**; **No card** |
| **Controls** | which gamepad the keyboard plays; which controller is on which gamepad ([kept](#gamepads)); **Keys** and **Controller buttons** (choose a line, then press the new one); **Keys and buttons as they were at first**; the v32io keyboard and mouse, and how far the mouse moves for one step |
| **Picture and sound** | full screen, size of the window, smooth picture, sound, volume |
| **Options** | language, [BIOS](#the-bios), [CPU and GPU over the picture](#cpu-and-gpu-over-the-picture), debug panel, **Stop in the debugger**, fixed random numbers, this computer's float arithmetic, [turbo](#turbo), record a V32TRACE; the folder of your files and the version |

A key or button that another function already has changes places with it. Esc, F1 to F12 and the key left of `1` stay
v32emu's own, and Back and Guide stay the menu's. The list of files shows folders and the files of the wanted kind (`.v32`,
`.memc`), not those whose names begin with a dot; `../` goes up.

### Save states

A save state is the whole console in one file, `states/GAME-N.state`, in v32sim's format: **Load the state** puts it back, and
so does `restore FILE` in the debugger. It is bound to the BIOS and the cartridge that wrote it; with others the notice is
`Slot N does not go with this cartridge and BIOS`. The files are named after the cartridge's file name, so two games both
called `game.v32` use the same nine names.

> [!WARNING]
> A state holds the memory card too. Loading it puts the card back as it was at that moment, and that is **written to the card
> file**: what the game saved after the state was made is gone.

## Your files

Everything v32emu writes for you is in one folder, `~/.local/v32emu/` (on Windows `%APPDATA%\v32tools\v32emu\`),
or the folder named by the environment variable `V32EMU_HOME`. It is made when needed.

| in it | what |
|---|---|
| `~/.local/v32emu/bios/` | BIOSes of your own; the menu lists them |
| `~/.local/v32emu/cards/` | memory cards |
| `~/.local/v32emu/states/` | save states |
| `~/.local/v32emu/screenshots/` | pictures saved from the menu (`.png`; `.bmp` with an SDL older than 3.4) |
| `~/.local/v32emu/traces/` | V32TRACE recordings |
| `~/.local/v32emu/projects/`, `.../ide/` | what the IDE (`--ide`) makes: new projects; their options and breakpoints, the list of projects, the cartridge last run in the window |
| `~/.local/v32emu/settings` | the BIOS, and what was set in the menu |
| `~/.local/v32emu/gamecontrollerdb.txt` | only if you put it there: [controllers](#gamepads) that SDL does not know |

Nothing goes into the directory the program is started in.

`V32EMU_HOME` gives each of several setups its own of all these, for instance one a student on a shared account:

```sh
V32EMU_HOME=$HOME/marking/ann v32emu ann/game.v32
```

`make uninstall` and `sysuninstall` leave this folder alone.

### The settings file

`~/.local/v32emu/settings` is plain text, one `name=value` a line, made at the first start. It can be changed by hand while v32emu is not
running; comments and empty lines stay. After a cartridge was loaded once and nothing changed, below a comment with the names:

```text
bios=/usr/local/Vircon32/Emulator/Bios/StandardBios.v32
card.game=One
recent.0=/tmp/.../one/game.v32
```

The menu keeps the language, the BIOS, full screen, window size, smooth picture, sound and volume, the debug panel, which gamepad the
keyboard plays, the gamepad of each controller, keys and buttons, the folder last browsed and the cartridges played last. It does not keep what makes a run
differ from another: fixed random numbers, float arithmetic, recording, the v32io devices, a card other than the game's own.
What the command line says goes first and is not kept.

A file `/usr/local/Vircon32/v32tools/v32emu/settings` (with another `PREFIX` at build time, under that) holds the same lines for
everyone on the computer, for instance `bios=` in a lab. v32emu only reads it, and a user's own line goes first. `make install` does
not make one.

## Memory cards

### Which card a game gets

With neither `-M` nor a choice in the menu, every cartridge has its own card in `~/.local/v32emu/cards/`, made empty the first time and
written at the end of each frame in which the game saved. `game.v32` gets `game.memc`.

The first game to use a name owns it: the title in its ROM definition is noted in the settings (`card.game=One` above). If
another cartridge with the same file name and **another title** comes, it gets `game (TITLE).memc`, so that two students'
submissions, both called `game.v32`, do not read each other's saves, provided their titles differ. With equal titles they
share the card; use `V32EMU_HOME` or `-M` then. A program whose title you change starts with an empty card; the old one can be
chosen in the menu.

Cards of v32emu before 20261224 were in `~/.local/share/v32tools/v32emu/` (or under `$XDG_DATA_HOME`). Such a card is
**copied** to `~/.local/v32emu/cards/` when its cartridge is next played, unless there is one already or `V32EMU_HOME` is set.

`-M card.memc` uses one file for whatever is loaded, and makes it if it is not there. A blank card is the eight bytes
`V32-MEMC` followed by 1 MiB of zeros, so a script can make one too:

```sh
{ printf 'V32-MEMC'; head -c 1048576 /dev/zero; } > card.memc
```

A file that is not of that size and beginning is **refused and left as it is**, and the game plays without a card:
`This file is not a memory card: playing without one`. An empty file is made into a card. If none can be made, the notice is
`Could not make a memory card: progress will not be saved`.

### Changing the card while the game runs

In the menu, **Memory card** takes the card out, puts another in, or makes a new empty one (`game-2.memc`, and so on), and the
game goes on without a restart. By the Vircon32 specification a card may come and go while the console is on: the program reads
the IOPort `MEM_Connected` to know whether one is there. What the game had written stays in the old card's file. A program that
looks at the card only when it starts does not notice the change, and saves what it has in RAM to the new card.

A card chosen this way (or with `-M`) stays in, also for the next cartridge, until v32emu ends or **Each game its own card** is
chosen.

## Gamepads

The keyboard plays gamepad 1 at first, which is therefore always connected (unless a v32kbd has taken the keyboard). Controllers that
SDL recognizes take gamepads 1 to 4 in the order they are found, so the first one shares gamepad 1 with the keys. Unplugging
one disconnects its gamepad, except the one the keyboard plays; if it comes back, it has the same gamepad again. A notice gives the
gamepad and the controller's name. Back and Guide open the menu.

**Controls** in the menu decides who plays what:

- **The keyboard plays**: gamepad 1 to 4, or none (**no**).
- **Controller of gamepad 1** to **4**: Left and Right go through the controllers that are connected, and **none**. A controller that was
  on another gamepad changes places with the one that was here. Two of the same name are told apart by a number.

This is kept, and is as it was the next time: the settings then have a line for each controller that was connected,

```text
controller.030081b8de2800000112000001000000=2 Xbox Wireless Controller
```

The number after `=` is the gamepad, 0 for none; the name is only for the reader. The long name in front is the controller's serial number if
it tells one (Bluetooth controllers often do), else its kind; a second one of the same kind gets `-2`, in the order in which they are
found. A controller with a gamepad of its own takes it even if another one, which has none, sits there: that one moves to the next free
gamepad. Up to eight controllers can be connected; those without a gamepad wait.

A controller that SDL does not know does nothing. Put a line for it, as the SDL_GameControllerDB project collects them, into
`~/.local/v32emu/gamecontrollerdb.txt`.

At first, buttons are mapped **by position**, as on a SNES pad, not by the letters printed on your controller:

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
Ctrl and Alt held (`Ctrl+Alt+F2`, `` Ctrl+Alt+` ``, `Ctrl+Alt+P`), or while paused. The menu opens with Ctrl+Esc; Windows
keeps that for itself, and there it is Ctrl+Alt+Esc. Typed characters follow your system's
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

Under the table: the number of frames measured; **start-up frames**, those before the program's first `WAIT`, when it sets itself up at 100 %: they are left out of everything above; **missed WAIT**, frames that ran out of cycles before the program executed
`WAIT`, so its logic took more than 1/60 second; **dropped draws**, frames in which the GPU's budget ran out and draw
commands were discarded; the frames in which the CPU and GPU peaks happened; the frame number and the host's frame rate; how much
sound waits to be heard and how often it was interrupted (**gaps**); and the number of screen clears and texture changes in the last frame.

Measuring starts with the first frame of the cartridge, so the BIOS logo does not count, and starts anew at a restart or when
you press `R`.

### CPU and GPU over the picture

The short version, without the panel. **Options** in the menu puts it at the top left, top right, bottom left or bottom right, or nowhere; F3
switches it on and off in the corner chosen last. It is kept for the next time.

```text
CPU  34%  max  71%
GPU  12%  max  40%
```

The first number is the busiest frame of the last half second, the second the busiest since the cartridge started (or `R` on the Load page).
The line turns amber once a frame ran out of cycles, or draws were left out. Two more lines come only when something is wrong on
**your computer's** side: `48 of 60 fps`, it cannot keep up, and `sound gaps: 2`, the sound was interrupted since the cartridge started.
If something looks off, page 4 of the panel has the details. Pictures saved from the menu do not show it. The web page has only the panel.

## Restricting features

`--features` takes a list of names: `open`, `restart`, `panel`, `random`, `trace`, `fullscreen`, `devices`, `debugger`, `menu`.

```sh
build/native/v32emu --features=restart,fullscreen,menu game.v32   # only these
build/native/v32emu --features=-debugger,-trace game.v32          # all but these
```

A feature left out loses its key and its lines in the menu: `open` is drag and drop and the menu's **Cartridge**, **Memory
card** and BIOS; `panel` covers the panel, pause and stepping; `devices` the two `Ctrl+Alt` cycles and the v32io lines; and so
on. Save states, keys, picture, language and **Quit** stay in the menu whatever the list says. Options on the command line
still work.

| for | list | result |
|---|---|---|
| a lab where students play the given cartridge | `-open,-debugger,-trace` | no other cartridge or card; the menu still has states and controls |
| a kiosk | `-menu,-open,-restart,-panel,-debugger,-trace` | no menu; **Esc ends the program**, as does closing the window |

A list without `-` must name `menu`, or there is none. All this tidies a kiosk or a demonstration; it is not a lock.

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

### Turbo

The console runs at most 250000 instructions a frame. With `--turbo`, or **Turbo** in the menu's Options, it is up to 500000, and nothing else
changes: 60 frames a second, the same sound, the same limit for the GPU. A program that does not need more behaves the same, unless it counts
cycles itself. It is for trying out whether a game that stutters only lacks cycles, and for programs that are not (yet) meant for a real console.

A program that needs turbo does not run as well on a real console or in the stock emulator. So that nobody forgets it, turbo is not kept for the
next time, the corner of the picture shows `TURBO`, and percentages still mean a real console's 250000: above 100 %, the program needs turbo.
Switching it starts the measurements again. v32sim's option `--turbo` is something else: it only gets to the same result faster.

## The debugger in the window

F9 stops the program and opens v32sim's debugger in a text area below the picture. The commands, their abbreviations and
answers are v32sim's: `help`, `break`, `watch`, `step`, `next`, `finish`, `until`, `list`, `backtrace`, `locals`, `print`,
`x`, `set`, `asm`, `save`, `restore` and the rest. [Chapter 15](15-the-debugger.md) treats it in full.

- While the program is stopped, what you type is for the debugger. While it runs, for the program.
- Up and Down recall earlier commands, PgUp and PgDn scroll the text, Esc clears the line (Ctrl+Esc opens the menu), Enter on an empty line repeats the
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
`traces/` folder of [your files](#your-files), named after the cartridge and the time, plus a copy named `NAME_latest`.
`--v32trace=PREFIX` chooses the names yourself (and makes no `latest` copy).

For a cartridge without those files, F7 only shows `Not recording: ...`. F7 records from that moment on. If you want a
recording whose input line can be replayed from the start, use `--v32trace`, or press F2 after F7.

## Inside: the menu and the files

The menu is `host/menu.c`, which knows nothing about the emulator, and the pages in `host/main.c` (the section headed "the
menu"). A page is three things:

```c
typedef struct {
    const char *title;                                 // in English: T() is applied when it is shown
    void (*build)(void);                               // calls menu_add() for each line
    void (*act)(int id, int turn);                     // Enter: turn 0; left and right on a MENU_TURN line: -1, 1
} menu_page;
```

`build()` is called again on every drawing and every event, so a page stores no state of its own and always shows how things
are: the slot's **Load the state** greys out because `build` looks for the file, not because someone remembered to update it.
`menu_open()` puts a page on a small stack, `menu_back()` takes it off. `menu_browse()` is a page that lists a folder, and
`menu_capture()` waits for the next key or button. While the menu is open `SDL_AppIterate` runs no frames. To add a line, add
a `menu_add()` to a page's `build` and a case to its `act`, and its text to `host/lang.c` ([chapter 18](18-translating.md)).

The flag `let_up` in `main.c` is what keeps a held Enter from the game: `menu_left()` sets it, and `input()` passes nothing on
until every mapped key and button is up.

`host/files.c` answers where things are: the user's folder, the search for a BIOS (`files_bios`), the card of a cartridge
(`files_card`, `files_usable_card`) and the settings, which are written to `settings.new` and then renamed over the old file.
The web page does not use it; it keeps cards in the browser ([chapter 9](09-inside-the-page.md#memory-cards-in-indexeddb)). A
card is changed by `v32_change_card()` in v32sim's `core/v32core.c`, which unloads the old one, loads the new one and sets
`MEM_Connected`.

## Try it

1. Start any cartridge with `--panel`, press `4`, and watch CPU % while you play. Press `R` and note how the peak falls to the
   current level.
2. Press `P`, then `1`, then `I` a few times. The disassembly moves down one instruction each time, and the registers that
   instruction wrote turn yellow. `N` advances a whole frame.
3. Press F9, type `backtrace`, then `continue`. The text area shows where the program was, and the game goes on.
4. Press Esc, save the state in slot 1, play on, and load it. Then look into `~/.local/v32emu/states/`.
5. Run `V32EMU_HOME=/tmp/h v32emu -B StubBios.v32 game.v32`, quit, and compare `/tmp/h/cards/game.memc` with the file the
   command above makes (`cmp`). For a game that saves nothing at the start they are equal.
6. Start with `--v32kbd` and press F2: nothing restarts, because the key went to the program. `Ctrl+Alt+F2` restarts, and
   `Ctrl+Esc` opens the menu.

Previous: [Building the desktop program](02-building.md) · Up: [Contents](README.md) · Next: [The headless program and the tests](04-headless-and-tests.md)
