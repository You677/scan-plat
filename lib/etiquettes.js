// Annotations du chef sur un plat en 3D : le nom de l'ingrédient s'écrit, la flèche part à main levée et entoure l'ingrédient.
// Les annotations suivent le plat quand il tourne, ne se chevauchent pas et restent dans le cadre.
// Toucher un nom, ou l'ingrédient sur le plat, emmène la caméra dessus ; on passe ensuite de l'un à l'autre.
// Données : plats/etiquettes/<id>.json = [{ nom, pos: "x y z", normal: "x y z", detail? }] (repère du modèle, en mètres).
// Fichier à part : modifier les flèches ne relance jamais le calcul 3D.
(() => {
  const NS = 'http://www.w3.org/2000/svg';
  const reduit = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const borne = (v, a, b) => Math.max(a, Math.min(b, v));
  const doux = (u) => { u = borne(u, 0, 1); return u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2; };
  let grain = null, nCalque = 0;

  const css = `
  .etq-calque{position:absolute;left:0;top:0;pointer-events:none;overflow:hidden;z-index:1;
    --etq-encre:#231c18;--etq-halo:rgba(255,251,244,.72);
    --etq-ombre:1.6px 0 var(--etq-halo),-1.6px 0 var(--etq-halo),0 1.6px var(--etq-halo),0 -1.6px var(--etq-halo),1.1px 1.1px var(--etq-halo),-1.1px 1.1px var(--etq-halo),1.1px -1.1px var(--etq-halo),-1.1px -1.1px var(--etq-halo),0 0 9px rgba(255,251,244,.8)}
  .etq-calque.craie,.etq-calque.blanc{--etq-encre:#fff;--etq-halo:rgba(8,8,8,.5);--etq-ombre:0 1px 2px rgba(0,0,0,.9),0 0 12px rgba(0,0,0,.7)}
  .etq-calque>svg{position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible}
  .etq-halos path{fill:var(--etq-halo);stroke:var(--etq-halo);stroke-width:4.5;stroke-linejoin:round}
  .etq-traits path{fill:var(--etq-encre);stroke:var(--etq-encre);stroke-width:.6;stroke-linejoin:round}
  .etq-g{transition:opacity .2s}
  .etq-mot{position:absolute;left:0;top:0;margin:0;padding:6px 8px 4px;border:0;background:none;color:var(--etq-encre);cursor:pointer;will-change:transform;
    font:400 30px/1 "Main du chef","Caveat",cursive;white-space:nowrap;text-align:center;pointer-events:auto;-webkit-tap-highlight-color:transparent;
    text-shadow:var(--etq-ombre);transform:translate3d(var(--x,-999px),var(--y,-999px),0) translate(-50%,-50%) rotate(var(--r,-2deg));transition:opacity .2s}
  .etq-mot .m{display:block}
  .etq-mot .d{display:none;font-size:21px;line-height:1.08;white-space:normal;width:max-content;max-width:min(20ch,72vw);text-wrap:balance;margin:5px auto 0}
  .etq-calque.craie .etq-mot span{-webkit-mask-image:var(--etq-grain);mask-image:var(--etq-grain);-webkit-mask-size:96px 96px;mask-size:96px 96px}
  .etq-mot:focus-visible{outline:2px dashed currentColor;outline-offset:1px;border-radius:6px}
  .etq-calque[data-focus] .etq-g:not(.actif),.etq-calque[data-focus] .etq-mot:not(.actif){opacity:0;pointer-events:none}
  .etq-calque[data-focus] .etq-mot.actif .d{display:block;clip-path:inset(-40% 104% -40% -12%);animation:etq-ecrit .7s linear .7s forwards}
  .etq-g.cache,.etq-mot.cache,.etq-calque.masque .etq-g,.etq-calque.masque .etq-mot,.etq-calque.masque .etq-nav{opacity:0!important;pointer-events:none!important}
  .etq-mot.ecrit .m{clip-path:inset(-40% 104% -40% -12%);animation:etq-ecrit var(--t,.4s) linear var(--d,0s) forwards}
  @keyframes etq-ecrit{to{clip-path:inset(-40% -12% -40% -12%)}}
  .etq-nav{position:absolute;left:50%;bottom:var(--etq-bas,14px);transform:translate(-50%,10px);opacity:0;pointer-events:none;transition:opacity .25s,transform .25s;
    display:flex;align-items:stretch;border-radius:12px;overflow:hidden;background:rgba(255,253,248,.95);color:#231c18;box-shadow:0 6px 18px rgba(0,0,0,.16)}
  .etq-calque.craie .etq-nav,.etq-calque.blanc .etq-nav{background:rgba(14,15,17,.86);color:#f7f6f2;box-shadow:inset 0 0 0 1px rgba(255,255,255,.16)}
  .etq-calque[data-focus] .etq-nav{opacity:1;transform:translate(-50%,0);pointer-events:auto}
  .etq-nav button{display:grid;place-items:center;min-width:48px;min-height:46px;padding:0 14px;margin:0;border:0;background:none;color:inherit;cursor:pointer;
    font-family:inherit;font-size:15px;font-weight:500;line-height:1;white-space:nowrap;-webkit-tap-highlight-color:transparent}
  .etq-nav button+button{border-left:1px solid rgba(128,128,128,.35)}
  .etq-nav button:active{background:rgba(128,128,128,.22)}
  .etq-nav button:focus-visible{outline:2px solid currentColor;outline-offset:-4px;border-radius:10px}
  .etq-nav svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
  .etq-lien{cursor:pointer;-webkit-tap-highlight-color:transparent;text-decoration:underline;text-decoration-style:dotted;text-decoration-thickness:1.5px;text-underline-offset:4px}
  @media (prefers-reduced-motion:reduce){.etq-mot.ecrit .m,.etq-calque[data-focus] .etq-mot.actif .d{animation:none;clip-path:none}}
  `;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  // Grain de craie : petits manques dans le trait, là où la craie saute sur l'ardoise (motif répété sans raccord visible).
  function grainCraie() {
    const n = 96, c = document.createElement('canvas'); c.width = c.height = n;
    const g = c.getContext('2d'), im = g.createImageData(n, n), r = hasard(41), v = new Float32Array(n * n);
    for (let i = 0; i < v.length; i++) v[i] = r();
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      let s = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += v[((y + dy + n) % n) * n + ((x + dx + n) % n)];
      s /= 9;
      const k = (y * n + x) * 4;
      im.data[k] = 247; im.data[k + 1] = 246; im.data[k + 2] = 242; im.data[k + 3] = s < 0.36 ? 55 : s < 0.42 ? 150 : 255;
    }
    g.putImageData(im, 0, 0);
    return c.toDataURL();
  }

  // Petit générateur pseudo-aléatoire : chaque trait garde sa forme d'une image à l'autre.
  function hasard(graine) {
    let s = (graine * 2654435761) >>> 0;
    return () => { s += 0x6D2B79F5; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const f = (n) => n.toFixed(1);

  // Trait de plume : épaisseur variable (la main appuie puis relève), tracé jusqu'à l'avancement u1 (0 à 1).
  function plume(p, larg, u1, bruit) {
    const n = p.length - 1, x = borne(u1, 0, 1) * n, m = Math.floor(x);
    if (x < 0.02) return '';
    const q = p.slice(0, m + 1);
    if (m < n && x - m > 0.01) q.push([p[m][0] + (p[m + 1][0] - p[m][0]) * (x - m), p[m][1] + (p[m + 1][1] - p[m][1]) * (x - m)]);
    if (q.length < 2) return '';
    let a = '', b = '';
    for (let i = 0; i < q.length; i++) {
      const u = q[Math.max(0, i - 1)], v = q[Math.min(q.length - 1, i + 1)], dx = v[0] - u[0], dy = v[1] - u[1], L = Math.hypot(dx, dy) || 1;
      const w = larg(i / n) / 2, w1 = w + (bruit ? bruit[(i * 2) % 64] : 0), w2 = w + (bruit ? bruit[(i * 2 + 1) % 64] : 0);
      a += (i ? 'L' : 'M') + f(q[i][0] - dy / L * w1) + ' ' + f(q[i][1] + dx / L * w1);
      b = 'L' + f(q[i][0] + dy / L * w2) + ' ' + f(q[i][1] - dx / L * w2) + b;
    }
    return a + b + 'Z';
  }
  // Boucle à main levée : un tour et un peu plus, qui ne se referme pas pile sur son départ.
  function formeBoucle(graine) {
    const r = hasard(graine), t0 = 3.6 + r() * 1.2, tours = 1.12 + r() * 0.08, n = 54, pts = [];
    const w1 = r() * 6.28, w2 = r() * 6.28;
    for (let i = 0; i <= n; i++) {
      const u = i / n, t = t0 + u * tours * Math.PI * 2;
      const k = 1 + 0.16 * (u - 0.5) + 0.03 * Math.sin(3 * t + w1) + 0.018 * Math.sin(5 * t + w2);
      pts.push([Math.cos(t) * k, Math.sin(t) * k]);
    }
    return { pts, rot: (r() - 0.6) * 0.6, bruit: Array.from({ length: 64 }, () => (r() - 0.5) * 0.75) };
  }
  // Flèche du mot (s) au bord de la boucle (e) : elle quitte le mot à la verticale puis plonge vers l'ingrédient.
  // droit : longueur descendue tout droit d'abord, pour passer entre deux mots.
  function fleche(sx, sy, ex, ey, versBas, droit = 0) {
    const v = versBas ? 1 : -1, tete = [], d = Math.max(0, Math.min(droit, (ey - sy) * v - 14)), reste = d * 0.4;
    for (let y = 0; y < d - reste; y += 2.6) tete.push([sx + Math.sin(y / 9) * 0.5, sy + v * y]);
    sy += v * (d - reste);
    const dx = ex - sx, dy = ey - sy, L = Math.hypot(dx, dy) || 1;
    const cote = Math.abs(dx) > 6 ? Math.sign(dx) : 1, bosse = Math.min(16, L * 0.16) * (Math.abs(dx) < 14 ? -cote : 0);
    const c1x = sx + bosse, c1y = sy + v * Math.max(8, reste + (Math.abs(dy) - reste) * 0.5), c2x = ex - dx * 0.3 + bosse, c2y = ey - v * Math.abs(dy) * 0.42;
    const n = Math.max(10, Math.ceil(L / 2.6)), pts = tete;
    for (let i = 0; i <= n; i++) {
      const t = i / n, k = 1 - t;
      pts.push([k * k * k * sx + 3 * k * k * t * c1x + 3 * k * t * t * c2x + t * t * t * ex, k * k * k * sy + 3 * k * k * t * c1y + 3 * k * t * t * c2y + t * t * t * ey]);
    }
    const a = Math.atan2(ey - c2y, ex - c2x), lp = borne(6 + L * 0.06, 8, 13), pt = [];
    const h1 = [ex - Math.cos(a - 0.5) * lp, ey - Math.sin(a - 0.5) * lp], h2 = [ex - Math.cos(a + 0.55) * lp * 1.08, ey - Math.sin(a + 0.55) * lp * 1.08];
    for (let i = 0; i <= 6; i++) pt.push([h1[0] + (ex - h1[0]) * i / 6, h1[1] + (ey - h1[1]) * i / 6]);
    for (let i = 1; i <= 6; i++) pt.push([ex + (h2[0] - ex) * i / 6, ey + (h2[1] - ey) * i / 6]);
    return [pts, pt];
  }
  const LARG = {
    boucle: (u) => 1.5 + 1.9 * Math.sin(Math.PI * Math.min(1, u * 1.05 + 0.08)),
    fleche: (u) => 1.5 + 1.8 * Math.sin(Math.PI * (0.1 + 0.72 * u)),
    pointe: (u) => 2.9 - 1.5 * Math.abs(u - 0.42),
  };

  // Le calque des annotations, posé sur la vue 3D. src donne la position des ingrédients à l'écran :
  // src = { ancres(): [{x,y,visible}]|null, boite(): {l,t,r,b}|null, ecouter(fn): () => void, focaliser?(i), retour?() }
  function Calque(hote, liste, src, o = {}) {
    const m = Object.assign({ haut: 56, bas: 14, cote: 8 }, o.marges || {}), craie = o.style === 'craie';
    const el = document.createElement('div');
    el.className = 'etq-calque ' + (['craie', 'blanc'].includes(o.style) ? o.style : 'encre');
    el.style.setProperty('--etq-bas', (o.retourBas ?? m.bas + 8) + 'px');
    let motif = '', idMotif = '';
    if (craie) {
      grain = grain || grainCraie(); el.style.setProperty('--etq-grain', `url(${grain})`);
      idMotif = 'etq-craie-' + (++nCalque);
      motif = `<defs><pattern id="${idMotif}" width="96" height="96" patternUnits="userSpaceOnUse"><image href="${grain}" width="96" height="96"/></pattern></defs>`;
    }
    el.innerHTML = `<svg class="etq-halos" aria-hidden="true"></svg><svg class="etq-traits" aria-hidden="true">${motif}</svg>`;
    const [svgH, svgT] = el.querySelectorAll('svg');
    const chemin = (g, trait) => { const p = document.createElementNS(NS, 'path'); if (trait && craie) p.style.cssText = `fill:url(#${idMotif});stroke:url(#${idMotif})`; g.appendChild(p); return p; };
    const groupe = (svg) => { const g = document.createElementNS(NS, 'g'); g.setAttribute('class', 'etq-g'); svg.appendChild(g); return g; };
    const items = liste.map((e, i) => {
      const gB = [groupe(svgH), groupe(svgT)], gF = [groupe(svgH), groupe(svgT)];      // boucle ; flèche + pointe
      const pB = [chemin(gB[0]), chemin(gB[1], 1)], pF = [chemin(gF[0]), chemin(gF[1], 1)], pP = [chemin(gF[0]), chemin(gF[1], 1)];
      const b = document.createElement('button'); b.type = 'button'; b.className = 'etq-mot';
      b.innerHTML = '<span class="m"></span>'; b.querySelector('.m').textContent = e.nom || '';
      if (e.detail) { const d = document.createElement('span'); d.className = 'd'; d.textContent = e.detail; b.appendChild(d); }
      b.style.setProperty('--r', [-3, 2, -1.5, 2.5, -2.5, 1.5][i % 6] + 'deg');
      if (o.focus === false) { b.tabIndex = -1; b.style.pointerEvents = 'none'; }
      else { b.setAttribute('aria-label', (e.nom || '') + (e.detail ? ' : ' + e.detail : '') + ', voir de près'); b.addEventListener('click', () => focaliser(i)); }
      el.appendChild(b);
      let gr = 17; for (const ch of (e.nom || '') + (e.pos || '')) gr = (gr * 31 + ch.charCodeAt(0)) % 100003;
      return { e, i, gB, gF, pB, pF, pP, b, forme: formeBoucle(gr), w: 0, h: 0, x: null, y: null, voie: null, vis: false, cache: false, k: 1, tB: 1e15, tF: 1e15 };
    });
    const nav = document.createElement('div'); nav.className = 'etq-nav';
    nav.innerHTML = `${items.length > 1 ? '<button type="button" aria-label="Ingrédient précédent"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 6 8.5 12l6 6"/></svg></button>' : ''}<button type="button" class="tout">Tout le plat</button>${
      items.length > 1 ? '<button type="button" aria-label="Ingrédient suivant"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9.5 6 6 6-6 6"/></svg></button>' : ''}`;
    nav.querySelector('.tout').addEventListener('click', () => retour());
    if (items.length > 1) { nav.firstElementChild.addEventListener('click', () => suivant(-1)); nav.lastElementChild.addEventListener('click', () => suivant(1)); }
    el.appendChild(nav);
    hote.appendChild(el);

    let W = 0, H = 0, raf = 0, calme = 0, focus = null, detruit = false, tAnim = 0;
    const DF = 380, DP = 150, DB = 480;   // durées du tracé (ms) : flèche, pointe, boucle
    function mesurer() {
      W = el.clientWidth; H = el.clientHeight;
      items.forEach((it) => { it.w = it.b.offsetWidth; it.h = it.b.offsetHeight; });
    }
    // L'ingrédient passe de l'arrière à l'avant du plat : le mot change de côté et la flèche est retracée.
    function basculer(it) {
      if (it.cache) return;
      it.cache = true;
      setTimeout(() => { it.cache = false; it.saut = true; if (!reduit()) it.tF = performance.now() + 60; reveil(); }, 200);
    }
    // Position visée de chaque mot : au-dessus du plat pour les ingrédients du fond, en dessous pour ceux de devant.
    function placer() {
      const A = src.ancres(); if (!A) return false;
      const B = focus == null ? src.boite() : null;
      const cx = B ? (B.l + B.r) / 2 : W / 2, cy = B ? (B.t + B.b) / 2 : H / 2;
      const voies = { haut: [], bas: [] };
      items.forEach((it, k) => {
        const a = A[k]; it.a = a;
        it.vis = !!a && a.visible !== false && a.x > -10 && a.x < W + 10 && a.y > -10 && a.y < H + 10 && (focus == null || focus === k);
        if (!it.vis) return;
        const hy = B ? (B.b - B.t) * 0.08 : 8;
        const v = focus === k ? 'haut' : it.voie === 'haut' ? (a.y > cy + hy ? 'bas' : 'haut') : it.voie === 'bas' ? (a.y < cy - hy ? 'haut' : 'bas') : (a.y < cy ? 'haut' : 'bas');
        voies[v].push(it);
      });
      // une rangée trop pleine donne à l'autre son ingrédient le plus proche (celui qui y est déjà garde sa place)
      const largeur = (L) => L.reduce((t, it) => t + it.w + 8, -8), place = W - 2 * m.cote;
      const donner = (de, vers, sens) => {
        while (voies[de].length > 1 && largeur(voies[de]) > place) {
          const note = (it) => sens * it.a.y + (it.voie === vers ? 16 : 0);
          const it = voies[de].reduce((p, q) => (note(q) > note(p) ? q : p));
          if (largeur([...voies[vers], it]) > place) break;
          voies[de].splice(voies[de].indexOf(it), 1); voies[vers].push(it);
        }
      };
      donner('haut', 'bas', 1); donner('bas', 'haut', -1);
      for (const v of ['haut', 'bas']) voies[v].forEach((it) => { if (it.voie && v !== it.voie && it.x != null && !it.saut) basculer(it); it.voie = v; });
      const vise = (it) => borne(focus === it.i ? it.a.x : it.a.x + (it.a.x - cx) * 0.25, m.cote + it.w / 2, W - m.cote - it.w / 2);
      const loin = focus == null ? 42 : 92, ecart = 10;
      for (const nom of ['haut', 'bas']) {
        const L = voies[nom]; if (!L.length) continue;
        L.forEach((it) => {
          it.tx = vise(it);
          it.ty = nom === 'haut' ? Math.max(m.haut + it.h / 2, Math.min(B ? B.t : 1e9, it.a.y - loin) - ecart - it.h / 2)
            : Math.min(H - m.bas - it.h / 2, Math.max(B ? B.b : -1e9, it.a.y + loin) + ecart + it.h / 2);
        });
        repartir(L, nom, vise);
      }
      return true;
    }
    // Les mots d'une même rangée s'écartent pour ne pas se toucher. Trop nombreux, un sur deux passe sur une deuxième ligne :
    // sa flèche descend alors tout droit entre les mots de la première.
    const coupe = { haut: null, bas: null };
    function repartir(L, nom, vise) {
      const bornes = (it, d) => [m.cote + it.w / 2, W - m.cote - d - it.w / 2];
      const passe = (R, g, gauche = 0, droite = 0) => {
        for (let k = 1; k < R.length; k++) R[k].tx = Math.max(R[k].tx, R[k - 1].tx + (R[k - 1].w + R[k].w) / 2 + g);
        for (let k = R.length - 1; k >= 0; k--) {
          R[k].tx = Math.min(R[k].tx, bornes(R[k], droite)[1]);
          if (k < R.length - 1) R[k].tx = Math.min(R[k].tx, R[k + 1].tx - (R[k].w + R[k + 1].w) / 2 - g);
        }
        for (let k = 0; k < R.length; k++) {
          R[k].tx = Math.max(R[k].tx, bornes(R[k], 0)[0] + gauche);
          if (k) R[k].tx = Math.max(R[k].tx, R[k - 1].tx + (R[k - 1].w + R[k].w) / 2 + g);
        }
        return !R.length || R[R.length - 1].tx <= bornes(R[R.length - 1], droite)[1] + 0.5;
      };
      L.sort((p, q) => p.a.x - q.a.x); L.forEach((it) => { it.droit = 0; });
      if (passe(L, 8)) { coupe[nom] = null; return; }
      // c = 0 : les mots 1, 3, 5 passent au fond ; c = 1 : les mots 0, 2, 4
      const essai = (c) => {
        const pres = L.filter((_, k) => k % 2 === c), fond = L.filter((_, k) => k % 2 !== c), couloir = 20;
        L.forEach((it) => { it.tx = vise(it); });
        passe(pres, couloir, c ? couloir : 0, (L.length - 1) % 2 !== c ? couloir : 0);
        let cout = pres.reduce((t, it) => t + (it.tx - it.a.x) ** 2 * 0.4, 0);
        fond.forEach((it) => {
          const k = L.indexOf(it), g = L[k - 1], d = L[k + 1], x0 = g ? g.tx + g.w / 2 + 9 : m.cote + 6, x1 = d ? d.tx - d.w / 2 - 9 : W - m.cote - 6;
          it.sx = x0 < x1 ? borne(it.a.x, x0, x1) : (x0 + x1) / 2;
          it.tx = borne(it.tx, it.sx - it.w / 2 + 12, it.sx + it.w / 2 - 12); cout += (it.sx - it.a.x) ** 2;
        });
        passe(fond, 10);
        return { pres, fond, cout, tx: L.map((it) => it.tx), sx: fond.map((it) => borne(it.sx, it.tx - it.w / 2 + 6, it.tx + it.w / 2 - 6)) };
      };
      // on garde le découpage en cours, sauf si l'autre est nettement meilleur (sinon les mots sautent d'une ligne à l'autre)
      const e = [essai(0), essai(1)], c0 = coupe[nom], mieux = e[0].cout <= e[1].cout ? 0 : 1;
      const c = coupe[nom] = c0 == null || e[mieux].cout < e[c0].cout * 0.55 - 60 ? mieux : c0, { pres, fond, tx, sx } = e[c];
      const sens = nom === 'haut' ? -1 : 1, dh = Math.max(...pres.map((it) => it.h)) * 0.92;
      L.forEach((it, k) => { it.tx = tx[k]; });
      fond.forEach((it, k) => { it.ty += sens * dh; it.ds = sx[k] - it.tx; it.droit = dh + 2; });
      // tous sur les deux mêmes lignes, sans sortir du cadre
      const y0 = pres.length ? (nom === 'haut' ? Math.min : Math.max)(...pres.map((it) => it.ty)) : 0;
      const hf = Math.max(...fond.map((it) => it.h)), limite = nom === 'haut' ? Math.max(0, m.haut + hf / 2 - (y0 - dh)) : Math.max(0, y0 + dh - (H - m.bas - hf / 2));
      pres.forEach((it) => { it.ty = y0 - sens * limite; }); fond.forEach((it) => { it.ty = y0 + sens * dh - sens * limite; });
    }
    // Les mots glissent en douceur vers leur place ; flèches et boucles sont recalculées à chaque image.
    function dessiner(t) {
      let bouge = false;
      const bruit = (it) => (craie ? it.forme.bruit : null);
      items.forEach((it) => {
        it.gB.forEach((g) => g.classList.toggle('cache', !it.vis));
        const off = !it.vis || it.cache;
        it.gF.forEach((g) => g.classList.toggle('cache', off)); it.b.classList.toggle('cache', off);
        if (!it.vis) return;
        if (it.x == null || it.saut) { it.x = it.tx; it.y = it.ty; it.saut = false; }
        else if (!it.cache) {
          const dx = it.tx - it.x, dy = it.ty - it.y;
          if (Math.abs(dx) > 0.25 || Math.abs(dy) > 0.25) bouge = true;
          it.x += dx * 0.28; it.y += dy * 0.28;
        }
        const kz = focus === it.i ? 2.1 : 1; it.k += (kz - it.k) * 0.18; if (Math.abs(kz - it.k) > 0.01) bouge = true;
        it.b.style.setProperty('--x', f(it.x) + 'px'); it.b.style.setProperty('--y', f(it.y) + 'px');
        const a = it.a, rx = 16 * it.k, ry = 11 * it.k, rot = it.forme.rot, c = Math.cos(rot), s = Math.sin(rot);
        const uB = doux((t - it.tB) / DB), uF = doux((t - it.tF) / DF), uP = borne((t - it.tF - DF) / DP, 0, 1);
        if (uB < 1 || uF < 1 || uP < 1) bouge = true;
        const dB = plume(it.forme.pts.map(([px, py]) => [a.x + px * rx * c - py * ry * s, a.y + px * rx * s + py * ry * c]), LARG.boucle, uB, bruit(it));
        const haut = it.voie === 'haut';
        const sx = it.x + (it.droit ? it.ds : borne((a.x - it.x) * 0.35, -it.w / 3, it.w / 3)), sy = haut ? it.y + it.h / 2 - 2 : it.y - it.h / 2 + 3;
        // la flèche arrive sur le haut (ou le bas) de la boucle, un peu décalée du côté du mot
        const droit = haut ? -Math.PI / 2 : Math.PI / 2, vu = Math.atan2(sy + (haut ? 1 : -1) * (it.droit || 0) - a.y, sx - a.x) - droit;
        const phi = droit + borne(Math.atan2(Math.sin(vu), Math.cos(vu)) * 0.55, -1, 1), psi = phi - rot;
        const re = 1.12 / Math.hypot(Math.cos(psi) / rx, Math.sin(psi) / ry) + 4;
        const ex = a.x + Math.cos(phi) * re, ey = a.y + Math.sin(phi) * re;
        let dF = '', dP = '';
        if ((haut ? ey - sy : sy - ey) > 12) { const [p, q] = fleche(sx, sy, ex, ey, haut, it.droit); dF = plume(p, LARG.fleche, uF, bruit(it)); dP = plume(q, LARG.pointe, uP, bruit(it)); }
        it.pB.forEach((p) => p.setAttribute('d', dB)); it.pF.forEach((p) => p.setAttribute('d', dF)); it.pP.forEach((p) => p.setAttribute('d', dP));
      });
      return bouge;
    }
    function boucle() {
      raf = 0; if (detruit) return;
      if (!W) mesurer();
      if (!placer()) { calme = 0; return demander(); }
      if (dessiner(performance.now())) calme = 0; else calme++;
      if (calme < 6) demander();
    }
    function demander() { if (!raf && !detruit) raf = requestAnimationFrame(boucle); }
    function reveil() { calme = 0; demander(); }

    // Un ingrédient après l'autre : le mot s'écrit, la flèche part, le chef entoure.
    function animer() {
      clearTimeout(tAnim);
      items.forEach((it) => it.b.classList.remove('ecrit'));
      if (reduit() || o.anim === false) { items.forEach((it) => { it.tB = it.tF = -1e9; }); return; }
      void el.offsetWidth;
      const t = performance.now(); let fin = 0;
      items.forEach((it, k) => {
        const d0 = (o.delai ?? 80) + k * 340, tM = Math.min(560, 150 + (it.e.nom || '').length * 30);
        it.b.style.setProperty('--d', d0 + 'ms'); it.b.style.setProperty('--t', tM + 'ms'); it.b.classList.add('ecrit');
        it.tF = t + d0 + tM * 0.75; it.tB = it.tF + DF + DP * 0.6;
        fin = Math.max(fin, d0 + tM);
      });
      tAnim = setTimeout(() => items.forEach((it) => it.b.classList.remove('ecrit')), fin + 120);
    }
    function focaliser(k) {
      if (o.focus === false || detruit) return;
      if (focus === k) return retour();
      focus = k; el.setAttribute('data-focus', '');
      items.forEach((it) => { const on = it.i === k; [...it.gB, ...it.gF, it.b].forEach((x) => x.classList.toggle('actif', on)); });
      const it = items[k]; it.b.classList.remove('ecrit'); it.saut = true; it.cache = false; it.voie = 'haut';
      if (!reduit()) { it.tF = performance.now() + 420; it.tB = it.tF + DF; }
      src.focaliser && src.focaliser(k);
      requestAnimationFrame(() => { mesurer(); reveil(); });
      o.onFocus && o.onFocus(k);
    }
    function suivant(sens) { if (focus != null) focaliser((focus + sens + items.length) % items.length); }
    function retour() {
      if (focus == null) return;
      focus = null; el.removeAttribute('data-focus');
      items.forEach((it) => { [...it.gB, ...it.gF, it.b].forEach((x) => x.classList.remove('actif')); it.voie = null; it.saut = true; if (!reduit()) it.tF = performance.now() + 250; });
      src.retour && src.retour();
      requestAnimationFrame(() => { mesurer(); reveil(); });
      o.onFocus && o.onFocus(null);
    }

    // Doigt posé sur le plat : c'est l'ingrédient le plus proche qui compte. De près, un toucher ramène au plat entier.
    function toucher(x, y) {
      if (o.focus === false || el.classList.contains('masque')) return;
      if (focus != null) return retour();
      let i = -1, min = 40;
      items.forEach((it) => { if (!it.vis || !it.a) return; const d = Math.hypot(it.a.x - x, it.a.y - y); if (d < min) { min = d; i = it.i; } });
      if (i >= 0) focaliser(i);
    }

    const stop = src.ecouter ? src.ecouter(reveil) : () => {};
    const ro = new ResizeObserver(() => { o.recaler && o.recaler(el); mesurer(); reveil(); }); ro.observe(hote);
    if (o.recaler) o.recaler(el); else el.style.width = el.style.height = '100%';
    // les mots sont mesurés une fois l'écriture du chef chargée
    const police = document.fonts ? Promise.race([document.fonts.load('400 30px "Main du chef"').catch(() => {}), new Promise((ok) => setTimeout(ok, 1200))]) : Promise.resolve();
    let voile = true; el.classList.add('masque');
    police.then(() => { if (detruit) return; if (voile) el.classList.remove('masque'); mesurer(); animer(); reveil(); });

    return {
      el, focaliser, retour, suivant, reveil, toucher, relancer: animer,
      // dessin immédiat, dans la même image que la caméra (réalité augmentée)
      image() { if (detruit || el.classList.contains('masque')) return; cancelAnimationFrame(raf); raf = 0; if (!W) mesurer(); if (placer()) dessiner(performance.now()); },
      get focus() { return focus; },
      montrer(on, anim) { voile = on; if (!on) retour(); el.classList.toggle('masque', !on); if (on) { if (anim) animer(); reveil(); } },
      detruire() { detruit = true; cancelAnimationFrame(raf); clearTimeout(tAnim); stop(); ro.disconnect(); el.remove(); src.detruire && src.detruire(); },
    };
  }

  // Source « model-viewer » : points d'accroche sur les ingrédients et sur les huit coins de la boîte du plat.
  function sourceModelViewer(mv, liste) {
    const crees = [];
    const ancre = (nom, pos, normal) => {
      const h = document.createElement('div'); h.className = 'etq-ancre'; h.slot = nom;
      h.dataset.position = pos; if (normal) h.dataset.normal = normal;
      h.style.cssText = 'width:0;height:0;pointer-events:none';
      mv.appendChild(h); crees.push(h);
    };
    liste.forEach((e, i) => ancre('hotspot-etq-' + i, e.pos, e.normal));
    const c = mv.getBoundingBoxCenter(), d = mv.getDimensions();
    for (let k = 0; k < 8; k++) ancre('hotspot-etq-c' + k,
      `${c.x + (k & 1 ? 0.5 : -0.5) * d.x} ${c.y + (k & 2 ? 0.5 : -0.5) * d.y} ${c.z + (k & 4 ? 0.5 : -0.5) * d.z}`);
    let avant = null, tDec = 0;   // la vue d'avant le zoom, pour y revenir
    const doucement = () => { mv.interpolationDecay = 110; clearTimeout(tDec); tDec = setTimeout(() => { mv.interpolationDecay = 50; }, 1700); };
    const src = {
      ancres() {
        const r = liste.map((_, i) => { const q = mv.queryHotspot('hotspot-etq-' + i); return q ? { x: q.canvasPosition.x, y: q.canvasPosition.y, visible: q.facingCamera } : null; });
        return r.every(Boolean) ? r : null;
      },
      boite() {
        let l = 1e9, t = 1e9, r = -1e9, b = -1e9;
        for (let k = 0; k < 8; k++) {
          const q = mv.queryHotspot('hotspot-etq-c' + k); if (!q) return null;
          const p = q.canvasPosition; l = Math.min(l, p.x); r = Math.max(r, p.x); t = Math.min(t, p.y); b = Math.max(b, p.y);
        }
        return { l, t, r, b };
      },
      ecouter(fn) { mv.addEventListener('camera-change', fn); return () => mv.removeEventListener('camera-change', fn); },
      // La caméra vise l'ingrédient, se rapproche et pivote un peu, pour sentir le volume.
      focaliser(i) {
        if (!avant) avant = { cible: mv.getAttribute('camera-target'), min: mv.minCameraOrbit, rot: mv.autoRotate, o: mv.getCameraOrbit() };
        const [x, y, z] = liste[i].pos.split(/\s+/).map(Number), th = mv.getCameraOrbit().theta + (i % 2 ? -0.38 : 0.38);
        mv.autoRotate = false; doucement();
        const r = avant.o.radius * 0.48;
        mv.minCameraOrbit = 'auto auto 0m';
        mv.cameraTarget = `${x}m ${y + r * 0.07}m ${z}m`;   // un peu au-dessus : le mot et sa flèche ont la place
        mv.cameraOrbit = `${th}rad ${Math.min(avant.o.phi, 0.92)}rad ${r}m`;
      },
      retour() {
        if (!avant) return;
        doucement();
        mv.cameraTarget = avant.cible || 'auto auto auto';
        mv.cameraOrbit = `${avant.o.theta}rad ${avant.o.phi}rad ${avant.o.radius}m`;
        mv.minCameraOrbit = avant.min || 'auto auto auto';
        mv.autoRotate = avant.rot; avant = null;
      },
      detruire() { src.retour(); crees.forEach((h) => h.remove()); },
    };
    return src;
  }

  function afficherSur(mv, liste, o) {
    if (mv._etq) { mv._etq.detruire(); mv._etq = null; }
    if (!liste || !liste.length) return null;
    const hote = mv.parentElement;
    if (getComputedStyle(hote).position === 'static') hote.style.position = 'relative';
    const src = sourceModelViewer(mv, liste);
    const recaler = (el) => { el.style.left = mv.offsetLeft + 'px'; el.style.top = mv.offsetTop + 'px'; el.style.width = mv.offsetWidth + 'px'; el.style.height = mv.offsetHeight + 'px'; };
    const calque = mv._etq = Calque(hote, liste, src, Object.assign({}, o, { recaler }));
    if (o.focus !== false) {
      let d = null;
      const bas = (e) => { d = e.isPrimary ? { x: e.clientX, y: e.clientY, t: performance.now() } : null; };
      const haut = (e) => {
        const court = d && performance.now() - d.t < 450 && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 10; d = null;
        if (court) { const r = mv.getBoundingClientRect(); calque.toucher(e.clientX - r.left, e.clientY - r.top); }
      };
      mv.disableTap = true;   // un toucher choisit un ingrédient, il ne recentre pas la vue
      mv.addEventListener('pointerdown', bas); mv.addEventListener('pointerup', haut);
      const fin = calque.detruire;
      calque.detruire = () => { mv.removeEventListener('pointerdown', bas); mv.removeEventListener('pointerup', haut); fin(); };
    }
    return calque;
  }

  window.Etiquettes = {
    async charger(id) {
      try { const r = await fetch('plats/etiquettes/' + encodeURIComponent(id) + '.json?' + Date.now(), { cache: 'no-store' }); return r.ok ? await r.json() : []; }
      catch { return []; }
    },
    // o : { style: 'blanc'|'craie'|'encre', anim, focus, marges: {haut, bas, cote}, retourBas, delai (ms), onFocus(i|null) }
    afficher(mv, liste, o = {}) {
      if (mv.loaded) return afficherSur(mv, liste, o);
      return new Promise((ok) => mv.addEventListener('load', () => ok(afficherSur(mv, liste, o)), { once: true }));
    },
    masquer(mv, cache) { if (mv._etq) mv._etq.montrer(!cache, true); },
    focaliser(mv, i) { if (mv._etq) mv._etq.focaliser(i); },
    retirer(mv) { if (mv._etq) { mv._etq.detruire(); mv._etq = null; } },
    calque: Calque,
    trace: { plume, fleche, LARG },
    // Relie la description aux ingrédients fléchés : toucher « poulet » dans le texte emmène la caméra dessus.
    lier(el, texte, liste, action) {
      const T = (texte || '').normalize('NFC'), sans = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const plat = sans(T).length === T.length ? sans(T) : T.toLowerCase(), trouves = [];
      (liste || []).forEach((e, i) => {
        const mots = sans((e.nom || '').normalize('NFC')).trim().split(/\s+/).filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[sx]$/, '') + '[sx]?');
        if (!mots.length) return;
        const r = new RegExp('(^|[^a-z0-9œ])(' + mots.join('\\s+') + ')(?![a-z0-9œ])').exec(plat);
        if (r) { const d = r.index + r[1].length; if (!trouves.some((x) => d < x.f && d + r[2].length > x.d)) trouves.push({ d, f: d + r[2].length, i }); }
      });
      trouves.sort((a, b) => a.d - b.d); el.textContent = ''; let p = 0;
      trouves.forEach((x) => {
        el.append(T.slice(p, x.d)); const b = document.createElement('span'); b.className = 'etq-lien'; b.tabIndex = 0; b.setAttribute('role', 'button'); b.textContent = T.slice(x.d, x.f);
        b.addEventListener('click', () => action(x.i)); b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); action(x.i); } });
        el.append(b); p = x.f;
      });
      el.append(T.slice(p));
    },
    // Entrée en scène : la caméra arrive par le côté et se pose sur la vue du plat (le plat lui-même n'est pas modifié).
    entree(mv, o = {}) {
      return new Promise((ok) => {
        const go = () => {
          if (reduit()) return ok();
          const c = mv.getCameraOrbit(), fin = mv.getAttribute('camera-orbit') || 'auto auto auto', dec = mv.interpolationDecay, rot = mv.autoRotate;
          mv.autoRotate = false;
          // o.depart = [azimut, inclinaison] en degrés : pour partir de l'angle de la photo de la carte
          mv.cameraOrbit = o.depart ? `${o.depart[0]}deg ${o.depart[1]}deg ${c.radius}m` : `${c.theta - 1.05}rad ${Math.max(0.2, c.phi - 0.4)}rad ${c.radius}m`;
          mv.jumpCameraToGoal();
          requestAnimationFrame(() => requestAnimationFrame(() => {
            mv.interpolationDecay = o.lenteur || 150; mv.cameraOrbit = fin;
            setTimeout(ok, o.duree || 950);
            setTimeout(() => { mv.interpolationDecay = dec; mv.autoRotate = rot; }, 2200);
          }));
        };
        mv.loaded ? go() : mv.addEventListener('load', go, { once: true });
      });
    },
  };
})();
