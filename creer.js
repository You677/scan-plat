// Un plat seul, avec son QR code : on le filme (ou on importe une vidéo), on lui donne un nom, et tout part sur le site en un seul enregistrement.
// Le calcul de la 3D se lance ensuite tout seul (GitHub Actions).
(() => {
const $ = (id) => document.getElementById(id);
const montrer = (id) => { document.querySelectorAll('.screen').forEach((e) => e.classList.add('hide')); $(id).classList.remove('hide'); };
let film = null;      // { blob, dur, chemin }

// ---- filmer ou importer ----
function pret(blob, dur, texte, chemin = null) {
  film = { blob, dur, chemin }; const url = URL.createObjectURL(blob), d = $('dlBtn'); $('replay').src = url; d.href = url; d.classList.toggle('hide', blob instanceof File);
  d.download = `plat-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.${blob.type.includes('webm') ? 'webm' : 'mp4'}`;
  $('doneInfo').textContent = texte; $('createErr').textContent = ''; montrer('done');
}
$('startBtn').onclick = async () => {
  $('startErr').textContent = '';
  try {
    const r = await Scan.filmer(); if (!r) return; const pct = Math.round(r.couvert * 100);
    pret(r.blob, r.dur, pct >= 100 ? 'Le plat est filmé sous tous les angles. Donne-lui un nom et crée-le.' : `Film arrêté à ${pct} %. Tu peux créer le plat quand même, ou recommencer pour un meilleur résultat.`, r.chemin);
  } catch { $('startErr').textContent = 'Je n’ai pas accès à la caméra. Autorise-la pour ce site, puis réessaie.'; }
};
$('fileIn').onchange = () => { const f = $('fileIn').files[0]; $('fileIn').value = ''; if (f) pret(f, 0, 'Vidéo importée. Donne un nom au plat et crée-le.'); };
$('againBtn').onclick = $('newBtn').onclick = () => montrer('start');

// ---- la clé ----
let ensuite = null; const CLE = $('tokTexte').textContent, EXPIREE = 'Ta clé a expiré, ou elle a été supprimée sur GitHub. Fais-en une nouvelle et colle-la ici.';
function demanderCle(suite, texte = CLE) { ensuite = suite; $('tokIn').value = ''; $('tokErr').textContent = ''; $('tokTexte').textContent = texte; montrer('setup'); }
$('tokFaire').href = Depot.FAIRE;
if (Depot.cle()) Depot.verifier().then((bonne) => { if (!bonne && !$('start').classList.contains('hide')) demanderCle(null, EXPIREE); });
$('setupBtn').onclick = () => demanderCle(null);
$('tokBack').onclick = () => montrer(ensuite ? 'done' : 'start');
$('tokSave').onclick = async () => {
  $('tokErr').textContent = 'Vérification…';
  try { await Depot.essayer($('tokIn').value.trim()); if (ensuite) ensuite(); else montrer('start'); }
  catch { $('tokErr').textContent = 'Cette clé ne marche pas. Vérifie qu’elle donne bien « Contents : Read and write » sur scan-plat.'; }
};

// ---- créer ----
async function creer() {
  const nom = $('fNom').value.trim(), dire = (t) => { $('busyInfo').textContent = t; };
  if (!film) { $('createErr').textContent = 'Il n’y a pas de vidéo. Recommence le film.'; return; }
  if (!nom) { $('createErr').textContent = 'Donne un nom au plat.'; $('fNom').focus(); return; }
  if (!Depot.cle()) return demanderCle(creer);
  $('createErr').textContent = ''; montrer('busy'); dire('Je prépare le plat…');
  try {
    const id = Depot.identifiant(nom, 'plat'), F = await Film.photos(film.blob, { duree: film.dur, chemin: film.chemin, avance: (k) => dire(`Je garde les photos les plus nettes : ${Math.round(k * 100)} %`) });
    const photos = F.photos.map((p) => [p.nom, p.blob]), moitie = photos.length / 2;
    const fiche = { id, nom, description: $('fDesc').value.trim(), prix: $('fPrix').value.trim(), taille: Number($('fTaille').value) || 25, images: `scans/${id}`, tour: `tours/${id}.jpg`, tourN: F.n, tourCols: F.colonnes, modele: '', statut: 'calcul', cree: new Date().toISOString() };
    await Depot.envoyer({
      fichiers: [[fiche.tour, F.tour], [`scans/${id}/photos-1.tar`, Depot.paquet(photos.slice(0, moitie))], [`scans/${id}/photos-2.tar`, Depot.paquet(photos.slice(moitie))]],
      modifier: { 'plats/plats.json': (l = []) => [...l, fiche] }, message: 'Nouveau plat : ' + nom, avance: (k) => dire(`J’envoie les photos sur ton site : ${Math.round(k * 100)} %. Garde l’écran allumé.`),
    });
    const url = `${Depot.SITE}voir.html?p=${id}`, q = qrcode(0, 'M'); q.addData(url); q.make(); const image = q.createDataURL(10, 4), i = new Image(); i.alt = 'QR code du plat'; i.src = image;
    $('qr').replaceChildren(i); $('resNom').textContent = nom; $('resOpen').href = url; $('resQr').href = image; $('resQr').download = `qr-${id}.png`; montrer('result');
  } catch (e) {
    console.error(e); if (Depot.refuse(e)) { Depot.oublier(); return demanderCle(creer, EXPIREE + ' Ta vidéo est toujours là.'); }
    montrer('done'); $('createErr').textContent = e.code === 'court' ? 'La vidéo est trop courte. Il faut au moins un tour complet du plat.' : e.code === 'video' ? 'Cette vidéo ne s’ouvre pas sur cet appareil. Essaie depuis le téléphone qui l’a filmée.' : 'L’envoi a échoué, sans doute à cause de la connexion. Réessaie, ta vidéo est toujours là.';
  }
}
$('createBtn').onclick = creer;
})();
