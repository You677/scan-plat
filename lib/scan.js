// Film guidé du plat, comme Face ID : trois hauteurs, un tour complet à chacune.
// Scan.filmer() ouvre la caméra en plein écran et rend la vidéo : { blob, dur, couvert (0 à 1) }, ou null si on ferme.
// À appeler directement dans le toucher d'un bouton : l'iPhone ne donne la caméra et la boussole qu'à cette condition.
(() => {
  const SECT = 12, ASSEZ = 0.8;      // secteurs par tour ; part de chaque tour à couvrir
  const BANDES = [{ min: -10, max: 35, dit: 'Vue de dessus' }, { min: 35, max: 60, dit: 'Vue de biais' }, { min: 60, max: 95, dit: 'Vue de côté' }];
  const SANS_BOUSSOLE = [[0, 'Tourne doucement vers la droite', 'Vue de dessus, garde le plat au centre'], [15, 'Baisse un peu le téléphone', 'Continue de tourner autour du plat'], [30, 'Baisse encore, vue de côté', 'Fais un dernier tour']];
  const vibrer = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch { /* pas de vibreur */ } };
  const format = () => ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || '';

  const st = document.createElement('style');
  st.textContent = `.scan{position:fixed;inset:0;z-index:50;background:#000;color:#fff;font:400 16px/1.4 "Figtree",system-ui,sans-serif;text-align:center;overflow:hidden;touch-action:none;-webkit-user-select:none;user-select:none}
.scan video,.scan canvas{position:absolute;inset:0;width:100%;height:100%}.scan video{object-fit:cover}
.scan-haut,.scan-bas{position:absolute;left:0;right:0;text-shadow:0 1px 8px #000}
.scan-haut{top:calc(env(safe-area-inset-top) + 16px);padding:0 60px}.scan-bas{bottom:calc(env(safe-area-inset-bottom) + 28px)}
.scan-dit{font-size:24px;line-height:1.2;font-weight:700;min-height:2.4em;display:flex;align-items:center;justify-content:center;margin:0}
.scan-sous,.scan-pct{font-size:15px;color:#ddd;margin:4px 0 0}
.scan-fleche{position:absolute;top:50%;width:64px;height:64px;margin-top:-32px;opacity:0;transition:opacity .3s;filter:drop-shadow(0 2px 8px #000)}
.scan-fleche.on{opacity:1;animation:scan-va 1s infinite}@keyframes scan-va{50%{transform:translate(var(--dx,0),var(--dy,0))}}
.scan-fleche svg,.scan-fermer svg{display:block;width:100%;height:100%;stroke:currentColor;fill:none;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round;transform:rotate(var(--rot,0deg))}
.scan-film{width:78px;height:78px;border-radius:50%;border:5px solid #fff;background:#ff3b30;padding:0;margin-top:14px;cursor:pointer;transition:border-radius .2s,transform .2s}
.scan-film.on{border-radius:24px;transform:scale(.8)}
.scan-fermer{position:absolute;z-index:2;top:calc(env(safe-area-inset-top) + 12px);left:14px;width:44px;height:44px;padding:11px;border:0;border-radius:50%;background:rgba(0,0,0,.5);color:#fff;cursor:pointer}
@media (prefers-reduced-motion:reduce){.scan-fleche.on{animation:none}}`;
  document.head.append(st);

  async function filmer() {
    for (const C of [window.DeviceOrientationEvent, window.DeviceMotionEvent]) if (C && C.requestPermission) await C.requestPermission().catch(() => {});
    const flux = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } } });
    const o = document.createElement('div'); o.className = 'scan'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-label', 'Filmer le plat');
    o.innerHTML = '<video playsinline muted autoplay></video><canvas></canvas><div class="scan-fleche" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 12h15M13 6l6 6-6 6"/></svg></div><button type="button" class="scan-fermer" aria-label="Annuler"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button><div class="scan-haut"><p class="scan-dit" aria-live="polite"></p><p class="scan-sous"></p></div><div class="scan-bas"><p class="scan-pct"></p><button type="button" class="scan-film" aria-label="Enregistrer"></button></div>';
    document.body.append(o);
    const q = (s) => o.querySelector(s), anneaux = q('canvas'), fleche = q('.scan-fleche'), bouton = q('.scan-film');
    q('video').srcObject = flux;

    let vu = BANDES.map(() => new Array(SECT).fill(0)), depart = null, cap = null, angle = null, vitesse = 0, enr = null, morceaux = [], t0 = 0, boucle = 0, finir;
    const orienter = (e) => { if (e.alpha == null && e.webkitCompassHeading == null) return; cap = typeof e.webkitCompassHeading === 'number' ? e.webkitCompassHeading : 360 - e.alpha; angle = e.beta; };   // 0 : téléphone à plat, 90 : téléphone droit
    const bouger = (e) => { const r = e.rotationRate; if (r) vitesse = Math.hypot(r.alpha || 0, r.beta || 0, r.gamma || 0); };
    addEventListener('deviceorientation', orienter); addEventListener('devicemotion', bouger);
    const veille = navigator.wakeLock ? await navigator.wakeLock.request('screen').catch(() => null) : null;
    const boussole = () => cap != null && angle != null, bande = () => BANDES.findIndex((b) => angle >= b.min && angle < b.max), tourne = () => ((cap - depart) % 360 + 360) % 360, passe = () => (performance.now() - t0) / 1000;
    const faits = () => vu.map((l) => l.filter(Boolean).length / SECT), couvert = () => faits().reduce((a, b) => a + Math.min(1, b / ASSEZ), 0) / BANDES.length;

    function consigne() {
      if (!enr) return { dit: 'Vise le plat', sous: 'Garde l’assiette au centre du cercle' };
      if (!boussole()) { const e = SANS_BOUSSOLE.filter((x) => passe() >= x[0]).pop(); return { dit: e[1], sous: e[2], va: 'droite', fini: passe() > 45 }; }
      if (vitesse > 90) return { dit: 'Plus doucement', sous: 'Les images doivent rester nettes', alerte: true };
      const F = faits(), k = F.findIndex((v) => v < ASSEZ); if (k < 0) return { dit: 'C’est bon !', sous: '', fini: true };
      if (bande() !== k) { const baisser = angle < BANDES[k].min; return { dit: baisser ? (k === 2 ? 'Baisse le téléphone, vue de côté' : 'Baisse un peu le téléphone') : k ? 'Lève un peu le téléphone' : 'Lève le téléphone au-dessus du plat', sous: BANDES[k].dit, va: baisser ? 'bas' : 'haut' }; }
      const reste = Math.ceil((ASSEZ - F[k]) * SECT); return { dit: 'Tourne autour du plat vers la droite', sous: `${BANDES[k].dit}, encore ${reste} étape${reste > 1 ? 's' : ''}`, va: 'droite' };
    }
    function dessiner() {
      const d = devicePixelRatio || 1, w = anneaux.clientWidth, h = anneaux.clientHeight; if (anneaux.width !== Math.round(w * d)) { anneaux.width = Math.round(w * d); anneaux.height = Math.round(h * d); }
      const x = anneaux.getContext('2d'), cx = w / 2, cy = h / 2, R = Math.min(w, h) * 0.36; x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, w, h); x.lineCap = 'round';
      vu.forEach((l, b) => l.forEach((ok, i) => { const a = (i / SECT) * Math.PI * 2 - Math.PI / 2; x.beginPath(); x.arc(cx, cy, R + b * 16, a + 0.04, a + Math.PI * 2 / SECT - 0.04); x.strokeStyle = ok ? '#ffed00' : 'rgba(255,255,255,.28)'; x.lineWidth = 9; x.stroke(); }));
      if (enr && boussole() && depart != null) { const a = tourne() / 180 * Math.PI - Math.PI / 2, r = R + Math.max(0, bande()) * 16; x.beginPath(); x.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 11, 0, Math.PI * 2); x.fillStyle = '#fff'; x.fill(); }
      x.strokeStyle = 'rgba(255,255,255,.5)'; x.lineWidth = 2; x.beginPath(); x.arc(cx, cy, R - 22, 0, Math.PI * 2); x.stroke();
    }
    function image() {
      boucle = requestAnimationFrame(image);
      if (enr && boussole() && vitesse <= 90) { if (depart == null) depart = cap; const b = bande(), s = Math.floor(tourne() / (360 / SECT)); if (b >= 0 && !vu[b][s]) { vu[b][s] = 1; vibrer(8); } }
      if (enr && !boussole()) for (let i = 0; i < Math.min(SECT * 3, Math.floor(passe() / 45 * SECT * 3)); i++) vu[Math.floor(i / SECT)][i % SECT] = 1;
      const c = consigne(), dit = q('.scan-dit'); if (dit.textContent !== c.dit) dit.textContent = c.dit; dit.style.color = c.alerte ? '#ffb340' : c.fini ? '#ffed00' : '#fff'; q('.scan-sous').textContent = c.sous;
      fleche.classList.toggle('on', !!c.va); if (c.va) { const v = { droite: ['0deg', '10px', '0px'], haut: ['-90deg', '0px', '-10px'], bas: ['90deg', '0px', '10px'] }[c.va]; fleche.style.setProperty('--rot', v[0]); fleche.style.setProperty('--dx', v[1]); fleche.style.setProperty('--dy', v[2]); fleche.style.left = c.va === 'droite' ? 'calc(100% - 82px)' : 'calc(50% - 32px)'; }
      q('.scan-pct').textContent = enr ? `${Math.round(couvert() * 100)} % du plat filmé. Appuie pour arrêter` : 'Appuie pour commencer';
      dessiner(); if (enr && c.fini) arreter();
    }
    const arreter = () => { if (enr && enr.state !== 'inactive') enr.stop(); };
    bouton.onclick = () => {
      if (enr) return arreter();
      const m = format(); try { enr = new MediaRecorder(flux, m ? { mimeType: m, videoBitsPerSecond: 12e6 } : undefined); } catch { enr = new MediaRecorder(flux); }
      enr.ondataavailable = (e) => { if (e.data.size) morceaux.push(e.data); };
      enr.onstop = () => finir({ blob: new Blob(morceaux, { type: enr.mimeType || 'video/mp4' }), dur: passe(), couvert: couvert() });
      vu = BANDES.map(() => new Array(SECT).fill(0)); depart = null; t0 = performance.now(); enr.start(1000); bouton.classList.add('on'); bouton.setAttribute('aria-label', 'Arrêter'); vibrer(30);
    };
    q('.scan-fermer').onclick = () => { if (enr) { enr.onstop = null; arreter(); } finir(null); };
    image();
    const r = await new Promise((ok) => { finir = ok; });
    cancelAnimationFrame(boucle); removeEventListener('deviceorientation', orienter); removeEventListener('devicemotion', bouger); flux.getTracks().forEach((t) => t.stop()); if (veille) veille.release().catch(() => {}); o.remove();
    if (r) vibrer([60, 60, 120]);
    return r;
  }
  window.Scan = { filmer };
})();
