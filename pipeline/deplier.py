"""Déplie la surface du plat en grands morceaux, pour lui faire une texture propre.
Un plat se regarde surtout d'en haut : chaque face est vue de dessus ou d'un des côtés, les faces voisines vues du même côté
forment un morceau, et les morceaux sont rangés dans l'image. Même résultat qu'un dépliage général (xatlas), en dix fois moins de temps."""
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage, signal, sparse
from scipy.sparse.csgraph import connected_components

# directions de vue (dessus, quatre côtés, dessous) et les deux axes de l'image pour chacune
VUES = np.array([[0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]], float)
AXE_U = np.array([[1, 0, 0], [0, 0, -1], [0, 0, 1], [1, 0, 0], [-1, 0, 0], [1, 0, 0]], float)
AXE_V = np.array([[0, 0, -1], [0, 1, 0], [0, 1, 0], [0, 1, 0], [0, 1, 0], [0, 0, 1]], float)
CASE = 8      # le rangement se fait sur une grille de cases de 8 pixels
MARGE = 4     # pixels libres autour de chaque morceau


def voisins(F):
    """Paires de faces qui partagent une arête."""
    e = np.sort(np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), axis=1)
    f = np.tile(np.arange(len(F)), 3)
    cle = e[:, 0] * (int(F.max()) + 1) + e[:, 1]
    o = np.argsort(cle, kind='stable'); cle, f = cle[o], f[o]
    k = np.nonzero(cle[1:] == cle[:-1])[0]
    return f[k], f[k + 1]


def choisir_vues(V, F, a, b):
    """La direction dans laquelle chaque face est vue : la sienne, adoucie par celles des voisines pour garder de grands morceaux."""
    N = len(F)
    n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-15)
    G = sparse.coo_matrix((np.ones(2 * len(a)), (np.r_[a, b], np.r_[b, a])), shape=(N, N)).tocsr()
    vu = n @ VUES.T
    permis = vu > 0.25; permis[np.arange(N), vu.argmax(1)] = True      # jamais une face presque de profil
    s = vu + [0.45, 0, 0, 0, 0, 0]
    voisines = np.maximum(np.asarray(G.sum(1)), 1)
    for _ in range(8):
        s = 0.4 * s + 0.6 * (G @ s) / voisines
    vue = np.where(permis, s, -9).argmax(1)
    for _ in range(12):      # un petit morceau rejoint son plus grand voisin quand il se voit bien de ce côté
        t = np.bincount(m := morceaux(a, b, vue))[m]
        petit = t < 60
        if not petit.any():
            break
        votes = G @ (np.eye(6)[vue] * np.minimum(t, 5000)[:, None])
        votes[np.arange(N), vue] *= 0.2
        votes = np.where(permis, votes, 0)
        change = petit & (votes.max(1) > 0)
        vue[change] = votes[change].argmax(1)
    return vue, G


def morceaux(a, b, *cles):
    """Numéro du morceau de chaque face : des faces qui se suivent et qui ont les mêmes clés."""
    k = np.logical_and.reduce([c[a] == c[b] for c in cles]); N = len(cles[0])
    return connected_components(sparse.coo_matrix((np.ones(int(k.sum())), (a[k], b[k])), shape=(N, N)), directed=False)[1]


def ranger(tri, m, S, bande):
    """Place chaque morceau dans l'image. tri : (faces, 3, 2) en mètres ; bande : rangées de cases à laisser libres en bas de l'image.
    Rend l'échelle (pixels par mètre) et la position de chaque morceau."""
    nb = m.max() + 1
    lo = np.full((nb, 2), np.inf); hi = np.full((nb, 2), -np.inf)
    np.minimum.at(lo, m, tri.min(1)); np.maximum.at(hi, m, tri.max(1))
    e1, e2 = tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]
    aire = np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]).sum() / 2
    par_morceau = np.split(np.argsort(m, kind='stable'), np.cumsum(np.bincount(m, minlength=nb))[:-1])
    n = S // CASE
    echelle = min(S * (0.86 / aire) ** 0.5, (S - 2 * CASE) / (hi - lo).max())
    while True:
        cases = np.ceil(((hi - lo) * echelle + 2 * MARGE) / CASE).astype(int) + 1       # largeur, hauteur
        pris = np.zeros((n, n), bool); pris[n - bande:] = True; ou = np.zeros((nb, 2)); reste = False
        for i in np.argsort(-cases.max(1), kind='stable'):
            w, h = cases[i]
            if w > n or h > n:
                reste = True; break
            forme = np.ones((h, w), bool)
            if min(w, h) > 10:                                                         # un grand morceau est rangé selon sa vraie forme
                im = Image.new('1', (int(w), int(h))); d = ImageDraw.Draw(im)
                for t in (((tri[par_morceau[i]] - lo[i]) * echelle + MARGE) / CASE).reshape(-1, 6).tolist():
                    d.polygon(t, fill=1, outline=1)
                forme = ndimage.binary_dilation(np.asarray(im), np.ones((3, 3)))
                libre = signal.fftconvolve(pris.astype(np.float32), forme[::-1, ::-1].astype(np.float32), 'valid') < 0.5
            else:
                c = np.zeros((n + 1, n + 1), np.int32); c[1:, 1:] = pris.cumsum(0, dtype=np.int32).cumsum(1)
                libre = c[h:, w:] - c[:-h, w:] - c[h:, :-w] + c[:-h, :-w] == 0
            p = np.flatnonzero(libre)
            if not len(p):
                reste = True; break
            y, x = divmod(int(p[0]), libre.shape[1])
            pris[y:y + h, x:x + w] |= forme
            ou[i] = [x * CASE + MARGE, y * CASE + MARGE]
        if not reste:
            return echelle, ou - lo * echelle
        echelle *= 0.95


def deplier(V, F, S, bande=0):
    """Rend la nouvelle surface : numéro du sommet d'origine de chaque sommet, faces, place dans l'image de S pixels (y vers le bas),
    et l'image qui dit quelle face couvre chaque pixel (-1 : aucune). bande : rangées de 8 pixels laissées libres en bas de l'image."""
    a, b = voisins(F)
    vue, G = choisir_vues(V, F, a, b)
    T = V[F]; N = len(F)
    tri = np.stack([(T * AXE_U[vue][:, None]).sum(2), -(T * AXE_V[vue][:, None]).sum(2)], 2)
    profondeur = (T.mean(1) * VUES[vue]).sum(1); milieu = T.mean(1)
    taille = np.median(np.linalg.norm(T[:, 1] - T[:, 0], axis=1))
    couche = np.zeros(N, int)
    for tour in range(5):
        m = morceaux(a, b, vue, couche)
        echelle, ou = ranger(tri, m, S, bande)
        pix = tri * echelle + ou[m][:, None]
        im = Image.new('I', (S, S), 0); d = ImageDraw.Draw(im)
        P = pix.reshape(-1, 6).tolist()
        for i in np.argsort(profondeur).tolist():          # les faces du dessus recouvrent celles du dessous
            d.polygon(P[i], fill=i + 1)
        ids = np.asarray(im).astype(np.int64) - 1
        # une face cachée par une autre, loin d'elle sur la surface, part dans un morceau à part
        q = np.clip(pix.mean(1).astype(int), 0, S - 1); la = ids[q[:, 1], q[:, 0]]
        cachee = (la >= 0) & (la != np.arange(N)) & (np.linalg.norm(milieu[la] - milieu, axis=1) > 2.5 * taille)
        if cachee.sum() <= N * 2e-4:
            break
        couche[cachee] += 1
        autour = np.asarray(G @ cachee.astype(float)).ravel() >= 2
        couche[autour & ~cachee] += 1
    # un sommet par morceau : les coutures ne sont coupées qu'entre deux morceaux
    cle, i, inv = np.unique(m[:, None] * (int(F.max()) + 1) + F, return_index=True, return_inverse=True)
    return cle % (int(F.max()) + 1), inv.reshape(-1, 3), pix.reshape(-1, 2)[i], ids
