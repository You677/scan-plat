// La liste des démos préparées. Elle est gardée sur l'appareil et, fermée avec la clé GitHub, sur le site (demos/liste.bin) :
// on retrouve sur le téléphone les démos commencées sur l'ordinateur.
// Une démo : { id, cle, nom, cree, plat, nomPlat, envoye, pret, maj } ; une démo supprimée garde { id, efface, maj } pour l'être aussi ailleurs.
(() => {
  const lire = () => { try { return JSON.parse(localStorage.getItem('demos')) || []; } catch { return []; } };
  const garder = (l) => { try { localStorage.setItem('demos', JSON.stringify(l)); } catch { /* navigation privée */ } };
  function fusion(...L) { const M = new Map(); for (const x of L.flat()) { const y = M.get(x.id); if (!y || (x.maj || 0) > (y.maj || 0)) M.set(x.id, x); } return [...M.values()].sort((a, b) => (b.cree || '').localeCompare(a.cree || '')); }
  const cle = () => Coffre.cleDe('mes démos ' + Depot.cle());
  async function retrouver() {
    if (Depot.cle()) try { garder(fusion(lire(), (await Coffre.ouvrir(await (await Depot.frais('demos/liste.bin')).arrayBuffer(), await cle())).carte)); } catch { /* pas encore de liste, ou une autre clé */ }
    return visibles();
  }
  const visibles = () => lire().filter((d) => !d.efface);
  const noter = (d) => garder(fusion([{ ...lire().find((x) => x.id === d.id), ...d, maj: Date.now() }], lire()));
  const effacer = (id) => garder(fusion([{ id, efface: true, maj: Date.now() }], lire()));
  // à joindre à chaque envoi
  const fichier = async () => ['demos/liste.bin', await Coffre.fermer(lire(), [], await cle())];
  window.MesDemos = { visibles, retrouver, noter, effacer, fichier };
})();
