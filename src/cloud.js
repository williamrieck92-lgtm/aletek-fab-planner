// Aletek Fab Week Planner – web edition (iPad, phone, any browser).
// The team's data lives in one Supabase row (table fab_plan_state, id 'main') instead of a shared file.
// This gives the planner's sync engine a "file handle" with the same shape as a real one:
//   getFile() -> { lastModified: rev, text() }   (cheap: only rev is read until text() is called)
//   createWritable() -> { write(text), close() } (close saves only if nobody saved since we read; otherwise SyncConflict,
//                                                  and the engine reads again, merges and retries)
// The product list is a second row (id 'products') so iPads never need to load Products.xlsx themselves.
(function () {
  const CFG = window.FWP_CFG;
  const base = CFG.url.replace(/\/+$/, '');
  const T = '/rest/v1/fab_plan_state', ROW = 'main';
  const SK = 'aletek-fab-week-planner-session', LK = 'aletek-fab-week-planner-email';
  let session = null;
  try { session = JSON.parse(localStorage.getItem(SK) || 'null'); } catch (e) {}

  const named = (name, msg) => { const e = new Error(msg); e.name = name; return e; };
  const C = { offline: false };

  async function call(path, init = {}, auth = true, retried = false) {
    const h = new Headers(init.headers);
    h.set('apikey', CFG.anonKey);
    if (auth) h.set('Authorization', 'Bearer ' + await token(retried));
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 30000);
    let res;
    try { res = await fetch(base + path, Object.assign({}, init, { headers: h, signal: ctl.signal })); C.offline = false; }
    catch (e) { C.offline = true; throw new Error('No connection. Changes are saved on this device and sync when the connection is back.'); }
    finally { clearTimeout(timer); }
    if (res.status === 401 && auth && !retried) return call(path, init, auth, true); // token rejected: refresh once and retry
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      let msg = body;
      try { const j = JSON.parse(body); msg = j.error_description || j.msg || j.message || j.error || body; } catch (e) {}
      if (/fab_plan_state/.test(msg) && /(does not exist|schema cache)/.test(msg)) msg = 'The planner\'s table is not set up in Supabase yet (run docs/supabase-setup.sql).';
      const err = new Error(String(msg || res.statusText).slice(0, 300)); err.status = res.status; throw err;
    }
    return res;
  }
  const json = async (path, init) => (await call(path, init)).json();

  function store(j, email) {
    session = { access_token: j.access_token, refresh_token: j.refresh_token, expires_at: j.expires_at || Math.floor(Date.now() / 1000) + (j.expires_in || 3600), email: (j.user && j.user.email) || email };
    localStorage.setItem(SK, JSON.stringify(session));
  }
  let refreshing = null; // one refresh at a time: the refresh token rotates
  async function token(force) {
    if (!session) throw named('SignedOut', 'Not signed in. Sign in to sync with the team.');
    if (!force && session.expires_at - 60 > Date.now() / 1000) return session.access_token;
    if (!refreshing) refreshing = (async () => {
      try {
        const r = await call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: session.refresh_token }) }, false);
        store(await r.json(), session.email);
        return session.access_token;
      } catch (e) {
        if (e.status === 400 || e.status === 401) { session = null; localStorage.removeItem(SK); throw named('SignedOut', 'Signed out. Sign in again to keep syncing.'); }
        throw e;
      } finally { refreshing = null; }
    })();
    return refreshing;
  }

  const handle = {
    name: 'Aletek cloud',
    rev: null, // rev of the copy last read with text(); a save must match it
    async getFile() {
      const r = await json(`${T}?id=eq.${ROW}&select=rev`);
      return {
        lastModified: r.length ? r[0].rev : -1,
        text: async () => {
          const d = await json(`${T}?id=eq.${ROW}&select=rev,data`);
          handle.rev = d.length ? d[0].rev : null;
          return d.length ? JSON.stringify(d[0].data) : '';
        }
      };
    },
    async createWritable() {
      let txt = '';
      return {
        write: async t => { txt = t; },
        close: async () => {
          const body = JSON.stringify(handle.rev == null ? { id: ROW, rev: 1, data: JSON.parse(txt) } : { rev: handle.rev + 1, data: JSON.parse(txt) });
          const r = handle.rev == null
            // first save ever: create the row, but never overwrite one another device has just created
            ? await json(`${T}?on_conflict=id&select=rev`, { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'resolution=ignore-duplicates,return=representation' }, body })
            // later saves: only if the row is still the copy we read (same rev)
            : await json(`${T}?id=eq.${ROW}&rev=eq.${handle.rev}&select=rev`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' }, body });
          if (!r.length) throw named('SyncConflict', 'Saved on another device at the same moment');
          handle.rev = r[0].rev;
        }
      };
    }
  };

  Object.assign(C, {
    handle,
    signedIn: () => !!session,
    email: () => (session && session.email) || '',
    lastEmail: () => localStorage.getItem(LK) || '',
    async signIn(email, password) {
      email = String(email || '').trim();
      if (!email || !password) throw new Error('Enter your email and password');
      let r;
      try { r = await call('/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) }, false); }
      catch (e) { throw new Error(e.status === 400 ? 'Email or password not accepted' : e.message); }
      store(await r.json(), email);
      localStorage.setItem(LK, email);
    },
    signOut() { session = null; localStorage.removeItem(SK); handle.rev = null; },
    async productsAt() { const r = await json(`${T}?id=eq.products&select=at:data->>at`); return r.length ? r[0].at : ''; },
    async getProducts() { const r = await json(`${T}?id=eq.products&select=data`); return r.length ? r[0].data : null; },
    async putProducts(data) {
      await call(`${T}?on_conflict=id`, { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ id: 'products', rev: 0, data }) });
    }
  });
  window.FWP_CLOUD = C;
})();
