// Des lettres en volume, dans n'importe quelle police de la page : on dessine le signe, on suit son contour, on lui donne une épaisseur.
// tracer(signe, police CSS à 100px) → une géométrie dont 1 unité vaut la taille de la police (faces : matière 0, tranche : matière 1), ou null pour une espace
import * as THREE from 'three';

const T = 200, MARGE = 60, faits = new Map(), c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true });

export function tracer(signe, police) {
  const cle = police + signe; if (!faits.has(cle)) faits.set(cle, faire(signe, police.replace('100px', T + 'px'))); return faits.get(cle);
}
tracer.oublier = () => faits.clear();

function faire(signe, police) {
  x.font = police; const l = c.width = Math.ceil(x.measureText(signe).width) + MARGE * 2, h = c.height = Math.ceil(T * 1.7), base = Math.round(T * 1.2);
  x.font = police; x.fillStyle = '#000'; x.fillText(signe, MARGE, base); const A = x.getImageData(0, 0, l, h).data;
  const boucles = contours((i, j) => A[(j * l + i) * 4 + 3] / 255, l, h).map((B) => simplifier(B.map(([a, b]) => new THREE.Vector2((a - MARGE) / T, (base - b) / T)), 0.0022)).filter((B) => B.length > 2 && Math.abs(THREE.ShapeUtils.area(B)) > 0.0004);
  if (!boucles.length) return null;
  // une boucle contenue dans un nombre impair d'autres est un trou
  const dedans = (p, B) => { let o = false; for (let i = 0, j = B.length - 1; i < B.length; j = i++) if ((B[i].y > p.y) !== (B[j].y > p.y) && p.x < (B[j].x - B[i].x) * (p.y - B[i].y) / (B[j].y - B[i].y) + B[i].x) o = !o; return o; };
  const G = boucles.map((B) => ({ B, n: boucles.filter((C) => C !== B && dedans(B[0], C)).length })), formes = G.filter((g) => g.n % 2 === 0).map((g) => { const s = new THREE.Shape(g.B); s.holes = G.filter((t) => t.n === g.n + 1 && dedans(t.B[0], g.B)).map((t) => new THREE.Path(t.B)); return s; });
  return new THREE.ExtrudeGeometry(formes, { depth: 0.17, bevelEnabled: false, curveSegments: 1 });
}

// la même lettre, mais bombée comme une matière qui a fondu : le relief monte du bord vers le milieu du trait
const F = 100, FLANC = 0.08, BOMBE = 0.13, ROND = 0.15;      // finesse, flanc droit, hauteur du bombé et distance au bord où il est plein (en taille de police)
export function fondre(signe, police) { const cle = 'fondu ' + police + signe; if (!faits.has(cle)) faits.set(cle, gonfler(signe, police.replace('100px', F + 'px'))); return faits.get(cle); }

function gonfler(signe, police) {
  const M = 24; x.font = police; const l = c.width = Math.ceil(x.measureText(signe).width) + M * 2, h = c.height = Math.ceil(F * 1.95), base = Math.round(F * 1.2);
  x.font = police; x.fillStyle = '#000'; x.fillText(signe, M, base); const A = x.getImageData(0, 0, l, h).data, v = (i, j) => A[(j * l + i) * 4 + 3] / 255, D = distances(v, l, h);
  let Z = D.map((d) => { const u = Math.min(1, Math.max(0, d - 0.5) / F / ROND); return BOMBE * Math.sqrt(1 - (1 - u) ** 2); });
  for (let k = 0; k < 3; k++) Z = Z.map((z, n) => (z ? (z * 4 + Z[n - 1] + Z[n + 1] + Z[n - l] + Z[n + l]) / 8 : 0));      // sans arête au milieu du trait
  const P = [], I = [], cotes = [], rang = new Map(), S = 0.5;
  const point = (cle, i, j, z) => { if (!rang.has(cle)) { rang.set(cle, P.length / 3); P.push((i - M) / F, (base - j) / F, z); } return rang.get(cle); };
  for (let j = 0; j < h - 1; j++) for (let i = 0; i < l - 1; i++) {
    const Q = [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]], a = Q.map(([p, q]) => v(p, q)), B = [];      // le tour de la case, vu de face, dans le sens inverse des aiguilles d'une montre
    for (let k = 0; k < 4; k++) {
      const n = (k + 1) % 4, [p, q] = Q[k], [r, s] = Q[n]; if (a[k] > S) B.push([point(`${p},${q}`, p, q, FLANC + Z[q * l + p]), false]);
      if ((a[k] > S) !== (a[n] > S)) { const t = (S - a[k]) / (a[n] - a[k]); B.push([point(`${Math.min(p, r)},${Math.min(q, s)},${p === r ? 1 : 0}`, p + (r - p) * t, q + (s - q) * t, FLANC), true]); }
    }
    for (let k = 1; k < B.length - 1; k++) I.push(B[0][0], B[k][0], B[k + 1][0]);
    if (B.length > 2) B.forEach((b, k) => { const n = B[(k + 1) % B.length]; if (b[1] && n[1]) cotes.push([b[0], n[0]]); });
  }
  if (!I.length) return null;
  // le flanc a ses propres points, pour que la lumière tourne net au bord
  const face = I.length, bas = new Map(), pied = (n) => { if (!bas.has(n)) { bas.set(n, P.length / 3); P.push(P[3 * n], P[3 * n + 1], FLANC, P[3 * n], P[3 * n + 1], 0); } return bas.get(n); };
  for (const [a, b] of cotes) { const p = pied(a), q = pied(b); I.push(p, p + 1, q + 1, p, q + 1, q); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.addGroup(0, face, 0); g.addGroup(face, I.length - face, 1); g.computeVertexNormals(); return g;
}

// pour chaque pixel de la lettre, la distance au pixel vide le plus proche (Felzenszwalb et Huttenlocher, colonne par colonne puis ligne par ligne)
function distances(v, l, h) {
  const LOIN = 1e6, G = new Float64Array(l * h); for (let j = 0; j < h; j++) for (let i = 0; i < l; i++) G[j * l + i] = v(i, j) > 0.5 ? LOIN : 0;
  const passe = (n, debut, pas) => {
    const f = Float64Array.from({ length: n }, (_, q) => G[debut + q * pas]), s = [0], z = [-Infinity, Infinity];
    for (let q = 1; q < n; q++) { let e; for (;;) { const p = s[s.length - 1]; e = (f[q] + q * q - f[p] - p * p) / (2 * q - 2 * p); if (e > z[s.length - 1]) break; s.pop(); } z[s.length] = e; s.push(q); z[s.length] = Infinity; }
    for (let q = 0, k = 0; q < n; q++) { while (z[k + 1] < q) k++; G[debut + q * pas] = (q - s[k]) ** 2 + f[s[k]]; }
  };
  for (let i = 0; i < l; i++) passe(h, i, l); for (let j = 0; j < h; j++) passe(l, j * l, 1); return Array.from(G, Math.sqrt);
}

// les contours à mi-opacité (« marching squares »), orientés, avec leurs points placés entre les pixels
function contours(v, l, h) {
  const suite = new Map(), P = new Map(), S = 0.5;
  const bord = (i, j, vertical) => { const k = `${i},${j},${vertical ? 1 : 0}`; if (!P.has(k)) { const a = v(i, j), b = vertical ? v(i, j + 1) : v(i + 1, j), t = (S - a) / (b - a); P.set(k, vertical ? [i, j + t] : [i + t, j]); } return k; };
  for (let j = 0; j < h - 1; j++) for (let i = 0; i < l - 1; i++) {
    const n = (v(i, j) > S ? 8 : 0) | (v(i + 1, j) > S ? 4 : 0) | (v(i + 1, j + 1) > S ? 2 : 0) | (v(i, j + 1) > S ? 1 : 0); if (!n || n === 15) continue;
    const H = () => bord(i, j, false), D = () => bord(i + 1, j, true), B = () => bord(i, j + 1, false), G = () => bord(i, j, true), va = (a, b) => suite.set(a, b);
    // l'intérieur reste toujours du même côté
    switch (n) { case 1: va(G(), B()); break; case 2: va(B(), D()); break; case 3: va(G(), D()); break; case 4: va(D(), H()); break; case 5: va(G(), H()); va(D(), B()); break; case 6: va(B(), H()); break; case 7: va(G(), H()); break; case 8: va(H(), G()); break; case 9: va(H(), B()); break; case 10: va(H(), D()); va(B(), G()); break; case 11: va(H(), D()); break; case 12: va(D(), G()); break; case 13: va(D(), B()); break; case 14: va(B(), G()); break; }
  }
  const R = []; while (suite.size) { const [d] = suite.keys(), B = []; let k = d; while (suite.has(k)) { B.push(P.get(k)); const s = suite.get(k); suite.delete(k); k = s; } if (k === d) R.push(B); } return R;
}

// moins de points, sans que le contour s'écarte de plus de e (Douglas et Peucker, sur une boucle)
function simplifier(B, e) {
  const garder = new Set([0]); let loin = 0, m = 0; B.forEach((p, i) => { const d = p.distanceToSquared(B[0]); if (d > loin) { loin = d; m = i; } }); garder.add(m);
  const couper = (a, b) => { const p = B[a], q = B[b % B.length], dx = q.x - p.x, dy = q.y - p.y, n = Math.hypot(dx, dy) || 1; let pire = e, k = -1; for (let i = a + 1; i < b; i++) { const d = Math.abs((B[i].x - p.x) * dy - (B[i].y - p.y) * dx) / n; if (d > pire) { pire = d; k = i; } } if (k > 0) { garder.add(k); couper(a, k); couper(k, b); } };
  couper(0, m); couper(m, B.length); return [...garder].sort((a, b) => a - b).map((i) => B[i]);
}
