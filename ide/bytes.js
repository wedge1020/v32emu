// What is in a .v32, .vbin, .vtex, .vsnd or .memc, word by word: what v32ls and v32cat show in a terminal, as a pane of the IDE. Any other file is shown as plain data.
//
//   parse(bytes) -> { sections: [{ sign, title, start, header, words, fields, ... }], word(i), length }        all offsets in words of the file
//   analyse(word, from, count, base, names) -> Uint8Array: 0 data, 1 an instruction, 2 its immediate value
//   instruction(op, value, name) -> its text
//   make(parent, { go(file, line) }) -> { show(name, bytes, info), hide(), ... }     info: { sym, debug: the texts of v32as -g's files, bios }
const V32BYTES = (() => {
const { tr, many } = V32LANG;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const hex = (n, digits = 8) => (n >>> 0).toString(16).toUpperCase().padStart(digits, '0'), x = (n, digits) => '0x' + hex(n, digits);

// ---- the instructions: numbers and operand classes as in v32as's tables.c ----
const OPS = ('HLT:N WAIT:N JMP:J CALL:J RET:N JT:C JF:C IEQ:I INE:I IGT:I IGE:I ILT:I ILE:I FEQ:F FNE:F FGT:F FGE:F FLT:F FLE:F MOV:M LEA:L PUSH:R POP:R IN:P OUT:O MOVS:N SETS:N CMPS:R CIF:R CFI:R CIB:R CFB:R '
  + 'NOT:R AND:I OR:I XOR:I BNOT:R SHL:I IADD:I ISUB:I IMUL:I IDIV:I IMOD:I ISGN:R IMIN:I IMAX:I IABS:R FADD:F FSUB:F FMUL:F FDIV:F FMOD:F FSGN:R FMIN:F FMAX:F FABS:R FLR:R CEIL:R ROUND:R SIN:R ACOS:R ATAN2:B LOG:R POW:B').split(' ').map(s => s.split(':'));
const PORTS = Object.fromEntries(Object.entries({
  TIM: 'CurrentDate CurrentTime FrameCounter CycleCounter', RNG: 'CurrentValue',
  GPU: 'Command RemainingPixels ClearColor MultiplyColor ActiveBlending SelectedTexture SelectedRegion DrawingPointX DrawingPointY DrawingScaleX DrawingScaleY DrawingAngle RegionMinX RegionMinY RegionMaxX RegionMaxY RegionHotspotX RegionHotspotY',
  SPU: 'Command GlobalVolume SelectedSound SelectedChannel SoundLength SoundPlayWithLoop SoundLoopStart SoundLoopEnd ChannelState ChannelAssignedSound ChannelVolume ChannelSpeed ChannelLoopEnabled ChannelPosition',
  INP: 'SelectedGamepad GamepadConnected GamepadLeft GamepadRight GamepadUp GamepadDown GamepadButtonStart GamepadButtonA GamepadButtonB GamepadButtonX GamepadButtonY GamepadButtonL GamepadButtonR',
  CAR: 'Connected ProgramROMSize NumberOfTextures NumberOfSounds', MEM: 'Connected' }).flatMap(([chip, l], k) => l.split(' ').map((n, i) => [k << 8 | i, chip + '_' + n])));
const VALUES = { 0x200: { 0x10: 'GPUCommand_ClearScreen', 0x11: 'GPUCommand_DrawRegion', 0x12: 'GPUCommand_DrawRegionZoomed', 0x13: 'GPUCommand_DrawRegionRotated', 0x14: 'GPUCommand_DrawRegionRotozoomed' },
  0x204: { 0x20: 'GPUBlendingMode_Alpha', 0x21: 'GPUBlendingMode_Add', 0x22: 'GPUBlendingMode_Subtract' },
  0x300: { 0x30: 'SPUCommand_PlaySelectedChannel', 0x31: 'SPUCommand_PauseSelectedChannel', 0x32: 'SPUCommand_StopSelectedChannel', 0x33: 'SPUCommand_PauseAllChannels', 0x34: 'SPUCommand_ResumeAllChannels', 0x35: 'SPUCommand_StopAllChannels' } };
const fields = op => ({ code: op >>> 26, imm: op >>> 25 & 1, dst: op >>> 21 & 15, src: op >>> 17 & 15, mode: op >>> 14 & 7, port: op & 0x3FFF });
const reg = n => n === 14 ? 'BP' : n === 15 ? 'SP' : 'R' + n;
const view = new DataView(new ArrayBuffer(4)), float = n => { view.setUint32(0, n); return view.getFloat32(0); };
function floatText(n) {                                 // the shortest text that is this float again
  const f = float(n); if (!Number.isFinite(f) || Object.is(f, -0)) return x(n);
  let s = ''; for (let d = 1; d <= 9; d++) { s = String(+f.toPrecision(d)); if (Math.fround(+s) === f) break; }
  return /e/.test(s) ? s.replace(/^(-?\d+)e/, '$1.0e') : s.includes('.') ? s : s + '.0';
}
const number = n => (n | 0) > -65536 && (n | 0) < 65536 ? String(n | 0) : x(n);
// Would an assembler have written this word? What an instruction does not use is 0
function valid(op) {
  const f = fields(op), k = OPS[f.code][1], none = !f.mode && !f.port;
  switch (k) {
    case 'N': return !(op & 0x03FFFFFF);
    case 'J': return none && !f.src && !(f.imm && f.dst);
    case 'C': case 'I': case 'F': return none && !(f.imm && f.src);
    case 'B': return none && !f.imm;
    case 'R': return none && !f.imm && !f.src;
    case 'L': return none;
    case 'P': return !f.imm && !f.src && !f.mode && f.port in PORTS;
    case 'O': return !f.dst && !f.mode && f.port in PORTS && !(f.imm && f.src);
    case 'M': return !f.port && f.imm === +[0, 2, 4, 5, 7].includes(f.mode) && !(f.src && (f.mode === 0 || f.mode === 2)) && !(f.dst && f.mode === 5);
  }
}
// name(address, how): what an address is called ('code' or 'data'), or nothing
function instruction(op, value, name = () => '') {
  const f = fields(op), [n, k] = OPS[f.code], d = reg(f.dst), s = reg(f.src), plus = (r, v) => `[${r}${(v | 0) < 0 ? '-' : '+'}${Math.abs(v | 0)}]`, at = v => `[${name(v, 'data') || x(v)}]`;
  const operands = () => {
    switch (k) {
      case 'N': return '';
      case 'J': return f.imm ? name(value, 'code') || x(value) : d;
      case 'C': return `${d}, ${f.imm ? name(value, 'code') || x(value) : s}`;
      case 'I': return `${d}, ${f.imm ? number(value) : s}`;
      case 'F': return `${d}, ${f.imm ? floatText(value) : s}`;
      case 'B': return `${d}, ${s}`;
      case 'R': return d;
      case 'L': return `${d}, ${f.imm ? plus(s, value) : `[${s}]`}`;
      case 'P': return `${d}, ${PORTS[f.port] || x(f.port, 3)}`;
      case 'O': return `${PORTS[f.port] || x(f.port, 3)}, ${f.imm ? (VALUES[f.port] || {})[value] || number(value) : s}`;
      default: return [`${d}, ${name(value, 'any') || number(value)}`, `${d}, ${s}`, `${d}, ${at(value)}`, `${d}, [${s}]`, `${d}, ${plus(s, value)}`, `${at(value)}, ${s}`, `[${d}], ${s}`, `${plus(d, value)}, ${s}`][f.mode];
    }
  };
  const o = operands(); return o ? n.padEnd(5) + ' ' + o : n;
}

// ---- which words are instructions: nothing in the file says so. What can be reached from the start is; and what looks like code all through to its end ----
function analyse(word, from, count, base, starts = []) {
  const mark = new Uint8Array(count), at = i => word(from + i), inside = a => a >= base && a < base + count, sure = [], maybe = [], asked = new Set();
  const op = i => at(i) >>> 26, long = i => 1 + (at(i) >>> 25 & 1), ends = i => { const c = op(i); return c === 0 || c === 2 || c === 4; };
  function targets(i) {
    if (long(i) < 2 || i + 1 >= count) return;
    const c = op(i), v = at(i + 1); if (!inside(v)) return;
    if (c === 2 || c === 3 || c === 5 || c === 6) sure.push(v - base); else if (OPS[c][1] === 'M' || OPS[c][1] === 'I') maybe.push(v - base);
  }
  function walk(i) { while (i < count && !mark[i]) { if (!valid(at(i))) return; mark[i] = 1; if (long(i) > 1 && i + 1 < count) mark[i + 1] = 2; targets(i); if (ends(i)) return; i += long(i); } }
  function looks(i) {                                   // ... like code: valid instructions to one that ends a function, and jumps that stay in the program
    let n = 0; if (at(i) === 0) return false;
    for (; i < count && mark[i] !== 2; i += long(i), n++) {
      if (mark[i] === 1) return n > 1;
      if (!valid(at(i))) return false;
      if ([2, 3, 5, 6].includes(op(i)) && long(i) > 1 && !inside(at(i + 1))) return false;
      if (ends(i)) return n > 0 || op(i) === 4;
    }
    return false;
  }
  function settle() {
    while (sure.length || maybe.length) {
      if (sure.length) { walk(sure.pop()); continue; }
      let i = maybe.pop(); if (mark[i] || asked.has(i)) continue; asked.add(i);
      if (inside(at(i))) { while (i < count && !mark[i] && inside(at(i))) { asked.add(i); maybe.push(at(i) - base); i++; } }      // a table of addresses, as a switch has
      else if (looks(i)) walk(i);
    }
  }
  sure.push(...starts.filter(inside).map(a => a - base), ...(base === 0x10000000 ? [4] : []), 0); settle();
  for (let i = 1; i < count; i++) if (!mark[i] && mark[i - 1] && looks(i)) { walk(i); settle(); }      // a function that nothing calls, behind another
  return mark;
}

// ---- the sections, one behind the other, each with what its header says (v32ls) ----
function parse(bytes) {
  const length = bytes.length, words = Math.ceil(length / 4), all = length % 4 || bytes.byteOffset % 4 ? (() => { const b = new Uint8Array(words * 4); b.set(bytes); return b; })() : bytes, v = new DataView(all.buffer, all.byteOffset, words * 4);
  const word = i => i < words ? v.getUint32(4 * i, true) : 0, sections = []; let at = 0, bios = false, textures = 0, sounds = 0;
  const sign = i => i + 2 <= words ? String.fromCharCode(...all.subarray(4 * i, 4 * i + 8)) : '', string = (i, n) => { let s = all.subarray(4 * i, 4 * (i + n)); const z = s.indexOf(0); if (z >= 0) s = s.subarray(0, z); return new TextDecoder().decode(s); };
  const F = (at, n, label, value = '') => ({ at, n, label, value }), inWords = i => tr('word {0} of the file', x(word(i) / 4)), size = i => tr('{0} words', (word(i) / 4).toLocaleString(V32LANG.now()));
  while (at < words) {
    const s = sign(at), first = F(at, 2, tr('signature'), s), left = words - at;
    if ((s === 'V32-CART' || s === 'V32-BIOS') && left >= 32) {
      bios = s === 'V32-BIOS'; const a = at;
      sections.push({ sign: s, kind: 'rom', start: at, header: 32, words: 0, title: string(a + 4, 16), fields: [first, F(a + 2, 1, tr('Vircon32 version'), word(a + 2)), F(a + 3, 1, tr('Vircon32 revision'), word(a + 3)),
        F(a + 4, 4, tr('title'), string(a + 4, 16)), F(a + 8, 4, ''), F(a + 12, 4, ''), F(a + 16, 4, ''), F(a + 20, 1, tr('ROM version'), word(a + 20)), F(a + 21, 1, tr('ROM revision'), word(a + 21)), F(a + 22, 1, tr('textures'), word(a + 22)), F(a + 23, 1, tr('sounds'), word(a + 23)),
        F(a + 24, 1, tr('program begins at'), inWords(a + 24)), F(a + 25, 1, tr('its size'), size(a + 25)), F(a + 26, 1, tr('textures begin at'), inWords(a + 26)), F(a + 27, 1, tr('their size'), size(a + 27)), F(a + 28, 1, tr('sounds begin at'), inWords(a + 28)), F(a + 29, 1, tr('their size'), size(a + 29)), F(a + 30, 2, tr('reserved'))] });
      at += 32; continue;
    }
    if (s === 'V32-VBIN' && left >= 3) { const n = Math.min(word(at + 2), left - 3); sections.push({ sign: s, kind: 'program', start: at, header: 3, words: n, short: word(at + 2) - n, fields: [first, F(at + 2, 1, tr('words'), word(at + 2).toLocaleString(V32LANG.now()))] }); at += 3 + n; continue; }
    if (s === 'V32-VTEX' && left >= 4) {
      const w = word(at + 2), h = word(at + 3), n = Math.min(w * h, left - 4);
      sections.push({ sign: s, kind: 'texture', number: textures++, start: at, header: 4, words: n, short: w * h - n, width: w, height: h, fields: [first, F(at + 2, 1, tr('width'), w), F(at + 3, 1, tr('height'), h)] }); at += 4 + n; continue;
    }
    if (s === 'V32-VSND' && left >= 3) { const n = Math.min(word(at + 2), left - 3); sections.push({ sign: s, kind: 'sound', number: sounds++, start: at, header: 3, words: n, short: word(at + 2) - n, fields: [first, F(at + 2, 1, tr('samples'), word(at + 2).toLocaleString(V32LANG.now()))] }); at += 3 + n; continue; }
    if (s === 'V32-MEMC') { sections.push({ sign: s, kind: 'card', start: at, header: 2, words: left - 2, fields: [first] }); break; }
    sections.push({ sign: '', kind: 'data', start: at, header: 0, words: left, fields: [] }); break;
  }
  return { sections, word, words, length, bios, bytes: all };
}
const about = s => s.kind === 'rom' ? `“${s.title}”` : s.kind === 'texture' ? `${s.width} × ${s.height}` : s.kind === 'sound' ? tr('{0} s', (s.words / 44100).toFixed(2)) : s.kind === 'data' ? tr('no header: plain data') : '';
const titleOf = s => (s.sign || tr('data')) + ('number' in s ? ' ' + s.number : '');
// Where the console has it: the program and the memory card have addresses; textures and sounds are the GPU's and the SPU's, which know them by number
const home = (s, bios) => s.kind === 'program' ? bios ? 0x10000000 : 0x20000000 : s.kind === 'card' ? 0x30000000 : null;

// ---- the pane ----
const ROW = 20, TALL = 8000000;                         // no browser makes a page of any height: beyond this the scroll bar covers more than a row a pixel
function make(parent, on) {
  let set = { base: 'file', as: 'words', per: 0, code: false }; try { set = { ...set, ...JSON.parse(localStorage.getItem('v32ide-bytes')) }; } catch (e) {}
  const choice = (id, label, l) => `<label>${label} <select data-by="${id}">${l.map(([v, t]) => `<option value="${v}" ${String(set[id]) === String(v) ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;
  const root = document.createElement('div'); root.className = 'by-root';
  root.innerHTML = `<div class="by-bar">${choice('base', tr('Offsets'), [['file', tr('in the file')], ['section', tr('in the section')], ['memory', tr('in the console’s memory')]])}
    ${choice('as', tr('Show'), [['words', tr('words')], ['bytes', tr('bytes, in the file’s order')]])} ${choice('per', tr('Words a line'), [[0, tr('as many as fit')], [1, 1], [2, 2], [4, 4], [8, 8], [16, 16]])}
    <label data-by="codes"><input type="checkbox" data-by="code" ${set.code ? 'checked' : ''}> ${tr('Instructions')}</label>
    <input data-by="find" type="search" spellcheck="false" placeholder="${tr('Go to: 20, 20-2F, main')}" aria-label="${tr('Go to an offset, a range or a name')}" title="${tr('An offset as they are shown now, in hexadecimal; two with a minus between them mark a range; or the name of a function or variable')}"></div>
    <details class="by-list" open><summary></summary><table><tbody></tbody></table></details>
    <div class="by-scroll" tabindex="0" role="application" aria-label="${tr('Contents, word by word: the arrow keys move, Shift marks more')}"><div class="by-space"><pre class="by-rows"></pre></div></div>
    <div class="by-info" role="status"></div>`;
  parent.append(root);
  const $ = k => root.querySelector(`[data-by="${k}"]`), scroll = root.querySelector('.by-scroll'), space = root.querySelector('.by-space'), rows = root.querySelector('.by-rows'), info = root.querySelector('.by-info'), table = root.querySelector('tbody');
  let it = null, blocks = [], total = 0, top = 0, per = 4, sel = null, names = null, lines = [], shownName = null, waiting = 0, wrote = -1;
  const keep = () => { try { localStorage.setItem('v32ide-bytes', JSON.stringify(set)); } catch (e) {} };

  // names and source lines, of what v32as -g wrote
  function learn({ sym = '', debug = '' }) {
    names = { code: new Map(), data: new Map(), by: new Map(), functions: [] }; lines = [];
    for (const l of sym.split('\n')) { const [k, n, a, , file, line] = l.split(','); if (!/^[FVRD]$/.test(k) || !/^0x/i.test(a || '')) continue; const at = parseInt(a, 16); (k === 'F' ? names.code : names.data).set(at, n); if (!names.by.has(n.toLowerCase())) names.by.set(n.toLowerCase(), at); if (k === 'F') names.functions.push(at); }
    for (const l of debug.split('\n')) { const m = /^0x([0-9a-f]+),(.*),(\d+)(?:,([^,]*))?$/i.exec(l); if (m) lines.push({ at: parseInt(m[1], 16), file: m[2], line: +m[3] }); }
    lines.sort((a, b) => a.at - b.at);
  }
  const nameOf = (a, how) => names && ((how !== 'data' && names.code.get(a)) || (how === 'data' || how === 'any' && a >= 0x10000000 ? names.data.get(a) : '')) || '';
  const sourceOf = a => { let lo = 0, hi = lines.length; while (lo < hi) { const m = lo + hi >> 1; if (lines[m].at <= a) lo = m + 1; else hi = m; } const l = lines[lo - 1]; return l && l.line ? l : null; };

  // ---- rows: each section's title, its header field by field, its words ----
  const sectionAt = w => { let r = it.sections[0]; for (const s of it.sections) if (s.start <= w) r = s; return r; };
  function markOf(s) {
    if (!s.mark) s.mark = analyse(it.word, s.start + s.header, s.words, home(s, it.bios), names ? names.functions : []);
    return s.mark;
  }
  function codeRows(s) {                                // [first word, how many]: an instruction; up to four words of data; none: the name of what follows
    const m = markOf(s), out = [], base = home(s, it.bios), named = i => names && (names.code.has(base + i) || names.data.has(base + i));
    for (let i = 0; i < s.words;) {
      if (named(i)) out.push(i, 0);
      let n = 1; if (m[i] === 1) n = i + 1 < s.words && m[i + 1] === 2 ? 2 : 1; else while (n < 4 && i + n < s.words && !m[i + n] && !named(i + n)) n++;
      out.push(i, n); i += n;
    }
    return Uint32Array.from(out);
  }
  function layout() {
    if (!it) return;
    const c = document.createElement('span'); c.textContent = '0'.repeat(100); rows.append(c); const wide = c.getBoundingClientRect().width / 100 || 8; c.remove();
    const room = (scroll.clientWidth - 24) / wide - 15, one = set.as === 'words' ? 9 + 1 : 12 + 4 + 1; per = +set.per || [16, 8, 4, 2].find(n => n * one <= room) || 1;
    blocks = []; total = 0; const add = (n, b) => { if (n) { blocks.push({ ...b, row: total, rows: n }); total += n; } };
    for (const s of it.sections) {
      add(1, { s, what: 'title' }); add(s.fields.length, { s, what: 'fields' });
      if (s.kind === 'program' && set.code) { s.codes = s.codes || codeRows(s); add(s.codes.length / 2, { s, what: 'code' }); } else add(Math.ceil(s.words / per), { s, what: 'words' });
    }
    space.style.height = Math.min(total * ROW, TALL) + 'px';
  }
  const page = () => Math.max(1, Math.floor(scroll.clientHeight / ROW)), most = () => Math.max(0, total - page()), blockAt = r => { let lo = 0, hi = blocks.length; while (lo < hi) { const m = lo + hi >> 1; if (blocks[m].row <= r) lo = m + 1; else hi = m; } return blocks[lo - 1]; };
  const long = () => total * ROW > TALL, reach = () => Math.max(1, Math.min(total * ROW, TALL) - scroll.clientHeight);
  function to(r) { top = Math.max(0, Math.min(most(), Math.round(r))); wrote = long() ? Math.round(top / Math.max(1, most()) * reach()) : top * ROW; scroll.scrollTop = wrote; draw(); }
  scroll.onscroll = () => { if (Math.abs(scroll.scrollTop - wrote) < 2) return; wrote = -1; top = long() ? Math.round(scroll.scrollTop / reach() * most()) : Math.floor(scroll.scrollTop / ROW); if (!waiting) waiting = requestAnimationFrame(() => { waiting = 0; draw(); }); };
  scroll.addEventListener('wheel', e => { if (!long() || e.ctrlKey || !e.deltaY) return; e.preventDefault(); to(top + Math.sign(e.deltaY) * Math.max(1, Math.round(Math.abs(e.deltaY) / (e.deltaMode === 1 ? 1 : ROW)))); }, { passive: false });
  // the word at a row, and the row of a word
  function wordsOf(r) {
    const b = blockAt(r); if (!b) return null; const i = r - b.row, s = b.s, from = s.start + s.header;
    if (b.what === 'title') return [s.start, 0]; if (b.what === 'fields') return [s.fields[i].at, s.fields[i].n];
    if (b.what === 'code') return [from + s.codes[2 * i], s.codes[2 * i + 1]]; return [from + i * per, Math.min(per, s.words - i * per)];
  }
  function rowOf(w) {
    const s = sectionAt(w), of = what => blocks.find(b => b.s === s && b.what === what), i = w - s.start - s.header;
    if (i < 0) return of('fields').row + Math.max(0, s.fields.findIndex(f => w < f.at + f.n));
    const b = of('code') || of('words'); if (!b) return (of('fields') || of('title')).row; if (b.what === 'words') return b.row + Math.min(b.rows - 1, Math.floor(i / per));
    let lo = 0, hi = b.rows; while (lo < hi) { const m = lo + hi >> 1; if (s.codes[2 * m] + s.codes[2 * m + 1] <= i) lo = m + 1; else hi = m; } while (lo < b.rows - 1 && !s.codes[2 * lo + 1]) lo++; return b.row + lo;
  }

  // ---- offsets ----
  const WIDE = 12;
  function offset(w, base = set.base) {
    if (base === 'file') return x(w); const s = sectionAt(w); if (base === 'section') return x(w - s.start);
    const i = w - s.start - s.header, h = home(s, it.bios); if (i < 0 || s.kind === 'data') return ''; return h !== null ? x(h + i) : `${s.kind === 'texture' ? 'T' : 'S'}${s.number}+${hex(i, 6)}`;
  }
  function find(t) {                                    // -> [first word, last word] of the file, or what is wrong
    t = t.trim(); const near = sectionAt((wordsOf(sel ? rowOf(sel[0]) : top) || [0])[0]);
    const one = q => {
      q = q.trim(); const by = names && names.by.get(q.toLowerCase()), number = /^(?:0x)?([0-9a-f]+)$/i.exec(q), t = /^([ts])(\d+)(?:\+(?:0x)?([0-9a-f]+))?$/i.exec(q);
      if (by !== undefined) { const s = it.sections.find(s => home(s, it.bios) !== null && by >= home(s, it.bios) && by < home(s, it.bios) + s.words); if (!s) throw tr('{0} is a variable, at {1} in RAM: not in this file', q, x(by)); return s.start + s.header + by - home(s, it.bios); }
      if (set.base === 'memory' && t) { const s = it.sections.find(s => s.kind === (/t/i.test(t[1]) ? 'texture' : 'sound') && s.number === +t[2]); if (s) return s.start + s.header + parseInt(t[3] || '0', 16); }
      if (!number) throw tr('{0} is neither an offset nor a name', q);
      const n = parseInt(number[1], 16); if (set.base === 'file') return n; if (set.base === 'section') return n < near.header + near.words ? near.start + n : -1;
      const s = it.sections.find(s => { const h = home(s, it.bios); return h !== null && n >= h && n < h + s.words; }); return s ? s.start + s.header + n - home(s, it.bios) : -1;
    };
    const named = names && names.by.has(t.toLowerCase()), r = named ? null : /^([^-]+)-(.+)$/.exec(t), a = one(r ? r[1] : t), b = r ? one(r[2]) : a;
    if (a < 0 || b < a || a >= it.words || b >= it.words) throw tr('there is no {0} here', t);
    return [a, b];
  }

  // ---- drawing ----
  const marked = w => sel && w >= sel[0] && w <= sel[1];
  const show8 = w => { const o = 4 * w, b = [0, 1, 2, 3].map(i => o + i < it.length ? hex(it.bytes[o + i], 2) : '  '); return b; };
  const LETTER = n => n > 32 && n < 127 ? String.fromCharCode(n) : '·';
  function cell(w, kind, i, s) {                        // a word in its colors
    const b = show8(w), order = set.as === 'words' ? [3, 2, 1, 0] : [0, 1, 2, 3], gap = set.as === 'words' ? '' : ' ';
    const tint = kind === 'texture' ? k => 'by-' + 'rgba'[k] : kind === 'sound' ? k => k < 2 ? 'by-left' : 'by-right' : null;
    const inside = tint ? order.map(k => `<i class="${tint(k)}">${b[k]}</i>`).join(gap) : order.map(k => b[k]).join(gap);
    const c = kind === 'head' ? 'by-head' : kind === 'program' ? ['by-data', 'by-op', 'by-imm'][s.mark[i]] : tint ? '' : 'by-data';
    return `<b data-w="${w}" class="${c}${marked(w) ? ' by-sel' : ''}">${inside}</b>`;
  }
  const beside = (w, n, s) => {                         // what the words of a line are, at its end
    if (s.kind === 'texture') return Array.from({ length: n }, (_, k) => { const o = 4 * (w + k), p = it.bytes; return `<s style="--c:rgba(${p[o]},${p[o + 1]},${p[o + 2]},${(p[o + 3] / 255).toFixed(3)})"></s>`; }).join('');
    if (s.kind === 'sound') { const i = w - s.start - s.header; return `<span class="by-dim">${(i / 44100).toFixed(4)} s</span>`; }
    let t = ''; for (let k = 0; k < n; k++) if (set.as === 'words') { t += LETTER(it.word(w + k)); } else for (let j = 0; j < 4 && 4 * (w + k) + j < it.length; j++) t += LETTER(it.bytes[4 * (w + k) + j]);
    return `<span class="by-text">${esc(t)}</span>`;
  };
  const size = () => set.as === 'words' ? 9 : 13, lead = w => `<u>${(w === null ? '' : offset(w) || '—').padEnd(WIDE)}</u>`, pad = (n, most) => ' '.repeat(Math.max(0, most - n) * size());
  function row(r) {
    const b = blockAt(r), i = r - b.row, s = b.s, from = s.start + s.header;
    if (b.what === 'title') return `<div class="by-title">${esc(titleOf(s))} <span class="by-dim">${esc(about(s))}</span></div>`;
    const cells = (w, n, kind) => Array.from({ length: n }, (_, k) => cell(w + k, kind, w + k - from, s)).join(' ');
    if (b.what === 'fields') { const f = s.fields[i]; return `<div>${lead(f.at)}${cells(f.at, f.n, 'head')} ${pad(f.n, 4)}<span class="by-dim">${esc(f.label)}</span> ${esc(f.value)}</div>`; }
    if (b.what === 'words') { const w = from + i * per, n = Math.min(per, s.words - i * per); if (s.kind === 'program') markOf(s); return `<div>${lead(w)}${cells(w, n, s.kind)} ${pad(n, per)}${beside(w, n, s)}</div>`; }
    const k = s.codes[2 * i], n = s.codes[2 * i + 1], w = from + k, a = home(s, it.bios) + k;
    if (!n) return `<div>${lead(null)}<span class="by-name">${esc([names.code.get(a), names.data.get(a)].filter(Boolean).join(', '))}:</span></div>`;
    if (s.mark[k] !== 1) return `<div>${lead(w)}${cells(w, n, s.kind)} ${pad(n, 4)}${beside(w, n, s)}</div>`;
    const from_ = sourceOf(a), before = i > 0 && k > 0 ? sourceOf(a - 1) : null, fresh = from_ && (!before || before.line !== from_.line || before.file !== from_.file);
    const [op, rest] = [/^\S+/.exec(textAt(s, k))[0], textAt(s, k).slice(/^\S+/.exec(textAt(s, k))[0].length)];
    return `<div>${lead(w)}${cells(w, n, s.kind)} ${pad(n, 2)}<span class="by-ins"><em>${op}</em>${esc(rest)}</span>${fresh ? `<span class="by-dim by-from"> ; ${esc(from_.file.replace(/^.*\//, ''))}:${from_.line}</span>` : ''}</div>`;
  }
  const textAt = (s, k) => instruction(it.word(s.start + s.header + k), k + 1 < s.words ? it.word(s.start + s.header + k + 1) : 0, nameOf);
  function draw() {
    if (!it || !scroll.clientHeight) return;
    top = Math.max(0, Math.min(most(), top)); const n = Math.min(total - top, page() + 2); let h = ''; for (let r = top; r < top + n; r++) h += row(r);
    rows.style.transform = `translateY(${long() ? scroll.scrollTop : top * ROW}px)`; rows.innerHTML = h;
  }
  function tell() {                                     // about the marked word: where it is, and all that it could mean
    if (!sel) { info.innerHTML = `<span class="by-dim">${tr('Click a word: where it is, what it says. Shift+click marks more.')}</span>`; return; }
    const w = sel[0], s = sectionAt(w), v = it.word(w), i = w - s.start - s.header, f = float(v), bit = v.toString(2).padStart(32, '0'), l = [], memory = offset(w, 'memory');
    l.push(`<span>${tr('file')} <b>${x(w)}</b> <span class="by-dim">(${tr('byte {0}', x(w * 4))})</span></span><span>${esc(titleOf(s))} <b>${x(w - s.start)}</b></span>${memory ? `<span>${home(s, it.bios) !== null ? tr('memory') : s.kind === 'texture' ? tr('texture') : tr('sound')} <b>${memory}</b></span>` : ''}${sel[1] > w ? `<span>${tr('{0} words', (sel[1] - w + 1).toLocaleString(V32LANG.now()))}</span>` : ''}`);
    const field = i < 0 && s.fields.find(f => w >= f.at && w < f.at + f.n), kind = i >= 0 && s.kind === 'program' ? markOf(s)[i] : 0;
    const float_ = Number.isFinite(f) && (Math.abs(f) > 1e-6 && Math.abs(f) < 1e9) ? ` = ${floatText(v)}` : '';
    if (s.kind === 'texture' && i >= 0) { const c = it.bytes.subarray(4 * w, 4 * w + 4); l.push(`<span>x ${i % s.width}, y ${Math.floor(i / s.width)}</span><span><s style="--c:rgba(${c[0]},${c[1]},${c[2]},${c[3] / 255})"></s> <i class="by-r">R ${c[0]}</i> <i class="by-g">G ${c[1]}</i> <i class="by-b">B ${c[2]}</i> <i class="by-a">A ${c[3]}</i></span>`); }
    else if (s.kind === 'sound' && i >= 0) l.push(`<span>${tr('sample {0}, {1} s', i, (i / 44100).toFixed(4))}</span><span><i class="by-left">${tr('left')} ${v << 16 >> 16}</i> <i class="by-right">${tr('right')} ${v >> 16}</i></span>`);
    else if (kind !== 1) l.push(`<span><b>${x(v)}</b> = ${v | 0}${(v | 0) < 0 ? ` = ${v}` : ''}${float_}${v > 31 && v < 127 ? ` = '${esc(String.fromCharCode(v))}'` : ''}</span>${field ? `<span>${esc(field.label)} ${esc(field.value)}</span>` : ''}${kind === 2 ? `<span class="by-dim">${tr('belongs to')}</span> <span class="by-ins">${esc(textAt(s, i - 1))}</span>` : ''}`);
    if (kind === 1) {
      const cut = [[0, 6, 'op', tr('opcode')], [6, 7, 'flag', tr('an immediate value follows')], [7, 11, 'dst', tr('first register')], [11, 15, 'src', tr('second register')], [15, 18, 'mode', tr('addressing mode of MOV')], [18, 32, 'port', tr('port')]];
      l.push(`<span class="by-ins">${esc(textAt(s, i))}</span><span class="by-bits">${cut.map(([a, b, c, t]) => `<i class="by-${c}" title="${t}">${bit.slice(a, b)}</i>`).join(' ')}</span>`);
    }
    const from = s.kind === 'program' && i >= 0 ? sourceOf(home(s, it.bios) + i) : null; let fn = null; if (from) for (const a of names.functions) if (a <= home(s, it.bios) + i && (fn === null || a > fn)) fn = a;
    info.innerHTML = l.map(t => `<div>${t}</div>`).join('');
    if (from) { const b = document.createElement('button'); b.textContent = `${from.file.replace(/^.*\//, '')}:${from.line}`; b.title = tr('Show this line of the source'); b.disabled = !on.has(from.file); b.onclick = () => on.go(from.file, from.line); if (fn !== null) info.lastChild.append(el(`<span class="by-name">${esc(names.code.get(fn))}</span>`)); info.lastChild.append(b); }
  }
  const el = h => { const t = document.createElement('template'); t.innerHTML = h; return t.content.firstChild; };
  let anchor = 0;
  function choose(a, b = a, look = true) { sel = [Math.max(0, Math.min(a, b)), Math.min(it.words - 1, Math.max(a, b))]; if (look) { const r = rowOf(a); if (r < top || r >= top + page()) to(r - Math.floor(page() / 3)); else draw(); } else draw(); tell(); }
  scroll.onpointerdown = e => { const c = e.target.closest('[data-w]'); if (!c || e.button) return; const w = +c.dataset.w; if (e.shiftKey && sel) { e.preventDefault(); scroll.focus({ preventScroll: true }); choose(anchor, w, false); } else { anchor = w; choose(w, w, false); } };
  let head = 0;                                         // the end of the marked words that the keys move
  scroll.onkeydown = e => {
    if (!it || e.ctrlKey || e.metaKey || e.altKey) return;
    const now = sel ? e.shiftKey ? head : sel[0] : (wordsOf(top) || [0])[0]; let w = null;
    const rows_ = n => { let r = rowOf(now) + n; for (; r > 0 && r < total - 1 && !(wordsOf(r) || [0, 0])[1]; r += Math.sign(n)); const at = wordsOf(Math.max(0, Math.min(total - 1, r))), was = wordsOf(rowOf(now)); return at[1] ? at[0] + Math.min(at[1] - 1, now - was[0]) : now; };
    if (e.key === 'ArrowRight') w = now + 1; else if (e.key === 'ArrowLeft') w = now - 1; else if (e.key === 'ArrowDown') w = rows_(1); else if (e.key === 'ArrowUp') w = rows_(-1);
    else if (e.key === 'PageDown') w = rows_(page() - 1); else if (e.key === 'PageUp') w = rows_(1 - page()); else if (e.key === 'Home') w = 0; else if (e.key === 'End') w = it.words - 1; else return;
    e.preventDefault(); w = Math.max(0, Math.min(it.words - 1, w)); if (!e.shiftKey || !sel) anchor = w; head = w;
    const r = w ? rowOf(w) : 0; if (r < top) to(r); else if (r >= top + page()) to(r - page() + 1); if (e.shiftKey) choose(anchor, w, false); else choose(w, w, false);
  };
  function again(change) { const w = it && (wordsOf(top) || [0])[0], on = sel && rowOf(sel[0]) - top; change(); keep(); layout(); if (!it) return; to(sel && on >= 0 && on < page() ? rowOf(sel[0]) - on : rowOf(w)); tell(); }
  for (const k of ['base', 'as', 'per']) $(k).onchange = e => again(() => { set[k] = k === 'per' ? +e.target.value : e.target.value; });
  $('code').onchange = e => again(() => { set.code = e.target.checked; });
  $('find').onkeydown = e => { if (e.key !== 'Enter') return; e.preventDefault(); if (!it || !e.target.value.trim()) return; try { const [a, b] = find(e.target.value); anchor = a; head = b; choose(a, b); } catch (m) { info.innerHTML = `<div class="by-wrong">${esc(m.message || m)}</div>`; } };
  function list() {
    root.querySelector('summary').textContent = many(it.sections.length, '{0} section', '{0} sections') + ' · ' + tr('{0} KB', (it.length / 1024).toFixed(1));
    table.innerHTML = it.sections.map((s, i) => `<tr><td><button data-section="${i}">${esc(titleOf(s))}</button></td><td>${esc(about(s))}</td><td class="by-number">${x(s.start)}</td><td class="by-number">${tr('{0} words', (s.header + s.words).toLocaleString(V32LANG.now()))}${s.short > 0 ? ` <span class="by-wrong">${tr('{0} missing', s.short.toLocaleString(V32LANG.now()))}</span>` : ''}</td><td></td></tr>`).join('');
    it.sections.forEach((s, i) => {                     // textures as small pictures: which one is number 3?
      if (s.kind !== 'texture' || !s.width || !s.height || s.short > 0 || s.width > 4096) return;
      const c = document.createElement('canvas'); c.width = s.width; c.height = s.height; const o = 4 * (s.start + 4); c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(it.bytes.slice(o, o + 4 * s.words).buffer), s.width, s.height), 0, 0); table.rows[i].cells[4].append(c);
    });
  }
  table.onclick = e => { const b = e.target.closest('[data-section]'); if (b) { const s = it.sections[+b.dataset.section]; sel = null; to(blocks.find(k => k.s === s).row); tell(); } };
  let wide = 0; new ResizeObserver(() => { if (!it || !scroll.clientHeight) return; if (scroll.clientWidth !== wide) { wide = scroll.clientWidth; const w = (wordsOf(top) || [0])[0]; layout(); to(top ? rowOf(w) : 0); } else draw(); }).observe(scroll);
  return {
    show(name, bytes, more = {}) {                      // the same file again, after a build: where it was
      const same = name === shownName, was = same ? top : 0; shownName = name; learn(more);
      it = parse(bytes); if (more.bios) it.bios = true; if (!same || sel && sel[1] >= it.words) sel = null;
      $('codes').hidden = !it.sections.some(s => s.kind === 'program'); list(); layout(); to(was); tell();
    },
    hide() { it = null; rows.innerHTML = ''; table.innerHTML = ''; },
    find: t => { $('find').value = t; const [a, b] = find(t); choose(a, b); return sel; }, rows: () => total, selected: () => sel, set: () => set, sections: () => it && it.sections, marks: s => markOf(s)
  };
}
return { parse, analyse, instruction, valid, floatText, make, home };
})();
if (typeof module !== 'undefined') module.exports = V32BYTES;
