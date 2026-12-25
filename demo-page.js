// Préparer une démo : la carte d'un resto (PDF), son ambiance, un plat filmé avec ses ingrédients, puis un QR code à lui faire scanner.
// Le calcul de la 3D part dès que les photos du film sont prêtes, pendant qu'on montre encore les ingrédients du doigt.
(() => {
const $ = (i) => document.getElementById(i);
const el = (t, o = {}, ...k) => { const x = document.createElement(t); for (const c in o) c === 'class' ? x.className = o[c] : c in x ? x[c] = o[c] : x.setAttribute(c, o[c]); x.append(...k.filter((y) => y != null)); return x; };
const montre = (id, oui) => $(id).classList.toggle('hide', !oui);
const copie = (o) => JSON.parse(JSON.stringify(o));
const PAQUET = 36;      // photos par paquet : le premier part pendant que les dernières photos se préparent
/* La démo en cours. carte : la carte telle qu'elle est sortie du PDF ; plat : { id, cree, etat, paquets } une fois filmé ;
   faits : [{ nom, vue, chemin }] les ingrédients montrés du doigt ; passes : ceux qu'on ne voit pas ; vieux : films refaits, à retirer. */
let D = null, M = null, T = null, arreter = () => {};
const vide = () => ({ id: Demo.nouvelId(), cle: Coffre.nouvelleCle(), cree: new Date().toISOString(), carte: null, fichiers: new Map(), sansPdf: false, choix: null, style: '', sur: false, plat: null, film: null, vue: 0, faits: [], passes: [], vieux: [], attente: null, enLigne: false, change: false });

// ---------- sa carte ----------
const nomResto = () => $('nom').value.trim();
$('nom').oninput = () => { modifie(); garnir(); };
for (const e of ['focus', 'blur', 'keyup', 'pointerup', 'input']) $('nom').addEventListener(e, () => scene && scene.curseur(document.activeElement === $('nom') ? $('nom').selectionStart : -1));
$('nom').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('nom').blur(); });
$('pdf').onchange = async () => {
  const f = $('pdf').files[0]; $('pdf').value = ''; if (!f) return;
  const fil = $('filCarte').firstChild; let part = 6; const dire = (t, c = '') => { $('msgCarte').textContent = t; $('msgCarte').className = 'msg ' + c; };
  dire('Ouverture du PDF…'); montre('filCarte', true); fil.style.width = part + '%';
  try {
    const { lireCarte } = await import('./lib/importe-pdf.js?v=6');
    const o = await lireCarte(new Uint8Array(await f.arrayBuffer()), (t) => { dire(t); part += (94 - part) * 0.12; fil.style.width = part + '%'; });
    Object.assign(D, { carte: o.resto, fichiers: o.fichiers, sansPdf: false, choix: null, sur: false }); if (!nomResto()) $('nom').value = o.resto.nom || '';
    dire(''); ambiance(); modifie(); dessiner(); garnir(); if (scene) scene.elan(9); $('pCarte').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) {
    console.error(e);
    dire(e.code === 'photo' ? 'Ce PDF est une photo de la carte, son texte ne se lit pas. Demande au resto le PDF envoyé à l’imprimeur, ou continue sans PDF.'
      : e.code === 'vide' ? 'Aucun plat trouvé dans ce PDF. Essaie avec un autre fichier, ou continue sans PDF.' : 'Ce PDF ne s’ouvre pas. Essaie avec un autre fichier.', 'ko');
  } finally { montre('filCarte', false); }
};
$('sansPdf').onclick = () => {
  Object.assign(D, { carte: { nom: '', theme: {}, categories: [{ nom: 'À la carte', plats: [] }] }, fichiers: new Map(), sansPdf: true, choix: null, sur: false }); ambiance(); modifie();
  if (!$('nom').value) return $('nom').focus();
  $('pStyle').focus({ preventScroll: true }); $('pStyle').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });      // ses ambiances d'abord : le clavier du plat les cacherait
};
$('autrePdf').onclick = $('ajouterPdf').onclick = () => { D.carte = null; dessiner(); graver(); };

// ---------- son ambiance : toutes montrées ; le site choisit d'après la carte tant qu'on n'en touche pas une ----------
const guillemets = (l) => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' et ' + l[l.length - 1];
function ambiance() {
  D.avis = Ambiance.choisir(D.sansPdf ? { nom: nomResto(), categories: [{ nom: '', plats: [saisi()] }] } : { ...D.carte, nom: nomResto() });
  if (!D.sur) D.style = D.avis.style; habiller();
}
function habiller() {
  if (D.sansPdf) D.carte.theme = { ...Ambiance.CARTES[D.style] };      // sans PDF, la carte prend aussi les couleurs de l'ambiance
  D.carte.theme.style_noms = D.style; const t = D.carte.theme; Lettrage.regler({ style: D.style, papier: t.fond, accent: t.accent, encre: t.texte }); dessinerStyle(); apercu();
}
const fondDe = (t) => { const p = t.fond || '#15161a', b = t.fond_image && D.fichiers.get(t.fond_image), i = b ? Coffre.adresse(b) : t.fond_image; return i ? `${p} url("${encodeURI(i)}") 50%/cover` : t.style === 'ardoise' ? `${p} url(lib/ardoise/ardoise.webp) 50%/300px` : p; };
function echantillon(x, id) {
  const t = D.sansPdf ? Ambiance.CARTES[id] : D.carte.theme, papier = t.fond || '#15161a', accent = t.accent || '#ffed00';
  Lettrage.habiller(x, id, { papier, accent }); Lettrage.ecrire(x, Lettrage.STYLES[id].essai, id); x.style.color = Lettrage.or(id, { papier, accent }) || t.texte || '#fff'; x.style.background = fondDe(t);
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
// une case par ambiance, faite une seule fois : on peut toucher, changer d'avis, ou rendre le choix au site
const radio = (valeur, onclick) => el('input', { type: 'radio', name: 'style', value: valeur, onclick });
const auto = { i: radio('', () => { D.sur = false; ambiance(); modifie(); }), dit: el('small') };
const cases = Object.entries(Lettrage.STYLES).map(([id, s]) => { const c = { id, x: el('span', { class: 'essai' }), i: radio(id, () => { D.style = id; D.sur = true; habiller(); modifie(); }) }; c.tout = el('label', {}, c.i, c.x, s.nom, el('small', {}, s.lien)); return c; });
$('styles').append(el('label', { class: 'auto' }, auto.i, el('span', {}, 'Laisser le site choisir', auto.dit)), ...cases.map((c) => c.tout));
// le nom du resto, sur le mur, prend l'écriture et les couleurs de sa carte ; sans carte, il garde celles de la page
function graver() {
  if (!scene) return; const t = D.carte && D.carte.theme; if (!t) return scene.ecriture(null);
  const s = Lettrage.STYLES[D.style], papier = t.fond || '#15161a', accent = t.accent || '#ffed00', texte = t.texte || '#ffffff', or = Lettrage.or(D.style, { papier, accent });
  // sur une carte claire, l'encre est sombre : les lettres prennent la couleur du papier, et leur épaisseur celle de l'accent
  scene.ecriture({ police: s.police, capitales: s.capitales, espace: s.espace[1], danse: s.danse && ((c, i) => Lettrage.danse(D.style, c, i)), face: or || (Lettrage.clarte(texte) > 0.55 ? texte : papier), cote: or ? melange(or, 0.45) : accent, neon: s.neon, ...(s.reflet && { fondant: true, face: '#8a5208', cote: '#4a2706' }) });
}
const melange = (h, k) => '#' + h.slice(1).match(/../g).map((x) => Math.round(parseInt(x, 16) * k).toString(16).padStart(2, '0')).join('');
function dessinerStyle() {
  graver(); if (!D.carte) return; const mots = (D.avis && D.avis.indices) || [];
  auto.i.checked = !D.sur; auto.dit.textContent = D.sur ? 'D’après sa carte, ses plats et ses prix.' : `${Lettrage.STYLES[D.style].nom}${mots.length ? ` (${guillemets(mots.slice(0, 3))})` : D.sansPdf ? ', en attendant le nom du plat' : ''}.`;
  for (const c of cases) { c.i.checked = D.sur && c.id === D.style; c.tout.classList.toggle('choisie', c.id === D.style); echantillon(c.x, c.id); }
  tenir();
}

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
  let r; occupee = true; veiller(); try { r = await Scan.filmer(); } catch (e) { console.error(e); return direFilm('La caméra est bloquée. Autorise-la pour ce site dans les réglages du téléphone, ou importe une vidéo.', 'ko'); } finally { occupee = false; veiller(); }
  if (r) traiter(r.blob, r.dur, r.couvert, r.chemin);
};
$('video').onclick = (e) => { if (!Depot.cle()) { e.preventDefault(); demanderCle(); } };
$('video').onchange = () => { const f = $('video').files[0]; $('video').value = ''; if (f) traiter(f); };

// Un paquet de photos part vers le site, scellé : personne d’autre que le calcul ne peut les regarder. On garde la main : un raté se voit dans envoyerPhotos.
function partir(P, k, photos) {
  const envoi = Coffre.sceller(Depot.paquet(photos.map((p) => [p.nom, p.blob]))).then((b) => Depot.deposer(b, (x) => { P.parts[k] = x; direEtat(); })); envoi.catch(() => {}); return envoi;
}
async function traiter(video, duree, couvert = 1, chemin = null) {
  if (D.plat) D.vieux.push(D.plat.id); if (T) { T.finir(); T = null; }
  const P = { id: 'd-' + Demo.nouvelId(), cree: '', etat: 'photos', parts: {}, paquets: [] }; Object.assign(D, { plat: P, film: null, faits: [], passes: [], attente: null, montre: false, refaire: false }); modifie(); dessiner(); occupee = true; veiller();
  const c = $('pellicule'), fil = $('filFilm').firstChild; montre('pellicule', true); montre('filFilm', true); direFilm('Tri des photos les plus nettes. Garde cette page ouverte.'); c.scrollIntoView({ behavior: 'smooth', block: 'center' });
  try {
    let lot = []; const film = await Film.photos(video, { duree, chemin,
      avance(k, t) { fil.style.width = k * 100 + '%'; if (c.width !== t.width) { c.width = t.width; c.height = t.height; } c.getContext('2d').drawImage(t, 0, 0); },
      photo(i, p) { lot.push(p); if (lot.length === PAQUET || i === Film.PHOTOS - 1) { P.paquets.push(partir(P, P.paquets.length, lot)); lot = []; } } });
    if (D.plat !== P) return; Object.assign(D, { film, vue: Film.vueDuDessus(film) });
    direFilm(couvert < 0.6 ? 'Le tour du plat n’est pas complet : la 3D sera moins belle derrière. Tu peux continuer, ou refaire le film.' : '');
    envoyerPhotos(P); montre('pellicule', false); montre('filFilm', false); proposerNoms(); finirDoigt();
  } catch (e) {
    console.error(e); if (D.plat === P) D.plat = null;
    direFilm(e.code === 'court' ? 'La vidéo est trop courte. Il faut au moins un tour complet du plat.' : 'Cette vidéo ne s’ouvre pas sur cet appareil. Essaie depuis le téléphone qui l’a filmée.', 'ko');
  } finally { occupee = false; veiller(); montre('pellicule', false); montre('filFilm', false); dessiner(); }
}
const ficheDe = (P) => ({ id: P.id, nom: 'Plat de démo', description: '', prix: '', taille: +$('taille').value || undefined, images: 'scans/' + P.id, statut: 'calcul', ...indices(), demo: D.id, cree: P.cree });
const fichiersDe = (id) => (c) => c === `plats/${id}.glb` || c === `plats/${id}.usdz` || c === `plats/etiquettes/${id}.json` || c.startsWith(`plats/vignettes/${id}.`) || c.startsWith(`scans/${id}/`) || c === `demos/${D.id}/${id}.bin`;
// Le calcul démarre dès que les photos sont là. Il place les flèches tout seul, sur ce que dit la carte (champ « noms »), sinon sur ce qu’il reconnaît.
function envoyerPhotos(P) {
  P.etat = 'envoi'; direEtat();
  return P.envoi = (async () => {
    try {
      P.paquets = P.paquets || [0, 1].map((k) => partir(P, k, D.film.photos.slice(k * PAQUET, (k + 1) * PAQUET)));   // après un raté, tout repart
      const sha = P.sha = await Promise.all(P.paquets); if (D.plat !== P) return; P.cree = new Date().toISOString(); const vieux = [...D.vieux];
      await Depot.envoyer({ fichiers: sha.map((s, k) => [`scans/${P.id}/photos-${k + 1}.tar.scelle`, s]), message: 'Plat de démo', retirer: vieux.length ? (c) => vieux.some((v) => fichiersDe(v)(c)) : null,
        modifier: { 'plats/plats.json': (l = []) => [...l.filter((x) => x.id !== P.id && !vieux.includes(x.id)), ficheDe(P)] } });
      P.cree = new Date().toISOString(); P.etat = 'calcul'; D.vieux = D.vieux.filter((v) => !vieux.includes(v));
    } catch (e) { console.error(e); Object.assign(P, { etat: 'rate', erreur: e, paquets: null, parts: {} }); if (Depot.refuse(e) && !occupe) cleRefusee(e); }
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
const nomsDeLaCarte = () => ingredientsDe((choisi() || {}).description);
// de quoi reconnaître les ingrédients : ceux que la carte cite, sinon le nom du plat
const indices = () => { const noms = nomsDeLaCarte(); return { noms, titre: noms.length ? undefined : (choisi() || {}).nom }; };
const proposerNoms = () => { $('noms').value = nomsDeLaCarte().join(', '); suivant(); };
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
  M.peindre(D.faits); suivant(); dessiner(); $('doigt').scrollIntoView({ behavior: 'smooth', block: 'start' });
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
  $('fleches').scrollIntoView({ behavior: 'smooth', block: 'start' }); apercu();
}
$('refaireDoigt').onclick = () => { D.faits = []; D.passes = []; modifie(); montrerDoigt(); };
for (const i of ['refaireFilm', 'refaireFilm2']) $(i).onclick = () => { D.refaire = true; dessiner(); $('avantFilm').scrollIntoView({ behavior: 'smooth', block: 'center' }); };

// ---------- la carte telle que le client la verra ----------
function carteComplete(local) {
  const c = copie(D.carte); c.nom = nomResto() || 'La carte'; const P = D.plat; delete c.demo; if (!P || (!D.film && !D.attente)) return c;
  let e; if (D.choix && c.categories[D.choix[0]]) e = c.categories[D.choix[0]].plats[D.choix[1]];
  else { e = { ...saisi() }; if (!e.nom) e.nom = 'Plat du jour'; if (!e.description) delete e.description; if (D.sansPdf) c.categories[0].plats.unshift(e); else c.categories.unshift({ nom: 'Plat du jour', plats: [e] }); }
  e.plat = P.id; c.vedette = P.id; const f = D.film, v = f ? vueAuxFleches() : 0;
  c.attente = { [P.id]: f ? { cree: P.cree, n: f.n, colonnes: f.colonnes, vue: v, annotes: annotes(), ...(local ? { local: { tour: Coffre.adresse(f.tour), nette: Coffre.adresse(f.photos[v * f.parVue].blob) } } : {}) } : D.attente };
  c.demo = { choix: D.choix, saisi: D.choix ? null : saisi(), sansPdf: D.sansPdf, sur: D.sur };      // pour rouvrir la démo ici
  return c;
}
window.carteEnCours = () => Coffre.relier(carteComplete(true), D.fichiers);      // lue par carte.html?apercu
let attenteApercu = 0; function apercu() { clearTimeout(attenteApercu); attenteApercu = setTimeout(() => { if (D.carte && !D.sansPdf) $('miniVue').src = 'carte.html?apercu=' + Date.now(); }, 350); }
const grand = () => { const i = $('grand').querySelector('iframe'); i.src = D.enLigne && !D.change ? Demo.adresse(D) : 'carte.html?apercu=' + Date.now(); $('grand').showModal(); };
$('mini').onclick = $('regarder').onclick = grand;
$('grand').addEventListener('close', () => { $('grand').querySelector('iframe').src = 'about:blank'; });
document.querySelectorAll('dialog .croix').forEach((b) => { b.onclick = () => b.closest('dialog').close(); });

// ---------- la scène en 3D, en haut de la page (lib/braise.js) : le nom du resto et son plat, ou la silhouette d'un plat avant lui ----------
let scene = null, lancee = false, occupee = false; const LARGE = matchMedia('(min-width:900px)');
const garnir = () => { const n = nomResto(); if (scene) scene.nom(n || 'Nom du resto', !!n); montre('intro', !n && !D.ouverte); };
// elle s'arrête pendant qu'on filme ou qu'on trie les photos, et derrière une fenêtre ouverte
const veiller = () => { if (scene) scene.dormir(occupee || !!document.querySelector('dialog[open]')); };
async function animer() {
  if (lancee) return; lancee = true;
  try { const { creer } = await import('./lib/braise.js?v=11'); scene = creer($('toile'), { prise: $('prise'), champ: $('nom'), entree: $('scene'), vue: $('vue'), fenetre: $('fenetre'), large: LARGE }); }
  catch (e) { console.error(e); $('scene').classList.add('sans'); $('toile').replaceChildren(el('img', { src: 'lib/braise.webp?v=3', alt: '' })); return garnir(); }
  garnir(); graver(); veiller(); new ResizeObserver(() => scene.mesurer()).observe(document.querySelector('.travail')); for (const d of document.querySelectorAll('dialog')) new MutationObserver(veiller).observe(d, { attributes: true, attributeFilter: ['open'] });
  if (D.plat && D.plat.etat === 'pret') platEnScene(D.plat.id); else scene.ombre();
}
let montree = ''; async function platEnScene(id) {
  if (!scene || montree === id) return; montree = id;
  try { const m = `plats/${id}.glb`, [b, zones] = await Promise.all([Depot.base(m), Depot.json(`plats/etiquettes/${id}.json`).catch(() => [])]); if (montree === id) await scene.plat({ modele: b + m, zones }); } catch (e) { console.error(e); }      // le plat d'avant reste en place
}
addEventListener('scroll', () => {
  if (scene && LARGE.matches) scene.pose($('pPlat').getBoundingClientRect().top < innerHeight * 0.45 ? 1 : 0);
  const r = $('mini').getBoundingClientRect(); if (r.height) $('mini').style.setProperty('--ry', (-30 + 34 * Math.min(1, Math.max(0, 1 - (r.top + r.height / 2) / innerHeight))).toFixed(1) + 'deg');      // sa carte pivote quand la page défile
}, { passive: true });

// ---------- créer, enregistrer ----------
const dire = (t, c = '') => { $('msg').textContent = t; $('msg').className = 'msg ' + c; };
let occupe = false;
function modifie() { D.change = true; dessiner(); }
$('creer').onclick = async () => {
  if (occupe) return; if (!Depot.cle()) return demanderCle();
  if (!nomResto()) { dire('Écris d’abord le nom du resto.', 'ko'); $('nom').focus(); return; }
  occupe = true; dessiner(); const fil = $('fil').firstChild; fil.style.width = '4%'; montre('fil', true); const P = D.plat, neuf = !!(P && D.film && !P.range);
  try {
    if (neuf) { if (P.etat === 'rate') envoyerPhotos(P); if (P.etat !== 'calcul') { dire('Envoi des photos du plat…'); await P.envoi; } if (P.etat === 'rate') throw P.erreur; }
    dire('Enregistrement de la démo…'); const vieux = [...D.vieux], doigts = P && D.film ? touches() : [], code = JSON.stringify(doigts), autres = !!P && !!D.film && code !== (P.doigts || '[]');
    // la 3D est déjà prête, mais sans ces ingrédients (on a pris son temps, ou refait les flèches) : on relance le calcul avec eux
    const fiche = autres ? (await (await Depot.frais('plats/plats.json')).json()).find((x) => x.id === P.id) : null, relancer = !!fiche && fiche.statut !== 'calcul'; if (relancer) P.cree = new Date().toISOString();
    const fichiers = [[`demos/${D.id}/carte.bin`, await Coffre.fermer(carteComplete(), [...D.fichiers], D.cle)]];
    if (P && D.film) { const v = vueAuxFleches(); fichiers.push([`demos/${D.id}/${P.id}.bin`, await Coffre.fermer({}, [['tour.jpg', D.film.tour], ['nette.jpg', D.film.photos[v * D.film.parVue].blob]], D.cle)]); }
    await MesDemos.retrouver(); MesDemos.noter({ id: D.id, cle: D.cle, nom: nomResto(), cree: D.cree, plat: P ? P.id : '', nomPlat: P ? (choisi() || {}).nom || 'Plat du jour' : '', envoye: P ? P.cree : '', pret: !!(P && P.etat === 'pret') }); fichiers.push(await MesDemos.fichier());
    if (relancer) fichiers.push(...P.sha.map((s, k) => [`scans/${P.id}/photos-${k + 1}.tar.scelle`, s]));
    await Depot.envoyer({ fichiers, message: 'Démo', avance: (k) => { fil.style.width = 4 + k * 92 + '%'; }, retirer: vieux.length || relancer ? (c) => vieux.some((v) => fichiersDe(v)(c)) || (relancer && c === `plats/etiquettes/${P.id}.json`) : null,
      modifier: neuf || autres || vieux.length ? { 'plats/plats.json': (l = []) => l.filter((x) => !vieux.includes(x.id)).map((x) => { if (!(neuf || autres) || x.id !== P.id) return x; const y = { ...x, ...indices(), touches: doigts }; return relancer ? { ...y, statut: 'calcul', essai: (x.essai || 0) + 1, images: 'scans/' + P.id } : y; }) } : {} });
    if (neuf) P.range = true; if (P) P.doigts = code; if (relancer) P.etat = 'calcul'; D.vieux = []; D.enLigne = true; D.change = false; history.replaceState(null, '', Demo.adresse(D, 'demo.html')); dire('La démo est en ligne.', 'ok'); if (P && P.etat !== 'pret') suivre();
  } catch (e) {
    console.error(e); if (Depot.refuse(e)) { dire('Remets une clé, puis recommence : rien n’est perdu.', 'ko'); cleRefusee(e); } else dire('L’envoi a échoué. Vérifie la connexion et réessaie : rien n’est perdu tant que cette page reste ouverte.', 'ko');
  } finally { occupe = false; montre('fil', false); dessiner(); if (D.enLigne && !D.change) direEtat(); }
};
// du calcul jusqu'à la 3D
let horloge = 0;
function suivre() {
  const P = D.plat; arreter(); clearInterval(horloge); if (!P || !P.cree) return; horloge = setInterval(direEtat, 5000); direEtat();
  arreter = Demo.suivre(P.id, P.cree, (x) => { clearInterval(horloge); P.etat = x && x.statut === 'pret' ? 'pret' : 'echec'; if (P.etat === 'pret') { MesDemos.noter({ id: D.id, pret: true }); platEnScene(P.id); } direEtat(); dessiner(); });
}
function direEtat() {
  const P = D.plat; if (!P || occupe) return;
  const parts = Object.values(P.parts || {}), envoi = parts.length ? Math.round(parts.reduce((a, b) => a + b, 0) / 2 * 100) : 0;
  if (P.etat === 'pret') dire('Le plat est en 3D.', 'ok');
  else if (P.etat === 'echec') dire('La 3D n’a pas marché, la démo garde le plat en photos. Pour la 3D, refais le film plus lentement, avec plus de lumière.', 'ko');
  else if (P.etat === 'rate') dire('Les photos ne sont pas parties. Elles repartiront avec « Créer la démo ».', 'ko');
  else if (D.enLigne && P.cree) dire(`La démo marche déjà, avec le plat en photos. La 3D arrive ${Demo.dans(P.cree)}.`);
  else if (P.etat === 'calcul') dire('Les photos sont parties, la 3D se calcule déjà.');
  else if (P.etat === 'envoi') dire(`Envoi des photos du plat : ${Math.min(99, envoi)} %`);
}

// ---------- le QR ----------
async function copier(texte) {
  try { await navigator.clipboard.writeText(texte); return true; } catch { /* l'ancienne façon */ }
  const t = el('textarea', { readOnly: true, style: 'position:fixed;top:0;opacity:0' }); t.value = texte; $('affiche').append(t); t.select(); const ok = document.execCommand('copy'); t.remove(); return ok;
}
function ouvrirQr(d, t = {}) {
  const url = Depot.SITE + Demo.adresse(d), q = qrcode(0, 'M'); q.addData(url); q.make(); const src = q.createDataURL(12, 0), A = $('affiche');
  $('afNom').textContent = d.nom; $('afQr').src = src; $('afDl').href = q.createDataURL(16, 64); $('afDl').download = 'qr-' + (d.nom || 'demo').normalize('NFD').replace(/[^\w]+/g, '-').toLowerCase() + '.png';
  A.style.background = d.id === D.id && D.carte ? fondDe(t) : ''; A.style.setProperty('--encre', t.texte || '#fff'); A.style.setProperty('--titre', t.police_titre ? `"${t.police_titre}",system-ui` : '"Figtree",system-ui');
  $('afLien').textContent = 'Copier le lien'; $('afLien').onclick = async () => { $('afLien').textContent = (await copier(url)) ? 'Lien copié' : 'Copie impossible'; };
  // envoyé comme du texte : en « url », certains téléphones coupent la fin, et la carte ne s'ouvre plus
  montre('afEnvoyer', !!navigator.share); $('afEnvoyer').onclick = () => navigator.share({ text: url }).catch(() => { /* partage annulé */ });
  A.showModal();
}
$('montrerQr').onclick = () => ouvrirQr({ id: D.id, cle: D.cle, nom: nomResto() }, D.carte.theme);

// ---------- la clé : sans elle, la page reste fermée (.ferme, demo.html) ----------
const CLE = $('cleTexte').textContent;
const fermer = (oui) => document.documentElement.classList.toggle('ferme', oui);
function demanderCle(texte) { fermer(true); $('cleTexte').textContent = typeof texte === 'string' ? texte : CLE; $('cleMsg').textContent = $('cle').value = ''; $('cleFaire').href = Depot.FAIRE; if (!$('reglage').open) $('reglage').showModal(); $('cle').focus(); }
const cleRefusee = (e) => demanderCle(Depot.refusee(e) + ' Rien n’est perdu.');
// la touche Échap ou le bouton retour du téléphone n'ouvrent pas la page
$('reglage').addEventListener('close', () => { if (document.documentElement.classList.contains('ferme')) $('reglage').showModal(); });
$('cleForm').onsubmit = async (e) => { e.preventDefault(); $('cleMsg').textContent = 'Vérification…'; try { await Depot.essayer($('cle').value.trim()); fermer(false); animer(); $('reglage').close(); reprendre(); lister(); } catch (x) { $('cleMsg').textContent = Depot.raison(x); } };

// ---------- mes démos ----------
const etatDe = (d) => (!d.plat ? 'Le plat reste à filmer' : d.pret ? d.nomPlat + ', en 3D' : d.nomPlat + ', 3D en route');
function dessinerListe(l) {
  for (const i of ['mes', 'versMes']) montre(i, l.length && !D.ouverte); $('liste').replaceChildren(...l.map((d) => el('div', { class: 'une' }, el('a', { href: Demo.adresse(d, 'demo.html') }, d.nom), el('small', {}, etatDe(d)), el('button', { type: 'button', class: 'texte', onclick: () => ouvrirQr(d) }, 'QR code'))));
}
async function lister() {
  dessinerListe(MesDemos.visibles()); const l = await MesDemos.retrouver(); if (l.some((d) => d.plat && !d.pret)) { const P = await Depot.json('plats/plats.json').catch(() => []); for (const d of l) if (d.plat && !d.pret && P.some((p) => p.id === d.plat && p.modele)) MesDemos.noter({ id: d.id, pret: true }); }
  dessinerListe(MesDemos.visibles());
}
let sur = 0; $('supprimer').onclick = async () => {
  if (occupe) return; if (Date.now() - sur > 5000) { sur = Date.now(); $('supprimer').textContent = 'Touche encore pour la supprimer pour de bon'; setTimeout(() => { $('supprimer').textContent = 'Supprimer cette démo'; }, 5000); return; }
  if (!Depot.cle()) return demanderCle(); occupe = true; dessiner(); dire('Suppression de la démo…'); const P = [...D.vieux, ...(D.plat ? [D.plat.id] : [])];
  try { await MesDemos.retrouver(); MesDemos.effacer(D.id); await Depot.envoyer({ fichiers: [await MesDemos.fichier()], message: 'Démo supprimée', retirer: (c) => c.startsWith(`demos/${D.id}/`) || P.some((i) => fichiersDe(i)(c)), modifier: { 'plats/plats.json': (l = []) => l.filter((x) => x.demo !== D.id) } }); location.href = 'demo.html'; }
  catch (e) { console.error(e); occupe = false; dire('La démo n’a pas pu être supprimée. Vérifie la connexion et réessaie.', 'ko'); dessiner(); }
};

// ---------- les flèches posées toutes seules : leurs noms, à relire avant de montrer la carte ----------
let lues = '';
async function direFleches(id) {
  if (lues === id) return; lues = id; $('trouves').textContent = '';
  const l = await Depot.frais(`plats/etiquettes/${id}.json`).then((r) => r.json()).catch(() => []); if (lues !== id) return;
  $('trouves').textContent = l.length ? `Les flèches montrent : ${l.map((x) => x.nom).join(', ')}. Vérifie ces noms avant de montrer la carte.` : 'Aucun ingrédient reconnu à coup sûr. Touche « Corriger les flèches », puis chaque ingrédient sur le plat.';
}

// ---------- ce qui se voit, selon l'avancement ----------
// sur ordinateur, on ne tourne pas autour d'un plat : un QR code passe la démo au téléphone, qui guide le film
const TELEPHONE = matchMedia('(pointer:coarse)').matches; let relaye = '';
function relayer() {
  montre('filmer', TELEPHONE); $('importer').classList.toggle('principal', !TELEPHONE); $('importer').classList.toggle('bouton', !TELEPHONE); $('importer').classList.toggle('texte', TELEPHONE); if (TELEPHONE) return;
  montre('relais', D.enLigne); $('guide').textContent = D.enLigne ? 'Filme avec ton téléphone : l’écran et une voix te disent quoi faire à chaque moment.' : 'Filme avec ton téléphone, il te guide à chaque moment. Pour passer dessus, touche « Créer la démo sans plat » : un QR code apparaîtra ici.';
  const url = Depot.SITE + Demo.adresse(D, 'demo.html'); if (D.enLigne && relaye !== url) { relaye = url; const q = qrcode(0, 'M'); q.addData(url); q.make(); $('relaisQr').src = q.createDataURL(6, 24); }
}
function dessiner() {
  relayer();
  const P = D.plat, film = D.film, filme = !!P && P.etat !== 'photos' && !D.refaire;
  montre('choixCarte', !D.carte); montre('lue', D.carte && !D.sansPdf); montre('sansCarte', D.carte && D.sansPdf); montre('pStyle', D.carte);
  if (D.carte && !D.sansPdf) { const C = D.carte.categories, n = C.reduce((a, c) => a + (c.plats || []).length, 0); $('luTaille').textContent = `${n} plats dans ${C.length} rubriques`; $('mini').style.setProperty('--papier', D.carte.theme.fond || '#161718'); }
  montre('pPlat', !!D.carte || !!P); $('vue').classList.toggle('hide', !P || P.etat !== 'pret'); remplirPlats(); montre('avantFilm', !P || D.refaire); montre('doigt', film && D.montre && !D.refaire); const pret = !!P && P.etat === 'pret'; montre('fleches', film && !D.montre && filme && !pret); montre('platPret', filme && (!film || (pret && !D.montre)));
  $('fleDit').textContent = D.faits.length ? '' : 'Les flèches se placent toutes seules et arrivent en même temps.'; $('refaireDoigt').textContent = D.faits.length ? 'Refaire les flèches' : 'Montrer les ingrédients moi-même';
  if (pret) direFleches(P.id); if (filme) { montre('ajuster', pret); $('ajuster').href = `fleches.html?p=${P.id}&d=${D.id}${Lettrage.suite}#${D.cle}`; }
  const fini = D.enLigne && !D.change; montre('actions', !fini); montre('actions2', fini); $('barre').classList.toggle('vide', !D.carte); $('creer').disabled = occupe || !D.carte || (!!P && P.etat === 'photos'); $('creer').textContent = D.enLigne ? 'Enregistrer les changements' : P ? 'Créer la démo' : 'Créer la démo sans plat'; $('creer').classList.toggle('principal', !!P || D.enLigne); $('voirCarte').href = Demo.adresse(D); montre('supprimer', D.enLigne);
}
addEventListener('beforeunload', (e) => { if (D.change && (D.carte || D.film)) e.preventDefault(); });

// ---------- départ : une nouvelle démo, ou une démo rouverte (demo.html?d=<id>#<clé>) ----------
(async () => {
  D = vide(); const l = lienDemo(); dessiner(); if (Depot.cle()) { fermer(false); animer(); Depot.verifier().then((bonne) => { if (!bonne) cleRefusee(); }); } else demanderCle();
  if (!l) { if (Depot.cle()) lister(); return; }
  Object.assign(D, l, { ouverte: true, enLigne: true }); $('titre').textContent = 'La démo arrive…'; garnir(); $('retour').href = 'demo.html'; $('retour').lastElementChild.textContent = 'Mes démos';
  try {
    const { carte: c, fichiers } = await Demo.ouvrir(l), S = c.demo || {}, id = c.vedette; D.fichiers = fichiers; D.sansPdf = !!S.sansPdf; D.choix = S.choix || null; D.sur = S.sur !== false; D.style = c.theme.style_noms; D.avis = {};
    // on retire ce que la démo a ajouté, pour retrouver sa carte d'origine
    if (id) { D.attente = c.attente[id]; D.plat = { id, cree: D.attente.cree, etat: 'calcul', range: true }; if (S.saisi) { $('pNom').value = S.saisi.nom; $('pPrix').value = S.saisi.prix; $('pDesc').value = S.saisi.description; if (D.sansPdf) c.categories[0].plats.shift(); else c.categories.shift(); } else if (D.choix) delete c.categories[D.choix[0]].plats[D.choix[1]].plat; delete c.vedette; delete c.attente; }
    delete c.demo; D.carte = c; $('nom').value = c.nom; garnir(); $('titre').textContent = 'Démo en ligne'; const connue = MesDemos.visibles().find((x) => x.id === D.id); if (connue) D.cree = connue.cree; else MesDemos.noter({ id: D.id, cle: D.cle, nom: c.nom, cree: D.cree, plat: id || '', nomPlat: id ? (choisi() || {}).nom || '' : '', envoye: id ? D.attente.cree : '', pret: false });
    habiller(); D.change = false; dessiner(); if (D.plat) suivre();
  } catch (e) { console.error(e); $('titre').textContent = 'Démo introuvable'; dire('Ce lien n’ouvre pas de démo. Repars de « Mes démos ».', 'ko'); $('barre').classList.remove('vide'); document.querySelectorAll('.part').forEach((x) => x.classList.add('hide')); montre('actions', false); }
})();
})();
