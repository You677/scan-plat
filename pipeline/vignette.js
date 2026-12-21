// Image détourée d'un plat (WebP transparent), rendue depuis son modèle 3D, pour la carte du restaurant.
// Usage : node pipeline/vignette.js <dossier du site> <id> [<id> ...]
// Le rendu reprend les réglages de la page du plat (même lumière, même matière) : vue de 3/4 en plongée.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const racine = path.resolve(process.argv[2] || '.');
const ids = process.argv.slice(3);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.glb': 'model/gltf-binary', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.hdr': 'application/octet-stream' };

(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 1 });
  // le site est servi depuis le disque, sans serveur
  await p.route('http://site.local/**', (r) => {
    const f = path.join(racine, decodeURIComponent(new URL(r.request().url()).pathname));
    if (!f.startsWith(racine) || !fs.existsSync(f)) return r.fulfill({ status: 404, body: '' });
    r.fulfill({ status: 200, contentType: TYPES[path.extname(f)] || 'application/octet-stream', body: fs.readFileSync(f) });
  });
  await p.route('http://site.local/', (r) => r.fulfill({ status: 200, contentType: 'text/html', body:
    `<!doctype html><html><body style="margin:0;background:transparent">
     <script type="module" src="/lib/model-viewer.min.js"></script>
     <model-viewer id="mv" style="width:900px;height:900px;background:transparent" interaction-prompt="none"
       tone-mapping="neutral" environment-image="neutral" shadow-intensity="1.6" shadow-softness="1"
       camera-orbit="25deg 52deg auto" field-of-view="26deg"></model-viewer></body></html>` }));
  await p.goto('http://site.local/');
  await p.waitForFunction(() => customElements.get('model-viewer'));
  fs.mkdirSync(path.join(racine, 'plats', 'vignettes'), { recursive: true });
  for (const id of ids) {
    const glb = `/plats/${id}.glb`;
    if (!fs.existsSync(path.join(racine, glb))) { console.log('pas de modèle :', id); continue; }
    await p.evaluate((src) => new Promise((ok) => { const mv = document.getElementById('mv'); mv.addEventListener('load', ok, { once: true }); mv.src = src; }), glb);
    await p.waitForTimeout(1500);
    // recadrage serré sur le plat (avec une petite marge), puis WebP transparent, léger pour le téléphone
    const data = await p.evaluate(async () => {
      const mv = document.getElementById('mv'); await mv.updateComplete;
      const img = new Image(); img.src = mv.toDataURL('image/png'); await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const g = c.getContext('2d'); g.drawImage(img, 0, 0);
      const px = g.getImageData(0, 0, c.width, c.height).data;
      let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
      for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (px[(y * c.width + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      const m = 12; x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(c.width - 1, x1 + m); y1 = Math.min(c.height - 1, y1 + m);
      const d = document.createElement('canvas'); d.width = x1 - x0 + 1; d.height = y1 - y0 + 1;
      d.getContext('2d').drawImage(c, x0, y0, d.width, d.height, 0, 0, d.width, d.height);
      return d.toDataURL('image/webp', 0.86);
    });
    const sortie = path.join(racine, 'plats', 'vignettes', id + '.webp');
    fs.writeFileSync(sortie, Buffer.from(data.split(',')[1], 'base64'));
    console.log('vignette :', sortie);
  }
  await b.close();
})();
