// The IDE's sound editor: recorded sounds, kept as the console plays them (44100 Hz, 16-bit, stereo).
//
//   const wave = V32WAVE.make(parent, { audio(), changed(wavBytes, name), error(text), language() });
//   await wave.show('boom.wav', bytes);   ...   await wave.flush();   wave.hide();      wave.blank() starts an empty recording
//
// The samples live in one Int16Array (left, right, left...) that always holds what will be saved. Positions are counted in
// frames (one left and right pair); a selection is [a, b), b being the first frame after it.
if (typeof V32LANG === 'undefined') globalThis.V32LANG = require('../lang/lang.js');
const V32WAVE = (() => {
const { tr, many } = V32LANG;
const RATE = 44100;

// ---- edits: pure functions, each gives a new array and leaves what it was given alone ----
const clip = v => v > 32767 ? 32767 : v < -32768 ? -32768 : v;
const shaped = (s, gain) => { const out = new Int16Array(s.length); for (let i = 0; i < s.length; i++) out[i] = clip(Math.round(s[i] * gain(i >> 1))); return out; };
const edit = {
  splice(s, at, count, put) {
    const out = new Int16Array(s.length - 2 * count + put.length);
    out.set(s.subarray(0, 2 * at)); out.set(put, 2 * at); out.set(s.subarray(2 * (at + count)), 2 * at + put.length);
    return out;
  },
  silence: s => new Int16Array(s.length),
  peak(s) { let p = 0; for (let i = 0; i < s.length; i++) { const v = s[i] < 0 ? -s[i] : s[i]; if (v > p) p = v; } return p; },
  gain: (s, g) => shaped(s, () => g),
  normalize(s) { const p = edit.peak(s); return p ? edit.gain(s, 32767 * Math.pow(10, -1 / 20) / p) : s.slice(); },
  fadeIn(s) { const n = s.length / 2; return shaped(s, i => n > 1 ? i / (n - 1) : 0); },
  fadeOut(s) { const n = s.length / 2; return shaped(s, i => n > 1 ? (n - 1 - i) / (n - 1) : 0); },
  soften(s, ms = 5) {        // 5 ms up from nothing and down to nothing, so that neither end of the sound clicks
    const n = s.length / 2, m = Math.min(Math.round(RATE * ms / 1000), n >> 1);
    return shaped(s, i => m > 1 ? Math.min(1, i / (m - 1), (n - 1 - i) / (m - 1)) : 1);
  },
  reverse(s) { const out = new Int16Array(s.length); for (let i = 0, j = s.length - 2; j >= 0; i += 2, j -= 2) { out[i] = s[j]; out[i + 1] = s[j + 1]; } return out; },
  mono(s) { const out = new Int16Array(s.length); for (let i = 0; i < s.length; i += 2) out[i] = out[i + 1] = Math.round((s[i] + s[i + 1]) / 2); return out; },
  loud(s, db = -50) {        // [first, after last] of what can be heard
    const t = 32767 * Math.pow(10, db / 20), n = s.length / 2, heard = i => Math.abs(s[2 * i]) > t || Math.abs(s[2 * i + 1]) > t;
    let a = 0, b = n; while (a < n && !heard(a)) a++; while (b > a && !heard(b - 1)) b--;
    return [a, b];
  },
  speed(s, percent) {        // play faster or slower (pitch goes with it): windowed sinc, 16 zero crossings to each side
    const step = percent / 100, n = s.length / 2, m = n ? Math.max(1, Math.round(n / step)) : 0, out = new Int16Array(2 * m);
    const ZEROS = 16, FINE = 1024, table = new Float64Array(ZEROS * FINE + 2);
    for (let i = 0; i <= ZEROS * FINE; i++) { const x = i / FINE, w = x / ZEROS; table[i] = (x ? Math.sin(Math.PI * x) / (Math.PI * x) : 1) * (0.42 + 0.5 * Math.cos(Math.PI * w) + 0.08 * Math.cos(2 * Math.PI * w)); }
    const cut = Math.min(1, 1 / step), reach = ZEROS / cut;             // when shortening, what would not fit is filtered out first
    for (let i = 0; i < m; i++) {
      const t = i * step, last = Math.min(n - 1, Math.floor(t + reach));
      let l = 0, r = 0, sum = 0;
      for (let k = Math.max(0, Math.ceil(t - reach)); k <= last; k++) {
        const x = Math.abs(t - k) * cut * FINE, j = x | 0, w = table[j] + (table[j + 1] - table[j]) * (x - j);
        l += w * s[2 * k]; r += w * s[2 * k + 1]; sum += w;
      }
      out[2 * i] = clip(Math.round(l / sum)); out[2 * i + 1] = clip(Math.round(r / sum));
    }
    return out;
  }
};

// ---- what a file that cannot be read seems to be ----
function seems(b) {
  const text = (at, n) => String.fromCharCode(...b.subarray(at, at + n));
  if (!b.length) return tr('The file is empty.');
  if (text(0, 23) === 'version https://git-lfs') return tr('It is a Git LFS pointer, a small text file: the real sound was never downloaded (try "git lfs pull").');
  if (b[0] === 0x30 && b[1] === 0x26 && b[2] === 0xB2 && b[3] === 0x75) return tr('It is a Windows Media (WMA/ASF) file.');
  if (text(4, 4) === 'ftyp') return tr('It is an MP4 (M4A) file.');
  if (/^(\xEF\xBB\xBF)?\s*</.test(text(0, 64))) return tr('It is a web page, not a sound.');
  if (text(0, 4) === 'RIFF') return tr('It starts like a WAV file but is damaged or cut short.');
  return tr('Its format is unknown.');
}
const exactWav = b => {       // already a WAV the console's way: nothing changes by saving it again
  const v = new DataView(b.buffer, b.byteOffset, b.length), tag = at => String.fromCharCode(...b.subarray(at, at + 4));
  if (b.length < 12 || tag(0) !== 'RIFF') return false;
  for (let at = 12; at + 24 <= b.length; at += 8 + v.getUint32(at + 4, true) + (v.getUint32(at + 4, true) & 1))
    if (tag(at) === 'fmt ') return v.getUint16(at + 8, true) === 1 && v.getUint16(at + 10, true) === 2 && v.getUint32(at + 12, true) === RATE && v.getUint16(at + 22, true) === 16;
  return false;
};

// ---- code that sets a sound's loop points. The console plays up to and including LoopEnd, then goes on from the sample
// AFTER LoopStart (the loop is LoopEnd - LoopStart samples long), so the start to give it is one before the first repeated ----
function snippet(language, file, a, b) {
  const id = file.replace(/^.*\//, '').replace(/\.[^.]*$/, '').replace(/\W/g, '_'), start = Math.max(0, a - 1), end = b - 1;
  const camel = id.replace(/(^|_)([a-z0-9])/gi, (m, u, c) => c.toUpperCase()).replace(/^(?=\d|_|$)/, 'Sound');
  const notes = [tr('{0}: repeats samples {1} to {2} ({3} samples)', file.replace(/^.*\//, ''), Math.max(a, 1), end, end - start),
    a ? tr('The console goes back to the sample after the loop start, so the start given is one before.') : tr('The console goes back to the sample after the loop start, so sample 0 is heard only the first time.'),
    tr('Give it this sound\'s number; call it before playing the sound.')];
  const c = m => notes.map(t => m + ' ' + t).join('\n') + '\n';
  if (language === 'lua') return c('--') + `function set_loop_${id}(sound)\n    ioports.spu.sound = sound\n    ioports.spu.soundloop = true\n    ioports.spu.loopstart = ${start}\n    ioports.spu.loopend = ${end}\nend\n-- ${tr('music.play() sets the channel\'s loop itself: pass true, as in {0}', 'music.play(sound, 0, true)')}\n`;
  if (language === 'bas') return c("'") + `SUB set_loop_${id} (sound%)\n    n% = sound%\n    ASM "mov R0, {n%}", "out SPU_SelectedSound, R0", "out SPU_SoundPlayWithLoop, 1", "out SPU_SoundLoopStart, ${start}", "out SPU_SoundLoopEnd, ${end}"\nEND SUB\n`;
  if (language === 'asm') return c(';') + `; ${tr('the sound\'s number goes in R0; no register is changed')}\n_set_loop_${id}:\n  out SPU_SelectedSound, R0\n  out SPU_SoundPlayWithLoop, 1\n  out SPU_SoundLoopStart, ${start}\n  out SPU_SoundLoopEnd, ${end}\n  ret\n`;
  if (language === 'cs') return c('//') + `public static class ${camel}Loop\n{\n    [Native("set_sound_loop_start")] static extern void LoopStart(int position);\n    [Native("set_sound_loop_end")] static extern void LoopEnd(int position);\n\n    public static void Set(int sound)\n    {\n        Audio.SelectSound(sound);\n        Audio.SetSoundLoop(true);\n        LoopStart(${start});\n        LoopEnd(${end});\n    }\n}\n`;
  return c('//') + `#include "audio.h"\n\nvoid set_loop_${id}( int sound )\n{\n    select_sound( sound );\n    set_sound_loop( true );\n    set_sound_loop_start( ${start} );\n    set_sound_loop_end( ${end} );\n}\n`;
}

// ---- the editor ----
const BLOCKS = [64, 512, 4096, 32768];          // frames in one entry of each level of the drawing pyramid
const RULER = 18, LIMIT = 300 * RATE, CLOSEST = 1 / 16;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const same = (x, y) => x.length === y.length && x.every((v, i) => v === y[i]);
const WORKLET = `registerProcessor('wv-take', class extends AudioWorkletProcessor {
  process(inputs) { const i = inputs[0]; if (i.length) this.port.postMessage([i[0].slice(), (i[1] || i[0]).slice()]); return true; } });`;
let clipboard = null;                           // kept while other files are opened

function make(parent, on = {}) {
  const button = (act, label, title = label) => `<button type="button" data-wv="${act}" title="${title}" aria-label="${label}">${label}</button>`;
  const field = (key, label, value, extra = '') => `<input type="number" data-wv="${key}" aria-label="${label}" value="${value}" ${extra}>`;
  const root = document.createElement('div');
  root.className = 'wv-root';
  root.innerHTML = `
<div class="wv-bar" role="toolbar" aria-label="${tr('Playing and viewing')}">
  <span class="wv-group"><button type="button" data-wv="play" title="${tr('Play or stop (Space)')}">${tr('Play')}</button><label><input type="checkbox" data-wv="loop"> ${tr('Loop')}</label><button type="button" data-wv="record" title="${tr('Record from the microphone, at the cursor')}">${tr('Record')}</button></span>
  <span class="wv-group">${button('undo', tr('Undo'), tr('Undo (Ctrl+Z)'))}${button('redo', tr('Redo'), tr('Redo (Ctrl+Y)'))}</span>
  <span class="wv-group"><button type="button" data-wv="out" title="${tr('Zoom out (-)')}" aria-label="${tr('Zoom out')}">−</button><button type="button" data-wv="in" title="${tr('Zoom in (+)')}" aria-label="${tr('Zoom in')}">+</button>${button('all', tr('All'), tr('Show the whole sound'))}${button('zsel', tr('Selection'), tr('Zoom to the selection'))}</span>
</div>
<div class="wv-ask" role="alertdialog" aria-label="${tr('Keep the original file')}" hidden><span></span><button type="button" data-wv="yes">${tr('Continue')}</button><button type="button" data-wv="no">${tr('Cancel')}</button></div>
<p class="wv-note" role="status" hidden></p>
<div class="wv-meter" hidden><span>${tr('Recording')}</span><meter min="0" max="1" value="0" aria-label="${tr('Recording level')}"></meter><output aria-label="${tr('Recorded time')}"></output></div>
<div class="wv-stage"><canvas tabindex="0" aria-label="${tr('Waveform. Arrow keys move the cursor, Shift with them selects.')}"></canvas><p class="wv-message" role="alert" hidden></p>
  <div class="wv-code" role="dialog" aria-label="${tr('Loop code')}" hidden><div><span></span>${button('closecode', tr('Close'))}</div><pre tabindex="0"></pre></div></div>
<input type="range" class="wv-scroll" aria-label="${tr('Scroll the waveform')}" min="0" max="0" value="0" step="1">
<div class="wv-fields">
  <label>${tr('From (s)')} ${field('t0', tr('Selection start in seconds'), 0, 'min="0" step="0.001"')}</label><label>${tr('To (s)')} ${field('t1', tr('Selection end in seconds'), 0, 'min="0" step="0.001"')}</label>
  <label>${tr('First sample')} ${field('s0', tr('First selected sample'), 0, 'min="0" step="1"')}</label><label>${tr('Last sample')} ${field('s1', tr('Last selected sample'), '', 'min="0" step="1"')}</label>
</div>
<div class="wv-edits" role="toolbar" aria-label="${tr('Editing')}">
  <span class="wv-group">${button('trim', tr('Trim'), tr('Keep only the selection'))}${button('delete', tr('Delete'), tr('Delete (Del)'))}${button('cut', tr('Cut'), tr('Cut (Ctrl+X)'))}${button('copy', tr('Copy'), tr('Copy (Ctrl+C)'))}${button('paste', tr('Paste'), tr('Paste at the cursor or over the selection (Ctrl+V)'))}</span>
  <span class="wv-group">${button('silence', tr('Silence'))}${button('fadein', tr('Fade in'))}${button('fadeout', tr('Fade out'))}${button('normalize', tr('Normalize'), tr('Make the loudest sample -1 dB'))}${button('reverse', tr('Reverse'))}${button('mono', tr('Mono'), tr('Both sides the same mix'))}</span>
  <span class="wv-group">${button('trimsilence', tr('Trim silence'), tr('Remove what is quieter than -50 dB at both ends of the sound'))}${button('soften', tr('Soften ends'), tr('Fade 5 ms in at the start and out at the end of the sound'))}${button('loophere', tr('Loop here'), tr('Copy code that loops the console\'s sound over the selection'))}</span>
  <span class="wv-group"><label>${tr('Volume %')} ${field('volume', tr('Volume in percent'), 100, 'min="0" max="1000"')}</label>${button('setvolume', tr('Apply'), tr('Apply volume'))}</span>
  <span class="wv-group"><label>${tr('Speed %')} ${field('speed', tr('Speed in percent'), 100, 'min="10" max="1000"')}</label>${button('setspeed', tr('Change'), tr('Change speed and pitch'))}</span>
  <span class="wv-group"><label>${tr('Silence (s)')} ${field('gap', tr('Seconds of silence to insert'), 1, 'min="0" max="600" step="0.1"')}</label>${button('insert', tr('Insert'), tr('Insert silence at the cursor'))}</span>
</div>
<div class="wv-info"><span data-wv="from"></span><span data-wv="length"></span><span data-wv="size"></span><span data-wv="peak"></span></div>`;
  parent.append(root);
  const $ = k => root.querySelector(`[data-wv="${k}"]`), find = s => root.querySelector(s);
  const stage = find('.wv-stage'), canvas = find('canvas'), g = canvas.getContext('2d'), scroll = find('.wv-scroll'), ask = find('.wv-ask'), note = find('.wv-note'), code = find('.wv-code'), meter = find('.wv-meter'), message = find('.wv-message');

  const S = { name: null, data: null, n: 0, levels: [], mono: true, anchor: 0, head: 0, view: 0, spp: 1, whole: true, undo: [], redo: [], from: null, exact: true, convert: false, edited: false };
  let given = null, hidden = true, dirty = false, timer = 0, queue = Promise.resolve(), tickets = 0, pending = null, frame = 0, drag = null;
  let context = null, playing = null, rec = null;
  const A = () => Math.min(S.anchor, S.head), B = () => Math.max(S.anchor, S.head);
  const fail = e => on.error?.(`${S.name}: ${e.message || e}`);
  const say = text => { note.textContent = text; note.hidden = !text; };

  // ---- the pyramid: for each block the lowest and highest value of each side ----
  function build(from = 0, to = S.n) {
    const d = S.data;
    let below = null;
    S.levels = BLOCKS.map((size, L) => {
      const count = Math.ceil(S.n / size), old = S.levels[L], v = new Int16Array(4 * count), eq = new Uint8Array(count);
      if (old) { v.set(old.v.subarray(0, v.length)); eq.set(old.eq.subarray(0, count)); }
      for (let k = Math.floor(from / size); k < Math.min(count, Math.ceil(to / size)); k++) {
        let a = 32767, b = -32768, c = 32767, e = -32768, one = 1;
        if (!below) for (let i = 2 * k * size, end = Math.min(2 * (k + 1) * size, 2 * S.n); i < end; i += 2) {
          const l = d[i], r = d[i + 1]; if (l < a) a = l; if (l > b) b = l; if (r < c) c = r; if (r > e) e = r; if (l !== r) one = 0;
        } else for (let j = k * 8; j < Math.min(k * 8 + 8, below.eq.length); j++) {
          const w = below.v; a = Math.min(a, w[4 * j]); b = Math.max(b, w[4 * j + 1]); c = Math.min(c, w[4 * j + 2]); e = Math.max(e, w[4 * j + 3]); one &= below.eq[j];
        }
        v[4 * k] = a; v[4 * k + 1] = b; v[4 * k + 2] = c; v[4 * k + 3] = e; eq[k] = one;
      }
      return below = { v, eq };
    });
    S.mono = S.levels[S.levels.length - 1].eq.every(x => x);
  }
  function range(side, a, b) {          // exact, taking the biggest blocks that fit
    const d = S.data; let lo = 32767, hi = -32768;
    for (let i = a; i < b;) {
      let L = BLOCKS.length - 1; while (L >= 0 && (i % BLOCKS[L] || i + BLOCKS[L] > b)) L--;
      let x, y;
      if (L < 0) x = y = d[2 * i++ + side];
      else { const v = S.levels[L].v, k = 4 * (i / BLOCKS[L]) + 2 * side; x = v[k]; y = v[k + 1]; i += BLOCKS[L]; }
      if (x < lo) lo = x; if (y > hi) hi = y;
    }
    return [lo, hi];
  }

  // ---- changing the sound ----
  function swap(at, count, put) {       // replace frames, giving back what was there
    const old = S.data.slice(2 * at, 2 * (at + count));
    if (put.length === 2 * count) S.data.set(put, 2 * at); else S.data = edit.splice(S.data, at, count, put);
    S.n = S.data.length / 2; build(at, put.length === 2 * count ? at + count : S.n);
    return old;
  }
  function apply(at, count, put, sel = [at, at + put.length / 2]) {
    stop(); say('');
    if (put.length === 2 * count && same(put, S.data.subarray(2 * at, 2 * (at + count)))) return select(...sel);
    const before = [S.anchor, S.head], old = swap(at, count, put);
    S.undo.push({ at, count: put.length / 2, data: old, sel: before }); S.redo = [];
    let bytes = S.undo.reduce((s, e) => s + e.data.byteLength, 0);
    while (S.undo.length > 1 && (S.undo.length > 100 || bytes > 2e8)) bytes -= S.undo.shift().data.byteLength;
    changed(); select(...sel);
  }
  function travel(back) {
    if (rec || !S.data) return;
    const e = (back ? S.undo : S.redo).pop(); if (!e) return;
    stop(); hideAsk();
    const old = swap(e.at, e.count, e.data);
    (back ? S.redo : S.undo).push({ at: e.at, count: e.data.length / 2, data: old, sel: [S.anchor, S.head] });
    changed(); select(...e.sel);
  }
  function changed() { S.edited = true; dirty = true; clearTimeout(timer); timer = setTimeout(emit, 400); }
  function emit() {
    clearTimeout(timer);
    if (!dirty) return queue;
    dirty = false;
    const bytes = V32AUDIO.wav(S.data), name = S.name;
    given = bytes.slice();
    queue = queue.then(() => on.changed?.(bytes, name)).catch(e => on.error?.(`${name}: ${e.message || e}`));
    return queue;
  }
  // a file that is not a .wav cannot be written back as it was: ask once before the first change
  function guard(then) {
    if (!S.data || rec) return;
    if (!S.convert) return then();
    pending = then;
    ask.querySelector('span').textContent = tr('{0} stays as it is; the edited sound becomes {1}', S.name, S.name.replace(/(\.[^./]*)?$/, '.wav'));
    ask.hidden = false; $('yes').focus();
  }
  function hideAsk() { pending = null; ask.hidden = true; }
  const target = () => A() === B() ? [0, S.n] : [A(), B()];             // without a selection, everything
  const part = (a, b) => S.data.slice(2 * a, 2 * b);
  const onRange = f => guard(() => { const [a, b] = target(); if (b > a) apply(a, b - a, f(part(a, b)), A() === B() ? [S.anchor, S.head] : undefined); });
  const busy = f => { say(tr('Working…')); setTimeout(() => { try { f(); } catch (e) { say(''); fail(e); } }, 30); };      // let the note be seen
  const number = (k, lo, hi) => { const v = parseFloat($(k).value); return Number.isFinite(v) ? clamp(v, lo, hi) : null; };

  const actions = {
    trim: () => guard(() => { if (B() > A()) apply(0, S.n, part(A(), B())); }),
    delete: () => guard(() => { const [a, b] = target(); apply(a, b - a, new Int16Array(0)); }),
    copy: () => { const [a, b] = target(); if (b > a) { clipboard = part(a, b); say(many(b - a, 'Copied {0} sample.', 'Copied {0} samples.')); buttons(); } },
    cut: () => guard(() => { const [a, b] = target(); if (b > a) { clipboard = part(a, b); apply(a, b - a, new Int16Array(0)); } }),
    paste: () => guard(() => { if (clipboard) apply(A(), B() - A(), clipboard); }),
    silence: () => onRange(edit.silence), fadein: () => onRange(edit.fadeIn), fadeout: () => onRange(edit.fadeOut), normalize: () => onRange(edit.normalize), reverse: () => onRange(edit.reverse), mono: () => onRange(edit.mono),
    setvolume: () => { const v = number('volume', 0, 1000); if (v !== null) onRange(s => edit.gain(s, v / 100)); },
    setspeed: () => { const v = number('speed', 10, 1000); if (v !== null && v !== 100) guard(() => busy(() => { const [a, b] = target(); if (b > a) apply(a, b - a, edit.speed(part(a, b), v), A() === B() ? [0, 0] : undefined); else say(''); })); },
    insert: () => { const v = number('gap', 0, 600); if (v) guard(() => apply(A(), 0, new Int16Array(2 * Math.round(v * RATE)))); },
    trimsilence: () => guard(() => {
      const [a, b] = edit.loud(S.data);
      if (a === 0 && b === S.n) return say(tr('There is no silence at either end.'));
      apply(0, S.n, part(a, b), [0, 0]);
    }),
    soften: () => guard(() => { if (S.n) apply(0, S.n, edit.soften(S.data), [S.anchor, S.head]); }),
    loophere: () => {
      const [a, b] = target(); if (b - a < 2 || b - Math.max(a, 1) < 1) return say(tr('Select at least two samples to loop.'));
      const language = on.language?.() || 'c', text = snippet(language, S.name, a, b), title = code.querySelector('span'), pre = code.querySelector('pre');
      pre.textContent = text; code.hidden = false; title.textContent = tr('Loop code');
      const manual = () => { title.textContent = tr('Select the code and copy it'); getSelection().selectAllChildren(pre); };
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => { title.textContent = tr('Copied to the clipboard'); }, manual); else manual();
      $('closecode').focus();
    },
    closecode: () => { code.hidden = true; canvas.focus(); },
    yes: () => { const f = pending; hideAsk(); if (!f) return; S.convert = false; S.name = S.name.replace(/(\.[^./]*)?$/, '.wav'); info(); canvas.focus(); f(); },
    no: () => { hideAsk(); canvas.focus(); },
    undo: () => travel(true), redo: () => travel(false),
    play: () => rec ? finish() : playing ? stop() : play(),
    record: () => rec ? finish() : guard(record),
    in: () => zoom(0.5), out: () => zoom(2), all: () => { S.whole = true; place(); }, zsel: () => { if (B() > A()) { S.whole = false; S.spp = Math.max(CLOSEST, (B() - A()) / width()); S.view = A(); place(); } }
  };

  // ---- the selection and the view ----
  function select(anchor, head = anchor) {
    S.anchor = clamp(Math.round(anchor), 0, S.n); S.head = clamp(Math.round(head), 0, S.n);
    fields(); buttons(); info(); place(); code.hidden = true;
  }
  function fields() {
    const a = A(), b = B(), put = (k, v) => { $(k).value = v; };
    put('t0', +(a / RATE).toFixed(4)); put('t1', +(b / RATE).toFixed(4)); put('s0', a); put('s1', b > a ? b - 1 : '');
  }
  function replay() { if (playing && $('loop').checked && (playing.a !== A() || (B() > A() && playing.b !== B()))) { stop(); play(); } }     // so that loop points can be tried
  function typed(k) {
    let v = parseFloat($(k).value), a = A(), b = B();
    if (!Number.isFinite(v)) return fields();
    if (k === 't0' || k === 't1') v *= RATE;
    v = clamp(Math.round(v), 0, S.n);
    if (k === 't0' || k === 's0') { a = v; b = Math.max(b, a); } else { b = k === 's1' ? Math.min(S.n, v + 1) : v; a = Math.min(a, b); }
    select(a, b); reveal(k === 't0' || k === 's0' ? a : b); replay();
  }
  const width = () => Math.max(1, stage.clientWidth);
  function place() {          // keep the view inside the sound and the scroll bar in step
    const w = width();
    if (S.whole) { S.spp = Math.max(CLOSEST, S.n / w || 1); S.view = 0; }
    S.view = clamp(S.view, 0, Math.max(0, S.n - w * S.spp));
    scroll.max = Math.ceil(Math.max(0, S.n - w * S.spp)); scroll.value = Math.round(S.view); scroll.disabled = +scroll.max === 0;
    redraw();
  }
  function zoom(factor, px) {
    const w = width(), c = A() === B() ? A() : (A() + B()) / 2;
    if (px === undefined) px = c >= S.view && c <= S.view + w * S.spp ? (c - S.view) / S.spp : w / 2;
    const at = S.view + px * S.spp, most = Math.max(CLOSEST, S.n / w);
    S.spp = clamp(S.spp * factor, CLOSEST, most); S.whole = S.spp >= S.n / w; S.view = at - px * S.spp; place();
  }
  function reveal(i) {
    const w = width() * S.spp;
    if (i < S.view) S.view = i; else if (i > S.view + w) S.view = i - w;
    place();
  }

  // ---- showing ----
  function redraw() { if (!frame && !hidden) frame = requestAnimationFrame(draw); }
  function draw() {
    frame = 0;
    const dpr = window.devicePixelRatio || 1, cw = stage.clientWidth, ch = stage.clientHeight;
    if (hidden || !cw || !ch) return;
    const W = Math.round(cw * dpr), H = Math.round(ch * dpr);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    g.clearRect(0, 0, W, H);
    if (!S.data) return;
    const css = getComputedStyle(root), colour = v => css.getPropertyValue(v).trim(), one = Math.max(1, Math.round(dpr));
    const spp = S.spp / dpr, X = i => (i - S.view) / spp, top = Math.round(RULER * dpr), lanes = S.mono ? 1 : 2, tall = (H - top) / lanes;
    g.fillStyle = '#ffffff0a'; g.fillRect(0, 0, W, top);
    if (B() > A()) { g.fillStyle = '#ffd06033'; g.fillRect(X(A()), top, Math.max(one, X(B()) - X(A())), H - top); }
    // ruler
    const nice = [1, 2, 5, 10, 25].map(k => k / RATE).concat([.001, .002, .005, .01, .02, .05, .1, .2, .5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600]);
    const step = nice.find(t => t * RATE / S.spp >= 70) || 3600, places = step >= 1 ? 0 : Math.min(5, Math.ceil(-Math.log10(step) - 1e-9));
    g.font = `${11 * dpr}px system-ui, sans-serif`; g.textBaseline = 'middle';
    for (let k = Math.ceil(S.view / RATE / step); k * step * RATE <= S.view + W * spp; k++) {
      const t = k * step, x = Math.round(X(t * RATE)), m = Math.floor(t / 60);
      g.fillStyle = colour('--line'); g.fillRect(x, 0, one, H);
      const label = t >= 60 ? `${m}:${(t - 60 * m).toFixed(places).padStart(places ? places + 3 : 2, '0')}` : t.toFixed(places) + ' s';
      if (x + 3 * dpr + g.measureText(label).width <= W) { g.fillStyle = colour('--dim'); g.fillText(label, x + 3 * dpr, top / 2); }
    }
    for (let side = 0; side < lanes; side++) {
      const mid = top + tall * (side + .5), amp = tall / 2 - 3 * dpr, Y = v => mid - v / 32768 * amp;
      g.fillStyle = colour('--line'); g.fillRect(0, Math.round(mid), W, one);
      if (side) g.fillRect(0, Math.round(top + tall), W, one);
      g.fillStyle = g.strokeStyle = '#6fd0c0';
      if (spp > 1) for (let x = 0; x < W; x++) {
        const a = Math.floor(S.view + x * spp), b = Math.min(S.n, Math.max(a + 1, Math.floor(S.view + (x + 1) * spp) + 1));       // one frame shared, so that columns join
        if (a >= S.n) break;
        const [lo, hi] = range(side, a, b); g.fillRect(x, Math.round(Y(hi)), 1, Math.max(1, Math.round(Y(lo) - Y(hi))));
      } else {
        const first = Math.max(0, Math.floor(S.view) - 1), last = Math.min(S.n, Math.ceil(S.view + W * spp) + 2), mx = i => X(i + .5);
        g.lineWidth = one; g.beginPath();
        for (let i = first; i < last; i++) g[i === first ? 'moveTo' : 'lineTo'](mx(i), Y(S.data[2 * i + side]));
        g.stroke();
        if (1 / spp >= 5 * dpr) for (let i = first; i < last; i++) g.fillRect(mx(i) - 2 * dpr, Y(S.data[2 * i + side]) - 2 * dpr, 4 * dpr, 4 * dpr);
      }
      if (!S.mono) { g.fillStyle = colour('--dim'); g.fillText(side ? tr('R') : tr('L'), 4 * dpr, top + tall * side + 9 * dpr); }
    }
    g.fillStyle = colour('--mark');
    for (const i of B() > A() ? [A(), B()] : [A()]) g.fillRect(clamp(Math.round(X(i)), 0, W - one), top, one, H - top);
    if (playing) {
      const i = position(); g.fillStyle = '#fff'; g.fillRect(Math.round(X(i)), 0, 2 * one, H);
      canvas.dataset.playhead = Math.round(i); redraw();
    }
  }
  function info() {
    const f = S.from, put = (k, v) => { $(k).textContent = v; };
    if (!S.data) { for (const k of ['from', 'length', 'size', 'peak']) put(k, ''); return; }
    let what = !f ? tr('New recording') : `${/\.vsnd$/i.test(S.name) ? 'VSND' : f.kind}${f.rate ? `, ${f.rate} Hz` : ''}, ${f.channels === 1 ? tr('mono') : f.channels === 2 ? tr('stereo') : tr('{0} channels', f.channels)}`;
    if (f && !S.exact) what = S.edited && !S.convert ? tr('{0}, now 44100 Hz 16-bit stereo', what) : /\.wav$/i.test(S.name) ? tr('{0}, becomes 44100 Hz 16-bit stereo with the first edit', what) : what;
    put('from', what);
    put('length', tr('{0} s, {1} samples', (S.n / RATE).toFixed(3), S.n));
    const bytes = 4 * S.n;
    const size = bytes >= 1048576 ? tr('{0} MB', (bytes / 1048576).toFixed(1)) : tr('{0} KB', Math.ceil(bytes / 1024));
    put('size', bytes > 10485760 ? tr('{0} in the cartridge (large: above 10 MB)', size) : tr('{0} in the cartridge', size));
    const [a, b] = target();
    const p = b > a ? Math.max(...[0, 1].flatMap(c => range(c, a, b).map(Math.abs))) : 0;
    put('peak', p ? tr('Peak {0} dB', (20 * Math.log10(p / 32768)).toFixed(1)) : tr('Peak silent'));
  }
  function buttons() {
    const none = !S.data || !!rec, sel = B() > A();
    for (const b of root.querySelectorAll('.wv-edits button, .wv-edits input, .wv-fields input')) b.disabled = none;
    $('trim').disabled = none || !sel; $('paste').disabled = none || !clipboard; $('zsel').disabled = !sel;
    $('undo').disabled = none || !S.undo.length; $('redo').disabled = none || !S.redo.length;
    $('play').disabled = !rec && (!S.data || !S.n); $('record').disabled = !S.data;
    $('play').textContent = playing || rec ? tr('Stop') : tr('Play'); $('record').textContent = rec ? tr('Stop recording') : tr('Record');
  }

  // ---- playing ----
  const theContext = () => context ||= new AudioContext({ sampleRate: RATE });
  function play() {
    if (!S.data || !S.n || rec) return;
    let a = A(), b = B() > A() ? B() : S.n; if (a >= S.n) a = 0;
    try {
      const c = theContext(); c.resume();
      const buffer = c.createBuffer(2, b - a, RATE);
      for (let side = 0; side < 2; side++) { const out = buffer.getChannelData(side); for (let i = 0; i < b - a; i++) out[i] = S.data[2 * (a + i) + side] / 32768; }
      const source = c.createBufferSource(); source.buffer = buffer; source.loop = $('loop').checked; source.loopStart = 0; source.loopEnd = (b - a) / RATE;
      source.connect(c.destination); source.start();
      playing = { source, a, b, at: c.currentTime };
      source.onended = () => { if (playing?.source === source) stop(); };
    } catch (e) { fail(e); }
    buttons(); redraw();
  }
  function position() { const t = (context.currentTime - playing.at) * RATE, n = playing.b - playing.a; return playing.a + (playing.source.loop ? t % n : Math.min(t, n)); }
  function stop() {
    if (!playing) return;
    const p = playing; playing = null;
    try { p.source.stop(); } catch { /* already over */ }
    p.source.disconnect(); delete canvas.dataset.playhead; buttons(); redraw();
  }

  // ---- recording ----
  const noMicrophone = e => location.protocol === 'file:' && !navigator.mediaDevices ? tr('A page opened from a file cannot use the microphone here; open the IDE from a web server with https.')
    : !window.isSecureContext ? tr('The browser gives the microphone only to https pages (or localhost), and this one is plain http.')
      : e?.name === 'NotAllowedError' ? tr('The microphone is not allowed for this page; allow it in the browser\'s address bar and press Record again.')
        : e?.name === 'NotFoundError' ? tr('No microphone was found on this computer.') : tr('The microphone cannot be used: {0}.', e?.message || tr('this browser does not offer it'));
  async function record() {
    if (rec || !S.data) return;
    stop(); code.hidden = true; say('');
    const take = rec = { chunks: [], frames: 0, at: A(), peak: 0 };
    buttons();
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw null;
      take.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 2 } });
      if (rec !== take) return release(take);
      take.context = theContext();
      try { take.source = take.context.createMediaStreamSource(take.stream); }        // some browsers insist on the microphone's own rate
      catch { take.context = take.own = new AudioContext(); take.source = take.context.createMediaStreamSource(take.stream); }
      take.context.resume(); take.rate = take.context.sampleRate;
      const got = (l, r) => {
        if (rec !== take) return;
        const n = Math.min(l.length, Math.round(LIMIT / RATE * take.rate) - take.frames), chunk = new Int16Array(2 * n);
        for (let i = 0; i < n; i++) { chunk[2 * i] = clip(Math.round(l[i] * 32767)); chunk[2 * i + 1] = clip(Math.round(r[i] * 32767)); }
        take.chunks.push(chunk); take.frames += n; take.peak = Math.max(take.peak * 0.9, edit.peak(chunk) / 32767);
        meter.querySelector('meter').value = take.peak; meter.querySelector('output').textContent = `${(take.frames / take.rate).toFixed(1)} s`;
        if (n < l.length) { finish(); say(tr('Stopped: a recording is at most 5 minutes.')); }
      };
      if (take.context.audioWorklet) {
        const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }));
        try { await take.context.audioWorklet.addModule(url); take.node = new AudioWorkletNode(take.context, 'wv-take'); take.node.port.onmessage = e => got(...e.data); }
        catch { take.node = null; }               // for example a page whose rules forbid blob: scripts
        finally { URL.revokeObjectURL(url); }
      }
      if (rec !== take) return release(take);
      if (!take.node) {
        take.node = take.context.createScriptProcessor(4096, 2, 2);
        take.node.onaudioprocess = e => got(e.inputBuffer.getChannelData(0), e.inputBuffer.getChannelData(1));
      }
      const quiet = take.context.createGain(); quiet.gain.value = 0;           // a node runs only when it leads somewhere
      take.source.connect(take.node); take.node.connect(quiet); quiet.connect(take.context.destination);
      meter.hidden = false; meter.querySelector('output').textContent = '0.0 s';
    } catch (e) {
      if (rec !== take) return;
      rec = null; release(take); buttons(); say(noMicrophone(e));
    }
  }
  function release(take) {
    take.stream?.getTracks().forEach(t => t.stop());
    if (take.node) { take.node.disconnect(); if (take.node.port) take.node.port.onmessage = null; take.node.onaudioprocess = null; }
    take.source?.disconnect(); take.own?.close();
  }
  function finish() {
    const take = rec; if (!take) return;
    rec = null; release(take); meter.hidden = true;
    let all = new Int16Array(2 * take.frames), k = 0;
    for (const c of take.chunks) { all.set(c, k); k += c.length; }
    if (take.frames && take.rate !== RATE) all = edit.speed(all, 100 * take.rate / RATE);
    if (all.length) apply(take.at, 0, all); else buttons();
  }

  // ---- pointer ----
  const under = e => { const x = e.clientX - canvas.getBoundingClientRect().left; return { x, i: clamp(Math.round(S.view + x * S.spp), 0, S.n) }; };
  canvas.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !S.data) return;
    e.preventDefault(); canvas.focus({ preventScroll: true });
    try { canvas.setPointerCapture(e.pointerId); } catch { /* a pointer the browser no longer knows */ }
    const { x, i } = under(e);
    // Shift+click moves whichever end of the selection is nearer
    const anchor = !e.shiftKey ? i : A() === B() ? S.anchor : Math.abs(i - A()) < Math.abs(i - B()) ? B() : A();
    drag = { anchor, x, moved: false };
    select(anchor, i);
  });
  canvas.addEventListener('pointermove', e => {
    if (!drag) return;
    const { x, i } = under(e);
    if (!drag.moved && Math.abs(x - drag.x) < 3) return;          // a shaky click is still a click
    drag.moved = true; select(drag.anchor, i); reveal(i);
  });
  const up = () => { if (drag) { drag = null; replay(); } };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up); canvas.addEventListener('lostpointercapture', up);
  canvas.addEventListener('dblclick', () => { if (S.data) { select(0, S.n); replay(); } });
  canvas.addEventListener('wheel', e => {
    e.preventDefault(); if (!S.data) return;
    const unit = e.deltaMode ? 40 : 1;
    if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) { S.view += (e.deltaX || e.deltaY) * unit * S.spp; place(); }
    else zoom(Math.pow(2, clamp(e.deltaY * unit, -300, 300) / 200), under(e).x);
  }, { passive: false });
  scroll.addEventListener('input', () => { S.view = +scroll.value; redraw(); });

  // ---- keys: only those typed inside the editor, and only ours are kept from the page ----
  root.addEventListener('keydown', e => {
    const t = e.target, k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
    if (hidden || !S.data || e.altKey) return;
    let act = null;
    if (t.matches('input[type=number]')) {
      const which = { volume: 'setvolume', speed: 'setspeed', gap: 'insert' }[t.dataset.wv];
      if (k === 'enter' && !ctrl) act = which ? actions[which] : () => typed(t.dataset.wv);
    } else if (ctrl) {
      act = k === 'z' ? () => travel(!e.shiftKey) : k === 'y' ? () => travel(false) : k === 'a' ? () => { select(0, S.n); replay(); } : k === 'c' && code.hidden ? actions.copy : k === 'x' ? actions.cut : k === 'v' ? actions.paste : null;
    } else {
      const move = to => () => { const i = clamp(Math.round(to), 0, S.n); select(e.shiftKey ? S.anchor : i, i); reveal(i); replay(); };
      const by = Math.max(1, Math.round(S.spp)), sideways = t !== scroll;
      act = k === ' ' && !t.matches('button, input[type=checkbox]') ? actions.play
        : k === '+' || k === '=' ? actions.in : k === '-' ? actions.out
          : k === 'arrowleft' && sideways ? move(e.shiftKey || A() === B() ? S.head - by : A()) : k === 'arrowright' && sideways ? move(e.shiftKey || A() === B() ? S.head + by : B())
            : k === 'home' && sideways ? move(0) : k === 'end' && sideways ? move(S.n)
              : (k === 'delete' || k === 'backspace') && B() > A() ? actions.delete
                : k === 'escape' && (!code.hidden || !ask.hidden || B() > A()) ? () => { if (!code.hidden) actions.closecode(); else if (!ask.hidden) actions.no(); else select(S.head); } : null;
    }
    if (!act) return;
    e.preventDefault(); e.stopPropagation();
    if (!drag) act();
  });
  root.addEventListener('click', e => {
    const b = e.target.closest('button[data-wv]'); if (!b) return;
    actions[b.dataset.wv]?.();
    // after a click with the mouse, keys (Space above all) should go to the sound, not press the button again
    if (e.detail && ask.hidden && code.hidden) canvas.focus({ preventScroll: true });
  });
  root.addEventListener('change', e => {
    const k = e.target.dataset.wv;
    if (['t0', 't1', 's0', 's1'].includes(k)) typed(k);
    if (k === 'loop' && playing) { stop(); play(); }
  });
  new ResizeObserver(() => { if (S.data) place(); }).observe(stage);

  // ---- opening ----
  function open(name, data, from, exact) {
    Object.assign(S, { name, data, n: data ? data.length / 2 : 0, levels: [], undo: [], redo: [], from, exact, convert: !!data && !/\.(wav|vsnd)$/i.test(name), edited: false, anchor: 0, head: 0, view: 0, whole: true });
    if (data) build();
    say(''); hideAsk(); code.hidden = true; message.hidden = !!data; select(0);
  }
  async function decode(bytes) {
    if (bytes.length === 44 && exactWav(bytes)) return { data: new Int16Array(0), from: null };       // one of ours with everything deleted
    const audio = await on.audio(), r = await audio.decode(bytes, name);
    if (r.error === undefined) return { data: r.samples, from: { kind: r.kind, rate: r.from.rate, channels: r.from.channels } };
    if (r.error !== '') throw new Error(r.error);
    // a format the IDE's own decoder does not know (Opus, AAC...): the browser may
    const b = await new OfflineAudioContext(2, 1, RATE).decodeAudioData(bytes.slice().buffer).catch(() => { throw new Error(''); });
    const l = b.getChannelData(0), rr = b.getChannelData(b.numberOfChannels > 1 ? 1 : 0), data = new Int16Array(2 * b.length);
    for (let i = 0; i < b.length; i++) { data[2 * i] = clip(Math.round(l[i] * 32767)); data[2 * i + 1] = clip(Math.round(rr[i] * 32767)); }
    return { data, from: { kind: tr('Read by the browser'), rate: 0, channels: b.numberOfChannels } };
  }
  async function show(name, bytes) {
    const ticket = ++tickets; finish(); stop(); await emit();
    hidden = false;
    if (S.data && name === S.name && given && same(bytes, given)) { place(); return; }
    let got = null, why = '';
    try { got = await decode(bytes); }
    catch (e) { why = tr('{0} cannot be read. {1}{2} Save it as a WAV file in a sound program and add that.', name, seems(bytes), e.message ? ` (${e.message})` : ''); }
    if (ticket !== tickets) return;
    finish(); emit();            // what was changed while this one was being read still belongs to the last one
    given = bytes.slice();
    message.textContent = why;
    open(name, got?.data || null, got?.from || null, !got || exactWav(bytes));
    if (why) { message.hidden = false; }
  }
  function blank(name = 'recording.wav') {
    ++tickets; finish(); stop(); emit();
    hidden = false; given = null;
    open(name, new Int16Array(0), null, true);
    canvas.focus({ preventScroll: true });
  }
  function hide() { finish(); stop(); emit(); hidden = true; drag = null; cancelAnimationFrame(frame); frame = 0; }
  buttons();
  return { show, blank, hide, flush: async () => { await emit(); }, samples: () => S.data };
}
return { make, edit };
})();
if (typeof module !== 'undefined') module.exports = V32WAVE;
