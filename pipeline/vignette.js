// Image détourée d'un plat (WebP transparent) pour la carte du restaurant : plats/vignettes/<id>.webp
// Elle s'affiche tout de suite, avant la petite 3D (plats/vignettes/<id>.glb, faite par mini.py), avec exactement
// le même cadrage : c'est lib/plat-vivant.js qui règle la caméra, ici comme sur la carte.
// Usage : node pipeline/vignette.js <dossier du site> <id> [<id> ...]   (NAVIGATEUR=chemin de Chrome, sinon celui de la machine)
//         --attendre : ouvre le navigateur, puis attend une ligne sur l'entrée avant de commencer. Il met une vingtaine de secondes à démarrer
//         sur une machine neuve : autant le faire pendant que le modèle se calcule.
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');

const racine = path.resolve(process.argv[2] || '.');
const ids = process.argv.slice(3).filter((a) => !a.startsWith('--'));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.glb': 'model/gltf-binary', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.hdr': 'application/octet-stream' };
function lireVues() {
  const vues = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(racine, 'plats', 'plats.json'), 'utf8')).filter((p) => p.vue).map((p) => [p.id, p.vue]));
  try { Object.assign(vues, JSON.parse(fs.readFileSync('/tmp/vues.json', 'utf8'))); } catch { /* calcul local : tout est déjà dans plats.json */ }
  return vues;
}

(async () => {
  const b = await chromium.launch({ ...(process.env.NAVIGATEUR ? { executablePath: process.env.NAVIGATEUR } : { channel: 'chrome' }), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1000, height: 1000 }, deviceScaleFactor: 1 });
  // le site est servi depuis le disque, sans serveur
  await p.route('http://site.local/**', (r) => {
    const f = path.join(racine, decodeURIComponent(new URL(r.request().url()).pathname));
    if (!f.startsWith(racine) || !fs.existsSync(f)) return r.fulfill({ status: 404, body: '' });
    r.fulfill({ status: 200, contentType: TYPES[path.extname(f)] || 'application/octet-stream', body: fs.readFileSync(f) });
  });
  await p.route('http://site.local/', (r) => r.fulfill({ status: 200, contentType: 'text/html', body:
    '<!doctype html><html><body style="margin:0;background:transparent"><script type="module" src="/lib/model-viewer.min.js"></script><script src="/lib/plat-vivant.js"></script></body></html>' }));
  await p.goto('http://site.local/');
  await p.waitForFunction(() => customElements.get('model-viewer') && window.PlatVivant);
  if (process.argv.includes('--attendre') && !(await new Promise((ok) => { process.stdin.once('data', () => ok(true)); process.stdin.once('end', () => ok(false)); }))) { await b.close(); return; }
  process.stdin.pause(); const vues = lireVues();
  fs.mkdirSync(path.join(racine, 'plats', 'vignettes'), { recursive: true });
  for (const id of ids) {
    const glb = `/plats/${id}.glb`;
    if (!fs.existsSync(path.join(racine, glb)) || !vues[id]) { console.log('pas de modèle ou pas de cadrage :', id); continue; }
    const image = await p.evaluate(async ({ src, vue, L }) => {
      const C = PlatVivant.cadre(...vue), mv = document.createElement('model-viewer'); PlatVivant.regler(mv, C);
      mv.style.cssText = `display:block;width:${L}px;height:${Math.round(L * C.rp)}px;background:transparent`; document.body.replaceChildren(mv);
      await new Promise((ok, ko) => { mv.addEventListener('load', ok, { once: true }); mv.addEventListener('error', ko, { once: true }); mv.src = src; });
      for (let k = 0; k < 4; k++) await new Promise((ok) => requestAnimationFrame(ok)); await new Promise((ok) => setTimeout(ok, 250));
      const img = new Image(); img.src = mv.toDataURL('image/png'); await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d').drawImage(img, 0, 0); return c.toDataURL('image/webp', 0.84);
    }, { src: glb, vue: vues[id], L: 960 });
    const octets = Buffer.from(image.split(',')[1], 'base64'); fs.writeFileSync(path.join(racine, 'plats', 'vignettes', id + '.webp'), octets);
    console.log('vignette :', id, Math.round(octets.length / 1024) + ' Ko');
  }
  await b.close();
})();
