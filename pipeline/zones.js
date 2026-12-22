// Les ingrédients touchés sur la photo sont déjà replacés sur le modèle (build.py) : ici on cherche le contour de chacun,
// avec la même recherche que la page Flèches, et on écrit plats/etiquettes/<id>.json.
// Usage : node pipeline/zones.js plat.glb ingredients.json sortie.json
const fs = require('fs'), path = require('path'), sharp = require('sharp');
require('../lib/morceaux.js');
const { Morceaux } = globalThis;      // le fichier est fait pour les pages : il se range dans l'espace commun

const [glb, entree, sortie] = process.argv.slice(2);
const PHOTO = 768;                       // comme lirePhoto() dans lib/ingredients.js
// ce qui est étalé dans le plat n'a pas de contour : on montre une cuillerée
const ETALE = /\b(semoule|couscous|riz|sauce|puree|creme|bouillon|jus|coulis|soupe|veloute|boulgour|quinoa|lentilles?|polenta|houmous|mousse|glacage)\b/;
const simple = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function lireGlb(fichier) {
  const b = fs.readFileSync(fichier), l = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + l)), bin = b.subarray(28 + l);
  const TYPES = { 5126: ['readFloatLE', 4, Float32Array], 5125: ['readUInt32LE', 4, Uint32Array], 5123: ['readUInt16LE', 2, Uint32Array] }, NB = { SCALAR: 1, VEC2: 2, VEC3: 3 };
  const lire = (i) => {
    const a = j.accessors[i], v = j.bufferViews[a.bufferView], [f, t, T] = TYPES[a.componentType], n = NB[a.type], pas = v.byteStride || t * n, o = (v.byteOffset || 0) + (a.byteOffset || 0), r = new T(a.count * n);
    for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) r[k * n + c] = bin[f](o + k * pas + c * t);
    return r;
  };
  const p = j.meshes[0].primitives[0], t = j.materials[p.material].pbrMetallicRoughness.baseColorTexture.index, v = j.bufferViews[j.images[j.textures[t].source].bufferView];
  return { pos: lire(p.attributes.POSITION), uv: lire(p.attributes.TEXCOORD_0), idx: lire(p.indices), image: bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength) };
}

(async () => {
  // un long morceau est touché en plusieurs points (le doigt glisse dessus) : ils portent le même nom
  const groupes = new Map();
  for (const { nom, pos } of JSON.parse(fs.readFileSync(entree, 'utf8'))) { const k = simple(nom); if (!groupes.has(k)) groupes.set(k, { nom, pts: [] }); groupes.get(k).pts.push(pos); }
  const g = lireGlb(glb);
  const d = await sharp(g.image).resize(PHOTO, PHOTO, { fit: 'fill' }).ensureAlpha().raw().toBuffer();
  const M = Morceaux.maillage(g.pos, g.idx, g.uv, { l: PHOTO, h: PHOTO, d: new Uint8ClampedArray(d) });
  const zones = [...groupes.values()].slice(0, 8).map(({ nom, pts }) => {
    const r = Morceaux.proposer(M, { pts, moins: [], r: 0.03, etale: false });
    const etale = ETALE.test(simple(nom)) || r.note < 0.3;
    console.log(nom, etale ? 'étalé' : `${Math.round(r.r * 1000)} mm, note ${r.note}`);
    return etale ? { nom, pts: [pts[pts.length >> 1]], r: 0.022, etale } : { nom, pts, r: r.r };
  });
  fs.mkdirSync(path.dirname(sortie), { recursive: true });
  fs.writeFileSync(sortie, JSON.stringify(zones, null, 1) + '\n');
})();
