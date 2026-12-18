// Création d'un plat depuis le téléphone : envoi de la vidéo + images du tour + fiche,
// en un seul enregistrement sur GitHub. Le calcul 3D se lance ensuite tout seul (GitHub Actions).
(() => {
const $ = (id) => document.getElementById(id);
const OWNER = 'You677', REPO = 'scan-plat', BRANCH = 'main';
const SITE = 'https://you677.github.io/scan-plat/';
const API = `https://api.github.com/repos/${OWNER}/${REPO}`;
const show = (id) => { document.querySelectorAll('.screen,#cam').forEach((e) => e.classList.add('hide')); $(id).classList.remove('hide'); };
const token = () => localStorage.getItem('ghToken') || '';

// --- Réglage de la clé ---
let afterSetup = null;
$('setupBtn').onclick = () => { afterSetup = null; $('tokIn').value = ''; $('tokErr').textContent = ''; show('setup'); };
$('tokBack').onclick = () => show(afterSetup ? 'done' : 'start');
$('tokSave').onclick = async () => {
  const t = $('tokIn').value.trim();
  $('tokErr').textContent = 'Vérification…';
  try {
    const r = await fetch(API, { headers: { Authorization: 'Bearer ' + t } });
    const j = await r.json();
    if (!r.ok || !j.permissions || !j.permissions.push) throw new Error();
    localStorage.setItem('ghToken', t);
    $('tokErr').textContent = '';
    if (afterSetup) { show('done'); afterSetup(); } else show('start');
  } catch {
    $('tokErr').textContent = "Cette clé ne marche pas. Vérifie qu'elle donne bien « Contents : Read and write » sur scan-plat.";
  }
};

// --- Outils ---
async function gh(path, opt = {}) {
  const r = await fetch(API + path, { ...opt, headers: { Authorization: 'Bearer ' + token(), Accept: 'application/vnd.github+json', ...(opt.body ? { 'Content-Type': 'application/json' } : {}) } });
  if (!r.ok) { const e = new Error('GitHub ' + r.status); e.status = r.status; throw e; }
  return r.json();
}
const b64 = (buf) => new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(fr.result.split(',')[1]); fr.readAsDataURL(new Blob([buf])); });
const slug = (s) => (s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'plat') + '-' + Date.now().toString(36).slice(-4);

// Images du tour : 24 vues tirées de la vidéo, rangées en grille 6 x 4.
async function makeTour(blob, dur) {
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = URL.createObjectURL(blob);
  await new Promise((ok, ko) => { v.onloadeddata = ok; v.onerror = ko; setTimeout(ok, 8000); });
  let D = isFinite(v.duration) && v.duration > 0 ? v.duration : dur;
  const N = 24, CW = 320, CH = Math.round(CW * (v.videoHeight || 480) / (v.videoWidth || 640));
  const c = document.createElement('canvas'); c.width = CW * 6; c.height = CH * 4;
  const g = c.getContext('2d');
  for (let i = 0; i < N; i++) {
    await new Promise((ok) => { v.onseeked = ok; v.currentTime = Math.min(D - 0.1, (i + 0.5) * D / N); setTimeout(ok, 3000); });
    g.drawImage(v, (i % 6) * CW, Math.floor(i / 6) * CH, CW, CH);
    $('busyInfo').textContent = `Je prépare les images du tour (${i + 1}/${N})…`;
  }
  return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.8));
}

async function save(fiche, files) {
  // un seul « commit » avec tous les fichiers ; on réessaie si le site a bougé entre-temps
  for (let essai = 0; essai < 4; essai++) {
    const ref = await gh(`/git/ref/heads/${BRANCH}`);
    const head = await gh(`/git/commits/${ref.object.sha}`);
    let plats = [];
    try { const f = await gh(`/contents/plats/plats.json?ref=${ref.object.sha}`); plats = JSON.parse(decodeURIComponent(escape(atob(f.content.replace(/\n/g, ''))))); } catch (e) { if (e.status !== 404) throw e; }
    plats = plats.filter((p) => p.id !== fiche.id); plats.push(fiche);
    const tree = [];
    for (const [path, blobSha] of files) tree.push({ path, mode: '100644', type: 'blob', sha: blobSha });
    const json = await gh('/git/blobs', { method: 'POST', body: JSON.stringify({ content: JSON.stringify(plats, null, 1), encoding: 'utf-8' }) });
    tree.push({ path: 'plats/plats.json', mode: '100644', type: 'blob', sha: json.sha });
    const t = await gh('/git/trees', { method: 'POST', body: JSON.stringify({ base_tree: head.tree.sha, tree }) });
    const c = await gh('/git/commits', { method: 'POST', body: JSON.stringify({ message: 'Nouveau plat : ' + fiche.nom, tree: t.sha, parents: [ref.object.sha] }) });
    try { await gh(`/git/refs/heads/${BRANCH}`, { method: 'PATCH', body: JSON.stringify({ sha: c.sha }) }); return; }
    catch (e) { if (e.status !== 422) throw e; }
  }
  throw new Error('conflit');
}

async function create() {
  const s = window.scan;
  const nom = $('fNom').value.trim();
  if (!s || !s.blob) { $('createErr').textContent = "Il n'y a pas de vidéo. Recommence le scan."; return; }
  if (!nom) { $('createErr').textContent = 'Donne un nom au plat.'; $('fNom').focus(); return; }
  if (!token()) { afterSetup = create; $('tokErr').textContent = ''; show('setup'); return; }
  $('createErr').textContent = '';
  show('busy');
  try {
    const id = slug(nom);
    const tour = await makeTour(s.blob, s.dur);
    $('busyInfo').textContent = 'J’envoie la vidéo sur ton site… (garde l’écran allumé)';
    const vid = await gh('/git/blobs', { method: 'POST', body: JSON.stringify({ content: await b64(await s.blob.arrayBuffer()), encoding: 'base64' }) });
    const img = await gh('/git/blobs', { method: 'POST', body: JSON.stringify({ content: await b64(await tour.arrayBuffer()), encoding: 'base64' }) });
    $('busyInfo').textContent = 'J’enregistre le plat…';
    const fiche = { id, nom, description: $('fDesc').value.trim(), prix: $('fPrix').value.trim(),
      taille: Number($('fTaille').value) || 25, video: `videos/${id}.${s.ext}`, tour: `tours/${id}.jpg`, modele: '', statut: 'calcul', cree: new Date().toISOString() };
    await save(fiche, [[fiche.video, vid.sha], [fiche.tour, img.sha]]);
    const url = `${SITE}voir.html?p=${id}`;
    const qr = qrcode(0, 'M'); qr.addData(url); qr.make();
    const qrUrl = qr.createDataURL(10, 4);
    $('qr').innerHTML = `<img alt="QR code du plat" src="${qrUrl}">`;
    $('resNom').textContent = nom;
    $('resOpen').href = url;
    $('resQr').href = qrUrl; $('resQr').download = `qr-${id}.png`;
    show('result');
  } catch (e) {
    console.error(e);
    show('done');
    $('createErr').textContent = e.status === 401 || e.status === 403 || e.status === 404
      ? 'Ta clé GitHub ne marche plus. Appuie à nouveau sur le bouton pour la remettre.'
      : "L'envoi a échoué (connexion ?). Réessaie, ta vidéo est toujours là.";
    if (e.status === 401 || e.status === 403 || e.status === 404) localStorage.removeItem('ghToken');
  }
}
$('createBtn').onclick = create;
$('newBtn').onclick = () => show('start');
})();
