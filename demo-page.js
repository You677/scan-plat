// Préparer une démo : la carte d'un resto (PDF), son ambiance, un plat filmé avec ses ingrédients, puis un QR code à lui faire scanner.
// Le calcul de la 3D part dès que les photos du film sont prêtes, pendant qu'on montre encore les ingrédients du doigt.
(() => {
const $ = (i) => document.getElementById(i);
const el = (t, o = {}, ...k) => { const x = document.createElement(t); for (const c in o) c === 'class' ? x.className = o[c] : c in x ? x[c] = o[c] : x.setAttribute(c, o[c]); x.append(...k.filter((y) => y != null)); return x; };
const montre = (id, oui) => $(id).classList.toggle('hide', !oui);
const copie = (o) => JSON.parse(JSON.stringify(o));
const PAQUET = 36;      // photos par paquet : le premier part pendant que les dernières photos se préparent
// sans PDF, la carte prend les couleurs d'une carte d'essai de la même ambiance
let modeles = null; const MODELES = { street: 'essai', craie: 'essai', orient: 'essai-orient', bistrot: 'essai-bistrot', palace: 'essai-palace' };

/* La démo en cours. carte : la carte telle qu'elle est sortie du PDF ; plat : { id, cree, etat, paquets } une fois filmé ;
   faits : [{ nom, vue, chemin }] les ingrédients montrés du doigt ; passes : ceux qu'on ne voit pas ; vieux : films refaits, à retirer. */
let D = null, M = null, T = null, arreter = () => {};
const vide = () => ({ id: Demo.nouvelId(), cle: Coffre.nouvelleCle(), cree: new Date().toISOString(), carte: null, fichiers: new Map(), sansPdf: false, choix: null, style: '', sur: false, plat: null, film: null, vue: 0, faits: [], passes: [], vieux: [], attente: null, enLigne: false, change: false });

// ---------- la devanture, derrière tout l'écran (lib/devanture.js) : elle prend le nom, les couleurs, la carte et le plat du resto dès qu'on les a ----------
const COUSCOUS = { modele: 'plats/couscous-s9sf.glb', leger: 'plats/vignettes/couscous-s9sf.glb' }, vitrine = $('vitrine'), comptoir = $('comptoir'), corps = $('corps');      // le plat d'exemple, avant le sien
let V = null, Vit = null, enVitrine = { plat: Demo.lien() ? undefined : COUSCOUS }, regard = '', filmeEnCours = false, etape = 'nom';
const prete = import('./lib/devanture.js?v=1').then((m) => { Vit = m; V = m.creer(vitrine, { mesure: visible }); garnir(); cadrer(); peindre(); }).catch((e) => { console.error(e); vitrine.classList.add('sans'); garnir(); });
// ce qu'on en voit : ce qui dépasse au-dessus du comptoir
const large = matchMedia('(min-width:900px)');
function visible(h) { return $('affiche').open ? (large.matches ? h : $('affiche').querySelector('.c').offsetTop + 76) : large.matches ? h : Math.max(120, comptoir.getBoundingClientRect().top - vitrine.getBoundingClientRect().top + 34); }
const VUE = { nom: () => (nomResto() ? 'nom' : 'rue'), carte: () => (D.carte ? 'carte' : 'rue'), plat: () => 'plat', pret: () => 'rue', mes: () => 'rue' };
function cadrer() { if (!V || !D) return; V.hauteur(); if (!$('affiche').open) V.viser(regard || VUE[etape]()); }
// un moment à regarder : le bas de l'écran s'efface, la devanture prend toute la place, puis on revient au travail
let fin = 0; function regarder(v, duree) { regard = v; comptoir.classList.toggle('efface', !!V); cadrer(); clearTimeout(fin); fin = setTimeout(() => { regard = ''; comptoir.classList.remove('efface'); cadrer(); }, duree); }
{ const o = new ResizeObserver(cadrer); o.observe(comptoir); o.observe($('affiche').querySelector('.c')); }
const veiller = () => { if (V) V.dormir(filmeEnCours || $('grand').open || (document.documentElement.classList.contains('libre') && !large.matches && !$('affiche').open)); };
// le clavier du téléphone : tout remonte au-dessus de lui
if (window.visualViewport) { const vv = visualViewport, suivreClavier = () => { const r = document.documentElement, H = r.clientHeight, bas = Math.max(0, H - vv.offsetTop - vv.height), ouvert = vv.scale < 1.05 && bas + vv.offsetTop > 120; r.style.setProperty('--bas', (ouvert ? bas : 0) + 'px'); r.style.setProperty('--decale', (ouvert ? vv.offsetTop : 0) + 'px'); r.classList.toggle('clavier', ouvert); cadrer(); }; vv.addEventListener('resize', suivreClavier); vv.addEventListener('scroll', suivreClavier); }
function aller(e) { if (e === etape) return; etape = e; regard = ''; clearTimeout(fin); comptoir.classList.remove('efface'); comptoir.dataset.etape = e; corps.scrollTop = 0; dessiner(); }
document.querySelectorAll('#etapes button').forEach((b) => { b.onclick = () => aller(b.dataset.vers); });
$('versMes').onclick = () => aller(etape === 'mes' ? 'nom' : 'mes');
$('suite').onclick = () => { if (etape === 'nom') aller('carte'); else aller('plat'); };
// les lettres de l'enseigne : la police et la couleur de sa carte, assez claires pour s'allumer
function tube(c) {
  const n = parseInt(String(c || '').replace('#', ''), 16); if (!/^#[0-9a-f]{6}$/i.test(c || '')) return ''; let [R, G, B] = [n >> 16, n >> 8 & 255, n & 255].map((v) => v / 255); const a = Math.max(R, G, B), b = Math.min(R, G, B); if (a - b < 0.16) return '';
  const l = (a + b) / 2, k = l < 0.62 ? (0.62 - l) / (1 - l) : 0; [R, G, B] = [R, G, B].map((v) => { const f = a > 0 ? v / a : v; return f + (1 - f) * (0.2 + 0.5 * k); }); return '#' + [R, G, B].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
}
// la laque de la devanture : la couleur de sa carte, foncée comme une vraie peinture de boutique ; sans couleur franche, une laque noire
function laque(t) {
  for (const c of [t.fond, t.accent, t.titres]) {
    if (!/^#[0-9a-f]{6}$/i.test(c || '')) continue; const n = parseInt(c.slice(1), 16), [R, G, B] = [n >> 16, n >> 8 & 255, n & 255].map((v) => v / 255), a = Math.max(R, G, B), b = Math.min(R, G, B), d = a - b, l = (a + b) / 2, s = d / (1 - Math.abs(2 * l - 1) || 1); if (d < 0.07 || s < 0.2) continue;
    const h = 60 * (a === R ? ((G - B) / d + 6) % 6 : a === G ? (B - R) / d + 2 : (R - G) / d + 4); if (h > 32 && h < 75) continue;      // l'or et le jaune vont à l'enseigne
    return `hsl(${h.toFixed(0)}, ${Math.round(Math.min(0.58, Math.max(0.34, s)) * 100)}%, ${Math.round(Math.min(0.3, Math.max(0.22, l)) * 100)}%)`;
  }
  return '#22262d';
}
function enseigne() {
  const t = D.carte && D.carte.theme; if (!t) return { police: '', gras: 800, couleur: '', laque: '' }; const l = laque(t);
  return D.sansPdf ? { police: `"${Lettrage.STYLES[D.style].police}"`, gras: 400, couleur: tube(t.accent), laque: l } : { police: `"${t.police_titre || 'Figtree'}"`, gras: t.titre_gras === false ? 400 : 700, couleur: tube(t.titres) || tube(t.accent), laque: l };
}
function garnir() {
  if (!V) { if (vitrine.classList.contains('sans')) $('enseigne').textContent = nomResto(); return; } if (!D || $('affiche').open) return;
  V.maj({ nom: nomResto(), ...enseigne(), ...enVitrine });
}
// sa carte, repeinte quand elle change ; son QR code, une fois la démo en ligne
let versPeindre = 0, carteVue = ''; function peindre() { clearTimeout(versPeindre); versPeindre = setTimeout(async () => {
  if (!V) return; const c = D.carte && (!D.sansPdf || saisi().nom) ? carteComplete(true) : null, code = c ? JSON.stringify([c.nom, c.theme, c.categories.slice(0, 6)]) : ''; if (code === carteVue) return; carteVue = code;
  const toile = c && await Vit.peindreCarte(c, (n) => { const b = D.fichiers.get(n); return b ? Coffre.adresse(b) : n; }); if (code !== carteVue) return; enVitrine.carte = toile; garnir();
}, 300); }
const qrEnVitrine = () => prete.then(() => { if (V) { enVitrine.qr = Vit.peindreQr(qrDe(D)); garnir(); } });
const qrDe = (d) => { const q = qrcode(0, 'M'); q.addData(Depot.SITE + Demo.adresse(d)); q.make(); return q; };
// son plat : les photos du film dès qu'elles sont là, puis la 3D
async function platEnVitrine() {
  const P = D.plat; if (!P) { enVitrine.plat = COUSCOUS; return garnir(); }
  if (P.etat === 'pret') { const m = `plats/${P.id}.glb`; const b = await Depot.base(m); if (D.plat === P) enVitrine.plat = { modele: b + m }; }
  else if (D.film) enVitrine.plat = { tour: Coffre.adresse(D.film.tour), n: D.film.n, colonnes: D.film.colonnes };
  else if (D.attente && !P.photos) { P.photos = true; const f = await Demo.photos(D, P.id).catch(() => null); if (f && D.plat === P && P.etat !== 'pret') enVitrine.plat = { tour: f.tour, n: D.attente.n, colonnes: D.attente.colonnes }; }
  garnir();
}
vitrine.addEventListener('click', (e) => { if (!e.target.closest('a') && !nomResto() && !$('affiche').open) $('nom').focus(); });

// ---------- sa carte ----------
const nomResto = () => $('nom').value.trim();
$('nom').oninput = () => { modifie(); $('luNom').textContent = nomResto(); garnir(); peindre(); };
$('nom').onfocus = () => { regard = 'nom'; cadrer(); }; $('nom').onblur = () => { regard = ''; cadrer(); }; $('nom').onkeydown = (e) => { if (e.key === 'Enter') { $('nom').blur(); if (nomResto() && !D.carte) aller('carte'); } };
$('pdf').onchange = async () => {
  const f = $('pdf').files[0]; $('pdf').value = ''; if (!f) return;
  const fil = $('filCarte').firstChild; let part = 6; const dire = (t, c = '') => { $('msgCarte').textContent = t; $('msgCarte').className = 'msg ' + c; };
  dire('J’ouvre le PDF…'); montre('filCarte', true); fil.style.width = part + '%';
  try {
    const { lireCarte } = await import('./lib/importe-pdf.js?v=6');
    const o = await lireCarte(new Uint8Array(await f.arrayBuffer()), (t) => { dire(t); part += (94 - part) * 0.12; fil.style.width = part + '%'; });
    Object.assign(D, { carte: o.resto, fichiers: o.fichiers, sansPdf: false, choix: null, sur: false }); if (!nomResto()) $('nom').value = o.resto.nom || '';
    dire(''); ambiance(); modifie(); dessiner(); garnir(); regarder('rue', 3400);      // la devanture se repeint et l'enseigne s'allume, puis on s'approche de sa carte
  } catch (e) {
    console.error(e);
    dire(e.code === 'photo' ? 'Cette carte est une photo rangée dans un PDF : je ne peux pas lire son texte. Demande au resto le PDF envoyé à l’imprimeur, ou continue avec « Pas de PDF ».'
      : e.code === 'vide' ? 'Je n’ai pas trouvé de plats dans ce PDF. Essaie avec un autre fichier, ou continue avec « Pas de PDF ».' : 'Ce PDF ne s’ouvre pas. Essaie avec un autre fichier.', 'ko');
  } finally { montre('filCarte', false); }
};
$('sansPdf').onclick = async () => {
  modeles = modeles || Object.fromEntries(await Promise.all(Object.entries(MODELES).map(async ([s, r]) => { const t = { ...(await Depot.json(`restos/${r}.json`)).theme }; delete t.enseigne; return [s, t]; })));
  Object.assign(D, { carte: { nom: '', theme: {}, categories: [{ nom: 'À la carte', plats: [] }] }, fichiers: new Map(), sansPdf: true, choix: null, sur: false }); ambiance(); modifie(); if (nomResto()) { regarder('rue', 2200); setTimeout(() => aller('plat'), 2200); } else { aller('nom'); $('nom').focus(); }
};
$('autrePdf').onclick = () => { D.carte = null; dessiner(); peindre(); };

// ---------- son ambiance : choisie d'après la carte, avec une question seulement s'il y a un doute ----------
const guillemets = (l) => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' et ' + l[l.length - 1];
function ambiance() {
  const A = Ambiance.choisir(D.sansPdf ? { nom: nomResto(), categories: [{ nom: '', plats: [saisi()] }] } : { ...D.carte, nom: nomResto() });
  D.avis = A; if (!D.sur) { D.style = A.style; D.question = !!A.doute; } habiller();
}
function habiller() {
  if (D.sansPdf && modeles) D.carte.theme = { ...modeles[D.style] };
  D.carte.theme.style_noms = D.style; const t = D.carte.theme; Lettrage.regler({ style: D.style, papier: t.fond, accent: t.accent, encre: t.texte }); dessinerStyle(); peindre(); garnir();
}
const fondDe = (t) => { const p = t.fond || '#15161a', b = t.fond_image && D.fichiers.get(t.fond_image), i = b ? Coffre.adresse(b) : t.fond_image; return i ? `${p} url("${encodeURI(i)}") 50%/cover` : t.style === 'ardoise' ? `${p} url(lib/ardoise/ardoise.webp) 50%/300px` : p; };
function echantillon(x, id) {
  const t = D.sansPdf && modeles ? modeles[id] : D.carte.theme, papier = t.fond || '#15161a', accent = t.accent || '#ffed00', mot = (choisi() || D.carte.categories.flatMap((c) => c.plats || [])[0] || {}).nom || 'Poulet';
  Lettrage.habiller(x, id, { papier, accent }); Lettrage.ecrire(x, mot.replace(/\s*\(.*$/, '').split(' ').slice(0, 2).join(' ').replace(/ (?:à|a|au|aux|de|du|des|et|en|l|d)$/i, ''), id); x.style.color = Lettrage.or(id, { papier, accent }) || t.texte || '#fff'; x.style.background = fondDe(t);
}
// un mot long rapetisse au lieu de sortir du cadre ; à refaire quand la police arrive
const zone = document.createRange();
function tenir() {
  for (const x of document.querySelectorAll('.essai')) {
    x.style.fontSize = ''; zone.selectNodeContents(x.querySelector('.lt') || x); const l = zone.getBoundingClientRect().width, place = x.clientWidth - 20;
    if (place > 0 && l > place) x.style.fontSize = parseFloat(getComputedStyle(x).fontSize) * place / l + 'px';
  }
}
document.fonts.addEventListener('loadingdone', tenir);
function dessinerStyle() {
  if (!D.carte) return; const S = Lettrage.STYLES, A = D.avis || {}, ouvert = D.question || D.liste;
  $('pourquoi').textContent = D.question ? 'Deux ambiances peuvent lui aller. Laquelle ressemble le plus au resto ?'
    : D.liste ? 'Choisis celle qui ressemble au resto.' : `${S[D.style].nom}${D.sur ? '.' : `, choisie d’après sa carte${A.indices && A.indices.length ? ' (' + guillemets(A.indices.slice(0, 3)) + ')' : ''}.`}`;
  montre('retenue', !ouvert); montre('styles', ouvert); echantillon($('retenue').firstElementChild, D.style); $('pStyle').classList.toggle('fait', !ouvert);
  $('styles').replaceChildren(...(ouvert ? (D.liste ? Object.keys(S) : [A.style, A.doute]) : []).map((id) => {
    const x = el('span', { class: 'essai' }), i = el('input', { type: 'radio', name: 'style', value: id, checked: !D.question && id === D.style, onclick() { Object.assign(D, { style: id, sur: true, question: false, liste: false }); modifie(); habiller(); } });
    echantillon(x, id); return el('label', {}, i, x, S[id].nom);
  }), ...(D.question ? [el('button', { type: 'button', class: 'texte', onclick() { D.question = false; D.liste = true; dessinerStyle(); } }, 'Voir les autres')] : []));
  tenir();
}
$('changerStyle').onclick = () => { D.liste = true; dessinerStyle(); };

// ---------- le plat ----------
const saisi = () => ({ nom: $('pNom').value.trim(), prix: $('pPrix').value.trim(), description: $('pDesc').value.trim() });
const choisi = () => { const [c, p] = D.choix || [], e = D.choix && D.carte.categories[c] && D.carte.categories[c].plats[p]; return e || (saisi().nom ? saisi() : null); };
function remplirPlats() {
  const L = D.carte && !D.sansPdf ? D.carte.categories : []; montre('quelPlat', L.length); montre('autrePlat', !L.length || $('plat').value === 'autre' || (!D.choix && D.plat));
  if ($('plat').dataset.de === String(D.id + L.length + (L[0] || {}).nom)) return; $('plat').dataset.de = String(D.id + L.length + (L[0] || {}).nom);
  $('plat').replaceChildren(el('option', { value: '', disabled: true, selected: true }, 'Choisis le plat'), el('option', { value: 'autre' }, 'Un plat qui n’est pas sur la carte'),
    ...L.map((c, i) => { const g = el('optgroup', { label: c.nom }); (c.plats || []).forEach((e, k) => g.append(el('option', { value: i + ':' + k }, [e.nom, e.prix].filter(Boolean).join('  ')))); return g; }).filter((g) => g.childNodes.length));
  if (D.choix) $('plat').value = D.choix.join(':'); else if (D.plat) $('plat').value = 'autre';
}
$('plat').onchange = () => { const v = $('plat').value; D.choix = v === 'autre' ? null : v.split(':').map(Number); if (v === 'autre') $('pNom').focus(); modifie(); dessiner(); dessinerStyle(); if (D.film && !D.faits.length) proposerNoms(); };
let retard = 0; for (const i of ['pNom', 'pPrix', 'pDesc']) $(i).oninput = () => { modifie(); clearTimeout(retard); retard = setTimeout(() => { if (D.carte) { D.sansPdf ? ambiance() : dessinerStyle(); } }, 500); };

const direFilm = (t, c = '') => { $('msgFilm').textContent = t; $('msgFilm').className = 'msg ' + c; };
$('filmer').onclick = async () => {
  if (!Depot.cle()) return demanderCle();
  let r; filmeEnCours = true; veiller(); try { r = await Scan.filmer(); } catch (e) { console.error(e); return direFilm('Je n’ai pas accès à la caméra. Autorise-la pour ce site dans les réglages du téléphone, ou importe une vidéo.', 'ko'); } finally { filmeEnCours = false; veiller(); }
  if (r) traiter(r.blob, r.dur, r.couvert, r.chemin);
};
$('video').onclick = (e) => { if (!Depot.cle()) { e.preventDefault(); demanderCle(); } };
$('video').onchange = () => { const f = $('video').files[0]; $('video').value = ''; if (f) traiter(f); };

// Un paquet de photos part vers le site. On garde la main : un raté se voit dans envoyerPhotos.
function partir(P, k, photos) {
  const envoi = Depot.deposer(Depot.paquet(photos.map((p) => [p.nom, p.blob])), (x) => { P.parts[k] = x; direEtat(); }); envoi.catch(() => {}); return envoi;
}
async function traiter(video, duree, couvert = 1, chemin = null) {
  if (D.plat) D.vieux.push(D.plat.id); if (T) { T.finir(); T = null; }
  const P = { id: 'd-' + Demo.nouvelId(), cree: '', etat: 'photos', parts: {}, paquets: [] }; Object.assign(D, { plat: P, film: null, faits: [], passes: [], attente: null, montre: false, refaire: false }); modifie(); dessiner();
  const c = $('pellicule'), fil = $('filFilm').firstChild; montre('pellicule', !V); montre('filFilm', true); direFilm('Je garde les photos les plus nettes. Laisse cette page ouverte.'); corps.scrollTop = 0;
  try {
    let lot = []; const film = await Film.photos(video, { duree, chemin,
      avance(k, t) { fil.style.width = k * 100 + '%'; if (V) { V.avancer(k); return V.photo(t); } if (c.width !== t.width) { c.width = t.width; c.height = t.height; } c.getContext('2d').drawImage(t, 0, 0); },
      photo(i, p) { lot.push(p); if (lot.length === PAQUET || i === Film.PHOTOS - 1) { P.paquets.push(partir(P, P.paquets.length, lot)); lot = []; } } });
    if (D.plat !== P) return; Object.assign(D, { film, vue: Film.vueDuDessus(film) });
    direFilm(couvert < 0.6 ? 'Le tour du plat n’est pas complet : la 3D sera moins belle derrière. Tu peux continuer, ou refaire le film.' : '');
    platEnVitrine(); envoyerPhotos(P); montre('pellicule', false); montre('filFilm', false); proposerNoms(); montrerDoigt();
  } catch (e) {
    console.error(e); if (D.plat === P) { D.plat = null; platEnVitrine(); }
    direFilm(e.code === 'court' ? 'La vidéo est trop courte. Il faut au moins un tour complet du plat.' : 'Cette vidéo ne s’ouvre pas sur cet appareil. Essaie depuis le téléphone qui l’a filmée.', 'ko');
  } finally { montre('pellicule', false); montre('filFilm', false); dessiner(); }
}
const ficheDe = (P) => ({ id: P.id, nom: 'Plat de démo', description: '', prix: '', taille: +$('taille').value || 26, images: 'scans/' + P.id, statut: 'calcul', attend: true, demo: D.id, cree: P.cree });
const fichiersDe = (id) => (c) => c === `plats/${id}.glb` || c === `plats/${id}.usdz` || c === `plats/etiquettes/${id}.json` || c.startsWith(`plats/vignettes/${id}.`) || c.startsWith(`scans/${id}/`) || c === `demos/${D.id}/${id}.bin`;
// Le calcul démarre dès que les photos sont là. Les ingrédients suivront, avec la carte (champ « attend »).
function envoyerPhotos(P) {
  P.etat = 'envoi'; direEtat();
  return P.envoi = (async () => {
    try {
      P.paquets = P.paquets || [0, 1].map((k) => partir(P, k, D.film.photos.slice(k * PAQUET, (k + 1) * PAQUET)));   // après un raté, tout repart
      const sha = P.sha = await Promise.all(P.paquets); if (D.plat !== P) return; P.cree = new Date().toISOString(); const vieux = [...D.vieux];
      await Depot.envoyer({ fichiers: sha.map((s, k) => [`scans/${P.id}/photos-${k + 1}.tar`, s]), message: 'Plat de démo', retirer: vieux.length ? (c) => vieux.some((v) => fichiersDe(v)(c)) : null,
        modifier: { 'plats/plats.json': (l = []) => [...l.filter((x) => x.id !== P.id && !vieux.includes(x.id)), ficheDe(P)] } });
      P.cree = new Date().toISOString(); P.etat = 'calcul'; D.vieux = D.vieux.filter((v) => !vieux.includes(v));
    } catch (e) { console.error(e); Object.assign(P, { etat: 'rate', erreur: e, paquets: null, parts: {} }); if (Depot.refuse(e) && !occupe) cleRefusee(); }
    direEtat();
  })();
}
const reprendre = () => { if (D.film && D.plat && D.plat.etat === 'rate' && !occupe) envoyerPhotos(D.plat); };
addEventListener('online', reprendre);

// ---------- les ingrédients, montrés du doigt ----------
const majuscule = (s) => s.charAt(0).toUpperCase() + s.slice(1);
function ingredientsDe(texte) {
  return [...new Set(String(texte || '').replace(/\([^)]*\)/g, ' ').split(/\s*(?:[,;+&/•\n]|\bet\b|\bavec\b|\bservie?s?\b|\baccompagnée?s?\b|\bsur\b)\s*/i)
    .map((s) => s.trim().replace(/^(?:(?:de|du|des|le|la|les|au|aux|à la|son|sa|ses|un|une|nos|notre)\s+|[ld]['’])+/i, '').replace(/[.*:]+$/, '').trim())
    .filter((s) => s.length > 1 && s.length < 27 && s.split(' ').length < 5 && !/\d/.test(s)).map(majuscule))].slice(0, 8);
}
const noms = () => [...new Set($('noms').value.split(/\s*[,;\n]\s*/).map((s) => s.trim()).filter(Boolean).map(majuscule))].slice(0, 8);
const proposerNoms = () => { const e = choisi() || {}; $('noms').value = ingredientsDe(e.description).join(', '); suivant(); };
const suivantNom = () => noms().find((n) => !D.faits.some((f) => f.nom === n) && !D.passes.includes(n));
const annotes = () => D.faits.map(({ nom, vue, chemin }) => { const [x, y] = chemin[chemin.length >> 1]; return { nom, vue, x: +x.toFixed(4), y: +y.toFixed(4) }; });
const touches = () => D.faits.flatMap(({ nom, vue, chemin }) => Montrer.points(chemin, D.film.h / D.film.l).map(([x, y]) => ({ nom, img: D.film.photos[vue * D.film.parVue].nom, x, y })));
const vueAuxFleches = () => { const n = {}; for (const f of D.faits) n[f.vue] = (n[f.vue] || 0) + 1; const k = Object.keys(n).sort((a, b) => n[b] - n[a])[0]; return k == null ? D.vue : +k; };
function montrerDoigt() {
  if (!D.film) return; D.montre = true; if (T) { T.finir(); T = null; }
  if (!M || M.film !== D.film) {
    $('tourner').max = D.film.n - 1; $('tourner').value = D.vue;
    M = Montrer.creer($('photo'), { film: D.film, src: Coffre.adresse(D.film.tour), vue: D.vue, couleur: '#ffed00', trait(chemin) {
      const n = suivantNom(); if (!n) return; D.faits.push({ nom: n, vue: M.vue, chemin }); modifie(); M.peindre(D.faits); M.actif(false); try { navigator.vibrate && navigator.vibrate(10); } catch { /* pas de vibreur */ } setTimeout(() => { M.actif(true); suivant(); }, 520); } }); M.film = D.film;
  }
  M.peindre(D.faits); suivant(); dessiner(); corps.scrollTop = 0;
}
function suivant() {
  if (!D.montre) return; const n = suivantNom(), L = noms(), b = $('gesteNom'); $('refaire').disabled = !D.faits.length && !D.passes.length; $('passer').disabled = !n; if (M) M.actif(!!n);
  if (!L.length) { $('gesteDit').textContent = 'Écris les ingrédients qu’on voit dans l’assiette, séparés par une virgule. Tu les montreras ensuite du doigt.'; b.textContent = ''; return; }
  if (n) { $('gesteDit').textContent = 'Passe le doigt dessus, sur la photo'; Lettrage.ecrire(b, n); return; }
  if (D.faits.length) finirDoigt(); else { $('gesteDit').textContent = 'Aucun ingrédient montré : le plat sera en 3D, sans flèches.'; b.textContent = ''; }
}
$('noms').onchange = () => { D.faits = D.faits.filter((f) => noms().includes(f.nom)); if (M) M.peindre(D.faits); modifie(); suivant(); };
$('passer').onclick = () => { const n = suivantNom(); if (n) D.passes.push(n); suivant(); };
$('refaire').onclick = () => { D.passes.length && !D.faits.length ? D.passes.pop() : D.faits.pop(); D.passes = D.passes.filter((x) => noms().includes(x)); M.peindre(D.faits); modifie(); suivant(); };
$('tourner').oninput = () => M && M.tourner(+$('tourner').value);
function finirDoigt() {
  D.montre = false; dessiner(); const f = D.film, v = vueAuxFleches(); $('vueClient').style.aspectRatio = f.l + '/' + f.h; if (T) T.finir();
  T = Tour.creer($('vueClient'), { src: Coffre.adresse(f.tour), nette: { vue: v, src: Coffre.adresse(f.photos[v * f.parVue].blob) }, n: f.n, colonnes: f.colonnes, touches: annotes(), auto: true, marges: { haut: 18, bas: 14 } });
  corps.scrollTop = 0; peindre();
}
$('refaireDoigt').onclick = () => { D.faits = []; D.passes = []; modifie(); montrerDoigt(); };
for (const i of ['refaireFilm', 'refaireFilm2']) $(i).onclick = () => { D.refaire = true; dessiner(); corps.scrollTop = 0; };

// ---------- la carte telle que le client la verra ----------
function carteComplete(local) {
  const c = copie(D.carte); c.nom = nomResto() || 'La carte'; const P = D.plat; delete c.demo; if (!P || (!D.film && !D.attente)) return c;
  let e; if (D.choix && c.categories[D.choix[0]]) e = c.categories[D.choix[0]].plats[D.choix[1]];
  else { e = { ...saisi() }; if (!e.nom) e.nom = 'Plat du jour'; if (!e.description) delete e.description; if (D.sansPdf) c.categories[0].plats.unshift(e); else c.categories.unshift({ nom: 'Plat du jour', plats: [e] }); }
  e.plat = P.id; c.vedette = P.id; const f = D.film, v = f ? vueAuxFleches() : 0;
  c.attente = { [P.id]: f ? { cree: P.cree, n: f.n, colonnes: f.colonnes, vue: v, annotes: annotes(), ...(local ? { local: { tour: Coffre.adresse(f.tour), nette: Coffre.adresse(f.photos[v * f.parVue].blob) } } : {}) } : D.attente };
  c.demo = { choix: D.choix, saisi: D.choix ? null : saisi(), sansPdf: D.sansPdf, sur: true };      // pour rouvrir la démo ici
  return c;
}
window.carteEnCours = () => Coffre.relier(carteComplete(true), D.fichiers);      // lue par carte.html?apercu
const grand = () => { const i = $('grand').querySelector('iframe'); i.src = D.enLigne && !D.change ? Demo.adresse(D) : 'carte.html?apercu=' + Date.now(); $('grand').showModal(); veiller(); };
$('regarder').onclick = grand;
$('grand').addEventListener('close', () => { $('grand').querySelector('iframe').src = 'about:blank'; veiller(); });
document.querySelectorAll('dialog .croix').forEach((b) => { b.onclick = () => b.closest('dialog').close(); });

// ---------- créer, enregistrer ----------
const dire = (t, c = '') => { $('msg').textContent = t; $('msg').className = 'msg ' + c; };
let occupe = false;
function modifie() { D.change = true; dessiner(); }
$('creer').onclick = async () => {
  if (occupe) return; if (!Depot.cle()) return demanderCle();
  if (!nomResto()) { aller('nom'); dire('Écris d’abord le nom du resto.', 'ko'); $('nom').focus(); return; }
  occupe = true; dessiner(); const fil = $('fil').firstChild; fil.style.width = '4%'; montre('fil', true); const P = D.plat, neuf = !!(P && D.film && !P.range);
  try {
    if (neuf) { if (P.etat === 'rate') envoyerPhotos(P); if (P.etat !== 'calcul') { dire('J’envoie les photos du plat…'); await P.envoi; } if (P.etat === 'rate') throw P.erreur; }
    dire('J’enregistre la démo…'); const vieux = [...D.vieux], doigts = P && D.film ? touches() : [], code = JSON.stringify(doigts), autres = !!P && !!D.film && code !== (P.doigts || '[]');
    // la 3D est déjà prête, mais sans ces ingrédients (on a pris son temps, ou refait les flèches) : on relance le calcul avec eux
    const fiche = autres ? (await (await Depot.frais('plats/plats.json')).json()).find((x) => x.id === P.id) : null, relancer = !!fiche && fiche.statut !== 'calcul'; if (relancer) P.cree = new Date().toISOString();
    const fichiers = [[`demos/${D.id}/carte.bin`, await Coffre.fermer(carteComplete(), [...D.fichiers], D.cle)]];
    if (P && D.film) { const v = vueAuxFleches(); fichiers.push([`demos/${D.id}/${P.id}.bin`, await Coffre.fermer({}, [['tour.jpg', D.film.tour], ['nette.jpg', D.film.photos[v * D.film.parVue].blob]], D.cle)]); }
    await MesDemos.retrouver(); MesDemos.noter({ id: D.id, cle: D.cle, nom: nomResto(), cree: D.cree, plat: P ? P.id : '', nomPlat: P ? (choisi() || {}).nom || 'Plat du jour' : '', envoye: P ? P.cree : '', pret: !!(P && P.etat === 'pret') }); fichiers.push(await MesDemos.fichier());
    if (relancer) fichiers.push(...P.sha.map((s, k) => [`scans/${P.id}/photos-${k + 1}.tar`, s]));
    await Depot.envoyer({ fichiers, message: 'Démo', avance: (k) => { fil.style.width = 4 + k * 92 + '%'; }, retirer: vieux.length || relancer ? (c) => vieux.some((v) => fichiersDe(v)(c)) || (relancer && c === `plats/etiquettes/${P.id}.json`) : null,
      modifier: neuf || autres || vieux.length ? { 'plats/plats.json': (l = []) => l.filter((x) => !vieux.includes(x.id)).map((x) => { if (!(neuf || autres) || x.id !== P.id) return x; const { attend, ...y } = x; void attend; return relancer ? { ...y, statut: 'calcul', essai: (x.essai || 0) + 1, images: 'scans/' + P.id, touches: doigts } : { ...y, touches: doigts }; }) } : {} });
    if (neuf) P.range = true; if (P) P.doigts = code; if (relancer) P.etat = 'calcul'; D.vieux = []; D.enLigne = true; D.change = false; history.replaceState(null, '', Demo.adresse(D, 'demo.html')); dire('La démo est en ligne.', 'ok'); if (P && P.etat !== 'pret') suivre(); allumerQr();
  } catch (e) {
    console.error(e); if (Depot.refuse(e)) { dire('Remets une clé, puis recommence : rien n’est perdu.', 'ko'); cleRefusee(); } else dire('L’envoi a échoué. Vérifie la connexion et réessaie : rien n’est perdu tant que cette page reste ouverte.', 'ko');
  } finally { occupe = false; montre('fil', false); dessiner(); if (D.enLigne && !D.change) direEtat(); }
};
// tout est là : on recule dans la rue, et le QR code s'éclaire à côté de la vitrine
function allumerQr() { D.montre = false; $('titre').textContent = 'Sa démo est prête'; montre('dit', true); aller('pret'); dessiner(); setTimeout(() => { regarder('qr', 3400); setTimeout(qrEnVitrine, 900); }, 1500); }
// du calcul jusqu'à la 3D
let horloge = 0;
function suivre() {
  const P = D.plat; arreter(); clearInterval(horloge); if (!P || !P.cree) return; horloge = setInterval(direEtat, 5000); direEtat();
  arreter = Demo.suivre(P.id, P.cree, (x) => { clearInterval(horloge); P.etat = x && x.statut === 'pret' ? 'pret' : 'echec'; if (P.etat === 'pret') { MesDemos.noter({ id: D.id, pret: true }); platEnVitrine(); } direEtat(); dessiner(); });
}
function direEtat() {
  const P = D.plat; if (V) V.avancer(P && P.etat === 'calcul' && P.cree ? Demo.part(P.cree) : 0); if (!P || occupe) return;
  const parts = Object.values(P.parts || {}), envoi = parts.length ? Math.round(parts.reduce((a, b) => a + b, 0) / 2 * 100) : 0;
  if (P.etat === 'pret') dire('Le plat est en 3D.', 'ok');
  else if (P.etat === 'echec') dire('La 3D n’a pas marché, la démo garde le plat en photos. Pour la 3D, refais le film plus lentement, avec plus de lumière.', 'ko');
  else if (P.etat === 'rate') dire('Les photos ne sont pas parties. Elles repartiront avec « Créer la démo ».', 'ko');
  else if (D.enLigne && P.cree) dire(`La démo marche déjà, avec le plat en photos. La 3D arrive ${Demo.dans(P.cree)}.`);
  else if (P.etat === 'calcul') dire('Les photos sont parties, la 3D se calcule déjà.');
  else if (P.etat === 'envoi') dire(`J’envoie les photos du plat : ${Math.min(99, envoi)} %`);
}

// ---------- le QR ----------
// La vitrine passe en plein écran, avec le QR code dessous. Pour une autre démo de la liste, elle prend son nom, et son plat s'il est en 3D.
function ouvrirQr(d) {
  const url = Depot.SITE + Demo.adresse(d), q = qrDe(d), A = $('affiche'), ici = d.id === D.id;
  $('afQr').src = q.createDataURL(12, 0); $('afDl').href = q.createDataURL(16, 64); $('afDl').download = 'qr-' + (d.nom || 'demo').normalize('NFD').replace(/[^\w]+/g, '-').toLowerCase() + '.png';
  $('afLien').onclick = async () => { try { if (navigator.share) await navigator.share({ title: d.nom, url }); else { await navigator.clipboard.writeText(url); $('afLien').textContent = 'Lien copié'; } } catch { /* partage annulé */ } }; $('afLien').textContent = navigator.share ? 'Envoyer le lien' : 'Copier le lien';
  if (V) V.maj({ nom: d.nom, ...(ici ? { ...enseigne(), ...enVitrine, qr: null } : { plat: d.pret && d.plat ? { modele: `plats/${d.plat}.glb` } : null }) }); else $('enseigne').textContent = d.nom;
  A.prepend(vitrine); A.showModal(); veiller(); if (V) { V.hauteur(); V.viser(large.matches ? 'rue' : 'haute'); }
}
$('affiche').addEventListener('close', () => { comptoir.before(vitrine); garnir(); veiller(); cadrer(); });
$('montrerQr').onclick = () => ouvrirQr({ id: D.id, cle: D.cle, nom: nomResto() });

// ---------- la clé ----------
const CLE = $('cleTexte').textContent;
function demanderCle(texte) { $('cleTexte').textContent = typeof texte === 'string' ? texte : CLE; $('cleMsg').textContent = ''; $('cleFaire').href = Depot.FAIRE; if (!$('reglage').open) $('reglage').showModal(); $('cle').focus(); }
const cleRefusee = () => { Depot.oublier(); demanderCle('Ta clé a expiré, ou elle a été supprimée sur GitHub. Fais-en une nouvelle et colle-la ici. Rien n’est perdu.'); };
$('cleForm').onsubmit = async (e) => { e.preventDefault(); $('cleMsg').textContent = 'Je vérifie…'; try { await Depot.essayer($('cle').value.trim()); $('cle').value = ''; $('reglage').close(); reprendre(); lister(); } catch { $('cleMsg').textContent = 'Cette clé ne marche pas. Vérifie qu’elle donne « Contents : Read and write » sur scan-plat.'; } };

// ---------- mes démos ----------
const etatDe = (d) => (!d.plat ? 'Le plat reste à filmer' : d.pret ? d.nomPlat + ', en 3D' : d.nomPlat + ', 3D en route');
function dessinerListe(l) {
  montre('versMes', l.length && !D.ouverte); $('liste').replaceChildren(...l.map((d) => el('div', { class: 'une' }, el('b', {}, d.nom), el('small', {}, etatDe(d)), el('div', { class: 'menu' }, el('button', { type: 'button', onclick: () => ouvrirQr(d) }, 'QR code'), el('a', { class: 'bouton', href: Demo.adresse(d, 'demo.html') }, 'Ouvrir')))));
}
async function lister() {
  dessinerListe(MesDemos.visibles()); const l = await MesDemos.retrouver(); if (l.some((d) => d.plat && !d.pret)) { const P = await Depot.json('plats/plats.json').catch(() => []); for (const d of l) if (d.plat && !d.pret && P.some((p) => p.id === d.plat && p.modele)) MesDemos.noter({ id: d.id, pret: true }); }
  dessinerListe(MesDemos.visibles());
}
let sur = 0; $('supprimer').onclick = async () => {
  if (occupe) return; if (Date.now() - sur > 5000) { sur = Date.now(); $('supprimer').textContent = 'Touche encore pour la supprimer pour de bon'; setTimeout(() => { $('supprimer').textContent = 'Supprimer cette démo'; }, 5000); return; }
  if (!Depot.cle()) return demanderCle(); occupe = true; dessiner(); dire('Je supprime la démo…'); const P = [...D.vieux, ...(D.plat ? [D.plat.id] : [])];
  try { await MesDemos.retrouver(); MesDemos.effacer(D.id); await Depot.envoyer({ fichiers: [await MesDemos.fichier()], message: 'Démo supprimée', retirer: (c) => c.startsWith(`demos/${D.id}/`) || P.some((i) => fichiersDe(i)(c)), modifier: { 'plats/plats.json': (l = []) => l.filter((x) => x.demo !== D.id) } }); location.href = 'demo.html'; }
  catch (e) { console.error(e); occupe = false; dire('La démo n’a pas pu être supprimée. Vérifie la connexion et réessaie.', 'ko'); dessiner(); }
};

// ---------- ce qui se voit, selon l'avancement ----------
function dessiner() {
  const P = D.plat, film = D.film, filme = !!P && P.etat !== 'photos' && !D.refaire;
  montre('choixCarte', !D.carte); montre('lue', D.carte && !D.sansPdf); $('pCarte').classList.toggle('fait', !!D.carte && !!nomResto()); montre('pStyle', D.carte && (!D.sansPdf || saisi().nom));
  if (D.carte && !D.sansPdf) { const C = D.carte.categories, n = C.reduce((a, c) => a + (c.plats || []).length, 0); $('luNom').textContent = nomResto(); $('luTaille').textContent = `${n} plats, ${C.length} rubriques`; }
  remplirPlats(); montre('avantFilm', !P || D.refaire); montre('doigt', film && D.montre && !D.refaire); const pret = !!P && P.etat === 'pret'; montre('fleches', film && !D.montre && filme && !pret); montre('platPret', filme && (!film || (pret && !D.montre)));
  if (filme) { montre('ajuster', pret); $('ajuster').href = `fleches.html?p=${P.id}&d=${D.id}${Lettrage.suite}#${D.cle}`; }
  const fini = D.enLigne && !D.change, sansPlat = !!D.carte && !P && !D.enLigne; montre('actions2', etape === 'pret' && fini); montre('suite', !D.enLigne && (etape === 'nom' || (etape === 'carte' && D.carte && !D.question)));
  montre('creer', D.enLigne ? D.change && etape !== 'mes' : etape === 'plat' && D.carte); $('creer').disabled = occupe || !D.carte || (!!P && P.etat === 'photos'); $('creer').textContent = D.enLigne ? 'Enregistrer les changements' : sansPlat ? 'Créer la démo sans plat' : 'Créer la démo'; $('creer').classList.toggle('principal', !sansPlat); $('creer').classList.toggle('discret', sansPlat); $('voirCarte').href = Demo.adresse(D); montre('supprimer', D.enLigne);
  // les ampoules des étapes : allumées une fois faites
  const faites = { nom: !!nomResto(), carte: !!D.carte && !D.question, plat: filme && !D.montre, pret: D.enLigne }; montre('etapes', etape !== 'mes'); for (const b of document.querySelectorAll('#etapes button')) { const e = b.dataset.vers; b.classList.toggle('fait', !!faites[e]); b.disabled = (e === 'plat' && !D.carte) || (e === 'pret' && !D.enLigne); if (e === etape) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); }
  $('versMes').textContent = etape === 'mes' ? 'Nouvelle démo' : 'Mes démos';
  document.documentElement.classList.toggle('libre', etape === 'plat' && !!film && !D.refaire && !pret && !fini); veiller(); cadrer();
}
addEventListener('beforeunload', (e) => { if (D.change && (D.carte || D.film)) e.preventDefault(); });

// ---------- départ : une nouvelle démo, ou une démo rouverte (demo.html?d=<id>#<clé>) ----------
(async () => {
  D = vide(); const l = Demo.lien(); dessiner(); if (Depot.cle()) Depot.verifier().then((bonne) => { if (!bonne) cleRefusee(); });
  if (!l) { lister(); return; }
  Object.assign(D, l, { ouverte: true, enLigne: true }); $('titre').textContent = 'La démo arrive…'; montre('dit', false); aller('pret'); $('retour').href = 'demo.html'; $('retour').lastElementChild.textContent = 'Mes démos';
  try {
    const { carte: c, fichiers } = await Demo.ouvrir(l), S = c.demo || {}, id = c.vedette; D.fichiers = fichiers; D.sansPdf = !!S.sansPdf; D.choix = S.choix || null; D.sur = true; D.style = c.theme.style_noms; D.avis = {};
    // on retire ce que la démo a ajouté, pour retrouver sa carte d'origine
    if (id) { D.attente = c.attente[id]; D.plat = { id, cree: D.attente.cree, etat: 'calcul', range: true }; if (S.saisi) { $('pNom').value = S.saisi.nom; $('pPrix').value = S.saisi.prix; $('pDesc').value = S.saisi.description; if (D.sansPdf) c.categories[0].plats.shift(); else c.categories.shift(); } else if (D.choix) delete c.categories[D.choix[0]].plats[D.choix[1]].plat; delete c.vedette; delete c.attente; }
    delete c.demo; D.carte = c; $('nom').value = c.nom; $('titre').textContent = 'Sa démo'; montre('dit', true); const connue = MesDemos.visibles().find((x) => x.id === D.id); if (connue) D.cree = connue.cree; else MesDemos.noter({ id: D.id, cle: D.cle, nom: c.nom, cree: D.cree, plat: id || '', nomPlat: id ? (choisi() || {}).nom || '' : '', envoye: id ? D.attente.cree : '', pret: false });
    habiller(); D.change = false; dessiner(); qrEnVitrine(); platEnVitrine(); if (D.plat) suivre();
  } catch (e) { console.error(e); $('titre').textContent = 'Démo introuvable'; dire('Ce lien n’ouvre pas de démo. Repars de « Mes démos ».', 'ko'); for (const i of ['etapes', 'actions2', 'suite', 'creer', 'supprimer']) montre(i, false); }
})();
})();
