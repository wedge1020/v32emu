**English** | [Español](06-emscripten.es.md) | [Français](06-emscripten.fr.md)

# 6. Emscripten, a C compiler for the browser

Emscripten turns C and C++ into WebAssembly together with the JavaScript that a WebAssembly module needs to do anything. This chapter starts from nothing: what is in the toolchain, installing a pinned version, what comes out of it, how C and JavaScript call each other, what stands in for files, processes and the main loop, what each linker flag of v32emu does, and how to debug the result. It ends with a small C library and a page that uses it.

It assumes the vocabulary of [chapter 5](05-the-browser-as-a-platform.md): module, instance, linear memory, promise, origin, IndexedDB. The outputs shown are from Emscripten 4.0.9 on Linux x86-64.

## Contents

- [What it is](#what-it-is)
- [Installing it](#installing-it)
  - [The pinned emsdk](#the-pinned-emsdk)
  - [The distribution's package](#the-distributions-package)
  - [The cache and Node](#the-cache-and-node)
- [Hello, world](#hello-world)
  - [In Node](#in-node)
  - [In the browser](#in-the-browser)
- [A cross compiler for make, autotools and cmake](#a-cross-compiler-for-make-autotools-and-cmake)
- [Calling C from JavaScript](#calling-c-from-javascript)
- [Calling JavaScript from C](#calling-javascript-from-c)
- [The file system](#the-file-system)
- [What is missing: processes and blocking](#what-is-missing-processes-and-blocking)
- [The main loop is a callback](#the-main-loop-is-a-callback)
- [The flags v32emu uses](#the-flags-v32emu-uses)
  - [Memory](#memory)
  - [Shape of the output](#shape-of-the-output)
  - [Life of the program](#life-of-the-program)
  - [What the JavaScript can reach](#what-the-javascript-can-reach)
  - [Where it runs, and files](#where-it-runs-and-files)
  - [Code generation](#code-generation)
- [Floating point and determinism](#floating-point-and-determinism)
- [Debugging](#debugging)
- [A complete example: a library and its page](#a-complete-example-a-library-and-its-page)
- [Try it](#try-it)

## What it is

`emcc` is a driver, like `gcc`, over these parts:

| Part | Role |
|---|---|
| **clang** | compiles C to object files for the target `wasm32-unknown-emscripten` |
| **wasm-ld** (lld) | links objects and archives into one `.wasm` |
| **Binaryen** (`wasm-opt`) | optimizes and rewrites the linked module |
| a **libc** | musl, with libc++ and compiler-rt, built for wasm |
| **JavaScript glue** | loads the module and supplies its imports: the role the kernel and `crt0` play natively |
| Python scripts | the driver itself, and tools such as `emar`, `emmake`, `emcmake` |

The target is a 32-bit machine: `int`, `long` and pointers are 4 bytes, `long long` is 8, byte order is little-endian, and `char` is signed by default. Code that assumes 64-bit pointers or an 8-byte `long` breaks here first.

The glue is what distinguishes Emscripten from a bare `clang --target=wasm32`. A module by itself cannot print. The glue implements the few "system calls" the libc makes (`fd_write` for `printf`, a file system for `fopen`), and turns SDL or OpenGL calls into canvas, WebAudio and WebGL calls.

## Installing it

### The pinned emsdk

**emsdk** is Emscripten's own installer: a git repository with a script that downloads a matching set of clang, Binaryen, Node and Emscripten into its own directory. No root, nothing outside that directory.

```sh
git clone https://github.com/emscripten-core/emsdk
cd emsdk
./emsdk install 4.0.9
./emsdk activate 4.0.9
. ./emsdk_env.sh                 # in every new shell
emcc --version
```

Name a version. `install latest` gives you whatever is newest that day (`./emsdk list` shows the choices), and Emscripten changes defaults and removes settings between versions. v32emu was built with **4.0.9**; the project asks for 4.0 or later, and 4.0.9 is what was tried.

`activate` writes `emsdk/.emscripten`, the configuration file that says where clang, Binaryen and Node are. `emsdk_env.sh` puts the tools on the `PATH` and sets `EMSDK` in the current shell, like activating a Python virtual environment. Put the line in your shell's start file only if you want `emcc` to always be this one.

> [!NOTE]
> The downloads come from Google's storage servers, which the machine used for this chapter could not reach, so the `emsdk install` commands above were **not run here**. The outputs below come from Emscripten 4.0.9 packaged by conda-forge. It is the same compiler; paths differ.

### The distribution's package

Ubuntu 24.04 has `apt install emscripten`, version **3.1.6**. It is too old for SDL3: CMake configures SDL 3.4.22 without complaint, and the build then stops.

```text
SDL/src/main/emscripten/SDL_sysmain_runapp.c:29:23: error: expected identifier
EM_JS_DEPS(sdlrunapp, "$dynCall,$stringToNewUTF8");
```

It is also dangerous when both are installed: `/usr/bin/emcc` is found whenever the emsdk environment has not been loaded in that shell. `which emcc` and `emcc --version` come first in every diagnosis. The package's configuration also sets `FROZEN_CACHE`, so it refuses to build libraries into a cache of your own.

### The cache and Node

The C library is not shipped compiled in all its variants. It is built the first time a link needs it, and kept in the **cache** (`upstream/emscripten/cache` in an emsdk; `EM_CACHE` names another directory). The first `hello world` with an empty cache therefore says:

```text
cache:INFO: generating system library: sysroot/lib/wasm32-emscripten/libc.a... (this will be cached in ...)
system_libs:INFO: compiled 1044 inputs in 18.38s
```

This happens again for debug, sanitizer and other variants. If you run several builds in parallel on a new installation, run one small build first, or prebuild with `embuilder build libc`.

Parts of the compiler are JavaScript and run under **Node**, a JavaScript engine for the command line. The configuration's `NODE_JS` says which one. The same Node can run the programs you build, which is how v32emu's tests run the WebAssembly build without a browser (`make test WEB=1`; the Makefile's `NODE` variable chooses the binary).

## Hello, world

```c
#include <stdio.h>
int main(int argc, char **argv)
{
    printf("hello from C, %d argument(s), a pointer is %zu bytes\n", argc - 1, sizeof argv);
    return 0;
}
```

This is [`examples/emcc/hello.c`](examples/emcc/hello.c).

### In Node

```text
$ emcc -O2 hello.c -o hello.js
$ ls -l hello.js hello.wasm
-rw-r--r-- 1 ... 11052 ... hello.js
-rwxr-xr-x 1 ... 6595 ... hello.wasm
$ node hello.js a b
hello from C, 2 argument(s), a pointer is 4 bytes
```

The output name's suffix chooses what is made:

| `-o` | Files | For |
|---|---|---|
| `x.js` | `x.js` (glue) and `x.wasm` | Node, or a page of your own |
| `x.html` | `x.html`, `x.js`, `x.wasm` | a quick look in a browser: a generated page with a text box for output |
| `x.wasm` | the module alone | hosts that provide the imports themselves |
| `x.o` with `-c` | a wasm object file | linking later |

### In the browser

```sh
emcc -O2 hello.c -o hello.html
python3 -m http.server 8000 --bind 127.0.0.1     # open http://127.0.0.1:8000/hello.html
```

It must be served: the glue fetches `hello.wasm`, and a page from disk may not fetch. The `printf` appears in the page's text box and in the console. v32emu never uses the generated HTML; it links a `.js` and writes its own page.

## A cross compiler for make, autotools and cmake

Treat it as any cross toolchain: another `CC` and `AR`.

| Native | Emscripten |
|---|---|
| `cc`, `c++` | `emcc`, `em++` |
| `ar`, `ranlib` | `emar`, `emranlib` |
| `make` | `emmake make` |
| `./configure` | `emconfigure ./configure` |
| `cmake -S src -B build` | `emcmake cmake -S src -B build` |

`emmake` runs its command with `CC`, `AR`, `RANLIB` and the rest set in the environment. With a three-line Makefile that uses `$(CC)` and `$(AR)`:

```text
$ emmake make
.../emcc    -c -o m.o m.c
.../emcc    -c -o l.o l.c
.../emar rcs libl.a l.o
.../emcc -o app.js m.o libl.a
```

A Makefile that assigns `CC = gcc` ignores the environment; pass `make CC=emcc AR=emar` instead, which is what v32emu's Makefile does when it builds v32sim's library. Use `emar` for archives: it writes the symbol index that `wasm-ld` reads.

`emcmake` passes CMake a toolchain file; [tools/sdl3-web.sh](../tools/sdl3-web.sh) is a short real use. `emconfigure` does the same for autotools-style scripts (not exercised here). The usual cross-compiling trap applies: a build that compiles a generator and then runs it needs the generator built with the **host** compiler. Object files are wasm, so a stale native `.o` in the tree gives a link error about an unknown file type.

## Calling C from JavaScript

The linker removes what `main` does not reach, and C names are not visible from JavaScript unless asked for. There are two ways to ask.

```c
#include <emscripten.h>
EMSCRIPTEN_KEEPALIVE int twice(int x) { return 2 * x; }     // keep it and export it
```

or at link time, `-sEXPORTED_FUNCTIONS=_length,_malloc,_free`. The names have a leading underscore there and in JavaScript (`_twice`).

An exported function takes and returns numbers only. A pointer is a number: an offset into linear memory. So a string or a buffer has to be copied into that memory first:

```js
const p = Module._malloc(bytes.length);           // room, from C's own malloc
Module.HEAPU8.set(bytes, p);                      // HEAPU8: a Uint8Array over all of linear memory
Module.ccall('use', null, ['number', 'number'], [p, bytes.length]);
Module._free(p);
```

`ccall(name, returnType, argTypes, args)` is a convenience over `Module._name(...)`: with type `'string'` it copies the string onto the C stack for the duration of the call, and converts a returned `char *` back.

```text
ccall("twice", "number", ["number"], [21])      -> 42
ccall("length", "number", ["string"], ["héllo"]) -> 6      (UTF-8: é is two bytes)
```

`ccall` is a **runtime method**, part of the glue, and it too is left out unless requested with `-sEXPORTED_RUNTIME_METHODS=ccall`. With `-sASSERTIONS`, using one that was left out says so:

```text
Aborted('ccall' was not exported. add it to EXPORTED_RUNTIME_METHODS (see the Emscripten FAQ))
```

Two traps. A `HEAPU8` view is replaced when memory grows, so read `Module.HEAPU8` after the call that might allocate, and do not keep it in a variable. And the module is not ready when the script has been loaded: compiling is asynchronous. Call nothing before `onRuntimeInitialized`, or use `MODULARIZE` and `await`.

v32emu's page does exactly this in `insert()` of [web/page.js](../web/page.js): `_malloc`, `HEAPU8.set`, `ccall('v32web_insert', ...)`, `_free`. All the functions it calls are named `v32web_*` and marked `EMSCRIPTEN_KEEPALIVE` in [host/main.c](../host/main.c), where the desktop build defines the macro as nothing.

## Calling JavaScript from C

`EM_ASM` puts JavaScript statements in the middle of a C function; `EM_ASM_INT` returns a value from them. host/main.c uses it once, to ask the document something that SDL does not know:

```c
    return SDL_GetWindowRelativeMouseMode(window) && EM_ASM_INT({ return document.pointerLockElement ? 1 : 0; });
```

`EM_JS` declares a whole C function whose body is JavaScript. [`examples/emcc/crc.c`](examples/emcc/crc.c):

```c
EM_JS(void, report, (int percent), { Module.onProgress?.(percent); });
```

These are inline assembly for the browser: the text is pasted into the glue, the compiler does not check it, and `$0`, `$1` or the parameter names carry the arguments.

A call into JavaScript runs on the same thread, inside the C call. If it changes the page, nothing is repainted until C has returned to the event loop. A progress bar driven from a long C loop on the main thread never moves; run the module in a worker and post messages.

## The file system

The libc's `open`, `read` and `fopen` work on a file system that the glue implements in JavaScript. It is in memory, it starts almost empty, and it is gone when the page is. The back ends are chosen by mounting:

| Back end | Where the bytes are | Survives a reload | Needs |
|---|---|---|---|
| **MEMFS** | in memory; the default for `/` | no | nothing |
| **IDBFS** | in memory, copied to and from IndexedDB on request | yes, after `syncfs` | `-lidbfs.js` |
| **NODERAWFS** | the real disk, through Node | yes | `-sNODERAWFS`, Node only |

`IDBFS` is not a disk. It is MEMFS plus a command that synchronizes it with a database: `FS.syncfs(true, done)` loads the stored files into memory, `FS.syncfs(false, done)` stores what is in memory. Both are asynchronous. Forget the second and the data is lost on reload; call `main` before the first has finished and the program finds no files. The page handles the second problem with a **run dependency**, a counter that holds `main` back ([web/page.js](../web/page.js), in `preRun`):

```js
    FS.mkdirTree(keepAt); FS.mount(IDBFS, {}, keepAt);
    Module.addRunDependency('keep');
    FS.syncfs(true, err => {
      ...
      Module.removeRunDependency('keep');
    });
```

From C nothing is special: the memory card is written with ordinary file calls into `/cards/`, and `keepCard()` in page.js compares time stamps every two seconds, and when the tab is hidden, and calls `keep()` when one has changed. `keep()` does not use `syncfs(false)`: that also deletes from the database what this tab does not have, and another tab may have put it there ([chapter 9](09-inside-the-page.md)).

To ship files with the program, `--preload-file` puts them in a separate `.data` file and `--embed-file dir@/path` puts them in the module. v32emu does neither; the page carries the BIOS itself and hands it over as bytes.

> [!IMPORTANT]
> `--embed-dir` in the IDE's build is a different thing with a similar name. It is clang's search path for the C23 `#embed` directive, which pastes a file's bytes into an array at compile time. It adds nothing to the file system. v32lua carries its runtime that way ([tools/luaruntime.py](../tools/luaruntime.py) writes the `#embed` lines).

## What is missing: processes and blocking

```c
pid_t p = fork();
printf("fork: %d, %s\n", (int)p, p < 0 ? strerror(errno) : "");
```

```text
fork: -1, Function not implemented
```

It compiles and links, and fails when run. The same holds for `exec` and pipes between programs. A compiler driver that runs other programs needs changing. The IDE compiles v32csharp and V32BASIC, which start v32cc when they finish, with `-Dfork=ide_fork -Dexecvp=ide_execvp -Dwaitpid=ide_waitpid`, and [ide/handover.c](../ide/handover.c) writes the command line to a file for JavaScript to run next. No source of the tools is edited.

Blocking input is the other absence. The page's thread cannot wait ([chapter 5](05-the-browser-as-a-platform.md#why-nothing-may-block)), so a `scanf` in a page asks with the browser's modal dialog (`window.prompt`), which is no interface at all. Under Node, standard input from a pipe works. An interactive program has to be turned inside out: JavaScript calls a C function with each line. That is what `debug_line()` in host/main.c is for the debugger.

## The main loop is a callback

A C program with `while (running) { ... }` would never return to the browser. Emscripten's answer is to hand over the loop body:

```c
static void frame(void)
{
    if (++frames == 3) { puts("three frames, stopping"); emscripten_cancel_main_loop(); }
}
int main(void)
{
    emscripten_set_main_loop(frame, 60, 0);
    puts("main returns");
    return 0;
}
```

```text
main returns
three frames, stopping
```

With 0 as the second argument the calls follow `requestAnimationFrame`, which is what a game wants. `main` returns, and the program stays alive. State that was in `main`'s locals has to become static or be passed along (`emscripten_set_main_loop_arg`).

SDL3 offers the same shape portably, and v32emu uses it, so there is no `emscripten_set_main_loop` in the source. With `#define SDL_MAIN_USE_CALLBACKS 1` you write four functions:

| Function | Called | v32emu does |
|---|---|---|
| `SDL_AppInit` | once | options, window, texture, audio |
| `SDL_AppEvent` | for each event | keys, mouse, controllers, dropped files |
| `SDL_AppIterate` | once per screen refresh | run the frames that are due, draw |
| `SDL_AppQuit` | at the end | close the trace, power off |

On the desktop SDL supplies the `main` with the loop; in a browser it registers the Emscripten main loop for you.

## The flags v32emu uses

`-sNAME=VALUE` is a **setting** of the JavaScript glue and the link; `-sNAME` alone means 1. Settings belong to the link command (a few, like the code generation flags, to the compile too). The lists are `WEBC`, `WEBL`, `PAGEL` and `TOOLF` in the [Makefile](../Makefile). `WEBL` is common to the page and the headless program, `PAGEL` adds the page's, `TOOLF` is for the IDE's tools.

### Memory

| Flag | What it does | Without it |
|---|---|---|
| `-sINITIAL_MEMORY=64MB` | linear memory at start (32 MB for the IDE's tools) | 16 MB; growth then has to happen while loading a large ROM |
| `-sALLOW_MEMORY_GROWTH` | `malloc` may enlarge the memory | the memory is fixed, and running out aborts the program |
| `-sMAXIMUM_MEMORY=4GB` | the ceiling for growth; 4 GB is all of a 32-bit space | the ceiling is 2 GB |
| `-sSTACK_SIZE=1MB` | the C stack (4 MB for the tools) | **64 KB**, and overflow is not detected |

The effect of fixed memory, with a program that allocates 8, 16, 32 MB and so on:

```text
8 MB ok
16 MB ok
Aborted(OOM)
```

With growth it reaches 256 MB. With growth and `-sMAXIMUM_MEMORY=128MB`, `malloc` returns `NULL` at 128 MB and the program can say so.

The stack deserves a warning. It lives in linear memory, there are no guard pages, and a 64 KB default is tiny by Linux standards (8 MB). A recursion that uses 80 KB of it was built three ways:

```text
-O2                              before: hello
                                 RuntimeError: table index is out of bounds
-O1 -sSTACK_OVERFLOW_CHECK=2     Aborted(stack overflow (Attempt to set SP to 0x00010b60,
                                 with stack limits [0x00010b90 - 0x00020b90]). ...)
-O2 -sSTACK_SIZE=1MB             before: hello
                                 after: hello
```

The first run overwrote static data below the stack, including something `printf` needed, and died far from the cause.

### Shape of the output

| Flag | What it does | Without it |
|---|---|---|
| `-sSINGLE_FILE` | the `.wasm` goes inside the `.js`, as base64 | two files, which must travel together and be fetched (so not from disk) |
| `-sMODULARIZE` | the `.js` defines a factory function returning a promise of a fresh instance | the script runs one instance, at load, in the global object `Module` |
| `-sEXPORT_NAME=V32CC` | the factory's name | `Module`; six tools in one page would collide |

```js
const make = require("./m.js");
const a = await make(), b = await make({ print: t => console.log("b says:", t) });
a.callMain(["x"]); b.callMain(["x", "y"]);
```

```text
hello from C, 1 argument(s), a pointer is 4 bytes
b says: hello from C, 2 argument(s), a pointer is 4 bytes
```

The object passed to the factory becomes the module: it is how `print`, `preRun`, `canvas` and `instantiateWasm` are given. The emulator page does not use `MODULARIZE`; there is one emulator, configured through `window.Module` before its code runs.

### Life of the program

| Flag | What it does | Without it |
|---|---|---|
| `-sINVOKE_RUN=0` | `main` is not called at load; you call `callMain(args)` | `main` runs once, with no arguments, before you can put files in place |
| `-sEXIT_RUNTIME` | returning from `main` ends the C runtime: `atexit` handlers run and stdio is flushed | the program is kept alive for later callbacks, and buffered output can stay in the buffer |

```c
atexit(bye); printf("no newline here"); return 3;
```

```text
without:  (nothing printed, exit status 3)
with:     no newline hereatexit ran   (exit status 3)
```

The headless program and the tools are commands and use it. The page does not: its `main` returns (inside SDL) and the callbacks go on. page.js also sets `noExitRuntime: true`.

### What the JavaScript can reach

| Flag | Used for | Without it |
|---|---|---|
| `-sEXPORTED_FUNCTIONS=_main,_malloc,_free` | the page allocates and frees in C's heap. Naming this list replaces the default, so `_main` must be in it | `_malloc` is not there to call |
| `-sEXPORTED_RUNTIME_METHODS=FS,IDBFS,ccall,HEAPU8,addRunDependency,removeRunDependency` | what page.js and ide.js take from `Module` | each is `undefined`, or with assertions aborts with the "was not exported" message |
| (tools) `...=FS,callMain` | put sources in, run, read results out | the worker cannot drive the compiler |

### Where it runs, and files

| Flag | What it does | Without it |
|---|---|---|
| `-sENVIRONMENT=web` (page), `node` (headless), `worker,node` (tools) | only the loading code for those hosts is kept | all are detected at run time, and the output is larger. The wrong value fails at load: a `web` build under Node aborts trying to fetch its `.wasm` |
| `-sNODERAWFS` | C file calls go straight to the real file system | `fopen("game.v32")` looks in MEMFS and fails with `No such file or directory` |
| `-sFORCE_FILESYSTEM` | the whole file system support is included, whether or not the C code uses it | only what the program is seen to need, while page.js calls `FS` from outside |
| `-lidbfs.js` | links the IDBFS back end | with `IDBFS` in the exported methods, the link fails: `undefined exported symbol: "IDBFS"` |

The headless build also has `--pre-js web/node.js`, which pastes a file in front of the glue. That one copies the `V32...` environment variables into the C program's environment; otherwise `getenv` sees a synthetic one (`HOME=/home/web_user`).

The IDE's sound module adds `-sFILESYSTEM=0` to leave the file system out altogether.

### Code generation

| Flag | What it does | Without it |
|---|---|---|
| `-msimd128` | use WebAssembly's 128-bit vector instructions, so clang can vectorize loops over pixels | scalar code |
| `-mno-nontrapping-fptoint` | float-to-int conversion gives `0x80000000` when out of range, as on x86 | it saturates: see the next section |

Both are given when compiling (also to v32sim's library, through `CORE_CFLAGS`) and when linking, where Binaryen must agree. On a loop that adds two float arrays, the object file has two `f32x4` instructions with `-msimd128` and none without. Every current browser has SIMD; a very old one would refuse the whole module.

## Floating point and determinism

v32emu's goal is that a cartridge computes the same bits natively and in a browser. WebAssembly helps: `f32` and `f64` arithmetic is IEEE with round-to-nearest, there is no x87 excess precision and no fused multiply-add. Three things do differ between hosts.

**Conversion out of range.** C leaves it undefined, and the hosts disagree:

```c
volatile float big = 3e10f, nan = NAN;
printf("(int)3e10f = 0x%08x  (int)NAN = 0x%08x\n", (unsigned)(int)big, (unsigned)(int)nan);
```

```text
emcc -O2                             (int)3e10f = 0x7fffffff  (int)NAN = 0x00000000
emcc -O2 -mno-nontrapping-fptoint    (int)3e10f = 0x80000000  (int)NAN = 0x80000000
cc -O2, x86-64                       (int)3e10f = 0x80000000  (int)NAN = 0x80000000
```

**The math library.** `sinf` of musl, glibc and Apple's library can differ in the last bit. The console core does not call the host's: it carries its own `sinf`, `cosf`, `logf`, `powf`, `acosf` and `atan2f` (`core/math/` in v32sim). `--host-math` and `data-host-math` switch that off.

**The compiler.** `-ffp-contract=off` forbids fusing `a * b + c`, which matters on ARM, and `-fwrapv`, `-funsigned-char` and `-fno-strict-aliasing` pin down behaviour that C would leave to the compiler. They are in `CFLAGS_`, used for both builds.

The checks are in [chapter 4](04-headless-and-tests.md): the headless program writes the console's memory and screen to files, and the native and Node builds must give the same ones.

## Debugging

| Flag (at compile and link) | Gives |
|---|---|
| `-sASSERTIONS` | checks in the glue with readable messages; on by default at `-O0` |
| `-sSTACK_OVERFLOW_CHECK=2` | the stack check shown above |
| `-sSAFE_HEAP` | checks each load and store for null and alignment |
| `-g` | DWARF and function names in the module |
| `-gsource-map` | `x.wasm.map`, so the browser shows C sources and lines |
| `-fsanitize=address` | AddressSanitizer |
| `-fsanitize=undefined` | UndefinedBehaviorSanitizer |

A trap without `-g` names functions by number; with it, by name:

```text
RuntimeError: divide by zero
    at wasm://wasm/2e4752c6:wasm-function[2]:0x19d

RuntimeError: divide by zero
    at tr2.wasm.divide (wasm://wasm/tr2.wasm-0004e0b2:wasm-function[2]:0x199)
    at tr2.wasm.__original_main (wasm://wasm/tr2.wasm-0004e0b2:wasm-function[3]:0x1c2)
```

The sanitizers work and read like the native ones (tried under Node):

```text
==42==ERROR: AddressSanitizer: heap-buffer-overflow on address 0x138007c0 ...
WRITE of size 4 at 0x138007c0 thread T0
...
ub.c:3:61: runtime error: signed integer overflow: 2147483647 + 1 cannot be represented in type 'int'
ub.c:3:103: runtime error: load of null pointer of type 'int'
```

Remember that a plain build reads address 0 without complaint, so UBSan or `SAFE_HEAP` finds null pointers that only the native build would crash on. AddressSanitizer needs much more memory (add `-sALLOW_MEMORY_GROWTH`). In practice: find the bug in the native build with `gdb` or `valgrind` if it happens there too, which it usually does.

In the browser's **Sources** panel a module built with `-gsource-map` shows the C files, and breakpoints work on their lines. The maps name the source files by path, so the server has to be able to hand them out. This was not tried for this chapter; Chrome also has an extension that reads DWARF.

## A complete example: a library and its page

[`examples/emcc/`](examples/emcc/) has a small C library: a CRC-32 over a file the user picks, with progress reports to JavaScript and a count of files kept in IndexedDB.

| File | Is |
|---|---|
| [`crc.c`](examples/emcc/crc.c) | the library: `EM_JS`, two exported functions, ordinary `stdio` on a file |
| [`page.html`](examples/emcc/page.html), [`page.js`](examples/emcc/page.js) | a file chooser; creates the module, mounts IDBFS, copies the bytes in |
| [`test.js`](examples/emcc/test.js) | the same module under Node, no page |
| [`Makefile`](examples/emcc/Makefile) | the flags |

```makefile
FLAGS  = -O2 -sMODULARIZE -sEXPORT_NAME=createCrc -sENVIRONMENT=web,node -sALLOW_MEMORY_GROWTH \
         -lidbfs.js -sFORCE_FILESYSTEM \
         -sEXPORTED_FUNCTIONS=_main,_malloc,_free \
         -sEXPORTED_RUNTIME_METHODS=FS,IDBFS,ccall,HEAPU8,addRunDependency,removeRunDependency
```

The heart of the page:

```js
const bytes = new Uint8Array(await file.arrayBuffer());
const p = crc._malloc(bytes.length);            // room in the module's memory
if (!p) { say('out of memory'); continue; }
crc.HEAPU8.set(bytes, p);                       // copy the file into it
seen = [];
say(crc.ccall('describe', 'string', ['string', 'number', 'number'], [file.name, p, bytes.length]));
say('  progress reports: ' + seen.join(' '));
crc._free(p);
```

```text
$ make
$ printf 123456789 > nine
$ node test.js nine
nine: 9 bytes, CRC-32 cbf43926 (file number 1)
$ python3 -m http.server 8000 --bind 127.0.0.1
```

On `http://127.0.0.1:8000/page.html`, choosing `nine` and `hello.c` prints:

```text
crc: ready
nine: 9 bytes, CRC-32 cbf43926 (file number 1)
  progress reports: 0 11 22 33 44 55 66 77 88
hello.c: 162 bytes, CRC-32 97c1dc70 (file number 2)
  progress reports: 0 10 20 31 41 52 62 73 83 94
```

After a reload, the next file is number 3: the count came back from IndexedDB. Under Node it is 1 each time, since nothing is mounted there and `/keep` is plain memory.

## Try it

1. Build `hello.c` for Node with `-O2` and again with `-O2 -sSINGLE_FILE -o one.js`. The second makes no `.wasm`; `node one.js` prints the same line.
2. Remove `ccall` from `EXPORTED_RUNTIME_METHODS` in the example's Makefile, add `-sASSERTIONS`, `make`, `node test.js nine`: it aborts with the "was not exported" message.
3. Remove `-lidbfs.js` and `make`: the link fails naming `IDBFS`.
4. In `page.js`, delete the final `syncfs(false, ...)` line. The count still rises while the page is open, and starts again from 1 after a reload.
5. Compile the float snippet of [Floating point](#floating-point-and-determinism) with your native compiler and with `emcc`, with and without `-mno-nontrapping-fptoint`. You should see the table above (on an ARM host the native line differs).

Previous: [The browser as a platform](05-the-browser-as-a-platform.md) · Up: [Contents](README.md) · Next: [Building v32emu for the web](07-building-for-the-web.md)
