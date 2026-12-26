**English** | [Español](14-sound.es.md) | [Français](14-sound.fr.md)

# 14. The sound editors and decoders

The IDE has two sound editors: one for music and effects written as notes (`.tone` files, for the V32SYNTH library), and one
for recordings. This chapter shows how to work with both, then how they are made: the decoders in C compiled for the browser,
how a browser plays and records sound, how the waveform is drawn, the `VSND` format and its loop points, and what you touch to
add a decoder.

The console's sound hardware is described in [v32ref](https://github.com/wedge1020/v32ref); the `.tone` format in
[V32SYNTH.md](https://github.com/wedge1020/v32lua/blob/main/doc/V32SYNTH.md) of the v32lua project.

## Contents

- [The music editor](#the-music-editor)
  - [Songs, effects and instruments](#songs-effects-and-instruments)
  - [The piano roll](#the-piano-roll)
  - [MML, MIDI and WAV](#mml-midi-and-wav)
- [The sound editor](#the-sound-editor)
  - [Selecting and editing](#selecting-and-editing)
  - [Recording](#recording)
  - [Loop points](#loop-points)
- [How it is made](#how-it-is-made)
  - [One WebAssembly module](#one-webassembly-module)
  - [Which decoder reads what](#which-decoder-reads-what)
  - [To 44100 Hz stereo](#to-44100-hz-stereo)
  - [Why not the browser's decoder](#why-not-the-browsers-decoder)
  - [The text is the truth](#the-text-is-the-truth)
  - [Playing and scheduling](#playing-and-scheduling)
  - [Drawing the waveform](#drawing-the-waveform)
- [The VSND file](#the-vsnd-file)
- [A case study: a wrong length in a header](#a-case-study-a-wrong-length-in-a-header)
- [The other formats: media.js](#the-other-formats-mediajs)
- [Adding a decoder](#adding-a-decoder)
- [Try it](#try-it)

## The music editor

A click on a `.tone` file opens it; **+** with a name ending in `.tone` makes a short starter song with four instruments, one
song and two effects. The file is what `#tone` (C, C++, C#, BASIC), `--#tone` (Lua) and `%tone` (assembly) take.

### Songs, effects and instruments

The list at the left has songs, effects and instruments, each with a **+** button. Choose one and the right side shows it.

An **instrument** has a wave (17 of them, from `sine` and `square` to `flute` and `choir`), a volume, an envelope (attack,
decay, sustain, release, in frames of 1/60 s), vibrato, slide, detune, an optional fixed pitch (for drums) and an arpeggio.
The small pictures show one period of the wave and the shape of the envelope. The keyboard under them plays the instrument;
so do the computer keys `Z S X D C V G B H N J M ,` (one octave) and `Q 2 W 3 E R 5 T 6 Y 7 U I` (the one above).

A **song** has up to 8 channels, a tempo and may loop. A sound **effect** (`sfx`) is a short song that does not loop.
**Play** (or Space) starts at the cursor; click in the ruler to move it. **Loop** repeats playback. `M` and `S` next to each
channel mute it or play it alone. The line above the list says how long the song is and how many bytes it takes in the
cartridge, and warns when the mix is too loud and wraps around, or when the channels of a looping song have different lengths.

### The piano roll

The *piano roll* is a grid: time to the right, pitch upwards, a bar for each note.

| | |
|---|---|
| click on empty space | add a note of the chosen **Note** length, on the **Snap** grid |
| drag a note | move it in time and pitch |
| drag its right end | change its length |
| drag on empty space | select the notes in a box; Shift+click adds or removes one |
| Delete, Ctrl+C, Ctrl+X, Ctrl+V, Ctrl+A | delete, copy, cut, paste at the cursor, select the channel |
| arrows; Shift+up or down | move the selection one snap step or one semitone; an octave |
| Ctrl+wheel, **+**, **-** | zoom in time |

A channel whose notes all belong to instruments with a fixed pitch is shown as a strip at the bottom, as drums.

### MML, MIDI and WAV

The other view shows each channel as its **MML** (Music Macro Language) text, such as `@lead l8 o5 q7 e g >c< g`. You can
type there; errors are shown under the line, as the parser of the C library reports them.

The roll edits notes, and MML can say more than a roll can show: repeats `[...]4`, ties, tempo changes, gates. The first time
you edit such a channel in the roll, the editor asks before it **writes it out**, which means replacing the channel's text by a
plain form of the same notes. Only the lines that change are rewritten; comments and spacing stay.

A `.mid` file needs no `.tone` file first: **+** has *Music from a MIDI file…*, and one that is dropped on the page or chosen with **Import…** becomes music as well.
**Import MIDI** turns a `.mid` file into songs and instruments (at most 64 instruments in a file). Expect to tune volumes and
instruments afterwards. **Save as WAV** renders the chosen song once, to a 16-bit stereo file at 44100 Hz, into the project.
**Text** opens the `.tone` file in the text editor; a click on the file in the list brings the music editor back.

Every MIDI channel gets its own instrument and, while there are enough of the 8 channels of a song, a channel of its own: drums and the
bass first, then the busiest. Where more than 8 notes sound at once, the inner notes of chords and small percussion are left out first;
the editor says so, and comments above the song count the notes of each MIDI channel. Some files made for Windows 3.x hold the same
tune twice, on channels 1 to 10 and 13 to 16; the second one is left out. Where the file changes its tempo, every channel gets a `t` command
(`t90`), on the grid of 16ths; a slow ritardando can give many.

## The sound editor

A click on a `.wav`, `.ogg`, `.mp3`, `.flac`, `.aiff` or other sound file opens it; **+** with a `.wav` name makes a tenth of a
second of silence. Positions are *samples* as the console counts them: one left and right pair, 44100 a second.

A `.wav` you edit is saved as 16-bit stereo at 44100 Hz, about 0.4 seconds after each change. A file of another kind stays as
it is: the editor asks, and the result becomes a new `.wav` next to it, and you change the name in your program.

### Selecting and editing

Drag on the waveform to select; Shift+click extends; double click selects all. The four fields under it give the selection in
seconds and in samples. Without a selection, most operations act on the whole sound.

| Group | Buttons |
|---|---|
| pieces | **Trim** (keep only the selection), Delete, Cut, Copy, Paste |
| shape | Silence, Fade in, Fade out, Normalize (loudest sample at -1 dB), Reverse, Mono |
| ends | **Trim silence** (cuts what is quieter than -50 dB at both ends), **Soften ends** (5 ms fades, against clicks) |
| level and speed | **Volume %**, **Speed %** (pitch changes with it), **Silence (s)** inserted at the cursor |

Keys: Space plays or stops, `+` and `-` zoom, Home and End jump, the arrows move the cursor (with Shift they select), Delete,
Ctrl+C, Ctrl+X, Ctrl+V, Ctrl+Z, Ctrl+Y. The wheel zooms; Shift+wheel scrolls. The line at the bottom shows the original
format, the length, the size in the cartridge (4 bytes a sample) and the peak level of the selection.

### Recording

**Record** takes the microphone and inserts what it hears at the cursor (with a selection, at its start); at most 5 minutes.
The browser asks for permission first. It gives a page the microphone only in a *secure context*: a page from `https://`, or from
`localhost`. From a plain `http://` server the button tells you so ([chapter 8](08-deploying.md)). Echo cancellation, noise
suppression and automatic gain are turned off.

### Loop points

**Loop here** shows, and copies to the clipboard, the code that makes the selection the looping part of the sound. For samples
1000 to 1999 of `engine.wav` in a C project:

```c
// engine.wav: repeats samples 1000 to 1999 (1000 samples)
// The console goes back to the sample after the loop start, so the start given is one before.
// Give it this sound's number; call it before playing the sound.
#include "audio.h"

void set_loop_engine( int sound )
{
    select_sound( sound );
    set_sound_loop( true );
    set_sound_loop_start( 999 );
    set_sound_loop_end( 1999 );
}
```

Note the 999. The console plays up to and including `LoopEnd`, and then continues with the sample **after** `LoopStart`: the
loop is `LoopEnd - LoopStart` samples long. You can see it in the console's code (`core/spu.c` of v32sim), which wraps a
position past the end to `loopstart + fmod(position - loopstart, loopend - loopstart)`. The one case that cannot be expressed
is a loop from sample 0: then sample 0 is heard the first time only. The code is written in the language of the project (C,
C#, BASIC, Lua or assembly).

## How it is made

### One WebAssembly module

[`ide/audio/audio.c`](../ide/audio/audio.c) is an ordinary C file that includes four decoders as source (`dr_wav.h`,
`dr_mp3.h`, `dr_flac.h` by David Reid and `stb_vorbis.c` by Sean Barrett, all public domain or MIT-0), and is compiled together
with `v32synth.c` from the v32lua project:

```makefile
$(I)/v32sound.js: ide/audio/audio.c $(wildcard ide/audio/*) $(V32LUA)/src/v32synth.c | $(I)
	$(EMCC) -O3 -w -ffp-contract=off -Iide/audio -I$(V32LUA)/inc ... -sFILESYSTEM=0 ... -sEXPORT_NAME=V32SOUND ...
```

The result is a *WebAssembly module*, compiled code for the browser's virtual machine, plus a little JavaScript to load it
([chapter 6](06-emscripten.md)). An *instance* of it is like a process with one flat memory of its own; JavaScript cannot pass
it a pointer to its own data. [`ide/audio.js`](../ide/audio.js) therefore copies the input into the module's memory with the
module's `malloc`, calls a C function (`_audio_decode`), and copies the samples out again. Results stay in static buffers until
the next call.

`-ffp-contract=off` keeps the compiler from fusing a multiply and an add into one instruction with a different rounding, so
that the same source gives the same samples wherever it is compiled.

The `.tone` side of the module has three entry points: `tone_check` (parse; describe the songs as JSON, or give the line of the
error), `tone_render` (the samples of one song) and `tone_midi`. Because they are v32lua's `v32synth.c`, the IDE accepts what
the compiler accepts and renders what `v32tone render` renders; [`tests/audio.js`](../tests/audio.js) compares the two byte for
byte. The sound that the cartridge's player makes on the console's sound processor is a second implementation, which V32SYNTH's
document reports to match this render to within a few sample units.

### Which decoder reads what

`audio_decode()` looks at the first bytes, not at the file name:

| First bytes | Decoder | What it covers |
|---|---|---|
| `RIFF`, `RF64`, `riff`, `RIFX`, `FORM` | dr_wav | WAV, RF64, Wave64, AIFF: PCM 8 to 64 bit, float, A-law, u-law, Microsoft and IMA ADPCM |
| `RIFF` with compression `0x55` | dr_mp3 | an MP3 stream wrapped in a WAV file |
| `OggS` | stb_vorbis | Ogg Vorbis (an Ogg file with Opus is refused here) |
| `fLaC` | dr_flac | FLAC |
| `ID3` or an MPEG frame header | dr_mp3 | MP3 |

It answers with a number of sample pairs, or `-1`. An empty error text then means "not one of mine", and the caller tries
another way.

### To 44100 Hz stereo

The decoders give floats at the file's rate and channel count. Two steps follow. `mix()` folds more than two channels into two
(center at 0.7071 into both sides, back and side pairs onto their side). `to_console()` resamples with a *windowed sinc*
filter, 16 zero crossings to each side under a Blackman window, its cutoff below the lower of the two rates so that lowering
the rate does not alias; at 44100 Hz it copies. Each value is then rounded to 16 bits and clipped.

One case does not go through this module. At build time, `sound()` in [`ide/build.js`](../ide/build.js) takes a PCM WAV of 16,
24 or 32 bits at 44100 Hz with one or two channels sample by sample, as `wav2vircon` does: it keeps the upper 16 bits, and
copies mono to both sides.

### Why not the browser's decoder

Browsers have `decodeAudioData`, which decodes a file into floats. Two things make it unfit for building a cartridge. The
result depends on the browser: which formats it knows, which decoder it uses, how it treats the padding an MP3 encoder adds.
And it resamples to the rate of the *audio context* it is called on. Compared here, in Chromium 159, with a context at
44100 Hz, the left channel against what `audio.c` gives for the same one-second files:

| File | `audio.c` pairs | Chromium pairs | Samples that differ | Largest difference |
|---|---|---|---|---|
| 16-bit PCM WAV, 44100 Hz | 44100 | 44100 | 0 | 0 |
| MP3 | 44100 | 44100 | 62 | 1 |
| Ogg Vorbis | 44100 | 43972 | 3499 | 1 |
| 16-bit PCM WAV, 48000 Hz | 44100 | 44099 | 2576 | 6 |

The differences are small, and they are enough: the same project would give a different cartridge in another browser, and a
different one from the command-line tools. The browser is used only as the last resort, for a format that nothing else here
reads.

### The text is the truth

[`ide/tone.js`](../ide/tone.js) is in two halves. The first has no page in it: functions that take the text of a `.tone` file
and return a new text (`setChannel`, `setNotes`, `setKey`, `rename`, `addInstrument`, ...), each rewriting only the lines it
must. The editor holds the text, parses it again after every change, and its undo is a stack of whole texts. There is no
separate model that could get out of step with the file, and a change you type in another view shows up in the roll.

To draw and edit notes, this half reads MML itself, in JavaScript: a second parser beside the C one. It works in *ticks*
(exact note values; a whole note is 322560 of them) and converts to frames only for display, so that repeated editing does not
accumulate rounding. `tests/tone_page.py` checks that its events equal those of the C parser.

### Playing and scheduling

The **Web Audio** interface is the browser's sound system: an `AudioContext` is an open audio device with its own clock, an
`AudioBuffer` is a block of samples, and a *source node* plays a buffer, connected to the output. Both editors render first and
then hand one buffer to the browser:

```js
const s = c.createBufferSource(); s.buffer = b;
if (loop) { s.loop = true; s.loopStart = loop[0]; s.loopEnd = loop[1]; }
s.connect(c.destination); s.start(0, at); return s;
```

The browser plays it on its own thread; the page does not feed samples. The position of the cursor is computed from the
context's clock (`ctx.currentTime` minus the time of the start). A looping song is rendered twice over and the second pass is
repeated, so that the tails of notes carry over the loop point as they do on the console. When you edit while it plays,
`rerender()` renders again after 180 ms and swaps the buffer at the current position.

Browsers keep a page silent until the user has clicked or typed in it, so a context that is `suspended` is resumed on a click.

### Drawing the waveform

A canvas ([chapter 13](13-textures.md#canvas-layers)) is repainted with one vertical line per pixel column, from the lowest to
the highest value of the samples in that column. Reading millions of samples on every repaint would be too slow, so `build()` in
[`ide/wave.js`](../ide/wave.js) keeps a *pyramid*: minimum and maximum of each block of 64, 512, 4096 and 32768 samples.
`range()` covers a column with the biggest blocks that fit. An edit rebuilds only the blocks it touched. Zoomed in past one
sample per pixel, the samples are joined by lines, and further in each gets a dot.

The samples live in one `Int16Array` (left, right, left, ...). Operations are pure functions that return new arrays; undo keeps
the replaced stretch (at most 100 steps or 200 million bytes).

Recording uses `getUserMedia` for the microphone stream and an **AudioWorklet**, a small script that runs on the audio thread
and posts each block of input back to the page. Where that is not possible, an older interface (`ScriptProcessor`) is used.
The take is resampled if the device runs at another rate.

## The VSND file

| Offset | Size | Content |
|---|---|---|
| 0 | 8 | `V32-VSND` |
| 8 | 4 | number of sample pairs, 32-bit little-endian |
| 12 | 4 x pairs | left, right: 16-bit signed little-endian each |

The start of one second of a 440 Hz tone, as the builder packs it:

```text
5633322d56534e4444ac000000000000
b500b500690169011d021d02 ...
```
A `.vsnd` file in a project goes into the cartridge as it is. The sound editor opens it, and saves it as `.vsnd` again.


`0x0000ac44` is 44100. The first pair is silent, the next is 181 on both sides. There is no loop information in the file: loop
points are set by the program, through the sound processor's ports.

## A case study: a wrong length in a header

ADPCM stores sound in blocks, and the last block is usually only partly sound. A WAV file therefore carries a `fact` chunk
with the true number of samples. Some programs write a wrong number there; for stereo, half of it. `tests/sounds.sh` makes such
a file, `ima_wrongfact.wav`: one second of stereo IMA ADPCM with `fact` patched to 22050.

A small program that opens it with `dr_wav.h` alone reports:

```text
totalPCMFrameCount 22050
frames read: 22050
```

dr_wav believes the header, and half of the sound is gone without any error. The fix is in `audio_decode()`, after
`drwav_init_memory`. It computes how many samples the blocks of the data chunk can hold, and accepts the header's number only if
it ends inside the last block, as FFmpeg does:

```c
int each = w.translatedFormatTag == 0x11 ? (w.fmt.blockAlign - 4 * channels) * 2 / channels + 1 : ...
...
if (w.totalPCMFrameCount > whole || w.totalPCMFrameCount + each <= whole) w.totalPCMFrameCount = whole;
```

For the test file the block is 1024 bytes, `each` is 1017 and there are 44 blocks: `whole` is 44748. 22050 is far outside the
last block, so 44748 is used: the full second, plus the padding of the last block, since the true length (44100) is no longer
known.

The lesson for a decoder of your own: a length in a header is a claim. Check it against the size of the data, and make a test
file that lies. A related case sits a few lines below: a program that writes WAV to a pipe cannot go back to fill in the
length, so the decoder reads in pieces until there is no more, instead of allocating what the header says.

## The other formats: media.js

Opus, M4A/AAC, Windows Media, AU and VOC are read by **MEDIAtoVIRCON**, compiled to WebAssembly with parts of FFmpeg (LGPL),
into the file `media.js`. It is optional at build time (`FFMPEG_WEB` and `MEDIACONV`,
[chapter 10](10-the-ide.md)), and a page loads it only when a file needs it. In the sound editor, `sounds()` in `ide/ide.js`
wraps `decode`: if `audio.c` does not know the format, it asks the IDE's worker to convert the file to `VSND`. Without
`media.js`, `decodeAudioData` is tried; a failure says which kind of file it seems to be (also when it is a web page or a Git
LFS pointer saved under a sound's name).

## Adding a decoder

Suppose a format that neither `audio.c` nor MEDIAtoVIRCON reads. If FFmpeg reads it, the cheaper way is to enable it in
`tools/ffmpeg-web.sh` and check that MEDIAtoVIRCON accepts it. For a decoder in `audio.c`:

| File | What to do |
|---|---|
| `ide/audio/` | add the decoder's source; prefer one file, no dependencies, a licence compatible with BSD |
| `ide/audio/audio.c` | include it; add a branch in `audio_decode()` that recognizes the file by its first bytes and sets `f` (interleaved floats), `n`, `channels`, `rate` and `kind`. Mixing and resampling follow by themselves |
| `ide/audio.js` | a new error message goes into `said()`, so that it can be translated |
| `ide/build.js` | add the extension to the list of sound kinds in `build()` (where `resources(def.sounds, ...)` is called) and to the pattern in `conversions()`; `soundKind()` names files that are refused |
| `ide/ide.js` | add it to the `opaque` pattern (not a text file) and to `studios.wave.files` (opens in the sound editor) |
| `tests/sounds.sh`, `tests/audio.js` | make a file of the format, and one that must be refused; check length, level and noise |

`make ide` rebuilds `v32sound.js` when anything in `ide/audio/` changes. Then:

```sh
sh tests/sounds.sh /tmp/sounds          # needs ffmpeg
node tests/audio.js build/ide /tmp/sounds ../v32lua
```

```text
ok    ima.wav: WAV 4 bit IMA ADPCM, 44100 Hz, 44100 samples, level 4082, rest 19.4
ok    ima_wrongfact.wav: WAV 4 bit IMA ADPCM, 44100 Hz, 44748 samples, level 2886, rest 13.5
ok    mp3_in.wav: MP3, 44100 Hz, 46080 samples, level 3891, rest 1.3
ok    t.ogg: Ogg Vorbis, 44100 Hz, 44100 samples, level 4119, rest 23.8
ok    t.opus: refused ()
...
ok    tone: theme as v32tone renders it (14.6 s, in 99 ms)
```

`level` is the strength of the 440 Hz tone that was found, `rest` what else is in the signal.

## Try it

1. Make `tunes.tone` with **+**, play the song `theme`, then add a note in the roll. Open **Text**: only the channel you
   edited has changed (and the editor asked first, because that channel uses `q`).
2. Make the sound files with `sh tests/sounds.sh /tmp/sounds` and drop `ima_wrongfact.wav` on the IDE. The sound editor reports
   IMA ADPCM, and a length of 1.015 s, 44748 samples.
3. In it, type 1000 into **First sample** and 1999 into **Last sample**, then press **Loop here**. The code has 999 and 1999.
4. Check **Loop** and play that selection, then move its end. The loop follows.
5. Drop `t.opus` from the same folder on the IDE, once with `media.js` beside `ide.js` and once without it. With it the sound
   opens through MEDIAtoVIRCON; without it the browser is asked, and the editor says "Read by the browser" if it can.

Previous: [The texture editor and pictures](13-textures.md) · Up: [Contents](README.md) · Next: [The debugger](15-the-debugger.md)
