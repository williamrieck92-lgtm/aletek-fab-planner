// Local stand-in for the Supabase endpoints the planner uses (auth + fab_plan_state), with CORS,
// so sync can be tested without touching the real project.   node scripts/standin.mjs [port=54331]
import http from 'node:http';
import path from 'node:path';

export function standin(port = 54331, users = { 'fab@example.com': 'fab-pass', 'ipad@example.com': 'fab-pass' }) {
  const rows = new Map(); // id -> { id, data, rev, updated_at }
  const log = [];
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,PATCH,OPTIONS' };
  const send = (res, code, body) => { res.writeHead(code, { ...cors, 'Content-Type': 'application/json' }); res.end(typeof body === 'string' ? body : JSON.stringify(body)); };
  const read = req => new Promise(ok => { const b = []; req.on('data', c => b.push(c)); req.on('end', () => ok(Buffer.concat(b).toString())); });
  const tok = email => ({ access_token: 'tok-' + email, refresh_token: 'ref-' + email, expires_in: 3600, user: { email } });
  const pick = (r, select) => Object.fromEntries((select || 'id,rev,data').split(',').map(f => {
    const m = /^(\w+):data->>(\w+)$/.exec(f); if (m) return [m[1], r.data && r.data[m[2]] != null ? String(r.data[m[2]]) : null];
    return [f, r[f]];
  }));
  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x'), body = await read(req);
    if (req.method === 'OPTIONS') return send(res, 204, '');
    log.push(`${req.method} ${u.pathname}${u.search}`);
    if (!req.headers.apikey) return send(res, 401, { message: 'No API key found in request' });
    if (u.pathname === '/auth/v1/token') {
      const j = JSON.parse(body || '{}');
      if (u.searchParams.get('grant_type') === 'password') return users[j.email] && users[j.email] === j.password ? send(res, 200, tok(j.email)) : send(res, 400, { error_description: 'Invalid login credentials' });
      const email = String(j.refresh_token || '').replace(/^ref-/, '');
      return users[email] ? send(res, 200, tok(email)) : send(res, 400, { error_description: 'Invalid Refresh Token' });
    }
    const who = /^Bearer tok-(.+)$/.exec(req.headers.authorization || '');
    if (!who || !users[who[1]]) return send(res, 401, { message: 'JWT expired' });
    if (u.pathname !== '/rest/v1/fab_plan_state') return send(res, 404, { message: 'not found' });
    const eq = k => { const v = u.searchParams.get(k); return v && v.startsWith('eq.') ? v.slice(3) : null; };
    const id = eq('id'), rev = eq('rev'), select = u.searchParams.get('select');
    const match = r => (id == null || r.id === id) && (rev == null || String(r.rev) === rev);
    if (req.method === 'GET') return send(res, 200, [...rows.values()].filter(match).map(r => pick(r, select)));
    const want = (req.headers.prefer || '').includes('return=representation');
    if (req.method === 'PATCH') {
      const patch = JSON.parse(body), hit = [...rows.values()].filter(match);
      for (const r of hit) Object.assign(r, patch, { updated_at: new Date().toISOString(), updated_by: who[1] });
      return send(res, 200, want ? hit.map(r => pick(r, select)) : '');
    }
    if (req.method === 'POST') {
      const list = [].concat(JSON.parse(body)), out = [], ignore = (req.headers.prefer || '').includes('ignore-duplicates');
      for (const r of list) {
        if (rows.has(r.id) && ignore) continue;
        const row = Object.assign(rows.get(r.id) || {}, r, { updated_at: new Date().toISOString(), updated_by: who[1] });
        rows.set(r.id, row); out.push(row);
      }
      return send(res, 201, want ? out.map(r => pick(r, select)) : '');
    }
    send(res, 405, { message: 'method not allowed' });
  });
  return new Promise(ok => server.listen(port, () => ok({ server, port: server.address().port, rows, log })));
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  const s = await standin(Number(process.argv[2] || 54331));
  console.log(`stand-in on http://localhost:${s.port}  (fab@example.com / fab-pass, ipad@example.com / fab-pass)`);
}
