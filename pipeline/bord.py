"""Où finit le plat ? La surface d'OpenMVS montre le plat et la table autour, reliés par des bouche-trous : de grands triangles tendus entre le bord
de l'assiette et la table, là où les photos n'ont rien montré. On cherche donc le bord directement sur les photos : c'est la courbe fermée, en trois
dimensions, qui tombe sur un contour net dans toutes les photos à la fois. Elle est juste au millimètre, même pour une assiette blanche sur une nappe blanche.
Repère et vues : comme dans assiette.py (y vers le haut, en mètres, la table à y = 0)."""
from heapq import heapify, heappop, heappush
from itertools import product
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd
from scipy.sparse import coo_matrix, diags
from scipy.sparse.linalg import spsolve
from scipy.spatial import ConvexHull, Delaunay, cKDTree
from skimage import measure
import open3d as o3d

from assiette import aire, aretes_libres, dessus, lisser, morceaux, normales, projeter, repartir, sans_dents, scene, vers_dehors, vu_de_haut

POINTS = 180        # points de la courbe
CASE = 0.001        # une case de la carte vue d'en haut (mètres)
COUPE = 0.0025      # le scan s'arrête à cette distance du bord : plus près, il s'arrondit vers la table (mètres)
COUT = 50           # ce que coûte un écart d’un mètre d’un point au suivant : plus il est fort, plus la courbe est régulière
# recherche de plus en plus fine : réduction des photos, flou (pixels), puis décalages et hauteurs essayés autour de la courbe (mètres)
ETAPES = ((4, 1.6, np.arange(-.034, .0151, .0025), np.arange(-.012, .0121, .003)),
          (2, 1.0, np.arange(-.006, .0061, .0008), np.arange(-.004, .0041, .0008)),
          (2, 0.8, np.arange(-.003, .0031, .0005), np.arange(-.0025, .0026, .0005)))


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


def nettete(vues, G, P, T, visible):
    """À quel point la courbe suit un contour des photos : pour chaque place essayée (P, et la direction T de la courbe), la moyenne sur les photos."""
    somme, nb = np.zeros(P.shape[:-1], np.float32), np.zeros(P.shape[:-1], np.float32)
    for v, g, vu in zip(vues, G, visible):
        h, l = g.shape[:2]; k = l / v['taille'][0]; p, q = (projeter(X[vu].reshape(-1, 3), v) * k for X in (P, P + 0.003 * T)); ok = (p > 1).all(1) & (p[:, 0] < l - 2) & (p[:, 1] < h - 2)
        t = (q - p)[ok]; t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-9; p = p[ok]; i = p.astype(int); f = (p - i).astype(np.float32); i = i[:, 1] * l + i[:, 0]; g = g.reshape(-1, 6); fx, fy = f[:, :1], f[:, 1:]
        c = (g[i] * (1 - fx) + g[i + 1] * fx) * (1 - fy) + (g[i + l] * (1 - fx) + g[i + l + 1] * fx) * fy
        e = np.abs(t[:, 1:] * c[:, :3] - t[:, :1] * c[:, 3:]).max(1); un, x = np.zeros(len(ok), np.float32), np.zeros(len(ok), np.float32); un[ok] = 1
        x[ok] = e / (e + 6); somme[vu] += x.reshape(-1, *P.shape[1:-1]); nb[vu] += un.reshape(-1, *P.shape[1:-1])      # un contour faible compte presque autant qu'un contour fort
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


def ajuster(C, y, vues, G, D, Y, Z, o, rayons):
    """Essaie les décalages D et les hauteurs Y autour de la courbe. Rend la meilleure, et sa note de 0 à 1."""
    n = vers_dehors(C); X, H = C[:, None, None] + n[:, None, None] * D[:, None, None], np.maximum(y[:, None, None] + Y, 0.001)
    P = np.stack(np.broadcast_arrays(X[..., 0], H, X[..., 1]), -1); T = np.broadcast_to(np.c_[-n[:, 1], 0 * y, n[:, 0]][:, None, None], P.shape)
    visible = vus(rayons, vues, np.c_[C[:, 0] - .002 * n[:, 0], y + .003, C[:, 1] - .002 * n[:, 1]])      # un point du bord ne compte que sur les photos d'où rien ne le cache
    N, nb = nettete(vues, G, P, T, visible); N[nb < 3] = 0
    # le plat s'arrête là : juste dehors, la surface est retombée ; juste dedans, elle est encore haute (sans relief à cet endroit, on ne sait pas)
    dehors, dedans = (lire(Z, o, X[:, :, 0] + e * n[:, None]) / np.maximum(y, 0.004)[:, None] for e in (0.009, -0.004))
    N -= (0.4 * np.clip((np.nan_to_num(dehors) - 0.55) / 0.3, 0, 1) + 0.3 * np.clip((0.5 - np.nan_to_num(dedans, nan=1)) / 0.3, 0, 1))[..., None]
    # et juste dehors, les photos montrent la table : le trait entre la sauce et l'assiette est net lui aussi, mais autour de lui il y a l'assiette
    q = X[:, :, 0] + 0.005 * n[:, None]; q = np.stack([q[..., 0], np.broadcast_to(y[:, None], q.shape[:2]), q[..., 1]], -1).reshape(-1, 3); oui, nb = np.zeros(len(q)), np.zeros(len(q))
    for v, vu in zip(vues, np.repeat(visible, len(D), 1)):
        if v['table'] is None: continue
        p = (projeter(q, v) / 2).astype(int); k = np.nonzero(vu & (p >= 0).all(1) & (p[:, 0] < v['table'].shape[1]) & (p[:, 1] < v['table'].shape[0]))[0]; nb[k] += 1; oui[k] += v['table'][p[k, 1], p[k, 0]]
    N -= (0.4 * np.clip((0.6 - np.where(nb < 3, 1, oui / np.maximum(nb, 1))) / 0.3, 0, 1)).reshape(len(C), -1)[..., None]
    i, j, note = chemin(N, COUT * (D[1] - D[0]), COUT * (Y[1] - Y[0])); return C + n * lisser(D[i], 1.5, 2)[:, None], np.maximum(lisser(y + Y[j], 3, 4), 0.001), note


def chercher(V, F, vues, bien, S):
    """Le bord du plat : C (x, z), y, et sa netteté de 0 à 1. None si rien ne dépasse de la table. S : la taille du plat, à peu près."""
    ids, o = dessus(V, F[bien], CASE, (np.full(2, -0.9 * S), np.full(2, 0.9 * S))); Z = np.where(ids >= 0, V[F[bien]].mean(1)[:, 1][ids], np.nan); L = []
    vues = vues[::max(len(vues) // 24, 1)]; rayons = scene(V, F)
    d = nd.distance_transform_edt(~(np.nan_to_num(Z) > 0.0035)) * CASE; i, j = np.nonzero((np.abs(Z) < 0.003) & (d > 0.01) & (d < 0.1)); k = slice(None, None, max(len(i) // 4000, 1)); P = np.c_[o[0] + (j[k] + 0.5) * CASE, Z[i[k], j[k]], o[1] + (i[k] + 0.5) * CASE]
    for v, x in zip(vues, vus(rayons, vues, P, 0.005)): v['table'] = couleurs_table(v, P, x)
    for etape, (reduit, flou, D, Y) in enumerate(ETAPES):
        G = [pentes(v, reduit, flou) for v in vues]
        if etape: C, y, note = ajuster(C, y, vues, G, D, Y, Z, o, rayons); continue
        for C in departs(Z, o):      # hauteur de départ : celle du plat juste à l'intérieur du contour
            h = lire(Z, o, C - vers_dehors(C) * np.arange(.002, .02, .001)[:, None, None]); h = np.nanpercentile(np.where(h > 0.003, h, np.nan), 60, axis=0); k = np.nonzero(~np.isnan(h))[0]
            if len(k): L.append(ajuster(C, lisser(np.interp(np.arange(POINTS), k, h[k], period=POINTS), 3, 8), vues, G, D, Y, Z, o, rayons))
        if not L: return None
        C, y, note = max(L, key=lambda x: x[2])
    return C, y, note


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


def ebarber(V, F, C, y):
    """Le scan allégé a de petites pointes le long de la coupe : on les retire."""
    loin, haut, _ = vers_dedans(V, C, y); return F[~((loin[F] < COUPE - 0.0005) & (haut[F] < 0.003)).any(1)]


def garder(V, F, bien, C, y):
    """Les faces du plat, et s'il faut lui faire une paroi. Une tasse ou un burger sans assiette descendent jusqu'à la table et les photos l'ont vu : on garde
    leurs côtés. Sinon on coupe juste à l'intérieur du bord, et on retire les bouche-trous qui descendent jusqu'à la table : `completer` fera mieux."""
    T = V[F]; m = T.mean(1); n = normales(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0])[:, 1]; dans, case, _ = masque(C); loin, haut, k = vers_dedans(V, C, y); loin, haut, k = loin[F].min(1), haut[F].mean(1), k[F[:, 0]]
    cote = bien & (np.abs(n) < 0.5) & (np.abs(loin) < 0.015) & (m[:, 1] > 0.2 * y[k]) & (m[:, 1] < 0.6 * y[k]); vus = np.bincount(k[cote] * 60 // len(C), minlength=60) >= 3
    print(f'côtés du plat vus sur {vus.mean() * 100:.0f} % du tour', flush=True); table = m[:, 1] < 0.0035
    if vus.mean() > 0.75:      # autour, une anse se garde, mais pas la table qui remonte au pied du plat
        autour = (loin < -0.0025) & ~table; q = morceaux(F[autour], len(V)); monte = np.zeros(q.max() + 1); np.maximum.at(monte, q[F[autour][:, 0]], m[autour][:, 1]); autour[autour] = monte[q[F[autour][:, 0]]] < max(0.02, np.median(y) + 0.003)
        garde = np.nonzero((loin > -0.06) & ~table & ~autour)[0]; return garde[sans_dents(F[garde])], False
    ici = loin > COUPE; dehors = bien & (haut > 0.003) & ~ici; vues = np.zeros(dans.shape, bool); vues[case(m[dehors | ici][:, [0, 2]])] = True; vues = nd.binary_closing(vues)      # dehors : ce qui dépasse du bord, comme une frite,
    ici |= dehors & nd.binary_dilation(nd.binary_erosion(vues, iterations=2), iterations=3)[case(m[:, [0, 2]])]      # mais pas les éclats
    faux = ici & ~bien & (haut < 0); q = morceaux(F[faux], len(V)); bas = np.zeros(q.max() + 1, bool); bas[q[F[ici & table]]] = True
    faux[faux] = bas[q[F[faux][:, 0]]]; ici &= ~table & ~(faux & (m[:, 1] < 0.6 * y[k])); garde = np.nonzero(ici)[0]
    # sous le bord, ce qui regarde vers le bas et que le plat cache est le dehors de l'assiette : la paroi le remplace
    cache = vu_de_haut(V, F[garde])[2] > 0.0015; garde = garde[~(cache & (haut[garde] < 0) & (n[garde] < 0.2))]
    q = morceaux(F[garde], len(V))[F[garde][:, 0]]; return garde[(np.bincount(q) >= 150)[q]], True      # sans les miettes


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


def boucher(V, F, tour=None):
    """Ferme les fentes qui restent dans la surface, avant de prendre les couleurs, en reliant toujours les deux points les plus proches, comme une
    fermeture éclair. Seul le tour du plat reste ouvert : les arêtes entre deux sommets de `tour`, ou sinon le plus long contour."""
    e = aretes_libres(F)[0]; suite = {}; tours = []; neuves = []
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
        n = len(t); avant, apres = [n - 1, *range(n - 1)], [*range(1, n), 0]; P = V[t]; loin = lambda i: float(np.linalg.norm(P[avant[i]] - P[apres[i]]))
        pile = [(loin(i), i) for i in range(n)]; heapify(pile); reste = n; mort = [False] * n
        while reste > 2 and pile:
            d, i = heappop(pile)
            if mort[i] or d != loin(i): continue
            a, b = avant[i], apres[i]; neuves.append((t[b], t[i], t[a])); mort[i] = True; apres[a], avant[b] = b, a; reste -= 1
            for j in (a, b): heappush(pile, (loin(j), j))
    return np.r_[F, np.array(neuves, int)] if neuves else F
