# Changes

## 20270101-release
- Release workflow: the release no longer waits for the macOS packages; a job `macos-upload` adds them when GitHub had a Mac. When something else fails, the
  release is still made, as a draft whose text says what is missing.
- Release workflow: a push that changes the workflow while a release is being built no longer makes its last step fail (403).
- Release workflow: the Haiku zip is made on R1/beta6. Haiku took the packages of R1/beta5 off its servers, so nothing could be installed there any more.

## 20261229-dev
- **Debug panel: a fifth page, Devices** (`5`, or `Ctrl+Alt+5` with a v32kbd): what is on each gamepad port, a gamepad with what plays it
  (the keyboard, a controller's name) and its buttons held lit, a v32kbd, a v32mouse, or nothing. README, "Debug panel".
- **IDE: `.vmap` files**, the layers that `tiled2vircon` writes. Every language takes one in its tile map line, with its size: `#tilemap GROUND "ground.vmap" 40 23` (with v32cc, v32as, v32c++, v32csharp, V32BASIC and v32lua of
  20261229-dev). A `.vmap` of the project opens in the tile map editor: the width comes from the program's line, or from the `.tmx` with that layer, and can be chosen; the picture is kept with the project; the line in the panel
  has the size; painting writes the numbers back. One with numbers that are no tiles (-1) opens in the viewer. docs/IDE.md, "Maps that are already converted"; tutorial 20.
- **Fix (IDE): a C file that did not compile was left out of a C++ program without an error.** The build went on, and the file's errors were shown as warnings, or not at all if the compiler gave no line. Now the build stops, with the errors of all such
  files, whether something calls them or not. A `.c` file with a `main()` of its own still stays out. The same if the C files cannot be put into their library.
- **IDE: the version is on the screen**, below the files. A click lists the versions of the tools in it (v32sim, v32cc, v32as, v32c++, v32csharp, V32BASIC, v32lua, v32opt, v32pack, SDL3...), to look at or to copy, and says when `embed.js` is of
  another version. `about` in `data-actions` for pages that do not want it. `tools/versions.py` reads them from the projects' headers.
- **IDE: compressed cartridges.** Options, *Advanced*: lossless, QOA or Ogg Vorbis, with their settings; **Get .v32z** saves the cartridge that v32pack makes, and Run can play that one. `make ide PACK=` leaves v32pack out, `VORBIS=` libvorbis (Emscripten
  fetches it the first time). `pack` in `data-options`, `data-defaults` and `data-fixed`. docs/IDE.md.
- **Play screen: a small plus at the V32 logo** when the page's cartridge is a compressed one.
- **Releases also for OpenBSD on arm64 and for Haiku** (optional builds, both new and not tried yet). For a Raspberry Pi there were linux-arm64 (64-bit) and linux-armv7-rpi (32-bit) already; the release text says so more plainly.
- **`make dist-all`**: every package that this computer can make, in one go: the web pages with the IDE, on a Mac those for macOS (both kinds), and with Zig those for Windows and Linux. What fails is listed at the end, and the rest is made all the same. `TARGETS=` for some of
  them. `make release-build TARGET=linux-armv7-rpi` is new too: the 32-bit Raspberry Pi, with Zig.
- **`make archive` keeps the packages**: those of this version in `build/dist` go beside the archive before `build/` is deleted, and a web package is made of pages that are in none yet. An older package for the same system goes. docs/BUILD.md.
- **Gamepad on touch screens laid out anew**, Start in the middle, and its ⇄ button rearranges it: directions as a cross or like the keys W A S D; L and R one on each side, both with the directions, or both with X Y A B; these as a diamond or as a square like the keys. The choice is kept. Without one it follows the screen: on a phone L and R are on each side, on a tablet with the directions, and a phone on its side gets the low forms. It goes away at the first key of a real keyboard (a browser does not tell sooner that there is one), and comes back when the picture is touched.
- **`release-builds.yml` builds from the tools' `main` branches** unless told otherwise; it took `dev`, which is older by now. Tutorial 19.
- Fix: a broken link in tutorial 20 (French), which stopped `make langcheck`.
- Tests: `tests/pack_page.py` is new; `tests/ide_paths.js`, `tests/tiles_page.py`, `tests/bytes_page.py`.

## 20261228-dev
- **IDE: projects on the web server**, an option: `data-server="/~{user}/cgi-bin/v32store.cgi"` in a page (or `make ide SERVER=...`), and `v32store` on the server (`make store`, `server/v32store.c`).
  Each student's projects are folders of their own account, written as that student: Apache with suEXEC, or OpenBSD's httpd with a slowcgi for each (`server/openbsd.sh`). A course can have its own folder (`data-server-folder`), also a nested one, `2027/cs1320`.
  Without the attribute everything is as before. docs/STORE.md. New test: `tests/store_apache.py`.
- **Fix (IDE, also `v32emu --ide`): text could be lost while the page asked "Keep what is here?"** about a file changed in two places: a change on the disk in that time replaced what had been typed. Saves also wait for each other now.
- **Fix (desktop): the debug panel's pages could not be reached with a v32kbd in use.** Ctrl+Alt+1 to 4 changed the window's size instead. While the panel is open they are its
  pages now; Ctrl+Alt+5 to 9, and all of them with the panel closed, are sizes as before. Test in `tests/menu/menu.py`.

## 20261227-dev
- **Pages can offer the game as a download**: `data-download="FILE or address"`, `v32page.py --download`. A page may play a compressed cartridge and hand out the ordinary
  one. Without a value the page makes the ordinary cartridge from the one it plays. Without the attribute there is no button, as before. docs/WEB.md, "Compressed cartridges, and downloads".
- **IDE: a memory card in the project.** With a `.memc` file there every Run, also in the window, starts with a copy of it. "Card to project" below the picture puts the
  card there as the program has left it. The card that the browser keeps is not touched. docs/IDE.md. `.memc` files in folders are part of the project now.
- Compressed cartridges may be called `.v32z` or `.z32`: the desktop's file list and the page's Reload know them. They were always recognized by content.
- Compressed cartridges with a table of blocks (v32sim 20261227-dev) work: lossless ones no longer pause when a program goes far into a long sound.
- New test: `tests/download_page.py`; `tests/local_page.py` has the card in the window.
- Release check, no change to the programs: `make test` with the oracle (smoke, 28 CPU cases, 3 GPU seeds, 8 trace cases) passes.
  The note of 20261224-dev about `actions/checkout@v6` says the repository *had* SHA-256 ids, ahead of its move to SHA-1.
- Docs: the C# translator is v32csharp now (it was v32cs): `make ide V32CSHARP=../v32csharp`, and the README, docs/ and the
  tutorial in all three languages say v32csharp.

## 20261226-dev
- **Compressed cartridges, a trial** (with v32sim 20261226-dev, which has the tool `v32pack` and `docs/PACKED-ROM.md`): v32emu, its page and the IDE take them like any other. With Vorbis music V32Racer is 23.6 MB instead of 271, ARCAVITA 19.6 instead of 240, and the page starts them after seconds. The player grows by about 43 KB (gzip). Long sounds are expanded as they are played: no pause, and V32Racer takes 90 MB of memory instead of 528.
- **Ctrl+R restarts**, like F2, on the desktop and in the page (when the picture has the keyboard; the browser does not load the page again then). With a v32kbd in use Ctrl+Alt+R.
- **Load page: averages and peaks begin at the program's first WAIT.** What a program does before that runs at 100 % for as long as it takes, so that the CPU's peak was always 100 %. Those frames are counted in a line of their own, "start-up frames". R measures anew at once, as before.
- **IDE: the viewer shows a compressed `.v32` as the cartridge it was made from**; what the file takes is in the file name's tooltip. New test: `tests/packed_page.py`.
- **IDE: what a build makes can be shown** (Options, off by default): the assembly, the binary, converted pictures and sounds, tile map layers, the ROM definition and the cartridge, in a group of their own below the files. Also what a failed build made before it failed.
- **IDE: a viewer for `.v32`, `.vbin`, `.vtex`, `.vsnd` and `.vmap`**, after the tools `v32ls` and `v32cat`: the sections, every header field, words or bytes in colors, instructions with names and source lines; offsets from the start of the file, of the section, or as in the console's
  memory. `ide/bytes.js`; left out by `WITHOUT=bytes`. `data-options`, `data-defaults` and `data-fixed` know it as `products`. New test: `tests/bytes_page.py`.
- **`make archive` and `make clean` remove the older archives**: `../v32emu-project-` with eight digits. Others stay.
- **Windows: `make CC=gcc` links with MSYS2's own SDL3 package** (`mingw-w64-ucrt-x86_64-sdl3`); it stopped at undefined references such as `CoCreateInstance`, and needed `PCSTATIC=--static`. CMake takes the static SDL3 there too, so that `v32emu.exe` needs no `SDL3.dll`.
- **Accented letters in the menu and the debug panel** no longer turn into gray blocks with SDL 3.4.0 to 3.4.20, which many systems' packages are: v32emu draws them itself (`host/text.c`). The cause is a mistake in SDL's own font, corrected in 3.4.22.
- **`make release-build TARGET=windows-x86_64`** (`windows-arm64`, `linux-x86_64`, `linux-arm64`, several, or `all`) makes the packages of other systems on this one, a Mac for instance, with `zig cc`. New: `tools/cross.sh`, `tools/zig-tools.sh`, `tools/linux-headers.py`; docs/BUILD.md and chapter 2 of the tutorial.
- **What it was made of**: `--version` and Options in the menu also name v32sim, SDL3 and the compiler, Options the drivers that SDL uses as well.
- **IDE: C beside C++, objects and libraries.** `.c` files in a C++ project are compiled by v32cc and linked in; `.v32o` and `.v32a` files of v32cc, and `--mklib` libraries of v32c++ and v32c, work as on the command line. Libraries of C++ classes need v32cxx 20261226-dev.
  Fixed on the way: headers of a C++ project that v32cc has to read again were not found. New test: `tests/ide_libs.js`.
- **IDE: Run in window takes the editor's breakpoints along.** The debugger is then on from the first frame.
- IDE: a MIDI file that joins the songs of a `.tone` file is called as the file is, not `main2`. In a file of its own it is still `main`.
- **`pages.yml` failed when only some of the tools' `main` branches were current**: `tools/fetch.sh -b auto` decides for each tool by itself now, by the version on its `main`. The workflows also build v32as with `READLINE=0`; the 20261207 release believed that readline was there.
- `tests/tiles_page.py` no longer fails now and then (it asked twice where the program had stopped).
- **IDE: v32opt for assembly projects too**, if a level is chosen in Options: after v32as's preprocessor, with breakpoints and lines of the files as they are written. New test: `tests/ide_asm_opt.js`.
- **IDE: a MIDI file's tempo changes are kept**, as `t` commands (v32lua 20261226-dev's importer; before, the first tempo was used throughout).

## 20261225-dev, seventh build
- **IDE: Projects…** lists all projects and deletes the ticked ones together; it knows which came from the tutorials, and which of those were changed. Folders on the disk only leave the list.
- IDE: the **+** of a group offers only its own kinds of file; the one beside Files still has them all.
- **IDE: `.vtex` and `.vsnd` files** open in the texture and the sound editor, and are saved as what they are. They go into the cartridge byte for byte, as before.

## 20261225-dev, sixth build
- **IDE: + lists the kinds of file**: the page's languages, a C header, a picture, a tile map, music, a recording, a text, and "Other". It offers a free name in the folder where the project has such files. A typed name works as before.
- **IDE: a MIDI file no longer needs a `.tone` file first**: "Music from a MIDI file" under +, or a `.mid` dropped on the page or chosen with Import. It gets a `.tone` file of its own or joins one that is there.
- **IDE: the files are in groups**: Program, Graphics, Sound, Data, Project files. The first three are there in an empty project too, each with its own +. Groups fold.
- Tutorial: a project from nothing with a picture and a MIDI file, and `v32emu --ide` step by step (chapter 10); the build with CMake (chapter 2); `make release-build` (chapter 19). New test: `tests/files_page.py`.

## 20261225-dev, fifth build
- **Ctrl+1, Ctrl+2, Ctrl+3 (to 9)** set the size of the window, **Ctrl+F** is full screen and back to the size before, as in the stock emulator (Ctrl+Alt with a v32kbd in use).
- **`make ide` builds v32as and v32cc itself** if they stand beside this folder. `BUILD_TOOLS=` : not.
- **CMake**: `CMakeLists.txt` builds, tests, installs and uninstalls the two programs; the targets web, ide, sdl3-web and release-build call the Makefile.
- **`make release-build`** makes this system's release package from start to end, with the script that the release workflow runs too; **`make release-upload`** adds it to the release on GitHub, with its checksum. New: `tools/release-build.sh`, `tools/release-upload.sh`, `tools/sdl3-fetch.sh`.
- Workflows: macOS has its own, `ci-macos.yml`, and in a release its packages are optional (`with_macos`). A queue without Macs no longer cancels the rest. CI also builds with CMake.
- Fixed: `v32emu-headless --version` showed v32sim's version, which would have stopped a release.

## 20261225-dev, fourth build
- **`make sdl3-web`** fetches SDL3 and compiles it for WebAssembly, once, into `~/sdl3-web`; `make web` and `make ide` look there when `SDL3_WEB` is not given, and say what to do if it is not there (before: a linker error about `/lib/libSDL3.a`).
- The other tools' trees are found as `../NAME.git` too, not only as `../NAME`.
- No warnings about unused variables in the web build with newer Emscriptens.

## 20261225-dev, third build
- **The IDE from the desktop program: `v32emu --ide [FOLDER...]`**, or "The IDE, in the browser" in the menu. v32emu serves it to your own browser, without a network. Every project is a folder on the disk, in Firefox and Safari too; what git or another
  editor changes is seen at once, and a file changed in both places is asked about. **Run in window** (Ctrl+Shift+Enter) starts the cartridge in v32emu's own window, with its controllers, memory cards and debugger.
  Only this computer reaches it, with a key that is another one each time; a page gets to the folders in its list and nothing else. New: `host/serve.c`, `ide/local.js`, `tests/local_page.py`; `--no-browser`, `--ide-port=N`, `--ide-files=DIR`;
  the setting `ide.projects=`. docs/IDE.md, "On your own computer".
- `make install`, `make sysinstall` and `make dist` take the IDE and the tutorials along when `make web ide` has made them (`WEBFILES=DIR`: from elsewhere); `release-builds.yml` puts them into each system's package.

## 20261225-dev, second build
- **IDE: Import MIDI no longer loses instruments** (v32lua's new importer). Every MIDI channel has its own instrument and a channel of its own while there are enough; a tune that a file holds twice is imported once; channel volumes, the pedal and programs set in
  another track are read. The editor says when a file has more notes at once than a song can play. Tests in `tests/tone_page.py`. Needs v32lua 20261225-dev with this change.

## 20261225-dev
- **The Play screen shows what is about to start**: a V32 logo, the cartridge's title (or `data-title`), v32emu's version in the corner, and with `data-picture="FILE"` a picture of the game, faded behind them. A picture that is missing leaves the
  background plain. `v32page.py --picture FILE` puts one into its page. Pages without `data-play` are as before. Tests in `tests/page.py`.

## 20261224-dev, seventh build
- **`pages.yml` finds the branch of the tools itself**: `main`, or `dev` as long as v32sim's `main` has no `core/`. A push to `main` failed until then.
- The workflows use `actions/checkout@v6`: this repository had SHA-256 commit ids then, which v4 cannot check out (v6 checks out SHA-1 repositories too).
- `tools/fetch.sh -b auto` finds the branch in the same way; `ci.yml` uses it on `main`.
- `pages.yml` and `release-builds.yml` build v32as without readline, which the runners do not have.
- IDE: "Load them from GitHub" takes the tutorials from v32ref's `main`, and from `dev` as long as `main` has no `library.json`.
- IDE, with the tools of this build: v32cs has `GetLength()`, `GetUpperBound()` and `HasFlag()`; v32c++ evaluates `end()` of a range-based `for` once. v32ref has a tutorial series for C#, which opens beside a C# project: 425 examples in all.

## 20261224-dev, sixth build
- **A Windows program**: `make CC=gcc` in MSYS2's UCRT64, or `make CC=x86_64-w64-mingw32-gcc SDL3=PREFIX` from another system, gives `v32emu.exe` and `v32emu-headless.exe` with an icon, version information and a manifest (UTF-8 paths), and with SDL3 inside, so no DLLs go along. It looks for
  the BIOS also in `../Emulator/Bios/`, which is right for the folder where Vircon32's tools are. The same screenshots, sound, RAM and memory cards as on Linux, under Wine; not yet run on Windows itself. Needs v32sim 20261224-dev as of this build.
- **Releases**: `.github/workflows/release-builds.yml` makes packages for Windows, macOS, Linux and OpenBSD, and one with the web pages, the IDE and the tutorials; `ci.yml` tries each push. `make dist` and `make dist-web` make the same packages by hand, `tools/sdl3-native.sh` an SDL3 to put inside,
  `tools/fetch.sh` clones what v32emu is built from.
- **`make test` works without anything else**: `tests/smoke.sh` plays a cartridge of its own and compares pictures, sound, RAM, memory card and load with what they should be. `make test ORACLE=DIR` runs everything, as before. `tests/start.sh`: does the window program start.
- **IDE: the tutorials of v32ref beside the program** (Tutorials, or F1 on a word), in three languages, with their 377 examples as projects. `make ide V32REF=../v32ref`; `data-library`, `data-read`, `data-open`; `#read=` and `#open=` in the address. A course's own Markdown pages can be shown the same way.
  `ide/reader.js`, `ide/markdown.js`.
- **IDE: vi keys** (Options), with `:w`, `:make`, `:run`, `:e`, `:cn` and `:cp`. `ide/vi.mjs`, from @replit/codemirror-vim.
- **`make ide` says what each part of `ide.js` weighs, and leaves out what you name**: `WITHOUT="tone wave vi es fr"` beside `LANGS=` and `V32OPT=`; `CONF=FILE` keeps such choices, `IDEOUT=DIR` puts each IDE into its own folder (`conf/example.mk`).
- **Smaller**: the StubBios is compressed in `embed.js` (3.5 to 2.7 MB), and the sound module is in `ide.js` once, not twice. `v32ide.html` is 6.8 MB instead of 7.6, with the new parts.
- **IDE: a project can say which file is its program** (`main` among its options), for several `.asm` files, for instance.
- **Pages for GitHub**: `.github/workflows/pages.yml` publishes the emulator and the IDE with GitHub Pages; v32ref's workflow makes a page for each of its series that uses them.

## 20261224-dev, fifth build
- **IDE: the panes can be resized.** Drag the borders between the files, the editor, the output and the emulator, and in the texture, tile map and music editors the one between the work and its tools. A double-click gives the usual size
  back, the arrow keys work too, and the browser remembers it. `ide/panes.js`, `tests/panes_page.py`.
- **Tile map editor: the tiles use the whole width** when they are below the map (they stayed 236 pixels wide), and more of them show when their pane is larger. The map is fitted again when its room changes, unless it was zoomed or moved.
- **Turbo**: `--turbo`, or the menu's Options: up to 500000 cycles a frame instead of 250000. Percentages still mean a real console, so above 100 % a program needs turbo. Not kept for the next time. Also for `v32emu-headless`, and
  `data-turbo` for a page. Needs v32sim 20261224-dev with `v32_set_frame_cycles()`.
- **BIOSes of your own go into `~/.local/v32emu/bios/`** (no longer directly into `~/.local/v32emu/`). Options, BIOS lists every `.v32` there; one of another name than `StandardBios.v32` is only used by itself if no other BIOS is found.
- **`--version`**, for `v32emu` and `v32emu-headless`.

## 20261224-dev, fourth build
- **The sound no longer breaks up now and then.** The clocks of the screen and the sound card differ a little; the difference was made up with 33 ms of silence or by leaving out a frame. Now the sound is played a trifle faster or slower
  instead, more of it is kept waiting, and a short stall of the computer is made up for. On the desktop and in the page.
- **CPU and GPU load over the picture**, in the corner you choose in the menu's Options; F3 switches it on and off (desktop only), with the highest since the cartridge started. The frame rate and interruptions of the sound show there when there is something to show.
- The Load page of the debug panel shows how much sound waits and counts its gaps.

## 20261224-dev, third build
- **A controller keeps its gamepad.** The menu, Controls, gives each connected controller a gamepad (or none); it is remembered by the controller's serial number, or its kind. One that is unplugged or goes to sleep has the same gamepad when
  it comes back. The keyboard can play no gamepad at all.
- **The BIOS is a setting**: `bios=` in `~/.local/v32emu/settings`, written at the first start with the one that was found. Options, BIOS shows the file, lists those that were found and opens others; the console starts again with it and the
  same cartridge. If the new one does not load, the old one stays.
- **The settings file explains itself** and may be written by hand: comments stay. `PREFIX/Vircon32/v32tools/v32emu/settings`, if there is one, holds settings for everyone on the computer.
- `~/.local/v32emu/gamecontrollerdb.txt`: controllers that SDL does not know.
- The documents name the folder of the cards in full, `~/.local/v32emu/cards/`: it is the only one, whatever folder v32emu is started in.
- IDE, with v32cc and v32cs of this day: `MemoryCard.Error()` in C#, saves that are read back, and words of -1 in files (`fwrite`, `fread`).
- `tests/menu/menu.py` tries controllers too, with `make pads`.

## 20261224-dev, second build
- **IDE: a tile map editor** for Tiled's `.tmx` files: brushes of one or many tiles, fill, rectangles, layers, undo. It writes the line that brings a layer into the program, in the project's language; the compilers and the
  assembler read `.tmx` themselves now (`#tilemap` and its likes; v32cc, v32as, v32lua, v32cs, v32c++ and V32BASIC 20261224). A new C template has a map to walk on.
- **IDE: v32opt**, in WebAssembly: a level in Options, and `-O2` typed for a compiler means the same. Breakpoints hold in the optimized program.
- **IDE: a page can decide what it offers**: languages, templates (also its own, as `.zip`), buttons, editors, the options shown, set beforehand or fixed, files that cannot be changed. `make ide LANGS="c asm"` builds a smaller IDE.
- IDE: **pictures and sounds with the same name in several folders**: C# projects with them did not build. A ROM definition that fits several files gives a warning that names them, and the conversion lines of a build
  file are understood whatever stands for the converter (`"$TEXCONV" a/ball.png -o ...`).
- **A menu in the desktop program**: Esc (it quit before), Ctrl+Esc, or Back on a controller. Cartridges and those played last, memory cards, nine save states, controls with keys of your own, picture and sound, options.
- **`make install`, `make sysinstall`** and their opposites. The BIOS is also found in `/usr/local/Vircon32/Emulator/Bios/`, and an installed StubBios fills in when there is none.
- **Your files are in `~/.local/v32emu/`** now: cards in `cards/`, traces, pictures, states and settings. Cards from the old place are copied when needed.
- **Memory cards can be changed while a game runs** (in the menu), as the console allows. Two games with the same file name no longer share a card; a file that is no card, or an empty one, no longer throws the cartridge out.
- `docs/BUILD.md`: every component and library, its version and license, and what needs it.
- IDE: layers with the same name in several `.tmx` files are kept apart (`obj/MAP/LAYER.vmap`), and `tiled2vircon ... -o FOLDER` lines of a build file are followed. XML and Base64 layers are read too, not only CSV.
- The machine-code example (`tutorial/examples/hex`) stays a patch, not applied.

## 20261224-dev, first build
- **Spanish and French**: the pages, the IDE with its editors and templates, and the desktop program (`--lang`, `$V32EMU_LANG`, `data-lang`, a menu in the page). The texts are in `lang/` and
  `host/lang.c`; `make langcheck` finds what is missing.
- **A tutorial** in `tutorial/`: 19 chapters, with a small translator that is added to the IDE (`examples/v32pic`) and `v32as --hex` machine code as a language of the IDE (`examples/hex`), both as patches.
- README and `docs/` in Spanish and French.
- `embed.js` and `ide.js` are written in ASCII, so a page without a charset shows them correctly.
- `-M FILE` makes the card if it is not there (the window stayed black). `v32emu-headless --exit-status` gives 3 after a hardware error (it gave 0). `make test` gives the debugger test `V32SIM_BUILT`.
- **Pages: a tab no longer deletes the memory cards and disks that another tab of the same folder has saved.**
- IDE: the language that generated code and the Options dialog go by is the one that is built (`main.c` beside `helper.cpp`, a `.tic` cartridge); a note says which `.cpp` files a C project leaves out.

## 20261223-dev, seventh build
- **IDE: C++ and BASIC**, with v32c++ and V32BASIC in WebAssembly: errors, breakpoints, completion, a template each, regions and loop code in the project's language. C through v32c, too.
- IDE: **Open folder reads files of every kind** (`one.lev`), not only the kinds it knows: levels and other data that a program embeds were missing. Files that are text open in the editor.
- IDE: Options shows what the project's language has; `-I` folders of the build file are used.
- IDE: **projects whose pictures and sounds are converted to other names build** (`assets\graphics\kenney\all.png` to `obj\kenney_all.vtex`): the conversion lines of Make.bat, Make.sh or a Makefile are read.
- IDE: a project whose build file calls the stock `compile` is compiled in the stock dialect unless Options says otherwise.
- The v32io keyboard demo is on gamepad 3 now (v32io 20261223), like everything else.

## 20261223-dev, sixth build
- **IDE: C#**, with v32cs in WebAssembly: errors, breakpoints, completion from its library, a template.
- **IDE: a music editor** for `.tone` files (V32SYNTH) with a piano roll, MML, instruments, MIDI import; **a sound editor** for recordings.
- **IDE: sound files are read the same way in every browser**: ADPCM and 64-bit float WAV, which browsers refuse, AIFF, MP3, Ogg Vorbis, FLAC, other sample rates. A wrong length in the header of an ADPCM
  file does not cut it short. Rarer kinds, and pictures other than PNG, go through MEDIAtoVIRCON (`media.js`, optional).
- IDE: messages say what is wrong with a file that cannot be read (empty, Git LFS, Windows Media...).
- IDE: **Import folder** in Firefox and Safari, which cannot work in a folder; a folder can be dropped on the page in every browser.
- Fix: C programs with `#tone`, or with `--hosted --long-long=64`, did not build in the IDE.
- Tests: the IDE in Firefox (`tests/ide_firefox.py`).

## 20261223-dev, fifth build
- **No more black screen while a cartridge loads.** It loads beside the emulator, the BIOS runs meanwhile, and the page shows how much has come. RAM, pictures
  and sound are the same as with a cartridge that was in from the start (`v32emu-headless --late-cart`).
- **Sound**: a click or key anywhere in the page starts it, a note says when the browser is holding it back, and `data-play` (`v32page.py --play`) puts a Play button first.
- **IDE: Lua**, with v32lua in WebAssembly: errors at their lines, breakpoints, completion from v32lua's own reference, PICO-8 and TIC-80 cartridges.
- **IDE: a texture editor**, with regions, hotspots, tiles and an animation preview; it writes the code that defines the regions, in C, Lua or assembly.
- IDE: **Wide**, for more room.
- Needs v32sim's fifth build of this date, and v32lua 20261223-dev for right line numbers with `--#include`.

## 20261223-dev, fourth build
- **The IDE**, first version, in the browser: `make ide`, `docs/IDE.md`. An editor for C and assembly, v32cc and v32as compiled to WebAssembly,
  textures, sounds and maps, breakpoints in the editor, projects in the browser or in a folder on disk, pages for assignments.
- `window.v32emu`: what a page needs to load cartridges and drive the debugger.
- A picture shown smaller than 640 x 360 is scaled smoothly; whole lines of pixels were left out.
- The frame rate no longer starts with a wrong figure.
- The default gamepads of v32kbd and v32mouse come from v32sim (needs its fourth build of this date).

## 20261223-dev, third build
- **v32io**: `--v32kbd`, `--v32mouse` (Ctrl+Alt+K, Ctrl+Alt+M): this computer's keyboard and mouse for programs that use `keyboard.h`
  and `mouse.h`, with the DesktopEmulator patch's rules for keyboard layouts and pointer steps.
- **v32dev**: `--v32dev-host=N=SPEC` and `V32DEV_SERVER`/`V32DEV_CHn`: storage and serial devices on any memory card.
- **The debugger**: v32sim's own (F9, F10; the **Debugger** button; `data-debug`, `v32page.py --debug`), with breakpoints, watchpoints,
  source-level steps, save states and the rest. `v32emu-headless --debug=COMMANDS`.
- v32kbd goes to gamepad 3 and v32mouse to gamepad 4 unless told otherwise.
- Web: a **Devices** button; disks kept in the browser, a terminal below the picture; `data-keyboard`, `data-mouse`, `data-dev-N`;
  `v32page.py --keyboard --mouse --dev`.
- `v32emu-headless`: the same options, `--v32io=SCRIPT`, `--frame-us=N`, `--exit-status`.
- Tests: `tests/v32io.sh` (the v32io project's own cartridges and vectors), `tests/debug.sh`, `tests/page.py` (the web page, in Chromium).
- Needs the v32sim of this date's third build (`devices/`, `libv32debug.a`).

## 20261223-dev, second build
- The console is v32sim's `core/` now (`libv32core.a`); the copies here are gone. Textures take 4 bytes a pixel instead of 16 or 24.
- V32TRACE: `--v32trace`, F7, F8, and in the browser.
- `--fixed-rng` (F6), `--host-math`, `--features`.
- Debug panel: averages, 95th percentiles and peaks.
- Web: `embed.js` for pages anywhere, with their own cartridge and choice of features; Reload; `tools/v32page.py`; `docs/WEB.md`.

## 20261223-dev
First version: phases 0 and 1 of the v32core plan.
- `core/`: v32sim's hardware sources, unchanged, as a library (`v32core.h`), with an interpreter that runs a frame at a time.
- Its own math functions, so that native, WebAssembly and ARM builds give the same bits. With each C library's own, the last bit
  of SIN, ACOS, ATAN2 and of rotated drawing differed.
- `core/gpu_fb.c`: paints v32sim's queue of draws four pixels at a time: 2.5 to 3.5 times as fast natively, same pictures.
- `host/`: the SDL3 window, sound, keyboard and controllers; the debug panel; `v32emu-headless`, with v32sim's test options.
- `web/`: the browser page, also as one file.
- `tests/`: comparison with v32sim and the stock ConsoleLogic.
