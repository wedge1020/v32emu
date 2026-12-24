**English** | [Español](README.es.md) | [Français](README.fr.md)

# The v32emu tutorial

How to set up, configure, run and change **v32emu**: the emulator in a window, in a web page and without either, and the IDE that runs in the browser, with its compilers, editors and debugger.

It is written for someone who knows the command line, Linux, C, make, assembly and the administration of a server, and who has not done web development. Whatever the browser brings with it is explained the first time it
is needed, next to what it corresponds to on a Unix system.

The console itself, its CPU, GPU and sound, is described in [v32ref](https://github.com/wedge1020/v32ref), which also has the tutorials of the compilers and of v32sim, the debugger used here.

## Contents

| | Chapter | What it covers |
|---|---|---|
| | **The program** | |
| 1 | [Introduction](01-introduction.md) | The parts, the repository, which chapters for which purpose, the words used |
| 2 | [Building the desktop program](02-building.md) | Sources, v32sim as a submodule, SDL3, what `make` does |
| 3 | [Using the desktop program](03-using-the-desktop-program.md) | Options, keys, memory cards, devices, the debug panel, traces |
| 4 | [The headless program and the tests](04-headless-and-tests.md) | Scripted input, screenshots, grading by a program, the test suite |
| | **The web, for C programmers** | |
| 5 | [The browser as a platform](05-the-browser-as-a-platform.md) | Pages, events, workers, storage, WebAssembly |
| 6 | [Emscripten, a C compiler for the browser](06-emscripten.md) | Installing, flags, file systems, calling C from JavaScript and back |
| 7 | [Building v32emu for the web](07-building-for-the-web.md) | From the C sources to `embed.js` |
| 8 | [Deploying it on a server](08-deploying.md) | nginx and Apache, pages for cartridges and for a class, `v32page.py` |
| 9 | [Inside the emulator page](09-inside-the-page.md) | `page.js`, the functions of the C side, a page of your own around it |
| | **The IDE** | |
| 10 | [The IDE: building it and working in it](10-the-ide.md) | From an empty project to a cartridge; what decides the language; assignments |
| 11 | [Inside the IDE: tools in a worker](11-inside-the-ide.md) | How command-line compilers run in a page; the builder, step by step |
| 12 | [Inside the IDE: the editor and the projects](12-editor-and-projects.md) | CodeMirror, storage, folders, templates |
| 13 | [The texture editor and pictures](13-textures.md) | Using it, how it is made, PNG to VTEX |
| 14 | [The sound editors and decoders](14-sound.md) | Music as notes, recordings, how sound files are read |
| 15 | [The debugger](15-the-debugger.md) | v32sim's debugger in the window, in the page, in the IDE; debug files |
| | **Changing it** | |
| 16 | [Adding a language](16-adding-a-language.md) | A new translator, from its command line to the template in the IDE |
| 17 | [Machine code in hexadecimal](17-machine-code.md) | `v32as --hex` in class: three configurations and exercises |
| 18 | [Translating the pages and the program](18-translating.md) | Texts, languages, documents |
| 19 | [Keeping it running](19-maintenance.md) | What to rebuild and test after a change, updates, troubleshooting |
| | **Maps and offering the IDE** | |
| 20 | [Tile maps and Tiled](20-tile-maps.md) | The `.tmx` format, the map editor, `#tilemap` in each language |
| 21 | [Deciding what a page offers](21-configuring-the-ide.md) | Languages, buttons, options, locked files: at build time and in the page |

```mermaid
flowchart LR
    c1[1 Introduction] --> c2[2 Building] --> c3[3 Using] --> c4[4 Headless, tests]
    c1 --> c5[5 The browser] --> c6[6 Emscripten] --> c7[7 Building for the web] --> c8[8 Deploying]
    c7 --> c9[9 The page] --> c11
    c8 --> c10[10 The IDE] --> c11[11 The builder] --> c12[12 Editor, projects]
    c12 --> c13[13 Textures] & c14[14 Sound] & c15[15 Debugger]
    c11 --> c16[16 A new language] --> c17[17 Machine code]
    c12 --> c18[18 Translating]
    c12 --> c20[20 Tile maps]
    c10 --> c21[21 What a page offers]
```

**In a hurry:** chapters 7, 8 and 10 put the emulator and the IDE on a server, and chapter 21 decides what its pages offer; chapters 11 and 16 add a language.

## The examples

| | |
|---|---|
| [examples/v32pic/](examples/v32pic/) | a small translator, a program for it, and the patch that adds it to the IDE (chapter 16) |
| [examples/hex/](examples/hex/) | a program in machine code, and the patch that lets the IDE build `.hex` files (chapter 17) |
| [examples/new_language.py](examples/new_language.py) | tries a language that was added: it builds, its errors have lines, breakpoints stop |
| [examples/v32build.js](examples/v32build.js) | the IDE's builder as a command in Node (chapter 11) |

## Conventions

- Commands are for a Unix shell in the folder of v32emu, with the other projects beside it: `../v32sim`, `../v32cc`, `../v32as` and so on, as the Makefile expects them.
- `$ ` begins a command in a block that also shows output. Long output is shortened with `...`.
- The output is real, made on Linux with v32emu `20261224-dev` and Emscripten 4.0.9. What was not tried (other systems, some browsers) says so.
- Files are named with the function to look for, not with line numbers.

Next: [Introduction](01-introduction.md) · Up: [v32emu](../README.md)
