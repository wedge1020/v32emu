**English** | [Español](05-the-browser-as-a-platform.es.md) | [Français](05-the-browser-as-a-platform.fr.md)

# 5. The browser as a platform

The web build of v32emu is a C program compiled for a machine you may not have programmed: the browser. This chapter describes that machine to someone who knows C and Unix, and only as much of it as v32emu and its IDE use: what a page is, how its code is loaded and scheduled, how it sees bytes, where it may read from, what it can keep, how it runs things in parallel, and which tools show you what it is doing.

Each idea is compared with its nearest Unix or C relative, with the point where the comparison stops working. The examples are in [examples/browser/](examples/browser/); they need a browser and `python3`, no compiler.

## Contents

- [A page is a process](#a-page-is-a-process)
- [Three languages: HTML, CSS, JavaScript](#three-languages-html-css-javascript)
- [Loading scripts, and scope](#loading-scripts-and-scope)
- [The DOM](#the-dom)
- [Events and the event loop](#events-and-the-event-loop)
  - [Why nothing may block](#why-nothing-may-block)
  - [Promises and async](#promises-and-async)
- [Bytes: typed arrays](#bytes-typed-arrays)
- [Getting files: fetch](#getting-files-fetch)
- [Origins](#origins)
  - [The same-origin policy and CORS](#the-same-origin-policy-and-cors)
  - [file:// against http://](#file-against-http)
  - [Secure contexts](#secure-contexts)
- [Keeping data: localStorage and IndexedDB](#keeping-data-localstorage-and-indexeddb)
- [Workers](#workers)
- [WebAssembly](#webassembly)
- [Picture and sound](#picture-and-sound)
  - [canvas, 2D and WebGL](#canvas-2d-and-webgl)
  - [WebAudio and the autoplay rule](#webaudio-and-the-autoplay-rule)
- [The user's files](#the-users-files)
- [The developer tools](#the-developer-tools)
- [Try it](#try-it)

## A page is a process

Serve the examples and open one:

```sh
cd tutorial/examples/browser
python3 -m http.server 8000 --bind 127.0.0.1
# then open http://127.0.0.1:8000/scope.html
```

`http.server` hands out the files of the current directory and does nothing else. That is also all a server has to do for v32emu: the program runs in the visitor's browser.

When the browser opens a URL it fetches an HTML document, and then whatever that document names (style sheets, scripts, pictures). The result, document plus running code, is a **page**. Think of it as a process:

| Unix | Browser | Where the comparison ends |
|---|---|---|
| a process | a page (one tab) | it has no `argv`, no environment, no working directory |
| its address space | the JavaScript heap of the page | you never see addresses or call `free`; there is a garbage collector |
| the executable | HTML, CSS and scripts, fetched by URL | fetched again (or from a cache) on every visit; nothing is installed |
| the kernel's system calls | the objects the browser offers (`document`, `fetch`, `indexedDB`...) | there is no way below them: no file descriptors, no sockets, no `fork`, no `mmap` |
| uid and permissions | the **origin** of the page ([below](#origins)) | it identifies where the code came from, not who is running it |
| `exit` | closing or reloading the tab | the code is not told in any way it can rely on; save as you go |

The page is a sandbox. It cannot read your disk, start a program or open a TCP connection. Everything that looks like that in the IDE (files, a compiler, a memory card) is built from what is in this chapter.

## Three languages: HTML, CSS, JavaScript

| Language | What it says | Closest relative |
|---|---|---|
| **HTML** | what is on the page, as a tree of elements: a heading, a button, a canvas | a data file that is parsed into a structure |
| **CSS** | how elements look: rules of the form *selector* `{` *property*`:` *value* `}` | a configuration file applied by pattern matching |
| **JavaScript** | what the page does | the program |

[`examples/browser/scope.html`](examples/browser/scope.html) has all three:

```html
<style>
  body  { font: 16px/1.5 system-ui, sans-serif; }
  #log  { background: #12181f; color: #d8e0e8; padding: 8px; }
  .warn { color: #ffd060; }
</style>
</head>
<body>
<h1>Scripts and scope</h1>
<pre id="log"></pre>
<script src="one.js"></script>
<script src="two.js"></script>
</body>
```

A CSS selector `body` matches elements by tag, `#log` the one element with `id="log"`, `.warn` every element with `class="warn"`. The same selectors are used from JavaScript to find elements (`document.querySelector`), so they are worth knowing even if you never style anything.

v32emu's page has its CSS in [web/page.css](../web/page.css) and its script in [web/page.js](../web/page.js). Its HTML is mostly written by that script at run time, which is why [web/index.html](../web/index.html) is a dozen lines.

JavaScript reads like C with the types removed. What matters here: values have types and variables do not; `const` and `let` declare block-scoped variables; functions are values and can be stored and passed, and they keep access to the variables around the place they were written (a **closure**: a function pointer that carries its environment, instead of your `void *userdata`); `x => x + 1` is a short function; `` `a ${b} c` `` is string interpolation; `{ a: 1, f() {} }` makes an object on the spot.

## Loading scripts, and scope

A `<script src="...">` is fetched and run at the point where the parser meets it, in document order. `two.js` can use what `one.js` defined, and not the other way round, like object files resolved by a one-pass linker. A script that looks for an element must come after that element in the file.

These are **classic scripts**, and they share one global scope: a top-level `var`, `const`, `let` or `function` in one is visible to all the others. There is no `static`. (JavaScript also has **modules**, `<script type="module">`, with `import` and `export` and a scope per file. v32emu does not use them: modules are fetched under CORS rules, so they do not load from a page opened from disk, and a single concatenated file is easier to hand out.)

The way to get a private scope in a classic script is a function, called as soon as it is defined: an **IIFE** (immediately invoked function expression). [`one.js`](examples/browser/one.js):

```js
(() => {
  const secret = 42;                    // like a static at file scope
  window.counterAPI = { peek: () => secret };      // the one thing that gets out
})();
```

`window` is the global object. Assigning a property of it is how code exports a name. `scope.html` shows:

```text
one.js has run
two.js sees counter = 1
two.js sees secret: undefined
through the exported object: 42
window.counter = 1, window.say is a function
```

All of [web/page.js](../web/page.js) is inside `(() => { ... })();`, and it sets two globals on purpose: `window.Module`, which the emulator's glue reads, and `window.v32emu`, which the IDE uses to drive the emulator. A page that includes `embed.js` therefore gets no surprise globals called `set`, `box` or `open`.

There is no package manager and no **bundler** in this repository (a bundler is the web world's linker: it follows `import` lines and writes one file). `embed.js` is made by `cat`, in [web/embed.sh](../web/embed.sh); [chapter 7](07-building-for-the-web.md) goes through it.

## The DOM

The browser parses HTML into a tree of objects, the **Document Object Model**. Code does not write to the screen; it changes the tree, and the browser redraws what changed, later, when your code has returned. Compare curses: you edit a structure in memory and `refresh()` shows it, except that here the refresh is not yours to call.

| Operation | Call |
|---|---|
| find an element | `document.getElementById('log')`, `document.querySelector('[data-id="open"]')` |
| make one and attach it | `const e = document.createElement('span'); parent.append(e)` |
| set its text | `e.textContent = 'text'` |
| replace its content with parsed HTML | `e.innerHTML = '<b>bold</b>'` |
| hide it | `e.hidden = true` |
| react to it | `e.onclick = () => ...` or `addEventListener('click', ...)` |

`innerHTML` parses its string, so putting untrusted text into it is the same class of bug as passing user input to `system()`. Text goes in with `textContent`.

Attributes beginning with `data-` are free for a page's own use, and appear in JavaScript as `element.dataset`: `data-cart="game.v32"` is `dataset.cart`, `data-fixed-rng` is `dataset.fixedRng`. That is how a page configures v32emu without writing any JavaScript.

## Events and the event loop

A page has one thread for its code, and that thread runs the loop you have written many times with `poll`:

```c
int main(void)
{
    setup();                            /* the scripts, run once, top to bottom */
    for (;;) {
        task = next_task();             /* a click, a key, a timer, data that arrived */
        task.handler(task.data);        /* your code: must return */
        run_microtasks();               /* promise reactions, until there are none */
        if (time_to_repaint()) {
            run_animation_frame_callbacks();
            repaint();
        }
    }
}
```

The difference is that the loop is the browser's. You do not write `main`; you register handlers and return. There is no blocking `read`: you say what to call when the data is there.

`requestAnimationFrame(f)` asks for one call of `f` before the next repaint, normally at the display's refresh rate, and much less often or not at all while the tab is hidden. A frame loop asks again from inside itself ([`loop.html`](examples/browser/loop.html)):

```js
let frames = 0;
function frame() {                       // the body of the main loop
  $('frames').textContent = ++frames;
  requestAnimationFrame(frame);          // "call me again before the next repaint"
}
requestAnimationFrame(frame);
```

This is why [host/main.c](../host/main.c) has no `main` loop. It uses SDL3's callbacks (`SDL_AppInit`, `SDL_AppEvent`, `SDL_AppIterate`), and SDL drives `SDL_AppIterate` from `requestAnimationFrame` in a browser and from a real loop on the desktop. A display may refresh at 144 Hz while the console runs at 60, so `emulate()` in the same file decides from the clock how many console frames are due.

### Why nothing may block

While your handler runs, the loop does not turn. No clicks, no timers, no repaint. Change the DOM and then compute for three seconds, and the change appears after the three seconds. The second button of `loop.html` does that:

```js
$('block').onclick = () => {
  say('busy...');                        // you will not see this until the loop below is over
  const end = performance.now() + 3000;
  while (performance.now() < end) {}
  say('done');
};
```

The frame counter stops, and `busy...` and `done` appear together. A handler that never returns gets the tab the "page is not responding" dialog. There is no `sleep()` to call, and no way to wait for an event in the middle of a function and have other events handled meanwhile, except the one in the next section. Long work goes to a [worker](#workers).

### Promises and async

A **promise** is an object for a result that is not there yet: a future. It ends once, *fulfilled* with a value or *rejected* with an error. `p.then(f)` registers `f` to run, as a microtask, when it does. `async` and `await` are the syntax that makes a chain of these look like blocking code:

```js
const sleep = ms => new Promise(done => setTimeout(done, ms));
$('sleep').onclick = async () => {
  say('going to sleep');
  await sleep(3000);                     // returns to the event loop here
  say('awake');
};
```

`await` does not block. The compiler splits the function at that point: it returns to the event loop, and the rest runs later, as a continuation. It is closer to a coroutine than to a system call. An `async` function always returns a promise, so its caller does not have the result on return either, and must `await` it in turn. Errors travel the same way: a rejected promise becomes an exception at the `await`, and one that nobody awaits is reported in the console as unhandled and otherwise lost.

The third button of `loop.html` shows the order:

```text
1: the handler itself
2: still the handler
3: a promise reaction (a microtask)
4: a timer (a new task)
```

## Bytes: typed arrays

JavaScript numbers are IEEE doubles, and its ordinary arrays are not memory. For binary data there are **typed arrays**: a block of bytes (`ArrayBuffer`) and views that give it an element type.

| C | JavaScript |
|---|---|
| `calloc(16, 1)` | `new ArrayBuffer(16)` |
| `uint8_t *` with its length | `Uint8Array` |
| `uint32_t *` | `Uint32Array` |
| `p + 8` | `a.subarray(8)` (same memory) |
| `malloc` + `memcpy` of the rest | `a.slice(8)` (a copy) |
| `memcpy(dst + k, src, n)` | `dst.set(src, k)` |
| reading a struct field with a stated byte order | `new DataView(buffer).getUint32(offset, true)` |

[`bytes.js`](examples/browser/bytes.js) runs in Node (JavaScript without a browser) or pasted into a browser's console:

```text
$ node bytes.js
V32-CART
44 33 22 11 11 22 33 44
words[2] = 0x11223344  words[3] = 0x44332211
subarray sees 255  slice sees 68
past the end: undefined  length: 16
300 -> 44  -1 -> 255
```

Two things to take from it. `Uint32Array` uses the byte order of the machine, which is little-endian on everything that runs a current browser; `DataView` defaults to **big-endian**, and reads little-endian only when you pass `true`. Vircon32 files are little-endian, so a `DataView` call without that last argument is a bug. Second, there is no memory corruption: reading past the end gives `undefined`, writing past it does nothing, and a value too large for the element is truncated as a C conversion would.

page.js works with `Uint8Array` throughout: a cartridge is one, and `signature()` turns its first eight bytes into `V32-CART` to decide what was opened.

## Getting files: fetch

`fetch(url)` is an HTTP client returning a promise. There is one `await` for the status and headers and another for the body ([`fetch.html`](examples/browser/fetch.html)):

```js
const r = await fetch(url);                      // headers have arrived
if (!r.ok) return say(url + ': HTTP ' + r.status);
const bytes = new Uint8Array(await r.arrayBuffer());           // the body has arrived
```

A 404 is not an error: the promise is fulfilled and `r.ok` is false. It is rejected only when there is no HTTP answer to speak of (no network, or the browser refusing). A relative URL is resolved against the **page**, not against the script that calls `fetch`. That is why `data-cart="game.v32"` names a file beside the page, even when `embed.js` comes from another server.

`fetch` obeys the HTTP cache. page.js passes `{ cache: 'no-cache' }`, which means "ask the server whether it changed", so that **Reload** gets the new build of a cartridge.

## Origins

The **origin** of a URL is its scheme, host and port: `http://127.0.0.1:8000`. Path does not count. `http://lab46/~ann/` and `http://lab46/~bob/` are one origin; `http://lab46` and `https://lab46` are two.

The origin is the browser's unit of trust, as the uid is the kernel's. Storage belongs to an origin, permissions are granted to an origin, and code from one origin is restricted in what it can read of another.

### The same-origin policy and CORS

A page may *use* many things from other origins: show their pictures, and run their scripts. A `<script src="https://server/v32emu/embed.js">` works from any page, and the script then runs **as part of that page**, with the page's origin, not the server's. Loading a script is like `source`-ing a shell file: you trust it completely.

A page may not *read* data from another origin unless that server allows it with a response header, `Access-Control-Allow-Origin`. The mechanism is called **CORS** (cross-origin resource sharing). `fetch.html` asks for a file on port 8001, which is another origin. Start a second server there (`python3 -m http.server 8001 --bind 127.0.0.1`) and reload. The second server's log shows the request and the file being sent, yet the page gets:

```text
http://127.0.0.1:8001/bytes.js: TypeError: Failed to fetch
```

and the console says why:

```text
Access to fetch at 'http://127.0.0.1:8001/bytes.js' from origin 'http://127.0.0.1:8000' has been
blocked by CORS policy: No 'Access-Control-Allow-Origin' header is present on the requested resource.
```

The check is in the browser, on the answer. It protects users from pages that would read with the user's cookies; it does not protect the server from being asked. For v32emu it means: `embed.js` can live on one server and pages on another with no configuration, but a cartridge on a third server needs that server to send the header ([chapter 8](08-deploying.md)).

### file:// against http://

A page opened from disk has a `file:` URL, and the browser gives such a page an opaque origin (`null`) that matches nothing, not even the file next to it. In Chromium:

| From a page opened as `file://` | Result |
|---|---|
| `<script src="one.js">`, a script beside it | loads |
| `fetch('bytes.js')`, a file beside it | refused: `URL scheme "file" is not supported.` |
| `fetch` from an HTTP server without the CORS header | blocked, origin `'null'` |
| `new Worker('worker.js')` | refused: `cannot be accessed from origin 'null'` |

This one rule shapes the web build. The IDE and the one-file page `v32emu.html` carry everything inside. `tools/v32page.py --js` turns a cartridge into a script, because scripts may be loaded and data may not. The IDE creates its worker from a string in memory instead of from a file. Firefox and Safari have their own variations on these rules; only Chromium was tried here.

### Secure contexts

Some features exist only in a **secure context**: a page from `https:`, from `localhost` or `127.0.0.1`, or (in Chromium) from disk. A plain `http://` page from another machine is not one, and there the object is missing or the call fails. `isSecureContext` tells you which you have.

In v32emu this hits two things: recording from the microphone in the IDE's wave editor, which says so when the page is plain http, and the file pickers of [The user's files](#the-users-files). Playing cartridges does not need it. Test on `127.0.0.1` and then serve over http from a classroom machine, and you will have tested a different set of features from the one your students get.

## Keeping data: localStorage and IndexedDB

A page has no files. It has two stores that survive a reload, both belonging to the origin and held in the visitor's browser profile.

| | `localStorage` | IndexedDB |
|---|---|---|
| Shape | string keys, string values | databases of object stores: keys to values, including `Uint8Array` |
| Calls | synchronous | asynchronous, in transactions |
| Size | a few megabytes | much larger, a share of the free disk |
| Closest relative | a tiny dotfile | a dbm file |
| Used by v32emu for | the chosen language; the IDE's last project | memory cards, BIOS, disks (page); projects (IDE) |

[`keep.html`](examples/browser/keep.html) uses both. The IndexedDB half shows the shape of the API, which predates promises: you ask, and set `onsuccess`.

```js
const request = indexedDB.open('demo', 1);                          // a database: keys and values, asynchronous
request.onupgradeneeded = () => request.result.createObjectStore('files');     // first time: the schema
request.onsuccess = () => {
  const db = request.result;
  const t = db.transaction('files', 'readwrite'), files = t.objectStore('files');
```

Reload the page and both counts rise. Three things to tell students. The data is per browser profile: another computer starts empty. "Clear site data" deletes it, and a private window forgets it on closing. And all pages of one origin share it: on a server where every student has `/~name/`, one student's page can read what another's stored. page.js keeps pages out of each other's way by using a directory name per folder of pages (`keepAt`), which is tidiness and not protection.

## Workers

A **Web Worker** is the answer to "nothing may block": another thread of execution with its own globals and its own event loop. In Unix terms it is a child process with a pipe each way, not a pthread. It shares no variables with the page and has no DOM. They exchange messages.

| Unix | Worker |
|---|---|
| `fork` + `exec` | `new Worker('worker.js')` |
| writing to the pipe | `postMessage(value)` |
| reading it | the `onmessage` handler |
| `kill` | `worker.terminate()` |

[`worker.html`](examples/browser/worker.html) and [`worker.js`](examples/browser/worker.js):

```js
const data = new Uint8Array(1 << 20).fill(1);
worker.postMessage({ id: 1, data });                                  // copied
say('after a copy:      the page still has ' + data.length + ' bytes');
worker.postMessage({ id: 2, data }, [data.buffer]);                   // moved
say('after a transfer:  the page has ' + data.length + ' bytes');
```

```text
after a copy:      the page still has 1048576 bytes
after a transfer:  the page has 0 bytes
page got: {"id":1,"sum":1048576,"document":"undefined"}
page got: {"id":2,"sum":1048576,"document":"undefined"}
```

A message is a deep copy of the value, unless a buffer is listed in the second argument, and then it changes owner without being copied and the sender's view becomes empty. The "tick" counter on the page keeps running while the worker spins for a second on each message.

The IDE runs v32cc, v32as and the other tools in one worker ([ide/worker.js](../ide/worker.js)), so the editor stays usable during a build. Each request carries an `id` and the answer repeats it, which is how replies are matched to promises. [Chapter 11](11-inside-the-ide.md) covers it.

(Real shared-memory threads exist, through `SharedArrayBuffer`, but a page only gets them if the server sends two extra security headers. v32emu uses none, so that any static server will do.)

## WebAssembly

**WebAssembly** (wasm) is a binary instruction set for a virtual stack machine, which the browser compiles to native code. It is what C is compiled to here. Four words are used with exact meanings:

| Term | What it is | Unix relative |
|---|---|---|
| **module** | the compiled code, with lists of what it needs and offers | an executable or shared object on disk |
| **instance** | a module with its memory and globals, ready to call | a process |
| **linear memory** | one contiguous, growable array of bytes, addressed from 0 | the address space (heap, data and part of the stack) |
| **imports / exports** | functions and objects passed in / made available | undefined symbols / the symbol table |

Where it differs from a process: an instance can do nothing that its imports do not give it. It has no system calls. `printf` in a wasm program ends in a call to an imported JavaScript function. Code is not in linear memory, so a function pointer is an index into a table, the call stack with its return addresses cannot be overwritten by a buffer overflow, and reading address 0 is an ordinary read, not a segfault. An access outside the memory stops the call with an exception.

[`wasm.js`](examples/browser/wasm.js) builds a module byte by byte, about forty bytes of instructions that add up bytes in memory and pass the total to an imported function:

```js
const imports = { env: { put: v => console.log('the module calls put(' + v + ')') } };
const a = await WebAssembly.instantiate(module, imports);             // a process running it
const b = await WebAssembly.instantiate(module, imports);             // another one

const memory = new Uint8Array(a.exports.memory.buffer);               // its whole address space
memory.set([10, 20, 30], 100);
console.log('sum(100, 3) in a =', a.exports.sum(100, 3));
console.log('sum(100, 3) in b =', b.exports.sum(100, 3));
```

```text
$ node wasm.js
imports: env.put
exports: memory sum
the module calls put(60)
sum(100, 3) in a = 60
the module calls put(0)
sum(100, 3) in b = 0
memory of a: 65536 bytes
RuntimeError: memory access out of bounds
```

The two instances share code and nothing else. The IDE relies on this: a tool is compiled once (`WebAssembly.compile`) and instantiated afresh for every file, which gives each run clean global variables, as `exec` would.

The page's JavaScript sees linear memory as one `ArrayBuffer`. Passing a cartridge to C therefore means: ask C for room (`malloc`, an exported function), copy the bytes into the buffer at that offset, call with the offset as the pointer. [Chapter 6](06-emscripten.md#calling-c-from-javascript) does it step by step.

## Picture and sound

### canvas, 2D and WebGL

A `<canvas>` element is a bitmap you draw on. You ask it for a **context** of one kind, and it keeps that kind:

- `getContext('2d')`: drawing calls, and `putImageData` to copy your own RGBA pixels. A framebuffer ([`av.html`](examples/browser/av.html)). The IDE's picture and sound editors use it.
- `getContext('webgl')` or `'webgl2'`: OpenGL ES, in JavaScript.

v32emu's picture is computed in C, as a 640 by 360 array of pixels. `SDL_AppIterate` uploads it to an SDL texture and draws that, and SDL's renderer in this build asks the canvas for a `webgl` context. So the GPU scales the picture; the console's GPU itself is emulated on the CPU.

A canvas has two sizes: the `width` and `height` attributes are the pixels of the bitmap, and CSS decides how large it appears. `image-rendering: pixelated` keeps the enlargement sharp.

### WebAudio and the autoplay rule

**WebAudio** is a graph of nodes, from sources through effects to `audioContext.destination`, processed on the browser's audio thread. SDL uses one node that calls back for each block of samples (`ScriptProcessorNode`, which Chromium logs as deprecated in the console; the warning comes from SDL and is harmless today).

The rule that surprises everyone: a page may not make sound until the visitor has clicked, touched or pressed a key in it. A context created earlier exists in state `suspended`, and `resume()` works from inside such a handler. `av.html` shows `audio: suspended` until you press **Beep**. A gamepad button does not count.

page.js listens for `pointerdown`, `pointerup`, `keydown` and `touchend` and resumes SDL's context then, and shows **Click for sound** while it is suspended. The `data-play` attribute puts a button in front of the cartridge, so that the click comes before the logo's chime.

## The user's files

A page can get at a file only if the user hands it over.

| Way | What the page gets | Where it works |
|---|---|---|
| `<input type="file">` or drag and drop | a copy, read once | everywhere |
| **File System Access**: `showOpenFilePicker`, `showDirectoryPicker` | a **handle** that can be read again, and a directory handle written to after permission | Chromium-based browsers, secure contexts |

A handle is the nearest thing to an open file descriptor, except that reading it again sees the file as it is now, by name. That is what **Reload** does in Chrome and Edge: run `make`, click, and the new build loads. Where the API is missing, `pick()` in page.js falls back to the input element, and the IDE's **Open folder** becomes **Import folder**, a copy. Handles can be stored in IndexedDB, which is how the IDE remembers which folder a project is.

Writing in the other direction is a download: `download()` in page.js wraps bytes in a `Blob` (an immutable chunk of data), makes a temporary `blob:` URL for it with `URL.createObjectURL`, and clicks a link to it.

## The developer tools

F12 (Ctrl+Shift+I; in Safari they must first be enabled in the settings) opens the tools. The names below are Chromium's; Firefox's are close.

| Panel | What it shows | Think of |
|---|---|---|
| **Console** | messages, uncaught errors, a prompt that evaluates JavaScript in the page | stderr plus a REPL attached to the process |
| **Network** | every request with status, size, headers and timing | `tcpdump` plus the server's access log, seen from the client |
| **Sources** | the files, breakpoints, stepping, call stack, variables; wasm as text | `gdb` |
| **Performance** | a recording of where the time went, frame by frame and thread by thread | `perf`, `strace -tt` |
| **Application** | localStorage, IndexedDB, and **Clear site data** | `ls` of the page's state, and `rm` |
| **Memory** | the size of the JavaScript heap and what holds it | `valgrind --tool=massif` |
| the browser's task manager (Shift+Esc in Chrome) | CPU and memory of each tab and worker | `top` |

Habits that save an afternoon:

- Open the console **before** reporting that a page "does nothing". An error at load time is printed there and nowhere else.
- In Network, tick **Disable cache** while developing. Otherwise you may be looking at yesterday's `embed.js`. It applies only while the tools are open.
- A page's internals that are global can be typed at the prompt. In v32emu's page, `Module.ccall('v32web_frames', 'number', [], [])` returns the number of frames the console has run.
- There is no `strace`. The nearest thing is that every effect goes through a JavaScript function, so a breakpoint on it, or a `console.log` before it, sees the call.

## Try it

1. Serve `examples/browser/` and open `scope.html`, then open the same file from disk with `file://`. Both show the same five lines: classic scripts work either way. Type `secret` and then `counter` at the console prompt: a `ReferenceError`, then `1`.
2. In `loop.html`, press the busy-wait button. The counter freezes for three seconds and both messages appear at once. Press the sleep button: the counter keeps going.
3. Open `fetch.html` over http, then from disk. Over http the first line succeeds and the second says `HTTP 404`; from disk all three fail with `TypeError`, and the console gives a different reason for each kind.
4. Open `worker.html` from disk. The page reports nothing and the console says the worker script cannot be accessed. Serve it over http and it works.
5. In `keep.html`, reload a few times, then look in the Application panel for the `demo` database, press **Clear site data**, and reload: both counts are 1 again.
6. In `av.html`, watch the state text. It is `suspended` until the first click on **Beep**, then `running`.

Previous: [The headless program and the tests](04-headless-and-tests.md) · Up: [Contents](README.md) · Next: [Emscripten, a C compiler for the browser](06-emscripten.md)
