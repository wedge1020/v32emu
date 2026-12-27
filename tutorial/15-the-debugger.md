**English** | [Español](15-the-debugger.es.md) | [Français](15-the-debugger.fr.md)

# 15. The debugger

v32emu's debugger is v32sim's: the same commands and the same answers, in the desktop window, in a web page and in the IDE.
This chapter shows how a command-line program that waits at a prompt was made to work inside programs that must never wait,
what the debug files contain and how a line of C becomes an address, a session by hand, the three front ends, and what to
use when the debugger is not enough, including on the emulator itself.

v32sim as a tool has its own series in [v32ref](https://github.com/wedge1020/v32ref/blob/main/v32sim/README.md); its commands
are not taught again here.

## Contents

- [From a blocking prompt to frames](#from-a-blocking-prompt-to-frames)
  - [The problem](#the-problem)
  - [The interface](#the-interface)
  - [Output, exit and two CPUs](#output-exit-and-two-cpus)
- [Debug files](#debug-files)
  - [Who writes what](#who-writes-what)
  - [From a line to an address](#from-a-line-to-an-address)
  - [Variables and symbols](#variables-and-symbols)
  - [Where the files are looked for](#where-the-files-are-looked-for)
- [A session by hand](#a-session-by-hand)
- [In the window](#in-the-window)
- [In a web page](#in-a-web-page)
- [In the IDE](#in-the-ide)
- [What the debugger cannot do](#what-the-debugger-cannot-do)
- [V32TRACE beside it](#v32trace-beside-it)
- [Debugging the emulator itself](#debugging-the-emulator-itself)
- [Try it](#try-it)

## From a blocking prompt to frames

### The problem

In v32sim the main loop runs instructions, and when a breakpoint is reached it reads a line from the terminal and **blocks**
until you have typed it. An emulator with a window cannot do that: it has to keep repainting and answering events. A web page
can do it even less. JavaScript, and the C code compiled into it, runs on the page's one thread, under an *event loop*: the
browser calls your function, your function returns, the browser repaints and delivers the next event. A function that waits for
a key never returns, so the key is never delivered. It is the model of a `select()` loop in which no handler may block.

The control flow therefore has to be turned around. The host calls the debugger once a frame, and gives it a command line when
it has one.

```mermaid
flowchart TB
    subgraph host [host: main.c, headless.c or the page]
        frame[each frame] --> run["v32dbg_run_frame()"]
        run -->|V32DBG_FRAME| show[show picture and output]
        run -->|V32DBG_STOPPED| wait[return to the event loop]
        line[a line was typed] --> cmd["v32dbg_command(line)"]
    end
    cmd -->|step, continue| frame
    cmd -->|print, list| wait
```

### The interface

The v32sim project builds its debugger as a library, `libv32debug.a` (`make core`), and
[`v32debug.h`](https://github.com/wedge1020/v32sim/blob/main/inc/v32debug.h) is the whole interface:

```c
int         v32dbg_enter     (void);              // 0, or 1: the console is off. Labels come from the files beside the ROM's name
void        v32dbg_leave     (void);
int         v32dbg_active    (void);
void        v32dbg_restarted (void);              // after v32_power_on(): goes on if it was active, breakpoints included
int         v32dbg_stopped   (void);
int         v32dbg_run_frame (void);              // to the end of the frame, or to a stop within it
void        v32dbg_command   (const char *line);  // while stopped. An empty line repeats the last step
void        v32dbg_stop      (void);              // stop at the next instruction
const char *v32dbg_where    (void);              // while stopped: "main.c:12 in main", or "" if no source is known
const char *v32dbg_output    (size_t *length);    // text since the last call, for the user
```

`v32dbg_run_frame()` returns `V32DBG_FRAME` (a frame ended), `V32DBG_STOPPED` (a command is wanted), `V32DBG_HALTED` (the
program ran `HLT`; you can still look) or `V32DBG_LEFT` (the debugger is off). The program can stop in the middle of a frame:
the next call after `continue` finishes it.

Inside, [`src/simlib.c`](https://github.com/wedge1020/v32sim/blob/main/src/simlib.c) replaces v32sim's `main.c`: it calls the
simulator's `sim_before()` for each instruction, and where the simulator would print a prompt and read, it sets a flag
(`wanting`) and returns. `v32dbg_command()` passes the line to `prompt_line()`, the same function the terminal program uses, so
the parser and every command are shared. A command that lets the CPU go on clears the flag; one that only shows something
leaves it set.

### Output, exit and two CPUs

The rest of v32sim was written to be a program, and two habits had to be caught without editing every file.

- **It prints.** Each source file of the library is compiled with `-include inc/simout.h`, which redefines `stdout`, `stderr`
  and `printf` to streams of the host's choosing. The library points them at a `tmpfile()`, and `v32dbg_output()` reads it back
  and rewinds.
- **It exits.** `exit()` is redefined too. Inside a command it `longjmp`s back to `v32dbg_command()` or `v32dbg_run_frame()`, so
  that an error cannot take the emulator down.

The emulator's own CPU (`core/cpu.c`) has no room for breakpoint checks; speed matters there. The debugger has the simulator's
CPU (`src/decode.c`), which checks before every instruction. `take()` copies registers, program counter and cycle count from
the core's CPU when you enter, and `give()` copies them back after every run and command, so that the debug panel and
everything else that asks the core sees the truth. Memory, the GPU and the sound processor are shared. You can enter and leave
between any two instructions; while it is on, the program computes the same results, more slowly.

## Debug files

### Who writes what

| File | Written by | Holds |
|---|---|---|
| `NAME.asm.debug` | `v32cc -g`, `v32lua -g`, the stock `compile -g` | assembly line to source line |
| `NAME.vbin.debug` | `v32as -g`, the stock `assemble -g program` | address to line |
| `NAME.asm.sym` | `v32cc -g` | functions and global variables of the C program |
| `NAME.vbin.sym` | `v32as -g` | the same with final addresses, and ROM data |
| `NAME.vbin.vars` | `v32as -g`, from comments that `v32cc -g` and `v32lua -g` put in the assembly | local variables |

`v32c++`, `v32csharp` and `V32BASIC` produce C that goes through `v32cc`; the IDE passes `-g` to each of them.

### From a line to an address

The program of this chapter is `main.c`:

```c
#include "video.h"
#include "input.h"
#include "time.h"

int   bounces = 0;
float speed = 1.5;

void move( int* x, int* dx )
{
    int next = *x + *dx;
    if( next < 0 || next > 624 )
    {
        *dx = -*dx;
        bounces++;
        next = *x + *dx;
    }
    *x = next;
}

void main( void )
{
    int x = 610, y = 180;
    int dx = 4;
    while( true )
    {
        move( &x, &dx );
        clear_screen( color_black );
        print_at( x, y, "o" );
        end_frame();
    }
}
```

Build it with debug files (`game.xml` is an ordinary ROM definition naming `obj/game.vbin`, with empty `<textures />` and
`<sounds />`):

```sh
mkdir -p obj
../v32cc/bin/v32cc -g main.c -o obj/game.asm
../v32as/bin/v32as -g obj/game.asm -o obj/game.vbin
packrom game.xml -o game.v32
ls obj
```

```text
game.asm  game.asm.debug  game.asm.sym  game.vbin  game.vbin.debug  game.vbin.sym  game.vbin.vars
```

`game.asm.debug` says which line of the assembly starts each line of C (assembly file, assembly line, source file, source line,
and the function at its first line):

```text
game.asm,182,main.c,8,move
game.asm,189,main.c,10
game.asm,196,main.c,11
```

The assembly itself carries the same facts as comments:

```text
__function_move:
;@src main.c:8
  push BP
  mov BP, SP
  isub SP, 1
;@var x loc=BP+2 type=ptr
;@var dx loc=BP+3 type=ptr
;@var next loc=BP-1 type=int
;@src main.c:10
  mov R0, [BP+2]
```

`v32as -g` reads these comments, so its `game.vbin.debug` names the C source directly, with addresses:

```text
0x20000089,main.c,8,move
0x2000008D,main.c,10,move
0x20000096,main.c,11,move
```

So with v32cc and v32as, `break main.c:11` is one lookup in this file: address `0x20000096`.

The stock `compile` and `assemble` write no such comments. Their two files have to be joined: `main.c,11` to an assembly line
in `.asm.debug`, then that assembly line to an address in `.vbin.debug`. In the same program built with them:

```text
game.asm.debug:    obj/game.asm,226,main.c,11
game.asm:          226  __if_720_start:
                   227    mov R0, [BP-1]
game.vbin.debug:   0x200000E2,obj/game.asm,227,__if_720_start
```

The compiler's entry for line 11 points at a label, the assembler records the address at the line of the instruction below it,
and the two do not meet. The debugger then says:

```text
v32sim> break main.c:11
[break] line 11 has no code; using line 13
[break] 0x200000EF (main.c:13 in move)
```

It is an honest answer to what the files say. The stock tools also write no variable information, so `locals` is not
available with them. Use `-g program` with the stock assembler: the other modes of `-g` record byte offsets, not addresses.

### Variables and symbols

`game.vbin.vars` gives, for each local variable, the address range in which it is visible and where it is:

```text
var,0x2000008D,0x200000C2,x,BP+2,ptr,-,0,move
var,0x2000008D,0x200000C2,dx,BP+3,ptr,-,0,move
var,0x2000008D,0x200000C2,next,BP-1,int,-,0,move
```

The range of `next` begins at `0x2000008D`, after the function's prologue at `0x20000089`: at the very first instruction of
`move` it does not exist yet. `game.asm.sym` and `game.vbin.sym` list functions and globals (`kind,name,address,words,file,line`):

```text
F,move,0x20000089,57,main.c,8
V,bounces,0x00000001,0,,
```

v32lua and `v32as` write the same files for a Lua program, without the `.asm.sym`; its variables have type `lua`.

### Where the files are looked for

For `dir/game.v32`, the debugger tries `dir`, `dir/obj`, `dir/../obj`, `obj` and the current directory, for `game.vbin.debug`
and the rest. Source files are searched by the names the debug files give, also relative to where those files were found. In a
browser there is one flat folder in the page's memory, so files are known by their names without directories: two sources with
one name cannot both be there.

## A session by hand

The headless program ([chapter 4](04-headless-and-tests.md)) takes debugger commands from a file: `--debug=FILE`, and
`--debug-from=N` to start after N frames. It uses the same library as the window. With this `session.dbg`:

```text
set mode = src
break main.c:11
continue
backtrace
list
locals
next
finish
unbreak 0
watch bounces > 0
continue
quit
```

run it on v32sim's own BIOS:

```sh
../v32emu/build/native/v32emu-headless -B ../v32sim/bios/StubBios.v32 --debug=session.dbg --max-frames=300 game.v32
```

The output, with most of the two instruction lines that follow each answer left out:

```text
v32sim> break main.c:11
[break] 0x20000096 (main.c:11 in move)
v32sim> continue
[breakpoint] triggered on 0x20000096 (main.c:11 in move)
[20000096] 4E 1D 00 00 MOV   R0,              [R14-1]
[20000097] FF FF FF FF
v32sim> backtrace
#0  move (main.c:11)
#1  main (main.c:26)  [0x200000DB]
#2  ?? [0x20000009]
#3  ?? [0x10000008]
v32sim> list
      7
      8    void move( int* x, int* dx )
      9    {
     10        int next = *x + *dx;
=>   11        if( next < 0 || next > 624 )
     12        {
...
v32sim> locals
bounces = 0    (int, @0x00000001)
x = 0x003FFFED    (ptr, BP+2)
dx = 0x003FFFEB    (ptr, BP+3)
next = 614    (int, BP-1)
v32sim> next
[next] main.c:17 in move:     *x = next;
v32sim> finish
[finish] running until move (main.c:17) returns
[finish] main.c:27 in main:         clear_screen( color_black );
v32sim> unbreak 0
v32sim> watch bounces > 0
Watchpoint set: [bounces] > 0x00000000
v32sim> continue
[wpoint] triggered: [bounces] > 0x00000000 (current: 0x00000001 vs 0x00000000)
```

Things to note:

- **`set mode = src`** makes `step` and `next` go by source line. Without it they go by instruction, also from the F10 key.
- `#2` and `#3` of the backtrace are the start-up code and the BIOS, for which there is no source.
- The watchpoint compares the value after each instruction and triggers when the condition becomes true.
- `x` is a pointer. There are no C expressions (`print *x` answers `[ERROR] unexpected character '*'`); take the value and ask
  for that address: `x 0x003FFFED` shows `0x003FFFED: 0x00000262`, which is 610. `print/d next` prints in decimal.

`break` alone lists the breakpoints, `unbreak 0` removes one, `help` lists every command.

## In the window

In the desktop program, **F9** stops the game and opens the console below the picture; F9 again is `continue`. F10, Shift+F10
and Ctrl+F10 are `next`, `step` and `finish`. Pressed while the debugger is off, any of them opens it, stopped.

The host side is small. `debug_key()` in [`host/main.c`](../host/main.c) turns keys into commands. In `emulate()`, the frame
is run by the debugger when it is active:

```c
if (v32dbg_active()) {
    int how = v32dbg_run_frame();
    debug_changed();
    if (how == V32DBG_STOPPED) { due = 0; break; }
}
```

`debug_changed()` moves the text into the console, resizes the window when the console comes or goes, releases the buttons and
keys held by the game, and gives the keyboard to the right side. [`host/console.c`](../host/console.c) is the console: a ring
of 1000 lines drawn with SDL's built-in 8 x 8 font, one input line with 64 lines of history (up and down), PgUp and PgDn to
scroll, Esc to clear (Ctrl+Esc opens the [menu](03-using-the-desktop-program.md#the-menu)). With the debug panel open, its keys keep their meaning: `P` stops, `N` runs one frame, `I` one
instruction.

While the program is stopped, what you type goes to the debugger; while it runs, to the program, even if it reads the keyboard
(v32kbd). `quit` closes the debugger and the program goes on. F2 restarts the cartridge and keeps the breakpoints.
`--features=-debugger` removes it.

## In a web page

The **Debugger** button or F9 opens a pane below the picture, with buttons for Continue, Step, Next, Finish and Close, and an
input line. The pane is HTML; the console code of the desktop is not used. The page calls C functions that `main.c` exports:

| C function | For |
|---|---|
| `v32web_command(c)` | a key or button: `b` (F9), `x`, `z`, `g` |
| `v32web_debug_line(text)` | a typed command |
| `v32web_debug_text()` | what the debugger has said since last asked |
| `v32web_debug_state()` | 0 off, 1 running, 2 stopped |
| `v32web_debug_where()` | `main.c:14 in move` |

*Exported* means that JavaScript can call them ([chapter 6](06-emscripten.md)). `web/page.js` calls `debugChanged()` after
each command and every 50 ms, so that a breakpoint reached on its own shows up.

The debug files must be inside the page's file system. Two ways:

1. The page names them, and they are fetched from the server beside it:

   ```html
   <div data-v32emu data-cart="game.v32"
        data-debug="game.vbin.debug,game.asm.debug,game.vbin.vars,game.vbin.sym,game.asm.sym,main.c"></div>
   <script src="embed.js"></script>
   ```

   `python3 tools/v32page.py --debug` collects them into the page's attributes by itself. Whoever can read the page can then
   read the sources.

2. The visitor opens or drops them **together with the cartridge**. Do it before the first F9: the files are read when the
   debugger is first entered for a cartridge (and again after a restart).

The page of the listing above, after `set mode = src`, `break main.c:14` and `continue`, reports:

```text
v32sim> continue
[breakpoint] triggered on 0x200000AA (main.c:14 in move)
[200000AA] 4E 00 80 00 MOV   R0,              [0x00000001]
```

A page with more in it can drive the debugger through `window.v32emu.debug`: `state()`, `where()`, `open()`, `stop()`,
`say(line)`, `key(c)`, `ask(line)` (a command whose answer is returned and not shown), and the callback `changed`.

## In the IDE

The IDE uses exactly that object. A click left of a line number sets a breakpoint; **Run** then hands the emulator the
cartridge with all the debug files of the build and the project's sources (`run()` in [`ide/ide.js`](../ide/ide.js)).

```mermaid
sequenceDiagram
    participant E as editor
    participant I as ide.js
    participant D as v32emu.debug
    E->>I: breakpoints (file: lines)
    I->>D: load(rom, debug files and sources)
    I->>D: open(), wait for state 2
    I->>D: ask("set mode = src"), ask("unbreak 0")...
    I->>D: ask("break main.c:12")
    I->>D: ask("continue")
    D->>I: changed(2) at a stop
    I->>E: go(file, line), mark it
```

- **Sync.** `syncNow()` makes the debugger's list equal to the editor's: it removes all breakpoints and sets them again. The
  debugger takes commands only while stopped, so a running program is stopped for a moment when you click in the margin.
- **Adjusted lines.** A breakpoint on a line without code is moved, and the build log says so. On a `{` in the function above:

  ```text
  the breakpoint at main.c:12 stops at line 13, the next one with code
  ```

- **The current line.** `debugState()` parses `where()` into file and line, opens the file and marks the line. A `next` ends
  stopped, as it began, so there is no change of state to announce it; the IDE also asks `where()` every 100 ms.
- With no breakpoints set, Run does not enter the debugger and the program runs at full speed.

The debugger pane below the picture is the page's own, so `print`, `watch`, `backtrace` and the rest are typed there.

## What the debugger cannot do

- No expressions: no `*p`, `a[i+1]` or `s.x + 1`. Names, registers and addresses only; `help` shows the forms of `print`,
  `x` and `watch`.
- No conditional breakpoints. A watchpoint is a condition on one value.
- No source for code without debug files: the BIOS (unless you give v32sim's own), libraries, the stock tools' locals.
- Code rearranged by an optimizer maps to lines less exactly. That holds for command-line builds with v32opt and for the IDE
  with **Optimize with v32opt** in Options ([chapter 10](10-the-ide.md#options)): breakpoints, stepping and variables work as far as
  the lines still exist.
- It is v32sim's debugger without v32sim's command line: run options such as `--frame-stats` or `--input` are not there, and
  in the window the debugger cannot take the keyboard of a terminal for v32kbd.
- In a browser, commands that write files (`screenshot`, `save`) write into the page's memory, and the page offers no way to
  fetch them.
- Sound stops while the program is stopped.

For runs that need the simulator's options, use v32sim itself on the same cartridge and debug files.

## V32TRACE beside it

A debugger shows one moment. For translated cartridges (SYStoV32) v32emu can also record a whole run with v32sim's **V32TRACE**
recorder: F7 starts and stops, F8 sets a marker, `--v32trace[=PREFIX]` records from the start. It needs the translator's
`NAME.v32trace.meta` and `NAME.labels.txt` beside the cartridge and writes `.trace.txt`, `.traps.txt` and `.blocks.txt`, to a
`traces/` folder of your files (`~/.local/v32emu/traces/`) (in a browser, as downloads). The debugger's `mark` command sets a marker too.
[`host/trace.c`](../host/trace.c) is only the naming of files; the recorder is v32sim's, hooked into the console.

## Debugging the emulator itself

When the fault is in v32emu and not in the game, use a debugger for C. The headless program is the easiest target: no window,
repeatable runs. Objects are not rebuilt when only flags change, so start from a clean tree:

```sh
rm -rf build/native
make V32SIM=../v32sim OPT='-O0 -g' headless
gdb --args build/native/v32emu-headless -B ../v32sim/bios/StubBios.v32 --debug=session.dbg --max-frames=300 game.v32
```

`OPT` reaches the v32sim libraries too, so you can step from the host into the console and the debugger:

```text
(gdb) break prompt_line
(gdb) run
(gdb) bt
#0  prompt_line (input=0x... "set mode = src", word=...) at src/input.c:213
#1  0x... in v32dbg_command (line=0x... "set mode = src") at src/simlib.c:321
#2  0x... in debug_frame () at host/headless.c:86
#3  0x... in main (...) at host/headless.c:188
```

For memory errors, build with the sanitizers. They must be on the link line too, so put them in `CC`:

```sh
rm -rf build/native
make V32SIM=../v32sim CC='cc -fsanitize=address,undefined' OPT='-O1 -g' headless
ASAN_OPTIONS=detect_leaks=0 build/native/v32emu-headless ...
```

Without `detect_leaks=0` the leak report lists the allocations v32sim keeps until it exits.

In a browser, the developer tools (F12) show the console, where messages of the page and the module appear, and a debugger for
the JavaScript (`web/page.js` inside `embed.js`, `ide.js`). `window.v32emu` and `window.v32ide` can be called from that console.
Stepping through the C inside the WebAssembly module needs a build with DWARF (`make web OPT='-O1 -g'`, from a clean
`build/web`) and Chrome's C/C++ DevTools extension; this was not tried. A fault that also happens in the native build is much
easier to find there.

The gdb and sanitizer commands were run on Linux. The desktop window's debugger was not driven for this chapter; the headless
program and the pages in Chromium were.

## Try it

1. Build the program above and run `session.dbg`. You get the output shown; change `break main.c:11` to `break move` and see
   the stop move to line 8, the start of the function, where `locals` does not list `next` yet.
2. Run `v32emu game.v32`, press F9, and type `step` a few times before and after `set mode = src`. Before, one instruction at a
   time; after, one line.
3. In the IDE, paste the program into `main.c`, click left of line 12 (the `{`) and press Run. The stop is at line 13, and the
   log says why.
4. Make a page with `data-debug` as above, serve the folder (`python3 -m http.server`), open it, press F9 and type
   `break main.c:14`, `continue`, then `locals`. The program stops at the next bounce with `next` below 0 or above 624.
5. Build the program with the stock tools and compare `break main.c:11`.

Previous: [The sound editors and decoders](14-sound.md) · Up: [Contents](README.md) · Next: [Adding a language](16-adding-a-language.md)
