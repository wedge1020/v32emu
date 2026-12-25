// The IDE when v32emu itself serves it (v32emu --ide): projects are folders of this computer, which host/serve.c lets the page work on.
//
//   const L = V32LOCAL.make(tr)
//   await L.start()                      the key of the address (#start=, #key=), kept for this tab -> { version, window, made }
//   L.projects() -> [[name, folder]]     L.fresh(name) -> name     L.choose() -> name or null: the system's folder dialog     L.forget(name)
//   L.list(name) -> [[path, size, time]] L.get(name, path) -> bytes     L.put(name, path, bytes, time) -> { time } or { other: time }: it has changed there
//   L.drop(name, path)                   L.about(name[, value])         L.run([[file, bytes], ...]): in v32emu's window
//   L.watch(name, changed, lost)         changed() after another program has written there, and at the start; lost(true) when v32emu has ended, lost(false) when it is back
const V32LOCAL = { make(tr) {
  let key = null, stop = null;
  const KEY = 'v32ide-key', bytes = s => new TextEncoder().encode(s), q = encodeURIComponent;
  const ended = () => new Error(tr('v32emu is not running any more: start it again'));
  async function call(method, what, body, headers = {}, signal) {
    let r;
    try { r = await fetch('/api/' + what, { method, body, signal, cache: 'no-store', headers: { ...(key ? { 'X-V32-Key': key } : {}), ...headers } }); } catch (e) { if (signal && signal.aborted) throw e; throw ended(); }
    if (r.ok || r.status === 412) return r;
    if (r.status === 403 && what !== 'start' && (await r.clone().text()) === 'the key is not right') throw Object.assign(new Error(tr('v32emu was started again: use the address that it shows now')), { final: true });
    throw new Error(await r.text() || r.statusText);
  }
  const json = async (...a) => (await call(...a)).json();
  return {
    async start() {
      const said = new URLSearchParams(location.hash.slice(1)), headers = {};
      let was = null; try { was = sessionStorage.getItem(KEY); } catch (e) {}
      if (said.get('start')) headers['X-V32-Ticket'] = said.get('start');
      if (said.get('key') || was) headers['X-V32-Key'] = said.get('key') || was;
      said.delete('start'); said.delete('key');      // not in the browser's history, and not in a bookmark
      history.replaceState(null, '', location.pathname + location.search + (String(said) ? '#' + said : ''));
      let r; try { r = await json('POST', 'start', undefined, headers); } catch (e) { throw /key is not right/.test(e.message) ? new Error(tr('This page opens with the address that v32emu --ide shows')) : e; }
      key = r.key; try { sessionStorage.setItem(KEY, key); } catch (e) {}
      return { ...r, asked: !!headers['X-V32-Ticket'] || !was || headers['X-V32-Key'] !== was };
    },
    projects: () => json('GET', 'projects'),
    fresh: n => json('POST', `new?p=${q(n)}`),
    choose: () => json('POST', 'choose'),
    forget: n => call('POST', `forget?p=${q(n)}`),
    list: n => json('GET', `list?p=${q(n)}`),
    get: async (n, f) => new Uint8Array(await (await call('GET', `file?p=${q(n)}&f=${q(f)}`)).arrayBuffer()),
    async put(n, f, data, time) {
      const r = await call('PUT', `file?p=${q(n)}&f=${q(f)}`, data, { 'X-V32-Time': time || 'new' }), t = await r.text();
      return r.ok ? { time: t } : { other: t };
    },
    drop: (n, f) => call('DELETE', `file?p=${q(n)}&f=${q(f)}`),
    about: (n, v) => v === undefined ? json('GET', `about?p=${q(n)}`) : call('PUT', `about?p=${q(n)}`, JSON.stringify(v)),
    run(files) {
      const parts = [];
      for (const [name, data] of files) { const n = bytes(name), h = new DataView(new ArrayBuffer(8)); h.setUint32(0, n.length, true); h.setUint32(4, data.length, true); parts.push(h.buffer, n, data); }
      return call('POST', 'run', new Blob(parts));
    },
    watch(name, changed, lost) {
      if (stop) stop.abort();
      const mine = stop = new AbortController();
      (async () => {
        let away = false;
        while (!mine.signal.aborted) {
          try {
            const r = (await call('GET', `events?p=${q(name)}`, undefined, {}, mine.signal)).body.getReader(), text = new TextDecoder();
            if (away) { away = false; lost(false); }
            for (let left = ''; ;) {
              const { value, done } = await r.read(); if (done) break;
              left += text.decode(value, { stream: true }); const l = left.split('\n'); left = l.pop();
              if (l.includes('changed') || l.includes('hello')) changed();
            }
          } catch (e) { if (mine.signal.aborted) return; if (away !== e.message) { away = e.message; lost(true, away); } if (e.final) return; }
          await new Promise(ok => setTimeout(ok, 1500));
        }
      })();
    }
  };
} };
