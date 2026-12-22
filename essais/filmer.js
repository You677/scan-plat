// Filme un plat inventé : node essais/filmer.js <scène> <dossier> [numéros de photos]   (NAVIGATEUR=chemin de Chrome, sinon celui de la machine)
const { chromium } = (() => { try { return require('playwright-core'); } catch { return require('playwright'); } })(); const fs = require('fs'), path = require('path');
const [nom, dossier, seules] = process.argv.slice(2), racine = path.resolve(__dirname, '..'), site = process.env.SITE || racine;
(async () => {
  const b = await chromium.launch({ ...(process.env.NAVIGATEUR ? { executablePath: process.env.NAVIGATEUR } : process.env.CI ? { channel: 'chrome' } : {}), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 920, height: 1220 } });
  p.on('pageerror', (e) => console.log('ERREUR', e.message)); p.on('console', (m) => m.type() === 'error' && console.log('page :', m.text()));
  await p.route('http://site.local/**', (r) => { const u = new URL(r.request().url()).pathname, f = path.join(u.startsWith('/lib/') ? site : racine, u); if (u === '/') return r.fulfill({ contentType: 'text/html', body: '<!doctype html><script type="importmap">{"imports":{"three":"/lib/three/three.module.js"}}</script><body style="margin:0"></body>' }); if (!fs.existsSync(f)) return r.fulfill({ status: 404, body: '' }); r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(f) }); });
  await p.goto('http://site.local/'); fs.mkdirSync(dossier, { recursive: true }); const t = Date.now();
  const n = await p.evaluate(async (nom) => { const m = await import('/essais/scenes.js'); window.film = await m.preparer(nom, 900, 1200); return film.N; }, nom);
  for (const i of seules ? seules.split(',').map(Number) : Array.from({ length: n }, (_, k) => k)) fs.writeFileSync(path.join(dossier, `p_${String(i + 1).padStart(3, '0')}.jpg`), Buffer.from((await p.evaluate((i) => film.filmer(i), i)).split(',')[1], 'base64'));
  console.log(nom, ':', fs.readdirSync(dossier).length, 'photos,', ((Date.now() - t) / 1000).toFixed(0), 's'); await b.close();
})().catch((e) => { console.error(e.message.slice(0, 600)); process.exit(1); });
