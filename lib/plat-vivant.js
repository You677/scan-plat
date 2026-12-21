/* Le plat scanné, vivant sur la carte : une petite 3D (plats/vignettes/<id>.glb) que l'on fait tourner du doigt,
   un tour complet et plus, avec de l'élan. Elle tourne aussi un peu quand la page défile.
   L'image fixe (plats/vignettes/<id>.webp) s'affiche d'abord ; elle est rendue avec le même cadrage (pipeline/vignette.js),
   donc la 3D prend sa place sans que rien ne bouge. */
(() => {
  const PHI = 52, BASE = 25, DEG = Math.PI / 180;
  const REDUIT = matchMedia('(prefers-reduced-motion: reduce)');

  /* Cadrage commun à la carte, à l'image fixe et au départ de la fiche. R : rayon du plat vu de dessus, H : sa hauteur (mètres).
     Le plat tient en entier dans l'image quel que soit l'angle. rp : hauteur / largeur de l'image. */
  function cadre(R, H) {
    const c = Math.cos(PHI * DEG), s = Math.sin(PHI * DEG), d = 4.6 * R, y = H / 2 * s + R * c;
    const large = 1 / Math.sqrt(d * d / (R * R) - s * s) * 1.05, bas = y / (d + H / 2 * c - R * s) * 1.06, haut = y / (d - H / 2 * c + R * s);
    return { d, large, demi: bas, fov: 2 * Math.atan(bas) / DEG, rp: bas / large, vide: (bas - haut * 1.04) / (2 * bas) };
  }
  const poserCamera = (mv, C, a) => { mv.cameraOrbit = `${(BASE + a).toFixed(2)}deg ${PHI}deg ${C.d.toFixed(4)}m`; };
  function regler(mv, C) { // réglages de la visionneuse pour ce cadrage
    for (const [k, v] of [['interaction-prompt', 'none'], ['tone-mapping', 'neutral'], ['environment-image', 'neutral'], ['shadow-intensity', '2'], ['shadow-softness', '1'], ['min-camera-orbit', 'auto auto 0m'], ['max-camera-orbit', 'auto auto 9m'], ['min-field-of-view', '3deg'], ['field-of-view', C.fov.toFixed(3) + 'deg'], ['loading', 'eager'], ['reveal', 'auto']]) mv.setAttribute(k, v);
    poserCamera(mv, C, 0);
  }
  // la toile où la visionneuse dessine (partagée : le plat n'en occupe que le coin en haut à gauche)
  const interne = (mv, nom) => { for (let o = mv; o; o = Object.getPrototypeOf(o)) for (const s of Object.getOwnPropertySymbols(o)) if (s.description === nom) return mv[s]; return null; };
  function toile(mv) { try { const r = interne(mv, 'renderer'), s = interne(mv, 'scene'), { width, height } = r.sceneSize(s); return width ? [r.displayCanvas(s), width, height] : null; } catch { return null; } }

  /* o : { modele, image, rayon, haut, premier (fait un tour en arrivant), toucher() } ; boite : le bouton qui contient l'image fixe. */
  function creer(boite, o) {
    const C = cadre(o.rayon, o.haut), P = { cadre: C, vivant: false, angle: () => a };
    let mv = null, a = 0, libre = 0, elan = 0, lisse = 0, raf = 0, t0 = 0, tour = 0, tenu = false, visible = false, arret = false;
    /* copie l'image affichée en ce moment dans un <canvas> ; renvoie faux s'il n'y a encore rien à copier */
    P.copier = (c) => { const im = boite.querySelector('img'), [t, l, h] = (P.vivant && toile(mv)) || [im, im.naturalWidth, im.naturalHeight]; if (!l) return false; c.width = l; c.height = h; c.getContext('2d').drawImage(t, 0, 0, l, h, 0, 0, l, h); return true; };
    /* tourner le plat d'un coup vers cet angle (degrés), par le plus court chemin */
    P.regarder = (th) => { if (!P.vivant) return; const v = th - BASE - lisse; libre = v + 360 * Math.round((libre - v) / 360); elan = tour = 0; a = libre + lisse; poserCamera(mv, C, a); mv.jumpCameraToGoal(); };
    P.pause = (oui) => { arret = oui; if (oui) { elan = 0; tour = 0; } else reveiller(); };

    const defile = () => { const r = boite.getBoundingClientRect(); return REDUIT.matches ? 0 : ((o.premier ? 0 : innerHeight * 0.42 - (r.top + r.height / 2)) + (o.premier ? scrollY : 0)) * 0.16; };
    const boucle = (t) => {
      raf = 0; if (!P.vivant || arret) { t0 = 0; return; }
      const dt = Math.min(0.05, t0 ? (t - t0) / 1000 : 0.016); t0 = t; let bouge = tenu;
      if (tour) { const u = Math.min(1, (tour += dt) / 2.7), k = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(2 - 2 * u, 3) / 2; libre = -360 * k; if (u === 1) { libre = 0; tour = 0; } bouge = true; }
      else if (!tenu && elan) { libre += elan * dt; elan *= Math.exp(-dt / 0.55); if (Math.abs(elan) < 3) elan = 0; else bouge = true; }
      const s = defile(); lisse += (s - lisse) * (1 - Math.exp(-dt * 9)); if (Math.abs(s - lisse) > 0.05) bouge = true; else lisse = s;
      const n = libre + lisse; if (Math.abs(n - a) > 0.01) { a = n; poserCamera(mv, C, a); mv.jumpCameraToGoal(); }
      if (bouge) raf = requestAnimationFrame(boucle); else t0 = 0;
    };
    const reveiller = () => { if (!raf && P.vivant && visible && !arret) raf = requestAnimationFrame(boucle); };

    const naitre = () => {
      if (mv || !o.modele) return; mv = document.createElement('model-viewer'); regler(mv, C); mv.setAttribute('aria-hidden', 'true'); mv.className = 'vivant'; mv.tabIndex = -1;
      mv.addEventListener('error', () => { mv.remove(); mv = null; o.modele = null; }, { once: true });
      mv.addEventListener('load', () => { lisse = defile(); a = lisse; poserCamera(mv, C, a); mv.jumpCameraToGoal(); requestAnimationFrame(() => requestAnimationFrame(() => {
        P.vivant = true; try { P.forme = interne(mv, 'scene').idealAspect; } catch { } boite.classList.add('en-vie'); if (o.premier && !REDUIT.matches && performance.now() < 9000 && scrollY < 60) tour = 0.001; if (o.pret) o.pret(); reveiller(); })); }, { once: true });
      mv.src = o.modele; boite.append(mv);
    };
    // la petite 3D n'est chargée que lorsque le plat approche de l'écran
    new IntersectionObserver((e, io) => { if (!e.some((x) => x.isIntersecting)) return; io.disconnect(); const f = () => (window.requestIdleCallback || setTimeout)(naitre, { timeout: 700 }); document.readyState === 'complete' ? f() : addEventListener('load', f, { once: true }); }, { rootMargin: '500px' }).observe(boite);
    new IntersectionObserver((e) => { visible = e[e.length - 1].isIntersecting; reveiller(); }).observe(boite); addEventListener('scroll', reveiller, { passive: true });

    // sous le doigt : glisser fait tourner, toucher ouvre
    let d = null, glisse = false;
    boite.addEventListener('pointerdown', (e) => { if (e.button) return; d = { x: e.clientX, l: libre, t: e.timeStamp, v: 0 }; glisse = false; elan = 0; });
    boite.addEventListener('pointermove', (e) => {
      if (!d || !P.vivant) return; const dx = e.clientX - d.x; if (!glisse) { if (Math.abs(dx) < 7) return; glisse = true; tenu = true; tour = 0; d.x = e.clientX; d.l = libre; d.px = e.clientX; d.t = e.timeStamp; try { boite.setPointerCapture(e.pointerId); } catch { } if (o.tourne) o.tourne(); reveiller(); return; }
      const k = 200 / boite.clientWidth; libre = d.l - dx * k; const dt = Math.max(1, e.timeStamp - d.t); d.v = d.v * 0.6 - (e.clientX - d.px) * k / dt * 1000 * 0.4; d.px = e.clientX; d.t = e.timeStamp; reveiller();
    });
    const lacher = (e) => { if (d && glisse) { tenu = false; elan = e.type === 'pointerup' && e.timeStamp - d.t < 90 && !REDUIT.matches ? Math.max(-900, Math.min(900, d.v)) : 0; reveiller(); setTimeout(() => { glisse = false; }, 0); } d = null; };
    boite.addEventListener('pointerup', lacher); boite.addEventListener('pointercancel', lacher); boite.addEventListener('dragstart', (e) => e.preventDefault());
    boite.addEventListener('click', (e) => { if (glisse) { e.preventDefault(); return; } o.toucher(); });
    return P;
  }

  window.PlatVivant = { cadre, regler, creer, PHI, BASE };
})();
