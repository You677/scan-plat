/* Découpe les ingrédients dans le scan du plat.
   Rien n'est ajouté ni redessiné : chaque morceau reprend la surface scannée et sa photo.
   Le fichier sert deux fois : dans un Worker (le calcul ne bloque pas l'écran) ou directement dans la page. */
(function (G) {
'use strict';

// ---------- 1. Le maillage : sommets soudés, voisins, creux et bosses ----------
function maillage(pos, idx, uv, img) {
  const n = pos.length / 3, W = new Int32Array(n), Q = new Int32Array(n * 3);
  let T = 1; while (T < n * 2) T <<= 1;
  const H = new Int32Array(T).fill(-1), rep = new Int32Array(n);
  let m = 0;
  for (let i = 0; i < n; i++) {
    const a = Q[3 * i] = Math.round(pos[3 * i] * 1e5), b = Q[3 * i + 1] = Math.round(pos[3 * i + 1] * 1e5), c = Q[3 * i + 2] = Math.round(pos[3 * i + 2] * 1e5);
    let h = (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791)) & (T - 1);
    for (;;) {
      const k = H[h]; if (k < 0) { H[h] = m; rep[m] = i; W[i] = m++; break; }
      const r = 3 * rep[k]; if (Q[r] === a && Q[r + 1] === b && Q[r + 2] === c) { W[i] = k; break; }
      h = (h + 1) & (T - 1);
    }
  }
  const P = new Float32Array(m * 3); for (let k = 0; k < m; k++) { const r = 3 * rep[k]; P[3 * k] = pos[r]; P[3 * k + 1] = pos[r + 1]; P[3 * k + 2] = pos[r + 2]; }
  // voisins (listes compactes), avec l'aire partagée de part et d'autre de chaque arête
  const t = idx.length / 3, D = new Int32Array(m + 1), N = new Float32Array(m * 3), aire = new Float32Array(m), AT = new Float32Array(t);
  for (let f = 0; f < t; f++) {
    const a = W[idx[3 * f]], b = W[idx[3 * f + 1]], c = W[idx[3 * f + 2]]; if (a === b || b === c || a === c) continue;
    D[a + 1] += 2; D[b + 1] += 2; D[c + 1] += 2;
    const A = 3 * a, B = 3 * b, C = 3 * c, ux = P[B] - P[A], uy = P[B + 1] - P[A + 1], uz = P[B + 2] - P[A + 2], vx = P[C] - P[A], vy = P[C + 1] - P[A + 1], vz = P[C + 2] - P[A + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, s = Math.sqrt(x * x + y * y + z * z) / 2; AT[f] = s;
    for (const k of [a, b, c]) { N[3 * k] += x; N[3 * k + 1] += y; N[3 * k + 2] += z; aire[k] += s / 3; }
  }
  for (let k = 0; k < m; k++) D[k + 1] += D[k];
  const V = new Int32Array(D[m]), S = new Float32Array(D[m]), pl = D.slice(0, m);
  for (let f = 0; f < t; f++) {
    const a = W[idx[3 * f]], b = W[idx[3 * f + 1]], c = W[idx[3 * f + 2]]; if (a === b || b === c || a === c) continue; const s = AT[f];
    for (const [p, q] of [[a, b], [b, a], [b, c], [c, b], [c, a], [a, c]]) { V[pl[p]] = q; S[pl[p]++] = s; }
  }
  const deb = new Int32Array(m + 1); let w = 0;
  for (let k = 0; k < m; k++) {
    const d0 = w; deb[k] = d0;
    for (let e = D[k]; e < D[k + 1]; e++) { const q = V[e]; let j = d0; while (j < w && V[j] !== q) j++; if (j < w) S[j] += S[e]; else { V[w] = q; S[w++] = S[e]; } }
  }
  deb[m] = w;
  const vois = V.slice(0, w), part = S.slice(0, w), M = { n, m, W, P, N, aire, deb, vois, part, idx, pos, uv };
  normer(N); lisser(M, N, 3, 3); normer(N);
  // courbure le long de chaque arête : négative dans un creux, là où un morceau touche la sauce
  const L = new Float32Array(w), K = new Float32Array(w);
  for (let a = 0; a < m; a++) for (let e = deb[a]; e < deb[a + 1]; e++) {
    const b = vois[e], x = P[3 * b] - P[3 * a], y = P[3 * b + 1] - P[3 * a + 1], z = P[3 * b + 2] - P[3 * a + 2], l2 = x * x + y * y + z * z || 1e-12;
    L[e] = Math.sqrt(l2); K[e] = ((N[3 * b] - N[3 * a]) * x + (N[3 * b + 1] - N[3 * a + 1]) * y + (N[3 * b + 2] - N[3 * a + 2]) * z) / l2;
  }
  M.L = L; M.K = K;
  // couleur de chaque sommet, lue dans la photo du scan (en lumière linéaire)
  const C = new Float32Array(m * 3), nb = new Uint16Array(m);
  if (img && uv) {
    const lin = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 255; lin[i] = x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }
    for (let i = 0; i < n; i++) {
      const x = Math.min(img.l - 1, Math.max(0, Math.floor((uv[2 * i] % 1) * img.l))), y = Math.min(img.h - 1, Math.max(0, Math.floor((uv[2 * i + 1] % 1) * img.h))), o = 4 * (y * img.l + x), k = 3 * W[i];
      C[k] += lin[img.d[o]]; C[k + 1] += lin[img.d[o + 1]]; C[k + 2] += lin[img.d[o + 2]]; nb[W[i]]++;
    }
    for (let k = 0; k < m; k++) { C[3 * k] /= nb[k]; C[3 * k + 1] /= nb[k]; C[3 * k + 2] /= nb[k]; }
  } else C.fill(0.4);
  M.C = C; M.Cf = C.slice(); lisser(M, M.Cf, 3, 26);
  return M;
}
function normer(N) { for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; } }
function lisser(M, X, c, tours) {
  let A = X, B = new Float32Array(X.length); const { m, deb, vois } = M;
  for (let r = 0; r < tours; r++) {
    for (let k = 0; k < m; k++) {
      const d = deb[k], f = deb[k + 1], q = f - d;
      for (let j = 0; j < c; j++) { let s = 0; for (let e = d; e < f; e++) s += A[c * vois[e] + j]; B[c * k + j] = q ? 0.35 * A[c * k + j] + 0.65 * s / q : A[c * k + j]; }
    }
    const t = A; A = B; B = t;
  }
  if (A !== X) X.set(A);
}

// ---------- 2. Où s'arrête l'ingrédient ? ----------
// On cherche le contour fermé le plus court qui suit les creux autour du point touché (coupe minimale).
function plusProche(M, p) { let b = 0, d = 1e9; for (let k = 0; k < M.m; k++) { const x = M.P[3 * k] - p[0], y = M.P[3 * k + 1] - p[1], z = M.P[3 * k + 2] - p[2], q = x * x + y * y + z * z; if (q < d) { d = q; b = k; } } return b; }

function detourer(M, z, R) {
  const { P, deb, vois, part, L, K, C, aire } = M, pts = z.pts, loc = new Int32Array(M.m).fill(-1), RM = 1.6 * R;
  const G0 = pts.map((p) => plusProche(M, p)), g = G0[0], S = [], moins = z.moins || [];
  // distance à la ligne qui relie les points touchés, pour les ingrédients tout en longueur
  const seg = (p, q, x, y, w) => { const a = q[0] - p[0], b = q[1] - p[1], c = q[2] - p[2], l = a * a + b * b + c * c, t = l ? Math.max(0, Math.min(1, ((x - p[0]) * a + (y - p[1]) * b + (w - p[2]) * c) / l)) : 0; return Math.hypot(x - p[0] - a * t, (y - p[1] - b * t) * 0.8, w - p[2] - c * t); };
  const dist = (k) => { const x = P[3 * k], y = P[3 * k + 1], w = P[3 * k + 2]; let d = 1e9; for (let i = 0; i < pts.length; i++) d = Math.min(d, seg(pts[i ? i - 1 : 0], pts[i], x, y, w)); return d; };
  const point = (k, L0) => { let d = 1e9; for (const p of L0) d = Math.min(d, Math.hypot(P[3 * k] - p[0], P[3 * k + 1] - p[1], P[3 * k + 2] - p[2])); return d; };
  G0.forEach((k) => { if (loc[k] < 0) { loc[k] = S.length; S.push(k); } });
  for (let i = 0; i < S.length; i++) for (let e = deb[S[i]]; e < deb[S[i] + 1]; e++) { const q = vois[e]; if (loc[q] < 0 && dist(q) < RM) { loc[q] = S.length; S.push(q); } }
  const N = S.length, s = N, t = N + 1, tete = new Int32Array(N + 2).fill(-1), vers = [], suiv = [], cap = [];
  const arc = (a, b, c1, c2) => { vers.push(b); cap.push(c1); suiv.push(tete[a]); tete[a] = vers.length - 1; vers.push(a); cap.push(c2); suiv.push(tete[b]); tete[b] = vers.length - 1; };
  // couleur du morceau : moyenne autour du point touché
  const c0 = [0, 0, 0]; let q0 = 0; for (const k of S) if (dist(k) < 0.3 * R) { c0[0] += C[3 * k]; c0[1] += C[3 * k + 1]; c0[2] += C[3 * k + 2]; q0++; } c0.forEach((_, i) => { c0[i] /= q0 || 1; });
  for (let i = 0; i < N; i++) {
    const a = S[i];
    for (let e = deb[a]; e < deb[a + 1]; e++) {
      const b = vois[e], j = loc[b]; if (j <= i) continue;
      const creux = Math.max(0, -K[e]) / 110, dc = Math.hypot(C[3 * a] - C[3 * b], C[3 * a + 1] - C[3 * b + 1], C[3 * a + 2] - C[3 * b + 2]) / 0.12;
      const larg = Math.min(2 * L[e], 2 * part[e] / (3 * L[e])), c = larg * (0.035 + Math.exp(-(creux * creux + 0.25 * dc * dc)));
      arc(i, j, c, c);
    }
    const r = dist(a) / R; let av = 0, ap = 0;
    if (point(a, pts) < 0.34 * R || r < 0.2) av = 1e6; else av = Math.max(0, 0.85 - r) * 1.1 * aire[a] / R;
    if (r > 1.45 || (moins.length && point(a, moins) < 0.005)) { ap = 1e6; av = 0; } else ap = Math.max(0, r - 0.72) * 2.4 * aire[a] / R;
    if (av) arc(s, i, av, 0); if (ap) arc(i, t, ap, 0);
  }
  const dedans = coupe(N + 2, s, t, tete, vers, suiv, cap);
  // un seul morceau, sans trous
  const D = new Uint8Array(M.m), pile = [g]; D[g] = 1; while (pile.length) { const k = pile.pop(); for (let e = deb[k]; e < deb[k + 1]; e++) { const q = vois[e]; if (!D[q] && loc[q] >= 0 && dedans[loc[q]]) { D[q] = 1; pile.push(q); } } }
  const dehors = new Uint8Array(M.m), bord = []; for (const k of S) if (!D[k] && dist(k) > 1.35 * R) { dehors[k] = 1; bord.push(k); }
  while (bord.length) { const k = bord.pop(); for (let e = deb[k]; e < deb[k + 1]; e++) { const q = vois[e]; if (loc[q] >= 0 && !D[q] && !dehors[q]) { dehors[q] = 1; bord.push(q); } } }
  let ok = 0, tout = 0, surf = 0;
  for (const k of S) { if (!D[k] && !dehors[k]) D[k] = 1; if (D[k]) surf += aire[k]; }
  for (const k of S) if (D[k]) for (let e = deb[k]; e < deb[k + 1]; e++) if (!D[vois[e]]) { const l = Math.min(2 * L[e], 2 * part[e] / (3 * L[e])); tout += l; ok += l * Math.min(1, Math.max(0, -K[e]) / 110); }
  return { D, g, net: tout ? ok / tout : 0, surf, tour: tout };
}
// flot maximal (Dinic) : renvoie les sommets du côté de l'ingrédient
function coupe(N, s, t, tete, vers, suiv, cap) {
  const V = Int32Array.from(vers), U = Int32Array.from(suiv), R = Float64Array.from(cap), niv = new Int32Array(N), it = new Int32Array(N), file = new Int32Array(N), ch = new Int32Array(N), EPS = 1e-10;
  for (;;) {
    niv.fill(-1); niv[s] = 0; let a = 0, b = 0; file[b++] = s;
    while (a < b) { const k = file[a++]; for (let e = tete[k]; e >= 0; e = U[e]) if (R[e] > EPS && niv[V[e]] < 0) { niv[V[e]] = niv[k] + 1; file[b++] = V[e]; } }
    if (niv[t] < 0) return Uint8Array.from(niv, (x) => (x >= 0 ? 1 : 0));
    it.set(tete); let p = 0, k = s;
    for (;;) {
      if (k === t) { let f = Infinity; for (let i = 0; i < p; i++) f = Math.min(f, R[ch[i]]); let r = p; for (let i = p - 1; i >= 0; i--) { R[ch[i]] -= f; R[ch[i] ^ 1] += f; if (R[ch[i]] <= EPS) r = i; } p = r; k = p ? V[ch[p - 1]] : s; if (p === 0) k = s; continue; }
      let e = it[k]; while (e >= 0 && !(R[e] > EPS && niv[V[e]] === niv[k] + 1)) e = U[e]; it[k] = e;
      if (e >= 0) { ch[p++] = e; k = V[e]; } else { if (!p) break; niv[k] = -2; p--; k = p ? V[ch[p - 1]] : s; }
    }
  }
}

// Ingrédient étalé (semoule, sauce, fromage fondu) : une cuillerée aux bords irréguliers
function cuilleree(M, z, R, graine) {
  const { P, deb, vois } = M, p = z.pts[0], g = plusProche(M, p), D = new Uint8Array(M.m), S = new Float32Array(M.m), vu = new Uint8Array(M.m), pile = [g], a1 = graine * 2.4, a2 = graine * 4.1 + 1; vu[g] = 1;
  const f = (k) => { const x = P[3 * k] - p[0], y = (P[3 * k + 1] - p[1]) * 0.5, w = P[3 * k + 2] - p[2], t = Math.atan2(w, x); return R * (1 + 0.1 * Math.sin(2 * t + a1) + 0.07 * Math.sin(3 * t + a2) + 0.04 * Math.sin(5 * t + a1 * 1.7) + 0.02 * Math.sin(9 * t + a2 * 2.3)) - Math.hypot(x, y, w); };
  while (pile.length) { const k = pile.pop(), v = S[k] = f(k); if (v > 0) D[k] = 1; if (v < -0.02) continue; for (let e = deb[k]; e < deb[k + 1]; e++) { const q = vois[e]; if (!vu[q]) { vu[q] = 1; pile.push(q); } } }
  return { D, g, net: 0, lisse: S, vu };
}

// ---------- 3. Du contour au morceau en volume ----------
// distance au contour, en mètres : positive dans l'ingrédient, négative autour
function champ(M, D, marge) {
  const { m, P, deb, vois, L } = M, F = new Float32Array(m).fill(1e3), T = tas(m), vus = [];
  for (let k = 0; k < m; k++) for (let e = deb[k]; e < deb[k + 1]; e++) if (D[k] !== D[vois[e]]) { const d = L[e] / 2; if (d < F[k]) { F[k] = d; T.pousser(k, d); } }
  while (T.n) { const k = T.tirer(), d = F[k]; vus.push(k); for (let e = deb[k]; e < deb[k + 1]; e++) { const q = vois[e]; if (D[q] !== D[k]) continue; const c = d + L[e]; if (c < F[q] && (D[q] || c < marge)) { F[q] = c; T.pousser(q, c); } } }
  for (const k of vus) if (!D[k]) F[k] = -F[k];
  for (let k = 0; k < m; k++) if (F[k] === 1e3) F[k] = D[k] ? marge : -marge;
  let B = F.slice(); for (let r = 0; r < 9; r++) { for (const k of vus) { let s = 0; const d = deb[k], f = deb[k + 1]; for (let e = d; e < f; e++) s += F[vois[e]]; B[k] = 0.4 * F[k] + 0.6 * s / (f - d); } for (const k of vus) F[k] = B[k]; }
  return { F, vus };
}
function tas(m) { // file de priorité
  const ou = new Int32Array(m).fill(-1), H = [], V = [];
  const ech = (a, b) => { const x = H[a], y = H[b], u = V[a]; H[a] = y; H[b] = x; V[a] = V[b]; V[b] = u; ou[x] = b; ou[y] = a; };
  return { get n() { return H.length; },
    pousser(k, v) { let i = ou[k]; if (i < 0) { i = H.length; H.push(k); V.push(v); ou[k] = i; } else V[i] = v; while (i) { const p = (i - 1) >> 1; if (V[p] <= V[i]) break; ech(i, p); i = p; } },
    tirer() { const k = H[0], n = H.length - 1; ech(0, n); H.pop(); V.pop(); ou[k] = -1; let i = 0; for (;;) { let j = 2 * i + 1; if (j >= n) break; if (j + 1 < n && V[j + 1] < V[j]) j++; if (V[i] <= V[j]) break; ech(i, j); i = j; } return k; } };
}
// surface tendue entre les bords (ce qu'il y aurait sans le morceau), avec la couleur de la sauce autour
function tendre(M, F, vus, seuil, src, tours) {
  const Z = vus.filter((k) => F[k] > seuil).sort((a, b) => F[a] - F[b]), H = new Float32Array(M.m * 3); H.set(src); const { deb, vois } = M;
  const moy = [0, 0, 0]; let q = 0; for (const k of vus) if (F[k] <= seuil && F[k] > seuil - 0.003) { moy[0] += src[3 * k]; moy[1] += src[3 * k + 1]; moy[2] += src[3 * k + 2]; q++; }
  return { Z, H: (() => {
    if (src === M.Cf && q) for (const k of Z) { H[3 * k] = moy[0] / q; H[3 * k + 1] = moy[1] / q; H[3 * k + 2] = moy[2] / q; }
    for (let r = 0; r < tours; r++) { const sens = r & 1; for (let i = 0; i < Z.length; i++) { const k = Z[sens ? Z.length - 1 - i : i], d = deb[k], f = deb[k + 1]; for (let j = 0; j < 3; j++) { let s = 0; for (let e = d; e < f; e++) s += H[3 * vois[e] + j]; H[3 * k + j] += 1.55 * (s / (f - d) - H[3 * k + j]); } } }
    return H; })() };
}

/* zones : [{pts:[[x,y,z]…] (points touchés dans l'ingrédient), moins:[…] (points à exclure), r (rayon en m), etale (bool)}]. Renvoie de quoi afficher les morceaux et creuser le plat. */
function calculer(o, tenu) {
  const M = tenu || maillage(o.pos, o.idx, o.uv, o.img), n = M.n, MARGE = 0.016;
  const champB = new Float32Array(n).fill(-MARGE), quel = new Float32Array(n), plat = new Float32Array(n * 3), teinte = new Float32Array(n * 3), flou = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const k = 3 * M.W[i]; flou[3 * i] = M.Cf[k]; flou[3 * i + 1] = M.Cf[k + 1]; flou[3 * i + 2] = M.Cf[k + 2]; }
  const pris = new Uint8Array(M.m), morceaux = o.zones.map((z, i) => {
    const c = z.etale ? cuilleree(M, z, z.r, i + 1) : detourer(M, z, z.r), D = c.D; for (let k = 0; k < M.m; k++) { if (pris[k]) D[k] = 0; }
    const { F, vus } = c.lisse ? { F: c.lisse.map((x, k) => (c.vu[k] ? (pris[k] ? Math.min(x, -0.0005) : x) : -MARGE)), vus: Array.from(M.P.keys()).slice(0, M.m).filter((k) => c.vu[k]) } : champ(M, D, MARGE), h = tendre(M, F, vus, 0, M.P, 90), ct = tendre(M, F, vus, -0.0028, M.Cf, 60);
    for (const k of vus) if (F[k] > -0.001) pris[k] = 1;
    // axe du morceau, centre et taille
    const up = [0, 0, 0], ce = [0, 0, 0]; let A = 0, haut = 0, fmax = 0;
    for (const k of vus) if (F[k] > 0) { const a = M.aire[k]; A += a; for (let j = 0; j < 3; j++) { up[j] += M.N[3 * k + j] * a; ce[j] += M.P[3 * k + j] * a; } if (F[k] > fmax) fmax = F[k]; }
    for (let j = 0; j < 3; j++) ce[j] /= A || 1; let l = Math.hypot(...up) || 1; up[0] /= l; up[1] /= l; up[2] /= l; up[1] += 0.8; l = Math.hypot(...up); up[0] /= l; up[1] /= l; up[2] /= l;
    const B = M.P.slice(); let ray = 0;
    for (const k of vus) if (F[k] > 0) {
      const q = 3 * k, e = Math.max(0, (M.P[q] - h.H[q]) * up[0] + (M.P[q + 1] - h.H[q + 1]) * up[1] + (M.P[q + 2] - h.H[q + 2]) * up[2]); haut = Math.max(haut, e);
      const f = F[k], ep = 0.5 * e + 0.0085 * (1 - Math.exp(-f / 0.0055)); for (let j = 0; j < 3; j++) B[q + j] = h.H[q + j] - up[j] * ep;
      ray = Math.max(ray, Math.hypot(M.P[q] - ce[0], M.P[q + 1] - ce[1], M.P[q + 2] - ce[2]));
    }
    // le grain de la surface (moins d'un millimètre) reste visible dans le creux
    const re = new Float32Array(M.m), hz = (k) => (M.P[3 * k] - h.H[3 * k]) * up[0] + (M.P[3 * k + 1] - h.H[3 * k + 1]) * up[1] + (M.P[3 * k + 2] - h.H[3 * k + 2]) * up[2];
    { const a = new Float32Array(M.m), b = new Float32Array(M.m), Z = vus.filter((k) => F[k] > 0); for (const k of Z) a[k] = hz(k); const a0 = a.slice(); for (let r = 0; r < 5; r++) { for (const k of Z) { let q = 0; for (let e = M.deb[k]; e < M.deb[k + 1]; e++) q += a[M.vois[e]]; b[k] = q / (M.deb[k + 1] - M.deb[k]); } for (const k of Z) a[k] = b[k]; } for (const k of Z) re[k] = Math.max(-0.0012, Math.min(0.0012, a0[k] - a[k])); }
    // attributs du plat : le creux laissé par le morceau et l'ombre autour
    for (let v = 0; v < n; v++) {
      const k = M.W[v], f = F[k]; if (f <= -MARGE || f <= champB[v]) continue; champB[v] = f; quel[v] = i;
      const q = 3 * k; for (let j = 0; j < 3; j++) { plat[3 * v + j] = f > 0 ? h.H[q + j] - M.P[q + j] + up[j] * (re[k] - 0.003 * (1 - Math.exp(-f / 0.005))) : 0; teinte[3 * v + j] = ct.H[q + j]; }
    }
    // le morceau : le dessus scanné, coupé net sur le contour, et un dessous fermé qui reprend la même photo
    const nv = new Map(), S = [], I = [], idx = M.idx, q3 = (v) => 3 * M.W[v];
    const entier = (v) => { let x = nv.get(v); if (x === undefined) { x = S.length; nv.set(v, x); const q = q3(v); S.push({ h: [M.P[q], M.P[q + 1], M.P[q + 2]], b: [B[q], B[q + 1], B[q + 2]], uv: [M.uv[2 * v], M.uv[2 * v + 1]], f: F[M.W[v]] }); } return x; };
    const coin = (v, w) => { const c = v < w ? v * n + w : w * n + v; let x = nv.get(-c); if (x === undefined) { x = S.length; nv.set(-c, x); const fa = F[M.W[v]], fb = F[M.W[w]], t = fa / (fa - fb), a = q3(v), b0 = q3(w), h = [0, 1, 2].map((j) => M.P[a + j] + t * (M.P[b0 + j] - M.P[a + j])); S.push({ h, b: h, uv: [0, 1].map((j) => M.uv[2 * v + j] + t * (M.uv[2 * w + j] - M.uv[2 * v + j])), f: 0 }); } return x; };
    for (let f = 0; f < idx.length; f += 3) {
      const T = [idx[f], idx[f + 1], idx[f + 2]], X = T.map((v) => F[M.W[v]] > 0), c = X[0] + X[1] + X[2]; if (!c) continue;
      if (c === 3) { I.push(entier(T[0]), entier(T[1]), entier(T[2])); continue; }
      const L0 = []; for (let j = 0; j < 3; j++) { const v = T[j], w = T[(j + 1) % 3]; if (X[j]) L0.push(entier(v)); if (X[j] !== X[(j + 1) % 3]) L0.push(coin(v, w)); }
      I.push(L0[0], L0[1], L0[2]); if (L0.length > 3) I.push(L0[0], L0[2], L0[3]);
    }
    const u = S.length, bombe = new Float32Array(u * 2), dome = (f) => (z.etale ? 0.0055 * (1 - Math.exp(-f / 0.0055)) - 0.0022 : 0), pos = new Float32Array(u * 6), uv = new Float32Array(u * 4), ch = new Float32Array(u * 2), ind = new Uint32Array(I.length * 2);
    S.forEach((x, k) => { for (let j = 0; j < 3; j++) { pos[3 * k + j] = x.h[j] - ce[j]; pos[3 * (k + u) + j] = x.b[j] - ce[j]; } uv[2 * k] = uv[2 * (k + u)] = x.uv[0]; uv[2 * k + 1] = uv[2 * (k + u) + 1] = x.uv[1]; ch[k] = x.f; ch[k + u] = -x.f; bombe[k] = dome(x.f); bombe[k + u] = dome(0); }); // champ négatif = dessous
    for (let j = 0; j < I.length; j += 3) { ind[j] = I[j]; ind[j + 1] = I[j + 1]; ind[j + 2] = I[j + 2]; const y = I.length + j; ind[y] = I[j] + u; ind[y + 1] = I[j + 2] + u; ind[y + 2] = I[j + 1] + u; }
    // finesse de la photo à cet endroit (part de l'image par mètre), pour ne pas grossir plus que le scan ne le permet
    let a2 = 0, a3 = 0; for (let j = 0; j < I.length; j += 3) { const [A0, B0, C0] = [S[I[j]], S[I[j + 1]], S[I[j + 2]]]; a2 += Math.abs((B0.uv[0] - A0.uv[0]) * (C0.uv[1] - A0.uv[1]) - (C0.uv[0] - A0.uv[0]) * (B0.uv[1] - A0.uv[1])); const x = [0, 1, 2].map((q) => B0.h[q] - A0.h[q]), y = [0, 1, 2].map((q) => C0.h[q] - A0.h[q]); a3 += Math.hypot(x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]); }
    return { pos, uv, ch, bombe, fin: Math.sqrt(a2 / (a3 || 1)), idx: ind, centre: ce, up, rayon: ray, haut, fmax, net: c.net, surf: A };
  });
  return { champ: champB, quel, plat, teinte, flou, morceaux };
}

/* Pour l'éditeur : essaie plusieurs tailles autour du point touché et garde le contour qui suit le mieux les creux. */
function proposer(M, z, rayons) {
  let mieux = null; const E = [];
  for (const r of rayons || [0.012, 0.016, 0.021, 0.027, 0.034, 0.042]) {
    const c = detourer(M, z, r), taille = Math.sqrt(c.surf / Math.PI), rond = 4 * Math.PI * c.surf / (c.tour * c.tour || 1), note = c.net * Math.min(1, 0.55 + rond) ; E.push({ r, net: +c.net.toFixed(3), taille: +(taille * 100).toFixed(2), rond: +rond.toFixed(2), note: +note.toFixed(3) });
    if (!mieux || note > mieux.note * 1.04) mieux = { r, note, net: c.net, taille };
  }
  return { ...mieux, essais: E };
}

G.Morceaux = { maillage, calculer, proposer, detourer };

// dans un Worker
if (typeof document === 'undefined' && typeof G.postMessage === 'function' && typeof G.importScripts === 'function') {
  let garde = null;
  G.onmessage = (ev) => {
    const o = ev.data;
    try {
      if (o.pos && (!garde || garde.cle !== o.cle)) { garde = maillage(o.pos, o.idx, o.uv, o.img); garde.cle = o.cle; }
      if (o.fait === 'proposer') { G.postMessage({ id: o.id, r: proposer(garde, o.zone, o.rayons) }); return; }
      const r = calculer(o, garde), T = [r.champ.buffer, r.quel.buffer, r.plat.buffer, r.teinte.buffer, r.flou.buffer]; r.morceaux.forEach((m) => T.push(m.pos.buffer, m.uv.buffer, m.ch.buffer, m.bombe.buffer, m.idx.buffer));
      G.postMessage({ id: o.id, r }, T);
    } catch (e) { G.postMessage({ id: o.id, erreur: String(e && e.message || e) }); }
  };
}
})(typeof self !== 'undefined' ? self : globalThis);
