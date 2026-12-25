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
  // Les photos du film montrent aussi la pièce et les gens autour du plat. Elles partent scellées avec une clé publique : ce téléphone lui-même
  // ne peut plus les rouvrir, seul le calcul 3D le peut (pipeline/ouvrir.js, qui décrit le format). La clé se fait avec cle-films.yml.
  const CLE_FILMS = 'yYsRVpoLg3iGuoa3txaDp4C-Dld3k7lXOO2YvMAjA2fl7Fp_gNlP6s4KKQeyXn6DfVktc0d4HyZKdMwOeFClx6QZ-_g_T12GrnyS3BFipFpu8hS8qcHF2QRVUn79rj-l7ovyNG4yZFPvCjjrDX79Yy03nDh6UgT3oGFA0cNxsVGJyXILhQuEg9Cmw4XJY56g1qHUzeSl2bLrJyy1oV1LXGuzWThUF9KSwQG8XzLNCXxKpu5W7DGZ8p_7mz0ELOhR0xg36isyj2woLrLyB1-VP7TypGRVOm5bO5qrfjROogisnD7wyCYP5odNDlK1O1DmgirPxIOBdW0_8Z6ov0U496m4m6cmKjitUL0RLMJeFo1yWARYJNTorJLcbCT5rq8CVH8KtascFDCI3NW4rUZiGEfBjqpUcoRWq7tMx3fY_L-QdH2xEQTFlB99-1EBZ7xaHylrujFi_9llQCS94Ym6aZnL0yNoyQDZJ1ypID6fHfi1T03bnS6TgxPuOTinq0l3';
  async function sceller(blob) {
    const RSA = { name: 'RSA-OAEP', hash: 'SHA-256' }, publique = await crypto.subtle.importKey('jwk', { kty: 'RSA', e: 'AQAB', n: CLE_FILMS, alg: 'RSA-OAEP-256', ext: true }, RSA, false, ['encrypt']);
    const cle = crypto.getRandomValues(new Uint8Array(32)), iv = crypto.getRandomValues(new Uint8Array(12)), aes = await crypto.subtle.importKey('raw', cle, 'AES-GCM', false, ['encrypt']);
    return new Blob([await crypto.subtle.encrypt(RSA, publique, cle), iv, await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aes, await blob.arrayBuffer())], { type: 'application/octet-stream' });
  }
  window.Coffre = { nouvelleCle, cleDe, fermer, ouvrir, relier, adresse, sceller };
})();
