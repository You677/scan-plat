"""Où finit le plat ? La surface d'OpenMVS montre le plat et la table autour, reliés par des bouche-trous : de grands triangles tendus entre le bord
de l'assiette et la table, là où les photos n'ont rien montré. On cherche donc le bord directement sur les photos : c'est la courbe fermée, en trois
dimensions, qui tombe sur un contour net dans toutes les photos à la fois. Elle est juste au millimètre ; à quelques millimètres près si rien ne ressort sur
les photos, comme une assiette blanche sur une nappe blanche.
Repère et vues : comme dans assiette.py (y vers le haut, en mètres, la table à y = 0)."""
from concurrent.futures import ThreadPoolExecutor
from heapq import heapify, heappop, heappush
from itertools import product
import json, numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd
from scipy.optimize import least_squares, minimize
from scipy.sparse import coo_matrix, diags
from scipy.sparse.csgraph import connected_components
from scipy.sparse.linalg import spsolve
from scipy.spatial import ConvexHull, Delaunay, cKDTree
from skimage import measure
import json, open3d as o3d, trimesh

from assiette import aire, aretes_libres, dessus, lisser, morceaux, normales, projeter, repartir, sans_dents, scene, vers_dehors, vu_de_haut

POINTS = 180        # points de la courbe
CASE = 0.001        # une case de la carte vue d'en haut (mètres)
COUPE = 0.0025      # le scan s'arrête à cette distance du bord : plus près, il s'arrondit vers la table (mètres)
CLAIR = 0.5         # à partir de cette note, le bord se voit clairement sur les photos
COUT = 50           # ce que coûte un écart d’un mètre d’un point au suivant : plus il est fort, plus la courbe est régulière
# recherche de plus en plus fine : réduction des photos, flou (pixels), décalages et hauteurs essayés autour de la courbe (mètres), et ce que coûte un mètre
# d'écart avec la hauteur moyenne du bord : là où les photos ne disent rien, le bord reste à niveau (au début, on ne connaît pas encore cette hauteur)
ETAPES = ((4, 1.6, np.arange(-.034, .0151, .0025), np.arange(-.012, .0121, .003), 0),
          (2, 1.0, np.arange(-.006, .0061, .0008), np.arange(-.004, .0041, .0008), 10),
          (2, 0.8, np.arange(-.003, .0031, .0005), np.arange(-.0025, .0026, .0005), 10))
LARGE = np.arange(-.015, .0151, .001), np.arange(-.006, .0061, .0015)      # à la deuxième étape, une forme simple peut chercher plus loin sans se perdre


# ---- la surface d'OpenMVS ----
def bien_vues(V, F):
    """Les faces que les photos ont vraiment montrées. Les bouche-trous se reconnaissent à leur taille : plusieurs fois celle des autres."""
    T = V[F]; cote = np.linalg.norm(T - np.roll(T, 1, 1), axis=2).max(1); return cote < 3 * np.median(cote[np.hypot(*T.mean(1)[:, [0, 2]].T) < 0.15])


def aplanir(V, F, bien):
    """La table, au plus juste : y = a x + b z + c, d'après ce que les photos ont bien montré d'elle."""
    m = V[F[bien]].mean(1); m = m[np.abs(m[:, 1]) < 0.012]; A = np.c_[m[:, [0, 2]], np.ones(len(m))]; q = np.zeros(3)
    for tol in (.01, .006, .004, .003, .002, .002):
        k = np.abs(m[:, 1] - A @ q) < tol
        if k.sum() < 200: break
        q = np.linalg.lstsq(A[k], m[k, 1], rcond=None)[0]
    return q


def departs(Z, o):
    """De premiers contours, à un ou deux centimètres près : ce qui dépasse de la table, vu d'en haut (Z : la carte des hauteurs).
    Plusieurs, car le relief peut avoir un trou à côté du bord : on comble plus ou moins les creux, et la recherche garde le contour le plus net."""
    loin = lambda m: nd.distance_transform_edt(m) * CASE; haut = np.nan_to_num(Z) > 0.0035; u, v = np.ogrid[:Z.shape[0], :Z.shape[1]]; L = []
    milieu = np.maximum(0.1 - np.hypot(v * CASE + o[0], u * CASE + o[1]), 0)      # le plat est au milieu
    for creux in (0.012, 0.035):
        m = nd.binary_fill_holes(loin(loin(~haut) <= creux) > creux); m = loin(~(loin(m) > 0.01)) <= 0.01; lab, k = nd.label(m)
        if not k: continue
        m = lab == 1 + np.argmax(nd.sum(milieu, lab, range(1, k + 1))); c = max(measure.find_contours(nd.gaussian_filter(m.astype(np.float32), 3), 0.5), key=len)[:-1, ::-1]
        L.append(o + (lisser(c, 3) + 0.5) * CASE)
    if L: h = L[0][ConvexHull(L[0]).vertices]; n = np.linspace(0, len(h), 40 * len(h), endpoint=False); L.append(np.c_[np.interp(n, range(len(h)), h[:, 0], period=len(h)), np.interp(n, range(len(h)), h[:, 1], period=len(h))])
    return [repartir(C if aire(C) > 0 else C[::-1], POINTS) for C in L]


def lire(Z, o, P):
    """La carte des hauteurs aux points (x, z)."""
    q = ((P - o) / CASE).astype(int); d = (q >= 0).all(-1) & (q[..., 0] < Z.shape[1]) & (q[..., 1] < Z.shape[0]); q[~d] = 0
    return np.where(d, Z[q[..., 1], q[..., 0]], np.nan)


# ---- le bord, sur les photos ----
def pentes(v, reduit, flou):
    """Les pentes de couleur d'une photo réduite : (gauche-droite, haut-bas) x (rouge, vert, bleu)."""
    im = Image.open(v['image']); v['taille'] = im.size; petit = im.width // reduit, im.height // reduit; im.draft('RGB', petit)
    a = np.asarray(im.convert('RGB').resize(petit, Image.BILINEAR).filter(ImageFilter.GaussianBlur(flou)), np.float32); g = np.zeros((*a.shape[:2], 6), np.float32)
    g[:, 1:-1, :3] = (a[:, 2:] - a[:, :-2]) / 2; g[1:-1, :, 3:] = (a[2:] - a[:-2]) / 2; return g


def couleurs_table(v, P, visible):
    """Où la photo a les couleurs de la table. P : des points de la table, à côté du plat. None si la photo est prise de trop bas : derrière le plat, on voit la salle."""
    if v['C'][1] < 0.55 * np.linalg.norm(v['C']): return None
    im = Image.open(v['image']); v['taille'] = im.size; petit = im.width // 2, im.height // 2; im.draft('RGB', petit); q = np.asarray(im.convert('RGB').resize(petit, Image.BILINEAR)) // 8 @ np.array([1024, 32, 1])
    p = (projeter(P[visible], v) / 2).astype(int); p = p[(p >= 0).all(1) & (p[:, 0] < q.shape[1]) & (p[:, 1] < q.shape[0])]
    if len(p) < 300: return None
    x = q[p[:, 1], p[:, 0]]; H = nd.gaussian_filter(np.bincount(x, minlength=32768).reshape(32, 32, 32).astype(np.float32), 1.2).ravel(); return H[q] > np.percentile(H[x], 4)


def comme_la_table(vues, P, visible):
    """La part des photos où chaque point a les couleurs de la table, et combien de photos le montrent."""
    oui, nb = np.zeros(len(P)), np.zeros(len(P))
    for v, vu in zip(vues, visible):
        if v.get('table') is None: continue
        p = (projeter(P, v) / 2).astype(int); k = np.nonzero(vu & (p >= 0).all(1) & (p[:, 0] < v['table'].shape[1]) & (p[:, 1] < v['table'].shape[0]))[0]
        nb[k] += 1; oui[k] += v['table'][p[k, 1], p[k, 0]]
    return oui / np.maximum(nb, 1), nb


def nettete(vues, G, P, T, visible):
    """À quel point la courbe suit un contour des photos : pour chaque place essayée (P, et la direction T de la courbe), la moyenne sur les photos."""
    def une(v, g, vu):
        h, l = g.shape[:2]; k = l / v['taille'][0]; p, q = (projeter(X[vu].reshape(-1, 3), v) * k for X in (P, P + 0.003 * T)); ok = (p > 1).all(1) & (p[:, 0] < l - 2) & (p[:, 1] < h - 2)
        t = (q - p)[ok]; t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-9; p = p[ok]; i = p.astype(int); f = (p - i).astype(np.float32); i = i[:, 1] * l + i[:, 0]; g = g.reshape(-1, 6); fx, fy = f[:, :1], f[:, 1:]
        c = (g[i] * (1 - fx) + g[i + 1] * fx) * (1 - fy) + (g[i + l] * (1 - fx) + g[i + l + 1] * fx) * fy
        e = np.abs(t[:, 1:] * c[:, :3] - t[:, :1] * c[:, 3:]).max(1); un, x = np.zeros(len(ok), np.float32), np.zeros(len(ok), np.float32); un[ok] = 1
        x[ok] = e / (e + 6); return vu, x.reshape(-1, *P.shape[1:-1]), un.reshape(-1, *P.shape[1:-1])      # un contour faible compte presque autant qu'un contour fort
    somme, nb = np.zeros(P.shape[:-1], np.float32), np.zeros(P.shape[:-1], np.float32)
    with ThreadPoolExecutor() as fils:
        for vu, x, un in fils.map(une, vues, G, visible): somme[vu] += x; nb[vu] += un
    return somme / np.maximum(nb, 1), nb


def chemin(N, cout_large, cout_haut):
    """Le chemin fermé le plus net à travers N (points, écarts, hauteurs), sans à-coups. Rend l'écart et la hauteur choisis à chaque point, et sa note."""
    K, a, b = N.shape; pas = list(product((-2, -1, 0, 1, 2), (-1, 0, 1))); S = np.zeros((a, b)); d_ou = []
    for k in list(range(K)) * 2:
        M = np.full((len(pas), a, b), -np.inf)
        for i, (p, q) in enumerate(pas): M[i, max(p, 0):a + min(p, 0), max(q, 0):b + min(q, 0)] = S[max(-p, 0):a + min(-p, 0), max(-q, 0):b + min(-q, 0)] - cout_large * abs(p) - cout_haut * abs(q)
        i = M.argmax(0); S = np.take_along_axis(M, i[None], 0)[0] + N[k]; d_ou.append(i)
    i = np.unravel_index(S.argmax(), S.shape); note = S[i] / (2 * K); L = []
    for d in reversed(d_ou): L.append(i); p, q = pas[d[i]]; i = i[0] - p, i[1] - q
    return *np.roll(np.array(L[::-1])[K // 2:K // 2 + K], K // 2, 0).T, note      # le milieu des deux tours : le départ n'y compte plus


def vus(rayons, vues, P, marge=0.01):
    """Quels points se voient sur chaque photo, sans que rien ne les cache (photos, points)."""
    oeil = np.array([v['C'] for v in vues])[:, None]; d = P - oeil; l = np.linalg.norm(d, axis=2, keepdims=True)
    return rayons.cast_rays(o3d.core.Tensor(np.concatenate([np.broadcast_to(oeil, d.shape), d / l], 2).astype(np.float32)))['t_hit'].numpy() > l[..., 0] - marge


def denouer(C, y):
    """Une bosse du contour de départ peut finir en boucle : le trait se croise, et le petit tour est à enlever. Le reste ne bouge pas."""
    while True:
        n = len(C); d = np.roll(C, -1, 0) - C; croix = lambda u, v: u[..., 0] * v[..., 1] - u[..., 1] * v[..., 0]; e = C[None] - C[:, None]; bas = croix(d[:, None], d[None])
        with np.errstate(divide='ignore', invalid='ignore'): s, t = croix(e, d[None]) / bas, croix(e, d[:, None]) / bas      # le trait i croise le trait j
        i, j = np.nonzero(np.triu((s >= 0) & (s < 1) & (t >= 0) & (t < 1), 2)); k = (j - i) < n - 1; i, j = i[k], j[k]
        if not len(i): break
        i, j = i[0], j[0]; X = C[i] + s[i, j] * d[i]; h = y[i]; un, deux = np.arange(i + 1, j + 1), np.r_[np.arange(j + 1, n), np.arange(i + 1)]; k = max(un, deux, key=len); C, y = np.r_[[X], C[k]], np.r_[h, y[k]]
    if n == POINTS: return C, y
    P = np.r_[C, C[:1]]; l = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; q = np.linspace(0, l[-1], POINTS, endpoint=False); return np.stack([np.interp(q, l, x) for x in P.T], 1), np.interp(q, l, np.r_[y, y[:1]])


def raboter(C, y, large=0.025):
    """La même courbe, de niveau et sans ses bosses moins larges que deux fois `large`."""
    dans, _, (o, _) = masque(C); loin = nd.distance_transform_edt; m = np.pad(dans, 2); m = loin(~(loin(m) * CASE > large)) * CASE <= large
    c = max(measure.find_contours(nd.gaussian_filter(m.astype(np.float32), 2), 0.5), key=len)[:-1, ::-1]; c = o + (lisser(c, 3) - 1.5) * CASE; c = repartir(c if aire(c) > 0 else c[::-1], POINTS); return c, np.full(POINTS, np.median(y))


def noter(C, y, vues, G, D, Y, plat, Z, o, rayons):
    """La note de chaque place autour de la courbe, de 0 à 1 (points, décalages D vers le dehors, hauteurs Y)."""
    n = vers_dehors(C); X, H = C[:, None, None] + n[:, None, None] * D[:, None, None], np.maximum(y[:, None, None] + Y, 0.001)
    P = np.stack(np.broadcast_arrays(X[..., 0], H, X[..., 1]), -1); T = np.broadcast_to(np.c_[-n[:, 1], 0 * y, n[:, 0]][:, None, None], P.shape)
    visible = vus(rayons, vues, np.c_[C[:, 0] - .002 * n[:, 0], y + .003, C[:, 1] - .002 * n[:, 1]])      # un point du bord ne compte que sur les photos d'où rien ne le cache
    N, nb = nettete(vues, G, P, T, visible); N[nb < 3] = 0
    # le plat s'arrête là : juste dehors, la surface est retombée ; juste dedans, elle est encore haute (sans relief à cet endroit, on ne sait pas)
    dehors, dedans = (lire(Z, o, X[:, :, 0] + e * n[:, None])[..., None] / np.maximum(H, 0.004) for e in (0.009, -0.004))
    N -= 0.4 * np.clip((np.nan_to_num(dehors) - 0.55) / 0.3, 0, 1) + 0.3 * np.clip((0.5 - np.nan_to_num(dedans, nan=1)) / 0.3, 0, 1)
    # et juste dehors, les photos montrent la table : le trait entre la sauce et l'assiette est net lui aussi, mais autour de lui il y a l'assiette
    q = X[:, :, 0] + 0.005 * n[:, None]; q = np.stack([q[..., 0], np.broadcast_to(y[:, None], q.shape[:2]), q[..., 1]], -1).reshape(-1, 3); table, nb = comme_la_table(vues, q, np.repeat(visible, len(D), 1))
    N -= (0.4 * np.clip((0.6 - np.where(nb < 3, 1, table)) / 0.3, 0, 1)).reshape(len(C), -1)[..., None]
    return N - plat * np.abs(H - np.median(y))


def ajuster(C, y, D, Y, N):
    """La meilleure courbe d'après ces notes, et sa note."""
    i, j, note = chemin(N, COUT * (D[1] - D[0]), COUT * (Y[1] - Y[0])); return *denouer(C + vers_dehors(C) * lisser(D[i], 1.5, 2)[:, None], np.maximum(lisser(y + Y[j], 3, 4), 0.001)), note


# ---- les formes simples : rond, ovale, carré ou rectangle aux coins arrondis ----
def rayon(q, P):
    """1 sur la forme q, moins dedans, plus dehors. q : milieu (x, z), angle, demi-longueur, demi-largeur (mètres), et à quel point les coins sont marqués
    (2 : un ovale ; 8 : presque un rectangle), ou plusieurs formes à la fois ; P : des points (x, z)."""
    x, z, t, a, b, e = (v[..., None] for v in np.moveaxis(q[..., :6], -1, 0)); u, v = P[..., 0] - x, P[..., 1] - z
    return ((np.abs(u * np.cos(t) + v * np.sin(t)) / a + 1e-6) ** e + (np.abs(v * np.cos(t) - u * np.sin(t)) / b + 1e-6) ** e) ** (1 / e)


def tracer(q):
    """Le contour de la forme q, en points régulièrement espacés."""
    a = np.linspace(0, 2 * np.pi, 1440, endpoint=False); P = np.c_[np.cos(a), np.sin(a)]; P = q[:2] + P / rayon(np.r_[0, 0, q[2:]], P)[:, None]; l = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P[[*range(1440), 0]], axis=0), axis=1))]
    i = np.linspace(0, l[-1], POINTS, endpoint=False); P = np.stack([np.interp(i, l, x) for x in P[[*range(1440), 0]].T], 1); return P if aire(P) > 0 else P[::-1]


def simplifier(C):
    """Les formes simples les plus proches de la courbe. S'il manque un côté au relief, la courbe y coupe droit : on essaie donc aussi des formes aussi
    larges que longues, posées d'un côté ou de l'autre, et on garde celles qui passent par le plus de points."""
    a = np.radians(np.arange(0, 90, 3)); u = np.stack([np.c_[np.cos(a), np.sin(a)], np.c_[-np.sin(a), np.cos(a)]]); p = np.einsum('ka,sia->sik', C, u); bas, haut = p.min(2), p.max(2); i = np.prod(haut - bas, axis=0).argmin()
    d, m = (haut - bas)[:, i] / 2, (haut + bas)[:, i] / 2; court = d.argmin(); L = []; carre = np.full(2, d.max()); cote = np.eye(2)[court] * (d.max() - d.min())
    for m, d, e in ((m, d, 3), (m, carre, 2), (m + cote, carre, 2), (m - cote, carre, 2)):
        q = np.r_[m @ u[:, i], a[i], d, e]; taille = d.mean(); bornes = np.r_[q[:2] - 0.05, -9, 0.3 * d, 1.8], np.r_[q[:2] + 0.05, 9, 1.5 * d, 14]
        q = least_squares(lambda q: (rayon(q, C) - 1) * taille, q, bounds=bornes, loss='cauchy', f_scale=0.002, x_scale=[.01, .01, .05, .01, .01, 1]).x; L.append((np.mean(np.abs(rayon(q, C) - 1) * taille < 0.003), q))
    L.sort(key=lambda x: -x[0]); return [q for n, q in L if n > L[0][0] - 0.15]


def ajuster_forme(q, h, D, Y, N, hasard):
    """La meilleure forme simple autour de q (N : les notes autour de son contour, à la hauteur h), sa hauteur, et sa note.
    On tire des formes au hasard, on garde les meilleures, on en tire d'autres qui leur ressemblent, puis on finit à la main."""
    C = tracer(q); n = vers_dehors(C)
    def valeur(e, N=N, pas=1, tours=3):      # e : l'écart avec q, et avec h en dernier ; un ou plusieurs à la fois
        f = q + e[..., :6]; f = np.concatenate([f[..., :3], np.maximum(f[..., 3:5], 0.01), np.clip(f[..., 5:], 1.8, 14)], -1); X, m = C[::pas], n[::pas]; d = np.zeros((*f.shape[:-1], len(X)))
        for _ in range(tours):      # où la forme coupe la perpendiculaire à chaque point du contour
            r = rayon(f, X + d[..., None] * m); d = np.clip(d - (r - 1) * 0.001 / np.maximum(rayon(f, X + (d[..., None] + 0.001) * m) - r, 0.002), 2 * D[0], 2 * D[-1])
        i, j = (d - D[0]) / (D[1] - D[0]), np.broadcast_to((e[..., 6:] - Y[0]) / (Y[1] - Y[0]), d.shape); perdu = sum(np.maximum(x, 0) for x in (-i, i - len(D) + 1, -j, j - len(Y) + 1))
        return (nd.map_coordinates(N, [np.broadcast_to(np.arange(0, POINTS, pas), d.shape), i, j], order=1, mode='nearest') - 0.3 * perdu).mean(-1)
    l, k = D[-1] - D[0], Y[-1] - Y[0]; large = np.r_[l / 6, l / 6, 2 * l, l / 4, l / 4, 2, k / 3]; M, E = np.zeros(7), np.diag(large ** 2)
    for flou in (3, 3, 2, 1, 0, 0):      # d'abord des notes floues, pour voir loin
        e = hasard.multivariate_normal(M, E, 2000); v = valeur(e, nd.gaussian_filter(N, (0, flou, flou / 2)), 3, 1); e = e[np.argsort(-v)[:80]]; M, E = e.mean(0), np.cov(e.T) + np.diag((large / 40) ** 2)
    e = min((minimize(lambda x: -valeur(x * large), e / large, method='Nelder-Mead', options=dict(maxiter=250, xatol=2e-3, fatol=1e-4, initial_simplex=(e + np.r_[np.zeros((1, 7)), np.diag(large / 12)]) / large)) for e in (M, 0 * M)), key=lambda r: r.fun).x * large
    q = q + e[:6]; q[3:5], q[5] = np.maximum(q[3:5], 0.01), np.clip(q[5], 1.8, 14); return q, max(h + e[6], 0.001), float(valeur(e))


def chercher(V, F, vues, bien, S, ombre):
    """Le bord du plat : C (x, z), y, et sa netteté de 0 à 1. None si rien ne dépasse de la table. S : la taille du plat, à peu près ; ombre : son contour
    d'après les silhouettes. Un bord bien plus petit qu'elle est celui de la nourriture, plus net que celui d'une assiette blanche sur une nappe blanche."""
    ombre = repartir(ombre if aire(ombre) > 0 else ombre[::-1], POINTS); petit = lambda C: 0.6 * np.clip((0.85 - aire(C) / aire(ombre)) / 0.15, 0, 1)
    ids, o = dessus(V, F[bien], CASE, (np.full(2, -0.9 * S), np.full(2, 0.9 * S))); Z = np.where(ids >= 0, V[F[bien]].mean(1)[:, 1][ids], np.nan); L = []
    vues = vues[::max(len(vues) // 24, 1)]; rayons = scene(V, F)
    d = nd.distance_transform_edt(~(np.nan_to_num(Z) > 0.0035)) * CASE; i, j = np.nonzero((np.abs(Z) < 0.003) & (d > 0.01) & (d < 0.1)); k = slice(None, None, max(len(i) // 4000, 1)); P = np.c_[o[0] + (j[k] + 0.5) * CASE, Z[i[k], j[k]], o[1] + (i[k] + 0.5) * CASE]
    for v, x in zip(vues, vus(rayons, vues, P, 0.005)): v['table'] = couleurs_table(v, P, x)
    for C in departs(Z, o) + [ombre]:      # hauteur de départ : celle du plat juste à l'intérieur du contour
        h = lire(Z, o, C - vers_dehors(C) * np.arange(.002, .02, .001)[:, None, None]); h = np.nanpercentile(np.where(h > 0.003, h, np.nan), 60, axis=0); k = np.nonzero(~np.isnan(h))[0]
        if len(k): L.append((C, lisser(np.interp(np.arange(POINTS), k, h[k], period=POINTS), 3, 8), 0))
    if not L: return None
    simples = differents([(q, np.median(y), 0) for C, y, _ in L for q in simplifier(C)], lambda x: tracer(x[0])); hasard = np.random.default_rng(0)
    for etape, (reduit, flou, D, Y, plat) in enumerate(ETAPES):
        with ThreadPoolExecutor() as fils: G = list(fils.map(lambda v: pentes(v, reduit, flou), vues))
        notes = lambda C, y, D, Y: noter(C, y, vues, G, D, Y, plat, Z, o, rayons); L = sorted(((*x[:2], x[2] - petit(x[0])) for x in (ajuster(C, y, D, Y, notes(C, y, D, Y)) for C, y, _ in L)), key=lambda x: -x[2])
        if etape < 2: simples = differents(simples + [(q, np.median(L[0][1]), 0) for q in simplifier(L[0][0])[:1]], lambda x: tracer(x[0]))      # la forme simple de la meilleure courbe concourt aussi
        for E in ([(D, Y)], [LARGE, (D, Y)], [])[etape]:      # sur les photos les plus fines, une forme simple n'accroche plus partout à la fois
            simples = sorted(((*x[:2], x[2] - petit(tracer(x[0]))) for x in (ajuster_forme(q, h, *E, notes(tracer(q), np.full(POINTS, h), *E), hasard) for q, h, _ in simples)), key=lambda x: -x[2])
            simples = [x for x in differents(simples, lambda x: tracer(x[0]))[:2] if x[2] > simples[0][2] - 0.2]
        # la suite part de la meilleure courbe, de la forme simple, et de la même courbe sans ses bosses
        if etape < 2: L = differents([L[0], (tracer(simples[0][0]), np.full(POINTS, simples[0][1])), raboter(*L[0][:2]), *L[1:]], lambda x: np.c_[x[0], x[1]])[:3 - etape]; L = [(*x[:2], 0) for x in L]
    print(f'bord : {aire(L[0][0]) / aire(ombre):.0%} de la surface des silhouettes', flush=True)
    if petit(L[0][0]) > 0.3: q = simplifier(ombre)[0]; L, simples = [(tracer(q), np.full(POINTS, 0.005), 0.2)], [(q, 0.005, 0.2)]      # l'assiette ne se voit nulle part assez bien : on garde la forme des silhouettes
    return assembler(L[0], simples[0], lambda P: lire(Z, o, P))


def differents(L, points):
    """La liste sans les courbes à moins de 4 mm d'une autre : plusieurs départs arrivent souvent au même endroit."""
    gardes = []
    for x in L:
        P = points(x)
        if all(np.linalg.norm(P - g[cKDTree(g[:, :2]).query(P[:, :2])[1]], axis=1).max() > 0.004 for g, _ in gardes): gardes.append((P, x))
    return [x for _, x in gardes]


def assembler(libre, simple, hauteur):
    """Presque toutes les assiettes ont une forme simple, mais jamais tout à fait. Si les photos sont claires, on part de la forme simple et on suit la courbe
    libre là où elle s'en écarte vraiment ; si elles ne le sont pas (une assiette blanche sur une nappe blanche), on garde la forme simple, à la hauteur
    du relief juste à l'intérieur. hauteur : celle du relief, à une place (x, z).
    Un plat d'une autre forme (une tasse et son anse) garde la courbe libre."""
    C, y, note = libre; q, h, autre = simple; S = tracer(q); n = vers_dehors(S); print(f'courbe libre {note:.2f}, forme simple {autre:.2f}', flush=True)
    print('COURBE', json.dumps([np.c_[C, y].round(4).tolist(), q.round(4).tolist(), h, note, autre]))
    if note < CLAIR:
        r = hauteur(S - 0.005 * n)
        return S, np.full(POINTS, max(h, np.nanmedian(r)) if np.isfinite(r).mean() > 0.3 else h), autre
    if autre < note - 0.15:      # vue de trop peu de côtés, la forme simple n'accroche pas : on la reprend de la courbe libre, qui s'est trompée là où elle s'en écarte
        q = simplifier(C)[0]; t = lisser(nd.median_filter((rayon(q, C) - 1) * q[3:5].mean(), 9, mode='wrap'), 3); print(f'courbe à moins de 5 mm de sa forme simple : {np.mean(np.abs(t) < 0.005):.0%}', flush=True)
        if np.mean(np.abs(t) < 0.005) < 0.6: return libre
        k = np.abs(t) < 0.005; i = np.arange(POINTS); return C - vers_dehors(C) * (t - np.clip(t, -0.0015, 0.0015))[:, None], lisser(np.interp(i, i[k], y[k], period=POINTS), 3, 8), note
    c, u = serrer(C, y, 10); k = cKDTree(c).query(S)[1]; e = np.c_[((c[k] - S) * n).sum(1), u[k] - h]; e = lisser(nd.median_filter(e, (9, 1), mode='wrap'), 3, 8); return S + n * e[:, :1], h + e[:, 1], note


def longueur(C):
    """Le grand côté du plat : celui du plus petit rectangle qui le contient (le diamètre d'une assiette ronde, le côté d'un plat carré)."""
    a = np.radians(np.arange(0, 90, 1.5)); u = np.c_[np.cos(a), np.sin(a)]; l, h = np.ptp(C @ u.T, axis=0), np.ptp(C @ np.c_[-u[:, 1], u[:, 0]].T, axis=0)
    i = (l * h).argmin(); return max(l[i], h[i])


# ---- la découpe ----
def masque(C, pas=CASE):
    """L'intérieur du contour C sur une carte à sa taille, et une fonction qui donne la case de n'importe quels points (x, z)."""
    a, b = C.min(0) - 0.02, C.max(0) + 0.02; l, h = np.ceil((b - a) / pas).astype(int).tolist(); im = Image.new('1', (l, h)); ImageDraw.Draw(im).polygon(((C - a) / pas).ravel().tolist(), fill=1)
    return np.asarray(im), lambda P: tuple(np.clip(((P - a) / pas).astype(int), 0, (l - 1, h - 1)).T[::-1]), (a, b)


def serrer(C, y, n):
    """La même courbe avec n fois plus de points."""
    t = np.arange(n * len(C)) / n; tour = np.arange(len(C)); return np.stack([np.interp(t, tour, x, period=len(C)) for x in C.T], 1), np.interp(t, tour, y, period=len(C))


def vers_dedans(V, C, y):
    """Pour chaque sommet : de combien il est à l'intérieur du contour (négatif : dehors), sa hauteur par rapport au bord, et le point du bord le plus proche."""
    c, h = serrer(C, y, 10); dans, case, _ = masque(C); loin, k = cKDTree(c).query(V[:, [0, 2]]); return np.where(dans[case(V[:, [0, 2]])], loin, -loin), V[:, 1] - h[k], k // 10


def marges(note):
    """Où couper le scan : à quelle distance à l'intérieur du bord, et à partir de quelle hauteur au-dessus de lui on garde ce qui le dépasse, comme une
    frite. Si le bord n'est pas clair sur les photos, le relief ne l'est pas non plus tout autour : on en retire davantage, et `completer` le refait lisse."""
    return (COUPE, 0.003) if note > CLAIR else (0.008, 0.01)


def ebarber(V, F, C, y, coupe, depasse):
    """Le scan allégé a de petites pointes le long de la coupe : on les retire."""
    loin, haut, _ = vers_dedans(V, C, y); return F[~((loin[F] < coupe - 0.0005) & (haut[F] < depasse)).any(1)]


def garder(V, F, bien, C, y, vues, coupe, depasse):
    """Les faces du plat, et s'il faut lui faire une paroi. Une tasse ou un burger sans assiette descendent jusqu'à la table et les photos l'ont vu : on garde
    leurs côtés. Sinon on coupe juste à l'intérieur du bord (voir `marges`), et on retire les bouche-trous qui descendent jusqu'à la table : `completer`
    fera mieux."""
    T = V[F]; m = T.mean(1); n = normales(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0])[:, 1]; dans, case, _ = masque(C); loin, haut, k = vers_dedans(V, C, y); loin, haut, k = loin[F].min(1), haut[F].mean(1), k[F[:, 0]]
    cote = bien & (np.abs(n) < 0.5) & (np.abs(loin) < 0.015) & (m[:, 1] > 0.2 * y[k]) & (m[:, 1] < 0.6 * y[k]); vus = np.bincount(k[cote] * 60 // len(C), minlength=60) >= 3
    print(f'côtés du plat vus sur {vus.mean() * 100:.0f} % du tour', flush=True); table = m[:, 1] < 0.0035
    if vus.mean() > 0.75:      # autour, une anse se garde, mais pas la table qui remonte au pied du plat
        autour = (loin < -0.0025) & ~table; q = morceaux(F[autour], len(V)); monte = np.zeros(q.max() + 1); np.maximum.at(monte, q[F[autour][:, 0]], m[autour][:, 1]); autour[autour] = monte[q[F[autour][:, 0]]] < max(0.02, np.median(y) + 0.003)
        garde = np.nonzero((loin > -0.06) & ~table & ~autour)[0]; return garde[sans_dents(F[garde])], False
    ici = loin > coupe; dehors = bien & (haut > depasse) & ~ici; dehors[dehors] = dans_les_silhouettes(vues, m[dehors]); carte = np.zeros(dans.shape, bool); carte[case(m[dehors | ici][:, [0, 2]])] = True; carte = nd.binary_closing(carte)      # dehors : ce qui dépasse du bord, comme une frite,
    ici |= dehors & nd.binary_dilation(nd.binary_erosion(carte, iterations=2), iterations=3)[case(m[:, [0, 2]])]      # mais pas les éclats
    faux = ici & ~bien & (haut < 0); q = morceaux(F[faux], len(V)); bas = np.zeros(q.max() + 1, bool); bas[q[F[ici & table]]] = True
    faux[faux] = bas[q[F[faux][:, 0]]]; ici &= ~table & ~(faux & (m[:, 1] < 0.6 * y[k])); garde = np.nonzero(ici)[0]
    # sous le bord, ce qui regarde vers le bas et que le plat cache est le dehors de l'assiette : la paroi le remplace
    cache = vu_de_haut(V, F[garde])[2] > 0.0015; garde = garde[~(cache & (haut[garde] < 0) & (n[garde] < 0.2))]
    garde = garde[~eclats(V, F, garde, m, loin, haut, vues, depasse)]
    q = morceaux(F[garde], len(V))[F[garde][:, 0]]; tient = np.bincount(q, loin[garde] > 0) > 0; return garde[((np.bincount(q) >= 150) & tient)[q]], True      # sans les miettes, ni ce qui flotte à côté du plat


def dans_les_silhouettes(vues, P):
    """Les points que presque toutes les silhouettes contiennent : une frite qui dépasse en fait partie, la serviette posée derrière l'assiette non."""
    dedans, nb = np.zeros((2, len(P)))
    for v in vues:
        if v.get('mask') is None: continue
        q = projeter(P, v).round().astype(int); k = (q >= 0).all(1) & (q[:, 0] < v['mask'].shape[1]) & (q[:, 1] < v['mask'].shape[0]); nb += k; dedans[k] += v['mask'][q[k, 1], q[k, 0]]
    return (nb < 5) | (dedans > 0.7 * nb)


def eclats(V, F, garde, m, loin, haut, vues, depasse):
    """Parmi les faces gardées, celles qui flottent au bord du plat et que les photos montrent de la couleur de la table : ce n'est pas une frite qui
    dépasse, c'est la table, que le relief a mise trop haut."""
    faux = np.zeros(len(garde), bool); k = np.nonzero((loin[garde] < 0.01) & (haut[garde] > depasse))[0]
    if not len(k): return faux
    P = m[garde[k]]; table, nb = comme_la_table(vues, P, vus(scene(V, F[garde]), vues, P, 0.003)); k = k[(nb >= 3) & (table > 0.6)]
    if not len(k): return faux
    q = morceaux(F[garde[k]], len(V))[F[garde[k]][:, 0]]; dehors = np.zeros(q.max() + 1, bool); dehors[q[loin[garde[k]] < -0.001]] = True
    k = k[dehors[q]]
    if not len(k): return faux
    # et leur attache, juste à l'intérieur du bord, qui a déjà les couleurs du plat
    faux = (loin[garde] < 0.01) & (haut[garde] > 0.001) & (cKDTree(m[garde[k]]).query(m[garde], distance_upper_bound=0.006)[0] < 0.006); faux[k] = True
    print('éclats de table au bord du plat :', faux.sum(), 'faces', flush=True); return faux


def completer(V, F, C, y, pas=0.0005):
    """Ajoute la surface qui manque entre le scan et le bord C, y : les photos y montrent le blanc de l'assiette, trop lisse pour le relief. Elle est tendue
    entre les deux, et prendra ses couleurs sur les photos comme le reste. Rend aussi les sommets du bord."""
    C, y = serrer(C, y, max(int(np.linalg.norm(np.roll(C, -1, 0) - C, axis=1).mean() / 0.002), 1))
    dans, case, coins = masque(C, pas); plein = dessus(V, F, pas, coins)[0] >= 0; vide = nd.binary_dilation(dans, iterations=2) & ~plein; loin = nd.distance_transform_edt(vide) * pas
    L = np.unique(aretes_libres(F)[0]); L = L[nd.binary_dilation(vide, iterations=4)[case(V[L][:, [0, 2]])]]      # les sommets au bord du scan, à côté du vide
    i, j = np.mgrid[:int(plein.shape[0] * pas / 0.0026), :int(plein.shape[1] * pas / 0.003)]; g = coins[0] + np.c_[(j.ravel() + 0.5 * (i.ravel() % 2)) * 0.003, i.ravel() * 0.0026]; g = g[(loin > 0.0016)[case(g)] & measure.points_in_poly(g, C)]
    g = g[cKDTree(C).query(g)[0] > 0.0012]; P = np.r_[C, V[L][:, [0, 2]], g]; T = Delaunay(1000 * P + np.random.default_rng(0).normal(0, 0.002, P.shape)).simplices      # en millimètres, un peu bousculés : Qhull n'aime pas les cercles parfaits
    c = P[T].mean(1); T = T[measure.points_in_poly(c, C) & (nd.distance_transform_edt(plein)[case(c)] * pas < 0.001)]
    # hauteurs : celles du bord et du scan sont connues ; entre les deux, chaque point est à la moyenne de ses voisins
    h = np.r_[y, V[L, 1], np.zeros(len(g))]; k = len(C) + len(L); e = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]); A = coo_matrix((np.ones(2 * len(e)), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), shape=(len(P), len(P))).tocsr()
    lies = np.nonzero(np.asarray(A.sum(1)).ravel()[k:])[0] + k
    if len(lies): h[lies] = spsolve((diags(np.asarray(A[lies].sum(1)).ravel()) - A[lies][:, lies]).tocsc(), A[lies][:, :k] @ h[:k])
    u, v = P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]; sens = u[:, 0] * v[:, 1] > u[:, 1] * v[:, 0]; T[sens] = T[sens][:, ::-1]      # le dessus de la surface vers le haut
    numero = np.r_[len(V) + np.arange(len(C)), L, len(V) + len(C) + np.arange(len(g))]; return np.r_[V, np.c_[C[:, 0], y, C[:, 1]], np.c_[g[:, 0], h[k:], g[:, 1]]], np.r_[F, numero[T]], numero[:len(C)]


def trous(F):
    """Les arêtes au bord d'un trou, dans le sens des faces : celles qu'aucune face ne parcourt dans l'autre sens. Mises bout à bout, elles font toujours des
    tours complets, même là où le scan a plié la surface et où trois faces se partagent une arête."""
    e = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); paires, k = np.unique(np.sort(e, 1), axis=0, return_inverse=True); reste = np.bincount(k.reshape(-1), np.where(e[:, 0] < e[:, 1], 1, -1)).astype(int)
    return np.repeat(np.where(reste[:, None] > 0, paires, paires[:, ::-1]), np.abs(reste), axis=0)


def boucher(V, F, tour=None):
    """Ferme les fentes qui restent dans la surface, avant de prendre les couleurs, en reliant toujours les deux points les plus proches, comme une
    fermeture éclair. Seul le tour du plat reste ouvert : les arêtes entre deux sommets de `tour`, ou sinon le plus long contour.
    Rend toutes les faces, et celles qu'on a ajoutées."""
    e = trous(F); suite = {}; tours = []; neuves = []
    if tour is not None: e = e[~np.isin(e, tour).all(1)]
    for a, b in e.tolist(): suite.setdefault(a, []).append(b)
    while suite:
        chemin, place = [], {}; a = next(iter(suite))
        while True:
            if a in place:      # un contour est bouclé : on le sort, et on continue
                i = place[a]; tours.append(chemin[i:])
                for x in chemin[i:]: del place[x]
                chemin = chemin[:i]
            if a not in suite: break
            place[a] = len(chemin); chemin.append(a); b = suite[a].pop()
            if not suite[a]: del suite[a]
            a = b
        if len(chemin) > 2: tours.append(chemin)
    for t in tours if tour is not None else sorted(tours, key=len)[:-1]:
        if tour is not None and np.cross(V[t], np.roll(V[t], -1, 0))[:, 1].sum() / 2 < -1e-4 and np.median(cKDTree(V[tour]).query(V[t])[0]) < 0.006: continue      # le tour d'un morceau qui dépasse du plat, pas un trou
        n = len(t); avant, apres = [n - 1, *range(n - 1)], [*range(1, n), 0]; P = V[t]; loin = lambda i: float(np.linalg.norm(P[avant[i]] - P[apres[i]]))
        pile = [(loin(i), i) for i in range(n)]; heapify(pile); reste = n; mort = [False] * n
        while reste > 2 and pile:
            d, i = heappop(pile)
            if mort[i] or d != loin(i): continue
            a, b = avant[i], apres[i]; neuves.append((t[b], t[i], t[a])); mort[i] = True; apres[a], avant[b] = b, a; reste -= 1
            for j in (a, b): heappush(pile, (loin(j), j))
    n = len(F); F = np.r_[F, np.array(neuves, int).reshape(-1, 3)]; garde = uniques(F); return F[garde], F[n:][garde[n:]]


def uniques(F):
    """Quelles faces garder pour qu'aucune n'en couvre une autre. Refermer un triangle qui ne tenait que par un coin met sa copie à l'envers juste
    dessous : les deux s'en vont."""
    i = F.argmin(1)[:, None]; T = np.take_along_axis(F, (i + np.arange(3)) % 3, 1); sens = np.where(T[:, 1] < T[:, 2], 1, -1)
    _, k = np.unique(np.sort(F, 1), axis=0, return_inverse=True); k = k.reshape(-1); bon = np.nonzero(np.bincount(k, sens)[k] * sens > 0)[0]
    garde = np.zeros(len(F), bool); garde[bon[np.unique(k[bon], return_index=True)[1]]] = True; return garde


# ---- l'aller-retour vers OpenMVS ----
def decoudre(V, F):
    """La même surface, sans arête partagée par plus de deux faces : OpenMVS jette ces faces-là, et ça ferait de petits trous. Deux faces voisines gardent
    leurs sommets en commun, les autres reçoivent les leurs, à la même place."""
    coins = np.arange(3 * len(F)).reshape(-1, 3); seules = np.zeros(len(F), bool); G = F
    while True:
        a, b = np.concatenate([coins, coins[:, [1, 2, 0]]], 1).reshape(-1, 2, 3).transpose(0, 2, 1).reshape(-1, 2).T; e = np.sort(np.c_[G.ravel()[a], G.ravel()[b]], 1)
        _, k, nb = np.unique(e, axis=0, return_inverse=True, return_counts=True); k = k.reshape(-1); sens = np.bincount(k, np.where(G.ravel()[a] < G.ravel()[b], 1, -1))
        mauvaises = (nb > 2) | ((nb == 2) & (sens != 0))
        if G is not F:      # deux faces trop nombreuses sur une arête se tiennent encore par d'autres voisines : on les détache tout à fait
            if not mauvaises.any(): return V[F.ravel()[premier]], G
            seules |= mauvaises[k].reshape(-1, 3).any(1)
        _, k, nb = np.unique(np.sort(np.c_[F.ravel()[a], F.ravel()[b]], 1), axis=0, return_inverse=True, return_counts=True); k = k.reshape(-1); sens = np.bincount(k, np.where(F.ravel()[a] < F.ravel()[b], 1, -1))
        bonne = (nb == 2) & (sens == 0); i = np.nonzero(bonne[k] & ~np.repeat(seules, 3))[0]; i = i[np.argsort(k[i], kind='stable')]
        i = i[np.isin(k[i], np.nonzero(np.bincount(k[i], minlength=len(nb)) == 2)[0])]; x, y = i[::2], i[1::2]      # les deux faces de chaque arête, tête-bêche
        m = coo_matrix((np.ones(2 * len(x)), (np.r_[a[x], b[x]], np.r_[b[y], a[y]])), shape=(3 * len(F),) * 2); G = connected_components(m, directed=False)[1]
        _, premier = np.unique(G, return_index=True); G = G.reshape(-1, 3)


def recoller(m, V, F):
    """Les couleurs d'OpenMVS sur la surface qu'on lui a envoyée : s'il a jeté des faces, elles reviennent. Rend le plat, chaque face avec ses trois sommets,
    et le milieu des faces revenues, sans couleur."""
    T, H = V[F], np.asarray(m.faces); X = np.asarray(m.vertices)[H]; loin, i = cKDTree(X.mean(1)).query(T.mean(1)); perdues = loin > 1e-5
    coin = np.linalg.norm(T[:, :, None] - X[i][:, None], axis=3).argmin(2); uv = np.asarray(m.visual.uv)[H[i][np.arange(len(F))[:, None], coin]]
    m = trimesh.Trimesh(T.reshape(-1, 3), np.arange(3 * len(F)).reshape(-1, 3), process=False, visual=trimesh.visual.TextureVisuals(uv=uv.reshape(-1, 2), material=m.visual.material))
    return m, T[perdues].mean(1)
