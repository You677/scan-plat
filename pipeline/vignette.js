// Images détourées d'un plat (WebP transparent), rendues depuis son modèle 3D, pour la carte du restaurant :
// <id>.webp (une vue) et <id>-tour.webp (25 vues, pour que le plat tourne sur la carte).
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
    // 25 vues du plat, de -40° à +40° autour de la vue de la carte, toutes recadrées pareil (carte.html les fait défiler)
    const r = await p.evaluate(async ({ NB, COL, ANGLE, BASE, LARGE }) => {
      const mv = document.getElementById('mv'); await mv.updateComplete;
      const image = () => new Promise((ok) => requestAnimationFrame(ok)), vues = [];
      let x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0;
      for (let i = 0; i < NB; i++) {
        mv.cameraOrbit = `${BASE + (2 * i / (NB - 1) - 1) * ANGLE}deg 52deg 118%`; mv.jumpCameraToGoal();
        for (let k = 0; k < 4; k++) await image();
        const img = new Image(); img.src = mv.toDataURL('image/png'); await img.decode();
        const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
        const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0); vues.push(c);
        const px = g.getImageData(0, 0, c.width, c.height).data;
        for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (px[(y * c.width + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
      const m = 6, W = vues[0].width, H = vues[0].height; x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(W - 1, x1 + m); y1 = Math.min(H - 1, y1 + m);
      const w = x1 - x0 + 1, h = y1 - y0 + 1, une = document.createElement('canvas'); une.width = w; une.height = h;
      une.getContext('2d').drawImage(vues[(NB - 1) / 2], x0, y0, w, h, 0, 0, w, h);
      const lw = Math.min(LARGE, w), lh = Math.round(lw * h / w), tour = document.createElement('canvas'); tour.width = lw * COL; tour.height = lh * Math.ceil(NB / COL);
      const g = tour.getContext('2d'); g.imageSmoothingQuality = 'high';
      vues.forEach((c, i) => g.drawImage(c, x0, y0, w, h, (i % COL) * lw, Math.floor(i / COL) * lh, lw, lh));
      return { une: une.toDataURL('image/webp', 0.86), tour: tour.toDataURL('image/webp', 0.72) };
    }, { NB: 25, COL: 5, ANGLE: 40, BASE: 25, LARGE: 540 });
    for (const [nom, data] of [[id + '.webp', r.une], [id + '-tour.webp', r.tour]]) {
      const sortie = path.join(racine, 'plats', 'vignettes', nom), octets = Buffer.from(data.split(',')[1], 'base64');
      fs.writeFileSync(sortie, octets); console.log('vignette :', nom, Math.round(octets.length / 1024) + ' Ko');
    }
  }
  await b.close();
})();
