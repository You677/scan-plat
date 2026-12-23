// La scène de « Préparer une démo » : le plat (sa silhouette sombre, puis le vrai plat scanné) flotte devant un mur, et le nom du resto est posé sur ce mur en lettres épaisses.
// Une vraie lumière les éclaire : l'ombre du plat glisse sur les lettres quand il tourne ou quand on bouge.
//   const s = creer(hote, { prise, champ, entree, vue, large });  (lève une erreur si l'appareil n'a pas WebGL)
//     hote : reçoit le canvas ; prise : la zone qu'on touche ; champ : la saisie du nom, posée sur les lettres ; entree : le haut de page ; vue : la fenêtre du plat ouvert ; large : media query de l'écran d'ordinateur
//   s.nom(texte, allume)  (éteint : « Nom du resto » attend dans la couleur du mur)   s.curseur(position ou -1)   s.ombre()  (le plat pas encore filmé)   s.plat({ modele, zones })   s.pose(0 ou 1)   s.elan(force)   s.dormir(oui)   s.mesurer()
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { tracer } from './lettres.js?v=1';
import { platOmbre } from './plat-ombre.js?v=2';

const { clamp, lerp, damp } = THREE.MathUtils, CALME = matchMedia('(prefers-reduced-motion: reduce)'), RAD = Math.PI / 180, TOUCHE = matchMedia('(pointer:coarse)').matches;
const PX = 100, LOIN = 13, MUR = -1.5, FONTE = '700 100px "Oswald"', SERRE = -0.022, LIGNE = 1.04, NOM = 214, CAPITALE = 0.81;   // 1 unité = 100 pixels au niveau du plat
const doux = (t) => t * t * (3 - 2 * t), arrive = (t) => 1 - (1 - t) ** 4;

export function creer(hote, { prise, champ, entree, vue, large }) {
  const style = getComputedStyle(document.documentElement), teinte = (n) => style.getPropertyValue('--' + n).trim();      // les couleurs sont dans braise.css
  const rendu = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }), S = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, 1, 60);
  let finesse = Math.min(2, devicePixelRatio || 1); rendu.setPixelRatio(finesse); rendu.shadowMap.enabled = true; rendu.shadowMap.type = THREE.VSMShadowMap; rendu.toneMapping = THREE.NoToneMapping; hote.prepend(rendu.domElement);
  S.background = new THREE.Color(teinte('fond')); { const p = new THREE.PMREMGenerator(rendu); S.environment = p.fromScene(new RoomEnvironment(), 0.04).texture; p.dispose(); S.environmentIntensity = 0.3; }

  const cle = new THREE.SpotLight('#ffeedd', 4.1, 0, 0.42, 1, 0); cle.castShadow = true; cle.shadow.mapSize.set(1024, 1024); cle.shadow.radius = 9; cle.shadow.blurSamples = 14; cle.shadow.bias = -0.0006; cle.shadow.camera.near = 4; cle.shadow.camera.far = 30; S.add(cle, cle.target, new THREE.AmbientLight(teinte('ambiante'), 0.55));
  const braise = new THREE.PointLight(teinte('lueur'), 0.55, 0, 0); S.add(braise);      // la chaleur, d'en bas
  const mur = new THREE.Mesh(new THREE.PlaneGeometry(60, 90), new THREE.MeshLambertMaterial({ color: teinte('mur') })); mur.position.z = MUR; mur.receiveShadow = true; S.add(mur);
  const ETEINT = [teinte('vide'), teinte('vide-cote')], ALLUME = [teinte('lettre'), teinte('lettre-cote')], couleurs = (L) => L.map((c) => new THREE.Color(c)), eteint = couleurs(ETEINT), vif = couleurs(ALLUME);
  const FACE = new THREE.MeshLambertMaterial({ color: ETEINT[0] }), TRANCHE = new THREE.MeshLambertMaterial({ color: ETEINT[1] }), lettres = new THREE.Group(); S.add(lettres);
  const trait = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1, 0.2), new THREE.MeshBasicMaterial({ color: teinte('texte') })); trait.visible = false; lettres.add(trait);      // le curseur
  // le mur et les lettres d'abord, puis on oublie leur profondeur : vue par la tranche, une lettre peut sinon tracer un trait d'un pixel sur le plat, qui est toujours devant
  const fond = new THREE.Group(), oubli = new THREE.Group(), rien = new THREE.Mesh(new THREE.PlaneGeometry(0.01, 0.01), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); rien.frustumCulled = false; rien.onBeforeRender = () => rendu.clearDepth();
  fond.add(mur); oubli.add(rien); fond.renderOrder = lettres.renderOrder = -2; oubli.renderOrder = -1; S.add(fond, oubli);
  const ancre = new THREE.Group(), tour = new THREE.Group(); ancre.add(tour); S.add(ancre); tour.visible = false;

  let L = 1, H = 1, eveil = true, defile = 0, T = 0, avant = 0, naissance = 0;
  const E = { haut: 0, plat: 0, cx: 0, cy: 0, taille: 1, vy: 0 };   // la mise en page, en pixels
  const spin = { a: 0.5, v: 0 }, regard = { x: 0, y: 0, tx: 0, ty: 0 }; let poseVoulue = 0, pose = 0, texte = '', lignes = [], feu = 0, feuVoulu = 0, place = -1, frappe = 0;

  const colonne = () => (large.matches ? L - document.querySelector('.travail').offsetWidth : L);      // sur ordinateur, la place à gauche des étapes

  // ---- le nom, coupé en lignes puis chacune agrandie à la largeur ----
  const mesureur = document.createElement('canvas').getContext('2d'), largeur = (s) => { mesureur.font = FONTE; return mesureur.measureText(s).width / 100 + SERRE * s.length; };
  function couper(t) {
    const R = []; for (const m of t.toLocaleUpperCase('fr').split(/\s+/)) { const d = R[R.length - 1]; if (d && (d.length + m.length < 8 || /^(LA|LE|LES|CHEZ|AU|AUX|DU|DE|DES|UN|UNE|À|TON|TA|O)$/.test(d))) R[R.length - 1] = d + ' ' + m; else R.push(m); }
    if (R.length === 1 && /\s/.test(R[0])) { const i = R[0].lastIndexOf(' '); R.splice(0, 1, R[0].slice(0, i), R[0].slice(i + 1)); }      // un nom court prend deux lignes, en plus grand
    return R.slice(0, 3);
  }
  const signes = () => lettres.children.filter((o) => o !== trait);
  let police = false;      // on attend la police : pas de lettres d'une autre forme pendant une seconde
  function ecrire() {
    if (!police) return;
    const vieux = signes().map((o) => o.userData), k = (LOIN - MUR) / LOIN, Z = colonne(), libre = (Z - (large.matches ? Z * 0.18 : 32)) / PX * k; lettres.clear(); lettres.add(trait); lignes = couper(texte); let y = 0, n = 0;
    const limite = (large.matches ? Math.min(2.4, H / PX * (lignes.length > 2 ? 0.145 : 0.2)) : lignes.length > 2 ? 1.1 : 1.62) * k;
    // au téléphone, le nom tient toujours dans la même hauteur : la page ne bouge pas pendant qu'on l'écrit
    const tailles = lignes.map((l) => Math.min(limite, libre / largeur(l))), total = tailles.reduce((a, t) => a + t * LIGNE, 0), serre = large.matches ? 1 : Math.min(1, NOM / PX * k / total);
    for (const [j, l] of lignes.entries()) {
      const w = largeur(l), t = tailles[j] * serre, avantX = (i) => largeur(l.slice(0, i)); y -= t * CAPITALE;
      [...l].forEach((c, i) => { const g = tracer(c, FONTE); const u = { c, t0: vieux[n] && vieux[n].c === c ? vieux[n].t0 : T + (vieux.length ? 0 : 0.25 + n * 0.055) }; n++; const o = new THREE.Mesh(g || new THREE.BufferGeometry(), [FACE, TRANCHE]); o.userData = { ...u, t }; o.position.set((avantX(i) - w / 2) * t, y, 0); o.castShadow = o.receiveShadow = true; lettres.add(o); });
      y -= t * (LIGNE - CAPITALE);
    }
    E.nom = (-y) / k * PX; poserTrait(); mesurer();
  }

  // le curseur se met devant la lettre où l'on écrit ; les espaces ne comptent pas, le nom étant coupé en lignes
  function poserTrait() {
    const L = signes().filter((o) => o.userData.c !== ' '), i = place < 0 ? 0 : feuVoulu ? champ.value.slice(0, place).replace(/\s/g, '').length : 0, o = L[Math.min(i, L.length - 1)]; frappe = T; if (!o) return;
    const { t, c } = o.userData; trait.scale.set(1, t * CAPITALE * 1.04, 1); trait.position.set(o.position.x + (i >= L.length ? (largeur(c) + 0.03) * t : -0.01 * t), o.position.y + t * CAPITALE * 0.5, 0.2);
  }

  // ---- la mise en page : où sont le nom et le plat, d'après la page ----
  function mesurer() {
    const r = hote.getBoundingClientRect(); L = r.width || 1; H = r.height || 1; cam.aspect = L / H; cam.fov = 2 * Math.atan(H / PX / 2 / LOIN) / RAD; cam.updateProjectionMatrix(); rendu.setSize(L, H); defile = large.matches ? 0 : scrollY;
    const h = E.nom || NOM, Z = E.zone = colonne(); E.taille = large.matches ? Math.min(Z * 0.6, H * 0.62, Math.max(H * 0.4, (H - 104 - h) / 0.72)) : Math.min(L * 0.93, 410); const pris = E.taille * 0.76;
    const libre = large.matches ? 0 : NOM - h; E.haut = large.matches ? Math.max(84, (H - h - pris * 0.86) / 2 - 10) : 74 + libre; E.cy = E.haut + h + pris * (large.matches ? 0.31 : 0.31); E.cx = Z * (large.matches ? 0.56 : 0.5);
    if (!large.matches) { entree.style.height = Math.round(E.cy + pris * 0.5 + 84) + 'px'; const v = vue.getBoundingClientRect(); E.vy = v.height ? v.top + scrollY + v.height * 0.56 : Infinity;      // pas encore d'étape « plat » : il reste devant le nom
      } else { entree.style.height = ''; E.vy = E.cy; }
    champ.style.top = E.haut + 'px'; champ.style.height = Math.max(60, h - pris * 0.16) + 'px';
  }
  const versY = (py) => (H / 2 - py) / PX;      // un point de la page, quand elle est tout en haut

  // ---- le plat ----
  // les photos du plat portent déjà leur vraie lumière : on les montre telles quelles, avec juste un peu de modelé pour sentir le relief
  function eclairer(o) { const m = o.material; o.castShadow = true; Object.assign(m, { emissiveMap: m.map, emissiveIntensity: 1.02, roughness: 1, roughnessMap: null, metalnessMap: null, envMap: S.environment, envMapIntensity: 0.06 }); m.emissive.set('#ffffff'); m.color.set('#6c6862'); m.needsUpdate = true; }
  let V = null, numero = 0, penche = 50, vrai = false;
  async function plat({ modele, zones }) {
    const n = ++numero, g = (await new GLTFLoader().loadAsync(modele)).scene; if (n !== numero) return; if (V) { V.detruire(); V = null; } tour.clear(); penche = 50; vrai = true;
    const b = new THREE.Box3().setFromObject(g), c = b.getCenter(new THREE.Vector3()), d = b.getSize(new THREE.Vector3()), boite = new THREE.Group(); boite.scale.setScalar(1 / Math.hypot(d.x, d.z) * 1.12); g.position.set(-c.x, -c.y, -c.z); g.traverse((o) => { if (o.isMesh) eclairer(o); }); boite.add(g); tour.add(boite); tour.visible = true; naissance = T; spin.v = CALME.matches ? 0 : 7.5;
    if (zones && zones.length && window.Ingredients) { const v = window.Ingredients.dansScene(THREE, { objet: g, camera: cam, boite: hote }, zones, { marges: { haut: 60, bas: 40, cote: 14 } }); if (v) { await v.preparer(); if (n === numero) V = v; else v.detruire(); } }
  }

  function ombre() { numero++; if (V) { V.detruire(); V = null; } tour.clear(); const o = platOmbre(teinte('reflet')); o.scale.setScalar(large.matches ? 0.92 : 0.79); tour.add(o); penche = 27; vrai = false; tour.visible = true; naissance = T; spin.v = CALME.matches ? 0 : 5; }

  // ---- la main, la souris ----
  let doigt = null; prise.style.touchAction = 'pan-y';
  prise.addEventListener('pointerdown', (e) => { doigt = { x: e.clientX, y: e.clientY, d: 0 }; prise.setPointerCapture(e.pointerId); });
  prise.addEventListener('pointermove', (e) => { if (!doigt) return; const dx = e.clientX - doigt.x; doigt.d += Math.abs(dx); doigt.x = e.clientX; spin.a += dx * 0.011; spin.v = dx * 0.011 * 60 * 0.6; });
  const lacher = () => { if (doigt && doigt.d < 6) spin.v += 6; doigt = null; }; prise.addEventListener('pointerup', lacher); prise.addEventListener('pointercancel', () => { doigt = null; });
  addEventListener('pointermove', (e) => { regard.tx = clamp(e.clientX / innerWidth * 2 - 1, -1, 1); regard.ty = clamp(e.clientY / innerHeight * 2 - 1, -1, 1); }, { passive: true });

  // ---- chaque image ----
  let lent = 0; const oeil = new THREE.Vector3();
  function image(ms) {
    const dt = Math.min(0.05, (ms - avant) / 1000 || 0.016); avant = ms; T += dt; const flotte = CALME.matches ? 0 : 1;
    regard.x = damp(regard.x, TOUCHE ? Math.sin(T * 0.45) * 0.55 * flotte : regard.tx, 3.2, dt); regard.y = damp(regard.y, TOUCHE ? Math.cos(T * 0.33) * 0.3 * flotte : regard.ty, 3.2, dt);
    if (!large.matches) defile = scrollY; const y0 = -defile / PX;
    if (!large.matches) poseVoulue = scrollY + H * 0.5 > (E.cy + E.vy) / 2 ? 1 : 0; pose = damp(pose, vrai ? poseVoulue : 0, 4.2, dt); const p = doux(clamp(pose, 0, 1));
    // la caméra suit la page, et penche un peu avec le regard : les lettres montrent leur épaisseur
    cam.position.set(regard.x * 0.85, y0 - regard.y * 0.5 + 0.2, LOIN); oeil.set(0, y0, MUR * 0.4); cam.lookAt(oeil); cam.updateMatrixWorld();
    const k = (LOIN - MUR) / LOIN; const cote = (E.zone - L) / 2 / PX; lettres.position.set(cote * k, (versY(E.haut) + (large.matches ? p * p * H / PX * 0.9 : 0)) * k, MUR);
    feu = CALME.matches ? feuVoulu : damp(feu, feuVoulu, 5, dt); FACE.color.lerpColors(eteint[0], vif[0], feu); TRANCHE.color.lerpColors(eteint[1], vif[1], feu); trait.visible = place >= 0 && (CALME.matches || (T - frappe) % 1.06 < 0.62); champ.style.pointerEvents = p > 0.5 ? 'none' : '';
    for (const o of signes()) { const a = arrive(clamp((T - o.userData.t0) / 0.7, 0, 1)); o.visible = a > 0; o.scale.set(o.userData.t, o.userData.t, Math.max(0.001, o.userData.t * 2.1 * a)); }
    const py = large.matches ? E.cy : scrollY + H * 0.5 > (E.cy + E.vy) / 2 ? E.vy : E.cy, n = CALME.matches ? 1 : arrive(clamp((T - naissance) / 1.5, 0, 1)), bouge = Math.sin(T * 0.9) * 0.045 * flotte;
    ancre.position.set((lerp(E.cx, E.zone / 2, p * 0.6) - L / 2) / PX, versY(py) + bouge + (1 - n) * 2.6 - (large.matches ? p * (E.cy - H * 0.54) / PX * -1 : 0), 0.35 + (1 - n) * 6.5); ancre.scale.setScalar(E.taille / PX * (1 - 0.14 * p)); ancre.rotation.set((lerp(penche, 38, p) + (1 - n) * 40 + regard.y * 5) * RAD, 0, (lerp(-9, 0, p) - regard.x * 5) * RAD);
    // il tourne seul, doucement ; quand il s'ouvre, il ralentit pour qu'on lise les noms
    if (!doigt) { spin.v = damp(spin.v, V && V.ouvert ? 0 : 0.32 * flotte, 1.6, dt); spin.a += spin.v * dt; } tour.rotation.y = spin.a;
    const cy = cam.position.y; cle.position.set(cote - 3.4 + regard.x * 3.6, cy + 5.2 - regard.y * 2, 9.5); cle.target.position.set(cote + 0.3, cy - (large.matches ? 0.9 : 0.1), MUR); braise.position.set(2.6, cy - 4.4, 2.4);
    if (V) { const ouvrir = p > 0.75 && visible(vue); if (ouvrir && !V.ouvert && !V.voulu) { V.voulu = true; V.ouvrir(); } else if (!ouvrir && V.voulu) { V.voulu = false; V.fermer(); } if (V.ouvert || V.bouge) { S.updateMatrixWorld(true); V.image(); } }
    rendu.render(S, cam);
    if (T > 3) { lent = dt > 0.03 ? lent + 1 : Math.max(0, lent - 0.5); if (lent > 40 && finesse > 1) { finesse = Math.max(1, finesse - 0.5); rendu.setPixelRatio(finesse); lent = 0; } }      // téléphone lent : un peu moins fin, toujours fluide
  }
  const visible = (e) => { if (large.matches) return true; const r = e.getBoundingClientRect(); return r.bottom > H * 0.52 && r.top < H * 0.6; }, vus = () => large.matches || [entree, vue].some((e) => { const r = e.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; });
  rendu.setAnimationLoop((ms) => { if (!eveil || document.hidden || !vus()) { avant = ms; return; } image(ms); });

  new ResizeObserver(() => { mesurer(); ecrire(); }).observe(hote); document.fonts.load('700 100px "Oswald"').catch(() => {}).then(() => { police = true; ecrire(); });
  return { nom(t, allume) { feuVoulu = allume ? 1 : 0; if (t === texte) return; const deja = !!texte; texte = t; ecrire(); if (deja && !CALME.matches) spin.v += 1.3; }, curseur(i) { place = i; poserTrait(); }, plat, ombre, pose(v) { poseVoulue = v; }, elan(f) { if (!CALME.matches) spin.v += f; }, dormir(oui) { eveil = !oui; }, mesurer };
}
