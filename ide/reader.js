// V32READER: the pane with the tutorials. It shows the Markdown pages of a library (v32ref, or a course's own) as they are; library.json says what
// there is (tools/library.py in v32ref describes it; docs/IDE.md, "Reading beside the program").
//   const r = V32READER.make(parent, { home, place, first, kind(), project(key, spec, lib), insert(text) or null, open(yes), error(text), kept: { get(), put(bytes or null) } });
//     home: the library's address, or ''; place: a name for this page, under which it remembers where the reader was; first: the page to begin with; kept: where a library from a .zip stays for the next visit
//   r.show(page?)  r.look(word) -> true if it is explained somewhere  r.get(path) -> Promise<Uint8Array>  r.ready() -> Promise<library or null>
const V32READER = (() => {
const { tr, many } = V32LANG, esc = V32MD.esc, text = b => new TextDecoder().decode(b);
const up = p => p.replace(/[^/]*$/, ''), clean = p => { const out = []; for (const s of p.split('/')) if (s === '..') out.pop(); else if (s && s !== '.') out.push(s); return out.join('/'); };
const plain = p => p.replace(/\.(?:[a-z]{2})(\.md)$/, '$1');

function make(at, on) {
  at.innerHTML = `<div class="name rd-bar"><button data-rd="list" title="${tr('What there is to read')}">☰ ${tr('Contents')}</button><button data-rd="back" title="${tr('Back')}" aria-label="${tr('Back')}">←</button><span class="rd-title" data-rd="title"></span><span class="gap"></span><button data-rd="close" title="${tr('Close the tutorials')}" aria-label="${tr('Close the tutorials')}">×</button></div>
<div class="rd-page" data-rd="page" tabindex="0"></div><input type="file" accept=".zip" data-rd="pick" hidden>`;
  const $ = Object.fromEntries([...at.querySelectorAll('[data-rd]')].map(e => [e.dataset.rd, e])), page = $.page;
  let lib = null, from = null, coming = null, now = null, turn = 0; const past = [], urls = new Map();
  const key = () => `v32ide-read:${on.place || ''}:${lib ? lib.name : ''}`, keep = () => { if (now && lib) try { localStorage.setItem(key(), JSON.stringify([now, page.scrollTop])); } catch (e) {} };
  let timer; page.addEventListener('scroll', () => { clearTimeout(timer); timer = setTimeout(keep, 400); });

  // ---- where the files come from: an address, or a .zip ----
  const web = base => ({ async get(p) { const r = await fetch(new URL(p.split('/').map(encodeURIComponent).join('/'), base), { cache: 'no-cache' }); if (!r.ok) throw new Error(tr('{0} did not load', p)); return new Uint8Array(await r.arrayBuffer()); }, url: async p => new URL(p.split('/').map(encodeURIComponent).join('/'), base).href });
  const packed = files => ({ async get(p) { if (!files[p]) throw new Error(tr('{0} is not there', p)); return files[p]; },
    async url(p) { if (!urls.has(p)) urls.set(p, URL.createObjectURL(new Blob([await this.get(p)], { type: /\.svg$/i.test(p) ? 'image/svg+xml' : '' }))); return urls.get(p); } });
  async function anyOf(places) {                          // the first of these that has a library
    let why; for (const at of [].concat(places)) try { return await use(web(address(at))); } catch (e) { why = why || e; }
    throw why;
  }
  async function use(source) {
    const l = JSON.parse(text(await source.get('library.json')));
    if (l.format !== 1 || !Array.isArray(l.shelves)) throw new Error(tr('library.json is of a kind this IDE does not know'));
    for (const u of urls.values()) URL.revokeObjectURL(u); urls.clear(); past.length = 0; now = null;
    from = source; return lib = { projects: {}, words: {}, languages: ['en'], name: '', home: '', ...l };
  }
  const address = a => new URL(/\/$/.test(a) ? a : a + '/', location.href).href;
  // what was opened from a .zip last, else the page's own; not found is no error here: the pane says what can be done
  const ready = () => coming = coming || (async () => {
    try { const z = await on.kept.get(); if (z) return await use(packed(await on.unzip(z))); } catch (e) { await on.kept.put(null).catch(() => {}); }
    if (on.home) try { return await use(web(address(on.home))); } catch (e) { return null; }
    return null;
  })();

  // ---- showing ----
  const inLanguage = p => { const l = V32LANG.now(); return l !== 'en' && lib.languages.includes(l) ? p.replace(/\.md$/, `.${l}.md`) : p; };
  const named = t => t && (t[V32LANG.now()] || t.en) || '';
  const say = html => { page.innerHTML = `<div class="rd-text">${html}</div>`; page.scrollTop = 0; };
  const title = t => { $.title.textContent = t; $.title.title = t; $.back.disabled = !past.length; };
  const linkTo = (p, html, cls = '') => `<a href="#" data-to="${esc(p)}"${cls && ` class="${cls}"`}>${html}</a>`;
  function neighbours(p) { for (const s of lib.shelves) { const i = s.pages.findIndex(x => x.file === p); if (i >= 0) return [s.pages[i - 1], s.pages[i + 1], s]; } return []; }
  const button = (k, label) => `<button class="rd-project" data-project="${esc(k)}" title="${esc(k)}">▶ ${esc(label || lib.projects[k].name)}</button>`;

  function nothing() {
    title(tr('Tutorials'));
    say(`<h1>${tr('Tutorials')}</h1><p>${tr('The tutorials of v32ref can be read here, beside your program, and their examples open as projects.')}</p><p>${on.home ? tr('They did not load from {0}. You may be offline, or the page may have been opened from a disk.', `<code>${esc(on.home)}</code>`) : tr('This page has none of its own.')}</p>
<p>${on.web ? `<button data-do="web">${tr('Load them from GitHub')}</button> ` : ''}<button data-do="zip">${tr('Open a library from a .zip…')}</button></p><p class="dim">${tr('The .zip is what `make library-zip` makes in v32ref. It stays in this browser for the next visit.').replace(/`([^`]*)`/, '<code>$1</code>')}</p>`);
  }
  function contents() {
    title(lib.name || tr('Contents'));
    const mine = lib.shelves.filter(s => s.kind && s.kind === on.kind()), l = [...lib.shelves.filter(s => !s.kind), ...mine, ...lib.shelves.filter(s => s.kind && !mine.includes(s))];
    const last = now && neighbours(now)[2];
    say(`<h1>${tr('Contents')}</h1>${l.map(s => `<details${!s.kind || s === last || !last && s === mine[0] ? ' open' : ''}><summary>${esc(s.kind || s.dir ? named(s.title) : lib.name)}</summary><ul>${s.pages.map(p => `<li>${linkTo(p.file, esc(named(p.title)), p.file === now ? 'here' : '')}</li>`).join('')}</ul></details>`).join('')}
<p class="dim">${esc([lib.name, lib.version].filter(Boolean).join(' '))}</p><p><button data-do="zip">${tr('Open a library from a .zip…')}</button>${from.zip || on.zipped ? ` <button data-do="away">${tr('Back to the page’s own')}</button>` : ''}</p>`);
  }
  function code(t, kind) {
    if (kind === 'mermaid') return `<details><summary>${tr('A diagram, as text')}</summary><pre><code>${esc(t)}</code></pre>${lib.home ? `<p><a href="${esc(lib.home + here)}" target="_blank" rel="noopener">${tr('See it drawn, on GitHub')}</a></p>` : ''}</details>`;
    const can = on.insert && /^(c|cpp|h|asm|lua|cs|csharp|basic|bas)$/.test(kind);
    return `<div class="rd-code"><span class="rd-do"><button data-do="copy">${tr('Copy')}</button>${can ? `<button data-do="insert" title="${tr('Into your program, where its cursor is')}">${tr('Insert')}</button>` : ''}</span><pre><code>${on.color ? on.color(t, kind) : esc(t)}</code></pre></div>`;
  }
  let here = '';                                         // the file being shown, in its own language
  function where(href) { const [p, a = ''] = href.split('#'); let q = p; try { q = decodeURIComponent(p); } catch (e) {} return [q ? clean(up(here) + q) : here, a]; }
  const folder = p => Object.keys(lib.projects).filter(k => k.startsWith(p.replace(/\/?$/, '/')));
  function link(href, html) {
    if (/^\w+:/.test(href)) return `<a href="${esc(href)}" target="_blank" rel="noopener">${html}</a>`;
    const [p, a] = where(href);
    if (lib.projects[p]) return `<a href="#" class="rd-open" data-project="${esc(p)}" title="${esc(tr('Open {0} as a project', p))}">${html}</a>`;
    return linkTo(p + (a ? '#' + a : ''), html);
  }
  // `examples/hello/hello.lua` in the text is as good as a link
  function span(t) { if (/^[\w.\-\/]+\/$/.test(t)) { const d = [clean(up(here) + t), clean(t)].find(p => p && /(^|\/)examples\//.test(p) && folder(p).length); if (d) return linkTo(d + '/', `<code>${esc(t)}</code>`); }
    const p = /^[\w.\-\/]+$/.test(t) && t.includes('/') && [clean(up(here) + t), clean(t)].find(p => lib.projects[p]); return p ? `<code class="rd-named" data-project="${esc(p)}" title="${esc(tr('Open {0} as a project', p))}">${esc(t)}</code>` : ''; }
  // pictures that arrive above the place that was asked for would push it away: until the reader is scrolled, it is found again
  const pictures = (again = () => {}) => { let still = true; const left = page.querySelectorAll('img[data-src]').length, stop = () => { still = false; }; if (left) for (const e of ['wheel', 'pointerdown', 'keydown', 'touchstart']) page.addEventListener(e, stop, { once: true });
    for (const i of page.querySelectorAll('img[data-src]')) { const p = i.dataset.src; delete i.dataset.src; i.removeAttribute('data-src'); i.onload = () => { if (still) again(); }; from.url(p).then(u => { i.src = u; }, () => { i.replaceWith(i.alt || p); }); } };
  function scrollTo(a) { const e = a && [...page.querySelectorAll('[data-at]')].find(e => e.dataset.at === a); if (e) { for (let d = e.closest('details'); d; d = d.parentElement.closest('details')) d.open = true; page.scrollTop += e.getBoundingClientRect().top - page.getBoundingClientRect().top - 8; } return !!e; }

  async function go(to, { back = false, top = 0 } = {}) {
    if (!await ready()) return nothing();
    const me = ++turn, [p, a = ''] = to.split('#'), base = plain(p);
    if (!back && now) { past.push([now, page.scrollTop]); if (past.length > 50) past.shift(); }
    try {
      if (/\.md$/i.test(base)) {
        let file = inLanguage(base), data;
        try { data = await from.get(file); } catch (e) { if (file === base) throw e; data = await from.get(file = base); }
        if (me !== turn) return;
        here = file; const r = V32MD.render(text(data).replace(/^\*\*English\*\* \| .*\n|^\[English\].*\n/, ''), { link, code, span, image: (src, alt) => /^https?:/.test(src) ? `<a href="${esc(src)}" target="_blank" rel="noopener">${esc(alt || src)}</a>` : `<img data-src="${esc(where(src)[0])}" alt="${esc(alt)}">` });
        const linked = [...r.html.matchAll(/data-project="([^"]+)"/g)].map(m => m[1]), folders = [...r.html.matchAll(/data-to="([^"#]+)\/?"/g)].filter(m => !/\.\w+$/.test(m[1]) && /examples\/[^/]+/.test(m[1])).flatMap(m => folder(m[1])), [before, after] = neighbours(base);
        const used = [...new Set([...linked, ...(folders.length <= 12 ? folders : [])])];
        const strip = used.length ? `<p class="rd-examples"><span class="dim">${tr('Examples of this page:')}</span> ${used.map(k => button(k)).join(' ')}</p>` : '';
        const feet = before || after ? `<nav class="rd-feet">${before ? linkTo(before.file, '← ' + esc(named(before.title))) : '<span></span>'}${after ? linkTo(after.file, esc(named(after.title)) + ' →') : ''}</nav>` : '';
        page.innerHTML = `<div class="rd-text">${r.html.includes('</h1>') ? r.html.replace('</h1>', () => '</h1>' + strip) : strip + r.html}${feet}</div>`;
        now = base; title(r.title || base); page.scrollTop = 0; const place = () => { if (me === turn && !scrollTo(a)) page.scrollTop = top; }; place(); pictures(place); keep();
      } else {
        const inside = folder(base);
        if (/\.(png|jpe?g|gif|webp|svg)$/i.test(base)) { here = base; say(`<h1>${esc(base.replace(/.*\//, ''))}</h1><img data-src="${esc(base)}" alt="">`); pictures(); }
        else if (inside.length && !lib.projects[base]) { here = base + '/'; say(`<h1>${esc(base)}</h1><p>${tr('Programs in this folder. Each opens as a project:')}</p><p class="rd-examples">${inside.map(k => button(k, k.slice(base.replace(/\/?$/, '/').length))).join(' ')}</p>`); }
        else {
          const data = await from.get(base); if (me !== turn) return;
          here = base; const t = text(data), kind = (/\.(\w+)$/.exec(base) || [])[1] || '';
          say(`<h1>${esc(base.replace(/.*\//, ''))}</h1>${data.subarray(0, 4000).includes(0) ? `<p class="dim">${tr('{0} KB. There is nothing to show for this kind of file.', (data.length / 1024).toFixed(1))}</p>` : code(t, { hpp: 'cpp', inc: 'asm', bi: 'basic' }[kind] || kind)}`);
        }
        now = base; title(base.replace(/.*\//, ''));
      }
    } catch (e) { if (me === turn) { title(tr('Not found')); say(`<h1>${tr('Not found')}</h1><p>${esc(e.message)}</p>${lib.home ? `<p><a href="${esc(lib.home + base)}" target="_blank" rel="noopener">${tr('Look for it on GitHub')}</a></p>` : ''}`); } }
  }
  async function start() {
    if (!await ready()) return nothing();
    let l; try { l = JSON.parse(localStorage.getItem(key())); } catch (e) {}
    if (Array.isArray(l) && typeof l[0] === 'string') await go(l[0], { back: true, top: +l[1] || 0 }); else if (on.first) await go(on.first); else contents();
  }
  async function zip(file) {
    try { const b = new Uint8Array(await file.arrayBuffer()), files = await on.unzip(b); if (!files['library.json']) throw new Error(tr('there is no library.json in it')); await use(packed(files)); on.zipped = true; coming = Promise.resolve(lib); await on.kept.put(b).catch(() => {}); contents(); }
    catch (e) { on.error(`${file.name}: ${e.message}`); }
  }
  at.addEventListener('click', async e => {
    const t = e.target.closest('a[href="#"], button, code[data-project]'); if (!t || !at.contains(t)) return;
    e.preventDefault();
    if (t.dataset.project) { on.project(t.dataset.project, lib.projects[t.dataset.project], lib); return; }
    if (t.dataset.to) { const [p, a] = t.dataset.to.split('#'); if (plain(p) === now && a) { past.push([now, page.scrollTop]); $.back.disabled = false; scrollTo(a); } else go(t.dataset.to); return; }
    const source = () => t.closest('.rd-code').querySelector('code').textContent;
    switch (t.dataset.rd || t.dataset.do) {
      case 'list': if (lib) { if (now) past.push([now, page.scrollTop]); contents(); } else nothing(); break;
      case 'back': { const p = past.pop(); if (p) { if (p[0] === now && here && page.querySelector('.rd-text h1[data-at]')) { page.scrollTop = p[1]; $.back.disabled = !past.length; } else go(p[0], { back: true, top: p[1] }); } break; }
      case 'close': on.open(false); break;
      case 'copy': try { await navigator.clipboard.writeText(source()); const was = t.textContent; t.textContent = tr('Copied'); setTimeout(() => { t.textContent = was; }, 1200); } catch (x) { on.error(tr('The browser does not let this page copy.')); } break;
      case 'insert': on.insert(source() + '\n'); break;
      case 'zip': $.pick.click(); break;
      case 'web': say(`<p>${tr('Loading…')}</p>`); try { await anyOf(on.web); coming = Promise.resolve(lib); try { localStorage.setItem('v32ide-read-web', '1'); } catch (x) {} contents(); } catch (x) { nothing(); on.error(x.message); } break;
      case 'away': await on.kept.put(null).catch(() => {}); on.zipped = false; coming = lib = from = now = null; past.length = 0; await ready() ? contents() : nothing(); break;
    }
  });
  $.pick.onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) zip(f); };
  $.back.disabled = true;
  return {
    show: p => p ? go(p) : now ? Promise.resolve() : start(), get: p => from.get(p), ready, state: () => ({ now, here, lib }),
    async look(word) {
      if (!await ready()) { nothing(); return false; }
      const w = lib.words, shelf = lib.shelves.find(s => s.kind && s.kind === on.kind() && w[s.dir]), tables = [w[shelf ? shelf.dir : ''] || {}, w[''] || {}];
      for (const t of tables) for (const k of [word, word.toUpperCase(), word.replace(/^[#%]|^--#/, '')]) if (k && typeof t[k] === 'string') { await go(t[k]); return true; }
      return false;
    }
  };
}
return { make };
})();
