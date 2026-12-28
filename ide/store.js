// Projects on the web server: data-server="ADDRESS of v32store", server/v32store.c. The same functions as local.js has, for the same places in ide.js.
//
//   const S = V32STORE.make(tr, address, folder)      address: "/~{user}/cgi-bin/v32store.cgi" asks for the name too; folder: a course, whose projects are apart from the others
//   await S.start(ask)      signs in: ask({ name, user, wrong }) -> { user, key }, or null to give up -> { version, user, made }
//   watch() looks every quarter of a minute, and when the page is seen again: there is no connection that stays open, which would cost the server a process for each page
const V32STORE = { make(tr, address, folder) {
  const KEY = 'v32store-key:' + address, USER = 'v32store-user', asksName = address.includes('{user}'), q = encodeURIComponent, EVERY = 15000;
  const get = (s, k) => { try { return s().getItem(k) || ''; } catch (e) { return ''; } }, set = (s, k, v) => { try { s().setItem(k, v); } catch (e) {} };
  const tab = () => sessionStorage, here = () => localStorage;      // the key only as long as this tab is open: the computer may be one that many use
  let user = asksName ? get(here, USER) : '', key = get(tab, KEY), stop = null;
  const error = (t, more) => Object.assign(new Error(t), more);
  async function call(method, what, args = {}, body, headers = {}) {
    let url = address.replace('{user}', q(user)); url += (url.includes('?') ? '&' : '?') + 'do=' + what;
    for (const k in args) url += `&${k}=${q(args[k])}`;
    if (folder) url += '&d=' + q(folder);
    const size = !body ? 0 : body.length || 0;
    let r;                                               // keepalive: what is saved as the page closes still arrives, if it is not large
    try { r = await fetch(url, { method, body, cache: 'no-store', credentials: 'same-origin', keepalive: method === 'POST' && size < 60000, headers: { 'X-V32-Store': '1', ...(key ? { 'X-V32-Key': key } : {}), ...headers } }); } catch (e) { throw error(tr('the server does not answer')); }
    if (r.headers.get('X-V32-Store') !== '1') throw error(r.status === 404 && asksName ? tr('there is no storage for {0} on this server', user) : tr('{0} is not v32store, or does not run ({1})', url.split('?')[0], r.status), { nobody: r.status === 404 && asksName });
    if (r.ok || r.status === 412) return r;
    const said = await r.text();
    if (r.status === 403 && said === 'the key is not right') throw error(tr('the key is not right any more: load the page again to sign in'), { key: true });
    if (r.status === 413) throw error(tr('this file is too large for the server: at most {0} MB', Math.round(said / (1 << 20) * 10) / 10));
    throw error(r.status === 507 ? tr('there is no space left for you on the server') : said || r.statusText, { status: r.status });
  }
  const json = async (...a) => (await call(...a)).json();
  return {
    async start(ask) {
      for (let wrong = '', first = true; ; first = false) {
        if (!asksName || user && key) try {
          const r = await json('POST', 'start');
          if (key) set(tab, KEY, key);
          if (asksName) set(here, USER, user);
          return r;
        } catch (e) {
          if (!e.key && !e.nobody) throw e;
          wrong = first ? '' : e.key ? tr('That key is not right.') : e.message + '.';
        }
        const v = await ask({ name: asksName, user, wrong });
        if (!v) return null;
        if (asksName) user = v.user.trim().replace(/^~/, '');
        key = v.key.replace(/[^\w-]/g, '');              // a header takes no other letters
        if (asksName && !/^[\w][\w.-]*$/.test(user)) user = '';
      }
    },
    projects: () => json('GET', 'projects'),
    fresh: p => json('POST', 'new', { p }),
    forget: p => call('POST', 'forget', { p }),
    list: p => json('GET', 'list', { p }),
    get: async (p, f) => new Uint8Array(await (await call('GET', 'file', { p, f })).arrayBuffer()),
    async put(p, f, data, time) {
      const r = await call('POST', 'put', { p, f }, data, { 'X-V32-Time': time || 'new', 'Content-Type': 'application/octet-stream' }), t = await r.text();
      return r.ok ? { time: t } : { other: t };
    },
    drop: (p, f) => call('POST', 'drop', { p, f }),
    about: (p, v) => v === undefined ? json('GET', 'about', { p }) : call('POST', 'keep', { p }, new TextEncoder().encode(JSON.stringify(v)), { 'Content-Type': 'application/octet-stream' }),
    watch(p, changed, lost) {
      if (stop) stop();
      let was = null, away = false, busy = false, over = false;
      const look = async () => {
        if (busy || over || document.hidden) return;
        busy = true;
        try {
          const now = JSON.stringify((await this.list(p)).sort());
          if (over) return;
          if (away) { away = false; lost(false); }
          if (was !== null && now !== was) changed();
          was = now;
        } catch (e) { if (!over && away !== e.message) { away = e.message; lost(true, away); } } finally { busy = false; }
      };
      const timer = setInterval(look, EVERY); document.addEventListener('visibilitychange', look); addEventListener('online', look); look();
      stop = () => { over = true; clearInterval(timer); document.removeEventListener('visibilitychange', look); removeEventListener('online', look); };
    }
  };
} };
