**English** | [Español](12-editor-and-projects.es.md) | [Français](12-editor-and-projects.fr.md)

# 12. Inside the IDE: the editor and the projects

Chapter [11](11-inside-the-ide.md) was the worker: files in, cartridge out. This one is the other half, the page. It shows how many source files become one script, how the CodeMirror editor is put together and rebuilt, where projects are stored and when they are saved, how folders and zip files are handled, how the texture, tile map and sound editors plug in, and how to extend and test it.

## Contents

- [Words from web development](#words-from-web-development)
- [How one file is made](#how-one-file-is-made)
- [CodeMirror 6](#codemirror-6)
  - [State, view, extensions](#state-view-extensions)
  - [editor.mjs, function by function](#editormjs-function-by-function)
  - [Breakpoint gutter and marked line](#breakpoint-gutter-and-marked-line)
  - [Lint marks](#lint-marks)
  - [Completion](#completion)
  - [Rebuilding editor.js](#rebuilding-editorjs)
  - [vi keys](#vi-keys)
- [The project model](#the-project-model)
  - [IndexedDB](#indexeddb)
  - [When things are saved](#when-things-are-saved)
  - [Folders on disk](#folders-on-disk)
  - [Dropped folders and zip files](#dropped-folders-and-zip-files)
- [Studios](#studios)
  - [Generated region code](#generated-region-code)
- [Examples of the tutorials as projects](#examples-of-the-tutorials-as-projects)
- [Templates, and adding one](#templates-and-adding-one)
- [window.v32ide](#windowv32ide)
- [Testing the page](#testing-the-page)
- [Try it](#try-it)

## Words from web development

| word | meaning | nearest Unix or C idea, and where it stops |
|---|---|---|
| **DOM** | the tree of objects the browser builds from the HTML; changing an object changes the screen | a widget tree in a GUI toolkit; there is no explicit redraw |
| **event** | a key, click or timer, delivered to a registered function (a handler) | a signal handler, except that handlers never interrupt running code: they are queued |
| **promise**, `async`, `await` | a result that arrives later, and the syntax for waiting on it without blocking | a job and `wait`, within one thread |
| **script** | a JavaScript file a page loads with `<script>` | all scripts share one global namespace, like object files linked without `static` |
| **bundler** | a program that resolves the `import` lines of many source files and writes one script | `ld` with a static library: unused parts are dropped |
| **debounce** | restart a timer on each event and act when it expires | waiting until input has been quiet for n milliseconds, as `VTIME` does for a terminal |

## How one file is made

`ide.js` is concatenation. There is no web build system: `tools/ide.py`, about 110 lines of Python, reads the pieces and writes them one after another with a license banner on top.

| part | from | size in the build used here |
|---|---|---|
| the editor | `ide/editor.js` (checked in) | 551 KB |
| the style sheets, as a string `V32IDE_CSS` | `ide.css`, `pixels.css`, `tiles.css`, `tone.css`, `wave.css` | 25 KB |
| the worker's whole program, as a string `V32IDE_WORKER` | the tools (compressed), their loaders, the message tables, `audio.js`, `tmx.js`, `build.js`, `worker.js` | 2.9 MB |
| the page's scripts | translations, `tmx.js`, `build.js`, the four studios, the sound decoders, `templates.js`, `ide.js` | 541 KB |

Order matters as in a C file without prototypes: each part defines a global (`V32EDITOR`, `V32TMX`, `V32BUILD`, `V32PIXELS`, `V32TILES`, `V32TONE`, `V32WAVE`, `V32AUDIO`, `V32TEMPLATES`) that later parts use. Most parts are wrapped in a function that is called at once and returns its public members, JavaScript's usual way of getting `static`:

```js
const V32PIXELS = (() => {
```

`build.js` is included twice, in the page (for `forStock`, `extension` and the like) and in the worker (to build).

Style sheets and worker are inside the script so that one `<script src>` is all a page needs. `ide.js` creates a `<style>` element from the string, writes its HTML into the `<div data-v32ide>`, and starts the worker from a Blob (chapter [11](11-inside-the-ide.md#the-worker)). For `v32ide.html`, `ide.py` also inlines `media.js` and `ide.js` in a page, and puts `embed.js` into a string variable, with `</script` escaped so that the HTML parser does not end the element early.

The emulator is not part of `ide.js`. The page adds a `<div data-v32emu>` and loads `embed.js` (chapter [9](09-inside-the-page.md)). It drives it through `window.v32emu`, defined at the end of `web/page.js`.

## CodeMirror 6

A browser has a `<textarea>`, which is a `gets()` of an editor: text in, text out, no colors, no gutter. CodeMirror is a library that draws a code editor in the DOM. It is the one third-party dependency of the page.

### State, view, extensions

Three ideas are enough to read `ide/editor.mjs`.

- **State** (`EditorState`): an immutable value holding the document, the selection, the undo history and whatever extensions added. It is never modified. A change is a **transaction** that produces a new state from the old one.
- **View** (`EditorView`): the object on screen. It shows one state; `view.dispatch(...)` applies a transaction and redraws what differs.
- **Extensions**: everything else. Line numbers, key bindings, a language, a gutter, a color theme are values in a list given to the state at creation. Without extensions the editor does almost nothing.

Extensions keep their own data in the state through a **StateField**: a slot with a `create` function and an `update(value, transaction)` function, a fold over the transactions. To change a field from outside, a transaction carries a **StateEffect**, a typed message the field looks for.

For highlighting, a **StreamLanguage** is a hand-written tokenizer: it is given a cursor on one line and a small state record, consumes one token and returns its kind. It is flex without the generator. A full parser (as `cpp()` for C uses) is a different and heavier mechanism.

### editor.mjs, function by function

| name | what it is |
|---|---|
| `opcodes`, `words`, `registers` | the Vircon32 mnemonics and a pattern for register names |
| `assembly` | StreamLanguage for v32asm: comments, strings, `%` directives, numbers, labels; a mnemonic is a keyword only as the first word of a line |
| `basicWords`, `basicCode` | StreamLanguage for V32BASIC, with `'$` metacommands and labels |
| `csCode`, `luaCode` | CodeMirror's older C# and Lua modes, wrapped, with their comment markers |
| C and C++ | the `cpp()` package, a real parser |
| `look`, `colors` | the dark theme (CSS as an object) and the color of each token kind |
| `setBreaks`, `setHere` | the two state effects |
| `dot`, `breaks` | the breakpoint marker and the field that holds the set of them |
| `hereLine`, `here` | the decoration of the line the debugger stands at, and its field |
| `breakLines(state)` | the field's positions turned into line numbers |
| `make(parent, on)` | creates the editor and returns the object the page uses |

The assembly tokenizer shows the style. `s` is the stream, `st` the state:

```js
  token(s, st) {
    if (s.sol()) st.fresh = true;
    if (s.eatSpace()) return null;
    if (s.eat(';')) { s.skipToEnd(); return 'comment'; }
```

Inside `make`:

- `source(ctx)` is the completion function;
- `extensions(file)` builds the list for one file: the language is chosen by the file's extension, the breakpoint gutter only for program sources, and the page's keys (`Mod-Enter`, F9 and so on) are given the highest precedence so that no default binding takes them;
- `fresh(file, text, lines)` creates a state with its breakpoints set.

The returned object:

| method | does |
|---|---|
| `show(file, text, lines)` | keeps the current file's state, then installs the new file's. A kept state is reused if its text still matches, so each file has its own undo history and cursor |
| `forget(file)` | drops a kept state (the file was changed elsewhere, renamed or deleted) |
| `text()` | the document as a string |
| `messages(list)` | underlines |
| `go(line, col)` | moves the cursor there, centered, and takes the keyboard |
| `here(line)` | marks the debugger's line, 0 for none |
| `lock(yes)` | read-only on or off, through a `Compartment` (an extension that can be swapped); the page uses it for files that `data-readonly` names ([chapter 21](21-configuring-the-ide.md#data-readonly)) |
| `focus()`, `view` | the keyboard; the underlying view, used by the tests |

The update listener at the end of the extension list calls `on.changed()` when the user edits, and `on.breaksChanged(lines)` when an edit moved a breakpoint.

### Breakpoint gutter and marked line

A gutter is a column beside the text. This one is given the set of markers in the `breaks` field and a `mousedown` handler on each line that toggles the line in the set:

```js
const breaks = StateField.define({                      // they move with the text
  create: () => RangeSet.empty,
  update(set, tr) {
    set = set.map(tr.changes);
```

A `RangeSet` holds positions in the text, not line numbers, and `map(tr.changes)` shifts them by each edit. Insert ten lines above a breakpoint and it goes down with its line. The page stores line numbers per file in the project (`about.breaks`), and tells the debugger when they change (chapter [15](15-the-debugger.md)).

### Lint marks

In CodeMirror, compiler messages shown in the text are **diagnostics**: a range of characters, a severity and a text. `messages(list)` turns the builder's `{ line, col, kind, text }` into them. With a column, the underline covers the word starting there; without one, the whole line. `setDiagnostics` replaces all of them at once. `ide.js` passes only the messages of the file on screen, and marks the other files in the file list.

### Completion

The completion source returns candidates when two characters of a word are typed, or on Ctrl+Space. In Lua and C# a dot is part of the word (`sfx.play`, `Video.ClearScreen`). `completeAnyWord`, from the library, adds the words already in the file.

The lists come from the tools' own files, so they follow the versions built in:

| file type | words | made by |
|---|---|---|
| `.c`, `.h` | functions and `#define`s of the console's headers, plus your names | the worker, from `sdk/include/vircon32/*.h` |
| `.cpp`, `.hpp` | the above, the C++ keywords, the names in `<v32/...>` | `cplusplus()` in `worker.js` |
| `.cs` | keywords, and types and static members with their `///` comments | `csharp()` in `worker.js`, from the library's source |
| `.bas` | statements and functions of the language | `tools/basicwords.py` at build time, from V32BASIC's `docs/USAGE.md` |
| `.lua`, `.p8` | v32lua's API and keywords | `tools/luawords.py` at build time, from the "Quick reference" tables of v32lua's `doc/API.md` |
| `.asm`, `.inc` | the opcodes | `opcodes` in `editor.mjs` |

"Your names" are collected by regular expressions over the project's files each time (function definitions, `#define`, labels, `SUB`, Lua assignments). It is not a parser: it offers names regardless of scope.

The two Python scripts exit with an error if they find suspiciously few words (under 100 and 120). A reorganized reference document therefore stops `make ide` instead of silently emptying the list.

### Rebuilding editor.js

CodeMirror is published as many small packages on **npm**, the package archive of the JavaScript world, and `editor.mjs` `import`s from them. A browser page cannot resolve those names by itself. **esbuild** is a bundler: it follows the imports, takes what is used and writes one script. To keep Node and the network out of the normal build, the result `ide/editor.js` is checked in; you need `tools/editor.sh` only after editing `editor.mjs` or to take a newer CodeMirror.

```sh
$ tools/editor.sh
```

It writes `editor.js` and `vi.js` and lists the two. It needs Node and npm and a connection to the npm registry. The script makes a temporary directory, writes a `package.json` that names the packages by major version (`"6"`), runs `npm install`, and bundles:

| esbuild option | meaning |
|---|---|
| `--bundle` | pull the imports in |
| `--minify` | shorten names and remove white space |
| `--format=iife` | wrap in a function called at once, not an ES module, so a plain `<script>` works |
| `--global-name=V32EDITOR` | the exports become members of this global; `vi.js` has `V32VI` |
| `--legal-comments=none` | license comments are removed; the script puts the MIT license text back at the top |

Because only major versions are fixed, a rebuild at another time may bring newer minor releases and a different file. When this was written, the rebuild reproduced the checked-in file exactly. Test the page after any change to it.

### vi keys

**Options**, *vi keys in the editor*, switches them on: a choice of the person, kept in localStorage for all projects, not a setting of the project. The keys are codemirror-vim's; `ide/vi.mjs` adds `:w`, `:make`, `:run`, `:e FILE`, `:cn`, `:cp` and `K` (look the word up in the tutorials). Where Ctrl is the command key, Ctrl with a letter belongs to vi. A page can fix the choice or preset it ([chapter 21](21-configuring-the-ide.md#data-options-data-defaults-data-fixed)), and `make ide WITHOUT=vi` leaves the keys out.

## The project model

`ide.js` keeps one project open, in a handful of variables:

```js
let name = '', files = {}, about = {}, file = null, folder = null, times = {}, dirty = new Set(), timer = 0, editor, builds = 0;
```

| variable | contents |
|---|---|
| `name` | the project's name |
| `files` | every file, path to bytes (`Uint8Array`), all in memory |
| `about` | the project's record: options, breakpoints, the file last shown, and the folder handle if it lives on disk |
| `file` | the file on screen |
| `folder`, `times` | the opened directory, and each file's modification time when last read |
| `dirty` | paths changed and not yet written |

A file is bytes; the editor decodes it as UTF-8 when it shows it. Whether it is shown as text is decided by `isText()`: known extensions are text, known binary ones are not, and for anything else `looksText()` examines the first 4000 bytes for control characters and invalid UTF-8. That is what makes a `level.lev` editable.

### IndexedDB

**IndexedDB** is a key-value store built into the browser, with transactions, per origin (chapter [10](10-the-ide.md#storage-and-its-limits)). Think of a set of `dbm` files with sorted keys. Its interface is all callbacks; `ide.js` wraps it in promises in a few lines. The database `v32ide` has two object stores (tables):

| store | key | value |
|---|---|---|
| `projects` | `[drawer, project]` | the `about` record |
| `files` | `[drawer, project, path]` | the file's bytes |

The **drawer** is the directory part of the page's address, or `data-storage`. Keys may be arrays, compared element by element, so "all files of project P" is a key range:

```js
const range = (...k) => IDBKeyRange.bound(k, [...k, []]);
```

An array sorts after any string, so `[drawer, P, []]` is above every `[drawer, P, path]`.

The name of the last project is kept apart, in `localStorage`, a smaller string-to-string store.

### When things are saved

| event | what happens |
|---|---|
| a key in the text editor | the bytes are updated in `files` at once; a write is scheduled after 500 ms of quiet |
| a change in a studio | the studio hands it over after its own 400 ms; the write follows 200 ms later |
| switching files, building, exporting | pending changes are flushed first |
| the tab is hidden | `save()` |
| closing the tab with unsaved changes | `save()`, and the browser asks whether to leave |

`save()` takes the `dirty` set, writes each file to the folder or the database, and on failure puts the names back and shows `could not save` in the header. The last two rows exist because a page gets no reliable chance to finish asynchronous work once it is closed.

A new studio or a script that changes files must go the same way, through `changed`, or the change stays in memory only.

### Folders on disk

`showDirectoryPicker()` returns a **handle** to a directory the user chose, comparable to an open directory file descriptor limited to that subtree: the page cannot name anything outside it. `readFolder()` walks it, `toDisk()` writes one file (the browser replaces the file's content when the writer is closed).

Handles can be stored in IndexedDB, so the project list remembers opened folders. The permission does not persist in the same way: `openProject()` asks `queryPermission`, and if needed `requestPermission`, which must follow a click.

There is no file change notification. `fromDisk()` runs before each build: it walks the folder again, rereading only files whose modification time differs from `times`, and refreshes the editor if the file on screen changed. It first flushes and saves the page's own changes, so if both sides edited the same file, the IDE's text is written over the other one. Do not edit one file in two places at once.

### Dropped folders and zip files

A drop event gives a list of items. For a directory, `webkitGetAsEntry()` returns an entry that `readEntry()` walks; `readEntries` returns a directory in batches, so it is called until it returns nothing. In browsers without the directory picker, an `<input webkitdirectory>` gives a flat list of files with relative paths. Both make an ordinary stored project. (The names starting with `webkit` are historical; other browsers implement them.)

Zip is read and written by the page itself. `zip()` writes each file stored, without compression, with a CRC-32, the UTF-8 name flag and the DOS date, then the central directory. `unzip()` reads the central directory from the end and accepts methods 0 (stored) and 8 (deflate, through `DecompressionStream`). It removes the files macOS adds (`__MACOSX/`, `._*`, `.DS_Store`) and a single folder wrapping everything. Encrypted and Zip64 archives are not handled.

All paths that come from outside pass through `usable()`, which drops `..` and `.` components and replaces characters that file systems reject. It is the protection against a zip that tries to write outside the folder.

## Studios

The texture editor, the tile map editor, the music editor and the sound editor are called **studios** in `ide.js`. The page does not know what they draw. It knows this table:

```js
const studios = {
  pixels: { files: /\.png$/i, make: at => V32PIXELS.make(at, { ...also, regions: regionsChanged }), show: (s, f) => s.show(f, files[f], files[stem(f) + '.regions'] && text(files[stem(f) + '.regions'])) },
  tone: { files: /\.tone$/i, make: at => V32TONE.make(at, { ...also, wav: (data, name) => addFile(folderOf(opened.f) + name, data), edit: (name, line) => { showFile(name, true); editor.go(line || 1); } }), show: (s, f) => s.show(f, text(files[f])) },
  tiles: { files: /\.(tmx|vmap)$/i, make: at => V32TILES.make(at, { ...also, files: () => files, stock: () => language() === 'c' && !!chosen().stock }), show: (s, f) => s.show(f, files[f]) },
  wave: { files: /\.(wav|ogg|mp3|flac|aiff?|opus|m4a|aac|wma|au|voc)$/i, make: at => V32WAVE.make(at, also), show: (s, f) => s.show(f, files[f]) }
};
```

The interface is five things, an abstract class by convention:

| member | contract |
|---|---|
| `make(element, hooks)` | build the editor inside an element; called once, on first use |
| `show(...)` | edit this file; the arguments are up to the table entry |
| `hide()` | stop timers, sound and animation |
| `flush()` | hand over pending changes now; may return a promise |
| `hooks.changed(data, name)` | the studio's way to write a file: bytes or text |

`hooks` also offers `audio()` (the decoders), `error(text)` and `language()`; the map editor gets `files()`, to read the tiles' picture, and `stock()`. Showing a file is serialised on a promise chain (`art`), so a slow flush of one file cannot write into the next. A fifth studio, one that shows a `.vtex` file as a picture say, needs an object with these members, a line in the table, its name in the `EDITORS` list so that a page can leave it out, its script and style sheet in `tools/ide.py` (and its name in `PARTS` there, so that `WITHOUT=` can leave it out), and nothing in the `Makefile`, whose `$(wildcard ide/*)` already covers them. Which studios a page has is `data-editors` ([chapter 21](21-configuring-the-ide.md#data-editors)), and no studio opens for a locked file. Chapters [13](13-textures.md), [20](20-tile-maps.md) and [14](14-sound.md) describe the four that exist.

### Generated region code

The texture editor saves regions in `NAME.regions`, one per line. `regionsChanged()` also writes a source file that defines them, in the project's language, decided by `language()`:

| language | file |
|---|---|
| C | `NAME_regions.h` |
| C++ | `NAME_regions.hpp` |
| C# | `NAME_regions.cs` |
| BASIC | `NAME_regions.bi` |
| Lua | `NAME_regions.lua` |
| assembly | `NAME_regions.inc` |

The text comes from `V32PIXELS.code()`, which also runs without a page. For one region called `WHOLE` in `ball.png`, the C output holds `#define BALL_WHOLE 0` and a function `define_regions_ball( int texture )`. The file is rewritten on every change and says so in its first line. Because it is an ordinary project file, a native build of the exported project needs nothing from the IDE.

`language()` asks `V32BUILD.sources(files, name)`, the same function that `build()` starts with (chapter [10](10-the-ide.md#how-the-ide-decides-what-a-project-is)), so the generated code is always in the language that is compiled. A project without any source counts as C.

## Examples of the tutorials as projects

With tutorials beside the program ([docs/IDE.md](../docs/IDE.md#reading-beside-the-program)), a link to an example opens it as a project. `library.json` names the files the program needs, and only those are fetched. The project remembers which example it came from: opened again, the IDE asks whether to go on with your copy or to make a new one. From then on it is an ordinary project.

## Templates, and adding one

`ide/templates.js` is a table: a key, a description, a function returning the files and, where the key is not itself the name of a language, `language`. `beginnings()` in `ide.js` makes the list of the **New…** dialog from it: the entries whose language the page has, or those that `data-templates` names ([chapter 21](21-configuring-the-ide.md#data-templates)). An entry without a language it knows is not listed. Pictures and sounds are not stored in the file; `picture()` draws one on an off-screen canvas and `wav()` computes one.

To add a template, put an entry into the object that `V32TEMPLATES` returns. This one goes before the `asm:` entry:

```js
square: { language: 'c', get what() { return tr('C: a picture that moves'); }, files: async () => ({ 'main.c': `#include "video.h"
#include "input.h"
#include "time.h"

#title "Square"
#texture TEX_SQUARE "square.png"

void main( void )
{
    int x = 312;

    select_texture( TEX_SQUARE );
    define_region( 0,0, 15,15, 0,0 );
    select_gamepad( 0 );

    while( true )
    {
        int dx, dy;
        gamepad_direction( &dx, &dy );
        x += 3 * dx;

        clear_screen( color_black );
        draw_region_at( x, 172 );
        end_frame();
    }
}
`, 'square.png': await picture(16, 16, g => { g.fillStyle = '#ffd060'; g.fillRect(0, 0, 16, 16); }) }) },
```

The source is a JavaScript template string (backquotes): a backslash or `${` in the C text must be escaped. `tr(...)` marks the description for translation; add its Spanish and French texts to `lang/ide.es.json` and `lang/ide.fr.json`, or `make langcheck` reports it (chapter [18](18-translating.md)). Then:

```sh
make ide SDL3_WEB=$HOME/sdl3-web
```

Only `tools/ide.py` has anything to do, since no tool changed. The new project builds:

```text
v32cc -g -Wall main.c -o obj/try.asm --rom-xml obj/try.xml --rom-xml-ext --no-build-scripts
v32as -g obj/try.asm -o obj/try.vbin --no-build-scripts
try.v32: 245 words of program, 1 texture, 0 sounds, 3 KB, in 0.5 s
```

For a course, this is one way to hand out a starting point; the other is an assignment page (chapter [10](10-the-ide.md#a-page-for-an-assignment)), which needs no rebuild.

## window.v32ide

`ide.js` publishes an object for other scripts and for the browser's developer console (F12):

| member | |
|---|---|
| `build()` | build; a promise of the result of chapter [11](11-inside-the-ide.md#build-the-pipeline), or `null` if a build is running |
| `run()` | build and start |
| `files()` | the open project's files, path to bytes |
| `result()` | the last build's result |
| `studio(k)` | the `pixels`, `tiles`, `tone` or `wave` studio |
| `settled()` | a promise: pending studio changes are in `files()` |
| `stoppedAt()` | `{ file, line }` where the debugger stands, or `null` |
| `editor` | the object of `make()` |
| `words(file)` | the completion list for a file |

```js
(await window.v32ide.build()).words                       // size of the program
new TextDecoder().decode(window.v32ide.files()['main.c'])  // a file as text
```

It appears when the start-up is finished, so a script waits for it. It is meant for tests and small additions; it is the running page's internals, not a stable API.

## Testing the page

`build.js` is tested in Node (chapter [11](11-inside-the-ide.md#how-equality-with-the-native-tools-is-tested)). The page needs a browser. **Playwright** is a library that drives a real browser from a script, clicking and reading as a user would; `expect` for a GUI. The tests use its Python binding with Chromium.

`tests/ide_page.py WEB_BUILD` serves the directory on a free local port and runs through writing, errors, running, breakpoints, every template, projects, zip, folders and `v32ide.html`:

```sh
$ python3 tests/ide_page.py build/web
...
ok    a folder that is dropped becomes a project
ok    ... and builds
...
ok    an assignment page begins with its files
ok    nothing is wider than a phone
ok    v32ide.html, from disk
```

`tests/tiles_page.py` does the same for the map editor, the optimizer and the attributes that restrict a page.

A test of your own template is short. It takes the build directory as argument:

```python
import functools, http.server, sys, threading
from playwright.sync_api import sync_playwright
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=sys.argv[1]))
threading.Thread(target=server.serve_forever, daemon=True).start()
with sync_playwright() as pw:
    browser = pw.chromium.launch(); page = browser.new_page()
    page.on('pageerror', lambda e: print('page error:', e))
    page.goto('http://127.0.0.1:%d/ide.html' % server.server_port)
    page.wait_for_function('window.v32ide')
    page.locator('[data-id=new]').first.click()
    page.locator('dialog [name=name]').fill('try')
    page.locator('dialog [value=square]').check()
    page.locator('dialog button[value=yes]').click()
    page.wait_for_function("window.v32ide.files()['square.png']")
    r = page.evaluate('window.v32ide.build().then(r => [r.ok, r.words, r.log])')
    print(r[0], r[1], 'words'); print('\n'.join(r[2]))
    browser.close()
server.shutdown()
```

It prints `True 245 words` and the log. Each launch starts with an empty browser profile, so there are no projects left from an earlier run. The page must be served over HTTP, as here; `file://` works for `v32ide.html` only.

The emulator has its own elements with `data-id` attributes inside `.machine`; the existing test excludes them with `:not(.machine *)` when it looks up a button of the IDE.

## Try it

1. Open the developer console on the IDE and run `window.v32ide.words('main.c').length`. Add a function to `main.c` and run it again: the number goes up by one.
2. Set a breakpoint, then insert three lines above it. The dot moves down with its line, and the next Run stops at the new line number.
3. In the developer tools' storage view, find the database `v32ide`. The keys of `files` are three-element arrays beginning with the page's directory.
4. Add the `square` template, rebuild, and run the Playwright script above. Change `define_region` to draw only the left half of the picture and see the difference in the emulator.
5. Change the `.cm-here` color in `editor.mjs`, run `tools/editor.sh` and `make ide`, and stop at a breakpoint. The marked line has your color. `git diff --stat` (if your tree is under git) shows that `editor.js` changed.

Previous: [Inside the IDE: tools in a worker](11-inside-the-ide.md) · Up: [Contents](README.md) · Next: [The texture editor and pictures](13-textures.md)
