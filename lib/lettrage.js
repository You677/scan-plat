// Lettrage des noms d'ingrédients et du plat ouvert (la carte du restaurant, elle, garde toujours sa propre police).
// Les lettres dansent un peu, comme peintes à la main sur une devanture. Trois effets : « craie » (le grain de l'ardoise mange
// la peinture), « enseigne » (ombre décalée dans la couleur d'accent), « bistrot » (les deux).
// ecrire() sert aux textes de la page, dessiner() au grand nom posé dans la scène 3D : même dessin des deux côtés.
(() => {
  const SITE = { police: '', effet: '' };   // l'écriture de tout le site, quand un restaurant n'en choisit pas une autre
  // taille par rapport à Figtree (n), espace entre les lettres (e), et dans le grand nom derrière l'ingrédient (g)
  const POLICES = { Anton: { n: 1.22, e: 0.035, g: 0.01 }, Rakkas: { n: 1.24, e: 0.03, g: 0.01 }, Marhey: { n: 1.14, e: 0.035, g: 0.01 } };
  const EFFETS = { craie: { craie: true }, enseigne: { ombre: true }, bistrot: { craie: true, ombre: true } };
  // inclinaison (degrés), décalage et taille de chaque lettre ; la suite recommence toutes les neuf lettres
  const DANSE = [[-4, 0, 1.12], [3, -0.06, 0.94], [-2, 0.04, 1.04], [4.4, -0.035, 0.91], [-3.2, 0.055, 1.09], [2.2, -0.06, 0.94], [-4.2, 0.025, 1.06], [3.4, -0.03, 0.93], [-1.6, 0.05, 1.1]];
  const CREUX = 0.05, OMBRE = 0.11, GRAIN = 300;   // l'ombre commence après un filet de fond (en em) ; taille du grain (px)
  let effet = null, canevas = null, papier = '#15161a', accent = '#ffed00', grain = null;

  const danse = (lettre, i) => (/[\p{L}\p{N}]/u.test(lettre) ? DANSE[i % DANSE.length] : [0, 0, 1]);

  // Le grain vient de la photo de l'ardoise : la craie accroche les reliefs et saute les creux.
  async function preparerGrain() {
    const im = new Image(); im.src = new URL('ardoise/ardoise.webp', base).href; await im.decode();
    const c = document.createElement('canvas'), l = c.width = c.height = GRAIN * 2, x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(im, 0, 0, l, l);
    const d = x.getImageData(0, 0, l, l), v = d.data, lum = new Uint16Array(l * l);
    for (let i = 0; i < lum.length; i++) lum[i] = v[4 * i] + v[4 * i + 1] + v[4 * i + 2];
    const tri = lum.slice().sort(), bas = tri[Math.floor(tri.length * 0.03)], haut = tri[Math.floor(tri.length * 0.27)];
    for (let i = 0; i < lum.length; i++) { const k = Math.max(0, Math.min(1, (lum[i] - bas) / (haut - bas))); v[4 * i] = v[4 * i + 1] = v[4 * i + 2] = 255; v[4 * i + 3] = 255 * k * k * (3 - 2 * k); }
    x.putImageData(d, 0, 0); grain = c;
    c.toBlob((b) => document.documentElement.style.setProperty('--lt-grain', `url(${URL.createObjectURL(b)})`));
  }

  // « &noms=Marhey&effet=craie » dans l'adresse : essayer une écriture sans rien changer pour les clients.
  const Q = new URLSearchParams(location.search), essai = POLICES[Q.get('noms') || Q.get('titres')]?.n ? { police: Q.get('noms') || Q.get('titres'), effet: Q.get('effet') || '' } : null;
  function regler(o = {}) {
    const choix = essai || (o.police ? o : SITE), p = POLICES[choix.police], r = document.documentElement;
    effet = EFFETS[choix.effet] || null; papier = o.papier || papier; accent = o.accent || accent;
    canevas = p ? { police: `"${choix.police}","Figtree",system-ui,sans-serif`, gras: 400, espace: p.g } : null; r.classList.toggle('lt-noms', !!p);
    if (p) for (const [n, v] of [['--noms', canevas.police], ['--k-nom', p.n], ['--e-nom', p.e + 'em'], ['--g-nom', 400]]) r.style.setProperty(n, v);
    r.classList.toggle('lt-craie', !!effet?.craie); r.classList.toggle('lt-ombre', !!effet?.ombre);
    r.style.setProperty('--lt-papier', papier); r.style.setProperty('--lt-accent', accent);
    if (effet?.craie && !grain) preparerGrain().catch(() => r.classList.remove('lt-craie'));
  }

  // Le texte entier reste lisible par les lecteurs d'écran ; les lettres découpées ne sont que pour l'œil.
  function ecrire(el, texte) {
    if (!effet) { el.textContent = texte; return; }
    const lu = document.createElement('span'), vues = document.createElement('em'); lu.className = 'lt-lu'; lu.textContent = texte; vues.className = 'lt'; vues.setAttribute('aria-hidden', 'true');
    let n = 0;
    String(texte).split(/(\s+)/).forEach((mot) => {
      if (!mot.trim()) { vues.append(mot); return; }
      const m = document.createElement('i');
      [...mot].forEach((c, i) => { const b = document.createElement('b'), [r, y, z] = danse(c, i); b.textContent = c; b.style.cssText = `--r:${r}deg;--y:${y}em;--z:${z};--n:${n++}`; m.append(b); });
      vues.append(m);
    });
    el.replaceChildren(lu, vues);
  }

  // Une ligne centrée en cx, posée sur la ligne de base y. La police et l'espace entre les lettres sont déjà réglés dans x.
  function dessiner(x, texte, cx, y, s, encre) {
    const w = x.measureText(texte).width, L = [...texte]; let avant = '', i = 0;
    x.save(); x.textAlign = 'left'; x.textBaseline = 'alphabetic';
    for (const c of L) {
      if (!c.trim()) { avant += c; i = 0; continue; }
      const lc = x.measureText(c).width, x0 = cx - w / 2 + x.measureText(avant + c).width - lc, [r, dy, z] = danse(c, i++); avant += c;
      const poser = (d, couleur) => { x.save(); x.translate(x0 + lc / 2 + d * s, y + (dy - 0.36 + d) * s); x.rotate(r * Math.PI / 180); x.scale(z, z); x.fillStyle = couleur; x.fillText(c, -lc / 2, 0.36 * s); x.restore(); };
      if (effet?.ombre) for (let d = OMBRE; d > 0; d -= 0.006) poser(d, d > CREUX ? accent : papier);
      poser(0, encre);
    }
    x.restore();
  }
  // À faire une fois, quand toutes les lignes sont dessinées.
  function frotter(x, s) {
    if (!effet?.craie || !grain) return;
    const p = x.createPattern(grain, 'repeat'), k = s / 190; p.setTransform(new DOMMatrix().scale(k, k));
    x.save(); x.globalCompositeOperation = 'destination-in'; x.fillStyle = p; x.fillRect(0, 0, x.canvas.width, x.canvas.height); x.restore();
  }

  const base = document.currentScript.src, pas = (l, c) => l.map((d) => `${d}em ${d}em 0 ${c}`).join(',');
  const st = document.createElement('style');
  st.textContent = `.lt-noms .ing-calque{--ing-police:var(--noms);--ing-gras:400;--ing-espace:var(--e-nom);--ing-taille:calc(min(17px,4.5vw)*var(--k-nom))}
.lt,.lt i{font-style:normal}.lt{word-spacing:.16em}.lt i,.lt b{display:inline-block;white-space:nowrap}.lt b{font-weight:inherit;transform:translateY(var(--y)) rotate(var(--r)) scale(var(--z))}
.lt-lu{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.lt-ombre .lt{text-shadow:${pas([0.018, 0.034, 0.05], 'var(--lt-papier)')},${pas([0.065, 0.08, 0.095, 0.11], 'var(--lt-accent)')}}
.lt-ombre .ing-nom .lt{text-shadow:${pas([0.03, 0.055], 'var(--lt-papier)')},${pas([0.08, 0.105, 0.13], 'var(--lt-accent)')},var(--ing-ombre,0 0 transparent)}
/* en petit, les creux restent à demi peints : le nom se lit d'un coup d'œil */
.lt-craie .lt{display:block;width:fit-content;padding:.3em .2em;margin:-.3em -.2em;-webkit-mask:var(--lt-grain,none) 0 0/${GRAIN}px,linear-gradient(rgb(0 0 0/.45),rgb(0 0 0/.45));mask:var(--lt-grain,none) 0 0/${GRAIN}px,linear-gradient(rgb(0 0 0/.45),rgb(0 0 0/.45))}
.lt-pose .lt b,.ing-nom.ecrit .lt b{animation:lt-pose .42s cubic-bezier(.2,1.5,.4,1) calc(var(--n)*32ms) backwards}
@keyframes lt-pose{from{opacity:0;transform:translateY(calc(var(--y) - .55em)) rotate(calc(var(--r)*-3)) scale(calc(var(--z)*1.25))}}
@media (prefers-reduced-motion:reduce){.lt-pose .lt b,.ing-nom.ecrit .lt b{animation:none}}`;
  document.head.append(st);
  window.Lettrage = { regler, ecrire, dessiner, frotter, get actif() { return !!effet; }, get canevas() { return canevas; }, suite: essai ? `&noms=${essai.police}&effet=${essai.effet}` : '' };
  regler();
})();
