// Local preview: stand-in Supabase on :54331 and the built app on :5191 (also reachable as 127.0.0.1:5191,
// a different origin, so two "devices" with separate storage can be tested side by side).
//   npm run build && node scripts/dev.mjs   then open http://localhost:5191/?cloud=http://localhost:54331
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { standin } from './standin.mjs';

const DIST = path.resolve(import.meta.dirname, '..', 'dist');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
await standin(54331);
http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const f = path.join(DIST, p === '/' ? 'index.html' : p);
  if (!f.startsWith(DIST) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('not found'); }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(f).pipe(res);
}).listen(5191, () => console.log('app on http://localhost:5191/?cloud=http://localhost:54331  (fab@example.com / fab-pass)'));
