**English** | [Español](09-inside-the-page.es.md) | [Français](09-inside-the-page.fr.md)

# 9. Inside the emulator page

This chapter is the inside of `embed.js`: what happens between the `<script>` tag and the first frame, how the JavaScript
of the page and the C of the emulator call each other, where files live, how sound, input, terminals, memory cards and the
debugger work, and how another page can drive the emulator. It ends by adding a button and the C function behind it.

It reads alongside [web/page.js](../web/page.js), [web/page.css](../web/page.css) and the `v32web_` functions of
[host/main.c](../host/main.c). The browser's ideas are introduced in [chapter 5](05-the-browser-as-a-platform.md) and
Emscripten's in [chapter 6](06-emscripten.md).

## Contents

- [What is in embed.js](#what-is-in-embedjs)
- [From the script tag to the first frame](#from-the-script-tag-to-the-first-frame)
  - [The Module object](#the-module-object)
  - [Loading the cartridge early](#loading-the-cartridge-early)
- [The file system](#the-file-system)
- [Calling C from the page](#calling-c-from-the-page)
  - [The v32web_ functions](#the-v32web_-functions)
- [Time: who runs when](#time-who-runs-when)
- [Sound](#sound)
- [The touch pad](#the-touch-pad)
- [Terminals and v32dev channels](#terminals-and-v32dev-channels)
- [Memory cards in IndexedDB](#memory-cards-in-indexeddb)
- [The debugger pane](#the-debugger-pane)
- [Tracing](#tracing)
- [window.v32emu, for other pages](#windowv32emu-for-other-pages)
  - [A worked example](#a-worked-example)
- [Adding a button and its C function](#adding-a-button-and-its-c-function)
- [Styling](#styling)
- [Try it](#try-it)

## What is in embed.js

[web/embed.sh](../web/embed.sh) makes it by concatenation:

| Part | From | What |
|---|---|---|
| `const V32EMU_CSS` | `web/page.css` | the style sheet, as a string |
| `const V32EMU_BIOS` | v32sim's `bios/StubBios.v32` | the BIOS, compressed with gzip, in base64 |
| `V32LANG` | `lang/lang.js`, `lang/page.*.json` | the translations ([chapter 18](18-translating.md)) |
| the page | `web/page.js` | everything in this chapter |
| the glue | `build/web/single.js` | what `emcc` wrote: the loader, the C library's JavaScript side, SDL's, and the WebAssembly itself (`-sSINGLE_FILE`) |

The whole is then passed through `tools/lang.py ascii`, which writes every non-ASCII letter as `\uXXXX`, so that a page
that does not declare a character set shows the texts correctly.

One file means one request and no paths to configure. The price is that the WebAssembly is carried as text inside a
script, and that a change to one line of `page.js` sends the whole file again.

`page.js` is wrapped in `(() => { ... })();`, a function that is called where it is defined. Its variables are then
private, as `static` ones are in a C file. What it publishes, it assigns to `window`, the object that holds the globals
of a page.

## From the script tag to the first frame

JavaScript in a page runs on one thread, around an **event loop**: a queue of callbacks, run one at a time, each to its
end, like the dispatch loop of a `select()` server. Nothing preempts a running callback, and nothing may block. Work that
takes time (a fetch, a database) returns a **promise**, a value that will be there later; `await` suspends the function
until it is, and lets the loop run other things. It reads like a blocking call and is a coroutine's yield.

```mermaid
sequenceDiagram
    participant B as Browser
    participant P as page.js
    participant G as Emscripten glue
    participant C as C (WebAssembly)
    participant S as Server, IndexedDB
    B->>P: <script src=embed.js> runs
    P->>P: read data- attributes, build the DOM
    P->>S: fetch cartridge and BIOS (not awaited)
    P->>P: set window.Module and window.v32emu
    B->>G: the rest of the script runs
    G->>G: decode and compile the WebAssembly
    G->>P: Module.preRun
    P->>S: mount IDBFS, syncfs (read the stored files)
    S-->>G: removeRunDependency("keep")
    G->>P: onRuntimeInitialized (queues started)
    G->>C: main(): SDL_AppInit, window, audio
    C-->>B: main loop registered
    B->>P: started()
    P->>C: v32web_language, v32web_features, v32web_fix_random
    P->>C: v32web_insert("bios.v32")
    P->>C: v32web_expect("/trace/game.v32") if still loading
    C-->>B: BIOS frames are drawn
    S-->>P: the cartridge has arrived
    P->>C: v32web_insert("/trace/game.v32")
    C-->>B: first frame of the cartridge
```

In words:

1. The script finds the element with `data-v32emu`, or makes one at the end of the page, and copies its `data-`
   attributes into `set` (with `data-options`, the address's `?name=value` pairs are laid over them).
2. It adds the style sheet and writes the screen, buttons and panes into the element. The **DOM** is the tree of objects
   that the browser makes of the HTML; assigning to `innerHTML` parses text into a subtree. Buttons that the features
   leave out are not created.
3. It starts the fetches of the cartridge and of `data-bios`.
4. The glue compiles the WebAssembly and runs `preRun`, then `main`.
5. `started()` puts the settings and the BIOS in, then the cartridge.

The canvas, the element that SDL draws into, has `id="canvas"`, and `window.Module` and `window.v32emu` are globals.
So there is **one emulator in a page**.

### The Module object

`Module` is how a page configures what `emcc` produced. It is set as a global before the glue runs, and the glue takes
it over (`var Module = typeof Module != "undefined" ? Module : {}`).

| Member set by page.js | Purpose |
|---|---|
| `canvas` | the element SDL draws into |
| `noExitRuntime` | keep the program alive when `main` returns |
| `printErr` | where `stderr` goes: the browser's console (F12) |
| `onAbort` | a failed assertion or out-of-memory: show it in the page |
| `preRun` | functions to run before `main` |
| `onRuntimeInitialized` | the module can be called |

`preRun` builds the file system (next section). Reading IndexedDB is asynchronous, but `main` is about to run.
`addRunDependency("keep")` holds `main` back until `removeRunDependency("keep")`; it is a counting semaphore for start-up.

```js
  onRuntimeInitialized: () => setTimeout(started, 0)          // after main() has set the window up
```

Emscripten calls `onRuntimeInitialized` just **before** `main`. `setTimeout(f, 0)` puts `f` at the back of the event
loop's queue, so `started` runs after `main` has returned. With SDL's main callbacks `main` returns at once: the browser
calls SDL back once per screen refresh.

In the web build `SDL_AppInit` loads no BIOS and no cartridge. It waits for the page.

### Loading the cartridge early

A cartridge can be tens of megabytes. Its fetch starts in step 3, beside the compiling of the emulator, and the console
does not wait for it:

- `fetchCart` keeps a small record, `{ bytes, done, coming }`, and shows the progress bar. `follow` reads the answer
  piece by piece (`r.body.getReader()`) and counts bytes. The total comes from `Content-Length`; with a compressed answer
  it is not usable, and only the amount received is shown.
- If the BIOS is in and the cartridge is not (`!load.done && haveBios`), the page calls
  `v32web_expect("/trace/game.v32")`. The console is switched on with an empty slot that is marked as expected
  (`v32_expect_cart` in the core), and the card for that name is put in.
- The BIOS runs, logo and all. When it looks for the cartridge and it is not there, `v32_run_frame` returns
  `V32_NEEDS_CART`, nothing advances, not even the clock, and `emulate` in `main.c` sets `on_hold`.
- When the bytes arrive, `v32web_insert` hands them over (`v32_cart_arrived`). The program cannot tell that they were
  late: frames, clock and random numbers are those of a console that had the cartridge from the start.

`v32web_held()` is 1 while the console stands still; the page polls it to move the progress bar to the middle of the
picture. The debugger and the recorder are refused until the cartridge is there. If it never comes,
`v32web_expect("")` withdraws the expectation.

A counter, `loads`, guards against a slow fetch that finishes after the visitor has opened something else: each load
takes a number, and only the latest may insert.

## The file system

The C code uses `fopen` and friends. In a browser there is no disk, so Emscripten provides a file system in memory, with
a second type, **IDBFS**, whose contents can be copied to and from IndexedDB.

```text
/                              memory (MEMFS): gone when the page is closed
/trace/                        the cartridge in the console, debug files and sources, V32TRACE input
/trace/out/                    recordings
/keep/  or  /keep/NAME/        IDBFS mount point, one per drawer
/keep/.../cards/GAME.memc      memory cards
/keep/.../disks/               disk images
/keep/.../bios.v32             a BIOS the visitor dropped
/keep/.../devices.json         keyboard, mouse and channels chosen for each cartridge
/cards  -> /keep/.../cards     symbolic links, so that the C code has one path
/disks  -> /keep/.../disks
```

`NAME` is `data-storage`, or the page's folder, with `/` written `%2F`. IDBFS names its IndexedDB database after the
mount point, so each drawer is a database of its own (`/keep/%2F~ann%2Flab3%2F`).

`FS.syncfs(true, ...)` copies database to memory, in `preRun` and again (`renew`) before another cartridge goes in. The other direction, `FS.syncfs(false, ...)`,
writes files whose time differs and also **deletes** what the database has and memory does not. With two tabs on one drawer, the second tab's files would be exactly that. So `keep()` in
`page.js` does not call it: it compares the times itself, with IDBFS's own functions `getLocalSet` and `getRemoteSet`, writes what is newer in memory, in one transaction, and deletes nothing.

## Calling C from the page

A WebAssembly module exports functions, and its memory is one large array that JavaScript can see, as `Module.HEAPU8`.
JavaScript passes numbers across; a C pointer is a number, an offset into that array.

- `EMSCRIPTEN_KEEPALIVE` on a C function exports it and stops the linker from dropping it. In the desktop build it is
  defined as nothing, and the same functions serve the keyboard there.
- `Module.ccall(name, returnType, argTypes, args)` calls one, converting strings: a string argument is copied into the
  module for the duration of the call, a `'string'` result is read up to the NUL and copied out.

`page.js` wraps it in one line that derives the argument types from the values:

```js
const call = (name, type, ...args) => Module.ccall(name, type, args.map(a => typeof a === 'string' ? 'string' : 'number'), args);
```

Bulk data goes through `malloc` and the heap array:

```js
  const p = Module._malloc(bytes.length);
  if (!p) return hint(tr('Not enough memory for this cartridge.'));
  Module.HEAPU8.set(bytes, p);
  const ok = call('v32web_insert', 'number', name, p, bytes.length);
  Module._free(p);
```

`Module.HEAPU8` is read again after `_malloc` on purpose. The memory may grow (`-sALLOW_MEMORY_GROWTH`), which replaces
the array; do not keep a copy of it in a variable.

### The v32web_ functions

All are in [host/main.c](../host/main.c), 26 of them.

| Function | What it does |
|---|---|
| `void v32web_language(const char *name)` | language of the program's own texts |
| `int v32web_insert(const char *name, const void *data, int size)` | a BIOS or cartridge, told apart by its signature; powers on; 0 if unusable |
| `void v32web_expect(const char *name)` | start the BIOS while this cartridge is on its way; `""`: it will not come |
| `int v32web_held(void)` | 1: the BIOS is waiting for the cartridge |
| `void v32web_button(int b, int down)` | an on-screen button, gamepad 1 |
| `const char *v32web_error(void)` | the last notice, for instance why an insert failed |
| `void v32web_mute(int on)` | stop or resume queueing sound |
| `double v32web_ms(void)` | smoothed milliseconds per frame |
| `double v32web_fps(void)` | frames run in the last second |
| `int v32web_recording(void)` | 1: a V32TRACE recording is on |
| `void v32web_host_math(int yes)` | float instructions of the host |
| `int v32web_frames(void)` | frames since power-on |
| `void v32web_keyboard(int port)` | v32kbd on port 0 to 3, or -1 |
| `void v32web_mouse(int port)` | v32mouse likewise |
| `int v32web_keyboard_port(void)` | where the v32kbd is, or -1 |
| `int v32web_mouse_port(void)` | where the v32mouse is, or -1 |
| `const char *v32web_channel(int n, const char *spec)` | put a disk or terminal on v32dev channel n, `""` for none; returns what is wrong, or `""` |
| `int v32web_serial_put(int n, const uint8_t *data, int size)` | page to program; returns how many bytes were taken |
| `int v32web_serial_get(int n, uint8_t *data, int size)` | program to page; returns how many bytes were given |
| `int v32web_debug_state(void)` | 0 off, 1 running under the debugger, 2 stopped |
| `const char *v32web_debug_where(void)` | `main.c:12 in main`, or `""` |
| `void v32web_debug_line(const char *text)` | a v32sim command; ignored unless stopped |
| `const char *v32web_debug_text(void)` | what the debugger has said since the last call |
| `void v32web_features(const char *list)` | which commands are allowed |
| `void v32web_fix_random(int n)` | fixed seed n and fixed clock |
| `void v32web_command(int c)` | a command by its letter, below |

The letters of `v32web_command` are the desktop's key bindings in another form: `r` restart, `d` debug panel, `p` pause,
`n` one frame, `i` one instruction, `b` debugger continue or stop, `x` next, `z` step, `g` finish, `e` fix random,
`t` record on or off, `m` marker, `k` and `u` move the keyboard and the mouse to the next port, `f` full screen,
`s` smooth scaling. The function checks the feature bits first, so a feature that a page leaves out is refused to its
key as well as lacking its button.

## Time: who runs when

The emulator and the page share the one thread. A `v32web_` function therefore never runs while a frame is half done, and
needs no locks: each callback runs to its end.

| Callback | Period | Does |
|---|---|---|
| SDL's iterate (`requestAnimationFrame`) | each screen refresh | runs the frames that are due, queues sound, draws |
| timer | 50 ms | debugger text and state; terminal bytes both ways |
| timer | 200 ms | the "Click for sound" note; the held state of the loading bar |
| timer | 1 s | trace state, device menus, fps |
| timer | 2 s | save the card and disks if they changed |

`requestAnimationFrame` asks to be called before the next repaint. A browser stops calling it for a tab that is not
visible, so a hidden emulator stands still. `emulate` in `main.c` runs at most three frames per call to catch up, and
starts over after a long gap rather than racing.

## Sound

SDL opens its audio stream in `SDL_AppInit`, and underneath is a browser `AudioContext`. A browser creates it
**suspended** until the visitor has interacted with the page, so that pages cannot make noise on arrival. SDL cannot
force this; the page wakes it:

```js
const sound = () => { const s = window.Module.SDL3; return s && s.audioContext; };
const wake = () => { const a = sound(); if (a && a.state !== 'running') a.resume().catch(() => {}); };
for (const e of ['pointerdown', 'pointerup', 'keydown', 'touchend']) addEventListener(e, wake, true);
```

The third argument `true` registers for the **capture** phase: the handler sees the event on its way down to the target,
before any handler that might stop it. A game controller's buttons raise no events, so they cannot wake it.

`Module.SDL3.audioContext` is not a public interface of SDL. A new SDL release could rename it; the symptom would be a
silent page and no "Click for sound" note.

`data-play` solves the BIOS case: `started()` awaits a click on a Play button before it inserts anything, so the context
is awake for the first frame.

`sound()` in `main.c` hands SDL the 735 stereo samples of each frame (44100 / 60). The screen's clock and the sound
card's differ slightly, so the sound is played a trifle faster or slower (`SDL_SetAudioStreamFrequencyRatio`, at most 1 %) to keep about four
frames waiting. If they run out all the same, that is a gap: the Load page of the panel counts it, and one frame more is kept waiting from then on.

## The touch pad

The pad is eleven HTML buttons with the console's button numbers in `data-b`, shown only where the main pointer is a
finger (`@media (pointer: coarse)` in the CSS, a condition evaluated by the browser, as an `#if` is by the preprocessor).

```js
for (const b of box.querySelectorAll('[data-b]')) {
  const press = down => e => { e.preventDefault(); call('v32web_button', null, +b.dataset.b, down); };
  b.onpointerdown = press(1); b.onpointerup = b.onpointercancel = b.onpointerleave = press(0);
}
```

`preventDefault` stops the browser's own reaction to the touch (scrolling, selecting text). "Pointer" events cover
mouse, pen and finger. `v32web_button` only notes the state in `touched[]`; `input()` merges it with keyboard and
controller once per frame, for gamepad 1. The numbers, 0 to 10: left, right, up, down, Start, A, B, X, Y, L, R.

The keyboard needs one more setting. SDL would take every key of the page; the hint
`SDL_HINT_EMSCRIPTEN_KEYBOARD_ELEMENT` set to `#canvas` limits it to the times the canvas has the focus, so that the
debugger's input line and a terminal can be typed into.

## Terminals and v32dev channels

A v32 program talks to disks and serial lines through a mailbox in the memory card
([v32io](https://github.com/wedge1020/v32io)). On the desktop the other end of a serial channel is stdin and stdout, or
a TCP port. A page has neither, so the device code (in v32sim's `devices/devhost.c`) has a third kind, `serial:host`:
the other end is a pair of buffers that the embedding program reads and writes.

```mermaid
flowchart LR
    prog[cartridge] <--> box[mailbox in the card]
    box <-->|"each frame"| buf["host buffers in C"]
    buf <-->|"v32web_serial_put / get, every 50 ms"| term["terminal: pre and input"]
```

- Towards the program, up to 16384 bytes wait in C; `v32web_serial_put` returns how many it accepted, and the page keeps
  the rest for the next round.
- Towards the page, 65536 bytes are held. If nobody reads them the older half is dropped.
- The page moves 4096 bytes at a time through one buffer that it allocates once.
- Output is decoded with `TextDecoder` in streaming mode, which keeps the first bytes of a UTF-8 character split between
  two rounds.
- The terminal shows text only. Escape sequences for color and cursor movement, carriage returns and bells are removed,
  backspace deletes, and the last 100,000 characters are kept. A line is sent on Enter.

Why poll and not call into JavaScript when the program writes? The C code stays ignorant of the page, the desktop and the
web build share the device code, and at 50 ms a person does not notice.

A disk is simpler: a file under `/disks`, read and written by the C code directly. `pageDevices` creates it from the
page's `storage:FILE` the first time (or every time for `,ro`), and `keepCard` persists it.

## Memory cards in IndexedDB

The console writes the card to `/cards/GAME.memc` as it would on a desktop: `own_card` in `main.c` picks the path and
creates a blank card (the signature `V32-MEMC` and 262,144 zero words, 1,048,584 bytes) if there is none. That is a write
to memory. The page makes it last:

- every 2 seconds `keepCard` compares the modification times of the card and disks with those of the last save, and calls
  `keep` if one moved;
- it does the same when the page becomes hidden (`visibilitychange`), which includes being closed. A browser does not
  promise to finish asynchronous work of a closing page, so a save made in the last moment is not certain.

**Save card** reads the file and hands it over as a download: a `Blob` (bytes in memory), an address for it
(`URL.createObjectURL`), and a synthetic click on a link with a `download` attribute. **Load card** checks signature and
size, writes the file, syncs and restarts. IndexedDB can also be inspected in the developer tools, under Storage or
Application.

## The debugger pane

The debugger is v32sim's own code, linked into the module. The page is only its terminal.

- `v32web_command('b')` enters it (stopped) or, once in, stops and continues. While it is active, `emulate` calls
  `v32dbg_run_frame` in place of `v32_run_frame`.
- What the debugger prints is collected in C (`hear`). `v32web_debug_text` hands it over and empties the collection.
- `debugChanged` fetches text and state, shows or hides the pane, and enables the input line only in state 2. It runs
  from the 50 ms timer and after each command.
- A typed line goes to `v32web_debug_line`. The line keeps a history (up and down arrows); F9 and F10 work in it.
- The output is cut at 200,000 characters.

A breakpoint that is hit while the program runs is noticed by the timer. Nothing in C calls the page.

For names and source lines the debugger opens files beside the cartridge, which is why the cartridge is inserted as
`/trace/game.v32` and `data-debug` files are written into `/trace`. [Chapter 15](15-the-debugger.md) covers using it.

## Tracing

The V32TRACE recorder ([v32sim](https://github.com/wedge1020/v32sim)) is for cartridges made by a translator that writes
a `.v32trace.meta` and a `.labels.txt` file. **Record trace** asks for the two if the page does not have them, places
them in `/trace` under the cartridge's name, and calls `v32web_command('t')`. `trace_folder("/trace/out/")` set the
destination at start. When recording stops (the button or F7), `traceChanged` notices the change of
`v32web_recording` and downloads each `*_latest.*` file of `/trace/out`. F8 sets a marker.

## window.v32emu, for other pages

A page that wants more than an emulator, the IDE for one, drives it through this object, defined at the end of
`page.js`.

| Member | |
|---|---|
| `box` | the emulator's element |
| `ready()` | a promise, resolved when a cartridge can be loaded |
| `bioses()` | true once a BIOS is in |
| `load(name, bytes, extra)` | empties `/trace`, writes `extra` (`{ name: Uint8Array }`, the debugger's files) there, inserts the cartridge |
| `debug.changed` | set to a function that is called with 0, 1 or 2 when the state changes. It replaces the pane's habit of taking the focus |
| `debug.state()`, `debug.where()` | as the C functions |
| `debug.open()` | enter the debugger, stopped, if it is off |
| `debug.stop()` | stop a running program |
| `debug.say(line)` | run a command as if typed: it and the answer appear in the pane |
| `debug.ask(line)` | run a command and **return** its answer, shown to nobody. Only while stopped |
| `debug.key(c)` | a command letter: `b`, `x`, `z`, `g` |

`ask` works because of the single thread: it fetches pending text first, sends the line and reads the answer within one
callback, so the 50 ms timer cannot take the text in between.

### A worked example

A page that takes a student's cartridge and debug files from the visitor's disk, stops it at a line and reports. Nothing
is uploaded. The cartridge here was built with `v32cc -g` and `v32as -g` from a `main.c` whose line 13 is inside the main
loop and which has a local array `digits`.

```html
<!DOCTYPE html>
<meta charset="utf-8">
<title>Grade one cartridge</title>
<p><input type="file" id="pick" accept=".v32,.debug,.vars,.sym,.c" multiple></p>
<pre id="report">Choose game.v32, its .debug, .vars and .sym files and main.c.</pre>
<div data-v32emu data-features="restart,sound,debugger" data-storage="grading" data-fixed-rng></div>
<script src="/v32emu/embed.js"></script>
<script>
const report = document.getElementById('report');
document.getElementById('pick').onchange = async event => {
  const files = {};
  for (const f of event.target.files) files[f.name] = new Uint8Array(await f.arrayBuffer());
  const cart = Object.keys(files).find(n => n.endsWith('.v32'));
  if (!cart) return;

  await v32emu.ready();
  await v32emu.load(cart, files[cart], files);
  v32emu.debug.changed = state => {
    if (state !== 2) return;                              // 2: stopped
    report.textContent = 'stopped at ' + v32emu.debug.where() + '\n'
      + v32emu.debug.ask('backtrace')
      + v32emu.debug.ask('locals');
  };
  v32emu.debug.open();                                    // starts stopped
  v32emu.debug.ask('break main.c:13');
  v32emu.debug.say('continue');
};
</script>
```

After choosing the files the report reads (the long line is shortened by v32sim itself):

```text
stopped at main.c:13 in main
#0  main (main.c:13)
#1  ?? [0x20000002]
#2  ?? [0x10000008]
[2000022B] 4E 00 00 00 MOV   R0,              0xFF000000
[2000022C] FF 00 00 00 
digits = {49, 0, 268436030, 311, 162, 320, 181, 311, 162, 32, 8, 20, 10, 182, 1, 201, ... (20 words)}    (int[20], BP-20)
[2000022B] 4E 00 00 00 MOV   R0,              0xFF000000
[2000022C] FF 00 00 00 
```

The instruction under each answer is v32sim's own display at a stop. Three things to copy from this:

- `debugger` is in `data-features`. Without it `open()` does nothing at all, because the C side refuses the command.
- `open()` right after `load` stops the console before its first frame, so a breakpoint cannot be missed.
- `data-fixed-rng` makes the same submission give the same report.

The cartridge is a student's program. It runs inside the emulated console, which runs inside the browser's sandbox; it
reaches neither your files nor the page.

## Adding a button and its C function

The task: a **Save picture** button that downloads the screen as a PNG.

It cannot be done well in JavaScript alone: SDL draws the canvas with the graphics card, and its contents are not kept
for reading afterwards. The core has the picture in memory (`v32_framebuffer`, 640 x 360, four bytes a pixel, red
first), so C gives the page the address. In `host/main.c`, among the other `v32web_` functions:

```c
EMSCRIPTEN_KEEPALIVE const void *v32web_picture(void) { return v32_framebuffer(); }
```

In `web/page.js`, three changes. Add the name to the list of features, so that pages can leave it out:

```js
const all = ['open', 'reload', 'restart', 'panel', 'random', 'trace', 'fullscreen', 'sound', 'card', 'devices', 'debugger', 'status', 'pad', 'language', 'picture'];
```

Add the button inside `<nav>`, before Save card:

```js
  ${button('picture', 'picture', tr('Save picture'), tr('The screen, to a .png file'))}
```

And its action, among the other controls:

```js
click('picture', () => {
  if (!cardName) return;                               // no cartridge yet
  const at = call('v32web_picture', 'number') >>> 0;   // an address in the module's memory
  const pixels = new Uint8ClampedArray(Module.HEAPU8.slice(at, at + 640 * 360 * 4).buffer);
  for (let i = 3; i < pixels.length; i += 4) pixels[i] = 255;      // the fourth byte is not an alpha
  const c = document.createElement('canvas'); c.width = 640; c.height = 360;
  c.getContext('2d').putImageData(new ImageData(pixels, 640, 360), 0, 0);
  c.toBlob(async b => download(stem(cardName) + '.png', new Uint8Array(await b.arrayBuffer())));
  canvas.focus();
});
```

Notes on those lines:

- `>>> 0` reads the number as unsigned. A pointer above 2 GB would otherwise arrive negative, and the module may grow to
  4 GB.
- `slice` copies. The view would otherwise change with the next frame, and `ImageData` wants an array of its own.
- The new canvas is never put into the page; it is used only as a PNG encoder.
- `click` does nothing if the page's features left the button out.

The two new texts need their translations in `lang/page.es.json` and `lang/page.fr.json`, or they appear in English and
the check complains:

```text
"Save picture": "Guardar imagen",
"The screen, to a .png file": "La pantalla, a un archivo .png",
```

```text
"Save picture": "Enregistrer l'image",
"The screen, to a .png file": "L'écran, dans un fichier .png",
```

```sh
$ make langcheck          # before adding the two lines, it reported for each language:
page.es.json: 2 of 72 texts have no translation
$ make web V32SIM=../v32sim
```

No Makefile change is needed: `EMSCRIPTEN_KEEPALIVE` exports the function, and `embed.js` is rebuilt because `main.c` and
`page.js` are among its prerequisites. Built this way and clicked in Chromium with a cartridge running, the button saved
`game.png`, 640 x 360, with the program's text in it. (The change is not in the repository.)

To be complete you would also add the name to the feature lists in [docs/WEB.md](../docs/WEB.md) and in the help of
`tools/v32page.py`.

## Styling

`page.js` adds its style sheet to the end of the document's `<head>` when it runs, scoped to the class `v32emu`. The
colors are CSS **custom properties**, variables that the other rules read:

| Property | Used for |
|---|---|
| `--ground` | background |
| `--line` | borders |
| `--text`, `--dim` | text, secondary text |
| `--mark` | focus outlines, the main button, the progress bar |

When two CSS rules match equally well, the later one wins, and the emulator's come after yours. So write yours more
specifically by repeating the class:

```html
<style>
.v32emu.v32emu { --mark: #7cf; }
.v32emu.v32emu nav { justify-content: center; }
</style>
```

| Selector | Element |
|---|---|
| `.screen` | the picture and what lies on it (`.start`, `.loading`, `.quiet`) |
| `nav`, `.status` | the row of buttons, the fps text |
| `.pad` | the touch pad |
| `.devices` | the device menus |
| `.terminal`, `.debugger` | the terminals and the debugger pane (which has both classes) |
| `.v32emu.whole` | a page that the emulator fills (`data-whole`) |

Without `whole`, the picture keeps a 16:9 shape in the width it is given, so put the `<div>` in a narrower parent to make
it smaller. The canvas is scaled with `image-rendering: pixelated`, so pixels stay square-edged.

## Try it

1. On a running page, open the browser's console (F12) and type
   `Module.ccall('v32web_frames', 'number', [], [])` twice, a second apart. The number grows by about 60.
2. `Module.FS.readdir('/cards')` lists this drawer's cards. `await indexedDB.databases()` shows the database named after
   the page's folder.
3. Serve a large cartridge, throttle the network in the developer tools (Network tab), and load with
   `data-bios="StandardBios.v32"`. The logo plays while the bar counts, then the picture waits with the bar in the middle.
4. Type `v32emu.debug.open()` and then `v32emu.debug.ask('help')` in the console. The second returns the debugger's help
   as a string.
5. Add the Save picture button, build, and save a picture. Then open a page with `data-features="-picture"`: the button
   is gone.

Previous: [Deploying it on a server](08-deploying.md) · Up: [Contents](README.md) · Next: [The IDE: building it and working in it](10-the-ide.md)
