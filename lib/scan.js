// Film guidé du plat, en une seule prise : trois tours à la suite, d'en haut, de biais, puis presque au ras de la table. Le film ne se coupe jamais.
// Scan.filmer() ouvre la caméra en plein écran et rend { blob, dur, couvert (0 à 1), chemin }, ou null si on ferme.
//   chemin : [{ t (secondes), cap, angle }] la route du téléphone autour du plat, pour choisir des photos bien réparties (voir film.js)
//   une voix dit les consignes pendant le film, pour regarder le plat et pas l'écran ; le haut-parleur, en haut à droite, la coupe
// À appeler directement dans le toucher d'un bouton : l'iPhone ne donne la caméra et ses capteurs qu'à cette condition.
(() => {
  const SECT = 12, ASSEZ = 11 / SECT, MARGE = 5;      // parts par tour ; ce qu'il faut en couvrir ; degrés tolérés autour d'une hauteur
  // angle : 0 quand le téléphone regarde le plat d'aplomb, 90 quand il le regarde à hauteur de table
  const TOURS = [
    { min: 0, max: 40, cible: 24, nom: 'd’en haut', aller: 'Lève le téléphone au-dessus du plat' },
    { min: 40, max: 65, cible: 52, nom: 'de biais', aller: 'Baisse le téléphone, vise de biais' },
    { min: 65, max: 110, cible: 78, nom: 'tout en bas', aller: 'Baisse-toi, presque au ras de la table' }];
  const DUREE_TOUR = 16;      // secondes par tour, quand le téléphone ne donne pas ses capteurs
  const vibrer = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch { /* pas de vibreur */ } };
  const format = () => ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || '';
  const rad = (d) => d * Math.PI / 180, ecart = (a, b) => ((a - b) % 360 + 540) % 360 - 180;

  // La voix du téléphone, en français. Elle ne répète pas la même phrase, sauf si on est encore bloqué dessus après un moment.
  const voix = (() => {
    const S = window.speechSynthesis; let muette = localStorage.getItem('scanMuet') === '1', derniere = '', quand = 0, attente = 0, attendue = '';
    const possible = () => { if (!S) return false; const V = S.getVoices(); return !V.length || V.some((v) => /^fr/i.test(v.lang)); };
    const parler = (t) => { clearTimeout(attente); attente = 0; attendue = ''; derniere = t; quand = performance.now(); if (muette || !possible()) return; const u = new SpeechSynthesisUtterance(t); u.lang = 'fr-FR'; const v = S.getVoices().find((v) => /^fr[-_]FR/i.test(v.lang)); if (v) u.voice = v; if (S.speaking || S.pending) { S.cancel(); setTimeout(() => S.speak(u), 80); } else S.speak(u); };
    return {
      possible, parler, get muette() { return muette; },
      reveiller() { if (S) { S.getVoices(); const u = new SpeechSynthesisUtterance(' '); u.volume = 0; S.speak(u); } },      // l'iPhone veut un premier mot pendant le toucher
      // la consigne doit tenir une demi-seconde : on ne parle pas pour un geste de passage
      consigne(t) { if (!t || (derniere.includes(t) && performance.now() - quand < 9000)) { clearTimeout(attente); attente = 0; attendue = ''; return; } if (t !== attendue) { clearTimeout(attente); attendue = t; attente = setTimeout(() => parler(t), 550); } },
      couper(oui) { muette = oui; localStorage.setItem('scanMuet', oui ? '1' : '0'); if (oui && S) S.cancel(); },
      taire() { clearTimeout(attente); attente = 0; attendue = derniere = ''; if (S) S.cancel(); } };
  })();

  // Où regarde la caméra, d'après les capteurs. On passe par la matrice du téléphone : les angles bruts sautent quand il est droit.
  function visee({ alpha, beta, gamma }) {
    const a = rad(alpha), b = rad(beta), g = rad(gamma || 0), x = -Math.cos(g) * Math.sin(a) * Math.sin(b) - Math.cos(a) * Math.sin(g) - Math.cos(b) * Math.sin(a), y = Math.cos(a) * Math.cos(g) * Math.sin(b) - Math.sin(a) * Math.sin(g) + Math.cos(a) * Math.cos(b);
    return { cap: Math.atan2(x, y) * 180 / Math.PI, angle: Math.acos(Math.max(-1, Math.min(1, Math.cos(b) * Math.cos(g)))) * 180 / Math.PI };
  }

  // Le plat vu de côté, et les trois hauteurs où passer : posé sur l'écran, il dit d'un coup d'œil où tenir le téléphone.
  const CX = 38, CY = 74, RAYON = 66, place = (angle) => { const e = rad(90 - angle); return [CX + RAYON * Math.cos(e), CY - RAYON * Math.sin(e)]; };
  const profil = () => `<svg class="scan-profil" viewBox="0 0 116 90" aria-hidden="true"><path class="table" d="M2 81.5H114"/><path class="plat" d="M17 71H63L55 80H25Z"/><path class="plein" d="M23 71C27 61 53 61 57 71Z"/><path class="arc" d="M${place(8)}A${RAYON} ${RAYON} 0 0 1 ${place(86)}"/>${TOURS.map((t, k) => { const [x, y] = place(t.cible); return `<g class="etape" data-k="${k}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${t.cible})"><rect x="-10" y="-3.4" width="20" height="6.8" rx="2.4"/></g>`; }).join('')}<circle class="ici" r="3.4"/></svg>`;

  const st = document.createElement('style');
  st.textContent = `.scan{position:fixed;inset:0;z-index:50;background:#000;color:#fff;font:400 16px/1.4 "Figtree",system-ui,sans-serif;text-align:center;overflow:hidden;touch-action:none;-webkit-user-select:none;user-select:none}
.scan video,.scan canvas{position:absolute;inset:0;width:100%;height:100%}.scan video{object-fit:cover}
.scan-haut,.scan-bas{position:absolute;left:0;right:0}
.scan-haut{top:0;padding:calc(env(safe-area-inset-top) + 62px) 26px 46px;background:linear-gradient(rgb(0 0 0/.72) 55%,transparent)}
.scan-bas{bottom:0;padding:64px 20px calc(env(safe-area-inset-bottom) + 22px);background:linear-gradient(transparent,rgb(0 0 0/.74) 46%)}
.scan-dit{font-size:26px;line-height:1.15;font-weight:700;margin:0;text-wrap:balance}
.scan-sous{font-size:16px;line-height:1.35;color:#e4e4e6;margin:8px auto 0;max-width:30ch;text-wrap:balance}
.scan-etat{font-size:15px;line-height:1.35;min-height:2.7em;margin:0 auto 12px;max-width:34ch;display:grid;place-items:end center;text-wrap:balance}
.scan .alerte{color:#ffb340}.scan .fini{color:#ffed00}
.scan-rang{display:grid;grid-template-columns:1fr 78px 1fr;align-items:end}
.scan-profil{width:118px;height:auto;overflow:visible;fill:none;stroke:#fff;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.scan-profil .table{opacity:.55}.scan-profil .plat{fill:#fff;stroke:none}.scan-profil .plein{fill:#fff;stroke:none;opacity:.5}.scan-profil .arc{opacity:.32;stroke-dasharray:1 5}
.scan-profil .etape{stroke:#fff;opacity:.5}.scan-profil .etape.vu{fill:#fff;opacity:.9}.scan-profil .etape.la{stroke:#ffed00;fill:#ffed00;opacity:1}
.scan-profil .ici{fill:#fff;stroke:#000;stroke-width:1.2;display:none}.scan-profil.vif .ici{display:block}
.scan-fleche{position:absolute;left:calc(50% - 32px);top:50%;width:64px;height:64px;margin-top:-32px;opacity:0;transition:opacity .3s;filter:drop-shadow(0 2px 8px #000)}
.scan-fleche.on{opacity:1;animation:scan-va 1s infinite}@keyframes scan-va{50%{transform:translateY(var(--dy,0))}}
.scan-fleche svg,.scan-fermer svg,.scan-voix svg{display:block;width:100%;height:100%;stroke:currentColor;fill:none;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round;transform:rotate(var(--rot,0deg))}
.scan-film{position:relative;width:78px;height:78px;border-radius:50%;border:4px solid #fff;background:none;padding:0;margin:0;cursor:pointer}
.scan-film::before{content:"";position:absolute;inset:5px;border-radius:50%;background:#ff3b30;transition:border-radius .2s,inset .2s}
.scan-film.on::before{inset:21px;border-radius:7px}
.scan-film:focus-visible{outline:3px solid #ffed00;outline-offset:3px}
.scan-fermer,.scan-voix{position:absolute;z-index:2;top:calc(env(safe-area-inset-top) + 12px);left:14px;width:44px;height:44px;min-height:0;padding:11px;border:0;border-radius:50%;background:rgb(0 0 0/.5);color:#fff;cursor:pointer}.scan .scan-voix{left:auto;right:14px}.scan-voix[aria-pressed=false] .son,.scan-voix[aria-pressed=true] .barre{display:none}.scan-voix[hidden]{display:none}
@media (max-height:700px){.scan-haut{padding-top:calc(env(safe-area-inset-top) + 20px);padding-left:64px;padding-right:64px}.scan-dit{font-size:22px}}
@media (prefers-reduced-motion:reduce){.scan-fleche.on{animation:none}}`;
  document.head.append(st);

  // Ce que la caméra voit avant et pendant le film : trop sombre ? nappe claire autour de l'assiette ?
  function regarder(video, petite) {
    if (!video.videoWidth) return {}; const n = 24, x = petite.getContext('2d', { willReadFrequently: true }); x.drawImage(video, 0, 0, n, n);
    const d = x.getImageData(0, 0, n, n).data, autour = []; let somme = 0;
    for (let i = 0; i < n * n; i++) { const [r, v, b] = [d[i * 4], d[i * 4 + 1], d[i * 4 + 2]], l = 0.3 * r + 0.59 * v + 0.11 * b; somme += l; if (Math.hypot((i % n) - 11.5, Math.floor(i / n) - 11.5) > 11) autour.push([l, Math.max(r, v, b) - Math.min(r, v, b)]); }
    return { sombre: somme / (n * n) < 48, claire: autour.filter(([l, c]) => l > 165 && c < 34).length > autour.length * 0.7 };
  }

  async function filmer() {
    voix.reveiller();
    for (const C of [window.DeviceOrientationEvent, window.DeviceMotionEvent]) if (C && C.requestPermission) await C.requestPermission().catch(() => {});
    const flux = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } } });
    const o = document.createElement('div'); o.className = 'scan'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-label', 'Filmer le plat');
    o.innerHTML = `<video playsinline muted autoplay></video><canvas></canvas><div class="scan-haut"><p class="scan-dit" aria-live="polite"></p><p class="scan-sous"></p></div>
<div class="scan-fleche" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 4v15M6 13l6 6 6-6"/></svg></div>
<div class="scan-bas"><p class="scan-etat"></p><div class="scan-rang">${profil()}<button type="button" class="scan-film" aria-label="Filmer"></button></div></div>
<button type="button" class="scan-fermer" aria-label="Annuler"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
<button type="button" class="scan-voix" aria-label="La voix qui guide"><svg viewBox="0 0 24 24"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5Z"/><path class="son" d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11"/><path class="barre" d="m16 9.5 5 5m0-5-5 5"/></svg></button>`;
    document.body.append(o);
    const q = (s) => o.querySelector(s), video = q('video'), anneau = q('canvas'), fleche = q('.scan-fleche'), bouton = q('.scan-film'), coupe = q('.scan-profil'), petite = document.createElement('canvas'); petite.width = petite.height = 24;
    video.srcObject = flux; const parle = q('.scan-voix'), dire = () => parle.setAttribute('aria-pressed', String(!voix.muette)); parle.hidden = !voix.possible(); parle.onclick = () => { voix.couper(!voix.muette); dire(); if (!voix.muette) voix.parler('Voix activée.'); }; dire();

    let vu = TOURS.map(() => new Array(SECT).fill(0)), depart = null, ici = null, vitesse = 0, enr = null, morceaux = [], chemin = [], t0 = 0, boucle = 0, bravo = 0, sur = 0, vue = {}, finir;
    const orienter = (e) => { if (e.alpha != null && e.beta != null) ici = visee(e); };
    const bouger = (e) => { const r = e.rotationRate; if (r) vitesse += (Math.hypot(r.alpha || 0, r.beta || 0, r.gamma || 0) - vitesse) * 0.12; };
    addEventListener('deviceorientation', orienter); addEventListener('devicemotion', bouger);
    const veille = navigator.wakeLock ? await navigator.wakeLock.request('screen').catch(() => null) : null, guet = setInterval(() => { vue = regarder(video, petite); }, 500);
    const passe = () => (performance.now() - t0) / 1000, part = (k) => vu[k].filter(Boolean).length / SECT, tour = () => TOURS.findIndex((_, k) => part(k) < ASSEZ), couvert = () => TOURS.reduce((s, _, k) => s + Math.min(1, part(k) / ASSEZ), 0) / TOURS.length;
    const secteur = () => Math.floor((((ici.cap - depart) % 360 + 360 + 180 / SECT) % 360) / (360 / SECT)), aHauteur = (k) => ici.angle >= TOURS[k].min - MARGE && ici.angle < TOURS[k].max + MARGE;

    // une phrase pour ce qu'il faut faire, une pour pourquoi ou comment, une en bas pour le film lui-même
    function consigne() {
      const k = tour(), T = TOURS[k], ou = T && `Tour ${k + 1} sur 3, ${T.nom}`;
      if (!enr) return { dit: 'Un seul film, trois tours', sous: 'Touche le bouton rouge et laisse-toi guider : tu sauras quand baisser le téléphone.',
        etat: vue.sombre ? 'Il fait sombre ici. Allume une lumière ou approche le plat d’une fenêtre.' : vue.claire ? 'Table claire : si l’assiette est blanche aussi, glisse un set de couleur dessous.' : 'Laisse de la place pour tourner autour de la table, et ne touche plus au plat.', alerte: vue.sombre || vue.claire };
      const bas = performance.now() < sur ? { etat: `${['Le film n’est pas fini', 'Il manque deux tours', 'Il manque le tour du bas'][k]}. Touche encore pour arrêter quand même.`, alerte: true } : vue.sombre ? { etat: 'Il fait trop sombre pour une belle 3D. Allume une lumière.', alerte: true } : { etat: 'Le film continue tout seul et s’arrête à la fin.' };
      if (!T) return { dit: 'C’est bon !', oral: 'C’est bon, les trois tours sont finis.', sous: 'Les trois tours sont dans la boîte.', etat: '', fini: true };
      if (performance.now() < bravo) return { dit: k === 1 ? 'Tour du haut fini' : 'Plus qu’un tour', oral: `${k === 1 ? 'Premier tour fini' : 'Deuxième tour fini'}. Ne coupe pas. ${T.aller}.`, sous: 'Ne coupe pas, on enchaîne.', etat: bas.etat, alerte: bas.alerte, fini: true };
      if (ici && vitesse > 70) return { dit: 'Plus doucement', sous: 'Les images doivent rester nettes.', ...bas, dur: true };
      if (ici && !aHauteur(k)) { const baisser = ici.angle < T.cible; return { dit: baisser ? T.aller : k ? 'Remonte un peu le téléphone' : T.aller, sous: ou, va: baisser ? 'bas' : 'haut', ...bas }; }
      if (!ici && k && passe() % DUREE_TOUR < 4.5) return { dit: T.aller, sous: ou, va: 'bas', ...bas };
      const fait = part(k) / ASSEZ; return { dit: k === 2 ? 'Reste en bas et fais le tour' : 'Fais le tour du plat, doucement', oral: fait >= 0.5 && fait < 1 ? 'Continue, la moitié du tour est faite.' : fait > 0.12 ? '' : null, sous: `${ou}. ${k === 2 ? 'On voit les côtés de l’assiette.' : 'Garde l’assiette dans le cercle.'}`, ...bas };
    }
    // L'anneau est le plat vu d'en haut : on part du bas, et chaque part filmée s'allume là où on est passé.
    function dessiner(k) {
      const d = devicePixelRatio || 1, w = anneau.clientWidth, h = anneau.clientHeight; if (anneau.width !== Math.round(w * d) || anneau.height !== Math.round(h * d)) { anneau.width = Math.round(w * d); anneau.height = Math.round(h * d); }
      const x = anneau.getContext('2d'), cx = w / 2, cy = h / 2, R = Math.min(w * 0.42, h * 0.27), pas = Math.PI * 2 / SECT, coin = (rel) => rad(rel) + Math.PI / 2; x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, w, h); x.lineCap = 'round';
      const l = vu[k < 0 ? TOURS.length - 1 : k], la = enr && ici && depart != null ? secteur() : -1, trait = (a, b, c, e) => { x.beginPath(); x.arc(cx, cy, R, a, b); x.strokeStyle = 'rgb(0 0 0/.42)'; x.lineWidth = e + 4; x.stroke(); x.strokeStyle = c; x.lineWidth = e; x.stroke(); };      // cerné de sombre : il se lit aussi sur une assiette blanche
      l.forEach((ok, i) => { const a = coin(i * 360 / SECT); trait(a - pas / 2 + 0.07, a + pas / 2 - 0.07, ok ? '#ffed00' : 'rgb(255 255 255/.75)', ok ? 9 : 4); });
      if (enr && k >= 0 && la >= 0 && aHauteur(k)) {      // la prochaine part à filmer bat doucement, du côté où l'on va déjà
        const sens = l[(la + SECT - 1) % SECT] && !l[(la + 1) % SECT] ? 1 : -1; let i = la; for (let n = 0; n < SECT && l[(i + SECT) % SECT]; n++) i += sens;
        const a = coin(i * 360 / SECT); trait(a - pas / 2 + 0.07, a + pas / 2 - 0.07, `rgb(255 255 255/${0.55 + 0.4 * Math.sin(performance.now() / 220)})`, 9);
      }
      if (la >= 0) { const a = coin(ici.cap - depart); x.beginPath(); x.arc(cx + Math.cos(a) * R, cy + Math.sin(a) * R, 12, 0, Math.PI * 2); x.fillStyle = '#fff'; x.shadowColor = 'rgb(0 0 0/.6)'; x.shadowBlur = 8; x.fill(); x.shadowBlur = 0; }
    }
    function image() {
      boucle = requestAnimationFrame(image); const k = tour();
      if (enr && k >= 0) {
        if (ici) {
          if (depart == null && aHauteur(k)) depart = ici.cap;
          const p = chemin[chemin.length - 1], t = passe(); if (!p || t - p.t > 0.08) chemin.push({ t, ...ici });
          if (depart != null && vitesse <= 70 && aHauteur(k) && !vu[k][secteur()]) { vu[k][secteur()] = 1; vibrer(8); }
        } else for (let i = 0; i < Math.min(SECT * 3, Math.floor(passe() / DUREE_TOUR * SECT)); i++) vu[Math.floor(i / SECT)][(SECT - i % SECT) % SECT] = 1;
        const n = tour(); if (n !== k) { vibrer([50, 60, 50]); bravo = performance.now() + 2600; if (n < 0) setTimeout(arreter, 700); }
      }
      const c = consigne(); if (enr) voix.consigne(c.oral ?? c.dit); const dit = q('.scan-dit'), etat = q('.scan-etat'); if (dit.textContent !== c.dit) dit.textContent = c.dit; dit.className = 'scan-dit' + (c.dur ? ' alerte' : c.fini ? ' fini' : '');
      if (q('.scan-sous').textContent !== c.sous) q('.scan-sous').textContent = c.sous; if (etat.textContent !== c.etat) etat.textContent = c.etat; etat.classList.toggle('alerte', !!c.alerte);
      fleche.classList.toggle('on', !!c.va); if (c.va) { fleche.style.setProperty('--rot', c.va === 'bas' ? '0deg' : '180deg'); fleche.style.setProperty('--dy', c.va === 'bas' ? '10px' : '-10px'); }
      coupe.classList.toggle('vif', !!ici); if (ici) { const [x, y] = place(Math.max(4, Math.min(90, ici.angle))); q('.ici').setAttribute('cx', x.toFixed(1)); q('.ici').setAttribute('cy', y.toFixed(1)); }
      coupe.querySelectorAll('.etape').forEach((e, i) => { e.classList.toggle('vu', part(i) >= ASSEZ); e.classList.toggle('la', i === tour()); });
      dessiner(tour());
    }
    const arreter = () => { if (enr && enr.state !== 'inactive') enr.stop(); };
    bouton.onclick = () => {
      if (enr) { if (couvert() >= 1 || performance.now() < sur) return arreter(); sur = performance.now() + 4000; return; }      // un doigt posé par erreur ne coupe pas le film
      const m = format(); try { enr = new MediaRecorder(flux, m ? { mimeType: m, videoBitsPerSecond: 12e6 } : undefined); } catch { enr = new MediaRecorder(flux); }
      enr.ondataavailable = (e) => { if (e.data.size) morceaux.push(e.data); };
      enr.onstop = () => finir({ blob: new Blob(morceaux, { type: enr.mimeType || 'video/mp4' }), dur: passe(), couvert: couvert(), chemin });
      t0 = performance.now(); enr.start(1000); bouton.classList.add('on'); bouton.setAttribute('aria-label', 'Arrêter le film'); vibrer(30); voix.parler('C’est parti. Lève le téléphone au-dessus du plat, et fais le tour doucement.');
    };
    q('.scan-fermer').onclick = () => { if (enr) { enr.onstop = null; arreter(); } finir(null); };
    image();
    const r = await new Promise((ok) => { finir = ok; });
    cancelAnimationFrame(boucle); clearInterval(guet); if (!r || r.couvert < 1) voix.taire(); removeEventListener('deviceorientation', orienter); removeEventListener('devicemotion', bouger); flux.getTracks().forEach((t) => t.stop()); if (veille) veille.release().catch(() => {}); o.remove();
    if (r) vibrer([60, 60, 120]);
    return r;
  }
  window.Scan = { filmer };
})();
