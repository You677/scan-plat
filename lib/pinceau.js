// Traits au pinceau sec, dessinés en SVG (nets sur tous les écrans) : plusieurs touches effilées qui se recouvrent,
// des soies qui se séparent et des éclats le long du bord. Chaque trait est unique, selon sa graine.
// Sert aux cadres de la carte et aux soulignés.
(() => {
  const NS = 'http://www.w3.org/2000/svg';
  function hasard(graine) {
    let s = (graine * 2654435761) >>> 0;
    return () => { s += 0x6D2B79F5; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  // Une touche de pinceau le long d'un axe : de s0 à s1, décalée de off, épaisse de e, bouts effilés (ou francs dans les angles).
  function touche(r, s0, s1, off, e, franc0, franc1) {
    const L = s1 - s0, b0 = franc0 ? 0 : Math.min(L * 0.45, 7 + r() * 16), b1 = franc1 ? 0 : Math.min(L * 0.45, 8 + r() * 20);
    const n = Math.max(1, Math.round((L - b0 - b1) / 26)), h = [], b = [], j = () => (r() - 0.5) * 0.3 * e;
    if (!franc0) h.push([s0, off + (r() - 0.5) * e * 0.8]);
    for (let i = 0; i <= n; i++) {
      const s = s0 + b0 + (L - b0 - b1) * i / n, k = (i && i < n) ? (r() - 0.5) * 14 : 0;
      h.push([s + k, off - e / 2 + j()]); b.push([s - k * 0.7, off + e / 2 + j()]);
    }
    if (!franc1) h.push([s1, off + (r() - 0.5) * e * 0.8]);
    return h.concat(b.reverse());
  }

  // Un trait complet de (x0,y0) à (x1,y1). o.e : épaisseur ; o.force(u) : 0 (à peine quelques soies) à 1 (pinceau chargé) ;
  // o.franc : [début, fin] bouts francs ; o.graine.
  function trait(x0, y0, x1, y1, o = {}) {
    const r = hasard(o.graine || 1), e = o.e ?? 2.6, force = o.force || (() => 1), franc = o.franc || [false, false];
    const L = Math.hypot(x1 - x0, y1 - y0) || 1, tx = (x1 - x0) / L, ty = (y1 - y0) / L, formes = [];
    let s = 0;
    while (s < L) {
      const u = s / L, f = force(Math.min(1, u + 0.02)), lg = Math.min(L - s, (f > 0.8 ? 46 : 16) + r() * (f > 0.8 ? 110 : 34)), fin = s + lg >= L - 12;
      const a = s === 0 ? 0 : s - 8 - r() * 14, z = fin ? L : s + lg;
      if (f > 0.8) {
        const ep = e * (0.86 + r() * 0.26), off = (r() - 0.5) * e * 0.26;
        if (r() < 0.15 && z - a > 40 && z - a < 120) {   // les soies s'écartent : deux filets côte à côte
          formes.push(touche(r, a, z, off - ep * 0.3, ep * 0.44, s === 0 && franc[0], fin && franc[1]));
          formes.push(touche(r, a + r() * 12, z - r() * 10, off + ep * 0.34, ep * 0.38, s === 0 && franc[0], fin && franc[1]));
        } else formes.push(touche(r, a, z, off, ep, s === 0 && franc[0], fin && franc[1]));
      } else if (f > 0.02 && r() < 0.45 + f) {
        const ep = Math.max(0.3, e * f * (0.4 + r() * 0.7));
        formes.push(touche(r, s, s + lg * (0.5 + f * 0.6), (r() - 0.5) * e * 0.8, ep));
      }
      s = z + (f > 0.8 ? 0 : (1 - f) * (6 + r() * 22));
      if (fin) break;
    }
    // éclats : fins filets au bord du trait
    const nb = Math.round(L / 30);
    for (let k = 0; k < nb; k++) {
      const u = r(), f = force(u); if (r() > 0.15 + f * 0.75) continue;
      const c = u * L, lg = 6 + r() * 30, cote = r() < 0.5 ? -1 : 1;
      formes.push(touche(r, Math.max(0, c - lg / 2), Math.min(L, c + lg / 2), cote * (e * 0.5 + r() * 0.7), 0.35 + r() * 0.5));
    }
    const P = ([a, n]) => (x0 + tx * a - ty * n).toFixed(1) + ' ' + (y0 + ty * a + tx * n).toFixed(1);
    return formes.map((p) => 'M' + p.map(P).join('L') + 'Z').join('');
  }

  // Cadre ouvert par son titre, comme sur la carte imprimée : le trait du haut part après le titre, tourne à droite,
  // revient en bas et remonte à gauche en s'éteignant. b = { x0, x1, y0, y1, depart } (px).
  function cadre(b, graine = 1, e = 2.9) {
    const h = b.y1 - b.y0, t = (k, ...a) => trait(...a.slice(0, 4), Object.assign({ e, graine: graine * 7 + k }, a[4]));
    return [
      t(1, b.depart, b.y0, b.x1 + e / 2, b.y0, { franc: [false, true] }) + t(5, b.depart - 13, b.y0 - 0.6, b.depart - 5, b.y0 - 0.9, { e: 0.7 }),
      t(2, b.x1, b.y0 - e / 2, b.x1, b.y1 + e / 2, { franc: [true, true] }),
      t(3, b.x1 + e / 2, b.y1, b.x0 - e / 2, b.y1, { e: e * 1.05, franc: [true, true] }),
      t(4, b.x0, b.y1 + e / 2, b.x0, b.y0 + Math.min(26, h * 0.12), { e: e * 0.95, franc: [true, false], force: (u) => (u < 0.42 ? 1 : Math.max(0.03, 0.8 * Math.pow(1 - (u - 0.42) / 0.58, 1.5))) }),
    ];
  }

  // Dessine le cadre dans un <svg> ; peindre = vrai pour le voir se tracer d'un seul geste.
  let nb = 0;
  function encadrer(svg, b, o = {}) {
    const d = cadre(b, o.graine, o.e);
    svg.innerHTML = `<path fill="currentColor" d="${d.join('')}"/>`;
    if (!o.peindre || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const id = 'pinceau-' + (++nb), L = (b.x1 - b.depart) + (b.y1 - b.y0) * 2 + (b.x1 - b.x0);
    svg.innerHTML = `<mask id="${id}" maskUnits="userSpaceOnUse" x="-20" y="-20" width="${b.x1 + 60}" height="${b.y1 + 60}"><path class="geste" pathLength="1" d="M${b.depart - 16} ${b.y0}H${b.x1}V${b.y1}H${b.x0}V${b.y0}" fill="none" stroke="#fff" stroke-width="16" stroke-linejoin="round" style="--l:${Math.round(Math.min(1300, 520 + L * 0.5))}ms"/></mask><g mask="url(#${id})">${svg.innerHTML}</g>`;
    const g = svg.querySelector('.geste'); g.addEventListener('animationend', () => { svg.innerHTML = `<path fill="currentColor" d="${d.join('')}"/>`; }, { once: true });
  }

  // Petit trait (souligné) en image, pour le CSS.
  function image(l, h, o = {}) {
    return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="${NS}" width="${l}" height="${h}" viewBox="0 0 ${l} ${h}" preserveAspectRatio="none"><path fill="${o.couleur || '#fff'}" d="${trait(1, h / 2, l - 1, h / 2, { e: o.e || h * 0.4, graine: o.graine || 7 })}"/></svg>`)}")`;
  }

  const st = document.createElement('style');
  st.textContent = '.geste{stroke-dasharray:1 1;stroke-dashoffset:1;animation:pinceau-geste var(--l,1s) cubic-bezier(.45,.05,.3,1) .1s forwards}@keyframes pinceau-geste{to{stroke-dashoffset:0}}';
  document.head.appendChild(st);
  window.Pinceau = { trait, cadre, encadrer, image };
})();
