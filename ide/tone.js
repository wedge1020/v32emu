// The IDE's music and sound-effect editor for .tone files (format: V32SYNTH).
//
//   const editor = V32TONE.make(parent, { audio(), changed(text, name), error(text), wav(bytes, name), edit(name, line) });
//   editor.show('tunes.tone', text);   ...   await editor.flush();   editor.hide();   editor.text();
//
// The text is the truth. Every operation below is "text in, text out" and rewrites only the lines it has to, so comments,
// spacing and everything not touched stay byte for byte. The pure half (no DOM) is first.
if (typeof V32LANG === 'undefined') globalThis.V32LANG = require('../lang/lang.js');
const V32TONE = (() => {
const { tr, many } = V32LANG;

const WHOLE = 322560, KEYS = { wave: 'square', vol: '0.5', adsr: '0,0,1,4', vibrato: '0,0,0', slide: '0', detune: '0', pitch: '', arp: '', arpspeed: '2' };
const WAVES = 'sine triangle nestri saw square pulse25 pulse12 noise pnoise epiano organ strings reed flute brass marimba choir'.split(' ');
const ALIAS = { env: 'adsr', vib: 'vibrato' }, SEMI = [9, 11, 0, 2, 4, 5, 7], NAMES = 'c c+ d d+ e f f+ g g+ a a+ b'.split(' ');
const noteName = n => NAMES[n % 12].replace('+', '#') + (Math.floor(n / 12) - 1);

// ---- the file as lines ----
const join = L => L.map(l => l.s + l.cr).join('\n');
const split = text => String(text).split('\n').map(s => s.endsWith('\r') ? { s: s.slice(0, -1), cr: '\r' } : { s, cr: '' });
const cutAt = s => { if (s.trimStart().startsWith('#')) return 0; const m = /;|\/\//.exec(s); return m ? m.index : s.length; };

// what is where: instruments and their settings, songs and effects and the pieces of their channel lines
function lines(text) {
  const L = split(text), insts = [], songs = [];
  let cur = null, tempo = 120;
  L.forEach((l, i) => {
    const code = l.s.slice(0, cutAt(l.s)), words = [...code.matchAll(/\S+/g)].map(m => ({ w: m[0], at: m.index, end: m.index + m[0].length }));
    if (!words.length) return;
    const first = words[0].w;
    if (!cur) {
      if (first === 'tempo') tempo = parseInt(words[1]?.w, 10) || tempo;
      else if ((first === 'instrument' || first === 'inst') && words[1]) {
        const keys = {}, values = { ...KEYS };
        for (const t of words.slice(2)) {
          const eq = t.w.indexOf('='); if (eq < 0) continue;
          const k = ALIAS[t.w.slice(0, eq)] || t.w.slice(0, eq), v = t.w.slice(eq + 1);
          keys[k] = { at: t.at, val: t.at + eq + 1, end: t.end }; values[k] = k === 'wave' ? { pulse75: 'pulse25', pulse50: 'square' }[v] || v : v;
        }
        insts.push({ name: words[1].w, line: i, keys, values, code });
      } else if ((first === 'song' || first === 'sfx') && words[1]) {
        const own = words.slice(2).find(t => t.w.startsWith('tempo='));
        cur = { name: words[1].w, sfx: first === 'sfx', loop: words.slice(2).some(t => t.w === 'loop'), head: i, end: -1, fileTempo: tempo, tempo: own ? parseInt(own.w.slice(6), 10) || tempo : tempo, ch: [] };
        songs.push(cur);
      }
    } else if (first === 'end') { cur.end = i; cur.ninst = insts.length; cur = null; }
    else {
      const m = /^(\s*)(\d{1,2}|[A-Za-z])\s?:/.exec(code); if (!m) return;
      const k = /\d/.test(m[2]) ? +m[2] - 1 : m[2].toUpperCase().charCodeAt(0) - 65;
      if (k < 0 || k > 7) return;
      let from = m[0].length, to = code.length;
      while (from < to && /\s/.test(l.s[from])) from++;
      while (to > from && /\s/.test(l.s[to - 1])) to--;
      (cur.ch[k] ||= { k, label: m[2], segs: [] }).segs.push({ line: i, from, to });
    }
  });
  for (const s of songs) s.ninst ??= insts.length;
  return { L, insts, songs };
}
const bodies = (doc, c) => c.segs.map(s => doc.L[s.line].s.slice(s.from, s.to));

// ---- MML: the same reading the compiler does, kept as note values so that it can be written back ----
function expand(s, depth = 0) {          // [ ]N, with the compiler's care that a bracket ends an "@name"
  let out = '', bracket = depth > 0;
  for (let i = 0; i < s.length;) {
    if (s[i] === '[') {
      let level = 1, j = i + 1; while (j < s.length && level) { if (s[j] === '[') level++; else if (s[j] === ']') level--; j++; }
      if (level) throw new Error(tr("'[' without its ']'"));
      const inner = s.slice(i + 1, j - 1); let times = 2;
      const m = /^\d+/.exec(s.slice(j)); if (m) { times = +m[0]; j += m[0].length; }
      if (times < 1 || times > 256) throw new Error(tr('repeat count must be 1..256'));
      if (depth >= 16) throw new Error(tr('repeats nested too deep'));
      const once = expand(inner, depth + 1);
      for (let t = 0; t < times; t++) out += (/^\w/.test(once) && /@\w+$/.test(out) ? ' ' : '') + once;
      if (out.length > 4e5) throw new Error(tr('the repeats make this channel too long'));
      i = j; bracket = true;
    } else if (s[i] === ']') throw new Error(tr("']' without its '['"));
    else { if (bracket && /\w/.test(s[i]) && /@\w+$/.test(out)) out += ' '; out += s[i++]; bracket = false; }
  }
  return out;
}
const value = (n, dots = 0) => { let w = 1 / n, add = w; while (dots--) { add /= 2; w += add; } return w; };

// -> { items: [{ note (0 rest), inst, vol, dur, gate, parts: [{ w, q, t }] }], loop, frames, error }
function mml(source, { tempo = 120, insts = [] } = {}) {
  const items = []; let loop = -1, oct = 4, vol = 15, q = 8, inst = 0, len = 0.25, transpose = 0, t = 0, tie = false, p = 0, s = '';
  const eat = re => { re.lastIndex = p; const m = re.exec(s); if (!m) return null; p = re.lastIndex; return m[0]; };
  const int = d => { const m = eat(/\d+/y); return m === null ? d : +m; };
  const length = d => { const m = eat(/\d+/y); let w = m === null ? d : 1 / Math.max(1, +m), add = w; while (s[p] === '.') { add /= 2; w += add; p++; } return w; };
  const emit = (note, w, tied) => {
    const frames = w * 4 * 3600 / tempo, dur = Math.round(t + frames) - Math.round(t), part = { w, q, t: tempo }, last = items[items.length - 1];
    t += frames;
    if (dur < 1) return;
    if (tied && last && last.note === note) {
      const held = last.gate === last.dur; last.dur += dur; last.parts.push(part);
      last.gate = held || q >= 8 ? last.dur : Math.max(1, Math.round(last.dur * q / 8));
      return;
    }
    if (!note && last && !last.note && !tied) { last.dur += dur; last.parts.push(part); return; }
    items.push({ note, inst, vol, dur, gate: !note ? 0 : q < 8 ? Math.max(1, Math.round(dur * q / 8)) : dur, parts: [part] });
  };
  const fail = m => { throw new Error(m); };
  try {
    s = expand(source);
    while (p < s.length) {
      if (/[\s|]/.test(s[p])) { p++; continue; }
      const raw = s[p++], c = raw.toLowerCase();
      if (c >= 'a' && c <= 'g') {
        let n = (oct + 1) * 12 + SEMI[c.charCodeAt(0) - 97];
        while (p < s.length && '+#-'.includes(s[p])) n += s[p++] === '-' ? -1 : 1;
        const w = length(len); n += transpose; if (n < 1 || n > 127) fail(tr('note out of range (MIDI 1..127)'));
        emit(n, w, tie); tie = false;
      } else if (c === 'r' || c === 'p') { emit(0, length(len), false); tie = false; }
      else if (c === 'n') { const n = int(-1); let w = len; if (s[p] === ',') { p++; w = length(len); } if (n < 0 || n > 127) fail(tr('n takes a MIDI note 0..127')); emit(n, w, tie); tie = false; }
      else if (c === '&') tie = true;
      else if (c === '^') { const w = length(len); if (items.length) emit(items[items.length - 1].note, w, true); tie = false; }
      else if (c === 'o') { oct = int(4); if (oct > 9) fail(tr('octave must be 0..9')); }
      else if (c === '>') oct++;
      else if (c === '<') oct--;
      else if (c === 'l') len = length(len);
      else if (c === 'v') { vol = int(15); if (vol > 15) fail(tr('v takes 0..15')); }
      else if (c === 'q') { q = int(8); if (q < 1 || q > 8) fail(tr('q takes 1..8 (eighths of each note that sound)')); }
      else if (c === 't') { tempo = int(120); if (tempo < 1 || tempo > 999) fail(tr('t takes 1..999 BPM')); }
      else if (c === 'k') { const neg = s[p] === '-'; if (neg) p++; transpose = int(0) * (neg ? -1 : 1); }
      else if (c === 'm') { const m = (s[p] || '').toLowerCase(); if (m === 'n') q = 7; else if (m === 'l') q = 8; else if (m === 's') q = 6; else if (m !== 'f' && m !== 'b') fail(tr("unknown 'm{0}' (MN, ML, MS)", s[p] || '')); p++; }
      else if (c === '@') {
        const name = eat(/\w{0,31}/y); let i = insts.indexOf(name);
        if (i < 0 && /^\d/.test(name)) { const n = parseInt(name, 10); i = n < insts.length ? n : -1; }
        if (i < 0) fail(tr("unknown instrument '@{0}'", name)); inst = i;
      } else if (c === '$') loop = items.length;
      else fail(tr("unexpected '{0}' in MML", raw));
    }
  } catch (e) { return { items, loop, frames: Math.round(t), error: e.message }; }
  return { items, loop, frames: Math.round(t), error: null };
}
const events = m => m.items.map(e => [e.note, e.inst, e.vol, e.dur, e.gate]);
const read = (doc, song, k) => mml(bodies(doc, song.ch[k]).join(' '), { tempo: song.tempo, insts: doc.insts.slice(0, song.ninst).map(i => i.name) });

// ---- writing a channel out as plain MML ----
function lengthText(w, def) {
  for (let d = 0; d < 4; d++) if (value(def, d) === w) return '.'.repeat(d);
  for (let d = 0; d < 4; d++) for (let n = 1; n <= 256; n++) if (value(n, d) === w) return n + '.'.repeat(d);
  return null;
}
// compound dotted defaults ("l8." then "c.") have no single spelling: break them into plain values
function pieces(w) { const out = []; for (let n = 1; n <= 256 && w > 1e-9; n *= 2) while (w >= 1 / n - 1e-9) { out.push(1 / n); w -= 1 / n; } return out; }

function write(items, loop, { tempo, insts }) {
  const count = new Map();
  for (const it of items) for (const p of it.parts) { const n = Math.round(1 / p.w); if (n >= 1 && n <= 64 && value(n) === p.w) count.set(n, (count.get(n) || 0) + 1); }
  let def = 4, best = count.get(4) || 0;
  for (const [n, c] of count) if (c > best) { def = n; best = c; }
  const out = [], st = { t: tempo, q: 8, v: 15, o: null, i: null };
  let line = def === 4 ? [] : ['l' + def], pos = 0, bars = 0;
  const wrap = () => { if (line.length) out.push(line.join(' ')); line = []; bars = 0; };
  items.forEach((it, i) => {
    if (i === loop) line.push('$');
    let tied = false;
    for (const p of it.parts) for (const w of lengthText(p.w, def) === null ? pieces(p.w) : [p.w]) {
      if (it.note && tied) line[line.length - 1] += '&';          // on the note it ties from, before any bar line
      if (pos > 1e-9 && Math.abs(pos - Math.round(pos)) < 1e-9) {
        bars++; if (bars >= 4 || line.join(' ').length > 72) { line.push('|'); wrap(); } else line.push('|');
      } else if (line.join(' ').length > 120) wrap();
      let cmd = '';
      if (p.t !== st.t) { line.push('t' + p.t); st.t = p.t; }
      if (it.note ? it.inst !== st.i : it.inst !== (st.i ?? 0)) { line.push('@' + insts[it.inst]); st.i = it.inst; }         // rests carry them too
      if (it.vol !== st.v) { line.push('v' + it.vol); st.v = it.vol; }
      if (it.note && p.q !== st.q) { line.push('q' + p.q); st.q = p.q; }
      const len = lengthText(w, def);
      if (!it.note) cmd = 'r' + len;
      else if (it.note < 12) cmd = `n${it.note},${len === '' || len[0] === '.' ? def + len : len}`;
      else {
        const oct = Math.floor(it.note / 12) - 1;
        if (st.o === null) line.push('o' + oct); else if (oct === st.o + 1) cmd = '>'; else if (oct === st.o - 1) cmd = '<'; else if (oct !== st.o) line.push('o' + oct);
        st.o = oct; cmd += NAMES[it.note % 12] + len;
      }
      line.push(cmd); tied = true; pos += w;
    }
  });
  if (loop >= 0 && loop >= items.length) line.push('$');
  wrap();
  return out.length ? out : [''];
}

// put new text on a channel's lines: lines that stay the same are left alone, new ones go among them, spare ones are removed (comments stay)
function setChannel(text, si, k, body) {
  const doc = lines(text), L = doc.L, segs = doc.songs[si].ch[k].segs, old = bodies(doc, doc.songs[si].ch[k]);
  const prefix = g => { const p = L[g.line].s.slice(0, g.from); return p.endsWith(':') ? p + ' ' : p; };
  body = body.length ? body : [''];
  let head = 0, tail = 0;
  while (head < old.length && head < body.length && old[head] === body[head].trim()) head++;
  while (tail < old.length - head && tail < body.length - head && old[old.length - 1 - tail] === body[body.length - 1 - tail].trim()) tail++;
  const from = segs.slice(head, segs.length - tail), to = body.slice(head, body.length - tail), like = from[from.length - 1] || segs[Math.max(0, head - 1)];
  const made = to.slice(from.length).map(b => ({ s: prefix(like) + b, cr: L[like.line].cr }));
  if (made.length) L.splice(from.length || head ? like.line + 1 : like.line, 0, ...made);
  for (let i = from.length - 1; i >= 0; i--) {
    const g = from[i], was = L[g.line].s, rest = was.slice(g.to);
    if (i < to.length) L[g.line].s = prefix(g) + to[i] + rest;
    else if (rest.trim()) L[g.line].s = /^\s*/.exec(was)[0] + rest.trim();
    else L.splice(g.line, 1);
  }
  return join(L);
}
const needsAsking = s => /[\[\]tkqn&^|m]/i.test(s.replace(/@\w+/g, ''));
const canonical = (doc, si, k) => { const s = doc.songs[si], m = read(doc, s, k); return !m.error && write(m.items, m.loop, { tempo: s.tempo, insts: doc.insts.map(i => i.name) }).join('\n') === bodies(doc, s.ch[k]).join('\n'); };
function why(body, label) {
  const s = body.replace(/@\w+/g, '');
  return /[\[\]]/.test(s) ? tr('Channel {0} has repeats.', label) : /t/i.test(s) ? tr('Channel {0} changes tempo.', label) : /[&^]/.test(s) ? tr('Channel {0} has ties.', label) : /q|m/i.test(s) ? tr('Channel {0} sets note gates.', label) : /[kn]/i.test(s) ? tr('Channel {0} has transposed or numbered notes.', label) : tr('Channel {0} has bar lines laid out by hand.', label);
}

// ---- editing notes: in ticks (note values), never in frames ----
function model(m, tempo) {          // items with their place in ticks, the tempo changes, and the frame of every boundary
  let tick = 0, frame = 0, t = tempo;
  const tempos = [[0, tempo]], map = [[0, 0]], notes = [];
  for (const it of m.items) {
    const start = tick;
    for (const p of it.parts) { if (p.t !== t) { t = p.t; tempos.push([tick, t]); } tick += Math.round(p.w * WHOLE); frame += p.w * 14400 / p.t; map.push([tick, frame]); }
    notes.push({ ...it, start, len: tick - start });
  }
  const conv = (x, from) => {
    let i = 1; while (i < map.length && map[i][from] < x) i++;
    if (i < map.length) { const a = map[i - 1], b = map[i]; return a[1 - from] + (x - a[from]) * (b[1 - from] - a[1 - from]) / (b[from] - a[from] || 1); }
    const a = map[map.length - 1], per = 14400 / t / WHOLE; return a[1 - from] + (x - a[from]) * (from ? 1 / per : per);
  };
  const loopTick = m.loop < 0 ? -1 : m.loop < notes.length ? notes[m.loop].start : tick;
  return { notes, total: tick, loopTick, tempos, frameOf: x => conv(x, 0), tickOf: f => conv(f, 1), tempoAt: x => tempos.filter(p => p[0] <= x).pop()[1] };
}
// a stretch of time as note values, broken at bar lines and tempo changes
function values(a, b, M, q) {
  const out = [];
  while (a < b) {
    const t = M.tempoAt(a), stop = Math.min(b, (Math.floor(a / WHOLE) + 1) * WHOLE, ...M.tempos.filter(p => p[0] > a).map(p => p[0]));
    let rest = stop - a;
    while (rest > 0) {
      let best = null;
      for (const n of rest % (WHOLE / 64) ? [1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64, 96] : [1, 2, 4, 8, 16, 32, 64]) for (let d = 0; d < 2; d++) {
        const size = Math.round(value(n, d) * WHOLE); if (size <= rest && (!best || size > best.size)) best = { size, w: value(n, d) };
      }
      best ||= { size: rest, w: value(Math.min(256, Math.max(1, Math.round(WHOLE / rest)))) };
      out.push({ w: best.w, q, t }); rest -= best.size;
    }
    a = stop;
  }
  return out;
}
// remove: start ticks of notes to take out; add: [{ start, len, note, inst, vol, q, parts? }]. -> { items, loop }
function change(M, remove, add) {
  const sounding = e => e.note && e.vol;
  let notes = M.notes.filter(e => sounding(e) && !remove.has(e.start)).map(e => ({ ...e }));
  for (const n of add) {
    const a = n.start, b = n.start + n.len;
    notes = notes.flatMap(e => {
      const s = e.start, f = e.start + e.len;
      if (f <= a || s >= b) return [e];
      if (s < a) return [{ ...e, len: a - s, parts: null }];
      return f > b ? [{ ...e, start: b, len: f - b, parts: null }] : [];
    });
    notes.push({ ...n });
  }
  notes.sort((x, y) => x.start - y.start);
  let end = M.total;
  for (const n of notes) if (n.start + n.len > end) end = Math.ceil((n.start + n.len) / WHOLE) * WHOLE;
  const items = []; let at = 0;
  const rest = (a, b) => {
    if (M.loopTick > a && M.loopTick < b) { rest(a, M.loopTick); rest(M.loopTick, b); return; }
    const old = M.notes.find(e => !sounding(e) && e.start === a && e.len === b - a);
    const like = old || items[items.length - 1] || M.notes[0] || { inst: 0, vol: 15 };
    items.push({ note: 0, inst: like.inst, vol: old || like.vol ? like.vol : 15, parts: old && !old.note ? old.parts : values(a, b, M, 8), start: a, len: b - a });
  };
  for (const n of notes) {
    if (n.start > at) rest(at, n.start);
    const old = n.parts && n.parts.reduce((s, p) => s + Math.round(p.w * WHOLE), 0) === n.len;
    items.push({ ...n, parts: old ? n.parts : values(n.start, n.start + n.len, M, n.q || n.parts?.[0].q || 8) });
    at = n.start + n.len;
  }
  if (end > at) rest(at, end);
  let loop = M.loopTick < 0 ? -1 : items.findIndex(e => e.start >= M.loopTick);
  if (M.loopTick >= 0 && loop < 0) loop = items.length;
  // two rests in a row are one to the compiler, which would lose the loop point: a silent note keeps them apart
  if (loop > 0 && loop < items.length && !items[loop].note && !items[loop - 1].note) items[loop] = { ...items[loop], note: 60, vol: 0 };
  return { items, loop };
}
function setNotes(text, si, k, remove, add) {
  const doc = lines(text), song = doc.songs[si], m = read(doc, song, k);
  if (m.error) return text;
  const r = change(model(m, song.tempo), remove, add);
  return setChannel(text, si, k, write(r.items, r.loop, { tempo: song.tempo, insts: doc.insts.map(i => i.name) }));
}
const writeOut = (text, si, k) => { const doc = lines(text), s = doc.songs[si], m = read(doc, s, k); return m.error ? text : setChannel(text, si, k, write(m.items, m.loop, { tempo: s.tempo, insts: doc.insts.map(i => i.name) })); };

// ---- instruments ----
// set one setting; drop: take the key off the line when the new value is the default
function setKey(text, name, key, val, drop = false) {
  const doc = lines(text), it = doc.insts.find(i => i.name === name), l = doc.L[it.line], k = it.keys[key];
  let s = l.s;
  if (val === '' || drop && val === KEYS[key]) {
    if (!k) return text;
    let a = k.at; while (a > 0 && /\s/.test(s[a - 1])) a--;
    s = s.slice(0, a) + s.slice(k.end);
  } else if (k) {
    let tail = s.slice(k.end); const grew = val.length - (k.end - k.val), gap = /^ */.exec(tail)[0].length;
    if (gap > 1 && tail.trim()) tail = ' '.repeat(Math.max(1, gap - grew)) + tail.slice(gap);      // keep the columns lined up
    s = s.slice(0, k.val) + val + tail;
  } else { const at = it.code.trimEnd().length; s = s.slice(0, at) + ` ${key}=${val}` + s.slice(at); }
  l.s = s;
  return join(doc.L);
}
function mapRefs(text, f) {          // every "@x" on a channel line becomes f(x, song)
  const doc = lines(text);
  for (const s of doc.songs) for (const c of s.ch) for (const g of c?.segs || []) {
    const l = doc.L[g.line]; l.s = l.s.slice(0, g.from) + l.s.slice(g.from, g.to).replace(/@(\w+)/g, (all, x) => '@' + f(x, s)) + l.s.slice(g.to);
  }
  return join(doc.L);
}
const refersTo = (doc, x) => /^\d/.test(x) ? doc.insts[parseInt(x, 10)]?.name : x;
function usedBy(text, name) {
  const doc = lines(text), out = [];
  for (const s of doc.songs) for (const c of s.ch) if (c && [...bodies(doc, c).join(' ').matchAll(/@(\w+)/g)].some(m => refersTo(doc, m[1]) === name)) out.push(tr('{0} channel {1}', s.name, c.label));
  // a channel that never says "@" plays instrument 0
  if (doc.insts[0]?.name === name) for (const s of doc.songs) for (const c of s.ch) if (c) { const m = read(doc, s, c.k), label = tr('{0} channel {1}', s.name, c.label); if (!out.includes(label) && m.items.some(e => e.note && e.inst === 0)) out.push(label); }
  return out;
}
const unique = (doc, want, extra = []) => {
  let base = String(want).replace(/\W/g, '_').replace(/^(?=\d|$)/, '_').slice(0, 28), n = base, k = 2;
  const used = new Set([...doc.insts, ...doc.songs].map(x => x.name).concat(extra));
  while (used.has(n)) n = base + k++;
  return n;
};
function rename(text, old, name) {
  const doc = lines(text), it = [...doc.insts, ...doc.songs].find(x => x.name === old), l = doc.L[it.line ?? it.head];
  l.s = l.s.replace(/^(\s*\S+\s+)(\S+)/, (a, pre) => pre + name);
  const out = join(doc.L);
  return it.keys ? mapRefs(out, x => x === old ? name : x) : out;
}
// new instruments go above the first song so that every song can use them; numbered "@n" that would shift are given names
function addInstrument(text, line) {
  const doc = lines(text), first = doc.songs[0]?.head ?? Infinity, above = doc.insts.filter(i => i.line < first);
  if (above.length < doc.insts.length) text = mapRefs(text, x => /^\d/.test(x) && parseInt(x, 10) >= above.length ? refersTo(doc, x) : x);
  const L = split(text);
  let at = above.length ? above[above.length - 1].line + 1 : first;
  if (at === Infinity) at = L[L.length - 1].s === '' ? L.length - 1 : L.length;
  L.splice(at, 0, { s: line, cr: L[0].cr });
  return join(L);
}
function remove(text, name) {          // an instrument that is used stays: the caller checks usedBy first
  const doc = lines(text), i = doc.insts.findIndex(x => x.name === name);
  if (i >= 0) {
    text = mapRefs(text, x => /^\d/.test(x) && parseInt(x, 10) >= i ? refersTo(doc, x) : x);
    const L = split(text); L.splice(doc.insts[i].line, 1); return join(L);
  }
  const s = doc.songs.find(x => x.name === name), L = doc.L, end = s.end < 0 ? L.length - 1 : s.end;
  L.splice(s.head, end - s.head + 1);
  if (L[s.head]?.s === '' && L[s.head - 1]?.s === '' && s.head < L.length - 1) L.splice(s.head, 1);
  return join(L);
}
const append = (text, block) => { const t = String(text); return t + (!t ? '' : t.endsWith('\n\n') ? '' : t.endsWith('\n') ? '\n' : '\n\n') + block; };
function duplicate(text, name) {
  const doc = lines(text), it = doc.insts.find(x => x.name === name), n = unique(doc, name);
  if (it) return { name: n, text: addInstrument(text, doc.L[it.line].s.replace(/^(\s*\S+\s+)(\S+)/, (a, pre) => pre + n)) };
  const s = doc.songs.find(x => x.name === name), block = doc.L.slice(s.head, (s.end < 0 ? doc.L.length - 1 : s.end) + 1).map(l => ({ ...l }));
  block[0].s = block[0].s.replace(/^(\s*\S+\s+)(\S+)/, (a, pre) => pre + n);
  doc.L.splice((s.end < 0 ? doc.L.length - 1 : s.end) + 1, 0, { s: '', cr: block[0].cr }, ...block);
  return { name: n, text: join(doc.L) };
}
function setHeader(text, si, { loop, tempo }) {
  const doc = lines(text), s = doc.songs[si], l = doc.L[s.head];
  let code = l.s.slice(0, cutAt(l.s)), tail = l.s.slice(code.length), pad = /\s*$/.exec(code)[0]; code = code.trimEnd();
  if (loop !== undefined && loop !== s.loop) code = loop ? code.replace(/^(\s*\S+\s+\S+)/, '$1 loop') : code.replace(/\s+loop(?!\S)/g, '');
  if (tempo !== undefined) code = /tempo=\S+/.test(code) ? code.replace(/tempo=\S+/, 'tempo=' + tempo) : tempo === s.fileTempo ? code : code + ' tempo=' + tempo;
  l.s = code + pad + tail;
  return join(doc.L);
}
function addChannel(text, si) {
  const doc = lines(text), s = doc.songs[si], L = doc.L;
  let k = 0; while (k < 8 && s.ch[k]) k++;
  if (k > 7 || s.end < 0) return text;
  const any = s.ch.find(Boolean), indent = any ? /^\s*/.exec(L[any.segs[0].line].s)[0] : '', label = any && /[A-Za-z]/.test(any.label) ? 'ABCDEFGH'[k] : k + 1;
  L.splice(s.end, 0, { s: `${indent}${label}: ${doc.insts.length ? '@' + doc.insts[0].name : ''}`, cr: L[s.end].cr });
  return join(L);
}
function removeChannel(text, si, k) {
  const doc = lines(text);
  for (const g of [...doc.songs[si].ch[k].segs].reverse()) doc.L.splice(g.line, 1);
  return join(doc.L);
}
function addSong(text, sfx) {
  const doc = lines(text);
  if (!doc.insts.length) text = addInstrument(text, 'instrument lead wave=pulse25 vol=0.5 adsr=1,8,0.6,8');
  const d = lines(text), name = unique(d, sfx ? 'effect' : 'song'), inst = d.insts[0].name;
  return { name, text: append(text, sfx ? `sfx ${name}\n1: @${inst} o5 l16 c e g\nend\n` : `song ${name} loop\n1: @${inst} l4 o4 c e g e\nend\n`) };
}
// an imported song, its names changed where this file already has them
// the file that blank() makes, also if it was made in another language: its comments do not count
const bare = t => t.replace(/^[ \t]*[;#].*$/gm, '').replace(/[ \t]+[;#] .*$/gm, '').replace(/\s+/g, ' '), untouched = t => bare(t) === bare(blank());
// The importer calls every song `main`. Beside other songs it is better called as its file is
function songNamed(made, file) {
  const n = file.replace(/\.[^.]*$/, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w]+/g, '_').replace(/^_+|_+$/g, '').replace(/^(?=\d)/, 'song_');
  return n ? made.replace(/^song main\b/m, () => 'song ' + unique(lines(made), n, [])) : made;
}
function addImport(text, made) {
  if (!text.trim() || untouched(text)) return made;
  const have = lines(text), got = lines(made), taken = [], names = new Map();
  for (const x of [...got.insts, ...got.songs]) { const n = unique(have, x.name, taken); taken.push(n); names.set(x.name, n); }
  let out = mapRefs(made, x => names.get(x) || x);
  const L = split(out);
  for (const x of [...got.insts, ...got.songs]) { const l = L[x.line ?? x.head]; l.s = l.s.replace(/^(\s*\S+\s+)(\S+)/, (a, pre) => pre + names.get(x.name)); }
  return append(text, join(L));
}
const blank = () => `# ${tr('A starter tune. Instruments first, then songs and sound effects.')}
tempo 112

#             ${tr('wave           volume   attack,decay,sustain,release (frames)')}
instrument lead wave=pulse25 vol=0.35 adsr=1,8,0.6,10 vibrato=0.12,5.5,16
instrument bass wave=nestri  vol=0.55 adsr=0,4,0.8,4
instrument kick wave=sine    vol=0.6  adsr=0,7,0,0 slide=-1.6 pitch=c3
instrument hat  wave=noise   vol=0.14 adsr=0,3,0,0 pitch=c8
instrument zap  wave=saw     vol=0.35 adsr=0,12,0,0 slide=-1.5

# ${tr('four bars: C, Am, F, G')}
song theme loop
1: @lead l8 o5 q7 e g >c< g e4 g4 | a >c e c< a4 >c4< | f a >c< a f4 a4 | g b >d< b g4 d4
2: @bass o2 q6 c4 g4 >c4< g4 | <a4 >e4 a4 e4 | <f4 >c4 f4 c4 | <g4 >d4 g4 d4
3: @kick o3 l4 [c r c r]4
4: @hat o8 l8 [r c r c r c r c]4
end

sfx coin
1: @lead o6 l32 b >e8
end

sfx hurt
1: @zap o5 l8 c
end
`;
const pure = { make, blank, lines, mml, events, read, write, writeOut, setChannel, setNotes, model, setKey, rename, addInstrument, remove, usedBy, duplicate, setHeader, addChannel, removeChannel, addSong, addImport, songNamed, needsAsking, canonical, WHOLE };

// ---- the editor ----
const COLORS = ['#ffd060', '#5fcde4', '#99e550', '#ff7a6e', '#c79bff', '#ff9f43', '#6e9bff', '#f28fd0'];
const PIANO = 'zsxdcvgbhnjm,'.split(''), UPPER = 'q2w3er5t6y7ui'.split('');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), num = v => String(Math.round(v * 1000) / 1000), secs = f => (f / 60).toFixed(2);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function make(parent, on = {}) {
  const button = (act, label, inside = label, more = '') => `<button type="button" data-tn="${act}" aria-label="${label}" title="${label}" ${more}>${inside}</button>`;
  const slider = (key, label, lo, hi, step) => `<div class="tn-slide"><span>${label}</span><input type="range" data-key="${key}" aria-label="${label}" min="${lo}" max="${hi}" step="${step}"><input type="number" data-key="${key}" aria-label="${tr('{0}, number', label)}" step="${step}"></div>`;
  const select = (key, label, list, at) => `<label><span${key === 'len' ? ' class="tn-long"' : ''}>${label}</span> <select title="${label}" data-tn="${key}" aria-label="${label}">${list.map(([v, t]) => `<option value="${v}"${v === at ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`;
  const root = document.createElement('div');
  root.className = 'tn-root';
  root.innerHTML = `
<div class="tn-bar" role="toolbar" aria-label="${tr('Transport')}">
  <span class="tn-group">${button('play', tr('Play'), `&#9654; ${tr('Play')}`)}${button('stop', tr('Stop'), `&#9632; ${tr('Stop')}`)}<label><input type="checkbox" data-tn="loop" aria-label="${tr('Loop playback')}"> ${tr('Loop')}</label><output data-tn="pos" aria-label="${tr('Position')}">0.00 s</output></span>
  <span class="tn-group tn-right">${button('undo', tr('Undo'))}${button('redo', tr('Redo'))}${button('import', tr('Import MIDI'), tr('Import MIDI…'))}${button('wav', tr('Save as WAV'))}${on.edit ? button('text', tr('Open as text'), tr('Text')) : ''}</span>
  <input type="file" data-tn="file" accept=".mid,.midi,audio/midi" aria-label="${tr('MIDI file')}" hidden>
</div>
<div class="tn-info"><span data-tn="info"></span><span data-tn="warn" role="status"></span></div>
<div class="tn-middle">
  <div class="tn-message" data-tn="message" role="alert" hidden></div>
  <nav class="tn-list" aria-label="${tr('Songs, effects and instruments')}">${[['song', tr('Songs'), tr('Add song')], ['sfx', tr('Effects'), tr('Add effect')], ['inst', tr('Instruments'), tr('Add instrument')]].map(([k, t, add]) => `<section><h3>${t}${button('add-' + k, add, '+')}</h3><ul data-tn="list-${k}"></ul></section>`).join('')}</nav>
  <div class="tn-main">
    <div class="tn-head" data-tn="head"><label>${tr('Name')} <input type="text" data-tn="name" aria-label="${tr('Name')}" spellcheck="false"></label>
      <span class="tn-group" data-tn="songopts"><label data-tn="songloopbox"><input type="checkbox" data-tn="songloop" aria-label="${tr('Song loops')}"> ${tr('Loops')}</label><label>${tr('Tempo')} <input type="number" data-tn="tempo" aria-label="${tr('Tempo')}" min="1" max="999"></label></span>
      <span class="tn-group">${button('dup', tr('Duplicate'))}${button('del', tr('Delete'))}</span></div>
    <div class="tn-song" data-tn="song">
      <div class="tn-strip"><div class="tn-views"><span role="tablist" aria-label="${tr('Views of the channels')}">${button('v-roll', tr('Piano roll'), tr('Piano roll'), 'role="tab"')}${button('v-mml', 'MML', 'MML', 'role="tab"')}</span>${button('addch', tr('Add channel'), tr('+ Channel'))}</div>
      <div class="tn-chips" data-tn="chips" role="group" aria-label="${tr('Channels')}"></div></div>
      <div class="tn-rollview" data-tn="rollview">
        <div class="tn-tools">${select('len', tr('Note'), [['1', tr('Whole')], ['2', tr('Half')], ['4', tr('Quarter')], ['8', tr('Eighth')], ['16', '1/16'], ['32', '1/32']], '8')}<label><input type="checkbox" data-tn="dotted" aria-label="${tr('Dotted')}"> ${tr('Dotted')}</label>${select('snap', tr('Snap'), [['4', '1/4'], ['8', '1/8'], ['12', tr('1/8 triplet')], ['16', '1/16'], ['32', '1/32']], '16')}<label><span class="tn-long">${tr('For new notes')}</span> <select data-tn="newinst" aria-label="${tr('Instrument for new notes')}" title="${tr('Instrument for new notes')}"></select></label><span class="tn-group">${button('zout', tr('Zoom out'), '−')}${button('zin', tr('Zoom in'), '+')}</span></div>
        <div class="tn-ask" data-tn="ask" role="alertdialog" aria-label="${tr('Write out the channel')}" hidden><span data-tn="asktext"></span><button type="button" data-tn="yes">${tr('Write out')}</button><button type="button" data-tn="no">${tr('Cancel')}</button></div>
        <div class="tn-scroll" data-tn="scroll"><div data-tn="space"><canvas tabindex="0" data-tn="roll" aria-label="${tr('Piano roll')}"></canvas></div></div>
        <div class="tn-status" data-tn="status">${tr('Click to add a note, drag to move or select, drag a right edge to resize')}</div>
      </div>
      <div class="tn-mml" data-tn="mml" hidden></div>
    </div>
    <div class="tn-inst" data-tn="inst">
      <div class="tn-wave"><label>${tr('Wave')} <select data-key="wave" aria-label="${tr('Wave')}">${WAVES.map(w => `<option>${w}</option>`).join('')}</select></label><canvas data-tn="shape" width="160" height="48" role="img" aria-label="${tr('Wave shape')}"></canvas></div>
      <div class="tn-groups">
        <fieldset><legend>${tr('Volume and envelope (frames, 60 a second)')}</legend>${slider('vol', tr('Volume'), 0, 1, .01)}${slider('a', tr('Attack'), 0, 120, 1)}${slider('d', tr('Decay'), 0, 120, 1)}${slider('s', tr('Sustain'), 0, 1, .01)}${slider('r', tr('Release'), 0, 120, 1)}<canvas data-tn="env" width="300" height="64" role="img" aria-label="${tr('Envelope shape')}"></canvas></fieldset>
        <fieldset><legend>${tr('Pitch')}</legend>${slider('vd', tr('Vibrato depth'), 0, 2, .01)}${slider('vr', tr('Vibrato rate (Hz)'), 0, 20, .1)}${slider('vw', tr('Vibrato delay'), 0, 120, 1)}${slider('slide', tr('Slide'), -4, 4, .05)}${slider('detune', tr('Detune'), -12, 12, .01)}
          <label class="tn-field">${tr('Fixed pitch')} <input type="text" data-key="pitch" aria-label="${tr('Fixed pitch')}" placeholder="${tr('none, or c3')}" spellcheck="false"></label>
          <label class="tn-field">${tr('Arpeggio')} <input type="text" data-key="arp" aria-label="${tr('Arpeggio offsets')}" placeholder="${tr('none, or 0,4,7')}" spellcheck="false"></label>${slider('arpspeed', tr('Arpeggio speed'), 1, 30, 1)}</fieldset>
      </div>
      <div class="tn-piano"><span class="tn-group">${button('odown', tr('Octave down'), '−')}<span data-tn="oct"></span>${button('oup', tr('Octave up'), '+')}<span class="tn-dim">${tr('Keys Z to , and Q to I play')}</span></span><div class="tn-keys" data-tn="keys"></div></div>
    </div>
    <p class="tn-empty" data-tn="empty" hidden>${tr('Nothing here yet: add a song, an effect or an instrument, or import a MIDI file.')}</p>
  </div>
</div>`;
  parent.append(root);
  const $ = k => root.querySelector(`[data-tn="${k}"]`), roll = $('roll'), scroll = $('scroll'), g = roll.getContext('2d');
  const S = { name: null, text: '', doc: lines(''), pick: null, song: 0, ch: 0, view: 'roll', undo: [], redo: [], mute: 0, solo: 0, sel: new Set(), head: 0, ppf: 0, oct: 4, playing: null, error: null, channels: [], audio: null };
  let hidden = true, delivered = '', timer = 0, renderTimer = 0, frame = 0, drag = null, pending = null, clip = null, ctx = null, audioAsked = null, source = null, raf = 0, word = 0, lastTag = null, lastTime = 0, added = new Set(), geo = null, playSerial = 0;

  // ---- audio, the text and telling the IDE ----
  const audio = () => audioAsked ||= Promise.resolve(on.audio()).then(a => (S.audio = a, check(), info(), shapes(), a)).catch(e => { audioAsked = null; on.error?.(tr('sound: {0}', e.message || e)); throw e; });
  const context = () => { if (!ctx) ctx = new AudioContext({ sampleRate: 44100 }); if (ctx.state === 'suspended') ctx.resume(); return ctx; };
  const message = t => { $('message').textContent = t; $('message').hidden = !t; };
  function deliver() {
    clearTimeout(timer);
    if (S.name === null || S.text === delivered) return Promise.resolve();
    delivered = S.text;
    return Promise.resolve(on.changed?.(S.text, S.name)).catch(e => on.error?.(e.message || String(e)));
  }
  function set(text, tag = null) {          // every change goes through here; the same tag soon after is one step of undo
    if (text === S.text) return;
    const now = Date.now();
    if (!(tag && tag === lastTag && now - lastTime < 1200 && S.undo.length)) { S.undo.push(S.text); if (S.undo.length > 500) S.undo.shift(); }
    lastTag = tag; lastTime = now; S.redo.length = 0; apply(text);
  }
  function apply(text) {
    S.text = text; S.doc = lines(text); pending = null; $('ask').hidden = true; message('');
    clearTimeout(timer); timer = setTimeout(deliver, 400);
    refresh();
    clearTimeout(renderTimer); renderTimer = setTimeout(rerender, 180);
  }
  function travel(back) {
    const from = back ? S.undo : S.redo; if (!from.length || drag) return;
    (back ? S.redo : S.undo).push(S.text); lastTag = null; S.sel.clear();
    S.force = true; apply(from.pop()); S.force = false; if (!root.contains(document.activeElement)) roll.focus({ preventScroll: true });
  }
  function check() {
    if (!S.audio) return;
    const r = S.audio.check(S.text); S.error = r.error; S.bytes = r.error ? null : r.bytes;
    errors();
  }

  // ---- what is selected ----
  const song = () => S.doc.songs[S.song], inst = () => S.pick?.kind === 'inst' ? S.doc.insts.find(i => i.name === S.pick.name) : null;
  const played = () => S.doc.insts.find(i => i.name === S.lastInst) || S.doc.insts[0];
  function pick(kind, name) {
    S.pick = name === undefined ? null : { kind, name };
    if (kind === 'inst') S.lastInst = name;
    else if (name !== undefined) {
      const i = S.doc.songs.findIndex(s => s.name === name);
      stop(); S.song = i; S.ch = 0; S.sel.clear(); S.head = 0; S.ppf = 0; S.mute = S.solo = 0; geo = null;
      $('loop').checked = !!S.doc.songs[i]?.loop;
    }
    message(''); pending = null; $('ask').hidden = true; refresh();
    if (kind !== 'inst') { scroll.scrollLeft = 0; centre(); }
    clearTimeout(renderTimer); renderTimer = setTimeout(rerender, 50);
  }
  function keepPick() {          // after an edit or an undo the chosen thing may be gone
    const d = S.doc, p = S.pick;
    if (p && (p.kind === 'inst' ? d.insts : d.songs).some(x => x.name === p.name)) { if (p.kind !== 'inst') S.song = d.songs.findIndex(s => s.name === p.name); return; }
    if (S.song >= d.songs.length) S.song = 0;
    const s = d.songs[S.song];
    S.pick = s ? { kind: s.sfx ? 'sfx' : 'song', name: s.name } : d.insts[0] ? { kind: 'inst', name: d.insts[0].name } : null;
  }

  // ---- showing ----
  function refresh() {
    keepPick();
    const d = S.doc, p = S.pick;
    for (const kind of ['song', 'sfx', 'inst']) {
      const list = kind === 'inst' ? d.insts : d.songs.filter(s => s.sfx === (kind === 'sfx'));
      const html = list.map(x => `<li><button type="button" data-pick="${kind}" data-name="${esc(x.name)}" aria-current="${p?.kind === kind && p.name === x.name}"><span>${esc(x.name)}</span><small>${kind === 'inst' ? esc(x.values.wave) : x.loop ? tr('loop') : ''}</small></button></li>`).join('');
      const ul = $('list-' + kind); if (ul.shown !== html) { const had = ul.contains(document.activeElement) && document.activeElement.dataset.name; ul.innerHTML = ul.shown = html; if (had) [...ul.querySelectorAll('button')].find(b => b.dataset.name === had)?.focus(); }
    }
    const isInst = p?.kind === 'inst', s = !isInst && p ? song() : null;
    $('head').hidden = !p; $('empty').hidden = !!p; $('song').hidden = !s; $('inst').hidden = !isInst; $('songopts').hidden = isInst;
    if (p && (S.force || document.activeElement !== $('name'))) $('name').value = p.name;
    if (s) {
      $('songloopbox').hidden = s.sfx; $('songloop').checked = s.loop;
      if (S.force || document.activeElement !== $('tempo')) $('tempo').value = s.tempo;
      channels(); chips(); mmlView(); newInsts();
      $('v-roll').setAttribute('aria-selected', S.view === 'roll'); $('v-mml').setAttribute('aria-selected', S.view === 'mml');
      $('rollview').hidden = S.view !== 'roll'; $('mml').hidden = S.view !== 'mml';
      $('addch').disabled = s.ch.filter(Boolean).length >= 8 || s.end < 0;
    } else S.channels = [];
    if (isInst) instView();
    $('undo').disabled = !S.undo.length; $('redo').disabled = !S.redo.length; $('wav').disabled = $('play').disabled = !d.songs.length;
    check(); info(); redraw();
  }
  function channels() {
    const s = song();
    S.channels = s.ch.map((c, k) => {
      if (!c) return null;
      const m = read(S.doc, s, k), M = model(m, s.tempo); let f = 0;
      const notes = M.notes.map(e => { const n = { ...e, frame: f }; f += e.dur; return n; });
      const used = notes.filter(n => n.note && n.vol).map(n => S.doc.insts[n.inst]);
      return { k, label: c.label, M, m, frames: m.frames, notes: notes.filter(n => n.note && n.vol), drum: used.length > 0 && used.every(i => i && i.values.pitch !== '') };
    });
    if (!S.channels[S.ch]) S.ch = S.channels.findIndex(Boolean);
    for (const key of S.sel) { const [k, t] = key.split(':').map(Number); if (!S.channels[k]?.notes.some(n => n.start === t)) S.sel.delete(key); }
  }
  const mask = () => S.solo || 255 & ~S.mute;
  function chips() {
    const html = S.channels.map((c, k) => c ? `<span class="tn-chip" style="--ch:${COLORS[k]}"><button type="button" data-chan="${k}" aria-label="${tr('Edit channel {0}', c.label)}" aria-pressed="${k === S.ch}">${c.label}</button>${[['mute', 'M', tr('Mute channel {0}', c.label)], ['solo', 'S', tr('Solo channel {0}', c.label)]].map(([a, t, n]) => `<button type="button" data-${a}="${k}" aria-label="${n}" title="${n}" aria-pressed="${!!(S[a] >> k & 1)}">${t}</button>`).join('')}</span>` : '').join('');
    const box = $('chips'); if (box.shown !== html) { const a = box.contains(document.activeElement) && document.activeElement.getAttribute('aria-label'); box.innerHTML = box.shown = html; if (a) box.querySelector(`[aria-label="${a}"]`)?.focus(); }
  }
  function mmlView() {
    const s = song(), box = $('mml'), have = S.channels.filter(Boolean).map(c => c.k).join() + ':' + s.name;
    if (box.dataset.have !== have) {
      box.dataset.have = have;
      box.innerHTML = S.channels.filter(Boolean).map(c => `<div class="tn-line" style="--ch:${COLORS[c.k]}"><b>${c.label}</b><textarea data-mml="${c.k}" rows="1" spellcheck="false" aria-label="${tr('MML of channel {0}', c.label)}"></textarea>${button('rmch', tr('Remove channel {0}', c.label), '×', `data-k="${c.k}"`)}<p class="tn-error" data-error="${c.k}" role="alert" hidden></p></div>`).join('');
    }
    for (const t of box.querySelectorAll('textarea')) {
      const text = bodies(S.doc, s.ch[+t.dataset.mml]).join('\n');
      if ((S.force || t !== document.activeElement) && t.value !== text) t.value = text;
      grow(t);
    }
    errors();
  }
  const grow = t => { if (!t.offsetParent) return; t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; };
  function errors() {
    const s = S.pick && S.pick.kind !== 'inst' && song(), e = S.error;
    let shown = false;
    for (const p of root.querySelectorAll('[data-error]')) {
      const k = +p.dataset.error, mine = s && e && s.ch[k]?.segs.some(g => g.line === e.line - 1), text = mine ? e.text : S.channels[k]?.m.error || '';
      shown ||= mine; p.textContent = text; p.hidden = !text;
    }
    if (e && !(shown && S.view === 'mml')) message(tr('Line {0}: {1}', e.line, e.text)); else if ($('message').textContent.startsWith(tr('Line {0}: {1}').split('{0}')[0])) message('');
  }
  function newInsts() {
    const list = S.doc.insts.slice(0, song().ninst), sel = $('newinst'), html = `<option value="">${tr('Same instrument')}</option>` + list.map((i, n) => `<option value="${n}">${esc(i.name)}</option>`).join('');
    if (sel.shown !== html) { const v = sel.value; sel.innerHTML = sel.shown = html; sel.value = v; if (sel.selectedIndex < 0) sel.value = ''; }
  }
  function info() {
    const s = S.pick && song(), warn = [];
    if (!s) { $('info').textContent = ''; $('warn').textContent = ''; return; }
    const chans = s.ch.map((c, k) => c && { label: c.label, frames: (S.pick.kind === 'inst' ? read(S.doc, s, k) : S.channels[k]?.m)?.frames || 0 }).filter(Boolean), long = Math.max(0, ...chans.map(c => c.frames));
    if (S.wraps > 0 && S.wrapsOf === S.text + S.song) warn.push(many(S.wraps, 'Too loud: the mix wraps in {0} sample, turn some volumes down', 'Too loud: the mix wraps in {0} samples, turn some volumes down'));
    if (s.loop) for (const c of chans) if (c.frames !== long && c.frames) warn.push(tr('Channel {0} is {1} s of {2} s: it drifts as the song loops', c.label, secs(c.frames), secs(long)));
    $('info').textContent = `${s.name}: ${secs(long)} s` + (S.bytes != null ? tr(', {0} bytes in the cartridge', S.bytes.toLocaleString(V32LANG.now() === 'en' ? 'en-US' : V32LANG.now())) : '');
    $('warn').textContent = warn.join('. ');
  }

  // ---- the instrument panel ----
  const settings = it => { const v = it.values, a = v.adsr.split(','), b = v.vibrato.split(','); return { wave: v.wave, vol: v.vol, a: a[0], d: a[1], s: a[2], r: a[3], vd: b[0], vr: b[1], vw: b[2] || '0', slide: v.slide, detune: v.detune, pitch: v.pitch, arp: v.arp, arpspeed: v.arpspeed }; };
  function instView() {
    const it = inst(); if (!it) return;
    const v = settings(it);
    for (const e of root.querySelectorAll('[data-key]')) if (S.force || e !== document.activeElement) e.value = e.type === 'number' || e.type === 'range' ? +v[e.dataset.key] || 0 : v[e.dataset.key];
    envelope(v); shapes(); piano();
  }
  function setting(key, value, final) {
    const it = inst(); if (!it) return;
    let line = key, val = String(value).trim();
    const v = settings(it);
    if (key !== 'wave' && key !== 'pitch' && key !== 'arp') { if (val === '' || !isFinite(+val)) return; val = num(key === 'vol' || key === 's' ? clamp(+val, 0, 1) : ['slide', 'detune'].includes(key) ? +val : Math.max(key === 'arpspeed' ? 1 : 0, +val)); }
    if (['a', 'd', 's', 'r'].includes(key)) { line = 'adsr'; v[key] = val; val = `${v.a},${v.d},${v.s},${v.r}`; }
    if (['vd', 'vr', 'vw'].includes(key)) {
      line = 'vibrato'; v[key] = val; if (key === 'vd' && +val && !+v.vr) v.vr = '6';
      val = `${v.vd},${v.vr}` + (+v.vw ? `,${v.vw}` : ''); if (!+v.vd && added.has(it.name + '.vibrato')) val = '';
    }
    if (key === 'pitch' && val && !/^([a-g][#+-]?-?\d|\d{1,3})$/i.test(val)) return final && message(tr('Fixed pitch is a note like c3 or f#5, or empty'));
    if (key === 'arp' && val && !/^-?\d+(,-?\d+){0,3}$/.test(val)) return final && message(tr('Arpeggio is 1 to 4 semitone offsets, like 0,4,7'));
    const tag = it.name + '.' + line;
    if (!it.keys[line] && val !== '' && val !== KEYS[line]) added.add(tag);
    set(setKey(S.text, it.name, line, val, added.has(tag)), 'inst ' + tag);
  }
  function envelope(v) {
    const c = $('env'), x = c.getContext('2d'), a = +v.a || 0, d = +v.d || 0, s = +v.s, r = +v.r || 0, hold = Math.max(12, (a + d + r) / 3), total = a + d + hold + r, X = f => 2 + f / total * (c.width - 4), Y = l => c.height - 3 - l * (c.height - 8);
    x.clearRect(0, 0, c.width, c.height); x.strokeStyle = '#ffd060'; x.lineWidth = 2; x.beginPath();
    x.moveTo(X(0), Y(a ? 0 : 1)); x.lineTo(X(a), Y(1)); x.lineTo(X(a + d), Y(s)); x.lineTo(X(a + d + hold), Y(s)); x.lineTo(X(total), Y(0)); x.stroke();
    x.strokeStyle = '#8b98a5'; x.setLineDash([3, 3]); x.lineWidth = 1; x.beginPath(); x.moveTo(X(a + d + hold), 0); x.lineTo(X(a + d + hold), c.height); x.stroke(); x.setLineDash([]);
  }
  const shapeCache = {};
  function shapes() {          // one period, taken from what the synth really plays
    const it = inst(), c = $('shape'), x = c.getContext('2d'); if (!it) return;
    x.clearRect(0, 0, c.width, c.height);
    const w = it.values.wave; if (!S.audio || !WAVES.includes(w)) return;
    if (!shapeCache[w]) { const r = S.audio.render(`instrument x wave=${w} vol=1 adsr=0,0,1,0\nsfx p\n1: @x o2 a2\nend\n`, 'p'); if (r.error) return; shapeCache[w] = r.samples; }
    const data = shapeCache[w]; x.strokeStyle = '#5fcde4'; x.lineWidth = 1.5; x.beginPath();
    for (let i = 0; i < c.width; i++) { const y = c.height / 2 - data[2 * (4410 + Math.round(i * 802 / c.width))] / 8500 * (c.height / 2 - 3); i ? x.lineTo(i, y) : x.moveTo(i, y); }
    x.stroke();
  }
  function piano() {
    const base = (S.oct + 1) * 12;
    $('oct').textContent = tr('Octave {0}', S.oct);
    if ($('keys').dataset.base == base) return;
    $('keys').dataset.base = base;
    const black = n => [1, 3, 6, 8, 10].includes(n % 12), whites = Array.from({ length: 18 }, (_, i) => base + i).filter(n => !black(n)).length;
    let w = 0;
    $('keys').innerHTML = Array.from({ length: 18 }, (_, i) => { const n = base + i, b = black(n), at = b ? w : w++; return `<button type="button" data-note="${n}" class="${b ? 'tn-black' : 'tn-white'}" style="left:${(at - (b ? .32 : 0)) * 100 / whites}%;width:${(b ? .64 : 1) * 100 / whites}%" aria-label="${tr('Play {0}', noteName(n))}">${b ? '' : noteName(n)}</button>`; }).join('');
  }
  async function playNote(note) {
    const it = played(); if (!it || note < 1 || note > 127) return;
    const c = context(), a = await audio(), line = S.doc.L[it.line].s;
    const r = a.render(`tempo 120\n${line}\nsfx p\n1: @${it.name} n${note},2\nend\n`, 'p');
    if (r.error) return message(r.error.text);
    const key = $('keys').querySelector(`[data-note="${note}"]`); key?.classList.add('tn-down'); setTimeout(() => key?.classList.remove('tn-down'), 200);
    S.lastNote = { note, samples: r.samples };
    if (r.samples.length) start(c, r.samples, 0);
  }

  // ---- playing ----
  function start(c, samples, at, loop) {
    const b = c.createBuffer(2, samples.length / 2, 44100), l = b.getChannelData(0), r = b.getChannelData(1);
    for (let i = 0; i < l.length; i++) { l[i] = samples[2 * i] / 32768; r[i] = samples[2 * i + 1] / 32768; }
    const s = c.createBufferSource(); s.buffer = b;
    if (loop) { s.loop = true; s.loopStart = loop[0]; s.loopEnd = loop[1]; }
    s.connect(c.destination); s.start(0, at); return s;
  }
  // the sound of the chosen song: a looping one is rendered twice, so that the pass that repeats carries the tails of the one before
  function sound() {
    const s = song(), looping = $('loop').checked, twice = looping && s.loop;
    const r = S.audio.render(S.text, s.name, { loops: twice ? 2 : 1, channels: mask() });
    if (r.error) return null;
    S.wraps = r.wraps; S.wrapsOf = S.text + S.song;
    const n = r.samples.length / 2, ms = s.ch.map((c, k) => c && read(S.doc, s, k)).filter(Boolean), longest = ms.reduce((a, m) => Math.max(a, m.frames), 0);
    let body = longest;          // with "$" the part that repeats is shorter than the song
    const lead = ms.find(m => m.frames === longest);
    if (s.loop && lead && lead.loop > 0) body = longest - lead.items.slice(0, lead.loop).reduce((a, e) => a + e.dur, 0);
    const L = longest * 735, B = (body || longest) * 735;
    const loop = !looping || !n ? null : twice ? [L / 44100, Math.min(n, L + B) / 44100] : [0, n / 44100];
    return { samples: r.samples, loop, L: L / 44100, B: B / 44100, twice, length: n / 44100 };
  }
  const elapsed = () => { const p = S.playing; let t = p.offset + ctx.currentTime - p.since; if (p.loop && t >= p.loop[1]) t = p.loop[0] + (t - p.loop[0]) % (p.loop[1] - p.loop[0]); return t; };
  const songTime = () => { const p = S.playing, t = elapsed(); return p.twice && t >= p.L ? p.L - p.B + (t - p.L) % p.B : Math.min(t, p.length); };
  function begin(snd, at) {
    if (source) { source.onended = null; source.stop(); }
    source = start(ctx, snd.samples, Math.max(0, Math.min(at, snd.length - .001)), snd.loop);
    S.playing = { ...snd, offset: at, since: ctx.currentTime, node: source };
    source.onended = () => { if (S.playing?.node === source) stop(); };
  }
  async function play() {
    if (!S.doc.songs.length) return;
    const c = context(), serial = ++playSerial; await audio();
    if (serial !== playSerial || hidden || !c) return;
    const snd = sound(); if (!snd || !snd.samples.length) return message(S.error ? tr('Line {0}: {1}', S.error.line, S.error.text) : tr('There is nothing to play'));
    begin(snd, S.head / 60 < snd.length ? S.head / 60 : 0); $('play').setAttribute('aria-pressed', 'true'); info(); tick();
  }
  function stop() {
    playSerial++;
    if (source) { source.onended = null; source.stop(); source = null; }
    S.playing = null; cancelAnimationFrame(raf); $('play').setAttribute('aria-pressed', 'false'); $('pos').textContent = secs(S.head) + ' s'; redraw();
  }
  function tick() {
    if (!S.playing) return;
    const t = songTime(); $('pos').textContent = t.toFixed(2) + ' s';
    const x = geo && geo.x(t * 60); if (geo && !drag && (x > geo.w - 10 || x < geo.left)) scroll.scrollLeft = Math.max(0, t * 60 * S.ppf - 20);
    redraw(); raf = requestAnimationFrame(tick);
  }
  async function rerender() {          // after an edit: swap the sound where it is, and see whether it is too loud
    if (hidden || !S.doc.songs.length || !S.audio) return;
    if (S.playing) {
      const t = elapsed(), snd = sound(); if (!snd || !snd.samples.length) return;
      const p = S.playing, at = p.twice && snd.twice && t >= p.L ? snd.L + (t - p.L) % snd.B : Math.min(t, snd.length - .001);
      begin(snd, snd.loop && at >= snd.loop[1] ? snd.loop[0] : at);
    } else {
      const s = song(); if (!s || S.error || Math.max(0, ...s.ch.map((c, k) => c ? read(S.doc, s, k).frames : 0)) > 14400) return;
      const r = S.audio.render(S.text, s.name, { channels: 255 }); if (!r.error) { S.wraps = r.wraps; S.wrapsOf = S.text + S.song; }
    }
    info();
  }

  // ---- the piano roll ----
  const LEFT = 36, TOP = 20, STRIP = 16;
  const beat = () => 3600 / song().tempo;
  function layout() {
    const w = scroll.clientWidth, h = scroll.clientHeight, chans = S.channels.filter(Boolean), strips = chans.filter(c => c.drum), pitched = chans.filter(c => !c.drum);
    let lo = 127, hi = 0;
    for (const c of pitched) for (const n of c.notes) { lo = Math.min(lo, n.note); hi = Math.max(hi, n.note); }
    if (hi < lo) { lo = 60; hi = 72; }
    const frames = Math.max(beat() * 4, ...chans.map(c => c.frames)) + beat() * 4;
    if (!S.ppf) S.ppf = clamp((w - LEFT) / frames, song().sfx ? 2 : .7, song().sfx ? 12 : 3);
    const bottom = strips.length * STRIP, rows = 108 - 24 + 1, rh = clamp(Math.floor((h - TOP - bottom) / Math.max(18, hi - lo + 3)), 7, 14);
    const top = Math.max(108, hi + 2), low = Math.min(24, lo - 2), H = TOP + (top - low + 1) * rh + bottom, W = LEFT + Math.ceil(frames * S.ppf) + 20;
    const sx = scroll.scrollLeft, sy = scroll.scrollTop;
    geo = { w, h, rh, top, low, lo, hi, strips, bottom, W, H, left: LEFT, frames,
      x: f => LEFT + f * S.ppf - sx, f: x => (x - LEFT + sx) / S.ppf, y: n => TOP + (top - n) * rh - sy, n: y => top - Math.floor((y - TOP + sy) / rh),
      stripY: k => h - bottom + strips.findIndex(c => c.k === k) * STRIP };
    return geo;
  }
  // the roll starts on the chosen channel's notes (all of them for a drum channel), and follows size changes until it is scrolled
  function centre() {
    S.follow = true;
    if (!S.channels.length || !scroll.clientHeight) return;
    S.ppf = 0; const G = layout(); resizeSpace(G); upright(layout(), S.channels[S.ch]); redraw();
  }
  function upright(G, c) {
    const own = c && !c.drum && c.notes.length, list = (own ? c.notes : S.channels.filter(x => x && !x.drum).flatMap(x => x.notes)).map(n => n.note);
    const view = G.h - TOP - G.bottom, lo = list.reduce((a, n) => Math.min(a, n), 127), hi = list.reduce((a, n) => Math.max(a, n), 0);
    // too tall to show whole: go to the middle note, not the middle of a gap
    const mid = !list.length ? 66 : (hi - lo + 1) * G.rh <= view ? (lo + hi) / 2 : [...list].sort((a, b) => a - b)[list.length >> 1];
    scroll.scrollTop = Math.max(0, (G.top - mid + .5) * G.rh - view / 2);
  }
  function reveal() {          // a newly chosen channel: scroll only if none of its notes can be seen
    const c = S.channels[S.ch];
    if (!c || !c.notes.length || !scroll.clientHeight || $('rollview').hidden) return;
    let G = layout(); resizeSpace(G);
    const across = n => { const r = rect(c, n, G); return r.x + r.w > LEFT && r.x < G.w; };
    const seen = n => { const r = rect(c, n, G); return across(n) && (c.drum || r.y >= TOP && r.y + r.h <= G.h - G.bottom); };
    if (c.notes.some(seen)) return;
    if (!c.notes.some(across)) { scroll.scrollLeft = Math.max(0, c.notes[0].frame * S.ppf - 20); G = layout(); }
    const shown = c.notes.filter(across);
    upright(G, { ...c, notes: shown.length ? shown : c.notes }); redraw();
  }
  function resizeSpace(G) { $('space').style.width = G.W + 'px'; $('space').style.height = Math.max(G.h, G.H) + 'px'; }
  const redraw = () => { if (!frame && !hidden) frame = requestAnimationFrame(draw); };
  const rect = (c, n, G) => { const x = G.x(n.frame); return { x, y: c.drum ? G.stripY(c.k) + 2 : G.y(n.note), w: Math.max(3, n.dur * S.ppf - 1), h: c.drum ? STRIP - 4 : G.rh - 1 }; };
  function draw() {
    frame = 0;
    if (hidden || S.view !== 'roll' || !S.channels.length || !scroll.clientWidth || S.pick?.kind === 'inst') return;
    const G = layout(), dpr = devicePixelRatio || 1; resizeSpace(G);
    if (roll.width !== Math.round(G.w * dpr) || roll.height !== Math.round(G.h * dpr)) { roll.width = Math.round(G.w * dpr); roll.height = Math.round(G.h * dpr); roll.style.width = G.w + 'px'; roll.style.height = G.h + 'px'; }
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, G.w, G.h);
    const fill = (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); }, floor = G.h - G.bottom;
    for (let n = G.top; n >= G.low; n--) { const y = G.y(n); if (y > floor || y + G.rh < TOP) continue; fill([1, 3, 6, 8, 10].includes(n % 12) ? '#0e1318' : '#151c24', LEFT, y, G.w, G.rh); if (n % 12 === 0) fill('#2c3844', LEFT, y + G.rh - 1, G.w, 1); }
    fill('#10161d', 0, floor, G.w, G.bottom);
    const b = beat(), first = Math.max(0, Math.floor(G.f(LEFT) / b)), last = Math.ceil(G.f(G.w) / b), every = b * 4 * S.ppf < 28 ? 4 : 1;
    fill('#1d2731', 0, 0, G.w, TOP); g.font = '10px system-ui, sans-serif'; g.textBaseline = 'middle';
    for (let i = first; i <= last; i++) { const x = Math.round(G.x(i * b)); if (i % 4 && b * S.ppf < 8) continue; fill(i % 4 ? '#222c36' : '#465666', x, TOP, 1, G.h); if (i % 4 === 0 && (i / 4) % every === 0) { g.fillStyle = '#8b98a5'; g.fillText(i / 4 + 1, x + 3, TOP / 2); } }
    for (const c of [...S.channels.filter(c => c && c.k !== S.ch), S.channels[S.ch]].filter(Boolean)) {
      g.save(); g.beginPath(); g.rect(LEFT, c.drum ? floor : TOP, G.w, c.drum ? G.bottom : floor - TOP); g.clip();
      const quiet = !(mask() >> c.k & 1);
      let lo = 0, hi = c.notes.length; const from = G.f(LEFT);
      while (lo < hi) { const m = lo + hi >> 1; if (c.notes[m].frame + c.notes[m].dur < from) lo = m + 1; else hi = m; }
      for (let i = lo; i < c.notes.length; i++) {
        const n = c.notes[i], r = rect(c, n, G); if (r.x > G.w) break;
        g.globalAlpha = quiet ? .2 : (c.k === S.ch ? 1 : .65) * (.45 + .55 * n.vol / 15);
        fill(COLORS[c.k], r.x, r.y, r.w, r.h);
        const gate = n.gate * S.ppf; if (gate < r.w - 1) fill('#0008', r.x + gate, r.y, r.w - gate, r.h);
        if (S.sel.has(c.k + ':' + n.start)) { g.globalAlpha = 1; g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(r.x + .5, r.y + .5, r.w - 1, r.h - 1); }
      }
      g.restore();
    }
    for (const c of G.strips) { const y = G.stripY(c.k); fill('#2c3844', 0, y, G.w, 1); }
    fill('#10161d', 0, TOP, LEFT, G.h);
    for (let n = G.top; n >= G.low; n--) { const y = G.y(n); if (n % 12 === 0 && y + G.rh <= floor && y >= TOP) { g.fillStyle = '#8b98a5'; g.fillText('C' + (n / 12 - 1), 6, y + G.rh / 2); } }
    for (const c of G.strips) { const y = G.stripY(c.k), it = S.doc.insts[c.notes[0]?.inst]; g.fillStyle = COLORS[c.k]; g.fillText((it?.name || c.label).slice(0, 6), 3, y + STRIP / 2); }
    fill('#1d2731', 0, 0, LEFT, TOP);
    if (drag?.box) { const d = drag.box; g.strokeStyle = '#d6dee6'; g.lineWidth = 1; g.setLineDash([4, 3]); g.strokeRect(d.x0, d.y0, d.x1 - d.x0, d.y1 - d.y0); g.setLineDash([]); }
    const head = S.playing ? songTime() * 60 : S.head, hx = G.x(head);
    if (hx >= LEFT) { fill('#ff7a6e', Math.round(hx), 0, 2, G.h); }
  }
  const point = e => { const b = roll.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top, shift: e.shiftKey }; };
  function hit(p) {
    const G = geo;
    for (const c of [S.channels[S.ch], ...S.channels].filter(Boolean)) {
      if (c.drum !== p.y >= G.h - G.bottom) continue;
      for (const n of c.notes) { const r = rect(c, n, G); if (p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h + 1) return { c, n, edge: p.x >= r.x + r.w - Math.min(6, r.w / 3) }; }
    }
    return null;
  }
  const snap = () => WHOLE / +$('snap').value;
  // edits of channels that were written by hand ask first, since the line will be written anew
  function edit(changes, after) {
    const doc = S.doc, s = song(), ask = [];
    for (const [k] of changes) {
      const m = S.channels[k].m; if (m.error) return message(tr('Channel {0} has an error: fix its MML first', s.ch[k].label));
      const body = bodies(doc, s.ch[k]).join('\n');
      if (needsAsking(body) && !canonical(doc, S.song, k)) ask.push(k);
    }
    const run = () => {
      let text = S.text;
      for (const [k, c] of changes) text = setNotes(text, S.song, k, c.remove, c.add);
      S.sel = new Set(after || []); set(text);
    };
    if (!ask.length) return run();
    pending = run; const k = ask[0];
    $('asktext').textContent = why(bodies(doc, s.ch[k]).join(' '), s.ch[k].label) + ' ' + (ask.length > 1 ? tr('Editing notes here writes those channels out in full.') : tr('Editing notes here writes it out in full.'));
    $('ask').hidden = false; $('yes').focus();
  }
  const chosen = () => [...S.sel].map(key => { const [k, t] = key.split(':').map(Number); return { k, n: S.channels[k]?.notes.find(n => n.start === t) }; }).filter(x => x.n);
  // selected notes, moved by dt ticks and dp semitones, or their lengths changed by dl
  function moved(dt, dp, dl) {
    const changes = new Map(), after = [], s = snap();
    for (const { k, n } of chosen()) {
      if (!changes.has(k)) changes.set(k, { remove: new Set(), add: [] });
      const c = changes.get(k), start = Math.max(0, n.start + dt), len = dl ? Math.max(s, Math.round((n.len + dl) / s) * s) : n.len, note = S.channels[k].drum ? n.note : clamp(n.note + dp, 12, 127);
      c.remove.add(n.start); c.add.push({ start, len, note, inst: n.inst, vol: n.vol, parts: n.parts }); after.push(k + ':' + start);
    }
    if (changes.size) edit(changes, after);
  }
  function erase() {
    const changes = new Map();
    for (const { k, n } of chosen()) { if (!changes.has(k)) changes.set(k, { remove: new Set(), add: [] }); changes.get(k).remove.add(n.start); }
    if (changes.size) edit(changes);
  }
  function copy() {
    const list = chosen(); if (!list.length) return;
    const at = Math.min(...list.map(x => x.n.start));
    clip = { at, end: Math.max(...list.map(x => x.n.start + x.n.len)), notes: list.map(({ k, n }) => ({ k, start: n.start - at, len: n.len, note: n.note, inst: n.inst, vol: n.vol, parts: n.parts })) };
  }
  function paste() {
    if (!clip || !S.channels[S.ch]) return;
    const s = snap(), one = new Set(clip.notes.map(n => n.k)).size === 1, at = S.head ? Math.round(S.channels[S.ch].M.tickOf(S.head) / s) * s : clip.end, changes = new Map(), after = [];
    for (const n of clip.notes) {
      const k = one ? S.ch : n.k; if (!S.channels[k]) continue;
      if (!changes.has(k)) changes.set(k, { remove: new Set(), add: [] });
      changes.get(k).add.push({ ...n, start: at + n.start, inst: Math.min(n.inst, song().ninst - 1) }); after.push(k + ':' + (at + n.start));
    }
    edit(changes, after);
  }
  function addNote(p) {
    const G = geo, strip = p.y >= G.h - G.bottom, c = strip ? G.strips[Math.floor((p.y - G.h + G.bottom) / STRIP)] : S.channels[S.ch];
    if (!c) return;
    if (!strip && c.drum) return message(tr('The chosen channel is a drum strip at the bottom: click there, or choose another channel'));
    if (strip) S.ch = c.k;
    const s = snap(), start = Math.max(0, Math.floor(c.M.tickOf(G.f(p.x)) / s + 1e-6) * s), len = Math.round(value(+$('len').value, $('dotted').checked ? 1 : 0) * WHOLE);
    const before = [...c.notes].reverse().find(n => n.start <= start) || c.notes[0], want = $('newinst').value;
    const note = strip ? before?.note || 60 : clamp(G.n(p.y), 12, 127), insts = S.doc.insts.slice(0, song().ninst);
    if (!insts.length) return message(tr('Define an instrument above this song first'));
    const i = want !== '' ? +want : before ? before.inst : Math.max(0, insts.findIndex(x => x.name === S.lastInst));
    edit(new Map([[c.k, { remove: new Set(), add: [{ start, len, note, inst: i, vol: before?.vol ?? 15, q: before?.parts[0].q ?? 8 }] }]]), [c.k + ':' + start]);
    if (!pending && i !== undefined) preview(note, insts[i].name);
  }
  const preview = (note, name) => { if (S.playing) return; S.lastInst = name; playNote(note); };
  roll.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !geo) return;
    e.preventDefault(); roll.focus({ preventScroll: true }); try { roll.setPointerCapture(e.pointerId); } catch { /* gone */ }
    const p = point(e);
    if (p.y < TOP) { const head = x => { const s = beat() / 4; S.head = Math.max(0, Math.round(geo.f(x) / s) * s); $('pos').textContent = secs(S.head) + ' s'; if (S.playing) begin(S.playing, S.head / 60); redraw(); }; head(p.x); drag = { move: q => head(q.x), up() {} }; return; }
    if (p.x < LEFT) return;
    pending = null; $('ask').hidden = true;
    const h = !p.shift && hit(p) || (p.shift ? hit(p) : null);
    if (h) {
      const key = h.c.k + ':' + h.n.start;
      if (p.shift) { S.sel.has(key) ? S.sel.delete(key) : S.sel.add(key); S.ch = h.c.k; refresh(); return; }
      if (!S.sel.has(key)) S.sel = new Set([key]);
      if (S.ch !== h.c.k) { S.ch = h.c.k; chips(); }
      let dt = 0, dp = 0;
      const M = h.c.M, from = M.tickOf(geo.f(p.x)), s = snap(), orig = chosen().map(x => ({ k: x.k, n: x.n, was: { ...x.n } }));
      const show = () => { for (const o of orig) { const c = S.channels[o.k]; if (h.edge) o.n.dur = c.M.frameOf(o.was.start + Math.max(s, Math.round((o.was.len + dt) / s) * s)) - o.was.frame; else { o.n.frame = c.M.frameOf(Math.max(0, o.was.start + dt)); o.n.gate = o.was.gate; if (!c.drum) o.n.note = o.was.note + dp; } } redraw(); };
      drag = { move(q) { dt = Math.round((M.tickOf(geo.f(q.x)) - from) / s) * s; if (h.edge && Math.abs(q.x - p.x) < 3) dt = 0; dp = h.c.drum || h.edge ? 0 : Math.round((p.y - q.y) / geo.rh); show(); },
        up() { for (const o of orig) Object.assign(o.n, o.was); if (dt || dp) h.edge ? moved(0, 0, dt) : moved(dt, dp, 0); else { if (!h.c.drum) preview(h.n.note, S.doc.insts[h.n.inst].name); redraw(); } } };
      redraw(); return;
    }
    const d = { x0: p.x, y0: p.y, x1: p.x, y1: p.y }, had = p.shift ? new Set(S.sel) : new Set();
    let boxing = false;
    drag = { box: null,
      move(q) {
        if (!boxing && Math.hypot(q.x - p.x, q.y - p.y) < 4) return;
        boxing = true; d.x1 = q.x; d.y1 = q.y; this.box = d; S.sel = new Set(had);
        for (const c of S.channels.filter(Boolean)) for (const n of c.notes) { const r = rect(c, n, geo); if (r.x < Math.max(d.x0, d.x1) && r.x + r.w > Math.min(d.x0, d.x1) && r.y < Math.max(d.y0, d.y1) && r.y + r.h > Math.min(d.y0, d.y1)) S.sel.add(c.k + ':' + n.start); }
        redraw();
      },
      up() { if (!boxing) addNote(p); else redraw(); } };
  });
  roll.addEventListener('pointermove', e => {
    if (!geo) return;
    const p = point(e); if (drag) return drag.move(p);
    const h = p.x >= LEFT && p.y >= TOP ? hit(p) : null;
    roll.style.cursor = p.y < TOP ? 'col-resize' : h ? h.edge ? 'ew-resize' : 'move' : 'crosshair';
    const text = h ? tr('Channel {0}: {1}, volume {2}, at {3} s for {4} frames', h.c.label, (h.c.drum ? '' : noteName(h.n.note) + ', ') + S.doc.insts[h.n.inst]?.name, h.n.vol, secs(h.n.frame), h.n.dur)
      : p.y >= TOP && p.x >= LEFT && p.y < geo.h - geo.bottom ? tr('{0} at {1} s', noteName(clamp(geo.n(p.y), 0, 127)), secs(Math.max(0, geo.f(p.x)))) : tr('Click to add a note, drag to move or select, drag a right edge to resize');
    $('status').textContent = text; roll.title = h ? text : '';
  });
  const up = () => { if (drag) { const d = drag; drag = null; d.up(); redraw(); } };
  roll.addEventListener('pointerup', up); roll.addEventListener('pointercancel', up);
  scroll.addEventListener('scroll', redraw);
  for (const type of ['wheel', 'pointerdown', 'keydown']) scroll.addEventListener(type, () => { S.follow = false; }, { passive: true });
  function zoom(by, x = scroll.clientWidth / 2) {
    if (!geo) return;
    const at = geo.f(x); S.ppf = clamp(S.ppf * by, .15, 16); resizeSpace(layout()); scroll.scrollLeft = Math.max(0, at * S.ppf - x + LEFT); redraw();
  }
  roll.addEventListener('wheel', e => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoom(e.deltaY < 0 ? 1.25 : .8, point(e).x); } }, { passive: false });

  // ---- buttons, fields and keys ----
  async function importMidi(file) {
    try {
      const a = await audio(), r = a.midi(new Uint8Array(await file.arrayBuffer()), file.name.replace(/[^\w.-]/g, '_'), { grid: 16, channels: 8 });
      if (r.error) throw new Error(r.error);
      const have = new Set(S.doc.songs.map(s => s.name)), text = addImport(S.text, !S.text.trim() || untouched(S.text) ? r.text : songNamed(r.text, file.name));
      if (lines(text).insts.length > 64) throw new Error(tr('that would make more than 64 instruments'));
      const fresh = S.text.trim() && !untouched(S.text) ? lines(text).songs.find(s => !have.has(s.name)) : lines(text).songs[0];
      S.pick = null; set(text); if (fresh) pick('song', fresh.name);
      const n = /^# imported from .*: (\d+) of (\d+) notes/m.exec(r.text);
      if (n && n[1] !== n[2]) message(tr('{0} of {1} notes imported: a song plays 8 at once. The comments above it (Text) say what is left out, channel by channel.', n[1], n[2]));
    } catch (e) { const t = `${file.name}: ${e.message || e}`; message(t); return t; }
    return '';                                          // else what is wrong with it
  }
  async function saveWav() {
    const a = await audio(), s = song(); if (!s) return;
    const r = a.render(S.text, s.name, { loops: 1, channels: 255 });
    if (r.error) return message(tr('Line {0}: {1}', r.error.line, r.error.text));
    const wav = typeof V32AUDIO !== 'undefined' ? V32AUDIO.wav : a.wav;
    on.wav?.(wav(r.samples), s.name + '.wav');
  }
  const addKind = kind => {
    if (kind === 'inst') {
      if (S.doc.insts.length >= 64) return message(tr('A program can have 64 instruments at most'));
      const name = unique(S.doc, 'inst'); set(addInstrument(S.text, `instrument ${name} wave=square vol=0.4 adsr=1,8,0.6,8`)); pick('inst', name);
    } else { const r = addSong(S.text, kind === 'sfx'); set(r.text); pick(kind, r.name); }
  };
  const actions = {
    play, stop, undo: () => travel(true), redo: () => travel(false), import: () => $('file').click(), wav: saveWav,
    text: () => on.edit(S.name, (S.pick ? (inst()?.line ?? song().head) : 0) + 1),
    'add-song': () => addKind('song'), 'add-sfx': () => addKind('sfx'), 'add-inst': () => addKind('inst'),
    'v-roll': () => { S.view = 'roll'; refresh(); if (!geo || S.follow) centre(); else reveal(); }, 'v-mml': () => { S.view = 'mml'; refresh(); },
    addch: () => { set(addChannel(S.text, S.song)); },
    dup: () => { if (!S.pick) return; const { kind, name } = S.pick, r = duplicate(S.text, name); set(r.text); pick(kind, r.name); },
    del: () => {
      if (!S.pick) return;
      const { kind, name } = S.pick;
      if (kind === 'inst') { const u = usedBy(S.text, name); if (u.length) return message(tr('{0} is used by {1}: change those channels first', name, u.join(', '))); }
      else stop();
      S.pick = null; set(remove(S.text, name)); refresh();
    },
    yes: () => { const run = pending; pending = null; $('ask').hidden = true; if (run) run(); roll.focus({ preventScroll: true }); }, no: () => { pending = null; $('ask').hidden = true; S.sel.clear(); refresh(); roll.focus({ preventScroll: true }); },
    zin: () => zoom(1.4), zout: () => zoom(1 / 1.4), odown: () => { S.oct = Math.max(0, S.oct - 1); piano(); }, oup: () => { S.oct = Math.min(7, S.oct + 1); piano(); }
  };
  root.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset;
    if (ctx && ctx.state === 'suspended') ctx.resume();
    if (d.pick) pick(d.pick, d.name);
    else if (d.note) { if (e.detail === 0) playNote(+d.note); }
    else if (d.chan) { S.ch = +d.chan; chips(); reveal(); redraw(); }
    else if (d.mute || d.solo) { const key = d.mute ? 'mute' : 'solo'; S[key] ^= 1 << +(d.mute || d.solo); chips(); redraw(); rerender(); }
    else if (d.tn === 'rmch') { stop(); S.sel.clear(); set(removeChannel(S.text, S.song, +d.k)); }
    else actions[d.tn]?.();
  });
  $('keys').addEventListener('pointerdown', e => { const b = e.target.closest('[data-note]'); if (b) playNote(+b.dataset.note); });
  root.addEventListener('input', e => {
    const t = e.target, d = t.dataset;
    if (d.mml !== undefined) {
      if (e.data === ' ' || e.inputType === 'insertLineBreak') word++;
      grow(t); S.sel.clear(); set(setChannel(S.text, S.song, +d.mml, t.value.split('\n')), `mml ${S.song} ${d.mml} ${word} ${(e.inputType || '').slice(0, 6)}`);
    } else if (d.key && (t.type === 'range' || t.type === 'number')) { setting(d.key, t.value); for (const o of root.querySelectorAll(`[data-key="${d.key}"]`)) if (o !== t) o.value = t.value; }
  });
  root.addEventListener('change', e => {
    const t = e.target, d = t.dataset;
    if (d.key) setting(d.key, t.value, true);
    else if (d.tn === 'file') { const f = t.files[0]; t.value = ''; if (f) importMidi(f); }
    else if (d.tn === 'loop') { if (S.playing) { const at = songTime(), snd = sound(); if (snd) begin(snd, at); } }
    else if (d.tn === 'songloop') { $('loop').checked = t.checked; set(setHeader(S.text, S.song, { loop: t.checked })); }
    else if (d.tn === 'tempo') { const v = clamp(Math.round(+t.value) || song().tempo, 1, 999); t.value = v; set(setHeader(S.text, S.song, { tempo: v })); }
    else if (d.tn === 'name' && S.pick) {
      const old = S.pick.name, name = t.value.trim();
      if (name === old) return;
      if (!/^[A-Za-z_]\w{0,30}$/.test(name) || [...S.doc.insts, ...S.doc.songs].some(x => x.name === name)) { t.value = old; return message(tr("'{0}' cannot be the name: use letters, digits and _, not starting with a digit, and not a name already in the file", name)); }
      if (S.lastInst === old) S.lastInst = name;
      for (const a of [...added]) if (a.startsWith(old + '.')) added.add(name + a.slice(old.length));
      const next = rename(S.text, old, name); S.pick.name = name; set(next);
    }
  });
  root.addEventListener('focusout', e => { if (e.target.dataset?.mml !== undefined || e.target.dataset?.key) setTimeout(() => { if (S.pick?.kind === 'inst') instView(); else if (S.pick) mmlView(); }); });
  root.addEventListener('keydown', e => {
    if (hidden) return;
    const t = e.target, k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey, typing = t.matches('textarea, input:not([type=checkbox], [type=radio], [type=range], [type=file])'), onRoll = t === roll;
    let act = null;
    if (ctrl && !e.altKey) {
      act = k === 'z' ? () => travel(!e.shiftKey) : k === 'y' ? () => travel(false) : typing || !S.channels.length ? null
        : k === 'c' && S.sel.size ? copy : k === 'x' && S.sel.size ? () => { copy(); erase(); } : k === 'v' && clip ? paste : k === 'a' && onRoll ? () => { S.sel = new Set(S.channels[S.ch].notes.map(n => S.ch + ':' + n.start)); redraw(); } : null;
    } else if (!ctrl && !e.altKey && !typing) {
      const low = PIANO.indexOf(k), high = UPPER.indexOf(k), note = low >= 0 ? (S.oct + 1) * 12 + low : high >= 0 ? (S.oct + 2) * 12 + high : null;
      const onSlider = t.matches('input[type=range], select'), arrow = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, 1], arrowdown: [0, -1] }[k];
      if (k === ' ') act = () => S.playing ? stop() : play();
      else if (note !== null && !t.matches('select')) act = () => { if (!e.repeat) playNote(note); };
      else if ((k === 'delete' || k === 'backspace') && S.sel.size && !onSlider) act = erase;
      else if (k === 'escape' && (S.sel.size || pending)) act = () => actions.no();
      else if (arrow && onRoll && S.sel.size) act = () => moved(arrow[0] * snap(), arrow[1] * (e.shiftKey ? 12 : 1), 0);
    }
    if (!act) return;
    e.preventDefault(); e.stopPropagation(); if (!drag) act();
  });
  root.addEventListener('keyup', e => { if (e.key === ' ' && !e.target.matches('textarea, input[type=text], input[type=number]')) e.preventDefault(); });

  const middle = root.querySelector('.tn-middle'), split = V32PANES.side({ root, middle, pane: root.querySelector('.tn-list'), key: 'tone', narrow: 'tn-narrow', label: tr('Size of the list'), first: true, least: 90 });
  new ResizeObserver(() => { if (root.clientWidth) split.place(); }).observe(middle);
  new ResizeObserver(() => { const w = root.clientWidth, h = root.clientHeight; if (w) { root.classList.toggle('tn-narrow', w < 520); root.classList.toggle('tn-mid', w < 760); root.classList.toggle('tn-short', h < 560); } for (const t of $('mml').querySelectorAll('textarea')) grow(t); redraw(); }).observe(root);
  new ResizeObserver(() => { if (!geo || S.follow) centre(); redraw(); }).observe(scroll);

  return {
    importMidi,                                           // a File; '' or what is wrong with it
    show(name, text) {
      hidden = false;
      if (name === S.name && text === S.text) { refresh(); return; }
      deliver(); stop();
      S.name = name; S.text = delivered = String(text); S.doc = lines(S.text); S.undo = []; S.redo = []; S.pick = null; S.song = 0; S.ch = 0; S.sel.clear(); S.lastInst = null; S.head = 0; S.ppf = 0; S.mute = S.solo = 0; S.wraps = 0; S.error = null; S.bytes = null; added = new Set(); lastTag = null; geo = null; pending = null;
      $('ask').hidden = true; message(''); $('mml').dataset.have = '';
      const first = S.doc.songs.find(s => !s.sfx) || S.doc.songs[0];
      if (first) pick(first.sfx ? 'sfx' : 'song', first.name); else refresh();
      audio().then(() => { check(); info(); }, () => {});
    },
    async flush() { await deliver(); },
    hide() { deliver(); stop(); up(); hidden = true; cancelAnimationFrame(frame); frame = 0; },
    text: () => S.text,
    state: S,
    elapsed: () => S.playing ? songTime() : null,
    // where a note of the roll is on the screen, for tests
    point(k, at, note) { const G = layout(), b = roll.getBoundingClientRect(), c = S.channels[k]; return { x: b.left + G.x(at), y: b.top + (c?.drum ? G.stripY(k) + STRIP / 2 : G.y(note) + G.rh / 2) }; }
  };
}

return pure;
})();
if (typeof module !== 'undefined') module.exports = V32TONE;
