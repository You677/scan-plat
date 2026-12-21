// Étiquettes fléchées sur les ingrédients d'un plat en 3D (model-viewer).
// Une étiquette = { nom, pos: "x y z" (mètres), normal: "x y z" }.
// Style « annotation du chef » : mot écrit à la main + flèche tracée vers l'ingrédient.
// Les étiquettes sont rangées dans plats/etiquettes/<id>.json (fichier à part : n'a pas d'effet sur le calcul 3D).
(() => {
  const css = `
  .etq{position:absolute;width:0;height:0;pointer-events:none;transition:opacity .25s}
  .etq:not([data-visible]){opacity:0}
  .etq .pt{position:absolute;left:-6px;top:-6px;width:12px;height:12px;border-radius:50%;background:var(--etq-encre,#2b1a22);
    box-shadow:0 0 0 3px var(--etq-papier,#fff8ea),0 1px 6px #0006}
  .etq svg{position:absolute;left:0;top:0;overflow:visible}
  .etq path{fill:none;stroke:var(--etq-papier,#fff8ea);stroke-width:5;stroke-linecap:round;stroke-linejoin:round}
  .etq path.trait{stroke:var(--etq-encre,#2b1a22);stroke-width:2.4}
  .etq .mot{position:absolute;transform:translate(-50%,-50%) rotate(var(--r,-3deg));white-space:nowrap;
    font:700 22px/1 "Caveat",cursive;color:var(--etq-encre,#2b1a22);background:var(--etq-papier,#fff8ea);
    padding:4px 10px 6px;border-radius:3px 9px 4px 8px;box-shadow:0 2px 10px #0003;pointer-events:auto}
  .etq.dessine path{stroke-dasharray:var(--l);stroke-dashoffset:var(--l);animation:etq-trace .7s ease-out forwards var(--d,0s)}
  .etq.dessine .mot{opacity:0;animation:etq-mot .35s ease-out forwards calc(var(--d,0s) + .45s)}
  .etq.dessine .pt{transform:scale(0);animation:etq-pt .3s ease-out forwards var(--d,0s)}
  @keyframes etq-trace{to{stroke-dashoffset:0}}
  @keyframes etq-mot{to{opacity:1}}
  @keyframes etq-pt{to{transform:scale(1)}}
  /* version « craie » pour une carte d'ardoise : mot écrit à la craie, sans papier */
  .etq-craie .etq{--etq-encre:#f4f3ef}
  .etq-craie .etq .mot{background:none;box-shadow:none;font-size:25px;padding:0 4px;text-shadow:0 1px 2px #000,0 0 10px rgba(0,0,0,.75)}
  .etq-craie .etq path{stroke:rgba(0,0,0,.5);stroke-width:4.5}
  .etq-craie .etq path.trait{stroke:#f4f3ef;stroke-width:2}
  .etq-craie .etq .pt{background:#f4f3ef;box-shadow:0 0 0 2.5px rgba(0,0,0,.55),0 1px 6px #0008}
  @media (prefers-reduced-motion:reduce){.etq.dessine path,.etq.dessine .mot,.etq.dessine .pt{animation:none;stroke-dashoffset:0;opacity:1;transform:none}}
  `;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  // Trace la flèche courbe du mot (dx,dy) jusqu'au point (0,0), avec une petite pointe.
  function tracer(h, dx, dy) {
    const sx = dx * 0.72, sy = dy * 0.72, cx = dx * 0.15 + dy * 0.25 * -Math.sign(dx || 1), cy = dy * 0.55;
    const ang = Math.atan2(-cy, -cx), a1 = ang + 0.5, a2 = ang - 0.5, L = 9;
    const ex = Math.cos(ang) * 9, ey = Math.sin(ang) * 9;  // s'arrête juste avant le point
    const d = `M${sx},${sy} Q${cx},${cy} ${ex},${ey} M${ex},${ey} l${-Math.cos(a1) * L},${-Math.sin(a1) * L} M${ex},${ey} l${-Math.cos(a2) * L},${-Math.sin(a2) * L}`;
    h.querySelectorAll('path').forEach((x) => x.setAttribute('d', d));
    const mot = h.querySelector('.mot'); mot.style.left = dx + 'px'; mot.style.top = dy + 'px';
    h._dx = dx; h._dy = dy;
    return Math.round(Math.hypot(sx - cx, sy - cy) + Math.hypot(cx - ex, cy - ey) + 2 * L + 10);
  }

  // Place le mot à côté du point, du côté extérieur du plat.
  function creer(mv, e, i, anim) {
    const [x, , z] = e.pos.split(/\s+/).map(parseFloat);
    const cote = (x === 0 ? (i % 2 ? 1 : -1) : Math.sign(x));
    const dx = (e.dx ?? cote * (58 + (i % 2) * 14)), dy = (e.dy ?? -(54 + (i % 3) * 12) * (z > 0.03 ? -0.8 : 1));
    const h = document.createElement('div');
    h.className = anim === false ? 'etq' : 'etq dessine'; h.slot = 'hotspot-etq-' + i;
    h.dataset.position = e.pos; h.dataset.visibilityAttribute = 'visible'; if (e.normal) h.dataset.normal = e.normal;
    h.style.setProperty('--d', (0.25 + i * 0.22) + 's');
    h.innerHTML = `<svg width="1" height="1"><path/><path class="trait"/></svg><span class="pt"></span><span class="mot"></span>`;
    const mot = h.querySelector('.mot'); mot.textContent = e.nom; mot.style.setProperty('--r', ((i % 3) - 1) * 3 + 'deg');
    h._dx0 = dx; h._dy0 = dy;
    h.style.setProperty('--l', tracer(h, dx, dy));
    mv.appendChild(h);
    return h;
  }

  // Garde chaque mot entièrement visible : s'il dépasse du cadre, on le rapproche du centre et on retrace la flèche.
  function recadrer(mv) {
    const cadre = mv.getBoundingClientRect(), m = 6;
    mv.querySelectorAll('.etq').forEach((h) => {
      if (h._dx0 == null) return;
      const p = h.getBoundingClientRect(), mot = h.querySelector('.mot');
      const w = mot.offsetWidth, ht = mot.offsetHeight;
      let dx = h._dx0, dy = h._dy0;
      const gauche = p.left + dx - w / 2, droite = p.left + dx + w / 2;
      if (gauche < cadre.left + m) dx += cadre.left + m - gauche;
      if (droite > cadre.right - m) dx -= droite - (cadre.right - m);
      const haut = p.top + dy - ht / 2, bas = p.top + dy + ht / 2;
      if (haut < cadre.top + m) dy += cadre.top + m - haut;
      if (bas > cadre.bottom - m) dy -= bas - (cadre.bottom - m);
      // le mot ne doit pas recouvrir son propre point
      if (Math.abs(dx) < w / 2 + 10 && Math.abs(dy) < ht / 2 + 14) dy = (dy < 0 ? -1 : 1) * (ht / 2 + 24);
      if (Math.abs(dx - h._dx) > 0.5 || Math.abs(dy - h._dy) > 0.5) tracer(h, dx, dy);
    });
  }

  window.Etiquettes = {
    async charger(id) {
      try { const r = await fetch('plats/etiquettes/' + encodeURIComponent(id) + '.json?' + Date.now(), { cache: 'no-store' }); return r.ok ? await r.json() : []; }
      catch { return []; }
    },
    afficher(mv, liste, opt = {}) {
      mv.querySelectorAll('.etq').forEach((x) => x.remove());
      (liste || []).forEach((e, i) => creer(mv, e, i, opt.anim));
      if (!mv._etqRecadre) {
        mv._etqRecadre = true; let att = 0;
        const go = () => { if (att) return; att = requestAnimationFrame(() => { att = 0; recadrer(mv); }); };
        mv.addEventListener('camera-change', go); addEventListener('resize', go);
      }
      requestAnimationFrame(() => recadrer(mv));
    },
    masquer(mv, cache) { mv.querySelectorAll('.etq').forEach((x) => { x.style.display = cache ? 'none' : ''; }); },
  };
})();
