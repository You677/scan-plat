// Le lien d'une démo : carte.html?d=<id>#<clé>. Un copier-coller l'abîme parfois (le # devient %23, un point ou une espace se colle au bout, la fin
// disparaît) : on relit ce qui reste. Sans clé, l'appareil la connaît peut-être déjà : celui qui a préparé la démo, ou qui l'a déjà ouverte.
window.lienDemo = () => {
  const d = new URLSearchParams(location.search).get('d'); if (!d) return null;
  const lisible = (s) => { try { return decodeURIComponent(s); } catch { return s; } }, connues = (nom) => { try { return JSON.parse(localStorage.getItem(nom)) || []; } catch { return []; } };
  const id = (d.match(/^[a-z0-9]+/) || [''])[0], dans = [location.hash, d.slice(id.length)].map((s) => (lisible(s).match(/[\w-]{22}/) || [])[0]).find(Boolean);
  const cle = dans || [...connues('demos'), ...connues('ouvertes')].filter((x) => x.id === id).map((x) => x.cle).find(Boolean) || '';
  if (cle) {
    try { localStorage.setItem('ouvertes', JSON.stringify([{ id, cle }, ...connues('ouvertes').filter((x) => x.id !== id)].slice(0, 20))); } catch { /* pas de place, ou stockage fermé */ }
    const q = new URLSearchParams(location.search); q.set('d', id); if (d !== id || location.hash.slice(1) !== cle) history.replaceState(history.state, '', `${location.pathname}?${q}#${cle}`);      // l'adresse se recopie, elle aussi
  }
  return { id, cle };
};
