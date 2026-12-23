# v32emu in web pages

`make web` puts these in `build/web/`:

| file | what |
|---|---|
| `embed.js` | everything: emulator, page controls, StubBios. Any page can load it, from any server |
| `index.html` | the plain emulator page: put it beside `embed.js` |
| `v32emu.html` | the same page with `embed.js` inside: one file, also works from disk |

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
| `data-whole` | the emulator fills the page and sets its title (`data-title="..."` chooses it) |
| `data-storage="NAME"` | where cards and BIOS are kept: pages with the same name share them. Without it, each folder has its own |
| `data-options` | the address may set all of these too: `index.html?cart=game.v32&features=-panel`. Leave it out of pages whose settings should stay as they are |

Features: `open`, `reload`, `restart`, `panel` (debug panel, pause, stepping), `random`, `trace`, `fullscreen`, `sound` (the
Mute button), `card` (save and load it as a file), `status` (frames per second), `pad` (on-screen gamepad on touch screens).
Leaving one out takes away its button and its key. The desktop program has the same with `--features=LIST`.

This tidies a page; it is not a lock. Whoever can edit the page, or download the cartridge, can do so.

## Memory cards
The card of each cartridge is kept in the visitor's own browser (IndexedDB), not on the server: another computer or browser
starts with a blank one. **Save card** and **Load card** move it as a `.memc` file. Clearing the browser's site data deletes it.

All pages of one server share one IndexedDB as far as the browser is concerned. Each folder has its own part of it, so
`/~ann/` and `/~bob/` do not mix, but a page could read another's on purpose.
