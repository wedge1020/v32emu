**English** | [Español](04-headless-and-tests.es.md) | [Français](04-headless-and-tests.fr.md)

# 4. The headless program and the tests

`v32emu-headless` runs a cartridge without a window, as fast as the computer can, with scripted input, and writes down what
happened. This chapter covers its options and file formats, builds a small automatic grader around it, and then goes through
the project's own test scripts.

The outputs shown are from Linux x86-64. Commands assume the layout of [chapter 2](02-building.md), with `v32emu`, `v32sim`,
`v32cc` and `v32as` side by side.

## Contents

- [A first run](#a-first-run)
- [Options](#options)
  - [Exit statuses](#exit-statuses)
- [Scripted input](#scripted-input)
  - [Gamepads](#gamepads)
  - [Keyboard and mouse](#keyboard-and-mouse)
- [What can be taken out of a run](#what-can-be-taken-out-of-a-run)
  - [Screenshots](#screenshots)
  - [Sound](#sound)
  - [Memory and frame figures](#memory-and-frame-figures)
  - [The debugger from a file](#the-debugger-from-a-file)
  - [Comparing states](#comparing-states)
- [An automatic grader](#an-automatic-grader)
  - [The assignment](#the-assignment)
  - [Building a cartridge without packrom](#building-a-cartridge-without-packrom)
  - [The script](#the-script)
  - [In CI](#in-ci)
- [The test scripts](#the-test-scripts)
  - [Oracles and baselines](#oracles-and-baselines)
  - [make test](#make-test)
  - [The console tests](#the-console-tests)
  - [The IDE and page tests](#the-ide-and-page-tests)
- [Try it](#try-it)

## A first run

```sh
build/native/v32emu-headless -B ../v32sim/bios/StubBios.v32 --max-frames=600 --time game.v32
```

```text
time: frames=61 seconds=0.009 load=0.001
```

The `--time` line, on standard error, gives the frames emulated, the seconds they took and the seconds spent powering on.
This cartridge ended with `HLT` after 61 frames, about one second of console time.

The program has no default BIOS: `-B` is required, and `V32BIOS` is not read. Without `--max-frames` it runs until the
cartridge executes `HLT`, which most games never do.

## Options

| option | meaning |
|---|---|
| `-B FILE` | the BIOS (required) |
| `-M FILE` | memory card; must exist; **is written to** as the program saves |
| `--max-frames=N` | stop after `N` frames counted from power-on |
| `--input=SCRIPT`, `--input2=SCRIPT` | gamepad 1 and gamepad 2 by script |
| `--input-port=N` | give `--input` to port `N` (0 to 3) instead of the first |
| `--v32io=FILE` | keyboard and mouse by script |
| `--screenshot-at=FRAMES`, `--screenshot-file=PATTERN` | PNG pictures of chosen cartridge frames |
| `--audio=FILE.wav` | all the sound |
| `--dump=FILE` | all of RAM at the end |
| `--frame-stats=FILE.csv` | load figures, one line per frame |
| `--time` | the timing line above |
| `--exit-status` | make the exit status say how the run ended |
| `--fixed-clock[=YEAR,DAY,SECONDS]` | the clock starts there (default `2026,0,0`) instead of now |
| `--seed=N` | initial seed of the random generator |
| `--fixed-rng[=N]` | seed `N` whatever seed the program sets |
| `--host-math` | float results as this computer gives them |
| `--turbo` | up to 500000 cycles a frame, twice what the console has |
| `--version` | print the version and end |
| `--paint` | finish every frame's picture, as a window would |
| `--debug=COMMANDS`, `--debug-from=N` | run v32sim's debugger with commands from a file, from power-on or after `N` frames |
| `--v32kbd[=PORT]`, `--v32mouse[=PORT]`, `--v32dev-host=N=SPEC` | the devices, as in the window program |
| `--frame-us=N` | sleep `N` microseconds after each frame, to give a program on the other end of a serial line time to answer |
| `--v32trace=PREFIX`, `--v32trace-meta=`, `--v32trace-labels=`, `--v32trace-norestart`, `--v32trace-continue` | the recorder |
| `--reload=N` | first run `N` frames, then power on again and do the real run: shows state that survives a restart when it should not |
| `--late-cart=N`, `--late-cart=@FRAME` | the cartridge "arrives" after the BIOS has asked for it `N` times, or at that frame: tests what a web page does while a cartridge loads |

The names and meanings of most options are v32sim's, and the code behind scripted input, screenshots, sound and the recorder
is v32sim's too.

### Exit statuses

| status | when |
|---|---|
| 0 | the run finished (without `--exit-status`, however it finished) |
| 1 | a bad option or script, a BIOS or cartridge that is not valid, a memory card that cannot be opened |
| 11 | a file that cannot be read |
| with `--exit-status`: 0 | the program executed `HLT` |
| with `--exit-status`: 2 | it was still running at the frame limit |
| with `--exit-status`: 3 | a hardware error happened: a division by zero, a bad address and the like |

> [!NOTE]
> On a hardware error the console does not stop: the CPU goes on in the BIOS's error handler, and both StubBios and StandardBios end that handler
> with `HLT`. v32emu-headless notices the jump at the end of the frame, so the status is 3 and not 0. An `HLT` alone says that a program ended, not that it did its work: a grader also has to check
> that the program *reached its goal*. The grader below does.

## Scripted input

### Gamepads

A script is a list of runs, separated by commas:

```text
A@5,A@10,A@20-25,UP+B@50-60
```

`BUTTON@FRAME` holds a button for one frame, `BUTTON@FIRST-LAST` through the last frame inclusive, `+` presses several. The
names are `LEFT RIGHT UP DOWN START A B X Y L R` (`SELECT` means X). Frames are **cartridge frames**: frame 0 is the first
one the cartridge runs, so the same script works with StubBios and with StandardBios and its logo.

`--input=@FILE` reads the script from the `V32_INPUT=` line of the file, or from its first line. Without `--input`, the
environment variable `V32_INPUT` is used if set (and `V32_INPUT2` for the second pad), with a note on standard error. A grader
should unset both.

### Keyboard and mouse

`--v32io=FILE` is a text file, one action per line, and needs `--v32kbd` or `--v32mouse`:

```text
frame 30
kbd type Hello\n
kbd key ctrl+c
mouse move 10 -4
mouse click left
mouse wait 5
frame 200
kbd key f1 down
```

`frame N` makes the lines after it wait for that frame. The frame numbers here count every frame run, BIOS included, unlike
gamepad scripts. Lines starting with `#` are ignored. A line that cannot be carried out ends the program with status 1.

## What can be taken out of a run

### Screenshots

```sh
build/native/v32emu-headless -B ../v32sim/bios/StubBios.v32 --input='A@5,A@10,A@20-25' \
    --screenshot-at=30 --screenshot-file=shot-%d.png game.v32
```

```text
[screenshot] frame 30: wrote shot-30.png
```

`FRAMES` is a list of cartridge frames: `30`, `10-20`, `0-600/60` (every 60th), combined with commas. In the pattern, `%d`
or `%05d` is the frame number. The run continues at least until the last picture has been taken, even past `--max-frames`.
If the cartridge never got to that frame, a warning says so and there is no file.

Because the console's picture is computed the same way everywhere, comparing with a stored picture can be `cmp`:
no tolerance, no image library. This holds for files written by the same code.

### Sound

`--audio=out.wav` writes what the console played: 16-bit stereo at 44100 Hz, 735 sample pairs for every frame of the run. Two
runs with the same inputs give identical files.

### Memory and frame figures

`--dump=ram.bin` writes the 4194304 words of RAM when the run ends, little-endian, 16 MiB. The word at address `A` starts at
byte `4 * A`:

```sh
od -A d -t x4 -j $((0x200000 * 4)) -N 8 ram.bin
```

```text
8388608 00000003 0000600d
8388616
```

`--frame-stats=f.csv`:

```text
frame,cycles,cpu_pct,gpu_pixels,gpu_pct,end,draws
1,4587,1.83,115200,5.56,w,0
2,982,0.39,117400,5.66,w,11
3,666,0.27,117400,5.66,w,11
```

`end` is `w` if the program reached `WAIT` and `b` if the frame ran out of cycles. A frame that ends with `HLT` gets no
line. These are the raw numbers behind the panel's page 4 ([chapter 3](03-using-the-desktop-program.md#4-load)).

### The debugger from a file

```sh
printf 'break 0x20000000\ncontinue\nprint IP\nstep\nquit\n' > cmds.txt
build/native/v32emu-headless -B ../v32sim/bios/StubBios.v32 --debug=cmds.txt game.v32
```

```text
[10000004] 62 00 02 05 OUT   GPU_SelectedTexture, 0xFFFFFFFF 
[10000005] FF FF FF FF 
v32sim> break 0x20000000
...
v32sim> continue
[breakpoint] triggered on 0x20000000
[20000000] 0E 00 00 00 CALL  0x20000205       
[20000001] 20 00 02 05 
v32sim> print IP
IP: 0x20000000
...
```

Each time the program stops, the next line of the file is read, echoed after `v32sim>` and executed. At the end of the file
`quit` is assumed, which closes the debugger; the program then runs on. With debug files beside the cartridge, `break
main.c:12`, `locals` and the rest work ([chapter 15](15-the-debugger.md)). This is how to assert something about a variable
rather than an address.

### Comparing states

There is no special tool for it: a run is a set of files, and the runs are repeatable. Use `--fixed-clock` and `--seed=1`,
and then `cmp` on RAM dumps, screenshots, WAV files and the card, or `diff` on the CSV. When two dumps differ, `cmp -l a b |
head` gives byte positions; divide by 4 for the word address. `tests/compare.sh` and `tests/tool.py` do this for the test
suite and report the first differing word, pixel, sample and frame.

## An automatic grader

### The assignment

The program must count how many times button A is *pressed* (not how many frames it is held) during 60 frames, show the
count, and leave it at RAM address `0x200000`, followed by the value `0x600D` as a sign that it got to the end. A correct
solution:

```c
#include "video.h"
#include "input.h"
#include "string.h"
#include "time.h"

#define RESULT 0x200000            // where the grader looks

void main()
{
    int* result = (int*)RESULT;
    int[10] line;
    int presses = 0;
    int frame;

    select_gamepad(0);
    for (frame = 0; frame < 60; frame++)
    {
        if (gamepad_button_a() == 1)        // 1: pressed this very frame
            presses++;
        clear_screen(color_black);
        itoa(presses, line, 10);
        print_at(10, 10, "A presses:");
        print_at(130, 10, line);
        end_frame();
    }
    result[0] = presses;
    result[1] = 0x600D;                     // "got to the end"
}
```

The design of the assignment does most of the grading work: the answer goes to a **known address** (the middle of RAM, far
from the globals at the bottom and the stack at the top), the program **ends**, and a **marker** is written last.

### Building a cartridge without packrom

`v32cc` writes assembly and `v32as` a `.vbin`; a `.v32` cartridge is that binary behind a header. The stock way is `packrom`
with an XML definition. For programs without textures or sounds of their own, v32sim's test helper does it:

```sh
v32cc game.c -o game.asm
v32as game.asm -o game.vbin
python3 -I ../v32sim/tests/mkcart.py game.vbin game.v32
```

For projects with pictures or sounds, use `packrom`.

### The script

```sh
#!/bin/sh
# grade.sh SUBMISSION.c: build it, run it with scripted presses, read two words of RAM.
src=$1
H=${HEADLESS:-../v32emu/build/native/v32emu-headless}
BIOS=${BIOS:-../v32sim/bios/StubBios.v32}
MKCART=${MKCART:-../v32sim/tests/mkcart.py}
W=$(mktemp -d) || exit 2
trap 'rm -rf "$W"' EXIT
unset V32DEV_SERVER V32_INPUT V32_INPUT2

fail() { echo "FAIL $src: $*"; exit 1; }

v32cc "$src" -o "$W/game.asm" 2>"$W/build.log" &&
v32as "$W/game.asm" -o "$W/game.vbin" 2>>"$W/build.log" &&
python3 -I "$MKCART" "$W/game.vbin" "$W/game.v32" ||
    { head -5 "$W/build.log"; fail "does not build"; }

timeout 20 "$H" -B "$BIOS" --fixed-clock --seed=1 --max-frames=600 \
    --input='A@5,A@10,A@20-25' --dump="$W/ram.bin" --exit-status \
    "$W/game.v32" >"$W/run.log" 2>&1
case $? in
    0)   ;;
    2)   fail "still running after 600 frames" ;;
    124) fail "killed after 20 seconds" ;;
    *)   cat "$W/run.log"; fail "the emulator could not run it" ;;
esac

# the RAM dump is 4194304 little-endian words; word 0x200000 is byte 8388608
set -- $(od -A n -t d4 -j 8388608 -N 8 "$W/ram.bin")
[ "$2" = 24589 ] || fail "did not reach the end (crashed?)"
[ "$1" = 3 ] || fail "counted $1 presses, expected 3"
echo "PASS $src"
```

The input script presses A for one frame twice and then holds it for six frames: three presses. Five submissions, one correct
and four with typical faults (testing `> 0`, which counts held frames; a division by zero; a loop that never ends; a syntax
error), give:

```text
PASS good.c
FAIL held.c: counted 8 presses, expected 3
FAIL crash.c: did not reach the end (crashed?)
FAIL forever.c: still running after 600 frames
broken.c:1:15: error: 'oops' undeclared
broken.c:1:20: fatal error: expected ';'
v32cc: error: compilation terminated
FAIL broken.c: does not build
```

The script exits 0 for a pass and 1 otherwise. Notes on its safety:

- The submitted program runs inside the emulated console and has no way to your files **unless you attach a v32dev device**.
  Do not pass `--v32dev-host` in a grader, and unset `V32DEV_SERVER`.
- The *compiler* runs on your machine on a student's input, like any compiler. Grade in an account that has nothing to lose.
- `--max-frames` bounds console time and `timeout` bounds real time; keep both.
- Give each run its own directory and, if the assignment saves data, a fresh blank card ([chapter
  3](03-using-the-desktop-program.md#memory-cards)) passed with `-M`.

### In CI

A CI job needs `v32emu-headless` (built with `make headless`, no SDL, no display), a BIOS, `v32cc` and `v32as`. Its step is the
loop over your tests, failing if any fails:

```sh
status=0
for f in submissions/*.c; do ./grade.sh "$f" || status=1; done
exit $status
```

To test a game's graphics, take screenshots at chosen frames, look at them once by eye, commit them, and `cmp` against them
from then on. The configuration files of particular CI services are not shown, because none was run.

## The test scripts

### Oracles and baselines

An **oracle** is a program whose answer is taken to be right, so that a test does not need expected values written by hand:
run both, compare. The suite has two oracles. One is the stock Vircon32 console logic (*ConsoleLogic*) built as command-line
tools by v32sim's `tools/oracle/build.sh`; the other is v32sim itself. A **baseline** is a recording of one run of a real game
on v32sim: screenshots, sound, RAM, memory card and frame figures.

```sh
# the oracle, once (needs a C++ compiler and a checkout of vircon32/ComputerSoftware)
cd ../v32sim && make && make oracle COMPUTERSOFTWARE=../ComputerSoftware
# a baseline, from your own cartridges
cd ../v32emu
CARTS="$PWD/game.v32" BIOS=$PWD/StandardBios.v32 bash tests/baseline.sh ../v32sim/bin/v32sim ~/v32base
```

`baseline.sh` takes the input for `NAME.v32` from `tests/input/NAME.txt` (no input if there is no such file); its default
cartridges are two games that are not part of the repository, so set `CARTS`. `FRAMES` (default 2150) and `SHOTS` change the
length of the run and the frames photographed.

### make test

`make test` alone runs `tests/smoke.sh`, which needs nothing but v32sim: a cartridge that is in the repository plays for 400 frames, and its pictures, sound, RAM, memory card and load are compared with `tests/smoke/smoke.sums` ([chapter 19](19-maintenance.md#without-anything-else)). With `ORACLE=` it runs everything:

```sh
make test ORACLE=../v32sim/tools/oracle/bin BASELINE=$HOME/v32base V32IO=../v32io TC=$HOME/tc
```

| variable | what it must be | without it |
|---|---|---|
| `ORACLE` | the oracle directory | only the short test runs |
| `V32SIM` | the v32sim tree, **built** (`bin/v32sim` present) | |
| `V32SIM_BUILT` | a built v32sim for the CPU, GPU and trace tests; defaults to `V32SIM` | |
| `BASELINE` | what `baseline.sh` made | the comparison runs and the debugger test are skipped |
| `TC` | a directory with `compile`, `assemble`, `packrom`, `include/` and `v32as` | the debugger test is skipped |
| `V32IO` | the v32io project | the device tests are skipped; with `V32IO` you need `TC` too |
| `WEB=1` | | test the native build instead of the WebAssembly one |

If the tree given as `V32SIM_BUILT` has no `bin/v32sim`, the comparisons report differences with everything on one side: run `make` there.

With everything set, native build, part of the output:

```text
28 of 28 cases agree; work files in .../tests/build/cpu
seed 1: ok (249 pictures)
...
ok      trap-restart
...
ok      step (64 lines)
ok      NAME through both CPUs (5 files)
v32dev:   real cartridge tests: 98 checks, 0 failures
v32kbd, v32mouse: 8 checks, 0 failures
...
  screenshots  ok
  audio        ok
  ram          ok
  card         ok
  frame-stats  ok
```

(`NAME` stands for each cartridge of the baseline.) The whole run took under two minutes
on two cores. `make test WEB=1` with the same variables runs `v32emu-headless.js` under Node and also passed; its device test
has 80 checks, because WebAssembly has no standard input or TCP for the two terminal scenarios.

### The console tests

| script | what it does |
|---|---|
| `tests/cpu.sh` | generates small programs (opcodes on odd values, every CPU error, code run from RAM and rewritten while running) and compares the RAM they leave on the ConsoleLogic runner `v32orun`, on v32sim and on v32emu. Cached results are in `tests/build/cpu`; `SEEDS` sets the random programs |
| `tests/gpu.sh` | `gpu.py` writes a cartridge that draws random regions turned, scaled, mirrored and blended; every frame's picture must equal v32sim's |
| `tests/trace.sh` | builds small cartridges and compares the V32TRACE files with v32sim's, dates and paths masked; a directory of translated cartridges can be added |
| `tests/debug.sh` | gives the same debugger commands to v32sim and v32emu and compares the answers; then runs games that pass from the core's CPU to the debugger's and back, and compares every output |
| `tests/v32io.sh` | builds the v32io project's test cartridges and runs them against the built-in disk and terminal; checks keyboard events and mouse vectors (`v32io.py`) |
| `tests/compare.sh` | repeats the baseline's runs and compares; run twice by `make test`, the second time with a cartridge that arrives late |

`common.sh` (the arguments of a baseline run) and `tool.py` (PNG, WAV and RAM comparison, blank cards) are helpers.

### The IDE and page tests

These are not part of `make test`. The `.js` files run under Node against `build/ide` (so after `make ide`,
[chapter 10](10-the-ide.md)); the `.py` files drive a real browser with the Playwright library.

| script and arguments | checks |
|---|---|
| `ide.js TOOLS V32CC V32AS FOLDER PACKROM` | every project of a folder, built by the IDE's builder and natively: identical cartridges |
| `ide_lua.js TOOLS V32LUA V32AS` | v32lua's tests and demos: identical output |
| `ide_cs.js TOOLS V32CSHARP V32CC V32AS` | the same for C# |
| `ide_cxx.js TOOLS V32CXX V32BASIC V32CC V32AS` | the same for C++ and BASIC |
| `ide_libs.js TOOLS V32CC HEADLESS BIOS` | C beside C++, objects (`.v32o`) and libraries (`.v32a`) of both compilers, run in the headless emulator |
| `ide_asm_opt.js TOOLS V32REF HEADLESS BIOS` | v32ref's assembly examples with and without v32opt, played |
| `ide_paths.js TOOLS` | which picture or sound a build file converts to which `.vtex` or `.vsnd` |
| `library.js TOOLS V32REF` | every example of v32ref, built by the IDE's builder |
| `reader_page.py WEB V32REF` | the tutorials in the IDE and the vi keys, in Chromium |
| `site_page.py FOLDER` | the pages of v32ref's web site, in Chromium |
| `audio.js TOOLS SOUNDS V32LUA` | every kind of sound file (`sounds.sh SOUNDS` makes them; needs ffmpeg), and `.tone` songs against `v32tone` |
| `page.py WEB ROMS V32IO DEBUGCART` | the emulator page in Chromium: devices, disks, terminal, debugger |
| `pixels_page.py`, `tone_page.py`, `wave_page.py` | the texture, music and sound editors in Chromium |
| `ide_page.py WEB` | the IDE in Chromium |
| `files_page.py WEB` | the list of files, the kinds that **+** offers, MIDI files |
| `bytes_page.py WEB` | what a build makes, and the viewer that shows it word by word |
| `ide_firefox.py WEB FIREFOX GECKODRIVER` | the IDE in Firefox (needs Selenium) |
| `tiles_page.py WEB` | the tile map editor, the optimizer and what a page can decide, in Chromium |
| `panes_page.py WEB` | the borders between the panes, in Chromium |
| `menu/menu.py V32EMU BIOS TC` | the window program: the menu, save states, settings, the folders and memory cards |

`TOOLS` is `build/ide` and `WEB` is `build/web`. Some of the Python tests look for the tool projects in the directory named
by `V32_TOOLS_SRC`; without it, beside the folder of v32emu. For example, after `make ide`:

```sh
node tests/ide_paths.js build/ide
```

```text
ok    Make.bat, paths with backslashes
ok    ... and its compiler is the stock one
ok    Make.sh, with variables
...
```

`menu.py` drives the real window on an X server of its own, which it starts: it needs Xvfb, ImageMagick's `import` and the
Python packages python-xlib and Pillow, and the window manager `openbox` for the full screen and the window's sizes
(without it those tests are left out). `TC` is a directory with `compile`, `assemble`, `packrom` and `include/`, with which
it builds its test cartridge (`tests/menu/save.c`, a program that counts its runs on the memory card). It presses keys, clicks,
and reads the screen and the files. `make pads` builds `build/native/v32emu-pads`, the same program with `tests/menu/pads.c`, which connects
controllers that are not there (SDL's virtual joysticks); without it those tests are left out:

```sh
make pads
python3 tests/menu/menu.py build/native/v32emu StandardBios.v32 $HOME/tc
```

```text
ok    Esc, Quit
ok    a card of its own is made in ~/.local/v32emu/cards
ok    what the program saved is there the next time
...
ok    can be told apart in the menu
all is well
```

It took about four minutes. Of this second group `ide_paths.js` and `menu.py` were run for this chapter.

## Try it

1. Build the cartridge of the assignment and run it with `--input='A@5,A@10,A@20-25' --dump=ram.bin`. The `od` command above
   shows `00000003 0000600d`.
2. Run it twice with `--fixed-clock --seed=1 --audio=a.wav`, renaming the first file. `cmp` finds no difference.
3. Add `--screenshot-at=0-60/20 --screenshot-file=f%02d.png`. You get `f00.png`, `f20.png`, `f40.png` and a warning
   that 3 of 4 screenshots were taken, because the last cartridge frame is 59.
4. Change the condition to `> 0` and run `grade.sh`: the count is 8.
5. Make a program with `while (true) end_frame();` and run it with `--exit-status --max-frames=300`; `echo $?` prints 2. Without
   `--exit-status` it prints 0.

Previous: [Using the desktop program](03-using-the-desktop-program.md) · Up: [Contents](README.md) · Next: [The browser as a platform](05-the-browser-as-a-platform.md)
