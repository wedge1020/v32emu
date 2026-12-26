// V32AUDIO: sound for the IDE. const audio = await V32AUDIO.make(o => V32SOUND(o)), V32SOUND being the WebAssembly module's factory (ide/audio/).
//   audio.decode(bytes)          any WAV or AIFF, MP3, Ogg Vorbis, FLAC -> { samples: Int16Array (left, right, left...), rate: 44100, kind, from: { rate, channels } }
//                                or { error }; error is '' when the format is none of these
//   audio.check(text)            a .tone file -> { tempo, instruments, songs, waves, bytes, error: null } or { error: { line, text } }
//   audio.render(text, name, { loops = 1, channels = 255 })  -> { samples, loop, wraps } or { error }: what the console plays, sample for sample
//   audio.midi(bytes, name, { grid = 16, channels = 8 })     -> { text } or { error }
//   audio.unpack(rom)            a compressed cartridge -> { rom: Uint8Array }, the ordinary one, or { error }; V32AUDIO.packed(rom): is it one?
//   V32AUDIO.wav(samples)        -> a 16-bit stereo WAV file at 44100 Hz
const V32AUDIO = (() => {
// lang.js when it is there (not in the pages of some tests); in Node, build.js brings it
const tr = (s, ...v) => typeof V32LANG !== 'undefined' ? V32LANG.tr(s, ...v) : s.replace(/\{(\d)\}/g, (m, n) => n in v ? v[n] : m);
// what audio.c says is wrong, in English, to what is shown. '' (not a kind known here) stays ''
function said(t) {
  let m;
  if (t === 'a damaged WAV or AIFF file, or a kind that is not known here') return tr('a damaged WAV or AIFF file, or a kind that is not known here');
  if (m = /^a WAV file with compression (0x[0-9A-F]+), which/.exec(t)) return tr('a WAV file with compression {0}, which is not known here: save it as PCM', m[1]);
  if (t === 'a damaged FLAC file') return tr('a damaged FLAC file');
  if (m = /^the sound is too long, or its sample rate \((-?\d+)\)/.exec(t)) return tr('the sound is too long, or its sample rate ({0}) makes no sense', m[1]);
  if (t === 'there is no sound in this file') return tr('there is no sound in this file');
  if (m = /^no song or effect called (.*)$/s.exec(t)) return tr('no song or effect called {0}', m[1]);
  if (t === 'out of memory') return tr('out of memory');
  return t;
}
async function make(module) {
  const M = await module();
  const with_ = (list, f) => {                           // bytes and strings, in the module's memory for one call
    const held = list.map(x => { const b = typeof x === 'string' ? new TextEncoder().encode(x + '\0') : x, p = M._malloc(b.length || 1); if (!p) throw new Error(tr('not enough memory for this sound')); M.HEAPU8.set(b, p); return p; });
    try { return f(...held); } finally { held.forEach(p => M._free(p)); }
  };
  const text = () => M.UTF8ToString(M._audio_text()), taken = n => { const p = M._audio_samples(); return new Int16Array(M.HEAPU8.slice(p, p + 4 * n).buffer); };
  const wrong = () => { const t = text(), m = /^.*?:(\d+): (.*)$/s.exec(t); return { line: m ? +m[1] : 0, text: m ? m[2] : said(t) }; };
  return {
    decode(bytes) {
      const n = with_([bytes], p => M._audio_decode(p, bytes.length));
      return n < 0 ? { error: said(text()) } : { samples: taken(n), rate: 44100, kind: M.UTF8ToString(M._audio_kind()), from: { rate: M._audio_rate(), channels: M._audio_channels() } };
    },
    unpack(rom) { const n = with_([rom], p => M._rom_expand(p, rom.length)); if (n < 0) return { error: text() }; const p = M._audio_samples(); return { rom: M.HEAPU8.slice(p, p + n) }; },
    check(source) { return with_([source, 'tone'], (s, n) => M._tone_check(s, n)) ? { ...JSON.parse(text()), error: null } : { error: wrong() }; },
    render(source, song, { loops = 1, channels = 255 } = {}) {
      const n = with_([source, 'tone', song], (s, f, g) => M._tone_render(s, f, g, loops, channels));
      return n < 0 ? { error: wrong() } : { samples: taken(n), loop: M._tone_loop(), wraps: M._tone_wraps() };
    },
    midi(bytes, name = 'song', { grid = 16, channels = 8 } = {}) { const ok = with_([bytes, name], (p, n) => M._tone_midi(p, bytes.length, n, grid, channels)); return ok ? { text: text() } : { error: text() }; }
  };
}
function wav(samples) {
  const v = new DataView(new ArrayBuffer(44 + samples.length * 2)), tag = (at, s) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  tag(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); tag(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
  v.setUint32(24, 44100, true); v.setUint32(28, 176400, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); tag(36, 'data'); v.setUint32(40, samples.length * 2, true);
  const out = new Uint8Array(v.buffer); out.set(new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength), 44);
  return out;
}
// format 1.1 and its mark, "PCK2" ("PCK1" in the first trial) (v32sim's docs/PACKED-ROM.md)
const packed = b => b.length >= 128 && /^V32-(CART|BIOS)$/.test(String.fromCharCode(...b.subarray(0, 8))) && b[12] === 1 && String.fromCharCode(...b.subarray(120, 123)) === 'PCK';
return { make, wav, packed };
})();
if (typeof module !== 'undefined') module.exports = V32AUDIO;
