// La devanture de « Préparer une démo » : un resto, la nuit, dans une rue mouillée. Elle prend le nom, les couleurs, la carte et le plat du resto au fur et à mesure.
// const v = creer(hote, { mesure }) ;
//   v.maj({ nom, police, gras, couleur, laque, carte, plat, qr })   laque : la couleur de la devanture ; carte, qr : toiles (peindreCarte, peindreQr) ou null ;
//                                                                 plat : { modele, leger } des GLB, { tour, n, colonnes } les photos du film en attendant la 3D, ou null
//   v.photo(toile)   une photo du film passe dans la vitrine      v.avancer(0 à 1)   l'anneau de lumière autour du socle
//   v.viser('rue' | 'haute' | 'nom' | 'carte' | 'plat' | 'qr')              v.hauteur()        à appeler quand la hauteur visible, donnée par mesure(hauteur), change
//   v.dormir(oui)
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { tracer } from './lettres.js?v=1';
import { Sol, Verre, Pluie, Pellicule, laquer } from './nuit.js?v=1';

const CALME = matchMedia('(prefers-reduced-motion: reduce)'), { clamp: borne, lerp } = THREE.MathUtils, doux = (t) => t * t * (3 - 2 * t);
const POLICE = '"Bricolage"', TIEDE = '#ffd9a0', LAQUE = '#23415c';
// la devanture, en mètres : la rue est devant (z > 0), la salle derrière
const L2 = 1, BAIE = { x: 0.66, bas: 0.6, haut: 1.54 }, BANDEAU = { bas: 1.63, haut: 2.03 }, SOCLE = BAIE.bas + 0.13, R_SOCLE = 0.3, R_PLAT = 0.39, FOND = -0.57, PENCHE = 0.36;
// un tube qui s'allume : il hésite, puis il tient
const HESITE = [[0, 0], [0.08, 0.9], [0.16, 0.08], [0.3, 0.05], [0.36, 1], [0.44, 0.25], [0.56, 0.9], [1, 1]];
const allumage = (t) => { if (t <= 0) return 0; if (t >= 1) return 1; const i = HESITE.findIndex((p) => p[0] >= t), [a, b] = [HESITE[i - 1] || HESITE[0], HESITE[i]]; return a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0] || 1); };
const toile = (l, h) => { const c = document.createElement('canvas'); c.width = l; c.height = h; return c; };
const hasard = (g) => () => { g = (g * 16807) % 2147483647; return g / 2147483647; };

export function creer(hote, { mesure = (h) => h } = {}) {
  const rendu = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' }), S = new THREE.Scene(), cam = new THREE.PerspectiveCamera(26, 1, 0.1, 20);
  rendu.setPixelRatio(Math.min(2, devicePixelRatio || 1)); rendu.shadowMap.enabled = true; rendu.localClippingEnabled = true; rendu.setClearColor('#04060b'); hote.prepend(rendu.domElement);
  const lisse = Math.min(8, rendu.capabilities.getMaxAnisotropy()), texture = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = lisse; return t; };
  const film = new Pellicule(), sol = new Sol(), verre = new Verre(BAIE), pluie = new Pluie(); S.add(sol.objet, verre.objet, pluie.objet);

  // ---- la rue, vue dans la laque et le laiton : le ciel froid, une fenêtre en face, un réverbère ----
  { const E = new THREE.Scene(), panneau = (c, k, x, y, z, l, h) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(l, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); E.add(m); };
    E.background = new THREE.Color('#05080f'); panneau('#6f9bff', 1.3, 0, 5, 3, 9, 1.6); panneau('#ffc98a', 9, -3, 2.6, 3.6, 0.5, 0.9); panneau('#8fb4ff', 3.4, 3.6, 1.6, 3, 0.5, 3.4); panneau('#ffb870', 5, 1, 4, 1, 1.4, 0.5);
    const p = new THREE.PMREMGenerator(rendu); S.environment = p.fromScene(E, 0.02).texture; p.dispose(); }

  // ---- les matières ----
  const std = (o) => new THREE.MeshStandardMaterial(o), laque = laquer(std({ roughness: 0.3, metalness: 0 }), LAQUE), laiton = std({ color: '#d8a24e', metalness: 1, roughness: 0.26 }), noir = std({ color: '#0b0c0f', roughness: 0.45 }), acier = std({ color: '#8b929c', metalness: 0.85, roughness: 0.42, side: THREE.DoubleSide, clippingPlanes: [new THREE.Plane(new THREE.Vector3(0, -1, 0), BAIE.haut)] });
  const marbre = std({ map: texture(peindreMarbre()), roughness: 0.16 }), velours = std({ color: '#5b1420', roughness: 0.92, side: THREE.DoubleSide }), pierre = std({ map: texture(peindrePierre()), roughness: 0.9 });
  pierre.bumpMap = pierre.map; pierre.bumpScale = 3; for (const m of [pierre]) { m.map.wrapS = m.map.wrapT = THREE.RepeatWrapping; }

  // ---- le bâti : tout ce qui a la même matière ne fait qu'un objet ----
  const tas = new Map(), poser = (g, m, x = 0, y = 0, z = 0, rx = 0) => { if (g.index) g = g.toNonIndexed(); if (rx) g.rotateX(rx); g.translate(x, y, z); if (!tas.has(m)) tas.set(m, []); tas.get(m).push(g); };
  const pave = (m, x0, x1, y0, y1, z0, z1) => poser(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), m, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  const rect = (T, l, h) => { T.moveTo(-l / 2, -h / 2); T.lineTo(l / 2, -h / 2); T.lineTo(l / 2, h / 2); T.lineTo(-l / 2, h / 2); T.closePath(); return T; };
  // un cadre mouluré : l'arête attrape la lumière
  const cadre = (m, x, y, z, l, h, e, prof = 0.012, b = 0.007) => { const s = rect(new THREE.Shape(), l, h); s.holes.push(rect(new THREE.Path(), l - 2 * e, h - 2 * e)); poser(new THREE.ExtrudeGeometry(s, { depth: prof, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 3 }), m, x, y, z); };
  const panneau = (x, y, l, h, z) => { cadre(laque, x, y, z, l, h, 0.022); cadre(laque, x, y, z - 0.004, l - 0.06, h - 0.06, 0.008, 0.006, 0.004); };
  {
    const { x: bx, bas, haut } = BAIE;
    // le mur de l'immeuble, en pierre de taille
    const mur = new THREE.PlaneGeometry(8, 3.4); { const u = mur.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 6, u.getY(i) * 2.2); } poser(mur, pierre, 0, 2.05 + 1.7, -0.03);
    for (const s of [-1, 1]) { const g = new THREE.PlaneGeometry(3, 2.05), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 2.25, u.getY(i) * 1.33); poser(g, pierre, s * (L2 + 1.5), 1.025, -0.03); }
    // soubassement, pilastres, bandeau, corniche
    pave(noir, -L2 - 0.02, L2 + 0.02, 0, 0.09, -0.05, 0.075); pave(laque, -L2, L2, 0.09, bas - 0.05, -0.05, 0.03); pave(laque, -L2 - 0.005, L2 + 0.005, 0.09, 0.115, -0.02, 0.055);
    for (const s of [-1, 0, 1]) panneau(s * 0.445, 0.33, 0.42, 0.3, 0.03);
    for (const s of [-1, 1]) { const a = s < 0 ? -L2 : bx + 0.05, b = a + L2 - bx - 0.05, c = (a + b) / 2; pave(laque, a, b, 0.115, BANDEAU.bas, -0.05, 0.055); panneau(c, 0.42, 0.21, 0.48, 0.055); panneau(c, 1.13, 0.225, 0.8, 0.055); pave(laque, a - 0.012, b + 0.012, BANDEAU.bas - 0.05, BANDEAU.bas - 0.02, -0.02, 0.075); }
    pave(laque, -bx - 0.06, bx + 0.06, bas - 0.05, bas, -0.05, 0.1); pave(laiton, -bx - 0.06, bx + 0.06, bas - 0.004, bas + 0.004, 0.02, 0.103);
    pave(laque, -bx - 0.06, bx + 0.06, haut, BANDEAU.bas, -0.05, 0.05);
    for (const s of [-1, 1]) pave(laque, s < 0 ? -bx - 0.05 : bx, s < 0 ? -bx : bx + 0.05, bas, haut, -0.05, 0.045);
    cadre(laque, 0, (bas + haut) / 2, 0.045, 2 * bx + 0.07, haut - bas + 0.07, 0.036, 0.01); cadre(laiton, 0, (bas + haut) / 2, 0.012, 2 * bx + 0.002, haut - bas + 0.002, 0.008, 0.01, 0.003);
    pave(laque, -L2, L2, BANDEAU.bas, BANDEAU.haut, -0.05, 0.06); cadre(laque, 0, (BANDEAU.bas + BANDEAU.haut) / 2, 0.06, 2 * L2 - 0.05, BANDEAU.haut - BANDEAU.bas - 0.04, 0.02, 0.01);
    [[0, 0.03, 0.075], [0.03, 0.05, 0.1], [0.05, 0.085, 0.145], [0.085, 0.1, 0.165]].forEach(([a, b, z]) => pave(laque, -L2 - z * 0.3, L2 + z * 0.3, BANDEAU.haut + a, BANDEAU.haut + b, -0.05, z));
    // l'intérieur de la vitrine : la tablette, les joues, le socle de marbre
    pave(noir, -bx - 0.04, bx + 0.04, bas - 0.04, bas - 0.002, FOND - 0.24, 0); for (const s of [-1, 1]) pave(noir, s < 0 ? -bx - 0.05 : bx + 0.001, s < 0 ? -bx - 0.001 : bx + 0.05, bas, haut + 0.1, FOND - 0.24, -0.04); pave(noir, -bx, bx, haut + 0.001, haut + 0.05, FOND - 0.24, 0);
    const tour = (P, m, y) => poser(new THREE.LatheGeometry(P.map(([r, h]) => new THREE.Vector2(r, h)), 96), m, 0, y, FOND + 0.02), R = R_SOCLE, h = SOCLE - bas;
    tour([[R + 0.03, 0], [R + 0.03, 0.018], [R + 0.022, 0.026]], laiton, bas); tour([[R + 0.012, 0.02], [R + 0.012, h - 0.03]], marbre, bas); tour([[R + 0.018, h - 0.034], [R + 0.024, h - 0.03], [R + 0.024, h - 0.018], [R + 0.018, h - 0.014]], laiton, bas); tour([[R + 0.014, h - 0.016], [R + 0.012, h - 0.004], [R + 0.006, h], [0, h]], marbre, bas);
    // les cols de cygne au-dessus de l'enseigne
    for (const x of LAMPES) { const c = new THREE.CatmullRomCurve3([[0, 2.13, 0.02], [0, 2.27, 0.05], [0, 2.335, 0.17], [0, 2.3, 0.28], [0, 2.255, 0.3]].map((p) => new THREE.Vector3(...p))); poser(new THREE.TubeGeometry(c, 28, 0.0065, 8), laiton, x); poser(new THREE.LatheGeometry([[0.008, 0.052], [0.014, 0.04], [0.03, 0.028], [0.052, 0.006], [0.058, -0.012]].map(([r, y]) => new THREE.Vector2(r, y)), 32), laiton, x, 2.235, 0.3); poser(new THREE.CylinderGeometry(0.02, 0.02, 0.01, 20), laiton, x, 2.13, 0.03); }
    // les rideaux de velours
    for (const s of [-1, 1]) { const g = new THREE.PlaneGeometry(0.2, haut - bas + 0.04, 60, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const u = p.getX(i) / 0.2 + 0.5, bord = p.getY(i) < 0 ? 1.12 : 0.86; p.setX(i, s * -0.1 + s * (u - 0.5) * 0.2 * bord + s * 0.1); p.setZ(i, Math.sin(u * 34) * 0.016 + Math.sin(u * 13 + s) * 0.008); } g.computeVertexNormals(); poser(g, velours, s * 0.565, (bas + haut) / 2, FOND + 0.3); }
    pave(laiton, -bx, bx, haut - 0.035, haut - 0.024, FOND + 0.295, FOND + 0.306);
  }
  for (const [m, L] of tas) { const o = new THREE.Mesh(mergeGeometries(L), m); o.receiveShadow = m !== pierre; o.castShadow = m !== pierre && m !== noir; S.add(o); }

  // ---- la salle, floue derrière la vitrine ----
  const salle = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 2.3), new THREE.MeshBasicMaterial({ map: texture(peindreSalle()) })); salle.position.set(0, 1.18, -2.3); S.add(salle);

  // ---- la suspension au-dessus du plat ----
  const ampoule = new THREE.MeshBasicMaterial(), suspension = new THREE.Group();
  { const P = [[0.012, 0.075], [0.02, 0.06], [0.05, 0.048], [0.09, 0.02], [0.105, -0.012]].map(([r, y]) => new THREE.Vector2(r, y)); suspension.add(new THREE.Mesh(new THREE.LatheGeometry(P, 64), laiton), new THREE.Mesh(new THREE.LatheGeometry(P.map((p) => new THREE.Vector2(p.x - 0.003, p.y - 0.002)), 48), new THREE.MeshBasicMaterial({ side: THREE.BackSide })), new THREE.Mesh(new THREE.SphereGeometry(0.022, 20, 14), ampoule), new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 0.3, 6), noir)); suspension.children[3].position.y = 0.22; suspension.position.set(0, 1.435, FOND + 0.02); S.add(suspension); }
  const creux = suspension.children[1].material, globes = new THREE.InstancedMesh(new THREE.SphereGeometry(0.017, 16, 12), new THREE.MeshBasicMaterial(), LAMPES.length); LAMPES.forEach((x, i) => globes.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 2.225, 0.3))); S.add(globes);

  // ---- les lumières ----
  const spot = new THREE.SpotLight('#fff0da', 0, 3, 0.62, 0.7, 2); spot.position.set(0.1, 1.66, FOND + 0.3); spot.target.position.set(0, SOCLE, FOND + 0.02); spot.castShadow = true; spot.shadow.mapSize.set(1024, 1024); spot.shadow.camera.near = 0.3; spot.shadow.camera.far = 1.4; spot.shadow.radius = 5; spot.shadow.bias = -0.0006; spot.shadow.normalBias = 0.005; S.add(spot, spot.target);
  const douche = new THREE.SpotLight('#ffd2a0', 0, 5, 1.05, 1, 1.4); douche.position.set(0, 2.62, 0.95); douche.target.position.set(0, 1.0, 0); douche.castShadow = true; douche.shadow.mapSize.set(1024, 1024); douche.shadow.camera.near = 0.2; douche.shadow.camera.far = 4; douche.shadow.radius = 6; douche.shadow.bias = -0.001; douche.shadow.normalBias = 0.01; douche.shadow.autoUpdate = false; douche.shadow.needsUpdate = true; S.add(douche, douche.target);
  const lune = new THREE.DirectionalLight('#86a8ff', 0.6); lune.position.set(-1.6, 2.4, 3); S.add(lune);
  const neon = new THREE.PointLight(TIEDE, 0, 3, 1.6); neon.position.set(0, 1.62, 0.9); S.add(neon);
  const phares = new THREE.PointLight('#e6edff', 0, 7, 1.4); S.add(phares);

  // ---- le rideau de fer ----
  const rideau = (() => { const h = BAIE.haut - BAIE.bas, n = 26, P = []; for (let i = 0; i <= n * 6; i++) { const t = i / (n * 6), f = (t * n) % 1; P.push(new THREE.Vector2(t * h, 0.011 * Math.sin(f * Math.PI) ** 0.7)); }
    const g = new THREE.PlaneGeometry(2 * BAIE.x, h, 1, n * 6), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, P[Math.round((p.getY(i) / h + 0.5) * n * 6)].y); g.computeVertexNormals();
    const o = new THREE.Group(), barre = new THREE.Mesh(new THREE.BoxGeometry(2 * BAIE.x, 0.03, 0.026), acier); barre.position.y = -h / 2 + 0.015; o.add(new THREE.Mesh(g, acier), barre); o.position.set(0, (BAIE.bas + BAIE.haut) / 2, 0.016); o.userData.h = h; S.add(o); return o; })();
  let leve = 0, leveVa = 0;

  // ---- l'enseigne : des lettres découpées, en volume, éclairées de face ----
  const enseigne = new THREE.Group(), TRANCHE = std({ color: '#2b2620', metalness: 0.7, roughness: 0.38 }), LARGE = 1.72, HAUT = 0.29; enseigne.position.set(0, (BANDEAU.bas + BANDEAU.haut) / 2, 0.066); S.add(enseigne);
  const cHalo = toile(512, 128), Th = texture(cHalo), halo = new THREE.Mesh(new THREE.PlaneGeometry(2 * L2 * 1.05, 2 * L2 * 1.05 / 4), new THREE.MeshBasicMaterial({ map: Th, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); halo.position.set(0, enseigne.position.y, 0.0615); halo.renderOrder = 1; S.add(halo);
  let mots = { nom: '', police: POLICE, gras: 800, couleur: TIEDE }, lettres = [], allumees = 0; const cLum = new THREE.Color(), cCoeur = new THREE.Color(), ETEINTE = new THREE.Color('#8f959b');
  // une ligne si elle tient, sinon deux lignes équilibrées ; les lettres déjà allumées le restent
  function composer(neuf) {
    const x = cHalo.getContext('2d'), texte = mots.nom || 'Son nom ici', fonte = `${mots.gras} 100px ${mots.police},"Figtree",sans-serif`, large = (l) => { x.font = fonte; return x.measureText(l).width / 100; }, M = texte.split(/\s+/); let L = [texte], t = Math.min(0.3, LARGE / large(texte));
    if (t < 0.17 && M.length > 1) { let mieux = 1e9; for (let i = 1; i < M.length; i++) { const D = [M.slice(0, i).join(' '), M.slice(i).join(' ')], m = Math.max(...D.map(large)); if (m < mieux) { mieux = m; L = D; } } t = Math.min(HAUT / 2, LARGE / mieux); }
    const vieilles = neuf ? [] : lettres.map((l) => l.c), T = performance.now(), avant = lettres; let n = 0, suite = true, retard = 0; lettres = [];
    x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, cHalo.width, cHalo.height); const k = cHalo.width / (2 * L2 * 1.05); x.setTransform(k / 100, 0, 0, k / 100, cHalo.width / 2, cHalo.height / 2); cLum.set(mots.couleur); x.fillStyle = x.shadowColor = '#' + cLum.getHexString();
    const haut = (() => { const m = x.measureText('Aé'); return (m.actualBoundingBoxAscent || 72) / 100; })();
    L.forEach((l, i) => { const w = large(l) * t, y = (L.length > 1 ? (0.5 - i) * t * 0.98 : 0) - haut * t * 0.46; x.save(); x.scale(t, t); x.font = fonte; for (const b of [6, 14, 26]) { x.shadowBlur = b; x.globalAlpha = 0.4; x.fillText(l, -w / 2 / t * 100, -y / t * 100); } x.restore();
      [...l].forEach((c, j) => { suite = suite && vieilles[n] === c; const g = tracer(c, fonte), o = { c, t0: suite ? (avant[n] || {}).t0 || 0 : T + 75 * retard++, face: suite && avant[n] ? avant[n].face : new THREE.MeshBasicMaterial() }; if (g) { o.objet = new THREE.Mesh(g, [o.face, TRANCHE]); o.objet.scale.set(t, t, Math.min(0.2, t)); o.objet.position.set(-w / 2 + large([...l].slice(0, j).join('')) * t, y, 0); } lettres.push(o); n++; }); });
    enseigne.clear(); enseigne.add(...lettres.map((l) => l.objet).filter(Boolean)); Th.needsUpdate = true; neon.color.copy(cLum).lerp(new THREE.Color('#ffd0a0'), 0.25); sol.neon(cLum); cCoeur.copy(cLum).lerp(new THREE.Color('#fff'), 0.22); eclairer(T); reveiller();
  }
  function eclairer(T) {
    let somme = 0; for (const l of lettres) { const k = !mots.nom ? 0 : l.t0 ? allumage((T - l.t0) / 640) : 1; if (l.t0 && T - l.t0 > 640) l.t0 = 0; somme += k; l.face.color.copy(ETEINTE).multiplyScalar(0.35 + 0.25 * lum).lerp(cCoeur, k).multiplyScalar(1 + 0.55 * k); }
    allumees = lettres.length ? somme / lettres.length : 0; halo.material.opacity = allumees * 0.5;
  }

  // ---- de chaque côté de la vitrine, un porte-menu en laiton : sa carte à gauche, son QR code à droite ----
  function porteMenu(x, y, l, h) {
    const g = new THREE.Group(), dos = new THREE.Mesh(new THREE.BoxGeometry(l + 0.028, h + 0.028, 0.03), noir), s = rect(new THREE.Shape(), l + 0.034, h + 0.034); s.holes.push(rect(new THREE.Path(), l + 0.004, h + 0.004)); const tour = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelThickness: 0.004, bevelSize: 0.004, bevelOffset: -0.004, bevelSegments: 3 }), laiton); tour.position.z = 0.012;
    const m = new THREE.MeshBasicMaterial({ color: '#1a1712' }), feuille = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m); feuille.position.z = 0.0165; feuille.scale.set(l, h, 1); g.add(dos, tour, feuille); g.position.set(x, y, 0.082); S.add(g);
    return { l, h, m, feuille, k: 0, va: 0, t0: 0, fort: 1, mettre(c, fort) { if (m.map) m.map.dispose(); m.map = texture(c); m.needsUpdate = true; const r = c.width / c.height, a = Math.min(l, h * r); feuille.scale.set(a, a / r, 1); this.fort = fort; this.t0 = performance.now() + 500; this.va = 1; }, eteindre() { this.va = 0; }, pas(T) { const k = this.va ? allumage((T - this.t0) / 700) : 0; this.k = k; m.color.setScalar(this.va ? 0.04 + this.fort * k : 0.02); } };
  }
  const cx = (BAIE.x + 0.05 + L2) / 2, menu = porteMenu(-cx, 1.17, 0.185, 0.27), qr = porteMenu(cx, 1.17, 0.185, 0.185);

  // ---- le plat ----
  const chargeur = new GLTFLoader(), penche = new THREE.Group(), assiette = new THREE.Group(); penche.position.set(0, SOCLE + 0.13, FOND + 0.02); penche.rotation.x = PENCHE; penche.add(assiette); S.add(penche);
  const pied = new THREE.Mesh(new THREE.LatheGeometry([[0.085, 0], [0.05, 0.012], [0.03, 0.03], [0.026, 0.09], [0.06, 0.115]].map(([r, y]) => new THREE.Vector2(r, y)), 64), laiton); pied.position.set(0, SOCLE, FOND + 0.02); S.add(pied);
  // en attendant la 3D, un écran debout sur le socle passe les photos du film
  const cadreFilm = toile(480, 600), Tp = texture(cadreFilm), ecran = new THREE.Group(), dalle = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.5), new THREE.MeshBasicMaterial({ map: Tp })); ecran.visible = false;
  { const d = new THREE.Mesh(new THREE.BoxGeometry(0.416, 0.516, 0.018), noir), p = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.014, 0.12), laiton); dalle.position.z = 0.0095; const g = new THREE.Group(); g.add(dalle, d); g.position.y = 0.27; g.rotation.x = -0.06; p.position.y = 0.007; d.castShadow = true; ecran.add(g, p); ecran.position.set(0, SOCLE, FOND + 0.02); S.add(ecran); }
  // autour du socle, un anneau de lumière se referme pendant qu'on choisit les photos, puis pendant que la 3D se calcule
  const anneau = new THREE.Mesh(new THREE.TubeGeometry(new (class extends THREE.Curve { getPoint(t, v = new THREE.Vector3()) { const a = -t * 2 * Math.PI, r = R_SOCLE + 0.026; return v.set(Math.sin(a) * r, 0, Math.cos(a) * r); } })(), 240, 0.0045, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffcf8a').multiplyScalar(2.6) })), SEGMENTS = anneau.geometry.index.count / 240; anneau.position.set(0, SOCLE - 0.024, FOND + 0.02); anneau.visible = false; S.add(anneau); let tour = 0, tourVa = 0;
  let courant = '', vues = null, change = null, angle = 0.5, elan = 0, main = null, dernierTour = -1;
  function encadrer(dessin) { const x = cadreFilm.getContext('2d'); dessin(x); x.globalAlpha = 1; Tp.needsUpdate = true; }
  const remplir = (x, im, sx, sy, sl, sh) => { const { width: W, height: H } = cadreFilm, k = Math.min(sl / W, sh / H), l = W * k, h = H * k; x.drawImage(im, sx + (sl - l) / 2, sy + (sh - h) / 2, l, h, 0, 0, W, H); };
  function vueDuFilm() {
    const { im, n, colonnes } = vues, l = im.width / colonnes, h = im.height / Math.ceil(n / colonnes), p = ((angle / (Math.PI / 6)) % n + n) % n, i = Math.floor(p), f = doux(borne((p - i - 0.6) / 0.4, 0, 1)); if (Math.abs(p - dernierTour) < 0.02) return; dernierTour = p;
    encadrer((x) => { for (const [k, a] of [[i, 1], [(i + 1) % n, f]]) if (a) { x.globalAlpha = a; remplir(x, im, (k % colonnes) * l, Math.floor(k / colonnes) * h, l, h); } });
  }
  // le rideau de fer descend, on change le plat derrière, il remonte
  function changer(faire) { change = faire; leveVa = 0; reveiller(); }
  async function modele(url, cle) {
    const { scene: o } = await chargeur.loadAsync(url); if (courant !== cle) return null;
    o.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(o), c = b.getCenter(new THREE.Vector3()), k = R_PLAT * 2 / Math.max(b.max.x - b.min.x, b.max.z - b.min.z);
    o.traverse((x) => { if (x.isMesh) { x.castShadow = true; x.material.side = THREE.FrontSide; x.material.envMapIntensity = 0.3; for (const t of ['map', 'roughnessMap']) if (x.material[t]) x.material[t].anisotropy = lisse; } });
    const g = new THREE.Group(); o.position.set(-c.x, -b.min.y, -c.z); g.add(o); g.scale.setScalar(k); await rendu.compileAsync(g, cam, S).catch(() => {}); return g;
  }
  const servir = (g) => { vues = null; ecran.visible = false; assiette.clear(); assiette.add(g); reveiller(); };
  // un petit modèle arrive tout de suite, le vrai prend sa place dès qu'il est là, sans baisser le rideau
  function apporter({ modele: fin, leger }) {
    let la = false; const mettre = (g, bon) => { if (!g || (la && !bon)) return; if (la && !change) servir(g); else changer(() => servir(g)); la = true; };
    if (leger) modele(leger, fin).then((g) => mettre(g, false), () => {});
    modele(fin, fin).then((g) => mettre(g, true), (e) => console.error(e));
  }

  // ---- le cadrage : une zone de la devanture, tenue entière dans la hauteur visible ; y : la hauteur de l'œil ----
  const VUES = { loin: { c: [0, 1.32, 0], l: 2.7, h: 2.9, y: 1.0 }, rue: { c: [0, 1.17, 0], l: 2.1, h: 2.78, y: 1.02 }, haute: { c: [0, 1.45, 0], l: 2.1, h: 1.74, y: 1.1 }, nom: { c: [0, 1.68, 0.02], l: 1.98, h: 1.02, y: 1.2 }, carte: { c: [-0.72, 1.18, 0], l: 0.66, h: 0.5, y: 1.2 }, plat: { c: [0, 1.0, -0.2], l: 1.12, h: 0.84, y: 1.62 }, qr: { c: [0.7, 1.17, 0], l: 0.72, h: 0.54, y: 1.19 } };
  let vise = 'rue', L = 1, H0 = 1, haut = 1, depart = 0; const ou = structuredClone(VUES.loin), ici = { x: 0 }, oeil = { x: 0 };
  function cadrer(dt, t) {
    const v = VUES[vise], k = CALME.matches ? 1 : 1 - Math.exp(-dt * (vise === 'rue' && t < 4 ? 1.1 : 2.6)); ou.c = ou.c.map((x, i) => lerp(x, v.c[i], k)); for (const q of ['l', 'h', 'y']) ou[q] = lerp(ou[q], v[q], k); oeil.x = lerp(oeil.x, ici.x, 1 - Math.exp(-dt * 3));
    const f = cam.fov * Math.PI / 360, a = L / haut, d = Math.max(ou.h / 2 / Math.tan(f), ou.l / 2 / (Math.tan(f) * a)), s = CALME.matches ? 0 : 1;
    cam.position.set(ou.c[0] + d * (oeil.x * 0.05 + s * 0.022 * Math.sin(t * 0.31)), ou.y + s * 0.012 * d * Math.sin(t * 0.43), ou.c[2] + d); cam.lookAt(...ou.c); cam.aspect = a; cam.setViewOffset(L, haut, 0, 0, L, H0); cam.updateMatrixWorld();
  }
  function voir() { const h = borne(mesure(H0), 60, H0); if (Math.abs(h - haut) > 0.5) { hautVa = h; if (!depart || CALME.matches) haut = h; reveiller(); } } let hautVa = 1;
  function taille() { const l = hote.clientWidth, h = hote.clientHeight; if (!l || !h) return; if (l !== L || h !== H0) { L = l; H0 = h; rendu.setSize(L, H0); film.taille(rendu); sol.taille(L, H0); haut = hautVa = borne(mesure(H0), 60, H0); } voir(); reveiller(); }

  // ---- la boucle : elle dort quand la devanture n'est pas à l'écran ----
  let raf = 0, avant = 0, lenteur = 0, images = 0, finesse = rendu.getPixelRatio(), dehors = false, passage = 5, lum = 0;
  function reveiller() { if (!raf && !dehors && !document.hidden) { avant = 0; raf = requestAnimationFrame(tourner); } }
  function tourner(T) {
    raf = 0; const dt = Math.min(0.05, avant ? (T - avant) / 1000 : 0.016);
    if (avant && T - avant < 400) { lenteur += T - avant; if (++images === 45) { if (lenteur > 1400 && finesse > 1) { finesse = Math.max(1, finesse * 0.8); rendu.setPixelRatio(finesse); film.taille(rendu); } lenteur = images = 0; } }      // un téléphone lent dessine moins fin
    avant = T; if (!depart) depart = T; const t = (T - depart) / 1000; if (hautVa !== haut) { haut = Math.abs(hautVa - haut) < 0.6 ? hautVa : lerp(haut, hautVa, 1 - Math.exp(-dt * 7)); }
    // le rideau de fer, et la lumière de la vitrine qui le suit
    if (leve !== leveVa) leve = CALME.matches ? leveVa : leveVa ? Math.min(1, leve + dt / 1.7) : Math.max(0, leve - dt / 0.75); if (!leve && change && t > 0.7) { const f = change; change = null; f(); leveVa = 1; }
    const o = doux(leve); rideau.position.y = (BAIE.bas + BAIE.haut) / 2 + rideau.userData.h * o; rideau.visible = o < 0.999; lum = Math.min(1, o * 1.6);
    pied.visible = !ecran.visible; eclairer(T); menu.pas(T); qr.pas(T);
    // une voiture passe : ses phares balaient la rue
    const ph = (t - passage) / 2.4, g = ph > 0 && ph < 1 ? Math.sin(ph * Math.PI) ** 2 : 0; phares.intensity = CALME.matches ? 0 : g * 7; phares.position.set(-3.4 + 6.8 * ph, 0.5, 1.9); if (ph > 1) passage = t + 14;
    spot.intensity = 1.05 * lum; const lampes = allumage(borne((t - 0.15) / 0.7, 0, 1)); douche.intensity = 13 * lampes; ampoule.color.set('#ffe2b4').multiplyScalar(0.05 + 5 * lum); creux.color.set('#ffb765').multiplyScalar(0.05 + 1.1 * lum); globes.material.color.set('#ffdcae').multiplyScalar(0.05 + 4 * lampes); neon.intensity = 0.8 * allumees; S.environmentIntensity = 1.1; salle.material.color.setScalar(0.12 + 1.7 * lum);
    if (!main) { elan *= Math.exp(-dt * 1.7); angle += ((CALME.matches ? 0 : vues ? 1.9 : 0.3) * lum + elan) * dt; } assiette.rotation.y = angle; if (vues) vueDuFilm(); dalle.material.color.setScalar(0.1 + 0.95 * lum);
    if (tour !== tourVa) { tour = Math.abs(tour - tourVa) < 0.0004 ? tourVa : lerp(tour, tourVa, 1 - Math.exp(-dt * 3)); anneau.visible = tour > 0.002; anneau.geometry.setDrawRange(0, Math.round(tour * 240) * SEGMENTS); }
    cadrer(dt, t); laque.userData.pas(dt); pluie.pas(t); verre.pas(t, lum, phares); sol.pas(t, { fenetre: o * lum, neon: allumees, lampes, phares, bas: o });
    sol.refleter(rendu, S, cam, [sol.objet, pluie.objet, verre.objet]); film.dessiner(rendu, S, cam, t);
    if (!dehors && !document.hidden && (!CALME.matches || leve !== leveVa || t < 2)) raf = requestAnimationFrame(tourner); else avant = 0;
  }

  // ---- le doigt : le plat tourne avec lui, et garde son élan ----
  hote.style.touchAction = 'pan-y';
  hote.addEventListener('pointerdown', (e) => { if (e.target.closest('a,button')) return; main = { x: e.clientX, v: 0, t: e.timeStamp }; elan = 0; try { hote.setPointerCapture(e.pointerId); } catch { /* pointeur déjà parti */ } });
  hote.addEventListener('pointermove', (e) => { ici.x = (e.clientX / innerWidth - 0.5) * 2; if (!main) return; const d = (e.clientX - main.x) * 0.0105, dt = Math.max(1, e.timeStamp - main.t) / 1000; angle += d; main.v = main.v * 0.6 + d / dt * 0.4; main.x = e.clientX; main.t = e.timeStamp; reveiller(); });
  const lacher = (e) => { if (!main) return; elan = e.timeStamp - main.t > 90 ? 0 : borne(main.v, -9, 9); main = null; }; hote.addEventListener('pointerup', lacher); hote.addEventListener('pointercancel', lacher);
  new ResizeObserver(taille).observe(hote); document.addEventListener('visibilitychange', reveiller); taille(); composer(true); document.fonts.addEventListener('loadingdone', () => { tracer.oublier(); composer(true); });

  let vu = {};
  return {
    toile: rendu.domElement,
    maj(e) {
      const n = { nom: e.nom || '', police: e.police || POLICE, gras: e.gras || 800, couleur: e.couleur || TIEDE }, neuf = n.police !== mots.police || n.couleur !== mots.couleur || n.gras !== mots.gras || !mots.nom !== !n.nom;
      if (neuf || n.nom !== mots.nom) { mots = n; document.fonts.load(`${n.gras} 40px ${n.police}`, n.nom || 'a').catch(() => {}).then(() => { if (mots === n) composer(neuf); }); }
      laque.userData.peindre(e.laque || LAQUE);
      if (e.carte !== vu.carte) { if (e.carte) menu.mettre(e.carte, 1.05); else menu.eteindre(); }
      if (e.qr !== vu.qr) { if (e.qr) qr.mettre(e.qr, 1.25); else qr.eteindre(); }
      const p = e.plat || {}, cle = p.modele || p.tour || '';
      if (cle && cle !== courant) {
        courant = cle;
        if (p.modele) apporter(p);
        else { const im = new Image(); im.crossOrigin = 'anonymous'; im.src = p.tour; im.decode().then(() => { if (courant !== cle) return; const f = { im, n: p.n || 36, colonnes: p.colonnes || 6 }; if (ecran.visible) { vues = f; dernierTour = -1; } else changer(() => { vues = f; dernierTour = -1; assiette.clear(); ecran.visible = true; }); }, () => {}); }
      } else if (!cle && e.plat === null && courant) { courant = ''; changer(() => { vues = null; ecran.visible = false; assiette.clear(); }); }
      vu = { carte: e.carte, qr: e.qr }; reveiller();
    },
    photo(c) { if (!ecran.visible && !change) { courant = 'film'; changer(() => { vues = null; assiette.clear(); ecran.visible = true; }); } vues = null; encadrer((x) => remplir(x, c, 0, 0, c.width, c.height)); reveiller(); },
    avancer(k) { if (k !== tourVa) { if (k < tourVa) tour = k; tourVa = k; anneau.visible = k > 0; reveiller(); } },
    viser(v) { if (VUES[v] && v !== vise) { vise = v; reveiller(); } },
    hauteur: voir,
    dormir(oui) { dehors = oui; if (!oui) reveiller(); },
  };
}
const LAMPES = [-0.62, 0, 0.62];

// ---------- les décors peints ----------
// du marbre noir veiné de blanc
function peindreMarbre() {
  const c = toile(512, 512), x = c.getContext('2d'), r = hasard(11); x.fillStyle = '#0d0f12'; x.fillRect(0, 0, 512, 512); x.lineCap = 'round';
  for (let i = 0; i < 26; i++) { let a = r() * 6.28, px = r() * 512, py = r() * 512; const e = r() ** 3 * 2.6 + 0.3; x.strokeStyle = `rgb(226 220 208/${0.1 + r() * 0.42})`; x.beginPath(); x.moveTo(px, py); for (let j = 0; j < 40; j++) { a += (r() - 0.5) * 0.7; px += Math.cos(a) * 11; py += Math.sin(a) * 11; x.lineTo(px, py); } x.lineWidth = e; x.stroke(); x.globalAlpha = 0.1; x.lineWidth = e * 7; x.stroke(); x.globalAlpha = 1; }
  return c;
}
// de la pierre de taille
function peindrePierre() {
  const c = toile(1024, 1024), x = c.getContext('2d'), r = hasard(5); x.fillStyle = '#3c3b3c'; x.fillRect(0, 0, 1024, 1024);
  for (let j = 0; j < 8; j++) for (let i = -1; i < 4; i++) { const px = i * 256 + (j % 2) * 128, py = j * 128, g = 104 + r() * 26; x.fillStyle = `rgb(${g} ${g - 3} ${g - 9})`; x.fillRect(px + 3, py + 3, 250, 122); x.fillStyle = 'rgb(255 255 255/.09)'; x.fillRect(px + 3, py + 3, 250, 3); x.fillStyle = 'rgb(0 0 0/.2)'; x.fillRect(px + 3, py + 121, 250, 4); }
  for (let i = 0; i < 9000; i++) { x.fillStyle = r() < 0.5 ? 'rgb(0 0 0/.09)' : 'rgb(255 255 255/.06)'; const s = r() ** 4 * 9 + 1; x.fillRect(r() * 1024, r() * 1024, s, s * (0.4 + r())); }
  return c;
}
// la salle du resto, hors du point : des masses floues, puis chaque lampe devient un disque
function peindreSalle() {
  const p = toile(128, 64), y = p.getContext('2d'), c = toile(1536, 768), x = c.getContext('2d'), r = hasard(23), bloc = (f, a, b, l, h) => { y.fillStyle = f; y.fillRect(a, b, l, h); };
  bloc('#2b1409', 0, 0, 128, 64); bloc('#472210', 0, 8, 128, 30); bloc('#6b3818', 8, 14, 30, 22); bloc('#7a4119', 86, 12, 34, 24); bloc('#1c0c07', 42, 10, 40, 26); bloc('#5a1a14', 0, 40, 128, 7); bloc('#160a06', 0, 47, 128, 17);
  for (let i = 0; i < 60; i++) { const g = i < 30 ? 9 : 87; bloc(['#c97a2e', '#7f9a52', '#8a3a1c', '#e0b46a', '#3d2412'][i % 5], g + (i % 15) * 2, i % 30 < 15 ? 17 : 27, 1, 5); } for (let i = 0; i < 5; i++) bloc('#c9a27a', 12 + i * 24, 45, 11, 2);
  x.imageSmoothingQuality = 'high'; const q = toile(48, 24), z = q.getContext('2d'); z.imageSmoothingQuality = 'high'; z.drawImage(p, 0, 0, 48, 24); x.drawImage(q, 0, 0, 1536, 768); x.globalAlpha = 0.35; x.drawImage(p, 0, 0, 1536, 768); x.globalAlpha = 1; x.globalCompositeOperation = 'lighter';
  const disque = (a, b, d, f, k) => { x.globalAlpha = k; x.fillStyle = f; x.beginPath(); x.arc(a, b, d, 0, 7); x.fill(); x.globalAlpha = k * 0.7; x.strokeStyle = f; x.lineWidth = d * 0.09; x.beginPath(); x.arc(a, b, d * 0.94, 0, 7); x.stroke(); };
  for (const i of [0, 1, 2, 4, 5, 6]) disque(130 + i * 212 + r() * 40, 150 + (i % 2) * 44, 46 + r() * 12, '#ffb45e', 0.62); for (let i = 0; i < 46; i++) disque(r() * 1536, 210 + r() * 250, 9 + r() * 24, ['#ffb566', '#ff8d3f', '#ffdca4', '#ff6a3a', '#9fd0a0'][i % 5], 0.1 + r() * 0.26); for (let i = 0; i < 9; i++) disque(90 + i * 168 + r() * 50, 520 + r() * 26, 13 + r() * 7, '#ffc078', 0.55);
  return c;
}

// ---------- ce qu'on accroche dans les porte-menus ----------
const charger = (src) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.src = src; return i.decode().then(() => i, () => null); };

// Sa carte, d'après ses vraies couleurs, ses polices et son fond : ce qu'on en lit de loin. adresse(nom) : où trouver ses images.
export async function peindreCarte({ nom, theme: t, categories }, adresse = (x) => x) {
  const c = document.createElement('canvas'), x = c.getContext('2d'), L = c.width = 640, H = c.height = 900, B = 52, titre = `"${t.police_titre || 'Figtree'}","Figtree",sans-serif`, corps = `"${t.police_texte || 'Figtree'}","Figtree",sans-serif`, encre = t.texte || '#fff', g = t.titre_gras === false ? 400 : 700;
  await Promise.all([`${g} 40px ${titre}`, `400 20px ${corps}`, `700 20px ${corps}`].map((f) => document.fonts.load(f).catch(() => {})));
  x.fillStyle = t.fond || '#15161a'; x.fillRect(0, 0, L, H); const f = t.fond_image ? adresse(t.fond_image) : t.style === 'ardoise' ? 'lib/ardoise/ardoise.webp' : '', im = f && await charger(f);
  if (im) { const k = Math.max(L / im.width, H / im.height); x.drawImage(im, (L - im.width * k) / 2, (H - im.height * k) / 2, im.width * k, im.height * k); }
  const ligne = (s, police, taille, y, place, cote) => { x.font = police.replace('%', taille); const l = x.measureText(s).width; if (l > place) x.font = police.replace('%', taille * place / l); x.textAlign = cote; x.fillText(s, cote === 'center' ? L / 2 : cote === 'right' ? L - B : B, y); };
  let y = 96; if (nom) { x.fillStyle = t.titres || encre; ligne(nom, `${g} %px ${titre}`, 54, y, L - 2 * B, 'center'); y += 34; }
  for (const k of categories.filter((k) => (k.plats || []).length)) {
    if (y > H - 170) break; y += 46; x.fillStyle = t.titres || t.accent || encre; ligne(k.nom || '', `${g} %px ${titre}`, 36, y, L - 2 * B, 'left'); y += 12;
    for (const p of k.plats) { if (y > H - 80) break; y += 35; x.fillStyle = encre; ligne(p.nom || '', `700 %px ${corps}`, 22, y, L - 2 * B - 110, 'left'); if (p.prix) { x.fillStyle = t.prix || encre; ligne(String(p.prix), `700 %px ${corps}`, 22, y, 100, 'right'); } if (p.description) { y += 23; x.fillStyle = t.doux || encre; ligne(p.description, `400 %px ${corps}`, 16, y, L - 2 * B - 60, 'left'); } }
  }
  return c;
}

// Le QR code d'une adresse, avec sa marge blanche : on peut le scanner sur la devanture même.
export function peindreQr(q) {
  const n = q.getModuleCount(), p = Math.ceil(720 / (n + 6)), c = document.createElement('canvas'), x = c.getContext('2d'); c.width = c.height = (n + 6) * p; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#0b0a09';
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (q.isDark(i, j)) x.fillRect((j + 3) * p, (i + 3) * p, p, p); return c;
}
