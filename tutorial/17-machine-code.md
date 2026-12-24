**English** | [Español](17-machine-code.es.md) | [Français](17-machine-code.fr.md)

# 17. Machine code in hexadecimal

v32as has a mode, `--hex`, that takes a program written as the 32-bit words that the CPU reads. This chapter encodes such words by hand, then gives three ways to use them with v32emu, from no change at all to an IDE that opens `.hex` files and stops at breakpoints in them. It ends with a series of exercises for a class, with solutions and a grading script.

The instruction set itself is in v32ref: [the assembly language reference](https://github.com/wedge1020/v32ref/blob/main/asmref.md) has the opcode table and each instruction. The `--hex` mode is described in [v32as](https://github.com/wedge1020/v32as)'s README, "Machine code in hexadecimal". The examples here were run with v32as `20261220-dev`.

## Contents

- [What v32as --hex accepts](#what-v32as---hex-accepts)
- [Encoding by hand](#encoding-by-hand)
  - [One instruction, field by field](#one-instruction-field-by-field)
  - [Jump addresses](#jump-addresses)
  - [Checking yourself](#checking-yourself)
- [Error messages](#error-messages)
- [Way 1: the command line and the emulator page](#way-1-the-command-line-and-the-emulator-page)
- [Way 2: assembly courses as they are](#way-2-assembly-courses-as-they-are)
- [Way 3: an IDE for .hex files](#way-3-an-ide-for-hex-files)
  - [The patch, piece by piece](#the-patch-piece-by-piece)
  - [The debug file that v32as does not write](#the-debug-file-that-v32as-does-not-write)
  - [What does not work](#what-does-not-work)
  - [Textures](#textures)
- [In class](#in-class)
  - [An assignment page](#an-assignment-page)
  - [Exercise 1: a blue screen](#exercise-1-a-blue-screen)
  - [Exercise 2: from black to blue](#exercise-2-from-black-to-blue)
  - [Exercise 3: one pixel](#exercise-3-one-pixel)
  - [Exercise 4: the pixel moves](#exercise-4-the-pixel-moves)
  - [Exercise 5: the pixel is steered](#exercise-5-the-pixel-is-steered)
  - [Grading automatically](#grading-automatically)
- [A coloring mode for .hex](#a-coloring-mode-for-hex)
- [Try it](#try-it)

## What v32as --hex accepts

```sh
v32as program.hex                  # writes program.vbin; a name ending in .hex needs no --hex
v32as --hex -T -c program.hex      # prints a listing of the words instead
```

| in the file | meaning |
|---|---|
| a word | up to eight hexadecimal digits, with or without `0x`; `_` may separate digits |
| several on a line | separated by blanks or commas |
| `;` `#` `//` | a comment to the end of the line |
| `instruction:` `immediate:` `data:` | what the following words are; a tag alone on a line holds until the next tag |
| `OFFSET: ADDRESS` | a check: the next word must be at this address |
| `V32- VBIN` header words first | the text of an existing `.vbin` (`od -An -v -tx4`); the size is checked |

Without a tag, a word is an instruction unless the instruction before it has its immediate bit set; then it is that instruction's immediate. Data words must be tagged, or they are checked as instructions.

`--hex` reads one file, and none of the options that need assembly source works with it, among them `-g`, `-I`, `-D`, `--rom-xml`, `--symbols` and `--pack`:

```text
v32as: --hex (machine code, no source to preprocess) cannot be combined with -g
```

## Encoding by hand

An instruction is one word, followed by a second one when the instruction has an immediate value.

| bits | 31-26 | 25 | 24-21 | 20-17 | 16-14 | 13-0 |
|---|---|---|---|---|---|---|
| field | opcode | immediate follows | register 1 | register 2 | addressing mode (`MOV` only) | I/O port (`IN`, `OUT`) |

Fields that an instruction does not use are zero.

### One instruction, field by field

Take `mov R3, [R1+5]`: load R3 from the address in R1 plus 5.

| field | value | why | contributes |
|---|---|---|---|
| opcode | `0x13` | `MOV` in the opcode table | `0x13 << 26` = `0x4C000000` |
| immediate | 1 | the offset 5 follows | `1 << 25` = `0x02000000` |
| register 1 | 3 | the destination, R3 | `3 << 21` = `0x00600000` |
| register 2 | 1 | the source of the address, R1 | `1 << 17` = `0x00020000` |
| mode | 4 | `MOV` form "register, [register+offset]" | `4 << 14` = `0x00010000` |
| port | 0 | not used | `0x00000000` |
| sum | | | `0x4E630000` |

The program text is therefore the two words `4E630000 00000005`. The same arithmetic for the other shapes that the exercises below use:

| instruction | words | note |
|---|---|---|
| `mov R0, 0xFF803000` | `4E000000 FF803000` | mode 0, register and immediate |
| `out GPU_ClearColor, R0` | `60000202` | opcode `0x18`; the port is `0x202`, the register goes in *register 2* |
| `out GPU_Command, GPUCommand_ClearScreen` | `62000200 00000010` | immediate form |
| `in R2, INP_GamepadRight` | `5C400403` | the register is *register 1* |
| `iadd R1, 1` | `9A200000 00000001` | |
| `iadd R1, R2` | `98240000` | the same opcode, immediate bit off |
| `wait` | `04000000` | |
| `jmp 0x20000003` | `0A000000 20000003` | |
| `hlt` | `00000000` | so a jump into empty memory stops the machine |

Operand order is a common mistake in students' encodings: in `out port, R0` the register is in bits 20-17, not 24-21.

### Jump addresses

A cartridge program starts at `0x20000000`, and addresses count words, not bytes. The target of a jump is `0x20000000` plus the number of words before the instruction jumped to, immediates included. Insert one instruction above it and every jump past that point changes. That is the lesson of hand assembly, and why assemblers have labels. An `OFFSET:` line before a jump target makes v32as check the count:

```text
OFFSET: 0x2000000A
62000200 00000010
```

### Checking yourself

`v32as -n` lists the words for assembly source, and `v32as --hex -T` turns words back into instructions. The second is the one to check hand work with:

```text
$ v32as --hex -T -c blue.hex
OFFSET:      0x20000000
instruction: 0x4E000000   ; mov R0, 0xFF803000
immediate:   0xFF803000
-----------------------
OFFSET:      0x20000002
instruction: 0x60000202   ; out GPU_ClearColor, R0
-----------------------
...
```

`blue.hex` is [examples/hex/blue.hex](examples/hex/blue.hex). `v32as -i` assembles one typed line at a time, which serves as an encoding calculator.

## Error messages

v32as refuses words that an assembler could never have written, and warns about suspicious ones. An error writes nothing; only the first ten errors are shown.

| input | message |
|---|---|
| `4C000000 FF803000` (immediate bit forgotten) | `MOV with mode 0 needs an immediate word (the immediate bit is not set)`, then three messages about `FF803000`, now read as an instruction |
| `4E000000` and the end | `the immediate word of 0x4E000000 is missing: its immediate bit is set and the input ends` |
| `06000000` | `WAIT takes no immediate word (the immediate bit is set)` |
| `FF80300G` | `'FF80300G' is not a hexadecimal word (up to eight digits, 0x allowed)` |
| `mov R0, 1` | the same for `mov` and `R0` |
| `OFFSET: 0x20000003` in the wrong place | `OFFSET 0x20000003 is not where these words are (0x20000000): words were added or removed above, or the base is not what -b, -c or -O said` |
| `62000FFF 00000001` | warning: `OUT names I/O port 0xFFF, which the console does not have`; the file is written |

Each message begins `FILE:LINE:`, so editors and the IDE can use it. The first row shows why to fix the first error first.

## Way 1: the command line and the emulator page

Nothing in v32emu needs to change. A cartridge needs a ROM definition, which `--hex` cannot write, so keep one beside the program:

```xml
<rom-definition version="1.0">
    <rom type="cartridge" title="my program" version="1.0" />
    <binary path="game.vbin" />
    <textures />
    <sounds />
</rom-definition>
```

```makefile
V32AS   ?= ../v32as/bin/v32as
PACKROM ?= packrom

game.v32: game.vbin game.xml
	$(PACKROM) game.xml -o $@

game.vbin: game.hex
	$(V32AS) $< -o $@
```

For the browser, one page beside the cartridge is enough (chapter [8](08-deploying.md); [docs/WEB.md](../docs/WEB.md)):

```sh
python3 ../v32emu/tools/v32page.py game.v32 --server /v32emu --features reload,restart,debugger
```

The student edits, runs `make`, and presses **Reload** in the page, which reads the cartridge again. A page opened from disk may not read files beside it; docs/WEB.md lists the ways round that. On the desktop, `v32emu -B StubBios.v32 game.v32` does the same.

The debugger works here too, on addresses: `break 0x2000000A`, `print R1`, the disassembly at each stop. There are no source lines, because there is no debug file.

## Way 2: assembly courses as they are

A course that already uses assembly can ask for encodings without any new tool.

**Check an encoding against v32as.** The student hand-assembles a given `ex.asm` into `answer.hex`. Both are assembled and compared:

```sh
v32as ex.asm -o want.vbin
v32as answer.hex -o got.vbin && cmp want.vbin got.vbin && echo correct
```

For the four programs of exercises 2 to 5 below, the words written by hand and the equivalent assembly give identical files. `v32as -T` on the source and on the answer, and `diff`, show where they differ.

**Words inside an assembly program.** The directive `integer` puts words into the program, and the CPU executes what it finds there, so machine code can be written in the unchanged IDE:

```text
; machine code in an assembly file
    integer 0x4E000000, 0xFF803000
    integer 0x60000202
    integer 0x62000200, 0x00000010
    integer 0x04000000
    integer 0x0A000000, 0x20000003
```

This assembles to the same `.vbin` as `blue.hex`. It has two shortcomings: nothing checks the words as instructions, and `v32as -g` records no lines for data, so the debugger cannot stop at them.

## Way 3: an IDE for .hex files

[examples/hex/hex.diff](examples/hex/hex.diff) teaches the IDE the `.hex` extension. It is a small instance of chapter [16](16-adding-a-language.md) with no new tool, since v32as is already there. The IDE in the tree does not have this: by its author's decision it stays a patch that you apply to your own copy.

```sh
patch -p1 < tutorial/examples/hex/hex.diff
sh tools/editor.sh
make ide SDL3_WEB=$HOME/sdl3-web
python3 tutorial/examples/new_language.py build/web hex main.hex 7 '06000000'
```

```text
ok    it builds and runs
ok    its errors are at their lines
ok    a breakpoint stops it
```

Apply it to a tree without the patch of chapter 16: both change the same lines. To the pages of chapter [21](21-configuring-the-ide.md), `.hex` files are assembly: a page whose `data-languages` leaves out `asm` neither makes nor builds them.

### The patch, piece by piece

| file | change | why |
|---|---|---|
| `ide/build.js` | a branch for projects with `.hex` files and no `.asm` | the source goes to v32as as it is |
| `ide/build.js` | other arguments for v32as in that case | `--hex` refuses `-g`, `-b`, `--rom-xml` |
| `ide/build.js` | `hexLines()` | makes the debug file that v32as cannot |
| `ide/build.js` | `.hex` in the "nothing to build" text | |
| `ide/ide.js` | `hex` in `textual` and `first()` | the file is text, and opens first |
| `ide/ide.js`, `ide/build.js` | `.hex` counts as assembly in `kindOf` and `sources()` | `data-languages` applies to it |
| `ide/editor.mjs` | `.hex` counts as assembly | coloring, comment key and the breakpoint gutter |
| `ide/templates.js` | the entry `hex`, a blue screen | its `language: 'asm'` lists it on pages that offer assembly |
| `lang/ide.es.json`, `lang/ide.fr.json` | the new texts | |

The branch sits after all other languages, just before assembly:

```js
    } else if (!kind('asm').length && kind('hex').length) {
      const a = kind('hex').sort((a, b) => main(a) - main(b) || (a < b ? -1 : 1));
      if (a.length > 1 && main(a[0]) === 3) throw new Wrong(tr('several .hex files: call the one to build main.hex'));
      assembly = a[0]; machine = true;
```

There is no translation step: the `.hex` file is handed to the assembler where the other branches hand their generated `.asm`. So a project with both `main.asm` and `main.hex` builds the assembly, and one with a `.c` file builds the C.

```js
    const args = machine ? ['--hex', ...words(options.as), assembly, '-o', `obj/${base}.vbin`] : ['-g', ...bios, ...
```

Errors need nothing: v32as writes `FILE:LINE: error:`, which `understand()` already reads.

### The debug file that v32as does not write

The debugger wants `NAME.vbin.debug`, lines of `address,file,line` (chapter [15](15-the-debugger.md#debug-files)). In a `.hex` file the address of a line is the number of words above it, so the page can work it out:

```js
function hexLines(source, file) {
  let at = 0x20000000, out = '';
  source.split(/\r?\n/).forEach((l, i) => {
    const words = l.replace(/(;|#|\/\/).*/, '').replace(/\bOFFSET:\s*\w+/gi, '').replace(/\w+:/g, ' ').split(/[\s,]+/).filter(w => /^(0x)?[0-9a-f_]+$/i.test(w)).length;
    if (words) out += `0x${at.toString(16).toUpperCase()},${file},${i + 1}\n`;
    at += words;
  });
  return bytes(out);
}
```

For each line: remove the comment, the `OFFSET:` with its address and the other tags; count what is left that looks like a word; give the line the current address. It is called after a successful assembly, so it need not diagnose anything:

```js
    if (machine) r.files[`obj/${base}.vbin.debug`] = hexLines(text(files[assembly]), assembly);
```

The template's program gives:

```text
0x20000000,main.hex,4
0x20000002,main.hex,5
0x20000003,main.hex,6
0x20000005,main.hex,7
0x20000006,main.hex,8
```

which is the format `v32as -g` writes for assembly source. With it the gutter, the marked line, F10 and `break main.hex:8` work. There are no names: no `.sym` or `.vars` file, so `print` takes registers and addresses only.

### What does not work

| limitation | detail |
|---|---|
| a line with only an immediate word | it gets an address inside an instruction. A breakpoint there is accepted and never triggers. Write an instruction and its immediate on one line |
| a file that begins with the `V32-` `VBIN` header | `hexLines()` counts the three header words as program words, so every breakpoint is three words off. Remove the header lines from a dumped `.vbin` |
| data lines | they get an address like any other line; a breakpoint on one never triggers |
| several `.hex` files | only one is assembled: v32as `--hex` reads one input |
| BIOS programs | `hexLines()` counts from `0x20000000`, and the branch passes no `-b` |
| symbols, variables | none |

A way to close the second gap: in `hexLines()`, when the first word of the file is `2d323356`, skip three words before counting.

### Textures

A `.hex` program has no `%texture` line. It gets textures the way any project can: through a ROM definition in the project (chapter [10](10-the-ide.md#textures-sounds-and-the-rom-definition)), which names the picture. The IDE converts the PNG. With `main.hex`, a 16 x 16 `square.png` and this `main.xml`:

```xml
<rom-definition version="1.0">
    <rom type="cartridge" title="square" version="1.0" />
    <binary path="obj/main.vbin" />
    <textures>
        <texture path="square.png" />
    </textures>
    <sounds />
</rom-definition>
```

```text
; texture 0 of the cartridge, one region of 16 x 16 pixels
62000205 00000000       ; out  GPU_SelectedTexture, 0
62000206 00000000       ; out  GPU_SelectedRegion, 0
6200020C 00000000       ; out  GPU_RegionMinX, 0
6200020D 00000000       ; out  GPU_RegionMinY, 0
6200020E 0000000F       ; out  GPU_RegionMaxX, 15
6200020F 0000000F       ; out  GPU_RegionMaxY, 15
62000210 00000000       ; out  GPU_RegionHotSpotX, 0
62000211 00000000       ; out  GPU_RegionHotSpotY, 0
62000207 00000138       ; out  GPU_DrawingPointX, 312
62000208 000000AC       ; out  GPU_DrawingPointY, 172
62000202 FF000000       ; out  GPU_ClearColor, 0xFF000000
62000200 00000010       ; out  GPU_Command, GPUCommand_ClearScreen   <- 0x20000016
62000200 00000011       ; out  GPU_Command, GPUCommand_DrawRegion
04000000                ; wait
0A000000 20000016       ; jmp  0x20000016
```

the build log is

```text
v32as --hex main.hex -o obj/main.vbin
main.v32: 29 words of program, 1 texture, 0 sounds, 2 KB, in 0.1 s
```

and the square is in the middle of the screen. The texture editor writes the file with the regions in the project's language. A `.hex` project has none, so it gets the C form, `square_regions.h`, which hexadecimal cannot include: the region is defined by hand, as above.

## In class

### An assignment page

With the patched IDE on the server, an assignment is a folder with a starting file and a page (chapter [10](10-the-ide.md#a-page-for-an-assignment)):

```html
<!DOCTYPE html>
<meta charset="utf-8">
<title>Machine code 4</title>
<body style="margin:0">
<div data-v32ide data-project="hex4" data-files="main.hex"></div>
<script src="/v32emu/ide.js"></script>
```

The student's browser gets `main.hex` once and keeps the student's version after that. **Run** assembles and starts it, a click in the margin sets a breakpoint, and **Export** gives the zip to hand in. Give each exercise its own `data-project` name.

The solutions below were each assembled with v32as, run in `v32emu-headless` with the stub BIOS, and checked in a screenshot.

### Exercise 1: a blue screen

*Make the screen blue (red 0, green 48, blue 128). Colors are written alpha, blue, green, red.*

```text
4E000000 FF803000       ; mov  R0, 0xFF803000
60000202                ; out  GPU_ClearColor, R0
62000200 00000010       ; out  GPU_Command, GPUCommand_ClearScreen
04000000                ; wait
0A000000 20000003       ; jmp  0x20000003
```

The question to ask: why does the jump go to the third instruction and not the first?

### Exercise 2: from black to blue

*Each frame, clear the screen with a color one step bluer. Blue is bits 16-23.*

```text
4E000000 FF000000       ; mov  R0, 0xFF000000   (opaque black)
60000202                ; out  GPU_ClearColor, R0              <- 0x20000002
62000200 00000010       ; out  GPU_Command, GPUCommand_ClearScreen
9A000000 00010000       ; iadd R0, 0x00010000   one step of blue
04000000                ; wait
0A000000 20000002       ; jmp  0x20000002
```

At frame 30 the screen is (0, 0, 30), at frame 60 (0, 0, 60). After 256 frames the addition carries into the alpha byte: ask what is seen then, and why.

### Exercise 3: one pixel

*Draw one white pixel at (320, 180) on black. Region 256 of the BIOS texture, number -1, is a white pixel.*

```text
62000202 FF000000       ; out  GPU_ClearColor, 0xFF000000
62000200 00000010       ; out  GPU_Command, GPUCommand_ClearScreen
62000205 FFFFFFFF       ; out  GPU_SelectedTexture, -1         the BIOS texture
62000206 00000100       ; out  GPU_SelectedRegion, 256         its white pixel
62000207 00000140       ; out  GPU_DrawingPointX, 320
62000208 000000B4       ; out  GPU_DrawingPointY, 180
62000200 00000011       ; out  GPU_Command, GPUCommand_DrawRegion
04000000                ; wait                        <- 0x2000000E
0A000000 2000000E       ; jmp  0x2000000E         wait again, for ever
```

A program that ends in `hlt` instead is correct too, but the grading script below takes its picture after 60 frames, so ask for the loop.

### Exercise 4: the pixel moves

*The pixel moves one step right each frame and comes back on the left.*

```text
62000202 FF000000       ; out  GPU_ClearColor, 0xFF000000
62000205 FFFFFFFF       ; out  GPU_SelectedTexture, -1
62000206 00000100       ; out  GPU_SelectedRegion, 256
62000208 000000B4       ; out  GPU_DrawingPointY, 180
4E200000 00000000       ; mov  R1, 0            R1 is x
62000200 00000010       ; out  GPU_Command, GPUCommand_ClearScreen   <- 0x2000000A
60020207                ; out  GPU_DrawingPointX, R1
62000200 00000011       ; out  GPU_Command, GPUCommand_DrawRegion
9A200000 00000001       ; iadd R1, 1
AA200000 00000280       ; imod R1, 640
04000000                ; wait
0A000000 2000000A       ; jmp  0x2000000A
```

At frame 60 the pixel is at (60, 180). `imod` replaces a comparison and a conditional jump; a variant of the exercise forbids it.

### Exercise 5: the pixel is steered

*The pixel starts in the middle and follows left and right on gamepad 1.*

```text
62000202 FF000000       ; out  GPU_ClearColor, 0xFF000000
62000205 FFFFFFFF       ; out  GPU_SelectedTexture, -1
62000206 00000100       ; out  GPU_SelectedRegion, 256
62000208 000000B4       ; out  GPU_DrawingPointY, 180
4E200000 00000140       ; mov  R1, 320
5C400403                ; in   R2, INP_GamepadRight                  <- 0x2000000A
26400000 00000000       ; igt  R2, 0            1 while pressed, else 0
98240000                ; iadd R1, R2
5C400402                ; in   R2, INP_GamepadLeft
26400000 00000000       ; igt  R2, 0
9C240000                ; isub R1, R2
62000200 00000010       ; out  GPU_Command, GPUCommand_ClearScreen
60020207                ; out  GPU_DrawingPointX, R1
62000200 00000011       ; out  GPU_Command, GPUCommand_DrawRegion
04000000                ; wait
0A000000 2000000A       ; jmp  0x2000000A
```

A gamepad port reads as the number of frames the button has been held, positive, or released, negative. `igt R2, 0` turns it into 1 or 0, so the program needs no jump. With the script `RIGHT@0-9` (right held for the first ten frames) the pixel is at (330, 180) at frame 60; with `LEFT@5-24` it is at (300, 180).

### Grading automatically

The headless program runs a cartridge for a number of frames, presses buttons from a script and saves a screenshot, which is a PNG file (chapter [4](04-headless-and-tests.md)). That is enough to grade by looking at pixels:

```sh
#!/bin/sh
# grade.sh FILE.hex X Y [INPUT]: after 60 frames, is the pixel at X,Y white? V32AS, V32EMU, PACKROM, BIOS: the tools
V32AS=${V32AS:-v32as} V32EMU=${V32EMU:-v32emu-headless} PACKROM=${PACKROM:-packrom} BIOS=${BIOS:-StubBios.v32}
w=$(mktemp -d) || exit 2
trap 'rm -rf "$w"' EXIT
cp game.xml "$w"
"$V32AS" -w "$1" -o "$w/game.vbin" 2>"$w/err" || { echo "$1: does not assemble: $(head -1 "$w/err")"; exit 1; }
"$PACKROM" "$w/game.xml" -o "$w/game.v32" >/dev/null || exit 2
"$V32EMU" -B "$BIOS" --max-frames=60 --input="${4:--}" --screenshot-at=60 --screenshot-file="$w/shot.png" "$w/game.v32" >/dev/null 2>&1
[ -f "$w/shot.png" ] || { echo "$1: the program ended before frame 60"; exit 1; }
python3 -I -c 'import sys; from PIL import Image
sys.exit(Image.open(sys.argv[1]).convert("RGB").getpixel((int(sys.argv[2]), int(sys.argv[3]))) != (255, 255, 255))' "$w/shot.png" "$2" "$3" ||
    { echo "$1: no white pixel at $2,$3"; exit 1; }
echo "$1: ok"
```

`game.xml` is the definition of way 1, in the current directory; `--input=-` means no input. It needs Python with Pillow.

```text
$ sh grade.sh ex5.hex 330 180 RIGHT@0-9
ex5.hex: ok
$ sh grade.sh wrong.hex 330 180 RIGHT@0-9          # isub where iadd belongs
wrong.hex: no white pixel at 330,180
$ sh grade.sh broken.hex 320 180
broken.hex: does not assemble: broken.hex:1: error: the immediate word of 0x4E000000 is missing: its immediate bit is set and the input ends
```

One point is weak evidence: a program that draws a white pixel at the right place without reading the gamepad passes a single test. Grade each exercise with two or three inputs or frames, as with the two scripts of exercise 5.

## A coloring mode for .hex

The patch colors `.hex` files with the assembly mode, which was written for something else. It reads `60000202` as a number, but `FF803000` as a name, and `4E000000` as the number 4 followed by a name. Words that start with a letter or contain one look different from their neighbours for no reason.

**Exercise:** give `.hex` a mode of its own in `ide/editor.mjs`: comments, tags, words, and red for what v32as will refuse.

**Solution.** Add the mode after the other StreamLanguage definitions:

```js
const hexCode = StreamLanguage.define({
  name: 'v32hex',
  token(s) {
    if (s.eatSpace() || s.eat(',')) return null;
    if (s.match(/^(;|#|\/\/).*/)) return 'comment';
    if (s.match(/^(instruction|immediate|data|offset):/i)) return 'keyword';
    if (s.match(/^(0x)?[0-9a-f_]+(?![^\s,;#\/])/i)) return 'number';
    s.match(/^[^\s,;#]+/) || s.next();
    return 'invalid';
  },
  languageData: { commentTokens: { line: ';' } }
});
```

and in `extensions(file)`, on a patched tree: take `|hex` out of the pattern for `asm`, add `hex = /\.hex$/i.test(file)`, add `|| hex` to the condition of the breakpoint gutter, and `hex ? hexCode :` to the choice of the mode after `asm ? assembly :`. The completion condition may stay without it: opcodes are of no use in a `.hex` file. Then `sh tools/editor.sh` and `make ide`. All words now have the number color, tags the keyword color, and `XYZ` or `12G4` are red before the build says so.

## Try it

1. Encode `mov R4, R0` and `or R0, R2` by hand (opcodes in asmref.md), then check with `v32as --hex -T`. You should get `4C804000` and `88040000`.
2. In `blue.hex`, change the immediate bit of the first instruction (`4E` to `4C`) and assemble. Two errors and a warning appear; only the first error is a cause.
3. Apply `hex.diff`, open the `hex` template, put `06000000` in place of the `wait` and build. The error is marked on that line.
4. In the same project, split `4E000000 FF803000` over two lines and set a breakpoint on the second. Run: it does not stop, although the debugger accepted the breakpoint.
5. Build exercise 5 in the IDE, set a breakpoint on the `out GPU_DrawingPointX, R1` line, run, and type `print R1`. It shows `0x00000140`, the starting position.
6. Make the change to `hexLines()` for a dumped header, dump a `.vbin` with `od -An -v -tx4`, build it as a `.hex` project and set a breakpoint on the third line of the dump, which begins with the `wait`. It stops there.

Previous: [Adding a language](16-adding-a-language.md) · Up: [Contents](README.md) · Next: [Translating the pages and the program](18-translating.md)
