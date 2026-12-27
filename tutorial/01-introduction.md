**English** | [Español](01-introduction.es.md) | [Français](01-introduction.fr.md)

# 1. Introduction

v32emu is an alternate, community emulator for the [Vircon32](http://www.vircon32.com/) fantasy console. It runs cartridges in a
window on a desktop computer, in a web page, and with no display at all for tests. This chapter says what the program is made
of, which directory holds what, how it relates to the other projects, and which chapters to read for what you want to do.

The console itself (CPU, registers, IOPorts, instruction set) is not taught here. For that, see
[v32ref](https://github.com/wedge1020/v32ref).

## Contents

- [One console, three front ends](#one-console-three-front-ends)
  - [The console core](#the-console-core)
  - [The window](#the-window)
  - [The web page](#the-web-page)
  - [The headless program](#the-headless-program)
- [Where the code comes from](#where-the-code-comes-from)
- [A map of the repository](#a-map-of-the-repository)
- [How it relates to other projects](#how-it-relates-to-other-projects)
- [Glossary](#glossary)
  - [The console and the emulator](#the-console-and-the-emulator)
  - [Devices and recordings](#devices-and-recordings)
  - [Testing](#testing)
  - [The web side](#the-web-side)
- [Which chapters to read](#which-chapters-to-read)
- [Try it](#try-it)

## One console, three front ends

### The console core

The emulated machine is a C library, **v32core**. It lives in the `core/` directory of
[v32sim](https://github.com/wedge1020/v32sim), not in this repository. Its interface, `core/v32core.h`, is small:

```c
int  v32_load_bios(const char *name, const void *data, size_t size);
int  v32_load_cart(const char *name, const void *data, size_t size);     // data NULL: no cartridge
```

```c
int  v32_run_frame(void);
```

```c
const uint32_t *v32_framebuffer(void);                  // 640 x 360 words, 0xFFBBGGRR (bytes R, G, B, 255)
const int16_t *v32_sound(void);                         // the last frame's V32_SAMPLES pairs
```

A program that uses it loads a BIOS and a cartridge from memory, powers the console on, and then calls `v32_run_frame()`
once for every frame. After each call it can fetch the picture (640 x 360 pixels) and the sound (735 stereo samples, which at
60 frames per second is 44100 Hz). The header states the rule that makes the rest possible: nothing in the library blocks,
sleeps or opens a window. The caller owns time, input and output.

Every front end is therefore a variation of one loop:

```mermaid
flowchart LR
    on[load BIOS and cartridge<br>v32_power_on] --> in[pass on input<br>v32_button]
    in --> run[v32_run_frame]
    run --> out[v32_framebuffer, v32_sound,<br>v32_get_stats]
    out --> more{another frame?}
    more -->|yes, when it is due| in
    more -->|no| off[v32_power_off]
```

What differs is who decides when the next frame is due. In the window it is a 60 Hz schedule kept by `host/main.c`; in the
web page the same code, called by the browser at each screen refresh; in the headless program nobody: the next frame starts
when the last has ended. The console cannot tell these apart, because its own clock and frame counter advance per frame, not
per second of your time.

The library also lets a front end look inside without disturbing anything: `v32_get_regs`, `v32_peek`, `v32_port` and
`v32_disassemble` are what the debug panel of the window is made of.

That rule matters for the web version. A web page cannot run a `for (;;)` loop that sleeps between frames: it must return
control to the browser after each piece of work ([chapter 5](05-the-browser-as-a-platform.md)). A core that does one frame per
call fits that without change.

Two more libraries come from the same place:

- **the devices** (`devices/` in v32sim): the v32io keyboard and mouse, and the v32dev storage and serial channels;
- **the debugger** (most of `src/` in v32sim): the commands you type at the `v32sim>` prompt.

### The window

`build/native/v32emu` is the desktop program. It uses [SDL3](https://www.libsdl.org/), a C library that gives one interface to
windows, sound, keyboard and game controllers on Linux, macOS, Windows and the BSDs. Its source is `host/main.c`, plus
`host/panel.c` (the debug panel), `host/console.c` (the debugger's text area), `host/devices.c`, `host/trace.c`, `host/menu.c`
(the menu that Esc opens) and `host/files.c` (your folder, memory cards, settings).
[Chapter 3](03-using-the-desktop-program.md) is about using it.

### The web page

The same `host/*.c` files, compiled by Emscripten (a C compiler whose target is the browser), become the emulator of a web
page. SDL3 has a browser back end, so most of the program does not know where it is. The parts a browser does differently
(files, buttons, menus) are written in JavaScript in `web/`. The **IDE** in `ide/` is a further page: an editor, the
compilers and assembler of the v32tools compiled for the browser, editors for textures, tile maps and sounds, and this emulator.
Chapters 5 to 15, 20 and 21 cover all of it.

### The headless program

`build/native/v32emu-headless` (`host/headless.c`) has no window and does not link SDL. It runs a cartridge as fast as the
computer allows, takes input from a script, and writes screenshots, sound, memory dumps and per-frame load figures to files.
It is what the test suite runs, and what an automatic grader would run. [Chapter 4](04-headless-and-tests.md) is about it.

## Where the code comes from

```mermaid
flowchart TB
    subgraph v32sim [v32sim source tree]
        core[core/<br>the console: v32core]
        dev[devices/<br>v32io, v32dev]
        dbg[src/<br>debugger, recorder, screenshots]
    end
    subgraph v32emu [v32emu]
        hostapp[host/main.c, panel.c, console.c,<br>devices.c, trace.c, lang.c,<br>menu.c, files.c]
        headless[host/headless.c]
        web[web/<br>page controls]
        ide[ide/<br>editor and builder]
    end
    sdl[SDL3]
    tools[v32cc, v32as, v32lua, v32csharp,<br>v32c++, V32BASIC, v32opt]

    core --> hostapp
    dev --> hostapp
    dbg --> hostapp
    sdl --> hostapp
    core --> headless
    dev --> headless
    dbg --> headless
    hostapp -->|C compiler| native([v32emu])
    headless -->|C compiler| hl([v32emu-headless])
    hostapp -->|Emscripten| embed([embed.js])
    web --> embed
    tools -->|Emscripten| idejs([ide.js])
    ide --> idejs
    embed --> idejs
```

v32emu keeps no copy of v32sim's code. At build time the Makefile asks v32sim's own Makefile to produce the three libraries,
from a v32sim source tree that you provide ([chapter 2](02-building.md)). A fix to the console in v32sim reaches v32emu at the
next build.

The console logic therefore behaves as it does in v32sim. v32core has its own CPU loop (`core/cpu.c`), which is not
v32sim's interactive one: when you open the debugger inside v32emu, the program moves to the debugger's CPU, and moves back
when you close it. The test `tests/debug.sh` runs games that change between the two while running and compares the results.

## A map of the repository

| directory or file | what is in it |
|---|---|
| `host/` | the C code of this project: `main.c` (window, sound, input), `headless.c`, `panel.c`, `console.c`, `devices.c`, `trace.c`, `menu.c`, `files.c`, `lang.c` (Spanish and French texts of the program), `version.h` |
| `web/` | what a web page adds: `page.js` and `page.css` (controls, files, terminal, debugger pane), `embed.sh` (puts everything into one `embed.js`), `index.html`, `node.js` (for the headless build under Node) |
| `ide/` | the IDE: its page (`ide.js`), the builder (`build.js`), the worker that runs the compilers (`worker.js`), the editor bundle (`editor.js`), the texture, tile map, music and sound editors, the reader of Tiled maps (`tmx.js`), project templates, and `audio/` (C sound decoders) |
| `lang/` | translation tables of the two pages, and the few lines of JavaScript that use them |
| `tools/` | scripts used by the build (`ide.py`, `lang.py`, `luawords.py`, ...), by you (`v32page.py`, `sdl3-web.sh`, `ffmpeg-web.sh`) and by checks (`checklinks.py`, `checki18n.py`) |
| `tests/` | the test scripts ([chapter 4](04-headless-and-tests.md)) |
| `docs/` | [WEB.md](../docs/WEB.md) (putting the emulator in web pages), [IDE.md](../docs/IDE.md) and [BUILD.md](../docs/BUILD.md) (every component and library) |
| `tutorial/` | this series |
| `v32sim/` | if you add it: the v32sim sources, as a git submodule. Not part of the repository itself |
| `build/` | made by `make`; `make clean` removes it. `build/native`, `build/web`, `build/ide` |
| `Makefile` | every build and test target |
| [README.md](../README.md) | the short reference |

## How it relates to other projects

| project | relation |
|---|---|
| [v32sim](https://github.com/wedge1020/v32sim) | a text-mode simulator and debugger. v32emu is built from its `core/`, `devices/` and debugger sources. v32sim has its own documentation and [tutorial series](https://github.com/wedge1020/v32ref) |
| the stock Vircon32 emulator (DesktopEmulator) | Vircon32's own emulator. Its console code, *ConsoleLogic*, is one of the references v32emu is tested against. v32emu is an alternative to the program, with the same cartridge, BIOS and memory card files |
| v32tools: [v32as](https://github.com/wedge1020/v32as), [v32cc](https://github.com/wedge1020/v32cc), [v32lua](https://github.com/wedge1020/v32lua) and others | community assembler and compilers. They make the cartridges; v32emu runs them. The IDE contains them, compiled for the browser |
| the v32io project | keyboard, mouse, storage and serial devices for Vircon32 programs, and the libraries to use them. v32emu has the devices built in |
| the stock Vircon32 development tools | `compile`, `assemble`, `packrom` and the rest. Their cartridges run in v32emu |

## Glossary

### The console and the emulator

| term | meaning |
|---|---|
| BIOS | the ROM that runs at power-on and then starts the cartridge. A file such as `StandardBios.v32` |
| StubBios | a minimal BIOS that comes with v32sim. No logo, so the cartridge starts at once. Built into the web pages |
| cartridge | a `.v32` file: program, textures and sounds |
| memory card | a `.memc` file, 256 K words, where a program saves |
| frame | 1/60 second of emulated time: at most 250000 instructions, ended early by `WAIT` |
| power-on frame, cartridge frame | frames counted from switching on, or from the first frame in which the cartridge runs. With StandardBios the two differ by the length of its logo, a few seconds |
| IOPort | a register of the GPU, SPU, gamepads and so on, read and written with `IN` and `OUT` |
| core | v32core, the console as a library |
| front end, host | the program around the core: window, page or headless. In the sources, `host/` |
| debug files | `NAME.vbin.debug`, `NAME.asm.debug`, `NAME.vbin.vars` and the like, written by the tools with `-g`; they give the debugger names and source lines |
| SDL | Simple DirectMedia Layer, the portability library for window, sound and input |
| git submodule | a directory of a repository that records which commit of another repository belongs there |

### Devices and recordings

| term | meaning |
|---|---|
| v32io | the project that defines extra devices for Vircon32 programs |
| v32kbd, v32mouse | a keyboard and a mouse that sit on gamepad ports and report through the gamepad's buttons |
| v32dev | storage and serial devices behind a mailbox in the last 64 KiB of the memory card |
| V32TRACE | a recording of what a translated cartridge (for example from SYStoV32) executed, used by the translator to improve its output |

### Testing

| term | meaning |
|---|---|
| headless | without a window |
| oracle | a program whose answers are taken as correct. Here: the stock ConsoleLogic built as command-line tools, and v32sim |
| baseline | stored results of a run (pictures, sound, memory) that later runs are compared with |

### The web side

Chapters 5 and 6 explain these properly. The comparisons below are a first handle and stop being true quickly.

| term | nearest thing in Unix and C | where the comparison ends |
|---|---|---|
| WebAssembly (wasm) | a portable object format for a virtual CPU, loaded and run by the browser | it has no system calls; it can only call what the page's JavaScript hands to it |
| Emscripten (`emcc`) | a cross compiler with its own C library | the "operating system" it targets is JavaScript code that it also generates |
| Node (Node.js) | a JavaScript interpreter for the command line, as `python3` is for Python | the same language as in a page, without the page |
| IndexedDB | a small per-site database on the visitor's disk | it is private to one web site in one browser, and it is not a directory you can `ls` |

## Which chapters to read

| goal | read |
|---|---|
| **use it**: play or debug cartridges on your own computer | 1, [2](02-building.md), [3](03-using-the-desktop-program.md); [15](15-the-debugger.md) for the debugger |
| **test and grade**: run cartridges from scripts | 2, [4](04-headless-and-tests.md) |
| **host it for a class**: web pages and the IDE on a server | 2, [5](05-the-browser-as-a-platform.md), [6](06-emscripten.md), [7](07-building-for-the-web.md), [8](08-deploying.md), [10](10-the-ide.md), [19](19-maintenance.md), [21](21-configuring-the-ide.md) |
| **make maps** for a game | [10](10-the-ide.md), [20](20-tile-maps.md) |
| **change it** | all of the above that applies, then [9](09-inside-the-page.md), [11](11-inside-the-ide.md), [12](12-editor-and-projects.md), [13](13-textures.md), [14](14-sound.md), [20](20-tile-maps.md), [21](21-configuring-the-ide.md) |
| **add a language** to the IDE | 10, 11, then [16](16-adding-a-language.md) |
| write machine code by hand | [17](17-machine-code.md) |
| translate it | [18](18-translating.md) |

## Try it

These need only a copy of the repository and of v32sim.

1. Open `core/v32core.h` in the v32sim tree and find the function that a front end calls once per frame. You should find
   `v32_run_frame` and four possible results, among them `V32_HALTED`.
2. In v32emu, run `grep -n "v32_run_frame" host/*.c`. Both `main.c` and `headless.c` appear: two front ends, one core.
3. Run `grep -n '#include <SDL3' host/*.c host/*.h`. `headless.c` is not among the results, which is why it can be built on a
   machine with no SDL.
4. Run `wc -l host/*.c web/*.js ide/*.js` and compare with `wc -l` on `core/*.c` in v32sim: you see how much of the whole is
   console and how much is front end.

Previous: none · Up: [Contents](README.md) · Next: [Building the desktop program](02-building.md)
