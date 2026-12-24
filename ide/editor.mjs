// The IDE's text editor: CodeMirror 6 set up for C and Vircon32 assembly, with breakpoints, build messages and the line the
// debugger stands at. Bundled into editor.js, which is checked in (tools/editor.sh makes it anew; needs npm). vi.mjs is a bundle of its
// own, vi.js, so that an IDE can be built without it; it uses the parts of CodeMirror that are in this one (`parts`, at the end).
import { EditorView, runScopeHandlers, Direction, ViewPlugin, showPanel, keymap, gutter, GutterMarker, Decoration, lineNumbers, highlightActiveLineGutter, highlightSpecialChars, drawSelection, highlightActiveLine } from '@codemirror/view';
import { EditorState, EditorSelection, MapMode, RangeSetBuilder, StateField, StateEffect, RangeSet, Compartment, Prec } from '@codemirror/state';
import { indentMore, indentLess, cursorLineBoundaryBackward, cursorLineBoundaryForward, cursorCharBackward, indentSelection, insertNewlineAndIndent, cursorCharLeft, toggleLineComment, undo, redo, defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { autocompletion, completionKeymap, closeBrackets, closeBracketsKeymap, completeAnyWord } from '@codemirror/autocomplete';
import { foldCode, matchBrackets, ensureSyntaxTree, StringStream, bracketMatching, foldGutter, foldKeymap, indentOnInput, indentUnit, StreamLanguage, HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { SearchQuery, setSearchQuery, RegExpCursor, searchKeymap, highlightSelectionMatches } from '@codemirror/search';
import { setDiagnostics, lintKeymap } from '@codemirror/lint';
import { cpp } from '@codemirror/lang-cpp';
import { lua } from '@codemirror/legacy-modes/mode/lua';
import { csharp } from '@codemirror/legacy-modes/mode/clike';
import { highlightCode, tags as t } from '@lezer/highlight';

const opcodes = 'hlt wait jmp call ret jt jf ieq ine igt ige ilt ile feq fne fgt fge flt fle mov lea push pop in out movs sets cmps cif cfi cib cfb not and or xor bnot shl iadd isub imul idiv imod isgn imin imax iabs fadd fsub fmul fdiv fmod fsgn fmin fmax fabs flr ceil round sin acos atan2 log pow'.split(' ');
const words = new Set(opcodes), registers = /^(r1[0-5]|r[0-9]|cr|sr|dr|bp|sp|ip|ir|iv)$/i;
const assembly = StreamLanguage.define({
  name: 'v32asm',
  startState: () => ({ fresh: true }),
  token(s, st) {
    if (s.sol()) st.fresh = true;
    if (s.eatSpace()) return null;
    if (s.eat(';')) { s.skipToEnd(); return 'comment'; }
    if (s.match(/^"([^"\\]|\\.)*"?/) || s.match(/^'([^'\\]|\\.)*'?/)) return 'string';
    if (s.match(/^%\w+/)) { st.fresh = false; return 'meta'; }
    if (s.match(/^[+-]?(0x[\da-f]+|0b[01]+|\d+\.\d*(e[+-]?\d+)?|\d+)/i)) return 'number';
    if (s.match(/^[.\w$@?]+(?=\s*:)/)) return 'labelName';
    const w = s.match(/^[.\w$@?]+/);
    if (w) {
      const first = st.fresh; st.fresh = false;
      if (first && words.has(w[0].toLowerCase())) return 'keyword';
      if (first && /^(integer|float|string|pointer|datafile|global|extern|equ)$/i.test(w[0])) return 'typeName';
      if (registers.test(w[0])) return 'variableName.special';
      if (/^(TIM|RNG|GPU|SPU|INP|CAR|MEM|GPUCommand|SPUCommand)_/.test(w[0])) return 'propertyName';
      return 'variableName';
    }
    if (s.eat(':')) { st.fresh = true; return 'punctuation'; }
    s.next();
    return 'punctuation';
  },
  languageData: { commentTokens: { line: ';' } }
});

const basicWords = new Set(('abs access all and append as asc asm atn beep byval call case cdbl chr$ cint circle clng close cls color const cos csng csrlin data declare def defdbl defint deflng defsng defstr dim do double draw drawtext else elseif end eof eqv erase exit exp fix for frames freefile function get gosub goto hex$ if imp inkey$ input input$ inp instr int integer is keydown kill lbound lcase$ left$ len let line locate log long loop lset ltrim$ mid$ mod name next not oct$ off on open option or output pad padheld padpressed paint palette peek play playsound point poke pos preset print pset put randomize read redim rem restore resume return rgb rgba right$ rnd rtrim$ savedata loaddata screen seek select sgn shared sin single sleep sound soundfile space$ spc sprite spritedef sqr static step stick stop stopsound str$ strig string string$ sub swap synthplay synthsfx synthstop synthnote system tab tan texture then time$ timer to tone type ubound ucase$ until using val varptr view vsync wend while width window write xor').split(' '));
const basicCode = StreamLanguage.define({
  name: 'v32basic',
  startState: () => ({ fresh: true }),
  token(s, st) {
    if (s.sol()) st.fresh = true;
    if (s.eatSpace()) return null;
    const first = st.fresh; st.fresh = false;
    if (s.match(/^(?:'|rem\b)[ \t]*\$\w+[ \t]*:.*/i)) return 'meta';
    if (s.match(/^(?:'|rem\b).*/i)) return 'comment';
    if (s.match(/^"[^"]*"?/)) return 'string';
    if (first && s.match(/^\d+(?=\s|:|$)/) || first && s.match(/^[A-Za-z]\w*(?=:(?!=))/) && !basicWords.has(s.current().toLowerCase())) return 'labelName';
    if (s.match(/^(&h[\da-f]+|&o?[0-7]+|\d+\.?\d*([ed][+-]?\d+)?|\.\d+([ed][+-]?\d+)?)[%&!#]?/i)) return 'number';
    const w = s.match(/^[A-Za-z]\w*[$%&!#]?/);
    if (w) return basicWords.has(w[0].toLowerCase()) ? 'keyword' : 'variableName';
    if (s.eat(':')) { st.fresh = false; return 'punctuation'; }
    s.next();
    return 'operator';
  },
  languageData: { commentTokens: { line: "'" }, indentOnInput: /^\s*(end (if|sub|function|select|type)|else|elseif|next|wend|loop|case)$/i }
});

const csCode = StreamLanguage.define({ ...csharp, languageData: { ...csharp.languageData, commentTokens: { line: '//', block: { open: '/*', close: '*/' } } } });
const luaCode = StreamLanguage.define({ ...lua, languageData: { ...lua.languageData, commentTokens: { line: '--', block: { open: '--[[', close: ']]' } } } });

const look = EditorView.theme({
  '&': { height: '100%', backgroundColor: '#0c1116', color: '#d6dee6', fontSize: '14px' },
  '.cm-scroller': { fontFamily: 'ui-monospace, Menlo, Consolas, "DejaVu Sans Mono", monospace', lineHeight: '1.5' },
  '.cm-gutters': { backgroundColor: '#0c1116', color: '#5d6b78', border: 'none' },
  '.cm-activeLine': { backgroundColor: '#ffffff0a' }, '.cm-activeLineGutter': { backgroundColor: '#ffffff0a', color: '#a9b6c2' },
  '.cm-cursor': { borderLeftColor: '#ffd060' }, '&.cm-focused .cm-fat-cursor': { background: '#ffd060cc', color: '#0c1116' }, '&:not(.cm-focused) .cm-fat-cursor': { background: 'none', outline: '1px solid #ffd060', color: 'transparent' },
  '.cm-vim-panel': { fontFamily: 'ui-monospace, Menlo, Consolas, monospace', padding: '1px 10px', minHeight: '1.5em' }, '.cm-vim-panel input': { background: 'none !important' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': { backgroundColor: '#2f4a63' },
  '.cm-breaks': { width: '18px', cursor: 'pointer' }, '.cm-breaks .cm-gutterElement': { color: '#ff6b5e', textAlign: 'center' },
  '.cm-breaks .cm-gutterElement:hover::before': { content: '"●"', opacity: '.35' }, '.cm-breaks .cm-gutterElement.set:hover::before': { content: 'none' },
  '.cm-here': { backgroundColor: '#ffd06038 !important', boxShadow: 'inset 3px 0 #ffd060' },
  '.cm-tooltip': { backgroundColor: '#1d2731', border: '1px solid #2c3844', color: '#d6dee6' },
  '.cm-tooltip-autocomplete ul li[aria-selected]': { backgroundColor: '#2f4a63', color: '#fff' },
  '.cm-panels': { backgroundColor: '#12181f', color: '#d6dee6' }, '.cm-panels input, .cm-panels button': { color: '#d6dee6', background: '#1d2731' },
  '.cm-searchMatch': { backgroundColor: '#ffd06040' }, '.cm-matchingBracket, &.cm-focused .cm-matchingBracket': { backgroundColor: '#ffffff22', outline: 'none' }
}, { dark: true });
const colors = HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword, t.operatorKeyword, t.definitionKeyword], color: '#7cc0ff' }, { tag: [t.typeName, t.standard(t.typeName)], color: '#6fd6c3' },
  { tag: [t.string, t.character], color: '#c6de86' }, { tag: [t.number, t.bool, t.null], color: '#ffb27a' }, { tag: [t.comment, t.lineComment, t.blockComment], color: '#75848f', fontStyle: 'italic' },
  { tag: [t.meta, t.processingInstruction], color: '#d59cf0' }, { tag: [t.function(t.variableName), t.function(t.definition(t.variableName))], color: '#ffd98a' }, { tag: t.labelName, color: '#ffd98a' },
  { tag: t.special(t.variableName), color: '#ff9fb0' }, { tag: t.propertyName, color: '#9fc9e8' }, { tag: t.invalid, color: '#ff6b5e' }
]);

const setBreaks = StateEffect.define(), setHere = StateEffect.define();
const dot = new class extends GutterMarker { elementClass = 'set'; toDOM() { return document.createTextNode('●'); } };
const breaks = StateField.define({                      // they move with the text
  create: () => RangeSet.empty,
  update(set, tr) {
    set = set.map(tr.changes);
    for (const e of tr.effects) if (e.is(setBreaks)) set = RangeSet.of([...new Set(e.value)].filter(n => n >= 1 && n <= tr.state.doc.lines).sort((a, b) => a - b).map(n => dot.range(tr.state.doc.line(n).from)));
    return set;
  }
});
const hereLine = Decoration.line({ class: 'cm-here' });
const here = StateField.define({
  create: () => Decoration.none,
  update(set, tr) {
    set = set.map(tr.changes);
    for (const e of tr.effects) if (e.is(setHere)) set = e.value >= 1 && e.value <= tr.state.doc.lines ? Decoration.set([hereLine.range(tr.state.doc.line(e.value).from)]) : Decoration.none;
    return set;
  },
  provide: f => EditorView.decorations.from(f)
});
const breakLines = state => { const out = [], i = state.field(breaks).iter(); for (; i.value; i.next()) out.push(state.doc.lineAt(i.from).number); return [...new Set(out)]; };

// make(parent, { changed(), breaksChanged(lines), keys: { 'Mod-Enter': f }, words: () => [{ label, detail, type }] })
export function make(parent, on) {
  const states = new Map(), readOnly = new Compartment(), modal = new Compartment();
  let current = null, quiet = false, vi = null;
  const source = ctx => { const w = ctx.matchBefore(/\.(bas|bi)$/i.test(current) ? /'?[\w$]+/ : /\.(lua|p8|cs)$/i.test(current) ? /[\w$]+(\.\w*)*/ : /[\w$]+/); return w && (ctx.explicit || w.text.length > 1) ? { from: w.from, options: on.words(current), validFor: /^[\w$.]*$/ } : null; };
  // vi: its keys go before all but those of the IDE that it has no use for
  const keysOf = () => vi ? [Prec.highest(own(k => !vi.taken.test(k))), Prec.high(vi.extension())] : Prec.highest(own(() => true));
  const own = which => keymap.of(Object.entries(on.keys).filter(([k]) => which(k)).map(([key, run]) => ({ key, run: () => { run(); return true; }, preventDefault: true })));
  const extensions = file => {
    const c = /\.(c|h|cpp|cc|cxx|hpp|hh|hxx)$/i.test(file), basic = /\.(bas|bi)$/i.test(file), asm = /\.(asm|inc)$/i.test(file), script = /\.(lua|p8)$/i.test(file), cs = /\.cs$/i.test(file);
    return [
      c || asm || script || cs || basic ? [breaks, gutter({ class: 'cm-breaks', markers: v => v.state.field(breaks), initialSpacer: () => dot, domEventHandlers: { mousedown(v, l) {
        const n = v.state.doc.lineAt(l.from).number, set = breakLines(v.state);
        v.dispatch({ effects: setBreaks.of(set.includes(n) ? set.filter(x => x !== n) : [...set, n]) }); on.breaksChanged(breakLines(v.state)); return true; } } })] : [breaks],
      here, lineNumbers(), highlightActiveLineGutter(), highlightSpecialChars(), history(), foldGutter(), drawSelection(), indentOnInput(), bracketMatching(), closeBrackets(),
      autocompletion({ override: c || asm || script || cs || basic ? [source, completeAnyWord] : [completeAnyWord] }), highlightActiveLine(), highlightSelectionMatches(), syntaxHighlighting(colors), look, indentUnit.of('    '), EditorState.tabSize.of(4),
      c ? cpp() : asm ? assembly : script ? luaCode : cs ? csCode : basic ? basicCode : [],
      modal.of(keysOf()),
      keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...searchKeymap, ...historyKeymap, ...foldKeymap, ...completionKeymap, ...lintKeymap, indentWithTab]),
      readOnly.of([]),
      EditorView.contentAttributes.of({ 'aria-label': 'Source: ' + file }),
      EditorView.updateListener.of(u => { if (u.docChanged && !quiet) { on.changed(); if (u.startState.field(breaks) !== u.state.field(breaks) && String(breakLines(u.startState)) !== String(breakLines(u.state))) on.breaksChanged(breakLines(u.state)); } })
    ];
  };
  const view = new EditorView({ parent });
  const fresh = (file, text, lines) => { let s = EditorState.create({ doc: text, extensions: extensions(file) }); return s.update({ effects: setBreaks.of(lines || []) }).state; };
  return {
    view,
    show(file, text, lines) {                         // each file keeps its own undo history and cursor
      if (current !== null) states.set(current, view.state);
      current = file;
      const kept = states.get(file);
      view.setState(kept && kept.doc.toString() === text ? kept : fresh(file, text, lines));
    },
    forget(file) { if (file === undefined) { states.clear(); current = null; } else states.delete(file); if (file === current) current = null; },
    text: () => view.state.doc.toString(),
    messages(list) {                                   // [{ line, col, kind, text }] of this file
      const doc = view.state.doc;
      view.dispatch(setDiagnostics(view.state, list.filter(m => m.line >= 1 && m.line <= doc.lines).map(m => {
        const l = doc.line(m.line), at = Math.min(l.to, l.from + Math.max(0, m.col - 1)), w = /^\w+/.exec(l.text.slice(at - l.from));
        return { from: m.col ? at : l.from, to: m.col ? Math.max(Math.min(l.to, at + (w ? w[0].length : 1)), at) : l.to, severity: m.kind === 'error' ? 'error' : m.kind === 'warning' ? 'warning' : 'info', message: m.text };
      })));
    },
    go(line, col = 1) { const l = view.state.doc.line(Math.max(1, Math.min(line, view.state.doc.lines))); view.dispatch({ selection: { anchor: Math.min(l.to, l.from + Math.max(0, col - 1)) }, effects: EditorView.scrollIntoView(l.from, { y: 'center' }) }); view.focus(); },
    here(line) { view.dispatch({ effects: [setHere.of(line), ...(line ? [EditorView.scrollIntoView(view.state.doc.line(Math.min(line, view.state.doc.lines)).from, { y: 'nearest', yMargin: 60 })] : [])] }); },
    lock(yes) { view.dispatch({ effects: readOnly.reconfigure(yes ? EditorState.readOnly.of(true) : []) }); },
    // V32VI from vi.js, or null. The files opened before keep their undo history
    vi(which) { vi = which; view.dispatch({ effects: modal.reconfigure(keysOf()) }); for (const [f, s] of states) states.set(f, s.update({ effects: modal.reconfigure(keysOf()) }).state); },
    insert(text) { view.dispatch(view.state.replaceSelection(text), { scrollIntoView: true }); view.focus(); },
    word() { const s = view.state, r = s.selection.main; if (!r.empty) return s.sliceDoc(r.from, r.to).trim(); const w = /[\w$%#]*$/.exec(s.sliceDoc(s.doc.lineAt(r.from).from, r.from))[0], a = /^[\w$]*/.exec(s.sliceDoc(r.from, s.doc.lineAt(r.from).to))[0]; return w + a; },
    focus: () => view.focus()
  };
}
// Source text as HTML in the editor's colors, for the reader. kind: what a Markdown block says it is
const kinds = { c: cpp().language, cpp: cpp().language, h: cpp().language, asm: assembly, lua: luaCode, cs: csCode, csharp: csCode, basic: basicCode, bas: basicCode };
export function color(text, kind) {
  const safe = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])), l = kinds[kind];
  if (!l || text.length > 200000) return safe(text);
  let out = ''; highlightCode(text, l.parser.parse(text), colors, (s, c) => out += c ? `<span class="${c}">${safe(s)}</span>` : safe(s), () => out += '\n');
  return out;
}
export const parts = {
  state: { EditorSelection, MapMode, Prec, RangeSetBuilder, StateEffect, StateField }, language: { foldCode, matchBrackets, indentUnit, ensureSyntaxTree, StringStream },
  view: { EditorView, runScopeHandlers, Direction, ViewPlugin, Decoration, showPanel }, search: { SearchQuery, setSearchQuery, RegExpCursor },
  commands: { indentMore, indentLess, cursorLineBoundaryBackward, cursorLineBoundaryForward, cursorCharBackward, indentSelection, insertNewlineAndIndent, cursorCharLeft, toggleLineComment, undo, redo } };
export { opcodes };
