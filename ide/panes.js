// The borders between the panes, which can be dragged. A border is a strip of its own over the line; what it moves is a CSS variable.
// Sizes are kept in the browser, in pixels as they were wished for; a smaller window makes less of them without forgetting them.
const V32PANES = (() => {
  const { tr } = V32LANG;
  const KEY = 'v32ide-panes', clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  let kept = {}; try { const k = JSON.parse(localStorage.getItem(KEY)); if (k && typeof k === 'object') kept = k; } catch (e) {}
  const keep = (key, v) => { if (v === null) delete kept[key]; else kept[key] = Math.round(v); try { localStorage.setItem(KEY, JSON.stringify(kept)); } catch (e) {} };

  // pane: the element that changes. at(): { key, down: is it a horizontal border, sign: 1 if the pane grows to the right or down, lo, hi, name: the variable, on: where it is set }
  function border({ pane, at, label, className = '', changed = () => {} }) {
    const e = document.createElement('div'); let drag = null;
    e.className = 'split ' + className; e.tabIndex = 0; e.setAttribute('role', 'separator'); e.setAttribute('aria-label', label); e.title = tr('Drag to change the size; double-click for the usual one');
    const size = a => pane.getBoundingClientRect()[a.down ? 'height' : 'width'];
    function place() {
      const a = at(), v = kept[a.key];
      e.classList.toggle('down', a.down); e.setAttribute('aria-orientation', a.down ? 'horizontal' : 'vertical');
      if (typeof v === 'number' && a.hi > a.lo) a.on.style.setProperty(a.name, clamp(v, a.lo, a.hi) + 'px'); else a.on.style.removeProperty(a.name);
      e.setAttribute('aria-valuemin', Math.round(a.lo)); e.setAttribute('aria-valuemax', Math.round(Math.max(a.lo, a.hi))); e.setAttribute('aria-valuenow', Math.round(size(a)));
    }
    function to(v) { const a = at(); keep(a.key, v === null ? null : clamp(v, a.lo, Math.max(a.lo, a.hi))); place(); changed(); }
    e.onpointerdown = p => { if (p.button) return; const a = at(); drag = { from: a.down ? p.clientY : p.clientX, size: size(a), moved: false }; e.setPointerCapture(p.pointerId); e.classList.add('held'); p.preventDefault(); e.focus({ preventScroll: true }); };
    e.onpointermove = p => { if (!drag) return; const a = at(), d = (a.down ? p.clientY : p.clientX) - drag.from; if (!drag.moved && Math.abs(d) < 3) return; drag.moved = true; to(drag.size + a.sign * d); };
    e.onlostpointercapture = e.onpointercancel = () => { drag = null; e.classList.remove('held'); };
    e.ondblclick = () => to(null);
    e.onkeydown = k => {
      const a = at(), step = { [a.down ? 'ArrowUp' : 'ArrowLeft']: -1, [a.down ? 'ArrowDown' : 'ArrowRight']: 1 }[k.key];
      if (step) to(size(a) + step * a.sign * (k.shiftKey ? 64 : 16)); else if (k.key === 'Enter') to(null); else if (k.key === 'Home') to(a.lo); else if (k.key === 'End') to(a.hi); else return;
      k.preventDefault(); k.stopPropagation();
    };
    e.place = place;
    return e;
  }

  // An editor with its work beside a pane of tools, or above it when there is little room. first: the pane comes before the work
  function side({ root, middle, pane, key, narrow, label, first = false, least = 120, changed }) {
    const e = border({ pane, label, changed, at: () => {
      const down = root.classList.contains(narrow), all = down ? middle.clientHeight : middle.clientWidth;
      return { key: key + (down ? '-h' : '-w'), down, sign: first ? 1 : -1, lo: down ? 60 : least, hi: all - (down ? 80 : 160), name: down ? '--side-h' : '--side-w', on: root };
    } });
    if (first) pane.after(e); else pane.before(e);
    return e;
  }
  return { border, side };
})();
