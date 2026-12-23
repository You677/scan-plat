// De la vidéo aux photos : 72 vues nettes réparties sur tout le tour du plat, plus le « tour » (36 petites vues dans une seule image)
// qui fait tourner le plat sous le doigt en attendant la 3D.
// Film.photos(video, { duree, chemin, avance(0 à 1, toile), photo(numéro, { nom, blob }) }) → { photos: [{ nom, blob, nette }], tour, n, colonnes, parVue, l, h }
//   chemin : la route du téléphone notée par scan.js, s'il y en a une ; sinon les photos sont réparties dans le temps
//   vue v du tour = photo v * parVue ; toile : la photo qui vient d'être gardée ; nette : sa netteté ; l et h : taille des photos
(() => {
  const PHOTOS = 72, ESSAIS = 2, COTE = 1200, VUES = 36, COLONNES = 6, CASE = 480;
  const enBlob = (c, q) => new Promise((ok, ko) => c.toBlob((b) => (b ? ok(b) : ko(new Error('image'))), 'image/jpeg', q));
  const toile = (l, h) => { const c = document.createElement('canvas'); c.width = Math.round(l); c.height = Math.round(h); return c; };

  // Netteté : écart moyen entre voisins dans une petite copie du milieu de la photo, là où est le plat
  function nettete(source, petite) {
    const x = petite.getContext('2d', { willReadFrequently: true }), { width: l, height: h } = petite, W = source.width, H = source.height;
    x.drawImage(source, W * 0.2, H * 0.2, W * 0.6, H * 0.6, 0, 0, l, h);
    const d = x.getImageData(0, 0, l, h).data; let s = 0;
    for (let y = 1; y < h - 1; y++) for (let i = (y * l + 1) * 4, f = i + (l - 2) * 4; i < f; i += 4) { const v = 4 * d[i + 1] - d[i - 3] - d[i + 5] - d[i + 1 - l * 4] - d[i + 1 + l * 4]; s += v * v; }
    return s;
  }

  // Les instants à photographier, régulièrement espacés le long de la route : on n'a pas dix fois la même photo là où la personne s'est arrêtée.
  function instants(chemin, D, duree) {
    const R = []; let s = 0;
    for (const p of chemin || []) {
      const d = R[R.length - 1], pas = d ? Math.abs(((p.cap - d.cap) % 360 + 540) % 360 - 180) + Math.abs(p.angle - d.angle) : 0;
      if (!d || pas >= 3) R.push({ ...p, s: s += pas });      // en dessous de 3 degrés, c'est la main qui tremble
    }
    const retard = Math.max(0, (duree || D) - D), total = PHOTOS * ESSAIS; if (s < 300) return Array.from({ length: total }, (_, k) => (k + 0.5) * D / total);      // moins d'un tour : route inutilisable
    let i = 1; return Array.from({ length: total }, (_, k) => { const v = (k + 0.5) / total * s; while (i < R.length - 1 && R[i].s < v) i++; const a = R[i - 1], b = R[i]; return a.t + (b.t - a.t) * Math.min(1, Math.max(0, (v - a.s) / (b.s - a.s || 1))) - retard; });
  }

  async function photos(video, { duree, chemin, avance = () => {}, photo = () => {} } = {}) {
    const v = document.createElement('video'), url = URL.createObjectURL(video); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
    try {
      await new Promise((ok, ko) => {
        const illisible = () => ko(Object.assign(new Error('vidéo illisible'), { code: 'video' })); v.onloadeddata = ok; v.onerror = illisible;
        v.onloadedmetadata = () => { const p = v.play(); if (p) p.then(() => v.pause(), () => {}); };      // l'iPhone attend parfois un début de lecture pour donner la première image
        setTimeout(() => (v.videoWidth ? ok() : illisible()), 12000);
      });
      const D = isFinite(v.duration) && v.duration > 0 ? v.duration : duree || 40, vl = v.videoWidth, vh = v.videoHeight, k = Math.min(1, COTE / Math.max(vl, vh)), t = CASE / Math.max(vl, vh);
      if (D < 6) throw Object.assign(new Error('vidéo trop courte'), { code: 'court' });
      const A = toile(vl * k, vh * k), B = toile(vl * k, vh * k), petite = toile(150, 150 * vh / vl), cl = Math.round(vl * t), ch = Math.round(vh * t), tour = toile(cl * COLONNES, ch * Math.ceil(VUES / COLONNES)), xt = tour.getContext('2d'), parVue = PHOTOS / VUES, T = instants(chemin, D, duree), liste = [];
      xt.imageSmoothingQuality = 'high';
      let mieux = A, autre = B;
      for (let i = 0; i < PHOTOS; i++) {
        let note = -1;
        for (let e = 0; e < ESSAIS; e++) {      // deux instants par intervalle : on garde le plus net
          await new Promise((ok) => { const f = setTimeout(ok, 4000); v.onseeked = () => { clearTimeout(f); ok(); }; v.currentTime = Math.max(0, Math.min(D - 0.05, T[i * ESSAIS + e])); });
          autre.getContext('2d').drawImage(v, 0, 0, autre.width, autre.height);
          const n = nettete(autre, petite); if (n > note) { note = n; [mieux, autre] = [autre, mieux]; }
        }
        const p = { nom: `p_${String(i + 1).padStart(3, '0')}.jpg`, blob: await enBlob(mieux, 0.88), nette: note }; liste.push(p); photo(i, p);
        if (i % parVue === 0) { const j = i / parVue; xt.drawImage(mieux, (j % COLONNES) * cl, Math.floor(j / COLONNES) * ch, cl, ch); }
        avance((i + 1) / PHOTOS, mieux);
      }
      return { photos: liste, tour: await enBlob(tour, 0.86), n: VUES, colonnes: COLONNES, parVue, l: A.width, h: A.height };
    } finally { URL.revokeObjectURL(url); v.removeAttribute('src'); }
  }
  // La vue où montrer les ingrédients : filmée d'en haut (le début du film) et bien nette
  function vueDuDessus(f) { const N = (v) => f.photos[v * f.parVue].nette, V = Array.from({ length: Math.round(f.n * 0.24) }, (_, k) => k + Math.round(f.n * 0.07)), m = Math.max(...V.map(N)) || 1; return V.sort((a, b) => N(b) / m - Math.abs(b / f.n - 0.18) - N(a) / m + Math.abs(a / f.n - 0.18))[0]; }
  window.Film = { photos, instants, vueDuDessus, PHOTOS };
})();
