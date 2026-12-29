**English** | [Español](21-configuring-the-ide.es.md) | [Français](21-configuring-the-ide.fr.md)

# 21. Deciding what a page offers

The same IDE can be a page with nothing but an assembler and a debugger, a weekly assignment with given files and fixed warnings, or an open workshop with every language. This chapter gives every place where that is
decided, what wins when two places disagree, what each option does to which command line, complete pages for common cases, what none of it protects, and the code that does it, with a worked example of adding an option of
your own.

## Contents

- [The four places](#the-four-places)
- [What make ide puts in](#what-make-ide-puts-in)
- [What a page allows](#what-a-page-allows)
  - [Lists](#lists)
  - [data-languages](#data-languages)
  - [data-templates](#data-templates)
  - [data-actions](#data-actions)
  - [data-editors](#data-editors)
  - [data-options, data-defaults, data-fixed](#data-options-data-defaults-data-fixed)
  - [data-readonly](#data-readonly)
  - [data-features](#data-features)
  - [The other attributes](#the-other-attributes)
- [What the project's own files decide](#what-the-projects-own-files-decide)
- [What the visitor decides](#what-the-visitor-decides)
- [Who wins](#who-wins)
- [The options, one by one](#the-options-one-by-one)
- [Worked setups](#worked-setups)
  - [A locked-down assembly course](#a-locked-down-assembly-course)
  - [A weekly C assignment](#a-weekly-c-assignment)
  - [An open workshop](#an-open-workshop)
  - [An exam-like page](#an-exam-like-page)
  - [A lab with its own instructions](#a-lab-with-its-own-instructions)
  - [Many pages, one ide.js](#many-pages-one-idejs)
  - [Changing the look](#changing-the-look)
- [What it does not do](#what-it-does-not-do)
- [Inside](#inside)
  - [Reading the attributes](#reading-the-attributes)
  - [Adding an option of your own](#adding-an-option-of-your-own)
- [Try it](#try-it)

## The four places

```mermaid
flowchart LR
    M["make ide<br>which tools are in ide.js"] --> P["the page's div<br>data- attributes"]
    P --> F["the project's files<br>sources, build files, XML"]
    F --> V["the visitor<br>Options"]
    V --> B["build"]
```

Each stage works within what the one before it left. A language that was not compiled into `ide.js` cannot be offered by a page; a language a page does not offer is not built, whatever the project's files are; an option a
page has fixed is not changed by the visitor.

## What make ide puts in

| Variable of the Makefile | Effect |
|---|---|
| `LANGS` | the languages, of `c cpp cs bas lua asm`; all by default |
| `V32OPT=` (empty) | without the optimizer. `LANGS=asm` leaves it out too, since there is no compiler for it to work on |
| `WITHOUT` | parts to leave out: `pixels tiles tone wave` (the editors), `vi`, `reader` (the tutorials), `bytes` (the viewer of what a build makes), `es fr` |
| `CONF=FILE` | a file with such lines, `LANGS = c asm` and so on ([`conf/example.mk`](../conf/example.mk)) |
| `IDEOUT=DIR` | the folder this IDE goes into, with a copy of `embed.js`; `build/web` by default |
| `V32REF=DIR` | copies the tutorials of v32ref into `library/` beside `ide.html` |
| `FFMPEG_WEB` | with it, `media.js` is built (MEDIAtoVIRCON, for rare sound and picture formats) |
| `SERVER=ADDRESS` | the default of `data-server`: projects on the web server ([docs/STORE.md](../docs/STORE.md)) |

The tools that go in follow from the languages: `v32as` always, `v32cc` for C, C++, C# and BASIC, and each language's own translator. Sizes, as built here (`gzip -6` in the last column):

| `make ide ...` | `ide.js` | compressed |
|---|---|---|
| everything | 4143 KB | 2348 KB |
| `V32OPT=` | 3937 KB | 2222 KB |
| `LANGS="c asm"` | 2604 KB | 1310 KB |
| `LANGS="c asm" V32OPT=` | 2398 KB | 1186 KB |
| `LANGS="lua asm"` | 2528 KB | 1255 KB |
| `LANGS=asm` | 1702 KB | 692 KB |

`embed.js` (2686 KB, 1125 KB compressed) and `media.js` (1379 KB, 1005 KB) do not change with `LANGS`. `media.js` is a separate file that a page fetches only when a project needs it, so a server without it loses those
formats and nothing else.

Two things to know:

- A smaller `LANGS` also needs fewer source trees: those of the languages listed, v32as, and v32lua, from which every IDE takes its sound code.
- List `asm` if you want assembly projects: `LANGS=c` gives a page that has `v32as` but does not offer assembly.

Leave `cpp` out and the IDE has no `v32c++`, so it has no `v32c` either. A C project that calls for `v32c` (a build file that uses it) is then refused: `this IDE was made without v32c`.

To serve two sizes, run `make ide` twice with different `IDEOUT=` folders, or give each its own `CONF=` file. `ide.js` looks for `embed.js` and `media.js` in its own folder.

## What a page allows

Everything here is an attribute of the one `<div data-v32ide>` of a page. In HTML, attributes that begin with `data-` are free for the page's author, and a script reads them as strings; they are the IDE's command-line
options. A page has one IDE.

### Lists

`data-languages`, `data-actions`, `data-editors` and `data-options` take comma-separated names, in one of two forms:

| Value | Meaning |
|---|---|
| attribute absent | everything |
| `"a,b"` | only these |
| `"-a,-b"` | all but these |
| `""` | none |

A list is of the second form only when **every** entry begins with `-`. In `"c,-lua"` the `-lua` names nothing, and the page has C only. A misspelled name is ignored without a message.

### data-languages

`c`, `cpp`, `cs`, `bas`, `lua`, `asm`, limited to those `ide.js` was built with. It decides:

- which built-in beginnings **New** offers, and which a new visitor starts with (the order of the list matters: the first is first);
- that files of other languages cannot be made with **+** or by renaming: "Programs on this page are written in C.";
- that a project whose language is another one is not built: `this is a program in Lua, and this page builds only C`.

It does not keep such files out. **Import**, **Open folder**, `data-files` and a `.zip` beginning can bring any file; only the build refuses. It does not limit the tools by option either: with `data-languages="c"`, the
`v32c` route still runs `v32c++`. An IDE with the `.hex` patch of [chapter 17](17-machine-code.md) counts `.hex` files as assembly: a page without `asm` does not build them.

### data-templates

The beginnings of **New**: built-in names (`c`, `sprite`, `map`, `cxx`, `cs`, `bas`, `lua`, `luasprite`, `asm`) and `.zip` files. A `.zip` path is relative to the page; its name, with `_` shown as a space, is what the
dialog shows. A built-in one of a language the page does not have is dropped. A `.zip` is not checked. The first entry is what a new visitor gets as their first project. `data-templates=""` leaves only **Nothing**, and a
new visitor gets an empty project.

### data-actions

| Name | What goes | What still works without it |
|---|---|---|
| `projects` | the list of projects | |
| `new` | **New** | |
| `import` | **Import**, and dropping files or folders on the page | |
| `folder` | **Open folder** / **Import folder** | |
| `export` | **Export** | |
| `options` | **Options** | stored and fixed options still apply |
| `get` | **Get .v32** | |
| `build` | **Build** | Ctrl+B (on a Mac Cmd+B) |
| `add` | the **+** of the file list | |
| `rename`, `delete` | the two buttons for a file | |
| `wide` | **Wide** | |
| `read` | **Tutorials**, the pane beside the program, and with it F1, `#read=` and `#open=` | the examples of `data-open` |
| `log` | the tools' output text; the list of errors and warnings stays | |
| `about` | the version below the files, and the list behind it | |

**Run** has no name and cannot be left out.

### data-editors

`pixels`, `tiles`, `tone`, `wave`. A file whose editor is left out is shown or opened plainly: a `.png` as a picture, a `.tmx` or `.tone` as text **that can be edited**, a recording only as its size. **+** still makes these
files.

### data-options, data-defaults, data-fixed

Three different things about the same names ([the table of names](#the-options-one-by-one)):

| Attribute | Value | Decides |
|---|---|---|
| `data-options` | list | what the Options dialog **shows** |
| `data-defaults` | JSON | how a project is set **when it is created** here |
| `data-fixed` | JSON | how every project is **built**, whatever is stored |

JSON is a text form for values; here it is one object, `{"name":value,...}`, with names and texts in double quotes. So put the attribute itself in single quotes. `stock`, `hosted`, `v32c` take `true` or `false` (also understood in quotes);
`optimize` takes `""`, `"-O1"`, `"-O2"`, `"-O3"` or `"-Os"`; the others take a string.

> [!WARNING]
> JSON that does not parse (a trailing comma is enough) is ignored as a whole, and the page is then more open or set otherwise than meant. The page says so, in a dialog titled **This page has a mistake**, for example
> `data-fixed: Expected double-quoted property name in JSON at position 16`. Open each new page once.

`data-options` and `data-fixed` are independent. A fixed option that `data-options` shows is greyed in the dialog; one that it does not show is applied unseen. `data-options=""` leaves a dialog with only **Save** and
**Cancel**; leave `options` out of `data-actions` too.

`data-defaults` affects projects made after the visitor loads the page with it: from a beginning, an import, a folder or `data-files`. Projects the visitor already has keep their settings.

### data-readonly

A comma-separated list of file patterns: `*` stands for any characters, `/` included, `?` for one; a pattern must match the whole path, without regard to case. `week5.h` is that file at the top of the project, not
`src/week5.h`; `lib/*` is everything under `lib`; `*.h` is every header.

A locked file is shown with a padlock, cannot be typed into, has no **Rename** and **Delete**, and is not replaced by a single file of the same name dropped on the page. The texture, map, sound and music editors do not
open for it.

Its limits:

- The list applies to **every** project on the page. With `data-readonly="main.c"`, the `main.c` of a new project is locked too.
- An imported `.zip` makes a new project with whatever the `.zip` holds under the locked names.
- The texture editor writes `NAME.regions` and `NAME_regions.h` when `NAME.png` is edited, also if those two match a pattern. Lock the picture.
- A new version of a given file on the server does **not** reach a visitor who already has the project: their copy is opened. Give a changed assignment another `data-project` name.

### data-features

The emulator's own controls, passed to `embed.js` ([chapter 8](08-deploying.md)): `open`, `reload`, `restart`, `panel`, `random`, `trace`, `fullscreen`, `sound`, `card`, `devices`, `debugger`, `status`, `pad`,
`language`. In the IDE the attribute behaves differently from the lists above in two ways:

- Without it the value is `-open,-reload`, and **your value replaces that**. `data-features="-panel"` brings back **Open** and **Reload**, with which a visitor runs any cartridge file. Write `"-open,-reload,-panel"`.
- `data-features=""` is the same as no attribute, not "none".

> [!IMPORTANT]
> Leaving out `debugger` also disables breakpoints: a click left of a line number still marks the line, and **Run** runs past it.

### The other attributes

| Attribute | |
|---|---|
| `data-project="NAME"`, `data-files="LIST"` | if the browser has no project `NAME` in this page's storage, the files (beside the page) are copied into a new one. Either way it is the one opened |
| `data-stock` | that new project has `stock` set. Its presence counts, not its value |
| `data-storage="NAME"` | where projects are kept. Without it: the page's folder, so pages in one folder share one list of projects |
| `data-server="ADDRESS"`, `data-server-folder="NAME"` | projects are kept on the web server, in each student's own folder, instead of in the browser: [docs/STORE.md](../docs/STORE.md) |
| `data-library="FOLDER/"` | where the tutorials, or your own pages, are: a folder with a `library.json` |
| `data-read="PAGE"` | the page of that library that is open for a new visitor |
| `data-open="PROGRAM"` | the example of that library that a new visitor begins with, in place of a template: a key of its `projects` |
| `data-bios="FILE"` | a BIOS other than StubBios |
| `data-fixed-rng[="N"]` | the same random numbers and clock in every run |
| `data-lang="LL"` | `en`, `es` or `fr`, without the language menu |

`data-project` without `data-files` creates nothing. If a file of `data-files` does not load, the page says so and makes the project from the rest.

## What the project's own files decide

Nothing in a project runs on the visitor's machine as a script, but some of it is read (`ide/build.js`):

| What | Decides |
|---|---|
| the sources' extensions | the language, in this order: C#, C++, BASIC, C, Lua, assembly. But C, if a `.c` file has the program's name (`main.c`) and no `.cpp` file has |
| `#title`, `#texture`, `#sound`, `#tilemap` and their likes, or a `<rom-definition>` XML file | what goes into the cartridge |
| in `Make.bat`, `Make.sh`, `Makefile` and relatives: a call of `compile` on a `.c` file, in a file that does not mention `v32cc` | C is compiled in the stock dialect (`forStock()`) |
| there: a call of `v32c`, `v32c++` or `v32cxx` | C goes through `v32c` (`forV32c()`) |
| there: `-I FOLDER` | headers are searched in that folder too (folders with `../` are not taken) |
| there: conversion lines (`png2vircon a.png -o obj/x.vtex`, `tiled2vircon m.tmx -o obj/m`) | which file is converted into which |

Other options in build files, such as `-Wall`, `-O2` or `--hosted`, are not read. For an assignment this means that a given `Make.sh` can set the dialect of C without any attribute, and that a visitor who edits it changes
the dialect. `data-fixed` overrides it.

## What the visitor decides

**Options** is stored with the project, in the browser's IndexedDB (a small database that belongs to the server's address), together with the breakpoints and the file that is open. It is not part of the files: an
**Export** does not contain it, and it is different on each computer.

**vi keys in the editor**, also in Options, is chosen once for all projects and kept in localStorage. `data-defaults='{"vi":true}'` turns it on for a visitor who has not chosen, and `data-fixed` decides it for everyone.

The visitor also chooses, in the emulator's part, the devices and the sound, and in the IDE's header the language of the page.

## Who wins

For one option of one project, from the strongest:

1. `data-fixed`.
2. The value stored with the project: what the visitor last saved in **Options**; until then, what the project was created with, `data-stock` over `data-defaults`.
3. For `stock` and `v32c` only, when nothing is stored: what the build files say.
4. Off, or empty.

Two effects that surprise:

- **Save** in the Options dialog stores `stock` and `v32c` only where the box differs from what the project's files call for, and `hosted` only when ticked. Saving without touching them leaves the build files in charge.
  A box set back to what the files call for removes the stored value.
- **Hiding is not fixing.** An option that `data-options` leaves out can still have a stored value, from `data-defaults` or from before the page was changed.

The optimizer level has one more rule. If `optimize` is empty, a level typed among the options of v32cc, v32csharp, v32c++, V32BASIC or v32lua (`-O2`) turns the optimizer on. Fixing `optimize`, also to `""`, switches this
rule off: with `data-fixed='{"optimize":""}'` there is no optimizer, whatever the visitor types.

## The options, one by one

| Name | In the dialog | Shown for | What it does to the command lines |
|---|---|---|---|
| `name` | text | all | renames the project; no effect on the build |
| `delete` | tick | all | deletes the project (not the files of an opened folder); without it there is no **Projects…** either |
| `stock` | tick | C | `v32cc --stock-mode`, and only `main.c` or the first `.c` file, with what it includes |
| `hosted` | tick | C | `v32cc --hosted` |
| `v32c` | tick | C, if built with `cpp` | C goes to `v32c++` first; `stock` and `hosted` are then not used |
| `optimize` | menu | compiled languages, if built with `v32opt` | `v32opt LEVEL` between compiler and `v32as`; `--emit-hints` to `v32cc` |
| `cc` | text | C, C++, BASIC | words added to `v32cc`; for BASIC each as `--cc-opt=` to `V32BASIC`. Levels are taken out |
| `cxx` | text | C++; C | words added to `v32c++` or `v32c`. Levels are taken out |
| `bas` | text | BASIC | words added to `V32BASIC`; levels taken out |
| `lua` | text | Lua | words added to `v32lua`; levels taken out |
| `cs` | text | C# | words added to `v32csharp`; levels taken out |
| `as` | text | all | words added to `v32as`, in every language |
| `opt` | text | compiled languages | words added to `v32opt`, only when it runs |
| `pack` | the part **Advanced** | all, if built with `v32pack` | none for the build: `v32pack pack ...` for **Get .v32z**, and before **Run** with `packrun`. Its other values are `packq`, `packleast`, `packfrom` ([IDE.md](../docs/IDE.md#compressed-cartridges)) |
| `vi` | tick | all, if `ide.js` has the vi keys | none: the keys of the editor. `true` or `false` in `data-defaults` and `data-fixed` |
| `products` | tick | all | off. Shows what a build makes ([IDE.md](../docs/IDE.md#what-a-build-makes-the-assembly-the-binary-the-cartridge)). `true` or `false` in `data-defaults` and `data-fixed` |

Words are split at spaces; `"..."` keeps one together. `cc` does not reach the `v32cc` run of a C# program. The output area shows every command line that ran, which is how to check a page.

## Worked setups

All of these were loaded in Chromium from a server with this layout, and built:

```text
/var/www/v32emu/      ide.js  embed.js  media.js
/var/www/cs2650/      index.html  main.asm
/var/www/week5/       index.html  main.c  week5.h  tiles.png  level.tmx
```

Each page begins with `<!DOCTYPE html>`, `<meta charset="utf-8">`, a `<title>` and `<body style="margin:0">`.

### A locked-down assembly course

Assembly only, one given file, no editors, no options, the debugger and no way to load another cartridge.

```html
<!DOCTYPE html>
<meta charset="utf-8">
<title>Lab 4</title>
<body style="margin:0">
<div data-v32ide
     data-languages="asm"
     data-project="lab04" data-files="main.asm"
     data-templates=""
     data-actions="-folder,-new,-projects,-get,-wide,-options"
     data-editors=""
     data-options=""
     data-features="restart,panel,fullscreen,sound,status,debugger"></div>
<script src="/v32emu/ide.js"></script>
```

The header has **Import**, **Export**, **Build**, **Run** and the language menu. Import and Export stay so that a student can carry work between computers. The one command line is:

```text
v32as -g main.asm -o obj/lab04.vbin --rom-xml=obj/lab04.xml --no-build-scripts
```

Serve this page with an `ide.js` made with `LANGS=asm` and it is less than half the size.

### A weekly C assignment

A skeleton `main.c`, a header and a picture that stay as given, a map to edit, and the same compiler flags for everyone.

```html
<div data-v32ide
     data-languages="c"
     data-project="week5" data-files="main.c,week5.h,tiles.png,level.tmx"
     data-readonly="week5.h,tiles.png"
     data-templates=""
     data-actions="-new,-folder,-wide,-options"
     data-editors="tiles"
     data-options=""
     data-fixed='{"cc":"-Wextra -Werror=unused-variable","hosted":false,"stock":false,"v32c":false,"optimize":"","as":"","opt":""}'></div>
<script src="/v32emu/ide.js"></script>
```

```text
v32cc -g -Wall -Wextra -Werror=unused-variable main.c -o obj/week5.asm --rom-xml obj/week5.xml --rom-xml-ext --no-build-scripts
v32as -g obj/week5.asm -o obj/week5.vbin --no-build-scripts
week5.v32: 48 words of program, 1 texture, 0 sounds, 5 KB, in 0.1 s
```

`stock` and `v32c` are fixed although they are off by default: a `Make.sh` dropped into the project would otherwise change the dialect.

### An open workshop

All languages, two beginnings of your own ahead of some built-in ones, optimized unless someone turns that off, and projects kept under a name, so that the page can move.

```html
<div data-v32ide
     data-storage="workshop2027"
     data-templates="bounce_game.zip,text_adventure.zip,c,map,cxx,lua,bas"
     data-defaults='{"optimize":"-O2","cc":"-Wextra"}'
     data-features="-open,-reload,-card"></div>
<script src="/v32emu/ide.js"></script>
```

A beginning is a `.zip` of the files, made with `zip -r ../bounce_game.zip .` in its folder and put beside the page. **New** lists "bounce game", "text adventure", "C: text and a gamepad" and so on. The first visit
creates the project `bounce_game`. A project named `adv`, made from `text_adventure.zip`, which holds Lua, built with:

```text
v32lua -g --no-build-scripts --xml-preserve-paths main.lua -o obj/adv.asm
v32opt -O2 obj/adv.unopt.asm -o obj/adv.asm
v32as -g obj/adv.asm -o obj/adv.vbin --no-build-scripts
```

### An exam-like page

As little as the IDE can be: one given file, no way to make or bring in another through the page, export to hand in.

```html
<div data-v32ide
     data-storage="exam-2027-05-12"
     data-languages="c"
     data-project="exam" data-files="main.c"
     data-templates=""
     data-actions="export,build,log"
     data-editors=""
     data-options=""
     data-fixed='{"cc":"-Wextra","hosted":false,"stock":false,"v32c":false,"optimize":""}'
     data-features="restart,sound,status"></div>
<script src="/v32emu/ide.js"></script>
```

The header is **Export**, **Build**, **Run** and the language menu. A file dropped on the page is ignored; Ctrl+B still builds; **Export** gives `exam.zip` with `main.c`.

> [!WARNING]
> This is not an exam system. The student can paste any text into the editor, can open any other copy of the IDE (or `v32ide.html` from a disk) in another tab, and can use the browser's developer tools to read and change
> everything the page holds. Nothing records any of this. What keeps an exam honest is the room, and building the handed-in files yourself.

### A lab with its own instructions

The week's text stands beside the editor, and its starting program is there on the first visit. The text is a Markdown file of yours, and `library.json` says what there is:

```text
/var/www/week3/index.html
/var/www/week3/course/library.json
/var/www/week3/course/week3.md
/var/www/week3/course/week3/main.c
```

```html
<!DOCTYPE html>
<meta charset="utf-8">
<title>Week 3</title>
<body style="margin:0">
<div data-v32ide data-languages="c" data-actions="-folder"
     data-library="course/" data-read="week3.md" data-open="week3/main.c"></div>
<script src="/v32emu/ide.js"></script>
```

`course/week3.md`:

```markdown
# Week 3: a moving square

Open [the starting program](week3/main.c), press **Run**, and then make the square move with the gamepad.

Hand in `main.c`: **Export**, then submit the `.zip` as usual.
```

`course/library.json`:

```json
{ "format": 1, "name": "CS 1320", "languages": ["en"],
  "shelves": [{ "dir": "", "kind": "", "title": { "en": "Labs" },
                "pages": [{ "file": "week3.md", "title": { "en": "Week 3: a moving square" } }] }],
  "projects": { "week3/main.c": { "name": "week3", "root": "week3", "main": "main.c", "files": ["main.c"] } } }
```

A link in a page to a key of `projects` opens that program as a project; `root` is its folder and `files` what it needs, below `root`. With `"languages": ["en", "es", "fr"]` the reader looks for `week3.es.md` and `week3.fr.md` when the IDE is in Spanish or French. `data-open` counts only while the visitor has no project in this folder, so changing the program on the server does not reach someone who has one. The format is described in v32ref's `tools/library.py`.

### Many pages, one ide.js

Keep one folder per assignment with its given files, and generate the pages. Each page gets its own folder on the server, and with that its own list of projects.

```sh
#!/bin/sh
# mkpages.sh LABS SITE: a page for each folder of LABS (main.c, a header, more), all using one /v32emu/ide.js
labs=$1 site=$2
for dir in "$labs"/*/; do
    name=$(basename "$dir")
    mkdir -p "$site/$name"
    cp "$dir"* "$site/$name/"
    files=$(cd "$dir" && ls | paste -sd, -)
    cat > "$site/$name/index.html" <<END
<!DOCTYPE html>
<meta charset="utf-8">
<title>CS: $name</title>
<body style="margin:0">
<div data-v32ide
     data-languages="c"
     data-project="$name" data-files="$files"
     data-readonly="*.h"
     data-templates=""
     data-actions="-new,-folder"
     data-options="optimize"></div>
<script src="/v32emu/ide.js"></script>
END
done
```

```text
$ sh mkpages.sh course/labs site/c1
$ find site/c1
site/c1
site/c1/lab01
site/c1/lab01/level.tmx
site/c1/lab01/index.html
site/c1/lab01/tiles.png
site/c1/lab01/main.c
site/c1/lab01/week5.h
site/c1/lab02
site/c1/lab02/index.html
site/c1/lab02/main.c
```

The script copies only the files at the top of each folder, and its names must be free of spaces and commas. An updated `ide.js` in `/var/www/v32emu/` reaches all the pages.

### Changing the look

The IDE's style sheet takes its main colours from CSS variables (named values that rules refer to) on the element with the class `v32ide`:

| Variable | Default | Used for |
|---|---|---|
| `--ground` | `#12181f` | background |
| `--line` | `#2c3844` | borders |
| `--text`, `--dim` | `#d6dee6`, `#8b98a5` | text, secondary text |
| `--mark` | `#ffd060` | **Run**, the focus outline, the current file |
| `--red` | `#ff7a6e` | errors |

The catch is order. `ide.js` adds its style sheet at the end of the page's `<head>` when it runs, and of two rules of equal weight the later one wins. So a `<style>` in your `<head>` with `.v32ide { --mark: red; }` has no
effect. Write a more specific selector, `div.v32ide`, or put your `<style>` after the `<script>`. `!important` is not needed. The emulator in the right half has its own copy of the variables, on `.v32emu`.

```html
<style>
div.v32ide, div.v32ide .v32emu { --ground: #16131c; --line: #3b3348; --mark: #8fd8b0; }
div.v32ide .cm-editor, div.v32ide .cm-editor .cm-gutters { background: #110f16; }
div.v32ide [data-id=rom] { display: none; }
</style>
```

Change dark colours to other dark colours. The backgrounds of buttons, of the editor and of the panels are fixed values, not variables, so a light `--ground` and dark `--text` give dark text on dark buttons. A light theme
means overriding those rules one by one, the editor's syntax colours among them.

The `data-id` values are those of the action names, except that `get` is `rom`, `export` is `zip` and `delete` is `remove`. Hiding a button with CSS only hides it. The page is as tall as the window; below your own
header, give `div.v32ide { height: calc(100vh - 3em); }`.

## What it does not do

The attributes make a page simpler and keep honest students from building the wrong thing by accident. All of it runs on the visitor's computer, from files the visitor has:

- The page's source can be saved, edited and opened again with other attributes.
- In the browser's console, `v32ide.files()` is the project. This changed a locked header, and the next build used it:

  ```js
  v32ide.files()['week5.h'] = new TextEncoder().encode('#define CHANGED 1\n'); v32ide.build();
  ```

- Every page on the same server address can read the projects of every other one.
- A cartridge, a screenshot or a "Built" line proves nothing about how it was made.

So take sources, not results: collect the exported `.zip` or the files, put the given files back from your own copy, and build and run on your side with the flags you meant. [Chapter 4](04-headless-and-tests.md) runs a
cartridge without a screen and tests what it does; [examples/v32build.js](examples/v32build.js) ([chapter 11](11-inside-the-ide.md)) is the IDE's builder under Node. It applies no page attributes, so pass what you fixed
as `options` to `V32BUILD.build()`.

## Inside

### Reading the attributes

All of it is at the top of `ide/ide.js`. `box.dataset` is the `data-` attributes as an object (`data-fixed-rng` becomes `fixedRng`), copied into `set`. One function reads the lists:

```js
const some = (list, all) => { if (list === undefined) return all; const l = list.split(',').map(s => s.trim()).filter(Boolean); return l.length && l.every(s => s[0] === '-') ? all.filter(x => !l.includes('-' + x)) : all.filter(x => l.includes(x)); };
```

It filters `all`, so the result has the order of `all` and no unknown names. `LANGUAGES` is sorted afterwards by the attribute's order.

| Name in the code | Made from | Used by |
|---|---|---|
| `LANGUAGES` | `data-languages` and what was built in (`V32IDE_HAS`, written by `tools/ide.py`) | `barred()`, `beginnings()`, the build request (`only:`) |
| `may` | `data-actions` | hides buttons at start; `showFile()` for rename and delete; the drop handler for import |
| `shown` | `data-options` | the Options dialog |
| `FIXED`, `DEFAULTS` | the two JSON attributes, through `settings()` | `chosen()`, `create()` |
| `EDITORS` | `data-editors` | `studioOf()` |
| `LOCKED`, `locked()` | `data-readonly`, each pattern made into a regular expression | the editor, the buttons, `addFile()`, `studioOf()` |

Fixed and default values meet the stored ones in two short places:

```js
const chosen = () => ({ ...about.options, ...FIXED, typed: !('optimize' in FIXED) });
```

```js
  await kept.keep(free, { breaks: {}, ...more, options: { ...DEFAULTS, ...more.options } });
```

`{ ...a, ...b }` is a new object with the members of `a`, then those of `b` over them. `typed` says whether a level typed among a compiler's options counts. `chosen()` is what the builder gets, so `build.js` knows nothing of pages. It adds the last layer:

```js
  const options = { ...chosen, stock: chosen.stock ?? forStock(files), v32c: chosen.v32c ?? forV32c(files) };
```

(`??` takes the right side when the left is missing.) `beginnings()` makes the list of **New**: the built-in templates of the page's languages in the languages' order, or what `data-templates` names, keeping every `.zip`
and the built-in ones that survive that filter.

### Adding an option of your own

Suppose a course wants a tick **Warnings are errors** that a page can fix. There is no attribute to add: an option with a name can at once be used in `data-options`, `data-defaults` and `data-fixed`. In a copy of the tree,
four changes in `ide/ide.js` and one in `ide/build.js`:

1. Give it a name, in the list of `ide.js`:

   ```js
   const OPTIONS = ['name', 'delete', 'stock', 'hosted', 'v32c', 'werror', 'optimize', ...
   ```

2. Draw it, in the `on('options', ...)` handler, after the `hosted` tick: `+ tick('werror', o.werror, tr('Warnings are errors'))`.
3. Store it, in the same handler: add `'werror'` to the list `['stock', 'hosted', 'v32c']` of the loop that saves the ticks. The loop keeps a box only if it differs from what the project's files call for, which for a new name is unticked.
4. Use it, in the C branch of `build()` in `build.js`, among the arguments of `v32cc`:

   ```js
   ...(options.werror ? ['-Werror'] : []),
   ```

5. `make ide` again. The new text has no translation yet, so `make langcheck` reports it ([chapter 18](18-translating.md)).

With `data-languages="c" data-options="werror" data-fixed='{"werror":true}'` the dialog shows the tick, set and greyed, and a program with an unused variable gives:

```text
v32cc -Werror -g -Wall main.c -o obj/hello.asm --rom-xml obj/hello.xml --rom-xml-ext --no-build-scripts
main.c:3:9: error: unused variable 'unused' [-Werror=unused-variable]
v32cc: error: parser finished with errors
```

As written it covers C only; C++, C# and BASIC reach `v32cc` through the other branches of `build()`.

A new attribute that is not a build option follows the pattern of `EDITORS`: read `set.yourName` at the top, and test it where the thing happens.

## Try it

1. Make a page with `data-languages="c,asm"`, open it in a new folder, and press **+**: `x.lua` is refused with a sentence that names the page's languages.
2. On the same page try `data-features="-panel"`. **Open** appears in the emulator's part. Add `-open,-reload` to the value.
3. Set `data-fixed='{"cc":"-Wextra",}'` (note the comma). The page opens with a dialog that names the attribute and the error, and nothing is fixed.
4. Give a page `data-readonly="main.c"` and try **+** `notes.txt`, then typing into `main.c`. Then create a new project from a beginning: its `main.c` is locked too.
5. With no `optimize` chosen, type `-O2` among the v32cc options and **Build**: the output shows `v32opt -O2`. Now add `data-fixed='{"optimize":""}'`, reload and build again: the line is gone.

Previous: [Tile maps and Tiled](20-tile-maps.md) · Up: [Contents](README.md)
