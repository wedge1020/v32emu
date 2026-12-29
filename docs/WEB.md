**English** | [Español](WEB.es.md) | [Français](WEB.fr.md)

# v32emu in web pages

`make web` puts these in `build/web/`:

| file | what |
|---|---|
| `embed.js` | everything: emulator, page controls, StubBios. Any page can load it, from any server |
| `index.html` | the plain emulator page: put it beside `embed.js` |
| `v32emu.html` | the same page with `embed.js` inside: one file, also works from disk |
| `ide.html`, `ide.js`, `v32ide.html` | the IDE, if `make ide` was run: see [IDE.md](IDE.md) |

A web server only has to hand out files. Nothing runs on it, and it needs no special headers.

## One emulator, many pages

Put `embed.js` in one place on the server. A page elsewhere, in a student's own folder for instance, is then this small:

```html
<!DOCTYPE html>
<meta charset="utf-8">
<title>Project 3</title>
<div data-v32emu data-cart="game.v32" data-features="reload,restart,panel,fullscreen,sound,status"></div>
<script src="/v32emu/embed.js"></script>
```

`game.v32` is looked up beside **that page**, not beside `embed.js`. When `embed.js` is updated, every page has the new
emulator the next time it is opened. **Reload** reads the cartridge again, so after `make` one click shows the new build.

`tools/v32page.py` writes such pages (it needs only python3):

```
v32page.py game.v32 --server /v32emu                        # game.html: small, uses the server's emulator
v32page.py game.v32 --server https://HOST/v32emu --js       # the same for a page opened from disk (see below)
v32page.py game.v32                                         # game.html with everything inside, for handing out
v32page.py game.v32 --features restart,fullscreen,sound     # ... with only these controls
```

### Pages opened from disk
A page opened as `file://` can use a server's `embed.js`, but browsers do not let it read the files beside it. Three ways
round that:

- `--js` puts the cartridge into `game.v32.js`, which such a page can load. Run it again after each build (a line in the
  Makefile does it).
- A page without `data-cart`: the student opens the cartridge with the button. In Chrome and Edge the page keeps hold of
  the file, and Reload reads the new build. Firefox and Safari need it opened again.
- The student's web folder instead of the disk, where everything just works.

## What a page can set

Attributes of the `data-v32emu` element:

| attribute | |
|---|---|
| `data-cart="FILE"` | the cartridge to run. The page then opens no others, unless `open` is among the features |
| `data-features="LIST"` | only these; or `-panel,-trace`: all but these |
| `data-bios="FILE"` | a BIOS other than StubBios |
| `data-card="FILE"` | the memory card to start with, the first time |
| `data-fixed-rng[="N"]` | the same random numbers (seed N, else 1) and clock in every run |
| `data-host-math` | float instructions as the visitor's computer does them |
| `data-turbo` | up to 500000 cycles a frame, twice what the console has |
| `data-lang="LL"` | the page's language, `en`, `es` or `fr`, without the menu that lets the visitor choose. Otherwise it is what the visitor chose, or the browser's language |
| `data-whole` | the emulator fills the page and sets its title (`data-title="..."` chooses it) |
| `data-keyboard="N"`, `data-mouse="N"` | the keyboard is a v32kbd, the mouse a v32mouse (v32io), on gamepad N, 1 to 4 (without a number: 3 and 4) |
| `data-dev-0="SPEC"` to `data-dev-3` | what is on that channel of v32dev: see below |
| `data-play[="TEXT"]` | a Play button first (or with another text). Browsers keep a page silent until the visitor has clicked, so this is how the BIOS is heard. Above it are the V32 logo and the cartridge's title (or `data-title`), and in the corner v32emu's version. A compressed cartridge (below) gets a small plus at the logo |
| `data-picture="FILE"` | with `data-play`: a picture of the game, faded behind the button. It fills the screen (16:9 fits exactly); without it, or if it is not there, the background is plain |
| `data-download[="FILE"]` | a **Download** button for the game: that file or address, or without a value the cartridge that the page plays, always as an ordinary `.v32`. Without the attribute there is no button: see below |
| `data-debug="FILES"` | what the debugger reads, beside the page, separated by commas: `game.vbin.debug,game.asm.debug,game.c` |
| `data-storage="NAME"` | where cards and BIOS are kept: pages with the same name share them. Without it, each folder has its own |
| `data-options` | the address may set all of these too: `index.html?cart=game.v32&features=-panel`. Leave it out of pages whose settings should stay as they are |

Features: `open`, `reload`, `restart`, `panel` (debug panel, pause, stepping), `random`, `trace`, `fullscreen`, `sound` (the
Mute button), `card` (save and load it as a file), `status` (frames per second), `debugger`, `devices`
(choosing keyboard, mouse, disks and terminal), `pad` (on-screen gamepad on touch screens;
its ⇄ button rearranges it: directions as a cross or like W A S D, L and R on each side or together left or right, X Y A B as a diamond or a square.
It goes away at the first key of a real keyboard, and comes back when the picture is touched).
Leaving one out takes away its button and its key. The desktop program has the same with `--features=LIST`.

This tidies a page; it is not a lock. Whoever can edit the page, or download the cartridge, can do so.

## While it loads
The cartridge starts to load with the page, beside the emulator. The BIOS does not wait for it: its logo runs meanwhile, and only when it looks for the
cartridge does the console stand still until it is there. The picture shows how much has come. The program cannot tell the difference: its frames,
clock and random numbers are the same as with a cartridge that was in from the start. StubBios, which is what a page has
unless it names another BIOS, shows no logo, so there the wait is at once; `data-bios="StandardBios.v32"` hides about four seconds of it.

**Sound** begins with the visitor's first click or key press in the page (browsers insist, and a controller does not count). Until then a small note says so.

## Disks and terminals (v32dev)
```html
<div data-v32emu data-cart="shell.v32" data-dev-0="storage:root.img" data-dev-1="serial:host"></div>
```

- `storage:FILE[,bytes][,ro][,sector=N]`: the file beside the page is what the disk holds **the first time**. From then on this
  browser has its own copy, with what the program wrote. With `ro` it is read-only, and always the page's current file.
  `storage:NAME,create=SECTORS` starts blank.
- `serial:host`: a terminal below the picture. Lines are sent when Enter is pressed; colors and cursor movement are left out.
- `serial:echo`: the program gets back what it writes.

`tools/v32page.py` has `--keyboard`, `--mouse` and `--dev N=SPEC` for these.

What the page sets stays set. Without these attributes, visitors choose with the **Devices** button (unless `data-features` leaves
`devices` out), and their choice is remembered for each cartridge. A program that takes the keyboard gets every key the browser
does not keep for itself: `Ctrl+W`, `Ctrl+T`, `Ctrl+N` still close and open tabs.

## The debugger
The **Debugger** button (F9) opens v32sim's debugger below the picture. To see source lines and names, a page names the files
with `data-debug`, or the visitor opens them together with the cartridge. `v32page.py --debug` finds them: those of the
cartridge, and the sources, beside it and in `obj/`. The sources can then be read by anyone who has the page.

## Compressed cartridges, and downloads
A page can play a cartridge that v32sim's `v32pack` has compressed (its `docs/PACKED-ROM.md`), which loads far sooner. Only v32sim and v32emu know such files, so offer
visitors the ordinary cartridge to take home. By default a page offers nothing.

```html
<div data-v32emu data-cart="game.v32z" data-download="https://HOST/releases/game.v32"></div>     <!-- a file of your choice -->
<div data-v32emu data-cart="game.v32z" data-download></div>                                      <!-- made from game.v32z in the browser -->
```

- With a file or address, visitors get exactly that. Use this if the music was compressed with `--lossy`, so that they get the original sound.
- Without a value the page expands its own cartridge: nothing more to put on the server, and after lossless compression it is the original, byte for byte. After
  `--lossy` the music in it is the compressed one. It takes the browser as much memory as the whole cartridge for a moment.
- The page's address cannot set it, not even with `data-options`.
- `v32page.py game.v32z --download FILE`, `--download https://...` or `--download cart`. A FILE is not put into the page: hand it out beside it.

Without the button the cartridge is still a file on the server that somebody who looks for it can fetch.

## Memory cards
The card of each cartridge is kept in the visitor's own browser (IndexedDB), not on the server: another computer or browser
starts with a blank one. **Save card** and **Load card** move it as a `.memc` file. Clearing the browser's site data deletes it.

All pages of one server share one IndexedDB as far as the browser is concerned. Each folder has its own part of it, so
`/~ann/` and `/~bob/` do not mix, but a page could read another's on purpose.
