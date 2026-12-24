// La carte d'un vrai restaurant ne doit pas traîner en clair sur un site public. Une démo part donc dans un coffre (AES-GCM),
// et la clé n'existe que dans le lien du QR code, après le # : elle n'est écrite nulle part sur le site.
// Dans le coffre : un en-tête JSON { carte, fichiers: [[chemin, type, taille]] }, puis les images à la suite.
(() => {
  const versTexte = (u) => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const versOctets = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  // sans tiret : à la fin d'un lien, certaines applis le prennent pour de la ponctuation et le laissent de côté
  const nouvelleCle = () => { let c; do c = versTexte(crypto.getRandomValues(new Uint8Array(16))); while (/[-_]/.test(c)); return c; };
  // une clé tirée d'un texte secret : la même sur tous les appareils qui le connaissent
  const cleDe = async (texte) => versTexte(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texte))).subarray(0, 16));
  const lireCle = (s) => crypto.subtle.importKey('raw', versOctets(s), 'AES-GCM', false, ['encrypt', 'decrypt']);

  async function fermer(carte, fichiers, cle) {
    const L = [...fichiers], tete = new TextEncoder().encode(JSON.stringify({ carte, fichiers: L.map(([c, b]) => [c, b.type, b.size]) })), taille = new Uint8Array(4);
    new DataView(taille.buffer).setUint32(0, tete.length);
    const clair = await new Blob([taille, tete, ...L.map(([, b]) => b)]).arrayBuffer(), iv = crypto.getRandomValues(new Uint8Array(12));
    return new Blob([iv, await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await lireCle(cle), clair)], { type: 'application/octet-stream' });
  }
  async function ouvrir(donnees, cle) {
    const d = new Uint8Array(donnees), clair = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: d.subarray(0, 12) }, await lireCle(cle), d.subarray(12));
    const n = new DataView(clair).getUint32(0), { carte, fichiers } = JSON.parse(new TextDecoder().decode(new Uint8Array(clair, 4, n))), M = new Map(); let o = 4 + n;
    for (const [chemin, type, taille] of fichiers) { M.set(chemin, new Blob([new Uint8Array(clair, o, taille)], { type })); o += taille; }
    return { carte, fichiers: M };
  }
  // Remplace partout dans la carte les chemins des images du coffre par leur adresse sur cet appareil
  const adresses = new WeakMap(), adresse = (b) => { if (!adresses.has(b)) adresses.set(b, URL.createObjectURL(b)); return adresses.get(b); };
  function relier(carte, fichiers) {
    const U = new Map([...fichiers].map(([c, b]) => [c, adresse(b)]));
    const passer = (x) => (typeof x === 'string' ? U.get(x) || x : Array.isArray(x) ? x.map(passer) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, passer(v)])) : x);
    return passer(carte);
  }
  window.Coffre = { nouvelleCle, cleDe, fermer, ouvrir, relier, adresse };
})();
