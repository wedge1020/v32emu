**English** | [Español](16-adding-a-language.es.md) | [Français](16-adding-a-language.fr.md)

# 16. Adding a language

This chapter adds a language to the IDE, from the first test of the translator to the documentation. The language is real and small: [v32pic](examples/v32pic/v32pic.c), about 150 lines of C that translate a picture description into C for v32cc. Every change it needs in the tree is in one patch, [examples/v32pic/v32pic.diff](examples/v32pic/v32pic.diff). The chapter goes through the patch in the order in which the parts can be tested, says why each hunk is there, and shows what goes wrong without it.

It assumes chapters [10](10-the-ide.md) to [12](12-editor-and-projects.md): how the IDE decides what a project is, how a command-line tool runs in a worker, and how the editor and the page are put together.

## Contents

- [What a tool must be before it can be added](#what-a-tool-must-be-before-it-can-be-added)
  - [The checklist](#the-checklist)
  - [If it starts other programs](#if-it-starts-other-programs)
  - [If it is written in C++, or uses flex and bison](#if-it-is-written-in-c-or-uses-flex-and-bison)
  - [If it needs data files](#if-it-needs-data-files)
  - [If it is not written in C](#if-it-is-not-written-in-c)
- [Three kinds of language](#three-kinds-of-language)
- [The example: v32pic](#the-example-v32pic)
- [Applying the patch](#applying-the-patch)
- [Step 1: natively](#step-1-natively)
- [Step 2: WebAssembly, tried in Node](#step-2-webassembly-tried-in-node)
- [Step 3: into the worker](#step-3-into-the-worker)
- [Step 4: build.js](#step-4-buildjs)
  - [Recognising the project](#recognising-the-project)
  - [The branch](#the-branch)
  - [Several source files and includes](#several-source-files-and-includes)
  - [ROM definitions and textures](#rom-definitions-and-textures)
- [Step 5: the page](#step-5-the-page)
- [Step 6: the editor mode](#step-6-the-editor-mode)
- [Step 7: a template and its translations](#step-7-a-template-and-its-translations)
- [Step 8: a field in the Options dialog](#step-8-a-field-in-the-options-dialog)
- [Step 9: generated code for regions and loops](#step-9-generated-code-for-regions-and-loops)
- [Step 10: tests](#step-10-tests)
- [Step 11: documentation](#step-11-documentation)
- [All the places](#all-the-places)
  - [How V32BASIC did it](#how-v32basic-did-it)
  - [A checklist to copy](#a-checklist-to-copy)
- [Try it](#try-it)

## What a tool must be before it can be added

The IDE runs a tool the way a Makefile does: it puts files in a directory, calls `main()` with an argument list, waits, and reads the directory again (chapter [11](11-inside-the-ide.md#run-step-by-step)). It has no terminal, no second process and no file system but the one it filled. A tool that lives within those limits is added without touching its source.

### The checklist

| requirement | why | what goes wrong otherwise |
|---|---|---|
| runs from a command line, `tool [options] FILE -o OUT` | `callMain(args)` is the only way in | a tool with only a GUI or a library interface needs a `main` written for it |
| reads and writes ordinary files, at the paths it is given, relative to the current directory | the project is at `/p`, the current directory; nothing of your machine exists | a hard-coded `/usr/share/...` path finds nothing |
| exit status 0 for success, other than 0 for failure | `build()` stops on it | a failed translation goes on into v32cc with half a file |
| never asks anything, never reads the terminal | there is no terminal; standard input is not connected to anything useful | the worker hangs or reads end of file |
| errors as `FILE:LINE:COLUMN: error: TEXT` (column optional), warnings with `warning:` | `understand()` in `ide/build.js` turns these into the list and the underlines | the text appears in the log only, and the IDE adds "v32pic failed (1)" |
| if it writes C: `#line N "FILE"` before what comes from line N | v32cc then reports *its* errors, and writes its debug files, for your source | errors name a generated file in `obj/`, breakpoints do not work |
| if it writes assembly: its own `;@src FILE:LINE` comments | `v32as -g` makes the debug file from them (chapter [15](15-the-debugger.md#debug-files)) | the debugger shows assembly only |
| passes `-g` on, or always writes line information | the IDE always builds with debug information | no source-level debugging |
| `-o` to name the output | `build()` puts everything it makes in `obj/` | the output lands where the project's files are |

`understand()` accepts this line shape:

```js
    const m = /^(.+?):(\d+)(?::(\d+))?:\s*(fatal error|error|warning|note)?:?\s*(.*)$/i.exec(l);
```

A line of this shape without a severity word counts as an error unless it contains `warn`. A tool that prints progress as `pass:2: done` will show phantom errors.

One more property comes for free: the tool does not have to be re-entrant. The IDE makes a new instance for each run, so global variables and unfreed memory are as harmless as in a process.

### If it starts other programs

v32csharp and V32BASIC run v32cc themselves. There are no processes in a browser. What Emscripten does with the calls, seen with a program compiled with 4.0.9 and run in Node:

```text
fork -1 Function not implemented
/bin/sh: 1: v32cc: not found
system 32512
popen NULL Function not implemented
```

`system()` is a trap: **in Node** Emscripten's `system()` starts a real shell on your machine, so a test in Node may pass while the same tool fails in the browser, where there is no shell (read from Emscripten's `libcore.js`; not tried in a browser).

The way out is [ide/handover.c](../ide/handover.c) (chapter [11](11-inside-the-ide.md#where-there-were-processes)): the `Makefile` renames `fork`, `execvp` and `waitpid` with `-D`, `ide_execvp` writes the command line to `obj/next` and exits, and `build()` runs it. This covers exactly one pattern: **the last thing the tool does is run one program and pass on its status**. It does not cover

- two programs in turn (the tool would end at the first): give the tool an option that stops after translating, and let `build()` call the rest, as it does for v32c++;
- reading the other program's output (`popen`, pipes): that has to be rewritten;
- `posix_spawn` or `system()`: rename those too and write the replacement.

In short, prefer a translator that only translates. v32pic runs nothing.

### If it is written in C++, or uses flex and bison

For C++, use `em++` (beside `emcc`) with the same flags, and add `-fexceptions` if the source throws. Exceptions are not caught by default in Emscripten. A `throw 3;` with a matching `catch`, compiled without the flag, ends the program with an uncaught JavaScript error; with `-fexceptions` it prints what the `catch` block prints.

flex and bison run on your machine, not in the browser. Generate the `.c` files natively first and compile those, as the `Makefile` does for v32as, and make the rule fail with a clear message when they are missing:

```makefile
	@test -f $(V32AS)/build/parser.tab.c || { echo "make ide: no v32as, built, at V32AS=$(V32AS)"; exit 2; }
```

Other generated files are the same case. v32lua's `.incbin` assembly, which only a native assembler understands, is turned into C by `tools/luaruntime.py`.

### If it needs data files

Headers, a runtime, a library: they go into the sdk, the block of files that every tool instance finds under `/sdk` (chapter [11](11-inside-the-ide.md#the-sdk-blob)). Three changes, as V32BASIC has them:

1. copy the files in the `$(I)/sdk.made` rule: `cp -R $(V32BASIC)/lib/V32BASIC $(I)/sdk/basic`, and add them to the rule's prerequisites;
2. tell the tool where they are, at compile time: `-DV32BASIC_LIBDIR='"/sdk/basic"'`, or with an option or an environment the tool already has;
3. nothing else: `tools/ide.py` packs the whole `sdk/` folder.

The sdk goes into every visitor's download. Copy what compiling needs, not the project's samples.

### If it is not written in C

The requirement is not C but the interface that `build()` uses. A factory in `tools` is called with `{ print, printErr }` and returns, after a while, an object with `FS` (`mkdirTree`, `writeFile`, `readFile`, `readdir`, `stat`, `isDir`, `chdir`) and `callMain(args)`. Anything that offers that can be a tool. The possibilities, none of which has been tried with this IDE:

| written in | what there is |
|---|---|
| Rust | the target `wasm32-unknown-emscripten` produces the interface above |
| JavaScript or TypeScript | no WebAssembly: call its functions from a branch of `build()`, with strings instead of files |
| Go, Zig, anything with a WASI target | a `.wasm` that wants a WASI host: an adapter must offer files and arguments and present `FS` and `callMain` |
| Python, Ruby, Java, C# | their run time has to be compiled for the browser too; that is megabytes and a project of its own |

For a short translator in an interpreted language, rewriting it in C or JavaScript is usually less work than carrying its interpreter.

## Three kinds of language

| the translator writes | then the IDE runs | examples | errors and lines come from |
|---|---|---|---|
| C | v32cc, v32as | v32csharp, v32c++, V32BASIC, v32pic | the translator, and v32cc through `#line` |
| assembly | v32as | v32lua | the translator, and `;@src` comments |
| the program itself (`.vbin`) | nothing | `v32as --hex` (chapter [17](17-machine-code.md)) | the translator, which must also write `NAME.vbin.debug` |

The first is the least work: register allocation, the calling convention and the debug files come from v32cc.

## The example: v32pic

A v32pic program is a list of statements, one a line. What comes before `frame` happens once, what follows it 60 times a second. This is [examples/v32pic/sunrise.pic](examples/v32pic/sunrise.pic), also the IDE template that the patch adds:

```text
# the sun rises, and sets
let height = 300
let step = 1

frame
background 20 30 80
color 255 200 40
box 290, height, 60, 60
...
let height = height - step
when height < 60: let step = 0 - 1
when height > 300: let step = 1
```

The translator is made for this chapter, and its choices are the checklist:

- it is run as `v32pic FILE.pic -o FILE.c` and leaves with 0 or 1;
- `wrong()` prints `FILE:LINE:COLUMN: error: TEXT`, goes on to find further errors, and `main` removes the output file if there were any;
- before each statement's C it writes `#line`;
- expressions are passed to C almost as they stand: only names are checked, and get the prefix `pic_` so that a variable called `while` or `main` does no harm;
- it includes nothing of its own: `pic_box` is written into each output.

Passing expressions through means that some mistakes are found later, by v32cc. `box a, a, a, 1 2` is accepted by v32pic and refused by v32cc:

```text
f.pic:3:33: fatal error: expected ','
```

The file and line are those of the `.pic`, thanks to `#line`. The column is that of the generated C. That is the price of the shortcut, and every translator to C pays some of it.

## Applying the patch

In a tree where `make ide` works (chapter [10](10-the-ide.md#the-make-line)):

```sh
patch -p1 < tutorial/examples/v32pic/v32pic.diff
sh tools/editor.sh
make ide SDL3_WEB=$HOME/sdl3-web
```

`tools/editor.sh` needs Node, npm and the npm registry; the patch changes `ide/editor.mjs` and does not contain the generated `ide/editor.js`. `patch -R -p1` with the same file takes it out again. The patch of chapter [17](17-machine-code.md) touches the same lines, so apply one of the two to a clean tree.

The steps below are how one gets to that patch.

## Step 1: natively

Before any of the IDE, the pipeline has to work with native tools. It is the reference that the IDE will be compared with.

```sh
mkdir -p obj
cc -std=gnu99 -Wall -Wextra -O2 ../v32emu/tutorial/examples/v32pic/v32pic.c -o v32pic
cp ../v32emu/tutorial/examples/v32pic/sunrise.pic .
./v32pic sunrise.pic -o obj/sunrise.c
../v32cc/bin/v32cc -g obj/sunrise.c -o obj/sunrise.asm --rom-xml obj/sunrise.xml --rom-xml-ext --no-build-scripts
../v32as/bin/v32as -g obj/sunrise.asm -o obj/sunrise.vbin --no-build-scripts
packrom obj/sunrise.xml -o sunrise.v32
```

The generated C begins:

```c
void main( void ) {
#line 2 "sunrise.pic"
int pic_height; pic_height = 300;
#line 3 "sunrise.pic"
int pic_step; pic_step = 1;
```

**Check** three things. Errors, with a `bad.pic` of the four lines `let x = 1`, `box x, y, 2`, `frame` and `  colour 1 2 3`:

```text
$ ./v32pic bad.pic -o bad.c; echo $?
bad.pic:2:8: error: there is no `y` yet: let y = 0
bad.pic:2:12: error: a comma and 1 more are missing
bad.pic:4:3: error: `colour` is not a statement: let, color, background, box, text, when, frame
3 errors
1
```

The debug file names the source:

```text
$ grep sunrise.pic obj/sunrise.vbin.debug | head -3
0x200000DF,sunrise.pic,2,main
0x200000E3,sunrise.pic,3,main
0x200000E7,sunrise.pic,6,main
```

And the debugger stops in it (chapter [4](04-headless-and-tests.md)):

```text
v32sim> break sunrise.pic:8
[break] 0x2000010F (sunrise.pic:8 in main)
...
v32sim> print pic_height
pic_height(0x003FFFED): 0x0000012C
```

**Without `#line`** (delete the one `fprintf` that writes it) the program still builds and runs. A mistake that v32cc finds is now reported as `obj/f.c:10:33`, a file the user never wrote, and in the IDE a click beside a line of the `.pic` answers:

```text
no breakpoint at main.pic:7: [ERROR] break: no code at or after main.pic:7
```

## Step 2: WebAssembly, tried in Node

The `Makefile` part of the patch:

```diff
+V32PIC   ?= tutorial/examples/v32pic
...
+$(I)/v32pic.js: $(V32PIC)/v32pic.c | $(I)
+	$(EMCC) -std=gnu99 $(TOOLF) -sEXPORT_NAME=V32PIC -o $@ $<
```

and `v32pic` added to `IDETOOLS`, from which the prerequisites of `$(W)/ide.js` are made (below). `TOOLF` is the set of flags all tools share (chapter [11](11-inside-the-ide.md#the-compiler-flags)). `-sEXPORT_NAME` is the name of the factory function; it must be unique, since all loaders end up in one script. A tool in its own project gets `V32PIC ?= ../v32pic` and a `test -f` line that names the variable when the sources are missing.

In `ide/node-tools.js` one entry, so that Node can load it:

```js
pic: tool('v32pic'),
```

**Check**: run the module by hand, before `build()` knows anything about it. This is what `run()` does, spelled out:

```js
const tools = require('./ide/node-tools.js').load('build/ide'), fs = require('fs');
(async () => {
  const M = await tools.pic({ print: console.log, printErr: console.log });
  M.FS.mkdirTree('/p/obj'); M.FS.writeFile('/p/sunrise.pic', fs.readFileSync(process.argv[2])); M.FS.chdir('/p');
  console.log('status', M.callMain(['sunrise.pic', '-o', 'obj/sunrise.c']));
  process.stdout.write(Buffer.from(M.FS.readFile('/p/obj/sunrise.c')));
})();
```

It prints `status 0` and then the same C, byte for byte, as the native program wrote. Errors appear through `printErr`. The result is small: `v32pic.wasm` is 25 KB, and about 16 KB in `ide.js` after gzip and base64.

**Forgotten prerequisite**: the rule exists but `$(W)/ide.js` does not depend on it. The patch adds the tool to the list that the
prerequisites are made from:

```make
$(if $(filter c,$(LANGS)),v32pic)
```

This is one more term of `IDETOOLS`: v32pic goes in when C is among the `LANGS`, since it needs v32cc. Without the term, a fresh tree
builds no module, and the last step stops:

```text
FileNotFoundError: [Errno 2] No such file or directory: 'build/ide/v32pic.wasm'
```

In a tree where it was once built, the failure is quieter: an edited translator is not recompiled, and the page keeps the old one.

## Step 3: into the worker

One entry carries the tool into the browser. `tools/ide.py` has a table of all tools, `all_tools`, and the patch adds a row at its end:

```python
'pic': ('v32pic', 'V32PIC', 'c', ())
```

The fields are the key under which `build()` finds the tool, the name of its files, the name of its factory, the languages that need
it, and its folders in the sdk (none). From the rows whose languages are among `LANGS`, `ide.py` packs the modules, appends the
loaders to the worker's program, and writes there a list of keys and factories, `V32IDE_MAKE`. `ide/worker.js` compiles the modules and
builds `tools` from that list, so it needs no line for a new tool. The third field here and the condition in `IDETOOLS` must say the
same.

**Check**: `make ide`, open the page with its developer console (F12) and look for errors. The tool is not called until step 4.

With the row left out and the rest of the patch in place, only v32pic projects fail: `Not built: 1 error`, `tool is not a function`.
The same message comes in Node when `node-tools.js` lacks the entry.

## Step 4: build.js

### Recognising the project

`sources()` decides the language from file names (chapter [10](10-the-ide.md#how-the-ide-decides-what-a-project-is)). A new language needs a place in the order:

```diff
+  const pic = cs.length || cxx.length || bas.length || c.length ? [] : kind('pic');
+  const lua = cs.length || cxx.length || bas.length || c.length || pic.length ? [] : [...kind('lua'), ...kind('p8'), ...kind('tic')];
-  return { ..., c, lua, language: ... : c.length ? 'c' : lua.length ? 'lua' : kind('asm').length ? 'asm' : '' };
+  return { ..., c, pic, lua, language: ... : c.length || pic.length ? 'c' : lua.length ? 'lua' : kind('asm').length ? 'asm' : '' };
```

The position says what wins in a mixed folder. v32pic comes after C: a project with `main.pic` and a `x.c` is a C project, and nothing says that the `.pic` was ignored. That is defensible, since the output of a translator is often kept beside its source. The alternative is the ranking that C++ uses against C (`first()` compares the best-ranked file of each), and a line in the log, as C++ has.

`language` is what the rest of the page asks for when it has to *write* source (step 9) and when it lays out the Options dialog. The patch answers `'c'` for v32pic.

`build()` must also take `pic` out of what `sources()` returns:

```diff
-    const { all, kind, own, main, plusplus, cs, cxx, bas, c, lua, language } = sources(files, name);
+    const { all, kind, own, main, plusplus, cs, cxx, bas, c, pic, lua, language } = sources(files, name);
```

### The branch

Each language is one branch of an `if` chain that ends with assembly text in `obj/`. This is all of v32pic's:

```js
    } else if (pic.length) {
      const top = pic.sort((a, b) => main(a) - main(b) || (a < b ? -1 : 1));
      if (top.length > 1 && main(top[0]) === 3) throw new Wrong(tr('several .pic files: call the one to build main.pic'));
      const args = [top[0], '-o', `obj/${base}.c`];
      log.push('v32pic ' + args.join(' '));
      let r = await run(tools.pic, args, input, tools.sdk);
      log.push(...r.said); messages.push(...understand(r.said));
      if (r.status !== 0) { if (!messages.some(m => m.kind === 'error')) fail(`v32pic failed (${r.status})`); return result; }
      const then = ['-g', ...hints, ...free(options.cc), `obj/${base}.c`, '-o', `obj/${base}.asm`, '--rom-xml', `obj/${base}.xml`, '--rom-xml-ext', '--no-build-scripts'];
      log.push('v32cc ' + then.join(' '));
      r = await run(tools.cc, then, r.files, tools.sdk);
      log.push(...r.said); messages.push(...understand(r.said));
      if (r.status !== 0) { if (!messages.some(m => m.kind === 'error')) fail(`v32cc failed (${r.status})`); return result; }
      made = r.files; assembly = `obj/${base}.asm`;
```

The parts that every branch has:

- **Choose the file.** `main()` here is not C's: it ranks a name (0 like the `<binary>` of the ROM definition, 1 `main`, 2 like the project, 3 other). Sort by rank, then by name. If the best is rank 3 and there are several, ask rather than guess. `throw new Wrong(...)` ends the build with a message in the list.
- **Pass the typed options on.** `free()` splits a field of the Options dialog into words and drops `-O` levels. `hints` is `--emit-hints` when the optimizer is going to run, and empty otherwise. v32opt then works on the assembly of this branch as on any other (chapter [11](11-inside-the-ide.md#the-optimizer-step)).
- **Log the command line** before running it. It is how a user reproduces the build at a terminal, and how the test of step 10 gets its commands.
- **Run**, on `input`: the project's files plus the converted Tiled maps.
- **Collect** the output lines and the diagnostics.
- **Stop on failure**, and say something if the tool said nothing that `understand()` recognised.
- **Hand on** `r.files`, all of them, to the next tool.
- Set `made` and `assembly`. The common code after the chain runs v32as, finds the resources and packs.

The message `several .pic files: ...` is inside `tr()`, so it needs translations (step 7). The two "failed" lines of the patch are plain strings and stay English; the other branches use `tr('{0} failed ({1})', 'v32cc', r.status)`, which already has its translations, and new code should too.

The message for a project with nothing to build lists the extensions (`nothing to build: the project has no .c, .cpp, ...`). The patch does not add `.pic` to it; a finished change does, in the three places (the text and two translations).

**Check** in Node, with the whole builder:

```sh
node ../v32emu/tutorial/examples/v32build.js sunrise      # a folder with sunrise.pic
```

```text
v32pic sunrise.pic -o obj/sunrise.c
v32cc -g obj/sunrise.c -o obj/sunrise.asm --rom-xml obj/sunrise.xml --rom-xml-ext --no-build-scripts
v32as -g obj/sunrise.asm -o obj/sunrise.vbin --no-build-scripts
sunrise.v32: 399 words of program, 0 textures, 0 sounds, 2 KB, in 0.2 s
```

With `a.pic` and `b.pic` the result is the request for a `main.pic`; with `a.pic` and `main.pic`, `main.pic` is built.

### Several source files and includes

v32pic reads one file and has no include statement. A language that has one must tell `build()`, or an included file looks like a second program. The C, C++, BASIC and Lua branches each drop the files that another file names. BASIC's is representative:

```js
      const basic = all.filter(f => /\.(bas|bi)$/i.test(f)), top = bas.filter(f => !basic.some(g => g !== f && new RegExp("\\$include[ \\t]*:[ \\t]*'[^'\\n]*" + nameOf(f).replace(/[.+]/g, '\\$&') + "'", 'i').test(text(files[g])))).sort((a, b) => main(a) - main(b) || (a < b ? -1 : 1));
```

The translator itself needs nothing special: all files are in the file system, so it opens them by relative path. A language whose compiler takes all the units at once (C++, C#) passes the whole list in `args` instead of `top[0]`.

### ROM definitions and textures

A project's own ROM definition wins over what the compiler writes, in the common code. So a v32pic project with `sunrise.xml` naming a texture gets that texture into the cartridge, converted from PNG as usual, although v32pic has no statement that could draw it. A language that has resources needs statements that become `#texture` and `#sound` lines in the C (V32BASIC: `TEXTURE("ship.png")`), after which `--rom-xml-ext` and the resource code do the rest.

The C branch also passes `-b` to v32cc for a definition of type `bios` (`...bios` in its `args`). The v32pic branch leaves it out, so it cannot build a BIOS. Add `...bios` to `then` if your language should.

## Step 5: the page

Four small hunks in `ide/ide.js`, and one in `ide/worker.js`.

**Which language a file is in.** A page may offer only some languages (chapter [21](21-configuring-the-ide.md)). `kindOf` says which one a file belongs to, and the patch adds `pic: 'c'`: a page without C refuses `.pic` files. Without the entry such a page accepts the file, and only the build refuses it.

**Which files are text.** `pic` joins the pattern `textual`:

```diff
-const textual = /^(c|h|cs|cpp|cc|cxx|hpp|hh|hxx|bas|bi|asm|inc|p8|...
+const textual = /^(c|h|cs|cpp|cc|cxx|hpp|hh|hxx|bas|bi|pic|asm|inc|p8|...
```

Without it v32pic projects still work, because `isText()` looks into files of unknown kinds and finds text. The difference shows with a file that the guess rejects: one with a control character, or a first line longer than 4000 bytes.

**Which file opens first.** `pic` is added to both patterns of `first()`. Without it a project with `about.txt` and `main.pic` opens on the text file. With the template, which has one file, nothing shows.

**Words for completion.** The worker sends a list per language when the page asks for `headers`:

```js
pic: 'let color background box text when frame'.split(' ').map(label => ({ label, type: 'keyword' })),
```

and `ide.js` keeps it in `picWords` and chooses it for `.pic` files. A language with a library should not have its list typed here: read it from the library's source in the sdk (`csharp()`, `cplusplus()` in `worker.js`) or make a `words.json` from its documentation at build time (`tools/basicwords.py`).

The patch offers no completion of the user's own names. The function that collects them in `ide.js` (`names`) knows C-like, Lua and BASIC definitions; `let NAME` would be a fourth pattern.

**Check**: open a `.pic` file and press Ctrl+Space.

## Step 6: the editor mode

`ide/editor.mjs` gets a StreamLanguage (chapter [12](12-editor-and-projects.md#state-view-extensions)):

```js
const picCode = StreamLanguage.define({
  name: 'v32pic',
  token(s) {
    if (s.eatSpace()) return null;
    if (s.match(/^#.*/)) return 'comment';
    if (s.match(/^"[^"]*"?/)) return 'string';
    if (s.match(/^\d+/)) return 'number';
    const w = s.match(/^[A-Za-z]\w*/);
    if (w) return /^(let|color|background|box|text|when|frame)$/.test(w[0]) ? 'keyword' : 'variableName';
    s.next();
    return 'operator';
  },
  languageData: { commentTokens: { line: '#' } }
});
```

`token` is called with a cursor on a line, must consume at least one character, and returns the kind of what it consumed; `commentTokens` is what the comment key (Ctrl+/) uses. In `extensions(file)` the file's extension selects the mode, and joins two conditions that are easy to miss: the one that gives the file a **breakpoint gutter**, and the one that enables completion with the page's words.

```diff
-      c || asm || script || cs || basic ? [breaks, gutter({ class: 'cm-breaks', ...
+      c || asm || script || cs || basic || pic ? [breaks, gutter({ class: 'cm-breaks', ...
```

Then `sh tools/editor.sh` and `make ide`.

**Forgotten rebuild** (the old `editor.js` with the new everything else): the program builds and runs, the text has no colors, and there is no breakpoint gutter. Nothing reports an error. This is the omission that is easiest to ship.

## Step 7: a template and its translations

`ide/templates.js` gets an entry `pic`, whose key is what the New dialog lists:

```js
pic: { language: 'c', get what() { return tr('v32pic: a moving picture'); }, files: async () => ({ 'main.pic': `# ${tr('the sun rises, and sets')}
let height = 300
...
```

`language: 'c'` is what the page's list of languages is compared with. An entry without it counts as a language of its own key, `pic`, which no page offers, so the New dialog does not list it.

Keep the template short and visibly alive: it is the first thing a user runs, and the test of step 10 builds it. `get what()` makes the description be translated when the dialog opens, not when the script loads (chapter [18](18-translating.md)).

Each new text needs a row in `lang/ide.es.json` and `lang/ide.fr.json`. The patch adds three: the message about several files, the template's description and the comment in the template.

```sh
python3 -I tools/lang.py check -v
```

With the French description left out:

```text
ide.fr.json: 1 of 540 texts have no translation
{
 "v32pic: a moving picture": ""
}
```

`make langcheck` runs this and the checks of the documents. A missing translation does not break the IDE: the text stays English.

**Check**, now in the browser. [examples/new_language.py](examples/new_language.py) takes the build folder, the template's key, its file, a line number and a wrong replacement for that line; it creates a project from the template, runs it, checks that the error is reported at the line, then sets a breakpoint there and runs again:

```sh
python3 tutorial/examples/new_language.py build/web pic main.pic 7 'color 255 200'
```

```text
ok    it builds and runs
ok    its errors are at their lines
ok    a breakpoint stops it
```

It writes `pic.png` and `pic-stopped.png` into the current directory. It needs Python with Playwright and Chromium. Choose a line that has code: on a blank line the debugger moves the breakpoint to the next one and the third check fails.

## Step 8: a field in the Options dialog

v32pic has no options, so the patch adds no field. The dialog still shows fields for the project's `language`, which is `'c'`: the three boxes about the stock compiler and v32c (which the v32pic branch ignores), and "More options" for v32c, v32cc and v32as. Here is what an option of the tool's own takes. Give v32pic `--slow`, 30 pictures a second:

```c
static int   number, errors, count, framed, slow;
...
        else if (!strcmp(argv[i], "--slow")) slow = 1;
...
    if (framed) fputs(slow ? "end_frame(); end_frame(); }\n" : "end_frame(); }\n", out);
```

In `build.js`, the branch passes the stored text on:

```js
      const args = [...words(options.pic), top[0], '-o', `obj/${base}.c`];
```

In `ide.js`, two lines in the handler of the Options button: a field, before the one for v32cc,

```js
    ${V32BUILD.sources(files, name).pic.length ? more('pic', 'v32pic', '--slow') : ''}
```

`'pic'` in the list `OPTIONS` near the top of the file, without which `more()` draws nothing, and in the list of names that are stored when the dialog is saved:

```js
  for (const n of ['pic', 'cc', 'cxx', 'bas', 'lua', 'cs', 'as']) if (n in v) about.options[n] = v[n].trim();
```

`more(name, tool, hint)` draws "More options for TOOL" with the hint as placeholder, using a text that is already translated. `words()` splits at blanks and honours double quotes. The options are stored with the project in the browser. With `--slow` in the field, the log of the next build begins `v32pic --slow main.pic -o obj/mine.c`, and the sun moves at half the speed.

A language that is its own `language` value (step 9) would test `has('pic')` instead of looking at the files.

## Step 9: generated code for regions and loops

The texture editor writes `NAME_regions.h`, `.hpp`, `.cs`, `.bi`, `.lua` or `.inc` from the regions drawn, and the sound editor offers code for loop points (chapters [13](13-textures.md) and [14](14-sound.md)). Both ask `language()`. The patch answers `'c'`, so a picture in a v32pic project produces a C header that a `.pic` file has no way to include. That is acceptable for a language that cannot draw textures, and wrong for one that can.

A language that wants its own code needs:

| place | change |
|---|---|
| `sources()` in `build.js` | return its own `language` value |
| `TITLES` and `offered()` in `build.js`; `LANGUAGES` in `ide.js`; the two lists of languages in `tools/ide.py`; `LANGS` in the `Makefile`; `kindOf`; the template's `language` | the new value, or the IDE says it was made without it |
| `regionsChanged()` in `ide.js` | the file extension for that value, in the table `{ c: 'h', cpp: 'hpp', bas: 'bi', cs: 'cs', lua: 'lua', asm: 'inc' }` |
| `code()` in `pixels.js` | a branch that writes names and the calls that define the regions |
| `snippet()` in `wave.js` | the loop code; without a branch it offers C |
| the Options handler in `ide.js` | `has('pic')` wherever the fields should differ |

Change `sources()` without `pixels.js`, and drawing the first region stops with `no such language: pic`.

The new branches contain translatable comments (`tr(...)`), which the check of step 7 will ask for.

## Step 10: tests

The promise of the IDE is that it does what the command line does. The test for a language builds a corpus twice and compares, like `tests/ide_cxx.js` and `tests/ide_cs.js`. Save this as `tests/ide_pic.js`:

```js
// ide_pic.js TOOLS V32PIC V32CC V32AS FOLDER: every .pic file in FOLDER built by the IDE and by the native tools: the same .vbin, or refused by both
const fs = require('fs'), path = require('path'), os = require('os'), { spawnSync } = require('child_process');
const [toolsDir, pic, cc, as, folder] = process.argv.slice(2).map(p => path.resolve(p)), B = require('../ide/build.js'), tools = require('../ide/node-tools.js').load(toolsDir);
(async () => {
  let same = 0, refused = 0, bad = 0;
  for (const f of fs.readdirSync(folder).filter(f => /\.pic$/.test(f))) {
    const n = f.slice(0, -4), w = fs.mkdtempSync(path.join(os.tmpdir(), 'idepic-')), src = fs.readFileSync(path.join(folder, f));
    fs.writeFileSync(path.join(w, f), src); fs.mkdirSync(path.join(w, 'obj'));
    const run = (tool, args) => spawnSync(tool, args, { cwd: w }).status === 0;
    const ok = run(pic, [f, '-o', `obj/${n}.c`]) && run(cc + '/bin/v32cc', ['-g', `obj/${n}.c`, '-o', `obj/${n}.asm`, '--no-build-scripts']) && run(as + '/bin/v32as', ['-g', `obj/${n}.asm`, '-o', `obj/${n}.vbin`, '--no-build-scripts']);
    const x = await B.build({ name: n, files: { [f]: new Uint8Array(src) } }, tools);
    const vbin = x.ok && Buffer.from(x.rom).subarray(128, 128 + (x.words + 3) * 4);
    if (!ok && !x.ok) refused++;
    else if (ok && x.ok && vbin.equals(fs.readFileSync(path.join(w, `obj/${n}.vbin`)))) same++;
    else { bad++; console.log('DIFFERS', f, ok, x.ok, x.log.slice(-3).join(' | ')); }
    fs.rmSync(w, { recursive: true });
  }
  console.log(`v32pic in the IDE: ${same} the same, ${refused} refused by both, ${bad} different`);
  process.exit(bad ? 1 : 0);
})();
```

`x.rom` from byte 128 is the program block of the cartridge, which is the `.vbin` file: 12 bytes of header and `x.words` words. With a folder of one good and two faulty programs:

```sh
node tests/ide_pic.js build/ide ./v32pic ../v32cc ../v32as corpus
```

```text
v32pic in the IDE: 1 the same, 2 refused by both, 0 different
```

`process.exit` at the end is needed: Emscripten sets Node's exit code to that of the last tool it ran, so a script that only falls off its end reports failure after a compile error that it expected.

Build the native tools with the sources the IDE was built from. For the page, add the language to the loop in `tests/ide_page.py` that runs each template, gives it a wrong line and stops at a breakpoint.

## Step 11: documentation

- [docs/IDE.md](../docs/IDE.md): a bullet under "What is built": extensions, how the program is chosen, what is not supported.
- `README.md`: the make line and the list of tests.
- `CHANGES.md`.
- The banner that `tools/ide.py` writes on top of `ide.js`. The names of the tools in it come from `all_tools`; the license text is written by hand, and a tool with another license changes what you may distribute.
- The comment above the `ide:` rule in the `Makefile`.

## All the places

| file | what | if forgotten |
|---|---|---|
| `Makefile` | variable, compile rule, term of `IDETOOLS`, sdk rule and `-D` paths if it has data | `ide.py` misses the `.wasm`, or keeps an old one |
| `ide/handover.c` (compile flags) | only if it runs v32cc itself | the run fails: no processes |
| `tools/ide.py` | row in `all_tools`, license banner | `tool is not a function` |
| `ide/worker.js` | completion words | no completion |
| `ide/node-tools.js` | factory | the tests cannot run it |
| `ide/build.js` | `sources()`, the branch, the "nothing to build" text | "nothing to build", or built as something else |
| `ide/ide.js` | `kindOf`, `textual`, `first()`, words, own names, Options, regions | a page without the language takes its files; wrong file opens; no field |
| `ide/editor.mjs`, then `tools/editor.sh` | mode, gutter, completion condition | no colors, **no breakpoints** |
| `ide/pixels.js`, `ide/wave.js` | generated code, if it has its own `language` | `no such language` |
| `ide/templates.js` | a starting program, with its `language` | users have nothing to start from |
| `lang/ide.es.json`, `lang/ide.fr.json` | every new `tr()` text | `make langcheck` fails; English is shown |
| `tests/` | compare with the native tools; `ide_page.py` | nobody notices when they drift apart |
| `docs/IDE.md`, `README.md`, `CHANGES.md` | what users need to know | |

### How V32BASIC did it

A language that is in the tree shows the full set, `grep -rn -i basic Makefile ide tools tests`:

| where | V32BASIC's part |
|---|---|
| `Makefile` | `V32BASIC ?=`, `$(I)/v32basic.js` with `-DV32BASIC_LIBDIR` and the handover renames, its runtime and `words.json` in `sdk.made` |
| `tools/basicwords.py` | completion words from V32BASIC's `docs/USAGE.md` |
| `ide/build.js` | `bas` in `sources()`, a branch that follows `obj/next` and inserts `--rom-xml-ext`, `'$INCLUDE` |
| `ide/ide.js` | `.bas` and `.bi`, own names (`SUB`, `FUNCTION`, `DIM`...), its Options field, regions as `.bi` with numbers counted over all pictures |
| `tools/ide.py` | a row in `all_tools` |
| `ide/worker.js` | words |
| `ide/editor.mjs` | `basicCode`, `'$` metacommands and labels |
| `ide/pixels.js`, `ide/wave.js` | `SPRITEDEF` subroutine; loop points with `ASM` |
| `ide/templates.js`, `lang/` | the sprite-and-sound program |
| `tests/ide_cxx.js`, `tests/ide_page.py` | native comparison and page test |

### A checklist to copy

```text
[ ] native: translates, exit status, FILE:LINE:COL errors, #line or ;@src, break in the debugger
[ ] Makefile: variable, rule, IDETOOLS, (sdk files, -D paths, handover)
[ ] node-tools.js; run the module by hand in Node
[ ] tools/ide.py: all_tools, banner
[ ] ide/worker.js: words
[ ] ide/build.js: sources(), language, branch, error texts
[ ] ide/ide.js: kindOf, textual, first(), words, own names, Options
[ ] ide/editor.mjs: mode, gutter, completion; sh tools/editor.sh
[ ] (pixels.js, wave.js)
[ ] templates.js; lang/*.json; python3 -I tools/lang.py check
[ ] tests/ide_NAME.js, tests/ide_page.py, new_language.py
[ ] docs/IDE.md, README.md, CHANGES.md
```

## Try it

1. Apply the patch in a copy of the tree, build, and run `new_language.py` as in step 7. Three lines of `ok`; `pic-stopped.png` shows the editor stopped at line 7.
2. Remove the line of `v32pic.c` that writes `#line`, run `make ide` and the script again. The first two checks pass (the error of the test is found by v32pic itself), the third fails with `no code at or after main.pic:7`.
3. Copy `ide/editor.js` from the unpatched tree over the new one and build. The `.pic` file is black and white and has no breakpoint gutter. Run `tools/editor.sh` again.
4. Add the `--slow` option of step 8 and set it in the Options dialog. The log shows it on the `v32pic` command line.
5. Give v32pic a statement of your own, for instance `stop` (which ends the program). Add it to `statement()`, to the editor's pattern, to the worker's words and to a test program; `tests/ide_pic.js` must still report `0 different`.

Previous: [The debugger](15-the-debugger.md) · Up: [Contents](README.md) · Next: [Machine code in hexadecimal](17-machine-code.md)
