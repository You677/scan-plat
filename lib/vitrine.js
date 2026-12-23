// La vitrine de nuit de « Préparer une démo » : un mur d'ardoise, un projecteur, le plat scanné sur son socle.
// Elle se remplit à chaque étape : l'enseigne au nom du resto, sa carte posée à côté, son plat filmé puis en 3D, et le QR code qui s'éclaire.
// const v = creer(hote, { mesure }) ; v.maj({ nom, police, gras, couleur, carte, plat, qr }) ; v.viser('tout' | 'nom' | 'carte' | 'plat') ; v.photo(toile) ; v.avancer(0 à 1)
//   mesure(hauteur de l'hôte) : la hauteur qu'on en voit ; appeler v.hauteur() quand elle change
//   carte, qr : toiles (peindreCarte, peindreQr) ou null ; plat : { modele, leger } des GLB, { tour, n, colonnes } les photos du film en attendant la 3D, ou null
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const CALME = matchMedia('(prefers-reduced-motion: reduce)'), borne = THREE.MathUtils.clamp, doux = (t) => t * t * (3 - 2 * t), sortie = (t) => 1 - (1 - t) ** 3;
const ENSEIGNE = '"Bricolage"', TIEDE = '#ffdca8', NUIT = '#090807', SOCLE = 0.034, R_PLAT = 0.16, R_SOCLE = 0.205;
// un tube qui s'allume : il hésite, puis il tient
const HESITE = [[0, 0], [0.08, 0.9], [0.16, 0.08], [0.3, 0.05], [0.36, 1], [0.44, 0.25], [0.56, 0.9], [1, 1]];
const allumage = (t) => { if (t <= 0) return 0; if (t >= 1) return 1; const i = HESITE.findIndex((p) => p[0] >= t), [a, b] = [HESITE[i - 1] || HESITE[0], HESITE[i]]; return a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0] || 1); };

export function creer(hote, { mesure = (h) => h } = {}) {
  const rendu = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }), S = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, 0.05, 8);
  rendu.setPixelRatio(Math.min(2, devicePixelRatio || 1)); rendu.toneMapping = THREE.NeutralToneMapping; rendu.shadowMap.enabled = true; rendu.setClearColor(NUIT); hote.prepend(rendu.domElement);
  const lisse = rendu.capabilities.getMaxAnisotropy();

  // ---- ce qui se reflète dans la pierre, le laiton et la sauce : une lampe chaude au-dessus, la rue froide à gauche ----
  { const E = new THREE.Scene(), panneau = (c, k, x, y, z, l, h) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(l, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); E.add(m); };
    E.background = new THREE.Color('#050505'); panneau('#fff0dc', 9, 0.6, 4, 1.6, 2.2, 2.2); panneau('#8fb4ff', 2.6, -4, 1.2, 1.4, 1, 3); panneau('#ffb870', 1.6, 4, 0.8, 2.4, 0.7, 2.4);
    const p = new THREE.PMREMGenerator(rendu); S.environment = p.fromScene(E, 0.03).texture; S.environmentIntensity = 0; p.dispose(); }

  // ---- le décor ----
  const ardoise = new THREE.TextureLoader().load('lib/ardoise/ardoise.webp', reveiller); ardoise.colorSpace = THREE.SRGBColorSpace; ardoise.wrapS = ardoise.wrapT = THREE.RepeatWrapping; ardoise.repeat.set(3.2, 2.1); ardoise.anisotropy = lisse;
  const mur = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 2.1), new THREE.MeshStandardMaterial({ map: ardoise, bumpMap: ardoise, bumpScale: 2.4, color: '#b9aea0', roughness: 0.86 })); mur.position.set(0, 0.6, -0.42); mur.receiveShadow = true; S.add(mur);
  const sol = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.9), new THREE.MeshStandardMaterial({ color: '#17130f', roughness: 0.42, transparent: true, opacity: 0.8 })); sol.rotation.x = -Math.PI / 2; sol.position.set(0, 0, 0.53); sol.receiveShadow = true; sol.renderOrder = 2; S.add(sol);
  const plateau = new THREE.Group(), reflet = new THREE.Group(); reflet.scale.y = -1; S.add(plateau, reflet);      // tout ce qui est posé, et son image dans la pierre polie
  const pose = (o, avecReflet = true) => { plateau.add(o); if (avecReflet) { const c = o.clone(); c.traverse((x) => { x.castShadow = false; }); reflet.add(c); o.userData.image = c; } return o; };
  const pierre = new THREE.MeshStandardMaterial({ color: '#1d1a17', roughness: 0.34 }), laiton = new THREE.MeshStandardMaterial({ color: '#d9a556', metalness: 1, roughness: 0.27 });
  { const g = new THREE.Group(), tour = (P, m) => { const o = new THREE.Mesh(new THREE.LatheGeometry(P.map(([x, y]) => new THREE.Vector2(x, y)), 128), m); o.castShadow = o.receiveShadow = true; g.add(o); };
const R = R_SOCLE; tour([[R - 0.004, 0.001], [R, 0.004], [R, 0.012]], pierre); tour([[R - 0.0015, 0.012], [R + 0.0005, 0.0135], [R + 0.0005, 0.0175], [R - 0.0015, 0.019]], laiton); tour([[R, 0.019], [R, SOCLE - 0.004], [R - 0.004, SOCLE], [0, SOCLE]], pierre); pose(g); }

  // ---- les lumières : tout part éteint ----
  const spot = new THREE.SpotLight('#fff1dd', 0, 3, 0.33, 0.75, 2); spot.position.set(0.16, 1.12, 0.42); spot.target.position.set(0, 0.03, 0); spot.castShadow = true; spot.shadow.mapSize.set(1024, 1024); spot.shadow.camera.near = 0.6; spot.shadow.camera.far = 1.8; spot.shadow.radius = 5; spot.shadow.bias = -0.0006; spot.shadow.normalBias = 0.004; S.add(spot, spot.target);
  const rue = new THREE.DirectionalLight('#7f9dff', 0); rue.position.set(-1.1, 0.5, -0.35); S.add(rue);
  const phares = new THREE.PointLight('#dfe8ff', 0, 5, 1.6); S.add(phares);
  const lueur = new THREE.PointLight(TIEDE, 0, 1.7, 1.7); lueur.position.set(0, 0.39, -0.22); S.add(lueur);
  // le faisceau, qu'on voit dans l'air, et la poussière qui y passe
  const faisceau = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.34, 1.16, 64, 1, true), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { k: { value: 0 }, c: { value: new THREE.Color('#ffd9a0') } },
    vertexShader: 'varying float h;varying vec3 n,v;void main(){h=uv.y;vec4 p=modelViewMatrix*vec4(position,1.);n=normalize(normalMatrix*normal);v=normalize(-p.xyz);gl_Position=projectionMatrix*p;}',
    fragmentShader: 'uniform float k;uniform vec3 c;varying float h;varying vec3 n,v;void main(){float b=pow(abs(dot(normalize(n),normalize(v))),2.4);gl_FragColor=vec4(c,b*smoothstep(0.,.5,h)*(.35+.65*h)*k*.42);}' }));
  { const a = spot.position, b = new THREE.Vector3(0, 0, 0); faisceau.position.copy(a).add(b).multiplyScalar(0.5); faisceau.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), a.clone().sub(b).normalize()); faisceau.renderOrder = 4; S.add(faisceau); }
  const grain = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'), g = x.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, '#fff'); g.addColorStop(1, '#fff0'); x.fillStyle = g; x.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); })();
  const POUSSIERES = 46, brins = Array.from({ length: POUSSIERES }, (_, i) => ({ a: i * 2.4, r: 0.03 + 0.17 * Math.sqrt((i * 0.618) % 1), y: (i * 0.377) % 1, v: 0.006 + 0.01 * ((i * 0.73) % 1) }));
  const air = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(POUSSIERES * 3), 3)), new THREE.PointsMaterial({ map: grain, color: '#ffe0b0', size: 0.0042, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })); air.renderOrder = 5; S.add(air);

  // ---- l'enseigne : des lettres en volume, éclairées de face, avec leur halo sur le mur ----
  const EL = 1280, EH = 400, toile = (l, h) => { const c = document.createElement('canvas'); c.width = l; c.height = h; return c; }, texture = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = lisse; return t; };
  const faces = toile(EL, EH), halo = toile(EL / 4, EH / 4), corps = toile(EL, EH), Tf = texture(faces), Th = texture(halo), Tc = texture(corps), enseigne = new THREE.Group(), LARGE = 0.66, HAUT = LARGE * EH / EL;
  { const plan = (t, z, o, l = 1) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(LARGE * l, HAUT * l), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false, ...o })); m.position.z = z; enseigne.add(m); return m; };
    plan(Th, -0.028, { blending: THREE.AdditiveBlending }, 1.25).renderOrder = 1;
    for (let i = 0; i < 6; i++) plan(Tc, -0.02 + i * 0.0032, { alphaTest: 0.4, color: new THREE.Color().setScalar(0.35 + i * 0.1) }).renderOrder = 1;
    plan(Tf, 0, {}).renderOrder = 1; }
  enseigne.position.set(0, 0.385, -0.385); S.add(enseigne);
  let mots = { nom: '', police: ENSEIGNE, gras: 800, couleur: TIEDE }, lettres = [], allumees = 0;      // lettres : [{ c, x, y, t0 }]
  // une ligne si elle tient, sinon deux lignes équilibrées ; les lettres déjà allumées le restent
  function composer(neuf) {
    const x = faces.getContext('2d'), texte = mots.nom || 'Son nom ici', police = (t) => `${mots.gras} ${t}px ${mots.police},"Figtree",sans-serif`, place = EL - 120;
    const mesure = (l, t) => { x.font = police(t); return x.measureText(l).width; }, M = texte.split(/\s+/); let L = [texte], t = 210;
    if (mesure(texte, 120) > place && M.length > 1) { let mieux = 1e9; for (let i = 1; i < M.length; i++) { const a = M.slice(0, i).join(' '), b = M.slice(i).join(' '), m = Math.max(mesure(a, 100), mesure(b, 100)); if (m < mieux) { mieux = m; L = [a, b]; } } t = 158; }
    t = Math.min(t, t * place / Math.max(...L.map((l) => mesure(l, t)))); x.font = police(t); const vieilles = neuf ? [] : lettres.map((l) => l.c), T = performance.now(); let n = 0, suite = true, retard = 0; lettres = [];
    L.forEach((l, k) => { const w = x.measureText(l).width, y = EH / 2 + (L.length > 1 ? (k - 0.5) * t * 1.08 : 0) + t * 0.33; [...l].forEach((c, i) => { const g = x.measureText([...l].slice(0, i).join('')).width; suite = suite && vieilles[n] === c; lettres.push({ c, x: EL / 2 - w / 2 + g, y, t0: suite ? 0 : T + 70 * retard++ }); n++; }); });
    composer.police = police(t); peindre(); reveiller();
  }
  function peindre() {
    const f = faces.getContext('2d'), h = halo.getContext('2d'), c = corps.getContext('2d'), T = performance.now(), allume = !!mots.nom; let encore = false, somme = 0;
    f.clearRect(0, 0, EL, EH); c.clearRect(0, 0, EL, EH); h.setTransform(1, 0, 0, 1, 0, 0); h.clearRect(0, 0, halo.width, halo.height); f.font = c.font = composer.police; f.textBaseline = c.textBaseline = 'alphabetic';
    // le halo déborde de l'enseigne : sa toile couvre 1,25 fois plus large
    h.setTransform(1 / 5, 0, 0, 1 / 5, halo.width / 2 - EL / 10, halo.height / 2 - EH / 10); h.font = composer.police;
    for (const l of lettres) {
      const k = !allume ? 0 : l.t0 ? allumage((T - l.t0) / 620) : 1; if (allume && k < 1) encore = true; somme += k;
      c.globalAlpha = 1; c.fillStyle = '#4a4038'; c.fillText(l.c, l.x, l.y); f.globalAlpha = 1; f.fillStyle = allume ? '#3b342e' : '#5a5148'; f.fillText(l.c, l.x, l.y);
      if (k > 0) { f.globalAlpha = k; f.fillStyle = mots.couleur; f.fillText(l.c, l.x, l.y); f.globalAlpha = k * 0.55; f.fillStyle = '#fff'; f.fillText(l.c, l.x, l.y);
        h.globalAlpha = k * 0.5; h.fillStyle = h.shadowColor = mots.couleur; for (const b of [5, 13, 26]) { h.shadowBlur = b; h.fillText(l.c, l.x, l.y); } h.shadowBlur = 0; }
    }
    allumees = lettres.length ? somme / lettres.length : 0; Tf.needsUpdate = Th.needsUpdate = Tc.needsUpdate = true; lueur.color.set(mots.couleur).lerp(new THREE.Color('#ffc9a0'), 0.6); return encore;
  }

  // ---- la carte du resto dans son porte-menu, et le QR code dans son caisson lumineux ----
  const boite = (l, h, e, m) => { const o = new THREE.Mesh(new THREE.BoxGeometry(l, h, e), m); o.castShadow = o.receiveShadow = true; return o; };
  function objet(x, tourne) { const g = new THREE.Group(); g.position.set(x, 0, -0.18); g.rotation.y = tourne; g.visible = false; return Object.assign(g, { k: 0, va: 0, image: null }); }
  const menu = objet(-0.222, 0.3), qr = objet(0.228, -0.32), noir = new THREE.MeshStandardMaterial({ color: '#0d0c0b', roughness: 0.4 });
  S.add(menu, qr);
  function garnir(o, c, haut) {
    o.clear(); const h = haut, l = Math.min(0.2, h * c.width / c.height), t = texture(c), m = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: '#fff', emissiveIntensity: 0, roughness: 0.6 }), feuille = new THREE.Mesh(new THREE.PlaneGeometry(l, h), m), dos = boite(l + 0.012, h + 0.012, 0.008, noir), pied = boite(l * 0.72, 0.008, 0.05, laiton), G = new THREE.Group();
    feuille.position.z = 0.0046; G.add(feuille, dos); G.position.y = h / 2 + 0.02; G.rotation.x = -0.07; pied.position.set(0, 0.004, 0); o.add(G, pied); o.feuille = m; o.va = 1; o.visible = true;
  }

  // ---- le plat ----
  const chargeur = new GLTFLoader(), pose3d = new THREE.Group(); pose3d.position.y = SOCLE; plateau.add(pose3d); const pose3dImage = new THREE.Group(); pose3dImage.position.y = SOCLE; reflet.add(pose3dImage);
  // en attendant la 3D, un écran debout sur le socle passe les photos du film
  const cadre = toile(480, 600), Tp = texture(cadre), ecran = new THREE.Group(), verre = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.25), new THREE.MeshBasicMaterial({ map: Tp, toneMapped: false })); ecran.visible = false;
  verre.position.z = 0.0047; { const d = boite(0.208, 0.258, 0.009, noir), g = new THREE.Group(), p = boite(0.12, 0.008, 0.06, laiton); g.add(verre, d); g.position.y = 0.138; g.rotation.x = -0.09; p.position.y = 0.004; ecran.add(g, p); ecran.position.set(0, SOCLE, 0.01); } S.add(ecran);
  // autour du socle, un anneau de lumière se referme pendant qu'on choisit les photos, puis pendant que la 3D se calcule
  const anneau = new THREE.Mesh(new THREE.TubeGeometry(new (class extends THREE.Curve { getPoint(t, v = new THREE.Vector3()) { const a = -t * 2 * Math.PI; return v.set(Math.sin(a) * (R_SOCLE + 0.0016), 0.0155, Math.cos(a) * (R_SOCLE + 0.0016)); } })(), 240, 0.0021, 8), new THREE.MeshBasicMaterial({ color: '#ffd89c', toneMapped: false }));
  const SEGMENTS = anneau.geometry.index.count / 240; anneau.visible = false; S.add(anneau); let tour = 0, tourVa = 0;
  let courant = '', film = null, eclat = 0, eclatVa = 0, tDepart = 0, change = null, angle = 0.5, elan = 0, main = null, dernierTour = -1;
  function encadrer(dessin) { const x = cadre.getContext('2d'); dessin(x); x.globalAlpha = 1; Tp.needsUpdate = true; }
  const remplir = (x, im, sx, sy, sl, sh) => { const k = Math.min(sl / cadre.width, sh / cadre.height), l = cadre.width * k, h = cadre.height * k; x.drawImage(im, sx + (sl - l) / 2, sy + (sh - h) / 2, l, h, 0, 0, cadre.width, cadre.height); };
  function vueDuFilm() {
    const { im, n, colonnes } = film, l = im.width / colonnes, h = im.height / Math.ceil(n / colonnes), p = ((angle / (Math.PI / 6)) % n + n) % n, i = Math.floor(p), f = doux(borne((p - i - 0.6) / 0.4, 0, 1)); if (Math.abs(p - dernierTour) < 0.02) return; dernierTour = p;
    encadrer((x) => { for (const [k, a] of [[i, 1], [(i + 1) % n, f]]) if (a) { x.globalAlpha = a; remplir(x, im, (k % colonnes) * l, Math.floor(k / colonnes) * h, l, h); } });
  }
  // on éteint, on change le plat dans le noir, on rallume
  function changer(faire) { change = faire; eclatVa = 0; reveiller(); }
  async function modele(url, cle) {
    const { scene: o } = await chargeur.loadAsync(url); if (courant !== cle) return null;
    o.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(o), c = b.getCenter(new THREE.Vector3()), k = R_PLAT * 2 / Math.max(b.max.x - b.min.x, b.max.z - b.min.z);
    o.traverse((x) => { if (x.isMesh) { x.castShadow = true; x.material.side = THREE.FrontSide; for (const t of ['map', 'roughnessMap']) if (x.material[t]) x.material[t].anisotropy = lisse; } });
    const g = new THREE.Group(); o.position.set(-c.x, -b.min.y, -c.z); g.add(o); g.scale.setScalar(k); await rendu.compileAsync(g, cam, S).catch(() => {}); return g;
  }
  const vider = () => { pose3d.clear(); pose3dImage.clear(); };
  const servir = (g) => { film = null; ecran.visible = false; vider(); pose3d.add(g); const r = g.clone(); r.traverse((x) => { x.castShadow = false; }); pose3dImage.add(r); };
  // un petit modèle arrive tout de suite, le vrai prend sa place dès qu'il est là, sans éteindre
  function apporter({ modele: fin, leger }) {
    let la = false; const poser = (g, bon) => { if (!g || (la && !bon)) return; if (la && !change) servir(g); else changer(() => servir(g)); la = true; };
    if (leger) modele(leger, fin).then((g) => poser(g, false), () => {});
    modele(fin, fin).then((g) => poser(g, true), (e) => console.error(e));
  }

  // ---- le cadrage : une zone de la vitrine, tenue entière dans la hauteur visible ----
  const VUES = { tout: { c: [0, 0.246, -0.09], l: 0.6, h: 0.63, el: 16 }, nom: { c: [0, 0.272, -0.2], l: 0.6, h: 0.4, el: 11 }, carte: { c: [-0.075, 0.16, -0.06], l: 0.47, h: 0.4, el: 17 }, plat: { c: [0, 0.075, 0], l: 0.46, h: 0.28, el: 27 }, ecran: { c: [0, 0.15, 0], l: 0.46, h: 0.37, el: 13 }, attente: { c: [0, 0.212, -0.05], l: 0.62, h: 0.64, el: 17 } };
  let vise = 'tout', L = 1, H0 = 1, haut = 1; const ou = { ...VUES.tout, c: [...VUES.tout.c] }, ici = { x: 0, y: 0 };
  function cadrer(dt) {
    const v = VUES[(ecran.visible && { plat: 'ecran', tout: 'attente' }[vise]) || vise], k = CALME.matches ? 1 : 1 - Math.exp(-dt * 3.6); let bouge = 0; const vers = (a, b) => { bouge = Math.max(bouge, Math.abs(b - a)); return a + (b - a) * k; };
    ou.c = ou.c.map((x, i) => vers(x, v.c[i])); ou.l = vers(ou.l, v.l); ou.h = vers(ou.h, v.h); ou.el = vers(ou.el, v.el);
    const f = cam.fov * Math.PI / 360, a = L / haut, d = Math.max(ou.h / 2 / Math.tan(f), ou.l / 2 / (Math.tan(f) * a)), e = (ou.el + ici.y * 2) * Math.PI / 180, az = ici.x * 0.05;
    cam.position.set(ou.c[0] + Math.sin(az) * Math.cos(e) * d, ou.c[1] + Math.sin(e) * d, ou.c[2] + Math.cos(az) * Math.cos(e) * d); cam.lookAt(...ou.c); cam.aspect = a; cam.setViewOffset(L, haut, 0, 0, L, H0); return bouge > 0.0004;
  }
  function voir() { const h = borne(mesure(H0), 60, H0); if (h !== haut) { haut = h; reveiller(); } }
  function taille() { const l = hote.clientWidth, h = hote.clientHeight; if (!l || !h) return; if (l !== L || h !== H0) { L = l; H0 = h; rendu.setSize(L, H0); } voir(); reveiller(); }

  // ---- la boucle : elle dort quand rien ne bouge, ou quand la vitrine n'est pas à l'écran ----
  let raf = 0, avant = 0, lenteur = 0, images = 0, finesse = rendu.getPixelRatio(), dehors = false, passage = 0, lum = -1; const P = air.geometry.attributes.position;
  function reveiller() { if (!raf && !dehors && !document.hidden) { avant = 0; raf = requestAnimationFrame(tourner); } }
  function tourner(T) {
    raf = 0; const dt = Math.min(0.05, avant ? (T - avant) / 1000 : 0.016);
    if (avant && T - avant < 400) { lenteur += T - avant; if (++images === 50) { if (lenteur > 1700 && finesse > 1.3) { finesse = Math.max(1.3, finesse * 0.75); rendu.setPixelRatio(finesse); } lenteur = images = 0; } }      // un téléphone lent dessine moins fin
    avant = T; if (!tDepart) tDepart = T; const t = (T - tDepart) / 1000;
    if (lettres.length && lettres.some((l) => l.t0)) { if (!peindre()) lettres.forEach((l) => { l.t0 = 0; }); }
    // une voiture passe dans la rue : ses phares balaient la vitrine
    const ph = (t - passage) / 1.9, g = ph > 0 && ph < 1 ? Math.sin(ph * Math.PI) ** 2 : 0; phares.intensity = CALME.matches ? 0 : g * 1.5; phares.position.set(-1.3 + 2.6 * ph, 0.24, 0.95); if (ph > 1 && !CALME.matches) passage = t + 17;
    if (eclat !== eclatVa) { const v = eclatVa ? 1.3 : 5; eclat = eclatVa ? Math.min(1, eclat + dt * v) : Math.max(0, eclat - dt * v); }
    if (!eclat && change) { const f = change; change = null; f(); eclatVa = 1; }
    const k = CALME.matches ? eclat : eclatVa ? allumage(eclat) : eclat; if (Math.abs(k - lum) > 0.004 || (k !== lum && (k === 0 || k === 1))) { lum = k; document.documentElement.style.setProperty('--lum', k.toFixed(2)); } spot.intensity = 6.6 * k; faisceau.material.uniforms.k.value = k; air.material.opacity = 0.75 * k; S.environmentIntensity = 0.06 + 0.6 * k; rue.intensity = 0.25 + 0.75 * k; lueur.intensity = 0.42 * allumees;
    if (!main) { elan *= Math.exp(-dt * 1.7); angle += ((CALME.matches ? 0 : film ? 1.9 : 0.3) * k + elan) * dt; }
    if (tour !== tourVa) { tour += (tourVa - tour) * (1 - Math.exp(-dt * 3)); if (Math.abs(tour - tourVa) < 0.0004) tour = tourVa; anneau.visible = tour > 0.002; anneau.geometry.setDrawRange(0, Math.round(tour * 240) * SEGMENTS); }
    pose3d.rotation.y = pose3dImage.rotation.y = angle; if (film) vueDuFilm(); if (ecran.visible) verre.material.color.setScalar(k);
    for (const o of [menu, qr]) { o.k += (o.va - o.k) * (1 - Math.exp(-dt * 4.4)); const s = sortie(borne(o.k, 0, 1)); o.position.y = -0.27 * (1 - s); if (o.feuille) { if (o.va && o.k > 0.9 && !o.t0) o.t0 = T; o.feuille.emissiveIntensity = o.eclat * (o.t0 ? allumage((T - o.t0) / 700) : 0); } if (!o.va && o.k < 0.02) { o.visible = false; } }
    brins.forEach((b, i) => { const y = (b.y + t * b.v) % 1, a = b.a + t * 0.05; P.setXYZ(i, Math.cos(a) * b.r * (1.15 - y * 0.8) + y * 0.12, 0.05 + y * 0.72, Math.sin(a) * b.r * (1.15 - y * 0.8) + y * 0.3); }); P.needsUpdate = true;
    cadrer(dt); rendu.render(S, cam);
    if (!dehors && !document.hidden && (!CALME.matches || eclat !== eclatVa || t < 1.5)) raf = requestAnimationFrame(tourner); else avant = 0;
  }

  // ---- le doigt : le plat tourne avec lui, et garde son élan ----
  const zone = hote; zone.style.touchAction = 'pan-y';
  zone.addEventListener('pointerdown', (e) => { if (e.target.closest('a,button')) return; main = { x: e.clientX, v: 0, t: e.timeStamp }; elan = 0; try { zone.setPointerCapture(e.pointerId); } catch { /* pointeur déjà parti */ } });
  zone.addEventListener('pointermove', (e) => { ici.x = (e.clientX / innerWidth - 0.5) * 2; if (!main) return; const d = (e.clientX - main.x) * 0.0105, dt = Math.max(1, e.timeStamp - main.t) / 1000; angle += d; main.v = main.v * 0.6 + d / dt * 0.4; main.x = e.clientX; main.t = e.timeStamp; reveiller(); });
  const lacher = (e) => { if (!main) return; elan = e.timeStamp - main.t > 90 ? 0 : borne(main.v, -9, 9); main = null; }; zone.addEventListener('pointerup', lacher); zone.addEventListener('pointercancel', lacher);
  new ResizeObserver(taille).observe(hote); document.addEventListener('visibilitychange', reveiller); taille(); composer(true); document.fonts.addEventListener('loadingdone', () => composer(true));

  let vu = {};
  const V = {
    toile: rendu.domElement,
    maj(e) {
      const n = { nom: e.nom || '', police: e.police || ENSEIGNE, gras: e.gras || 800, couleur: e.couleur || TIEDE }, neuf = n.police !== mots.police || n.couleur !== mots.couleur || n.gras !== mots.gras || !mots.nom !== !n.nom;
      if (neuf || n.nom !== mots.nom) { mots = n; document.fonts.load(`${n.gras} 40px ${n.police}`, n.nom || 'a').catch(() => {}).then(() => { if (mots === n) composer(neuf); }); }
      if (e.carte !== vu.carte) { if (e.carte) { menu.t0 = 0; menu.k = 0; menu.eclat = 0.5; garnir(menu, e.carte, 0.215); } else menu.va = 0; }
      if (e.qr !== vu.qr) { if (e.qr) { if (!vu.qr) { qr.t0 = 0; qr.k = 0; } qr.eclat = 0.95; garnir(qr, e.qr, 0.15); } else qr.va = 0; }
      const p = e.plat || {}, cle = p.modele || p.tour || '';
      if (cle && cle !== courant) {
        courant = cle;
        if (p.modele) apporter(p);
        else { const im = new Image(); im.crossOrigin = 'anonymous'; im.src = p.tour; im.decode().then(() => { if (courant !== cle) return; const f = { im, n: p.n || 36, colonnes: p.colonnes || 6 }; if (ecran.visible) { film = f; dernierTour = -1; } else changer(() => { film = f; dernierTour = -1; vider(); ecran.visible = true; }); }, () => {}); }
      } else if (!cle && e.plat === null && courant) { courant = ''; changer(() => { film = null; ecran.visible = false; vider(); }); }
      vu = { carte: e.carte, qr: e.qr }; reveiller();
    },
    // pendant qu'on choisit les photos du film, chacune passe un instant dans la vitrine
    photo(c) { if (!ecran.visible && !change) { courant = 'film'; changer(() => { film = null; vider(); ecran.visible = true; }); } film = null; encadrer((x) => remplir(x, c, 0, 0, c.width, c.height)); reveiller(); },
    // de 0 à 1 : l'anneau de lumière autour du socle
    avancer(k) { if (k !== tourVa) { if (k < tourVa) tour = k; tourVa = k; anneau.visible = k > 0; reveiller(); } },
    viser(v) { if (VUES[v] && v !== vise) { vise = v; reveiller(); } },
    hauteur: voir,
    dormir(oui) { dehors = oui; if (!oui) reveiller(); },
  };
  return V;
}

// ---------- ce qu'on pose dans la vitrine ----------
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

// Le QR code d'une adresse, avec sa marge blanche : on peut le scanner dans la vitrine même.
export function peindreQr(q) {
  const n = q.getModuleCount(), p = Math.ceil(720 / (n + 6)), c = document.createElement('canvas'), x = c.getContext('2d'); c.width = c.height = (n + 6) * p; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#0b0a09';
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (q.isDark(i, j)) x.fillRect((j + 3) * p, (i + 3) * p, p, p); return c;
}
