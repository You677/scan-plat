// Une démo pour un restaurant : sa carte dans un coffre (coffre.js) et un plat filmé, dont la 3D se calcule pendant qu'on regarde déjà la carte.
//   demos/<id>/carte.bin   la carte et ses images           demos/<id>/<plat>.bin   le plat en photos, utile seulement avant la 3D
// La clé du coffre n'est que dans le lien : carte.html?d=<id>#<clé>
(() => {
  const DUREE = 150;      // secondes entre l'arrivée des photos et le plat en 3D (mesuré : 2 min 20 à 2 min 30)
  const adresse = (d, page = 'carte.html') => `${page}?d=${d.id}#${d.cle}`;
  const lien = () => { const id = new URLSearchParams(location.search).get('d'); return id ? { id, cle: location.hash.slice(1) } : null; };
  const nouvelId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (x) => 'abcdefghijkmnpqrstuvwxyz23456789'[x % 32]).join('');

  // avance(0 à 1) pendant le téléchargement
  async function telecharger(chemin, avance) {
    const r = await Depot.frais(chemin), total = +r.headers.get('Content-Length') || 0; if (!avance || !total || !r.body) return r.arrayBuffer();
    const L = r.body.getReader(), M = []; let n = 0; for (;;) { const { done, value } = await L.read(); if (done) break; M.push(value); n += value.length; avance(Math.min(1, n / total)); }
    return new Blob(M).arrayBuffer();
  }
  const ouvrir = async (d, avance) => Coffre.ouvrir(await telecharger(`demos/${d.id}/carte.bin`, avance), d.cle);
  // le plat en photos → { tour, nette } : l'image du tour, et la photo aux flèches en grand
  const photos = async (d, plat) => { const { fichiers: F } = await Coffre.ouvrir(await telecharger(`demos/${d.id}/${plat}.bin`), d.cle); return { tour: Coffre.adresse(F.get('tour.jpg')), nette: F.has('nette.jpg') ? Coffre.adresse(F.get('nette.jpg')) : null }; };

  // La réalité augmentée du téléphone ne lit que les fichiers du site : prévient quand ils y sont.
  async function attendreSite(chemin) { for (let k = 0; k < 40; k++) { if (!(await Depot.base(chemin))) return true; await new Promise((ok) => setTimeout(ok, 7000)); } return false; }

  /* Suit le calcul d'un plat envoyé à l'heure « cree ». fin(fiche) quand il est prêt ou a échoué, fin(null) si rien n'arrive en 30 minutes.
     Peu de questions à GitHub : une en arrivant, puis quand le plat devrait être prêt. Renvoie de quoi arrêter. */
  function suivre(plat, cree, fin) {
    let minuteur = 0, clos = false; const passe = () => Math.max(0, (Date.now() - Date.parse(cree)) / 1000);
    const voir = async () => {
      clearTimeout(minuteur); let p = null; try { p = (await (await Depot.frais('plats/plats.json')).json()).find((x) => x.id === plat); } catch { /* on redemandera */ }
      if (clos) return; const t = passe(); if ((p && (p.statut === 'pret' || p.statut === 'echec')) || t > 1800) { arreter(); fin(p && p.statut !== 'calcul' ? p : null); return; }
      minuteur = setTimeout(voir, (t < DUREE - 35 ? DUREE - 30 - t : t < 300 ? 8 : 45) * 1000);
    };
    const revenu = () => { if (!document.hidden && passe() > DUREE - 35) voir(); };      // un téléphone en veille arrête les minuteries
    const arreter = () => { clos = true; clearTimeout(minuteur); document.removeEventListener('visibilitychange', revenu); };
    document.addEventListener('visibilitychange', revenu); voir(); return arreter;
  }
  // la part du calcul déjà faite, de 0 à 1 : jamais pleine avant l'arrivée de la 3D
  const part = (cree) => { const t = Math.max(0, (Date.now() - Date.parse(cree)) / 1000) / DUREE; return t < 0.9 ? t : 1 - 0.1 * Math.exp((0.9 - t) * 4); };
  // « dans 2 minutes », « dans moins d'une minute », « dans un instant »
  function dans(cree) {
    const r = DUREE - (Date.now() - Date.parse(cree)) / 1000, m = Math.ceil(r / 60 - 0.25);
    return r < 12 ? 'dans un instant' : r < 60 ? 'dans moins d’une minute' : `dans ${Math.min(3, Math.max(1, m))} minute${m > 1 ? 's' : ''}`;
  }
  window.Demo = { DUREE, adresse, lien, nouvelId, ouvrir, photos, attendreSite, suivre, dans, part };
})();
