// The languages of the pages: tr('Loading {0}…', name) is the text in the visitor's language. English is the source: the text itself is the key.
// The other languages are in page.LL.json (embed.js) and ide.LL.json (ide.js): { "English": "translation" }; what is not there stays English.
// tools/lang.py puts them after this file, and checks them (make langcheck). embed.js and ide.js both bring this file; the first one stays.
globalThis.V32LANG = globalThis.V32LANG || (() => {
const tables = { en: {} }, names = { en: 'English' };
let now = 'en';
const tr = (s, ...v) => ((tables[now] || {})[s] || s).replace(/\{(\d)\}/g, (m, n) => n in v ? v[n] : m);
const one = l => String(l || '').toLowerCase().split(/[-_.]/)[0];
return {
  tr, names, now: () => now,
  // for counted things: many(3, '{0} error', '{0} errors'). French counts 0 as one
  many: (n, single, plural) => tr(n === 1 || n === 0 && now === 'fr' ? single : plural, n),
  add(lang, name, table) { names[lang] = name; Object.assign(tables[lang] = tables[lang] || {}, table); },
  use(lang) { now = one(lang) in tables ? one(lang) : 'en'; return now; },
  // the page's own (data-lang), else what this visitor chose, else the first of the browser's languages that is here
  choose(wanted) {
    let kept = null; try { kept = localStorage.getItem('v32emu:lang'); } catch (e) {}
    return this.use([wanted, kept, ...(typeof navigator === 'undefined' ? [] : navigator.languages || [])].map(one).find(l => l in tables));
  },
  keep(lang) { try { localStorage.setItem('v32emu:lang', lang); } catch (e) {} },
  // the <option>s of a language menu
  options: () => Object.keys(names).map(l => `<option value="${l}"${l === now ? ' selected' : ''}>${names[l]}</option>`).join('')
};
})();
if (typeof module !== 'undefined') module.exports = globalThis.V32LANG;
