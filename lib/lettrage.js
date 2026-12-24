// Le style de tout ce qu'on ajoute autour du plat en 3D : noms d'ingrédients, grand nom, flèches, nom du plat ouvert, mode caméra.
// Il suit le standing du restaurant. La carte, elle, garde toujours sa propre police.
// ecrire() sert aux textes de la page, dessiner() au grand nom posé dans la scène 3D : même dessin des deux côtés.
(() => {
  // taille : par rapport à Figtree ; espace : entre les lettres, puis dans le grand nom ; trait : épaisseur des flèches (1 = pinceau) ;
  // danse : les lettres bougent un peu, comme peintes à la main ; ombre : décalée, dans la couleur d'accent ('grand' : pas sur les petits noms) ; craie : le grain de l'ardoise mange la peinture ;
  // essai et lien : un plat de ce genre de resto et le rapport entre lui et l'écriture, pour choisir ;
  // net : flèches au trait fin, sans poils de pinceau ; dore : grand nom et flèches dans la couleur d'accent ; neon : le nom en 3D sur le mur éclaire tout seul ; reflet : police qui ne contient que les éclats de lumière, posée par-dessus ; petits : police et taille des petits noms, quand la grande ne se lit plus en petit ; tu : on tutoie le client.
  const STYLES = {
    street: { nom: 'Street food', essai: 'Kebab', lien: 'Comme peint à la main sur un camion.', police: 'Marhey', taille: 1.14, espace: [0.035, 0.01], capitales: true, danse: true, ombre: true, trait: 1, tu: true },
    craie: { nom: 'Street food, à la craie', essai: 'Tacos', lien: 'La même, frottée à la craie sur l’ardoise.', police: 'Marhey', taille: 1.14, espace: [0.035, 0.01], capitales: true, danse: true, ombre: true, craie: true, trait: 1, tu: true },
    burger: { nom: 'Burger, à l’américaine', essai: 'Smash burger', lien: 'L’enseigne d’un diner américain.', police: 'Shrikhand', taille: 1.16, espace: [0.01, 0], capitales: false, ombre: true, trait: 1, tu: true },
    pizza: { nom: 'Pizzeria, italien', essai: 'Margherita', lien: 'L’enseigne peinte d’une trattoria.', police: 'Galada', taille: 1.34, espace: [0.01, 0], capitales: false, trait: 0.8 },
    asie: { nom: 'Asiatique', essai: 'Ramen', lien: 'Un titre de manga, avec une ombre de néon.', police: 'Reggae One', taille: 1.2, espace: [0.04, 0.02], capitales: true, ombre: true, trait: 0.95 },
    orient: { nom: 'Classe, orientale', essai: 'Couscous', lien: 'Tracé à la plume et doré.', police: 'Aref Ruqaa', taille: 1.22, espace: [0.01, 0], capitales: false, dore: true, trait: 0.8 },
    afrique: { nom: 'Africain, antillais', essai: 'Mafé', lien: 'Une écriture dessinée au Nigeria.', police: 'Ojuju', taille: 1.18, espace: [0.03, 0.01], capitales: true, trait: 1 },
    grill: { nom: 'Grill, viande au feu', essai: 'Côte de bœuf', lien: 'L’enseigne d’un saloon.', police: 'Rye', taille: 1.08, espace: [0.04, 0.01], capitales: true, trait: 0.9 },
    cafe: { nom: 'Café, brunch', essai: 'Pancakes', lien: 'Rond et moelleux.', police: 'Caprasimo', taille: 1.12, espace: [0, -0.01], capitales: false, trait: 0.8 },
    bistrot: { nom: 'Classe, bistrot', essai: 'Magret', lien: 'Le menu imprimé d’une brasserie.', police: 'Young Serif', taille: 1.16, espace: [0, -0.01], capitales: false, trait: 0.72 },
    moderne: { nom: 'Moderne', essai: 'Poke bowl', lien: 'Large et net, sans décor.', police: 'Syne', taille: 0.92, espace: [-0.01, -0.03], capitales: false, net: true, trait: 0.75 },
    chef: { nom: 'Table de chef', essai: 'Saint-Jacques', lien: 'Fin, comme un menu dégustation.', police: 'Instrument Serif', taille: 1.36, espace: [-0.005, -0.02], capitales: false, net: true, trait: 0.55 },
    deco: { nom: 'Chic, années 30', essai: 'Homard', lien: 'Une affiche des années 30.', police: 'Limelight', taille: 1.06, espace: [0.06, 0.02], capitales: true, net: true, dore: true, trait: 0.6 },
    palace: { nom: 'Très classe', essai: 'Truffe noire', lien: 'Des capitales fines, comme gravées.', police: 'Della Respira', taille: 0.94, espace: [0.16, 0.05], capitales: true, net: true, dore: true, trait: 0.5 },
    mexique: { nom: 'Mexicain', essai: 'Nachos', lien: 'Une affiche de cantina, usée par le soleil.', police: 'Frijole', taille: 0.98, espace: [0.01, 0], capitales: true, dore: true, trait: 1, tu: true },
    inde: { nom: 'Indien', essai: 'Biryani', lien: 'Les traits d’un vieux manuscrit indien.', police: 'Jaini', taille: 1.7, espace: [0.02, 0], capitales: false, dore: true, trait: 0.85 },
    grec: { nom: 'Grec', essai: 'Moussaka', lien: 'Taillé comme les lettres grecques.', police: 'Caesar Dressing', taille: 1.2, espace: [0.03, 0.01], capitales: true, trait: 0.9 },
    mer: { nom: 'Fruits de mer', essai: 'Huîtres', lien: 'Le pochoir d’une caisse d’huîtres.', police: 'Saira Stencil One', taille: 1.1, espace: [0.03, 0], capitales: true, trait: 0.85 },
    creperie: { nom: 'Crêperie', essai: 'Crêpe', lien: 'Du chocolat fondu qui coule.', police: 'Fondant', reflet: 'Fondant Reflet', petits: ['Chango', 0.92], taille: 1.5, espace: [0.01, 0], capitales: false, trait: 1.1 },
    taverne: { nom: 'Taverne, bière', essai: 'Choucroute', lien: 'L’étiquette d’une vieille bière.', police: 'Pirata One', taille: 1.36, espace: [0.02, 0], capitales: false, trait: 0.85 },
    glacier: { nom: 'Glacier', essai: 'Vanille', lien: 'Rond comme des boules de glace.', police: 'Cherry Bomb One', taille: 1.18, espace: [0.01, 0], capitales: false, ombre: 'grand', trait: 1 },
    bar: { nom: 'Bar, cocktails', essai: 'Mojito', lien: 'Les tubes de néon d’une enseigne.', police: 'Monoton', petits: ['Tilt Neon', 1.14], neon: true, taille: 1.16, espace: [0.02, 0.01], capitales: true, dore: true, net: true, trait: 0.8 },
  };
  const DEFAUT = 'street';
  // inclinaison (degrés), décalage et taille de chaque lettre ; la suite recommence toutes les neuf lettres
  const DANSE = [[-4, 0, 1.12], [3, -0.06, 0.94], [-2, 0.04, 1.04], [4.4, -0.035, 0.91], [-3.2, 0.055, 1.09], [2.2, -0.06, 0.94], [-4.2, 0.025, 1.06], [3.4, -0.03, 0.93], [-1.6, 0.05, 1.1]];
  const CREUX = 0.05, OMBRE = 0.11, GRAIN = 300, REFLET = 'rgb(255 244 224/.85)';   // l'ombre commence après un filet de fond (en em) ; taille du grain (px)
  let actuel = null, teintes = {}, grain = null;

  // les lettres se posent une par une quand elles bougent ou quand elles ont une ombre
  const uneParUne = (id) => !!(STYLES[id]?.danse || STYLES[id]?.ombre || STYLES[id]?.reflet);
  const danse = (id, lettre, i) => (STYLES[id]?.danse && /[\p{L}\p{N}]/u.test(lettre) ? DANSE[i % DANSE.length] : [0, 0, 1]);
  const clarte = (h) => { const m = /^#(..)(..)(..)$/.exec(h); return m ? (0.299 * parseInt(m[1], 16) + 0.587 * parseInt(m[2], 16) + 0.114 * parseInt(m[3], 16)) / 255 : 0; };

  // Le grain vient de la photo de l'ardoise : la craie accroche les reliefs et saute les creux.
  async function preparerGrain() {
    if (grain) return; const c = grain = document.createElement('canvas'), l = c.width = c.height = GRAIN * 2, x = c.getContext('2d', { willReadFrequently: true });
    const im = new Image(); im.src = new URL('ardoise/ardoise.webp', base).href; await im.decode();
    x.drawImage(im, 0, 0, l, l);
    const d = x.getImageData(0, 0, l, l), v = d.data, lum = new Uint16Array(l * l);
    for (let i = 0; i < lum.length; i++) lum[i] = v[4 * i] + v[4 * i + 1] + v[4 * i + 2];
    const tri = lum.slice().sort(), bas = tri[Math.floor(tri.length * 0.03)], haut = tri[Math.floor(tri.length * 0.27)];
    for (let i = 0; i < lum.length; i++) { const k = Math.max(0, Math.min(1, (lum[i] - bas) / (haut - bas))); v[4 * i] = v[4 * i + 1] = v[4 * i + 2] = 255; v[4 * i + 3] = 255 * k * k * (3 - 2 * k); }
    x.putImageData(d, 0, 0); grain.pret = true;
    c.toBlob((b) => document.documentElement.style.setProperty('--lt-grain', `url(${URL.createObjectURL(b)})`));
  }

  // Pose un style sur un élément et tout ce qu'il contient.
  function habiller(el, id, { papier, accent }) {
    const s = STYLES[id], c = el.classList, v = { '--noms': `"${s.police}","Figtree",system-ui,sans-serif`, '--k-nom': s.taille, '--e-nom': s.espace[0] + 'em', '--g-nom': 400, '--casse-nom': s.capitales ? 'uppercase' : 'none', '--lt-papier': papier, '--lt-accent': accent };
    c.add('lt-noms'); for (const k in STYLES) c.toggle('lt-' + k, k === id); c.toggle('lt-ombre', !!s.ombre); c.toggle('lt-grain', !!s.craie); for (const k in v) el.style.setProperty(k, v[k]);
    if (s.craie) preparerGrain().catch(() => c.remove('lt-grain'));
  }

  // Le style de la page : celui de l'adresse (essai, ou page ouverte depuis une carte), sinon celui du restaurant.
  const Q = new URLSearchParams(location.search), couleur = (n) => (/^[0-9a-f]{6}$/i.test(Q.get(n) || '') ? '#' + Q.get(n) : null);
  function regler({ style, papier, accent, encre } = {}) {
    actuel = [Q.get('style'), style, DEFAUT].find((k) => Object.hasOwn(STYLES, k || ''));
    teintes = { papier: papier || '#15161a', accent: accent || couleur('accent') || '#ffed00', encre: encre || '#ffffff' };
    habiller(document.documentElement, actuel, teintes);
    // le grand nom se dessine sur un canvas, qui n'attend pas les polices : on les charge tout de suite
    for (const p of [STYLES[actuel].police, STYLES[actuel].reflet]) if (p) document.fonts.load(`400 40px "${p}"`).catch(() => {});
  }

  // Le texte entier reste lisible par les lecteurs d'écran ; les lettres découpées ne sont que pour l'œil.
  function ecrire(el, texte, id = actuel) {
    if (!uneParUne(id)) { el.textContent = texte; return; }
    const lu = document.createElement('span'), vues = document.createElement('em'); lu.className = 'lt-lu'; lu.textContent = texte; vues.className = 'lt'; vues.setAttribute('aria-hidden', 'true');
    let n = 0;
    String(texte).split(/(\s+)/).forEach((mot) => {
      if (!mot.trim()) { vues.append(mot); return; }
      const m = document.createElement('i');
      [...mot].forEach((c, i) => { const b = document.createElement('b'), [r, y, z] = danse(id, c, i); b.textContent = c; if (STYLES[id].reflet) b.dataset.c = c; b.style.cssText = `--r:${r}deg;--y:${y}em;--z:${z};--n:${n++}`; m.append(b); });
      vues.append(m);
    });
    el.replaceChildren(lu, vues);
  }

  // Une ligne du grand nom, centrée en cx et posée sur la ligne de base y. La police et l'espace entre les lettres sont déjà réglés dans x.
  function dessiner(x, texte, cx, y, s, encre) {
    const w = x.measureText(texte).width, L = [...texte], { papier, accent } = teintes; let avant = '', i = 0;
    x.save(); x.textAlign = 'left'; x.textBaseline = 'alphabetic';
    for (const c of L) {
      if (!c.trim()) { avant += c; i = 0; continue; }
      const lc = x.measureText(c).width, x0 = cx - w / 2 + x.measureText(avant + c).width - lc, [r, dy, z] = danse(actuel, c, i++); avant += c;
      const poser = (d, couleur) => { x.save(); x.translate(x0 + lc / 2 + d * s, y + (dy - 0.36 + d) * s); x.rotate(r * Math.PI / 180); x.scale(z, z); x.fillStyle = couleur; x.fillText(c, -lc / 2, 0.36 * s); x.restore(); };
      if (STYLES[actuel].ombre) for (let d = OMBRE; d > 0; d -= 0.006) poser(d, d > CREUX ? accent : papier);
      poser(0, encre); const { police, reflet } = STYLES[actuel]; if (reflet) { x.save(); x.font = x.font.replace(police, reflet); poser(0, REFLET); x.restore(); }
    }
    x.restore();
  }
  // Le grain de la craie, à passer une fois quand toutes les lignes sont dessinées.
  function frotter(x, s) {
    if (!STYLES[actuel].craie || !grain?.pret) return;
    const p = x.createPattern(grain, 'repeat'), k = s / 190; p.setTransform(new DOMMatrix().scale(k, k));
    x.save(); x.globalCompositeOperation = 'destination-in'; x.fillStyle = p; x.fillRect(0, 0, x.canvas.width, x.canvas.height); x.restore();
  }

  // Ce qui a été retouché, dit au client partout où il voit le plat en 3D. La seule IA du calcul est le détourage : ne pas en promettre plus ni moins.
  const MENTION = '* Vrai plat scanné. Image retouchée automatiquement, avec un peu d’IA pour le détourage.';
  // Le ton suit aussi le standing : la même phrase, au client qu'on tutoie ou qu'on vouvoie.
  const dit = (tu, vous) => (STYLES[actuel]?.tu ? tu : vous);
  // La couleur d'accent du restaurant, quand le style s'en sert et qu'elle se lit sur le fond.
  const or = (id, { papier, accent }) => (STYLES[id].dore && Math.abs(clarte(accent) - clarte(papier)) > 0.25 ? accent : null);
  // Ce que la scène 3D doit savoir du style.
  function scene() {
    const s = STYLES[actuel]; if (!s) return null;
    return { police: `"${s.police}","Figtree",system-ui,sans-serif`, gras: 400, espace: s.espace[1], capitales: s.capitales, danse: uneParUne(actuel), trait: s.trait, net: !!s.net, or: or(actuel, teintes) };
  }

  const base = document.currentScript.src, pas = (l, c) => l.map((d) => `${d}em ${d}em 0 ${c}`).join(',');
  const st = document.createElement('style');
  st.textContent = `.lt-noms .ing-calque{--ing-police:var(--noms);--ing-gras:400;--ing-espace:var(--e-nom);--ing-casse:var(--casse-nom);--ing-taille:calc(min(17px,4.5vw)*var(--k-nom))}
.lt,.lt i{font-style:normal}.lt{word-spacing:.16em}.lt i,.lt b{display:inline-block;white-space:nowrap}.lt b{font-weight:inherit;transform:translateY(var(--y)) rotate(var(--r)) scale(var(--z))}
.lt-lu{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.lt-ombre .lt{text-shadow:${pas([0.018, 0.034, 0.05], 'var(--lt-papier)')},${pas([0.065, 0.08, 0.095, 0.11], 'var(--lt-accent)')}}
.lt-ombre .ing-nom .lt{text-shadow:${pas([0.03, 0.055], 'var(--lt-papier)')},${pas([0.08, 0.105, 0.13], 'var(--lt-accent)')},var(--ing-ombre,0 0 transparent)}
/* en petit, les creux restent à demi peints : le nom se lit d'un coup d'œil */
.lt-grain .lt{display:block;width:fit-content;padding:.3em .2em;margin:-.3em -.2em;-webkit-mask:var(--lt-grain,none) 0 0/${GRAIN}px,linear-gradient(rgb(0 0 0/.45),rgb(0 0 0/.45));mask:var(--lt-grain,none) 0 0/${GRAIN}px,linear-gradient(rgb(0 0 0/.45),rgb(0 0 0/.45))}
.lt-pose .lt b,.ing-nom.ecrit .lt b{animation:lt-pose .42s cubic-bezier(.2,1.5,.4,1) calc(var(--n)*32ms) backwards}
/* l'astérisque après le nom du plat, et sa phrase */
.lt-ast{position:absolute;margin:-.1em 0 0 .16em;font:400 .8em/1.15 "Figtree",system-ui,sans-serif;letter-spacing:0;opacity:.8}.lt-grain :has(>.lt-ast) .lt{display:inline-block}
@keyframes lt-pose{from{opacity:0;transform:translateY(calc(var(--y) - .55em)) rotate(calc(var(--r)*-3)) scale(calc(var(--z)*1.25))}}
.lt-palace .ing-nom.ecrit span{transition:clip-path 1.15s cubic-bezier(.3,0,.1,1),opacity .9s ease-out}
@media (prefers-reduced-motion:reduce){.lt-pose .lt b,.ing-nom.ecrit .lt b{animation:none}.lt-palace .ing-nom.ecrit span{transition:none}}`;
  const PETITS = ':is(.ing-calque,.fait,.tour-nom,.nom,h1)';
  for (const [k, { petits, ombre, reflet }] of Object.entries(STYLES)) {
    if (reflet) st.textContent += `.lt-${k}>.lt{text-shadow:none}.lt-${k} .lt b{position:relative}.lt-${k} .lt b::after{content:attr(data-c);position:absolute;left:0;top:0;font-family:"${reflet}";color:${REFLET}}.lt-${k} ${PETITS} .lt b::after{content:none}`;
    if (ombre === 'grand') st.textContent += `.lt-${k} ${PETITS} .lt{text-shadow:none}.lt-${k} .ing-calque .ing-nom .lt{text-shadow:var(--ing-ombre,none)}`;
    if (petits) st.textContent += `.lt-${k} ${PETITS}{--noms:"${petits[0]}","Figtree",system-ui,sans-serif;--k-nom:${petits[1]}}`;
  }
  document.head.append(st);
  window.Lettrage = {
    STYLES, DEFAUT, MENTION, or, dit, clarte, danse, regler, habiller, ecrire, dessiner, frotter, scene,
    // à ajouter à l'adresse d'une autre page pour qu'elle garde le même style
    get suite() { return `&style=${actuel}&accent=${teintes.accent.slice(1)}`; },
  };
})();
