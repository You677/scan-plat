// Les photos d'un film montrent aussi la pièce et les gens autour du plat, et ce dépôt est public : le téléphone les verrouille avant de
// les envoyer (Coffre.sceller, lib/coffre.js), avec une clé publique. La clé qui ouvre n'est que dans un brouillon de release, que seul
// le propriétaire du dépôt et ses calculs peuvent lire (voir cle-films.yml).
// Usage : node ouvrir.js CLE.json DOSSIER SORTIE    ouvre chaque DOSSIER/*.scelle dans SORTIE, sans l'extension
//         node ouvrir.js --nouvelle CLE.json        crée la clé et affiche sa partie publique, à recopier dans lib/coffre.js
const fs = require('fs'), path = require('path');
const { subtle } = globalThis.crypto, RSA = { name: 'RSA-OAEP', hash: 'SHA-256' };

async function nouvelle(fichier) {
  const p = await subtle.generateKey({ ...RSA, modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]) }, true, ['encrypt', 'decrypt']);
  fs.writeFileSync(fichier, JSON.stringify(await subtle.exportKey('jwk', p.privateKey)), { mode: 0o600, flag: 'wx' });
  console.log('clé publique :', (await subtle.exportKey('jwk', p.publicKey)).n);
}

// Un fichier scellé : la clé du fichier (AES-256), elle-même verrouillée avec la clé publique (384 octets), 12 octets tirés au hasard, puis le contenu.
async function ouvrir(cle, dossier, sortie) {
  const prive = await subtle.importKey('jwk', JSON.parse(fs.readFileSync(cle, 'utf8')), RSA, false, ['decrypt']); fs.mkdirSync(sortie, { recursive: true });
  for (const f of fs.readdirSync(dossier).filter((x) => x.endsWith('.scelle'))) {
    const b = fs.readFileSync(path.join(dossier, f)), aes = await subtle.importKey('raw', await subtle.decrypt(RSA, prive, b.subarray(0, 384)), 'AES-GCM', false, ['decrypt']);
    fs.writeFileSync(path.join(sortie, f.slice(0, -'.scelle'.length)), Buffer.from(await subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(384, 396) }, aes, b.subarray(396))));
  }
}

const [a, b, c] = process.argv.slice(2);
(a === '--nouvelle' ? nouvelle(b) : ouvrir(a, b, c)).catch((e) => { console.error('films scellés :', e.message); process.exit(1); });
