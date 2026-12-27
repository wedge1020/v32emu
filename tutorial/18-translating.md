**English** | [Español](18-translating.es.md) | [Français](18-translating.fr.md)

# 18. Translating the pages and the program

The pages, the IDE and the desktop program speak English, Spanish and French, and so do the documents. This chapter shows how a text finds its translation at run time, how the tables are checked, how to add a text, and how to add a language, with German as the worked example.

## Contents

- [The idea: English is the key](#the-idea-english-is-the-key)
- [In the browser: lang.js](#in-the-browser-langjs)
  - [The tables](#the-tables)
  - [Which language a visitor gets](#which-language-a-visitor-gets)
  - [When a text is evaluated](#when-a-text-is-evaluated)
  - [Why the scripts are ASCII](#why-the-scripts-are-ascii)
- [In the program: host/lang.c](#in-the-program-hostlangc)
- [What stays English](#what-stays-english)
- [Checking: tools/lang.py](#checking-toolslangpy)
- [Adding a text](#adding-a-text)
- [Adding a language](#adding-a-language)
  - [The pages](#the-pages)
  - [The desktop program](#the-desktop-program)
  - [Plurals](#plurals)
  - [Width and punctuation](#width-and-punctuation)
- [The documents](#the-documents)
- [Try it](#try-it)

## The idea: English is the key

This is the scheme of GNU gettext, without its tools. The source holds the English text, wrapped in a function:

| where | call | table |
|---|---|---|
| `web/page.js` (the emulator page) | `tr('...')`, `many(n, '...', '...')` | `lang/page.es.json`, `lang/page.fr.json` |
| `ide/*.js` | the same | `lang/ide.es.json`, `lang/ide.fr.json` |
| `host/*.c` (desktop program and the emulator inside the page) | `T("...")` | a C array in `host/lang.c` |

The function looks the English text up in the table of the current language. A text that is not there is shown in English, so a missing translation is a blemish, not a failure. There are no message numbers and no separate English file; the price is that changing an English text, even by a comma, orphans its translations until they are renamed too. The checker reports that.

```mermaid
flowchart LR
    json[lang/page.LL.json<br>lang/ide.LL.json] --> py[tools/lang.py js]
    lj[lang/lang.js] --> py
    py --> embed[embed.js]
    py --> ide[ide.js]
    py --> wk[the worker's program]
    c[host/lang.c] --> exe[v32emu]
    c --> embed
```

## In the browser: lang.js

`lang/lang.js` is 25 lines and defines one global object, `V32LANG`.

| member | |
|---|---|
| `tr(text, a, b, ...)` | the translation, with `{0}`, `{1}` replaced by the further arguments |
| `many(n, single, plural)` | picks one of two texts by `n`, then `tr()` with `{0}` = `n` |
| `add(lang, name, table)` | registers a language's name for the menu and merges texts into its table |
| `use(lang)` | sets the current language; anything unknown is English. `fr_CA` counts as `fr` |
| `choose(wanted)` | decides on the language (below) |
| `keep(lang)` | remembers the visitor's choice |
| `options()` | the `<option>` elements of the menu |
| `now()`, `names` | the current language; the names |

```js
const tr = (s, ...v) => ((tables[now] || {})[s] || s).replace(/\{(\d)\}/g, (m, n) => n in v ? v[n] : m);
```

Placeholders are numbered, so a translation may reorder them, which `printf`'s `%s` does not allow. Only the digits 0 to 9 are recognised.

### The tables

A table is a JSON object, English to translation:

```text
{
 "Project": "Proyecto",
 "A new project": "Un proyecto nuevo",
 "New…": "Nuevo…",
 ...
```

The browser never loads these files. At build time `tools/lang.py js page` (from `web/embed.sh`) and `tools/lang.py js ide` (from `tools/ide.py`) print `lang.js` followed by one `V32LANG.add(...)` call for each language, empty rows left out, and the result is pasted into `embed.js`, `ide.js` and the worker's program. A changed `.json` file therefore needs a build; the `Makefile` lists them as prerequisites with `$(wildcard lang/page.*)` and `$(wildcard lang/ide.*)`.

The IDE page holds both scripts, `ide.js` and the `embed.js` it loads. The first line of `lang.js` is `globalThis.V32LANG = globalThis.V32LANG || ...`: the first copy stays, and the second script's `add` calls merge their texts into it. One consequence: an English text that appears in both tables has one translation in the IDE page, the one loaded last.

### Which language a visitor gets

`choose()` takes the first of these that is a language it has:

1. the page's own `data-lang="es"` on the `<div>`; this also hides the menu;
2. what this visitor chose in the menu before, kept in `localStorage` (a small string store per origin, chapter [10](10-the-ide.md#storage-and-its-limits)) under `v32emu:lang`;
3. the browser's preferred languages (`navigator.languages`, the counterpart of `LANG`), in their order.

Otherwise English. The IDE passes its `data-lang` on to the emulator it creates, and the menu in either page stores the same key, so a choice made in one is seen by the other pages of the same server.

### When a text is evaluated

A call of `tr()` is evaluated when the line runs, with the language current at that moment. That has consequences for where calls may stand.

**In a page**, `choose()` runs near the top of `page.js` and `ide.js`, before the HTML is assembled. Every text on screen is put there once. Choosing another language in the menu does not walk over the page replacing texts: the handler stores the choice, saves what needs saving, and reloads.

```js
$('language').onchange = async e => { V32LANG.keep(e.target.value); await settled(); await save(); location.reload(); };
```

The emulator page first writes the memory card away for the same reason, and the running game starts again.

**A constant evaluated at load time** must come after `choose()`. In a table of things that is built when its script loads, before that, defer the call. The templates do this with a getter:

```js
square: { get what() { return tr('C: a picture that moves'); }, ...
```

**In the worker** there is a second, separate `V32LANG` (chapter [11](11-inside-the-ide.md#the-worker): no shared variables), and no `localStorage` or `data-lang` to choose from. It is in English until a message tells it otherwise. Every request carries the page's language, `{ id, lang: V32LANG.now(), ... }` (`request()` in `ide.js`), and `worker.js` begins with `if (m.lang) V32LANG.use(m.lang);`.

**Texts written into files** (the comments in generated `_regions` files and in templates) are in the language of whoever generated them, and stay so.

### Why the scripts are ASCII

`embed.js` and `ide.js` are loaded into pages that other people write. A page without `<meta charset="utf-8">` is read by a browser in an old 8-bit encoding, and so are its scripts when the server does not say their charset: `Español` would show as `EspaÃ±ol`. So both scripts are passed through `tools/lang.py ascii`, which writes every other character as a `\uXXXX` escape:

```sh
$ printf 'var x = "né";\n' | python3 -I tools/lang.py ascii
var x = "n\u00e9";
```

An escape means the same inside a JavaScript string, template string or regular expression. The `.json` and source files stay readable UTF-8; only the build's output is escaped. A charset in your own pages is still good practice: it is what displays *your* text.

## In the program: host/lang.c

The desktop program's texts are C strings, and the table is compiled in:

```c
static const struct { const char *en, *es, *fr; } texts[] = {
    ...
    { "Gamepad %d: %s",
      "Mando %d: %s",
      "Manette %d : %s" },
```

`T()` searches it with `strcmp` when the language is not English. The same code is in the WebAssembly emulator, where `page.js` tells it the page's language through `v32web_language`.

The language is chosen by the first of:

1. `--lang=en|es|fr`;
2. the environment variable `V32EMU_LANG`;
3. the computer's preferred languages, as SDL reports them (the first that is one of the three).

Translations used as `printf` formats must keep the same conversions in the same order: C cannot reorder them as `{0}` can. The checker compares them, and it is the only thing between a mistake there and a crash, so run it.

## What stays English

| text | why |
|---|---|
| messages of v32cc, v32as, v32lua, v32csharp, v32c++, V32BASIC, MEDIAtoVIRCON | they are those projects' programs, used unchanged; the IDE shows what they print. Translating them belongs in their sources |
| the debugger's commands and answers | it is v32sim's debugger, the same text as in v32sim |
| `v32emu-headless` | it is for scripts, which compare its output; `host/headless.c` has no `T()` |
| command lines in the build log, file names, option names | they are input, not prose |
| the placeholder "Loading the IDE…" in `ide.html` | written by `tools/ide.py` before any script has run |

## Checking: tools/lang.py

```sh
$ python3 -I tools/lang.py check
translations: es, fr complete
```

It finds the calls by pattern in the files listed in `SOURCES` at its top, and every row of the C table, and reports:

| message | meaning |
|---|---|
| `ide.es.json: 1 of 538 texts have no translation` | add the row; `-v` prints the missing keys as JSON to fill in |
| `ide.es.json: not in the program any more: ...` | the English text was changed or removed; rename or delete the row |
| `ide.fr.json: other {0} in: ...` | the translation's placeholders differ from the English ones |
| `...: other HTML in: ...` | a tag was lost or added |
| `host/lang.c: no translation of: ... (main.c)` | a `T()` without a row |
| `host/lang.c: other %s in: ...` | the `printf` conversions differ |
| `ide/build.js: tr() with ${} in it can have no translation: use {0}: ...` | a JavaScript template string was passed to `tr()`; its value is not known until it runs |

> [!IMPORTANT]
> Only literal texts are found. `tr(message)` with a variable is invisible to the checker, which is why `kindShown` in `build.js` lists its texts one by one. A new source file with texts, a fifth studio for instance, must be added to `SOURCES`, or its texts are never checked.

`make langcheck` runs this and the two checks of the documents. The exit status is 1 when anything is reported, so it can go into a commit hook.

## Adding a text

1. Write it in English, in `tr()` (or `many()`, or `T()`). Use `{0}` for what varies; do not build a sentence from pieces, since another language orders them differently.
2. Run `python3 -I tools/lang.py check -v`:

   ```text
   ide.es.json: 1 of 538 texts have no translation
   {
    "({0} has {1} files)": ""
   }
   ide.fr.json: 1 of 538 texts have no translation
   ...
   ```

3. Put the printed row into each `.json` file and translate it. For `host/lang.c`, add a row of three strings.
4. Run the check again, then `make web` or `make ide`.
5. Look at it on screen in each language: `data-lang` on the page, the menu, or `--lang=`.

## Adding a language

What follows adds German to a copy of the tree with a handful of texts, enough to see every part work. A real translation is the same steps with all the rows filled.

### The pages

Two files with whatever rows you have. `lang/ide.de.json`:

```text
{
 "Run": "Ausführen",
 "Build": "Bauen",
 "New…": "Neu…",
 "Files": "Dateien",
 "Built": "Gebaut",
 "Not built: {0}": "Nicht gebaut: {0}",
 "{0} error": "{0} Fehler",
 "{0} errors": "{0} Fehler"
}
```

`lang/page.de.json` likewise (`"Reload": "Neu laden"`, ...). Then one line of `tools/lang.py`, which gives the menu its name:

```python
NAMES = {'es': 'Español', 'fr': 'Français', 'de': 'Deutsch'}
```

Nothing else: the languages are the `.json` files that exist, and `choose()` accepts whatever has a table. `make web ide`, and a browser whose language is `de-DE` shows **Bauen** and **Ausführen**, the menu lists `English`, `Deutsch`, `Español`, `Français` with `Deutsch` selected, a build ends in `Gebaut`, and everything without a row is in English. The check now says what remains:

```text
page.de.json: 66 of 70 texts have no translation
ide.de.json: 530 of 538 texts have no translation
```

### The desktop program

C needs more, because the table has a column for each language. Four changes:

**1. A column** in `host/lang.c`, filled where you have a translation:

```c
static const struct { const char *en, *es, *fr, *de; } texts[] = {
    ...
    { "Gamepad %d: %s",
      "Mando %d: %s",
      "Manette %d : %s",
      "Gamepad %d: %s" },
```

**2. A fallback.** A row that stops after three strings has a null pointer in `de`, which `printf` must never get as a format. `T()` therefore becomes:

```c
static int now;                                        // 0 English, 1 Spanish, 2 French, 3 German

void lang_use(const char *name)
{
    now = !name ? 0 : !strncmp(name, "es", 2) ? 1 : !strncmp(name, "fr", 2) ? 2 : !strncmp(name, "de", 2) ? 3 : 0;
}
...
        for (size_t i = 0; i < sizeof texts / sizeof *texts; i++)
            if (!strcmp(texts[i].en, english)) {
                const char *t = now == 1 ? texts[i].es : now == 2 ? texts[i].fr : texts[i].de;
                return t ? t : english;        // a row without this language stays English
            }
```

**3. The computer's language**, in `choose_language()` in `host/main.c`: add `|| !SDL_strcmp(c, "de")`.

**4. The checker.** Its pattern for a row expects exactly three strings, so it no longer sees a row of four and reports its text as untranslated. In `host()` of `tools/lang.py`, make a fourth optional:

```python
    for m in re.finditer(r'\{\s*' + lit + r',\s*' + lit + r',\s*' + lit + r'(?:,\s*' + lit + r')?\}', text(p)): rows[join(m[1])] = [join(v) for v in m.groups()[1:] if v]
```

With these, `lang_use("de_DE.UTF-8")` gives the German row for `Gamepad %d: %s` and English for a row without one, and the check of the C table passes. Because the fourth string is optional there, the checker does not list missing German texts of the program; make it required once the column is full. The usage line `--lang=en|es|fr` is itself a key of the table: if you change it, change it in all columns.

The program's window draws its own texts with SDL's debug font. In the SDL3 source used here that font has ASCII and Latin-1 (up to U+00FF) and draws a placeholder for everything above. German, Portuguese or Italian fit; Greek, Cyrillic, Polish `ł` or French `œ` do not. The web pages have no such limit, apart from the fonts of the visitor.

### Plurals

`many()` knows two forms, and one rule besides English's: French counts 0 as singular.

```js
  many: (n, single, plural) => tr(n === 1 || n === 0 && now === 'fr' ? single : plural, n),
```

German, Spanish and Italian work as English does. A language with more forms (Polish, Russian, Arabic) needs `many()` changed to choose among more texts, for instance with the browser's `Intl.PluralRules`, and every call of `many()` given the extra forms. Until then, phrase around it ("errors: 2").

### Width and punctuation

- Translations are longer. In the tables here French averages about 20 % more than English in the IDE, Spanish about 17 %, and single words can double. The buttons take the width of their text, so look at the header at a narrow window and on a phone; `tests/ide_page.py` checks that nothing is wider than a phone, in the language it runs in. Prefer a short word and put the explanation in the button's `title` (the tooltip), which is translated too.
- French typography puts a no-break space before `:` `;` `!` `?` and inside `« »`. The `.json` files use U+00A0 for it, so a line never begins with the punctuation. Type the character itself; `tools/lang.py ascii` escapes it in the build. In `host/lang.c` ordinary spaces are used.
- Keep the ellipsis `…` and `{0}` as in the English, and do not translate what the user must type: `main.c`, `obj`, option names.

## The documents

Every `NAME.md` has `NAME.es.md` and `NAME.fr.md` beside it, `CHANGES.md` excepted. Each of the three begins with the same switcher line, its own language in bold:

```text
**English** | [Español](NAME.es.md) | [Français](NAME.fr.md)
```

Two scripts check them, both part of `make langcheck`:

| script | checks |
|---|---|
| `tools/checki18n.py` | each page has both translations; the switcher line; the same headings level by level; the same number of code blocks; no translation without an English page |
| `tools/checklinks.py` | every relative link names an existing file, and every `#anchor` a heading in it |

```text
A.es.md:1: language switcher should read: [English](A.md) | **Español** | [Français](A.fr.md)
A.es.md: headings differ from A.md from heading 2 on (1 here, 2 in English)
A.es.md: 0 code blocks, A.md has 1
A.fr.md: missing (the translation of A.md)
```

Anchors are made from headings, so a translated page has translated anchors: a link `04-headless-and-tests.md#...` becomes a link to the `.es.md` page with the Spanish heading's anchor. Code blocks are not translated, except comments meant for the reader. What the scripts cannot check is that a changed paragraph was changed in all three; when you edit a page, edit its translations in the same commit.

A fourth language for the documents means `LANGS` and the pattern `TRANSLATED` in `tools/checki18n.py`, a new switcher line in every existing page, and the pages themselves. The interface and the documents are independent: either can be translated without the other.

## Try it

1. Run `python3 -I tools/lang.py check`. Then change one letter of a text in a copy of `ide/build.js` and run it again: you get one "no translation" and one "not in the program any more" for each language.
2. Open the IDE, choose Español in the menu, and type `speed` where no such variable exists in `main.c`. The headline of the output is Spanish; the compiler's message is English.
3. Put `data-lang="fr"` on the `<div>` of a page with the emulator. It is French and the menu is gone, whatever the browser's language.
4. Run `./build/native/v32emu --lang=es --help`, then `V32EMU_LANG=fr ./build/native/v32emu --help`.
5. Do the German steps for the pages in a copy of the tree, with three texts of your own choice, and find them on screen. Then run `make langcheck` and read what it says.

Previous: [Machine code in hexadecimal](17-machine-code.md) · Up: [Contents](README.md) · Next: [Keeping it running](19-maintenance.md)
