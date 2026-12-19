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

// Images tirées de la vidéo : ~108 vues nettes pour le calcul 3D, dont 36 pour le tour 360°.
async function extract(blob, dur) {
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = URL.createObjectURL(blob);
  await new Promise((ok, ko) => { v.onloadeddata = ok; v.onerror = () => ko(new Error('video')); setTimeout(ok, 10000); });
  const D = isFinite(v.duration) && v.duration > 0 ? v.duration : dur;
  const vw = v.videoWidth || 640, vh = v.videoHeight || 480;
  const N = 108, k = Math.min(1, 1600 / Math.max(vw, vh));
  const big = document.createElement('canvas'); big.width = Math.round(vw * k); big.height = Math.round(vh * k);
  const tk = 480 / Math.max(vw, vh), TW = Math.round(vw * tk), TH = Math.round(vh * tk);
  const tour = document.createElement('canvas'); tour.width = TW * 6; tour.height = TH * 6;
  const gb = big.getContext('2d'), gt = tour.getContext('2d');
  const frames = [];
  for (let i = 0; i < N; i++) {
    await new Promise((ok) => { v.onseeked = ok; v.currentTime = Math.min(D - 0.05, (i + 0.5) * D / N); setTimeout(ok, 4000); });
    gb.drawImage(v, 0, 0, big.width, big.height);
    frames.push(await new Promise((ok) => big.toBlob(ok, 'image/jpeg', 0.9)));
    if (i % 3 === 1) { const j = (i - 1) / 3; gt.drawImage(v, (j % 6) * TW, Math.floor(j / 6) * TH, TW, TH); }
    $('busyInfo').textContent = `Je prépare les images du plat (${i + 1}/${N})…`;
  }
  URL.revokeObjectURL(v.src);
  return { frames, tour: await new Promise((ok) => tour.toBlob(ok, 'image/jpeg', 0.85)) };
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
    const { frames, tour } = await extract(s.blob, s.dur);
    const files = [];
    let done = 0;
    const up = async (blob, path) => {
      for (let t = 0; ; t++) {
        try { const r = await gh('/git/blobs', { method: 'POST', body: JSON.stringify({ content: await b64(await blob.arrayBuffer()), encoding: 'base64' }) }); files.push([path, r.sha]); break; }
        catch (e) { if (t >= 2 || e.status === 401 || e.status === 403 || e.status === 404) throw e; await new Promise((ok) => setTimeout(ok, 1500)); }
      }
      done++; $('busyInfo').textContent = `J’envoie les images sur ton site (${done}/${frames.length + 1})… garde l’écran allumé`;
    };
    await up(tour, `tours/${id}.jpg`);
    const queue = frames.map((f, i) => [f, `scans/${id}/f_${String(i + 1).padStart(3, '0')}.jpg`]);
    await Promise.all([0, 1, 2, 3].map(async () => { while (queue.length) { const [f, p] = queue.shift(); await up(f, p); } }));
    $('busyInfo').textContent = 'J’enregistre le plat…';
    const fiche = { id, nom, description: $('fDesc').value.trim(), prix: $('fPrix').value.trim(),
      taille: Number($('fTaille').value) || 25, images: `scans/${id}`, tour: `tours/${id}.jpg`, tourN: 36, tourCols: 6,
      modele: '', statut: 'calcul', cree: new Date().toISOString() };
    await save(fiche, files);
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
$('fileIn').onchange = () => {
  const f = $('fileIn').files[0]; if (!f) return;
  window.scan = { blob: f, dur: 40, ext: (f.name.split('.').pop() || 'mp4').toLowerCase() };
  $('replay').src = URL.createObjectURL(f);
  $('dlBtn').classList.add('hide');
  $('doneInfo').textContent = 'Vidéo importée. Donne un nom au plat et crée-le.';
  $('createErr').textContent = '';
  show('done');
  $('fileIn').value = '';
};
})();
