// Le plat en photos, qu'on fait tourner du doigt : tout de suite après le film, pendant que la vraie 3D se calcule.
// Les ingrédients ont été touchés sur une des photos : quand le plat s'arrête sur elle, les flèches se peignent et les noms arrivent.
(() => {
  const calme = matchMedia('(prefers-reduced-motion: reduce)');
  const st = document.createElement('style');
  st.textContent = `.tour{position:relative;overflow:hidden;touch-action:pan-y;cursor:grab;-webkit-user-select:none;user-select:none}.tour:active{cursor:grabbing}
.tour canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.tour .tour-traits{position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none;color:var(--tour-encre,#fff);filter:drop-shadow(0 1px 3px rgb(0 0 0/.6))}
.tour .tour-nom{position:absolute;left:0;top:0;white-space:nowrap;pointer-events:none;color:var(--tour-encre,#fff);font:var(--g-nom,800) calc(16px*var(--k-nom,1))/1.1 var(--noms,"Figtree",system-ui,sans-serif);letter-spacing:var(--e-nom,.06em);text-transform:var(--casse-nom,uppercase);text-shadow:0 1px 6px rgb(0 0 0/.75),0 0 2px rgb(0 0 0/.6)}
.tour .tour-voile{position:absolute;inset:0;pointer-events:none;opacity:0;transition:opacity .5s;background:radial-gradient(ellipse at var(--vx,50%) var(--vy,55%),rgb(0 0 0/0) 34%,rgb(0 0 0/.5) 92%)}
.tour.annote .tour-voile{opacity:1}.tour .tour-calque{transition:opacity .22s}.tour:not(.annote) .tour-calque{opacity:0}
.tour .tour-trait{stroke-dasharray:1 1;stroke-dashoffset:1}.tour.annote .tour-trait{animation:tour-trait .7s cubic-bezier(.45,.05,.3,1) calc(var(--i)*170ms + .1s) forwards}
.tour .tour-pointe{opacity:0}.tour.annote .tour-pointe{animation:tour-voir .12s linear calc(var(--i)*170ms + .72s) forwards}
.tour .tour-nom{opacity:0}.tour.annote .tour-nom{animation:tour-voir .2s linear calc(var(--i)*170ms) forwards}
@keyframes tour-trait{to{stroke-dashoffset:0}}@keyframes tour-voir{to{opacity:1}}
@media (prefers-reduced-motion:reduce){.tour .tour-voile,.tour .tour-calque{transition:none}.tour.annote .tour-trait,.tour.annote .tour-pointe,.tour.annote .tour-nom{animation-duration:.01s;animation-delay:0s}}`;
  document.head.append(st);
  const NS = 'http://www.w3.org/2000/svg', borne = (v, a, b) => Math.max(a, Math.min(b, v));
  let serie = 0;

  /* o.src : image de toutes les vues (o.n vues, o.colonnes par ligne), ou o.vues : liste d'images ; o.touches : [{ nom, vue, x, y }] (x et y de 0 à 1 dans la photo) ;
     o.nette : { vue, src } la photo en grand, montrée quand le plat s'arrête sur cette vue ; o.style : { trait, net } ; o.surTouche(vue, x, y) ; o.tourne() au premier geste ; o.pret() ; o.auto : fait un tour complet en arrivant ;
     o.balance : arrive en tournant de quelques vues seulement ; o.repos : la vue où il revient, s'il n'y a pas de flèches. */
  function creer(hote, o) {
    const toile = document.createElement('canvas'), voile = document.createElement('div'), calque = document.createElement('div'), traits = document.createElementNS(NS, 'svg'), g = toile.getContext('2d');
    voile.className = 'tour-voile'; calque.className = 'tour-calque'; calque.style.cssText = 'position:absolute;inset:0;pointer-events:none'; traits.setAttribute('class', 'tour-traits'); traits.setAttribute('aria-hidden', 'true');
    calque.append(traits); hote.classList.add('tour'); hote.replaceChildren(toile, voile, calque);
    let touches = o.touches || [], pos = o.depart || 0, but = null, elan = 0, drag = null, prevu = 0, dernier = 0, fini = false, pret = false, repos = 0, R = null, N = o.vues ? o.vues.length : o.n || 36, L = 1, H = 1, img = null, nette = null, peint = '';
    const COL = o.colonnes || 6, LIG = Math.ceil(N / COL), vue = () => ((Math.round(pos) % N) + N) % N;
    const annotees = () => [...new Set(touches.filter((t) => t.nom || o.surTouche).map((t) => t.vue))];
    const meilleure = () => { const A = annotees(); if (!A.length) return o.repos ?? null; return A.sort((a, b) => touches.filter((t) => t.vue === b).length - touches.filter((t) => t.vue === a).length)[0]; };

    function taille() {
      const b = hote.getBoundingClientRect(), d = Math.min(3, devicePixelRatio || 1); if (!b.width || !b.height) return;
      toile.width = Math.round(b.width * d); toile.height = Math.round(b.height * d); L = b.width; H = b.height; peint = ''; dessiner(); annoter();
    }
    // la photo remplit la place, sans jamais couper les ingrédients touchés
    function dessiner() {
      if (!pret) return;
      const i = vue(), s0 = o.vues ? o.vues[i] : img, w = o.vues ? s0.width : img.width / COL, h = o.vues ? s0.height : img.height / LIG, k = o.entier ? Math.min(L / w, H / h) : Math.max(L / w, H / h), T = touches.filter((t) => t.vue === i);
      const cy = T.length ? T.reduce((a, t) => a + t.y, 0) / T.length : 0.5;
      const x = (L - w * k) / 2, y = h * k > H ? borne(H * 0.56 - cy * h * k, H - h * k, 0) : (H - h * k) / 2; R = { x, y, l: w * k, h: h * k };
      const d = toile.width / L; g.imageSmoothingQuality = 'high'; g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, L, H);
      if (nette && i === o.nette.vue) return g.drawImage(nette, x, y, w * k, h * k);
      g.drawImage(s0, o.vues ? 0 : (i % COL) * w, o.vues ? 0 : Math.floor(i / COL) * h, w, h, x, y, w * k, h * k);
    }

    // ---- flèches et noms ----
    function annoter() {
      const i = vue(), T = touches.filter((t) => t.vue === i && t.nom), immobile = !drag && but === null && !elan;
      hote.classList.toggle('annote', !!T.length && immobile && pret); if (!T.length || !R) { if (!T.length) { calque.replaceChildren(traits); traits.replaceChildren(); peint = ''; } return; }
      const code = JSON.stringify([i, L, H, T]); if (code === peint) return; peint = code;
      calque.replaceChildren(traits); traits.replaceChildren();
      const P = T.map((t) => ({ t, x: R.x + t.x * R.l, y: R.y + t.y * R.h })), hautP = Math.min(...P.map((p) => p.y)), basP = Math.max(...P.map((p) => p.y));
      voile.style.setProperty('--vx', P.reduce((a, p) => a + p.x, 0) / P.length + 'px'); voile.style.setProperty('--vy', P.reduce((a, p) => a + p.y, 0) / P.length + 'px');
      // au-dessus du plat jusqu'à trois noms, puis au-dessus et en dessous
      const tri = [...P].sort((a, b) => a.y - b.y), nHaut = P.length <= 3 ? P.length : Math.ceil(P.length / 2); tri.forEach((p, k) => { p.haut = k < nHaut; });
      for (const p of P) { const s = document.createElement('span'); s.className = 'tour-nom lt-pose'; if (window.Lettrage && window.Lettrage.STYLES) Lettrage.ecrire(s, p.t.nom); else s.textContent = p.t.nom; calque.append(s); p.el = s; p.l = s.offsetWidth; p.h = s.offsetHeight; }
      const min = o.marges || { haut: 58, bas: 16 };
      for (const haut of [true, false]) {
        const G = P.filter((p) => p.haut === haut).sort((a, b) => a.x - b.x), total = G.reduce((a, p) => a + p.l + 16, 0), rangs = total > L - 20 ? 2 : 1;
        G.forEach((p, k) => { p.rang = G.length > 1 ? k % 2 : 0; p.cx = borne(p.x + (p.x < L / 2 ? -26 : 26), p.l / 2 + 14, L - p.l / 2 - 14); });
        for (let q = 0; q < rangs; q++) {   // on écarte les noms qui se touchent sur une même ligne
          const F = rangs === 2 ? G.filter((p) => p.rang === q) : G;
          for (let t = 0; t < 30; t++) for (let k = 1; k < F.length; k++) { const m = (F[k - 1].l + F[k].l) / 2 + 16 - (F[k].cx - F[k - 1].cx); if (m > 0) { F[k - 1].cx = Math.max(F[k - 1].l / 2 + 12, F[k - 1].cx - m / 2); F[k].cx = Math.min(L - F[k].l / 2 - 12, F[k].cx + m / 2); } }
        }
        G.forEach((p) => { const pas = 38 * p.rang; p.cy = haut ? Math.max(min.haut + p.h / 2 + (rangs === 2 ? 38 - pas : 0), Math.min(hautP - 74 - pas, H * 0.3)) : Math.min(H - min.bas - p.h / 2 - (rangs === 2 ? 38 - pas : 0), Math.max(basP + 78 + pas, H * 0.74)); });
      }
      const S = o.style || (window.Lettrage && Lettrage.scene && Lettrage.scene()) || { trait: 1 };
      P.sort((a, b) => a.cx - b.cx).forEach((p, k) => {
        p.el.style.setProperty('--i', k); p.el.style.transform = `translate(${(p.cx - p.l / 2).toFixed(1)}px,${(p.cy - p.h / 2).toFixed(1)}px)`;
        const sens = p.haut ? 1 : -1, x0 = p.cx + (p.x > p.cx ? 1 : -1) * Math.min(12, p.l * 0.2), y0 = p.cy + sens * (p.h / 2 + 6), dx = p.x - x0, dy = p.y - sens * 7 - y0, plie = borne(dx * 0.3, -26, 26) || (k % 2 ? 14 : -14);
        fleche(traits, [[x0, y0], [x0 - plie * 0.5, y0 + dy * 0.42], [p.x + plie * 0.35, y0 + dy * 0.62], [p.x, p.y - sens * 7]], { e: 4.2 * (S.trait || 1), net: S.net, graine: 3 + k * 5, i: k });
      });
    }
    // une hampe et une pointe au pinceau (ou au trait fin), tracées d'un geste
    function fleche(svg, C, f) {
      const n = 'tour-' + (++serie), d = `M${C[0]}C${C[1]} ${C[2]} ${C[3]}`, a = Math.atan2(C[3][1] - C[2][1], C[3][0] - C[2][0]), l = f.net ? 11 : 15, bout = (k, m) => [C[3][0] - Math.cos(a - k) * l * m, C[3][1] - Math.sin(a - k) * l * m];
      const gr = document.createElementNS(NS, 'g'); gr.style.setProperty('--i', f.i);
      if (f.net || !window.Pinceau) gr.innerHTML = `<path class="tour-trait" pathLength="1" d="${d}" fill="none" stroke="currentColor" stroke-width="${Math.max(1.4, f.e * 0.7)}" stroke-linecap="round"/><path class="tour-pointe" d="M${bout(0.42, 1)}L${C[3]}L${bout(-0.42, 1)}" fill="none" stroke="currentColor" stroke-width="${Math.max(1.4, f.e * 0.7)}" stroke-linecap="round" stroke-linejoin="round"/>`;
      else {
        const aile = (k, m) => { const b = bout(k, m), v = [(b[0] + C[3][0]) / 2 + Math.cos(a) * 1.5, (b[1] + C[3][1]) / 2]; return Pinceau.courbe([C[3], v, v, b], { e: f.e * 0.86, graine: f.graine + (k > 0 ? 11 : 17), large: (u) => 1.05 - 0.5 * u }); };
        gr.innerHTML = `<mask id="${n}" maskUnits="userSpaceOnUse" x="-20" y="-20" width="${L + 40}" height="${H + 40}"><path class="tour-trait" pathLength="1" d="${d}" fill="none" stroke="#fff" stroke-width="${f.e * 4}"/></mask><path mask="url(#${n})" fill="currentColor" d="${Pinceau.courbe(C, { e: f.e, graine: f.graine, large: (u) => 0.5 + 0.5 * Math.min(1, u * 2.6) - 0.2 * Math.max(0, u - 0.6) })}"/><path class="tour-pointe" fill="currentColor" d="${aile(0.52, 1)}${aile(-0.66, 0.86)}"/>`;
      }
      svg.append(gr);
    }

    // ---- mouvement : une boucle seulement tant que le plat tourne ----
    function pas(t) {
      prevu = 0; if (fini) return; const dt = Math.min(50, t - (dernier || t)) / 1000; dernier = t; const avant = vue();
      if (drag) { /* le doigt décide */ } else if (but !== null) {
        const reste = but - pos, v = Math.sign(reste) * Math.min(Math.abs(reste) * 3.2 + 1.2, 15); if (Math.abs(reste) < 0.06) { pos = but; but = null; } else pos += borne(v * dt, -Math.abs(reste), Math.abs(reste));
      } else if (elan) { pos += elan * dt; elan *= Math.exp(-3.4 * dt); if (Math.abs(elan) < 1.2) { elan = 0; poser(1500); } }
      if (vue() !== avant) dessiner(); annoter();
      if (drag || but !== null || elan) lancer(); else dernier = 0;
    }
    const lancer = () => { if (!prevu && !fini) prevu = requestAnimationFrame(pas); };
    const vers = (v, tours = 0) => { const c = pos; let d = ((v - c) % N + N) % N; if (!tours && d > N / 2) d -= N; but = c + d + tours * N; elan = 0; if (calme.matches) { pos = but; but = null; dessiner(); annoter(); return; } lancer(); };
    // laissé tranquille, le plat revient sur la photo aux flèches
    const poser = (ms) => { clearTimeout(repos); if (o.surTouche) return; repos = setTimeout(() => { const m = meilleure(); if (m !== null && !drag && m !== vue()) vers(m); }, ms); };

    hote.addEventListener('pointerdown', (e) => { if (!pret) return; clearTimeout(repos); drag = { x: e.clientX, y: e.clientY, p: pos, t: performance.now(), der: e.clientX, v: 0, bouge: false }; but = null; elan = 0; try { hote.setPointerCapture(e.pointerId); } catch { /* pointeur déjà parti */ } });
    hote.addEventListener('pointermove', (e) => { if (!drag) return; if (!drag.bouge && Math.abs(e.clientX - drag.x) < 7) return; if (!drag.bouge) { drag.bouge = true; drag.x = e.clientX; if (o.tourne) o.tourne(); lancer(); } drag.v = drag.v * 0.6 + (drag.der - e.clientX) * 0.4; drag.der = e.clientX; pos = drag.p - (e.clientX - drag.x) / (L / N) * 0.9; });
    const lacher = (e) => {
      const d = drag; drag = null; if (!d) return;
      if (!d.bouge) { if (e.type === 'pointerup' && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 9) { const b = hote.getBoundingClientRect(), x = (e.clientX - b.left - R.x) / R.l, y = (e.clientY - b.top - R.y) / R.h; if (o.surTouche && x > 0 && x < 1 && y > 0 && y < 1) o.surTouche(vue(), x, y); else if (o.ouvrir) o.ouvrir(); } poser(1500); annoter(); return; }
      elan = borne(-(d.der - e.clientX || -d.v) * 0 + d.v * 60 / (L / N) * 0.9, -40, 40); if (Math.abs(elan) < 1.2 || o.surTouche) { elan = 0; pos = Math.round(pos); dessiner(); poser(1500); } lancer();
    };
    hote.addEventListener('pointerup', lacher); hote.addEventListener('pointercancel', lacher);

    const ro = new ResizeObserver(taille); ro.observe(hote);
    (async () => {
      if (!o.vues) { img = new Image(); img.decoding = 'async'; img.crossOrigin = 'anonymous'; img.src = o.src; await img.decode(); }
      if (fini) return; pret = true; taille(); if (o.pret) o.pret();
      if (o.nette) { const i = new Image(); i.src = o.nette.src; i.decode().then(() => { nette = i; if (!fini) dessiner(); }, () => {}); }
      const m = meilleure(); if (o.balance && !calme.matches) { pos = (o.depart || 0) - o.balance; dessiner(); vers(o.depart || 0); } else if (o.auto) { if (calme.matches) { if (m !== null) vers(m); } else vers(m ?? 0, 1); } else if (m !== null) vers(m);
    })().catch(() => { if (o.rate) o.rate(); });

    return {
      get vue() { return vue(); },
      aller: (v) => vers(v),
      maj(l) { touches = l; dessiner(); annoter(); },
      tourner(da) { if (!pret || drag || but !== null) return; clearTimeout(repos); pos += da; elan = 0; dessiner(); annoter(); poser(1100); },
      finir() { fini = true; clearTimeout(repos); cancelAnimationFrame(prevu); ro.disconnect(); hote.classList.remove('tour', 'annote'); hote.replaceChildren(); },
    };
  }
  window.Tour = { creer };
})();
