// Montrer un ingrédient du doigt sur la photo du plat : le doigt laisse un trait de peinture, et ce trait dit où est l'ingrédient.
// Montrer.creer(hote, { film, src, vue, couleur, trait(chemin) }) → { vue, tourner(v), peindre(liste), actif(oui) }
//   film : ce que rend Film.photos() ; src : adresse de l'image du tour ; chemin : [[x, y], …] de 0 à 1 dans la photo
//   liste : [{ nom, vue, chemin }] les ingrédients déjà montrés
(() => {
  const st = document.createElement('style');
  st.textContent = `.montrer{position:relative;overflow:hidden;touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;cursor:crosshair;background:#0c0c0d}
.montrer canvas{position:absolute;inset:0;width:100%;height:100%;display:block}.montrer .fait{position:absolute;left:0;top:0;white-space:nowrap;pointer-events:none;color:#fff;font:var(--g-nom,700) calc(14px*var(--k-nom,1))/1.1 var(--noms,"Figtree",system-ui,sans-serif);letter-spacing:var(--e-nom,.04em);text-transform:var(--casse-nom,none);text-shadow:0 1px 5px rgb(0 0 0/.8)}`;
  document.head.append(st);
  const hasard = (g) => () => { g |= 0; g = g + 0x6D2B79F5 | 0; let t = Math.imul(g ^ g >>> 15, 1 | g); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

  // Un coup de brosse plate : la peinture couvre au milieu, les poils dépassent sur les bords et aux deux bouts. On voit l'aliment à travers.
  function brosse(g, P, l, couleur, alpha, graine) {
    const r = hasard(graine), Q = P.length > 1 ? P : [[P[0][0] - l * 0.4, P[0][1] + 1], [P[0][0] + l * 0.4, P[0][1] - 1]], F = Q.length - 1;
    const bord = Q.map(([x, y], i) => { const a = Q[Math.max(0, i - 1)], b = Q[Math.min(F, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], n = Math.hypot(dx, dy) || 1; return { x, y, u: dx / n, v: dy / n }; });
    // une ligne parallèle au geste, à o du milieu, rallongée de a au départ et de z à l'arrivée
    const poil = (o, a, z) => bord.map((p, i) => [p.x - p.v * o + (i ? 0 : -p.u * a) + (i === F ? p.u * z : 0), p.y + p.u * o + (i ? 0 : -p.v * a) + (i === F ? p.v * z : 0)]);
    const T = document.createElement('canvas'); T.width = g.canvas.width; T.height = g.canvas.height; const t = T.getContext('2d'); t.setTransform(g.getTransform()); t.strokeStyle = couleur; t.lineCap = t.lineJoin = 'round';
    const N = 15, pas = l / N; for (let k = 0; k < N; k++) {
      const c = Math.abs(k / (N - 1) - 0.5) * 2, L = poil((k / (N - 1) - 0.5) * l, (1 - c * c) * l * 0.2 + r() * 4, (1 - c * c) * l * 0.25 + r() * 9);
      t.globalAlpha = c > 0.8 ? 0.45 + 0.4 * r() : 0.86 + 0.14 * r(); t.lineWidth = pas * (1.15 + 0.5 * r()); t.beginPath(); L.forEach(([x, y], i) => (i ? t.lineTo(x, y) : t.moveTo(x, y))); t.stroke();
    }
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = alpha; g.drawImage(T, 0, 0); g.restore();
  }
  // le chemin du doigt, sans ses tremblements
  const lisse = (P) => { const O = [P[0]]; for (const p of P) { const q = O[O.length - 1]; if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 5) O.push(p); } if (O.length < 3) return O; return O.map((p, i) => { const a = O[Math.max(0, i - 1)], b = O[Math.min(O.length - 1, i + 1)]; return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4]; }); };

  function creer(hote, o) {
    const { film: f } = o, photo = document.createElement('canvas'), encre = document.createElement('canvas'), noms = document.createElement('div'), gp = photo.getContext('2d'), ge = encre.getContext('2d'), tour = new Image(), nettes = new Map();
    hote.classList.add('montrer'); hote.style.aspectRatio = f.l + '/' + f.h; hote.replaceChildren(photo, encre, noms); tour.src = o.src;
    let v = o.vue, L = 1, H = 1, faits = [], doigt = null, actif = true, graine = 5;

    function dessiner() {
      const c = tour.naturalWidth / f.colonnes, h = tour.naturalHeight / Math.ceil(f.n / f.colonnes), n = nettes.get(v); gp.setTransform(1, 0, 0, 1, 0, 0); gp.imageSmoothingQuality = 'high';
      if (n) gp.drawImage(n, 0, 0, photo.width, photo.height); else if (c) gp.drawImage(tour, (v % f.colonnes) * c, Math.floor(v / f.colonnes) * h, c, h, 0, 0, photo.width, photo.height);
      const d = encre.width / L; ge.setTransform(d, 0, 0, d, 0, 0); ge.clearRect(0, 0, L, H); noms.replaceChildren();
      const ici = faits.filter((x) => x.vue === v).map((x) => { const P = x.chemin.map(([a, b]) => [a * L, b * H]), X = P.map((p) => p[0]), Y = P.map((p) => p[1]); return { nom: x.nom, P, g: Math.min(...X) - 11, d: Math.max(...X) + 11, h: Math.min(...Y) - 11, b: Math.max(...Y) + 11 }; }), pris = [...ici];
      ici.forEach((x, k) => brosse(ge, x.P, 17, o.couleur, 0.66, 11 + k * 7));
      // chaque nom à côté de son trait, là où il ne cache rien
      for (const x of ici) {
        const e = document.createElement('span'); e.className = 'fait'; if (window.Lettrage) Lettrage.ecrire(e, x.nom); else e.textContent = x.nom; noms.append(e);
        const w = e.offsetWidth, h = e.offsetHeight, cx = (x.g + x.d) / 2, cy = (x.h + x.b) / 2, place = [[x.d + 5, cy - h / 2], [x.g - w - 5, cy - h / 2], [cx - w / 2, x.h - h - 3], [cx - w / 2, x.b + 3]].map(([a, c]) => { const q = { g: Math.max(6, Math.min(L - w - 6, a)), h: Math.max(6, Math.min(H - h - 6, c)) }; q.d = q.g + w; q.b = q.h + h; q.gene = pris.reduce((s, y) => s + Math.max(0, Math.min(q.d, y.d) - Math.max(q.g, y.g)) * Math.max(0, Math.min(q.b, y.b) - Math.max(q.h, y.h)), 0); return q; }).sort((a, b) => a.gene - b.gene)[0];
        pris.push(place); e.style.transform = `translate(${place.g.toFixed(1)}px,${place.h.toFixed(1)}px)`;
      }
      if (doigt) brosse(ge, lisse(doigt), 22, o.couleur, 0.85, graine);
    }
    // la photo en grand arrive juste après celle du tour, quand on s'arrête
    let patience = 0;
    function affiner() { clearTimeout(patience); if (nettes.has(v)) return; const w = v; patience = setTimeout(async () => { const i = await createImageBitmap(f.photos[w * f.parVue].blob).catch(() => null); if (!i) return; if (nettes.size > 3) { const [k, b] = nettes.entries().next().value; b.close(); nettes.delete(k); } nettes.set(w, i); if (w === v) dessiner(); }, 160); }
    function taille() { const b = hote.getBoundingClientRect(), d = Math.min(3, devicePixelRatio || 1); if (!b.width) return; L = b.width; H = b.height; for (const c of [photo, encre]) { c.width = Math.round(L * d); c.height = Math.round(H * d); } dessiner(); affiner(); }

    const ici = (e) => { const b = hote.getBoundingClientRect(); return [Math.max(0, Math.min(L, e.clientX - b.left)), Math.max(0, Math.min(H, e.clientY - b.top))]; };
    hote.addEventListener('pointerdown', (e) => { if (!actif || doigt || e.button) return; e.preventDefault(); try { hote.setPointerCapture(e.pointerId); } catch { /* doigt déjà levé */ } doigt = [ici(e)]; graine = (graine * 7 + 3) % 97; dessiner(); });
    hote.addEventListener('pointermove', (e) => { if (!doigt) return; for (const x of e.getCoalescedEvents ? [...e.getCoalescedEvents(), e] : [e]) doigt.push(ici(x)); dessiner(); });
    hote.addEventListener('pointerup', () => { if (!doigt) return; const P = lisse(doigt); doigt = null; dessiner(); o.trait(P.map(([x, y]) => [x / L, y / H])); });
    hote.addEventListener('pointercancel', () => { doigt = null; dessiner(); });
    new ResizeObserver(taille).observe(hote); tour.onload = dessiner;
    return { get vue() { return v; }, tourner(n) { v = n; dessiner(); affiner(); }, peindre(l) { faits = l; dessiner(); }, actif(x) { actif = x; } };
  }

  /* Ce que le calcul de la 3D doit savoir d'un trait : un point pour un petit ingrédient, jusqu'à cinq le long d'un ingrédient allongé
     (sans les bouts du trait, où le doigt déborde souvent). rapport : hauteur / largeur de la photo. */
  function points(chemin, rapport) {
    const D = [0]; for (let i = 1; i < chemin.length; i++) D.push(D[i - 1] + Math.hypot(chemin[i][0] - chemin[i - 1][0], (chemin[i][1] - chemin[i - 1][1]) * rapport));
    const T = D[D.length - 1], a = (d) => { let i = 1; while (i < D.length - 1 && D[i] < d) i++; if (D.length < 2) return chemin[0]; const k = (d - D[i - 1]) / (D[i] - D[i - 1] || 1); return [0, 1].map((j) => +(chemin[i - 1][j] + (chemin[i][j] - chemin[i - 1][j]) * Math.max(0, Math.min(1, k))).toFixed(4)); };
    if (T < 0.05) return [a(T / 2)]; const n = Math.max(2, Math.min(5, Math.round(T / 0.07))); return Array.from({ length: n }, (_, k) => a(T * (0.1 + 0.8 * k / (n - 1))));
  }
  window.Montrer = { creer, points };
})();
