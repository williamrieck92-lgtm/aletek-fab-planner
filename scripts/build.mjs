// Builds dist/ for GitHub Pages: the planner page (src/app.html, a copy of ../Fab Week Planner.html) with the cloud
// sync, home-screen icons, manifest and an offline cache added.   npm run build
//   npm run sync-source   copies the shared source file in first (run it after changing the PC version)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';

const ROOT = path.resolve(import.meta.dirname, '..');
const SRC = path.join(ROOT, 'src'), DIST = path.join(ROOT, 'dist');

if (process.argv.includes('--sync-source')) {
  const from = path.resolve(ROOT, '..', 'Fab Week Planner.html');
  fs.copyFileSync(from, path.join(SRC, 'app.html'));
  console.log('src/app.html <- ' + from);
  process.exit(0);
}

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });

// ---- icons: same design as the PC version's icon (black tile, red/white/red bars) ----
function shade(x, y, pad) {
  const k = 1 - 2 * pad / 100; x = (x - pad) / k; y = (y - pad) / k;   // pad = safe margin for maskable icons
  const rr = (x0, y0, w, h, r) => { const cx = Math.max(x0 + r, Math.min(x, x0 + w - r)), cy = Math.max(y0 + r, Math.min(y, y0 + h - r)); return (x - cx) ** 2 + (y - cy) ** 2 <= r * r && x >= x0 && x <= x0 + w && y >= y0 && y <= y0 + h; };
  if (rr(20, 26, 42, 10, 5)) return [0xe3, 0x04, 0x14, 255];
  if (rr(32, 45, 48, 10, 5)) return [255, 255, 255, 255];
  if (rr(20, 64, 50, 10, 5)) return [0xe3, 0x04, 0x14, 255];
  return [0x1a, 0x18, 0x19, 255];                                         // full tile: iOS rounds the corners itself
}
function png(n, pad = 0) {
  const ss = 3, raw = Buffer.alloc((n * 4 + 1) * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let r = 0, g = 0, b = 0;
    for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) { const c = shade((x + (i + .5) / ss) / n * 100, (y + (j + .5) / ss) / n * 100, pad); r += c[0]; g += c[1]; b += c[2]; }
    const o = y * (n * 4 + 1) + 1 + x * 4;
    raw[o] = r / ss / ss; raw[o + 1] = g / ss / ss; raw[o + 2] = b / ss / ss; raw[o + 3] = 255;
  }
  const crcT = Array.from({ length: 256 }, (_, k) => { let c = k; for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = buf => { let c = 0xffffffff; for (const v of buf) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(n, 0); ih.writeUInt32BE(n, 4); ih[8] = 8; ih[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
fs.writeFileSync(path.join(DIST, 'apple-touch-icon.png'), png(180));
fs.writeFileSync(path.join(DIST, 'icon-192.png'), png(192));
fs.writeFileSync(path.join(DIST, 'icon-512.png'), png(512));
fs.writeFileSync(path.join(DIST, 'icon-maskable-512.png'), png(512, 12));
fs.writeFileSync(path.join(DIST, 'manifest.webmanifest'), JSON.stringify({
  name: 'Aletek Fab Week Planner', short_name: 'Fab Planner', start_url: './', scope: './', display: 'standalone', orientation: 'any',
  background_color: '#1a1819', theme_color: '#1a1819',
  icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png' }, { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
}));
fs.copyFileSync(path.join(SRC, 'cloud-config.js'), path.join(DIST, 'cloud-config.js'));
fs.copyFileSync(path.join(SRC, 'cloud.js'), path.join(DIST, 'cloud.js'));

// ---- the page ----
let html = fs.readFileSync(path.join(SRC, 'app.html'), 'utf8');
const once = (from, to) => { if (html.split(from).length !== 2) throw new Error('build: expected exactly one ' + JSON.stringify(from) + ' in src/app.html'); html = html.replace(from, () => to); };
once('<meta name="viewport" content="width=device-width,initial-scale=1">', `<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#1a1819">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black">
<meta name="apple-mobile-web-app-title" content="Fab Planner">
<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
<style>header{padding-top:max(env(safe-area-inset-top),0px)}body{-webkit-text-size-adjust:100%}</style>`);
once('\n<script>\n', `\n<script src="cloud-config.js"></script>\n<script src="cloud.js"></script>\n<script>\n`);
html = html.replace(/<\/body>(?![\s\S]*<\/body>)/, `<script>
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(e => console.warn('offline cache', e));
</script>
</body>`);
fs.writeFileSync(path.join(DIST, 'index.html'), html);
fs.writeFileSync(path.join(DIST, '.nojekyll'), '');

// ---- offline cache (same approach as the QA Inspection app) ----
const list = fs.readdirSync(DIST).filter(f => f !== 'sw.js' && f !== '.nojekyll').sort();
const hash = crypto.createHash('sha256');
for (const f of list) hash.update(f).update(fs.readFileSync(path.join(DIST, f)));
const version = hash.digest('hex').slice(0, 12);
fs.writeFileSync(path.join(DIST, 'sw.js'), `// generated by scripts/build.mjs
// Start page: network first (4 s) so an update arrives at once; the saved copy is used offline.
// Other files: saved copy first, else network. Supabase calls are never cached.
const CACHE = 'aletek-fab-planner-${version}';
const FILES = ${JSON.stringify(['./', ...list.filter(f => f !== 'index.html')])};
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('aletek-fab-planner-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
const timeout = ms => new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms));
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      try {
        const res = await Promise.race([fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }), timeout(4000)]);
        if (res.ok) { c.put('./', res.clone()); return res; }
      } catch (err) {}
      return (await c.match('./')) || fetch(req);
    })());
    return;
  }
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = await c.match(req, { ignoreSearch: true });
    if (hit) return hit;
    const res = await fetch(req);
    if (res.ok) c.put(req, res.clone());
    return res;
  })());
});
`);
const size = list.reduce((n, f) => n + fs.statSync(path.join(DIST, f)).size, 0);
console.log(`dist/: ${list.length + 1} files, ${(size / 1024).toFixed(0)} KB · cache ${version}`);
