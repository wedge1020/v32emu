**English** | [Español](11-inside-the-ide.es.md) | [Français](11-inside-the-ide.fr.md)

# 11. Inside the IDE: tools in a worker

v32cc, v32as and the other tools are command-line C programs that read files, write files, print diagnostics and exit. This chapter shows how the IDE runs them unchanged in a browser: how they are compiled, how each run gets a fresh process of sorts and a file system, how `fork()` is replaced, how the optimizer is put into the pipeline, how the page talks to the thread that does the work, and how a set of files becomes a cartridge.

All of the builder is in `ide/build.js`, which knows nothing about web pages. The same file runs in Node, and the chapter ends by using it from a command line.

## Contents

- [A command-line program as a module](#a-command-line-program-as-a-module)
  - [The compiler flags](#the-compiler-flags)
  - [One instance per run](#one-instance-per-run)
  - [The sdk blob](#the-sdk-blob)
  - [Which tools go in](#which-tools-go-in)
  - [The project folder in memory](#the-project-folder-in-memory)
  - [run, step by step](#run-step-by-step)
- [Where there were processes](#where-there-were-processes)
- [v32lua's runtime](#v32luas-runtime)
- [The worker](#the-worker)
  - [Starting up](#starting-up)
  - [The messages](#the-messages)
- [build, the pipeline](#build-the-pipeline)
  - [Diagnostics](#diagnostics)
  - [The optimizer step](#the-optimizer-step)
  - [Finding textures and sounds](#finding-textures-and-sounds)
  - [The packer and the cartridge layout](#the-packer-and-the-cartridge-layout)
  - [Maps and debug files](#maps-and-debug-files)
  - [media.js on demand](#mediajs-on-demand)
- [Parts that only the page has](#parts-that-only-the-page-has)
  - [The tutorial reader](#the-tutorial-reader)
  - [The vi keys](#the-vi-keys)
- [The builder in Node](#the-builder-in-node)
- [How equality with the native tools is tested](#how-equality-with-the-native-tools-is-tested)
- [Try it](#try-it)

## A command-line program as a module

**WebAssembly** is an instruction set for a virtual machine that browsers and Node execute. A `.wasm` file is comparable to an executable: code plus initial data. A compiled **module** is that file after the engine has translated it to host code, like a program's text segment loaded and ready. An **instance** is a module plus its own **linear memory** (one flat array of bytes: the data, heap and stack of a C program) and its global variables. It is comparable to a process. The comparison ends at the operating system: there is none. An instance can do nothing except compute and call the JavaScript functions it was given. Every `open`, `write` or `exit` is such a call, answered by the loader code that Emscripten writes into the `.js` file next to the `.wasm` (chapter [6](06-emscripten.md)).

### The compiler flags

The `Makefile` compiles each tool from its project's sources with these common flags:

```makefile
TOOLF   = -O2 -w -sMODULARIZE -sINVOKE_RUN=0 -sEXIT_RUNTIME -sEXPORTED_RUNTIME_METHODS=FS,callMain -sALLOW_MEMORY_GROWTH -sENVIRONMENT=worker,node -sSTACK_SIZE=4MB -sINITIAL_MEMORY=32MB
```

| flag | meaning | why |
|---|---|---|
| `-sMODULARIZE` | the `.js` defines a function that creates an instance, instead of running at once | many instances, on demand |
| `-sEXPORT_NAME=V32CC` | the function's name (one per tool) | they are all concatenated into one script |
| `-sINVOKE_RUN=0` | do not call `main()` at creation | files must be in place first |
| `-sEXIT_RUNTIME` | on `exit()`, run `atexit` handlers and flush stdio | output is complete, as with a process |
| `-sEXPORTED_RUNTIME_METHODS=FS,callMain` | make the file system and `main()` reachable from JavaScript | that is the whole interface |
| `-sALLOW_MEMORY_GROWTH` | linear memory may grow | compilers allocate as they need |
| `-sSTACK_SIZE=4MB` | the C stack in linear memory | recursive descent over deep syntax trees |
| `-sENVIRONMENT=worker,node` | the loader only supports these hosts | the tools never run on the page's thread |

The paths that a native build bakes in with `-D` point into a directory `/sdk` that exists only inside an instance: `-DV32CC_INCDIR='"/sdk/include"'`, `-DV32AS_LIBDIR='"/sdk/aslib"'`, and so on. Otherwise the sources are untouched.

### One instance per run

Making an instance returns a **promise**: an object standing for a result that is not there yet, on which you attach what to do when it is, roughly a job's handle and its `wait` combined. `await` in the code suspends the function until the result arrives.

The builder creates a new instance for every invocation of every tool and throws it away afterwards. A second C project build creates a new v32cc and a new v32as. The reason is that these programs are written to run once:

- global and `static` variables keep their values, so a second call of `main()` would start with the first call's symbol table, error count and option flags;
- memory not freed before the end is the normal style of a compiler, because the kernel reclaims it;
- `exit()` has run the `atexit` handlers and shut the C runtime down.

This can be seen in Node with the built v32cc. Calling `callMain` twice on one instance:

```text
call 1 status 0 output file true
call 2 status 1 output file false
```

The second call fails and prints nothing. The alternative would be to make every tool re-entrant, in seven projects, forever. A new instance costs much less: the module is compiled once (`WebAssembly.compile`), and instantiating it again only allocates and initialises memory. It is the difference between loading a program from disk and `fork` from an already loaded one.

### The sdk blob

A tool needs its headers and libraries. The `Makefile` rule for `build/ide/sdk.made` collects them:

| directory | contents | from |
|---|---|---|
| `include/` | v32cc's headers, the console's headers below `vircon32/` | `V32CC/inc` |
| `lib/` | v32cc's C libraries (`.v32a`), without the stock-dialect and v32nix ones | `V32CC/bin/lib` |
| `aslib/` | `.inc` files of v32as | `V32AS/lib` |
| `lua/` | v32lua's Lua libraries, and `words.json` for completion | `V32LUA/lib`, `doc/API.md` |
| `cs/` | the C# library and runtime | `V32CSHARP/lib/v32csharp` |
| `cxx/` | `<v32/...>` headers and v32c++'s C library | `V32CXX` |
| `basic/` | BASIC's runtime and `words.json` | `V32BASIC` |

In the build used here that is 144 files and about 3 MB. They travel as one block, made in `tools/ide.py`: a 32-bit little-endian length, a JSON list of `[path, size]` pairs of that length, then the files' contents back to back. It is a tar file reduced to what is needed. The block is compressed with gzip and written into the script as **base64** text, since a script can hold text and not raw bytes. The `.wasm` files are stored the same way. The worker reverses both steps:

```js
const unpack = async s => new Uint8Array(await new Response(new Blob([Uint8Array.from(atob(s), c => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
```

`atob` decodes base64; `DecompressionStream` is the browser's built-in zlib, used as a filter in a pipe.

### Which tools go in

`make ide LANGS="c asm"` builds a smaller IDE ([chapter 21](21-configuring-the-ide.md#what-make-ide-puts-in)). `tools/ide.py` is given the languages, and `opt` for the optimizer, and has one table, `all_tools`: for each tool its files, the
function Emscripten made, the languages that need it and its directories of the sdk. Only the chosen tools, and their parts of the sdk, are written into `ide.js`. It also writes two lists into the script: `V32IDE_HAS`, the
languages for the page, and `V32IDE_MAKE`, the tools' functions for the worker. `tools.cc` or `tools.opt` is therefore simply missing in an IDE built without it, and `build()` checks.

### The project folder in memory

Emscripten's `FS` is a file system kept in JavaScript objects, **MEMFS**. To the C code it is an ordinary file system: `fopen`, `readdir` and `stat` work. It is private to the instance, starts almost empty (`/tmp`, `/home`, `/dev`, `/proc`), and vanishes with it, like a `tmpfs` mounted for one process.

Before `main()` runs, the builder writes the sdk below `/sdk/` and the project's files below `/p/`, creates `/p/obj`, and makes `/p` the current directory. So the tools see relative paths, `main.c`, `src/square.c`, `obj/hello.asm`, and their messages name files the way the project does.

### run, step by step

This is the whole function:

```js
function run(tool, args, files, sdk) {
  const said = [];
  return tool({ print: t => said.push(t), printErr: t => said.push(t) }).then(M => {
    const put = (path, data) => { M.FS.mkdirTree(path.replace(/\/[^/]*$/, '') || '/'); M.FS.writeFile(path, data); };
    for (const p in sdk) put('/sdk/' + p, sdk[p]);
    M.FS.mkdirTree('/p/obj');
    for (const p in files) put('/p/' + p, files[p]);
    M.FS.chdir('/p');
    let status;
    try { status = M.callMain(args); } catch (e) { if (e && e.name === 'ExitStatus') status = e.status; else { status = 99; said.push(tr('{0} stopped: {1}', args[0], e)); } }
    const out = {};
    const walk = d => { for (const n of M.FS.readdir(d)) if (n !== '.' && n !== '..') { const p = d + '/' + n; if (M.FS.isDir(M.FS.stat(p).mode)) walk(p); else out[p.slice(3)] = M.FS.readFile(p); } };
    walk('/p');
    return { status, said, files: out };
  });
}
```

1. `tool(...)` creates an instance. `print` and `printErr` are what Emscripten calls for each line on stdout and stderr. Both go into one list, `said`, in the order printed, as with `2>&1`.
2. `put` is `mkdir -p` plus a write.
3. `callMain(args)` builds `argv` in linear memory and calls `main`. `argv[0]` is supplied by Emscripten; `args` are the rest.
4. The exit status. `callMain` returns it, or an `exit()` surfaces as a JavaScript exception named `ExitStatus`. Anything else (an abort, a stack overflow, memory exhausted) is a crash of the tool; it gets status 99 and a line saying why.
5. `walk` reads back every file under `/p`, the inputs included, into a plain object from path to bytes. That object is the input of the next tool. There is no pipe between tools; there is this directory, copied out and in.

`callMain` is synchronous: it returns when the program ends. Nothing else happens in that thread meanwhile, which is why this runs in a worker.

Memory: an instance starts with 32 MB and may grow up to Emscripten's default limit of 2 GB. When `run` returns, nothing refers to the instance any more and the engine's garbage collector frees it. There are no leaks to chase in the tools, for the same reason as with real processes.

## Where there were processes

v32csharp and V32BASIC are translators: they write C, then `fork()` and `execvp()` v32cc and wait for it. WebAssembly has no processes. The `Makefile` renames the three calls at compile time, for these two tools:

```makefile
-Dfork=ide_fork -Dexecvp=ide_execvp -Dwaitpid=ide_waitpid
```

and links in `ide/handover.c`:

```c
int ide_fork(void) { return 0; }                       // "the child", which goes on to execvp()
int ide_waitpid(int pid, int *status, int options) { (void)pid; (void)options; *status = 0; return 0; }
int ide_execvp(const char *file, char *const *argv)
{
    FILE *f = fopen("obj/next", "w");
    (void)file;
    if (!f) return -1;
    for (argv++; *argv; argv++) fprintf(f, "%s\n", *argv);
    fclose(f);
    exit(0);
}
```

`ide_fork` returns 0, so the program believes it is the child and takes the path that execs. `ide_execvp` writes the argument list, one per line, to `obj/next` and exits successfully. The builder then reads that file and runs v32cc with exactly those arguments, on the files the translator left. The parent's branch never runs; whatever a tool did after its compiler returned would have to be done by `build()`.

The argument list being the tool's own, the IDE does not have to know how v32csharp calls v32cc. The log of a C# build shows it:

```text
v32csharp -g --no-build-scripts --keep-c main.cs -o obj/game.asm --rom-xml=obj/game.xml
v32cc --hosted -I /sdk/cs -g --rom-xml obj/game.xml --rom-xml-ext --no-build-scripts obj/game.c -o obj/game.asm
v32as -g obj/game.asm -o obj/game.vbin --no-build-scripts
```

The builder adds to the list before running v32cc: `--rom-xml-ext`, and `--emit-hints` when the program will be optimized.

`ide/handover.c` is also linked into v32opt, which calls `execvp()` on **itself**: when one of the compiler's hints turns out not to hold, it starts again without it. The builder runs v32opt in a loop for as long as
it leaves an `obj/next` behind.

v32c++ asks **itself** too, which files of a library a program needs, and reads the answer through `popen()`. `ide_popen` in the same file writes the question to `obj/scan.cmd` and ends the run. The builder runs v32c++ with that
command line, keeps what it prints in `obj/scan.out` and starts the first command again; this time `ide_popen` finds the answer there. None of these files shows among the build's products.

## v32lua's runtime

v32lua carries its runtime, pieces of Vircon32 assembly, inside its own executable. Natively it does that with the assembler directive `.incbin` in `src/runtime_embed.S`. That file is host assembly, and there is no such assembler for WebAssembly here. `tools/luaruntime.py` reads the `.S` file, takes each symbol and the file it includes, and writes the same symbols in C with `#embed`:

```c
const char runtime_memory_start[] = {
#embed "runtime/memory.s"
, 0 };
const char runtime_datetime_start[] = {
#embed "runtime/datetime.s"
, 0 };
```

The `, 0` is the `.byte 0` of the original. The compile adds `--embed-dir=$(V32LUA)/src` so the paths resolve. A new runtime section in v32lua is picked up at the next `make ide` without an edit here.

## The worker

JavaScript in a page runs on one thread, which also draws the page and handles input, in an **event loop**: take the next event, run its handler to the end, repeat. A long computation in a handler freezes everything. A **Web Worker** is a second thread with its own event loop and its own heap. It shares no variables with the page; the two exchange messages with `postMessage`, which copies the data (or, for a buffer listed as *transferred*, hands it over without copying, after which the sender no longer has it). Think of a child process connected by a pair of message queues, with the difference that messages are structured values, not byte streams.

`ide/worker.js` is the worker's program. It is not fetched from a URL: `ide.js` holds its whole text in a string (tools, `build.js`, `worker.js`), wraps it in a **Blob**, an in-memory file with a URL of its own, and starts a worker from that. This keeps the IDE in one file and working from disk.

### Starting up

At creation the worker decompresses and compiles all the modules in parallel (`Promise.all`, which waits for a set of jobs), those that `V32IDE_MAKE` names, unpacks the sdk, and makes a table `tools`. Each entry is a factory that instantiates the already compiled module:

```js
const tool = (make, m) => o => make({ ...o, instantiateWasm: (imports, done) => { WebAssembly.instantiate(m, imports).then(x => done(x, m)); return {}; } });
```

`instantiateWasm` is Emscripten's hook for "I will create the instance myself". Without it the loader would fetch a `.wasm` file.

### The messages

Every request from the page carries a number `id`, and the reply carries the same one. `request()` in `ide.js` keeps a table of numbers to waiting promises, a minimal RPC.

| direction | message | meaning |
|---|---|---|
| page to worker | `{ id, build: { name, files, options, only }, lang }` | build this project; `lang` is the language of messages |
| worker to page | `{ id, result }` | the outcome, with the cartridge's buffer transferred |
| page to worker | `{ id, headers: true }` | send the completion words |
| worker to page | `{ id, result: { c, lua, cxx, bas, cs } }` | read from the headers and libraries in the sdk |
| page to worker | `{ id, convert: bytes, name, to }` | convert one file with MEDIAtoVIRCON (for the sound editor) |
| worker to page | `{ audio, data }` | please decode this sound; only the page has Web Audio |
| page to worker | `{ audio, left, right }` or `{ audio, error }` | the samples |
| worker to page | `{ audio, media: true }` | please load `media.js` |
| page to worker | `{ audio, js, wasm }` or `{ audio, error }` | its contents |

So requests go both ways: while the page waits for a build, the worker may ask the page for something and wait for that. Neither blocks, because both sides only register what to do when an answer arrives. A build that fails inside the builder still replies, with `ok: false` and the reason in `log`.

## build, the pipeline

`build({ name, files, options, only }, tools, decodeAudio)` takes a project as an object from path to bytes and returns:

```js
//     -> { ok, log, messages: [{ file, line, col, kind, text }], rom, debug: { name: Uint8Array }, words, title }
```

The choice of language is described in chapter [10](10-the-ide.md#how-the-ide-decides-what-a-project-is). A language for which there are no tools, or that is not in `only` (the page's `data-languages`), ends the build there. What follows:

```mermaid
flowchart TD
    tmx[.tmx maps] -->|maps| files[project files + obj/*.vmap]
    files --> lang{language}
    lang -->|.cs| cs[v32csharp] -->|obj/next| cc1[v32cc]
    lang -->|.bas| bas[V32BASIC] -->|obj/next| cc2[v32cc]
    lang -->|.cpp, or C via v32c| cxx[v32c++] -->|obj/NAME.c| cc3[v32cc]
    lang -->|.c| cc4[v32cc]
    lang -->|.lua .p8 .tic| lua[v32lua]
    lang -->|.asm| as
    cc1 --> opt[v32opt, if asked for]
    cc2 --> opt
    cc3 --> opt
    cc4 --> opt
    lua --> opt
    opt --> as[v32as]
    as -->|obj/NAME.vbin| pack[pack]
    xml[ROM definition] --> res[find and convert textures and sounds]
    res -->|.vtex .vsnd| pack
    pack --> rom[NAME.v32]
```

Every arrow between tools is assembly or C text in the files object. The log records each command line before running it, which is how you can reproduce a build natively.

Errors that the builder itself finds (no program to build, a file not found, a picture too large) are thrown as a class `Wrong` and end up as messages like the compilers'.

### Diagnostics

The page wants `{ file, line, col, kind, text }`. The tools print text. `understand()` recognises two shapes:

| shape | written by |
|---|---|
| `main.c:12:5: error: ...` (column optional) | the gcc-like tools |
| `[Semantic Error] on line 3: ...`, with `in FILE` when it is another file | v32lua |

Lines that match neither (summaries, context) stay in the log and make no entry. When a tool fails and no line was recognised as an error, the builder adds one saying which tool failed and with what status, so a failure is never silent.

### The optimizer step

The level is `options.optimize`, or else a `-O1`, `-O2`, `-O3` or `-Os` found among the option words for v32csharp, v32cc, V32BASIC or v32lua. It is used if the language is not assembly and `tools.opt` exists. Then those words
are taken out of the compilers' lines, v32cc gets `--emit-hints`, and between compiler and assembler the compiler's assembly is set aside as `obj/NAME.unopt.asm` and v32opt writes `obj/NAME.asm` from it:

```text
v32cc -g -Wall --emit-hints main.c -o obj/game.asm --rom-xml obj/game.xml --rom-xml-ext --no-build-scripts
v32opt -O2 obj/game.unopt.asm -o obj/game.asm
v32as -g obj/game.asm -o obj/game.vbin --no-build-scripts
```

v32cc's line tables describe the text before optimizing, so the builder deletes them; v32as makes new ones from the `;@src` comments that v32opt keeps. That is why breakpoints work in the optimized program, as far as a line
still has code of its own.

### Finding textures and sounds

The ROM definition is read by `definition()`, a small regular-expression reader of the XML, comments removed and entities decoded. Each texture and sound path then goes to `find()`, which tries in order:

1. the path, relative to the definition's folder and then to the project's root: as written, then with each extension of its kind;
2. the table that `conversions()` made from the build files: output name to input name. A `tiled2vircon` line with `-o FOLDER` goes into a second table, `.maps`: map to folder;
3. any file of the right kind with the same name, the one whose trailing folders agree best. When several agree equally well, `find()` takes the first and calls its argument `unsure` with all of them, which `build()` turns into a warning;
4. a single file whose path, with `/`, `_`, `.`, `-` and spaces folded together, ends in the wanted name.

A found `.vtex` or `.vsnd` is used as it is. Anything else is converted:

- `texture()`: `png()` is a PNG reader of its own, including interlacing, all color types and 1 to 16 bits, with zlib from `DecompressionStream`. The browser's image decoder is not used for PNG because it may alter colors (color management, premultiplied alpha), and the console must get the numbers in the file, as `png2vircon` gives them. Other formats go to MEDIAtoVIRCON, and without it to the browser's decoder with both alterations switched off.
- `sound()`: a WAV of 16, 24 or 32-bit PCM at 44100 Hz, one or two channels, is copied sample by sample, as `wav2vircon` does. Other kinds go to the decoders in `ide/audio/` (compiled into `v32sound.wasm`), then MEDIAtoVIRCON, then the browser's own decoder on the page.

Two other functions read the build files, without running them: `forStock()` and `headerFolders()`, with `forV32c()` beside them. Chapter [10](10-the-ide.md#what-is-read-from-build-files) lists what they recognise. These are heuristics made of regular expressions; the log says when `forStock` changed how the build was done.

### The packer and the cartridge layout

`pack()` is `packrom` in 20 lines. A cartridge is a 128-byte header followed by three blocks, all numbers 32-bit little-endian, all offsets and lengths in bytes:

| offset | bytes | contents |
|---|---|---|
| 0 | 8 | `V32-CART` or `V32-BIOS` |
| 8, 12 | 4, 4 | format version 1, revision 0 |
| 16 | 64 | title, zero-terminated |
| 80, 84 | 4, 4 | cartridge version, revision |
| 88, 92 | 4, 4 | number of textures, number of sounds |
| 96, 100 | 4, 4 | program: offset (128), length |
| 104, 108 | 4, 4 | video ROM: offset, length |
| 112, 116 | 4, 4 | audio ROM: offset, length |
| 120 | 8 | zero |

The program block is the `.vbin` file whole, with its 12-byte header (`V32-VBIN`, word count). Each texture is a `.vtex` file (`V32-VTEX`, width, height, RGBA pixels); each sound a `.vsnd` (`V32-VSND`, sample count, 4 bytes per stereo sample). For the two-file project of chapter 10:

```sh
$ od -A d -t x4 -j 80 -N 48 game.v32
0000080 00000001 00000000 00000001 00000000
0000096 00000080 00000258 000002d8 00000410
0000112 000006e8 00000000 00000000 00000000
```

Program at 128, 600 bytes (147 words and the header); video at 728, 1040 bytes (16 x 16 pixels and a 16-byte header); audio at 1768, empty.

### Maps and debug files

`maps()` does what `tiled2vircon` does: each tile layer of a `.tmx`, read by `ide/tmx.js`, becomes `LAYER.vmap`, one word per tile, the tile set's `firstgid` subtracted and empty cells as 0. `layers()` does this for every map of the project and places each under `obj/`, under `obj/MAP/`, and in the folder that a build file gives `tiled2vircon` ([chapter 20](20-tile-maps.md#the-vmap-files)). These are added to the files before the compiler runs, so C's `embedded` declaration or `datafile` in assembly can name them. (`#embed` also finds them, but gives one element per byte, not per word.) A map file you put at that path yourself is not overwritten. `#tilemap` and its likes need none of this: the compiler reads the `.tmx`.

After a successful assembly, every `obj/*.debug`, `*.vars` and `*.sym` is returned in `debug`. The page writes these and all text sources into the emulator's file system, under their base names, and v32sim's debugger reads them there (chapter [15](15-the-debugger.md)).

### media.js on demand

`media.js` is a script that does one assignment: `window.V32IDE_MEDIA = { js, wasm }`, the loader as text and the module compressed. It is not part of `ide.js`. When `convert()` first needs it, the worker posts `{ media: true }`; the page adds a `<script>` element that loads `media.js` from beside `ide.js` (or finds it already present, as in `v32ide.html`), and posts the two strings back. The worker loads the text with `importScripts` from another Blob URL and compiles the module. If the file is missing, `tools.media` fails, and the builder falls back to the browser.

## Parts that only the page has

### The tutorial reader

`ide/reader.js` is the pane, `ide/markdown.js` turns Markdown into HTML. The pages are rendered in the browser, so that the files the reader shows are the very ones GitHub shows: there is nothing to generate and keep up to date, a course can put its own `.md` files beside a page, and any web server that hands out files will do. Everything in a file is escaped. Of HTML only a few plain tags without attributes come through, such as `<kbd>` and `<details>`, and a link is followed only if it is relative, `http`, `https` or `mailto`, so a page of a library cannot run a script. The reader learns what there is from `library.json`, the index that v32ref's `tools/library.py` writes: the pages by series, the examples with the files each one needs, and the words that F1 looks up. It takes the files from an address or from a `.zip`.

### The vi keys

`ide/vi.mjs` is bundled into `ide/vi.js`, apart from `editor.js`, so that `WITHOUT=vi` can drop it. It cannot bring its own copy of CodeMirror: the library recognizes its own objects by identity, and an extension made with a second copy would not work in the editor. So `editor.mjs` exports, as `parts`, the CodeMirror names that the vi keys import, and `tools/editor.sh` has esbuild replace each import of an `@codemirror/` module in `vi.mjs` by constants taken from `V32EDITOR.parts`. A newer codemirror-vim that imports another name stops the bundling until the name is added to `parts`.

## The builder in Node

Node is a JavaScript engine for the command line, with files and processes. It also runs WebAssembly. Since `build.js` asks its caller for the tools, only the factories differ: `ide/node-tools.js` loads them from `build/ide/`, those that are there. This script, [examples/v32build.js](examples/v32build.js), builds a project folder into a cartridge:

```js
#!/usr/bin/env node
// v32build.js PROJECT_FOLDER: a project folder to NAME.v32, with the IDE's builder. V32EMU: the v32emu tree.
const fs = require('fs'), path = require('path');
const emu = process.env.V32EMU || '../v32emu';
const V32BUILD = require(path.resolve(emu, 'ide/build.js'));
const tools = require(path.resolve(emu, 'ide/node-tools.js')).load(path.resolve(emu, 'build/ide'));

function read(dir, to = '', out = {}) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (/^(\.|obj$|bin$|build$|node_modules$)/.test(e.name)) continue;
    const at = path.join(dir, e.name);
    if (e.isDirectory()) read(at, to + e.name + '/', out);
    else if (!/\.v32$/i.test(e.name)) out[to + e.name] = new Uint8Array(fs.readFileSync(at));
  }
  return out;
}

(async () => {
  const folder = path.resolve(process.argv[2] || '.'), name = path.basename(folder);
  const r = await V32BUILD.build({ name, files: read(folder) }, tools);
  for (const line of r.log) console.log(line);
  if (!r.ok) process.exit(1);
  fs.mkdirSync(path.join(folder, 'obj'), { recursive: true });
  fs.writeFileSync(path.join(folder, r.base + '.v32'), r.rom);
  for (const f in r.debug) fs.writeFileSync(path.join(folder, 'obj', f), r.debug[f]);
})();
```

On the two-file project, in a folder `game`, after `make ide`:

```sh
$ V32EMU=$HOME/v32/v32emu node v32build.js game
v32cc -g -Wall src/main.c src/square.c -o obj/game.asm --rom-xml obj/game.xml --rom-xml-ext --no-build-scripts
v32as -g obj/game.asm -o obj/game.vbin --no-build-scripts
game.v32: 147 words of program, 1 texture, 0 sounds, 2 KB, in 0.4 s
```

It needs no compiler on the machine, only Node and `build/ide/`. There is no `decodeAudio` argument, so a sound that neither the built-in decoders nor MEDIAtoVIRCON read is an error here. Run the cartridge in the headless emulator (chapter [4](04-headless-and-tests.md)) to check it:

```sh
$ v32emu-headless -B StubBios.v32 --max-frames=120 --exit-status game/game.v32; echo $?
2
```

2 means it was still running at the frame limit.

The same project built natively, with the two command lines of the log, a `.vtex` of the same pixels and `packrom`, gave a file identical byte for byte (`cmp`).

## How equality with the native tools is tested

The claim that the IDE accepts and produces what the command line does is checked by scripts in `tests/`, each of which builds a corpus twice and compares.

| script | corpus | compared |
|---|---|---|
| `ide.js TOOLS V32CC V32AS FOLDER PACKROM` | every project with a ROM definition below FOLDER | whole cartridges; needs Python with Pillow for the native textures |
| `ide_cs.js TOOLS V32CSHARP V32CC V32AS` | v32csharp's samples and tests | `.vbin` |
| `ide_cxx.js TOOLS V32CXX V32BASIC V32CC V32AS` | demos, samples and tests of both | `.vbin`, or refused by both |
| `ide_libs.js TOOLS V32CC HEADLESS BIOS` | C beside C++, objects (`.v32o`) and libraries (`.v32a`) of both compilers, run in the headless emulator | the right answer in RAM, or the right error |
| `ide_asm_opt.js TOOLS V32REF HEADLESS BIOS` | v32ref's assembly examples with and without v32opt, played | the same pictures |
| `ide_lua.js TOOLS V32LUA V32AS` | v32lua's tests and demos | assembly and `.vbin` |
| `ide_paths.js TOOLS` | made in the script | that renamed converted files are found |

`ide.js` takes the command lines from the builder's own log and runs them with the native binaries, so the comparison is of the tools, not of two ideas about their options.

```sh
$ node tests/ide_cs.js build/ide ../v32csharp ../v32cc ../v32as
v32csharp in the IDE: 36 programs the same, 4 refused by both, 0 different; the slowest took 1531 ms
```

`ide_cs.js` asks for the native v32csharp to be built with clang, as the WebAssembly one is: gcc orders two prototypes differently.

## Try it

1. In `build/ide/`, run `ls -l *.wasm`. Then `for f in *.wasm; do echo $f $(gzip -9c $f | base64 -w0 | wc -c); done` shows what each tool adds to `ide.js`: roughly half its raw size. Lua's is the largest of the compilers.
2. Save the script above and build one of your own projects with it. The log shows the command lines; run them natively in the same folder and compare the `.vbin` files with `cmp`. With the same tool versions they are identical.
3. Add `console.error(args, Object.keys(out))` before the `return` in `run()` and build again with the script. Each tool prints its arguments and every file it saw and made. Remove the line afterwards.
4. Make a folder with `a.c` and `b.c` that both define `main`, and build it. The linker's `duplicate definition of 'main'` appears, with file and line, as from the command line.
5. Make a folder with `level.tmx`, a map whose layer `ground` has CSV data `1,2,0,3` and whose tile set has `firstgid="1"`, and a `main.c` with `embedded int[ 4 ] map = "obj/ground.vmap";` that prints `map[ 1 ]`. It builds without a converter step, and the value is 1.

Previous: [The IDE: building it and working in it](10-the-ide.md) · Up: [Contents](README.md) · Next: [Inside the IDE: the editor and the projects](12-editor-and-projects.md)
