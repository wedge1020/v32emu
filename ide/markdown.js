// V32MD: Markdown as GitHub writes it, to HTML, for the reader. V32MD.render(text, { link(href, html, title), image(src, alt), code(text, kind), span(text) -> HTML or nothing: `text` in a line }) -> { html, title, heads: [{ level, text, id }] }
// Everything of the text is escaped: of HTML only <br>, <kbd>, <sub>, <sup>, <b>, <i>, <code>, <a id>, <details> and <summary> come through, without attributes.
const V32MD = (() => {
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// a heading's id, as GitHub (and tools/checklinks.py) makes it
const slug = s => s.replace(/<[^>]+>/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').trim().toLowerCase().replace(/[^\p{L}\p{N}\p{M}_\- ]/gu, '').replace(/ /g, '-');
const simple = /&lt;(\/?(?:kbd|sub|sup|b|i|em|strong|code)|br ?\/?)&gt;/gi;

function render(source, on) {
  const lines = source.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n'), refs = {}, seen = {}, heads = [];
  { let fence = null; for (let i = 0; i < lines.length; i++) {      // [name]: address
    const f = /^ {0,3}(`{3,}|~{3,})/.exec(lines[i]); if (f && (!fence || f[1].startsWith(fence))) { fence = fence ? null : f[1]; continue; }
    const m = !fence && /^ {0,3}\[([^\]]+)\]:\s*<?(\S+?)>?(?:\s+["'(](.*)["')])?\s*$/.exec(lines[i]); if (m) { refs[m[1].toLowerCase()] = m[2]; lines[i] = ''; } } }
  const link = (href, html) => /^(https?:|mailto:|#|[^:]*$)/i.test(href) ? on.link(href, html) : html;      // no javascript:
  function inline(s) {
    const kept = [], keep = html => `\0${kept.push(html) - 1}\0`;
    s = s.replace(/\0/g, '');
    s = s.replace(/(?<![`\\])(`+)(?!`)([^]*?[^`])\1(?!`)/g, (m, q, t) => { t = /^ .*[^ ].* $/.test(t) ? t.slice(1, -1) : t; return keep((on.span && on.span(t)) || `<code>${esc(t)}</code>`); });
    s = s.replace(/<a\s+(?:id|name)="([\w\-.:]+)"\s*>(?:\s*<\/a>)?/g, (m, id) => keep(`<span data-at="${id}"></span>`)).replace(/<\/a>/g, '');
    s = s.replace(/\\([!-\/:-@[-`{-~])/g, (m, c) => keep(esc(c)));
    s = s.replace(/<(https?:\/\/[^\s>]+)>/g, (m, u) => keep(link(u, esc(u))));
    s = esc(s).replace(simple, (m, t) => `<${t.toLowerCase()}>`);
    const back = t => t.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/\0(\d+)\0/g, (m, n) => kept[n].replace(/<[^>]*>/g, ''));
    s = s.replace(/!\[([^\]]*)\]\(([^()\s]+)(?:\s+&quot;.*?&quot;)?\)/g, (m, alt, src) => keep(on.image(back(src), back(alt))));
    const styled = t => t.replace(/\*\*\*(?=\S)([^]*?\S)\*\*\*/g, '<b><i>$1</i></b>').replace(/\*\*(?=\S)([^]*?\S)\*\*/g, '<b>$1</b>').replace(/(?<![\w*])\*(?=[^\s*])([^*]*?[^\s*])\*(?![\w*])/g, '<i>$1</i>')
      .replace(/(?<![\w_])__(?=\S)([^]*?\S)__(?![\w_])/g, '<b>$1</b>').replace(/(?<![\w_])_(?=[^\s_])([^_]*?[^\s_])_(?![\w_])/g, '<i>$1</i>').replace(/~~(?=\S)([^]*?\S)~~/g, '<s>$1</s>');
    s = s.replace(/\[((?:[^\[\]]|\[[^\]]*\])*)\]\(((?:[^()\s]|\([^()\s]*\))+)(?:\s+&quot;.*?&quot;)?\)/g, (m, t, u) => keep(link(back(u), styled(t))));
    s = s.replace(/\[([^\[\]]+)\](?:\[([^\[\]]*)\])?/g, (m, t, r) => { const u = refs[back(r || t).toLowerCase()]; return u ? keep(link(u, styled(t))) : m; });
    s = s.replace(/(?<![\w\/"=])https?:\/\/[^\s<>\0]*[^\s<>\0.,;:!?)'"]/g, u => keep(link(back(u), u)));
    s = styled(s).replace(/ {2,}\n/g, '<br>');
    for (let i = 0; i < 6 && s.includes('\0'); i++) s = s.replace(/\0(\d+)\0/g, (m, n) => kept[n]);
    return s;
  }
  const row = l => { const out = []; let s = l.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, ''), cell = '', code = false;
    for (let i = 0; i < s.length; i++) { const c = s[i]; if (c === '\\' && s[i + 1] === '|') { cell += '|'; i++; } else if (c === '|' && !code) { out.push(cell); cell = ''; } else { if (c === '`') code = !code && s.indexOf('`', i + 1) > 0; cell += c; } }
    return [...out, cell].map(c => c.trim()); };
  const item = /^( *)([-*+]|\d{1,9}[.)])( +|$)/;
  const starts = (l, next) => /^ {0,3}(#{1,6}\s|>|`{3,}|~{3,}|([-*_])( *\2){2,} *$)/.test(l) || item.test(l) && !/^ *\d/.test(l) || /^ *1[.)] /.test(l) || /^ {0,3}<\/?(details|summary|!--)/i.test(l) || !!next && l.includes('|') && /^[ |:\-]+$/.test(next) && next.includes('-') && next.includes('|');
  function blocks(l) {
    let out = '', i = 0;
    while (i < l.length) {
      const s = l[i]; let m;
      if (!s.trim()) { i++; continue; }
      if (m = /^( {0,3})(`{3,}|~{3,}) *([^\s`]*)/.exec(s)) {
        const end = new RegExp(`^ {0,3}${m[2][0] === '~' ? '~' : '`'}{${m[2].length},} *$`), body = []; i++;
        while (i < l.length && !end.test(l[i])) body.push(l[i++].replace(new RegExp(`^ {0,${m[1].length}}`), ''));
        i++; out += on.code(body.join('\n'), m[3].toLowerCase()); continue;
      }
      if (m = /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(s)) {
        let id = slug(m[2]); const n = seen[id] || 0; seen[id] = n + 1; if (n) id += '-' + n;
        const html = inline(m[2]); heads.push({ level: m[1].length, text: html.replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&'), id });
        out += `<h${m[1].length} data-at="${esc(id)}">${html}</h${m[1].length}>`; i++; continue;
      }
      if (/^ {0,3}([-*_])( *\1){2,} *$/.test(s)) { out += '<hr>'; i++; continue; }
      if (/^ {0,3}<!--/.test(s)) { while (i < l.length && !l[i].includes('-->')) i++; i++; continue; }
      if (/^ {0,3}<\/?(details|summary)/i.test(s)) {           // on lines of their own, as GitHub wants them
        out += s.replace(/<\/?(?:details|summary)[^>]*>|(?:(?!<\/?(?:details|summary))[^])+/gi, t => /^<\/?(details|summary)/i.test(t) ? t.replace(/^(<\/?\w+)[^>]*>/, '$1>').toLowerCase() : inline(t)); i++; continue;
      }
      if (/^ {0,3}>/.test(s)) {
        const body = []; while (i < l.length && (/^ {0,3}>/.test(l[i]) || l[i].trim() && body.length && body[body.length - 1].trim() && !starts(l[i]))) body.push(l[i++].replace(/^ {0,3}> ?/, ''));
        const a = /^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/i.exec(body[0]); out += a ? `<blockquote class="${a[1].toLowerCase()}">${blocks(body.slice(1))}</blockquote>` : `<blockquote>${blocks(body)}</blockquote>`; continue;
      }
      if (s.includes('|') && i + 1 < l.length && /^[ |:\-]+$/.test(l[i + 1]) && l[i + 1].includes('-') && row(l[i + 1]).every(c => /^:?-+:?$/.test(c)) && row(l[i + 1]).length === row(s).length) {
        const at = row(l[i + 1]).map(c => c.endsWith(':') ? c.startsWith(':') ? ' class="mid"' : ' class="end"' : ''), line = (r, t) => `<tr>${at.map((a, k) => `<${t}${a}>${inline(r[k] || '')}</${t}>`).join('')}</tr>`;
        out += `<div class="table"><table><thead>${line(row(s), 'th')}</thead><tbody>`; i += 2;
        while (i < l.length && l[i].trim() && l[i].includes('|')) out += line(row(l[i++]), 'td');
        out += '</tbody></table></div>'; continue;
      }
      if (m = item.exec(s)) {
        const ordered = /\d/.test(m[2]), base = m[1].length, mark = m[2].slice(-1), items = []; let loose = false;
        while (i < l.length && (m = item.exec(l[i])) && Math.abs(m[1].length - base) < 2 && /\d/.test(m[2]) === ordered && m[2].slice(-1) === mark) {
          const pad = m[1].length + m[2].length + Math.max(1, m[3].length > 4 ? 1 : m[3].length), body = [l[i++].slice(pad)];
          for (; i < l.length; i++) {
            const t = l[i], lead = /^ */.exec(t)[0].length;
            if (!t.trim()) { let j = i + 1; while (j < l.length && !l[j].trim()) j++; if (j < l.length && /^ */.exec(l[j])[0].length >= pad) { body.push(''); continue; } if (j < l.length && item.test(l[j]) && Math.abs(/^ */.exec(l[j])[0].length - base) < 2) loose = true; break; }
            if (lead >= pad) body.push(t.slice(pad)); else if (item.test(t) || starts(t)) { if (lead > base + 1) body.push(t.slice(lead)); else break; } else if (!l[i - 1].trim()) break; else body.push(t.trim());
          }
          items.push(body); while (i < l.length && !l[i].trim()) i++;
        }
        loose = loose || items.some(b => b.some((t, k) => !t.trim() && k < b.length - 1));
        const first = +/\d+/.exec(s), html = b => { let h = blocks(b); const c = /^\[([ xX])\] /.exec(b[0]); if (c) h = h.replace(/\[[ xX]\] /, `<input type="checkbox" disabled${c[1] === ' ' ? '' : ' checked'}> `); return loose ? h : h.replace(/^<p>([^]*?)<\/p>/, '$1'); };
        out += `<${ordered ? 'ol' + (first !== 1 ? ` start="${first}"` : '') : 'ul'}>${items.map(b => `<li>${html(b)}</li>`).join('')}</${ordered ? 'ol' : 'ul'}>`; continue;
      }
      if (/^ {4}/.test(s)) { const body = []; while (i < l.length && (/^ {4}/.test(l[i]) || !l[i].trim())) body.push(l[i++].slice(4)); out += on.code(body.join('\n').replace(/\n+$/, ''), ''); continue; }
      const body = [s]; i++; while (i < l.length && l[i].trim() && !starts(l[i], l[i + 1])) body.push(l[i++].replace(/^ +/, ''));
      out += `<p>${inline(body.join('\n'))}</p>`;
    }
    return out;
  }
  const html = blocks(lines);
  return { html, heads, title: (heads.find(h => h.level === 1) || heads[0] || { text: '' }).text };
}
return { render, slug, esc };
})();
if (typeof module !== 'undefined') module.exports = V32MD;
