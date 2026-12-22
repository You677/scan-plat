"""Le dehors de l'assiette. La caméra voit bien le dessus du plat, jusqu'au bord ; la paroi du dehors, lisse et dans l'ombre, échappe au relief.
On garde tout le scan, on lisse sa lisière, et on ajoute la paroi qui manque entre le bord et la table. Sa forme est celle qui remplit le mieux
les silhouettes des photos, et ses couleurs viennent des photos. Quand le scan descend déjà jusqu'à la table (un burger, un verre),
il reste seulement une petite bande à fermer en bas.
Repère : y vers le haut, en mètres, la table à y = 0.
Une vue = une photo du film : M (matrice 3 x 4, du plat vers les pixels), C (place du téléphone), image (chemin), mask (silhouette, si elle est faite)."""
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
from skimage import measure

COLONNES = 288      # points tout autour du bord
ETAGES = 18         # étages de la paroi, du bord à la table
LEVRE = 0.0014      # arrondi du bord (mètres)
PAS = 0.0005        # un pixel du plat vu d'en haut (mètres)


def lisser(x, sigma, mediane=0):
    """Adoucit une suite de valeurs qui fait le tour du plat (la fin rejoint le début)."""
    if mediane: x = nd.median_filter(x, size=(2 * mediane + 1,) + (1,) * (x.ndim - 1), mode='wrap')
    return nd.gaussian_filter1d(x, sigma, axis=0, mode='wrap')


def aire(P):
    return (P[:, 0] * np.roll(P[:, 1], -1) - np.roll(P[:, 0], -1) * P[:, 1]).sum() / 2


def vers_dehors(C):
    """La direction qui s'éloigne du plat, en chaque point du contour."""
    g = lisser(np.roll(C, -1, 0) - np.roll(C, 1, 0), 1.5); return np.c_[g[:, 1], -g[:, 0]] * np.sign(aire(C)) / np.linalg.norm(g, axis=1, keepdims=True)


def normales(A, B):
    n = np.cross(A, B); return n / np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-15)


def projeter(P, v):
    """Où tombent des points du plat sur une photo, en pixels."""
    q = np.c_[P, np.ones(len(P))] @ v['M'].T; return q[:, :2] / np.where(np.abs(q[:, 2:]) < 1e-9, 1e-9, q[:, 2:])


# ---- la surface du scan et sa lisière ----
def aretes_libres(F):
    """Les arêtes qui n'ont qu'une face : (départ, arrivée) dans le sens de la face, et le numéro de cette face."""
    n = int(F.max()) + 1; e = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]])
    _, inv, nb = np.unique(np.sort(e, 1) @ [n, 1], return_inverse=True, return_counts=True)
    k = nb[inv.reshape(-1)] == 1
    return e[k], np.tile(np.arange(len(F)), 3)[k]


def lisiere(F):
    """Le plus long contour ouvert de la surface : ses sommets, l'un après l'autre, dans le sens des faces."""
    suite = {}; mieux = []
    for a, b in aretes_libres(F)[0].tolist(): suite.setdefault(a, []).append(b)
    while suite:
        a = next(iter(suite)); tour = []
        while a in suite:
            tour.append(a); b = suite[a].pop()
            if not suite[a]: del suite[a]
            a = b
        if len(tour) > len(mieux): mieux = tour
    return np.array(mieux, int)


def morceaux(F, n):
    """Numéro du morceau de chaque sommet : ceux que des faces relient. n : nombre de sommets."""
    e = np.concatenate([F[:, [0, 1]], F[:, [1, 2]]])
    return connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(n, n)), directed=False)[1]


def sans_dents(F):
    """Quelles faces garder : le plus grand morceau, sans les triangles qui ne tiennent que par un côté (les dents de scie de la lisière)."""
    k = np.arange(len(F))
    for _ in range(4):
        seul = np.bincount(aretes_libres(F[k])[1], minlength=len(k)) > 1
        if not seul.any(): break
        k = k[~seul]
    m = morceaux(F[k], int(F.max()) + 1)[F[k, 0]]
    return k[m == np.bincount(m).argmax()]


def vu_de_haut(V, F):
    """Le plat vu d'en haut : son masque, le coin de l'image (x, z), et pour chaque face, à combien au-dessus d'elle passe la surface."""
    o = V[F.ravel()][:, [0, 2]].min(0) - 0.05; l, h = np.ceil((V[F.ravel()][:, [0, 2]].max(0) + 0.05 - o) / PAS).astype(int); T = V[F]; y = T[:, :, 1].mean(1)
    im = Image.new('I', (int(l), int(h)), 0); d = ImageDraw.Draw(im); P = ((T[:, :, [0, 2]] - o) / PAS).reshape(-1, 6).tolist()
    for i in np.argsort(y).tolist(): d.polygon(P[i], fill=i + 1)
    ids = np.asarray(im) - 1; q = ((T[:, :, [0, 2]].mean(1) - o) / PAS).astype(int); la = ids[q[:, 1], q[:, 0]]
    return ids >= 0, o, np.where(la >= 0, y[la] - y, 0)


def rabats(V, F, bord):
    """Le scan a parfois vu la paroi du dehors par endroits, par bouts qui pendent sous le bord : on les retire, une paroi entière est plus belle.
    Si presque tout le tour descend jusqu'à la table, c'est qu'il l'a bien vue : on la garde. Rend les faces à retirer, et « la paroi est à faire »."""
    S = 120; c = (V[bord].min(0) + V[bord].max(0))[[0, 2]] / 2
    def polaire(P):
        d = P[:, [0, 2]] - c; return np.hypot(d[:, 0], d[:, 1]), (np.arctan2(d[:, 1], d[:, 0]) / (2 * np.pi) % 1 * S).astype(int) % S, d
    (r, k, _), (_, kb, _) = polaire(V), polaire(V[bord]); loin, haut, bas = np.zeros(S), np.full(S, np.nan), np.full(S, np.nan)
    for s in range(S):
        i, j = k == s, kb == s
        if i.any() and j.any(): loin[s] = np.percentile(r[i], 99); haut[s] = np.median(V[i & (r > loin[s] - 0.004), 1]); bas[s] = V[bord[j], 1].min()
    vu = np.nonzero(~np.isnan(haut))[0]
    haut, bas, loin = (np.interp(np.arange(S), vu, x[vu], period=S) for x in (haut, bas, loin)); haut = lisser(haut, 2, 9)
    if (bas < 0.45 * haut).mean() > 0.8: return np.zeros(len(F), bool), False
    T = V[F]; m = T.mean(1); n = normales(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0])
    r, k, d = polaire(m); dehors = (n[:, [0, 2]] * d).sum(1) / np.maximum(r, 1e-9); y = m[:, 1] - haut[k]
    rabat = (y < 0.005) & ((vu_de_haut(V, F)[2] > 0.0015) | ((r > loin[k] - 0.04) & ((n[:, 1] < 0.1) | ((y < -0.005) & (dehors > 0.2)))))
    if rabat.any():      # seulement ce qui pend au bord : une pente du même genre à l'intérieur du plat, c'est de la sauce
        q = morceaux(F[rabat], len(V)); rabat[rabat] = np.isin(q[F[rabat][:, 0]], q[bord])
    return rabat, True


def contour(masque, o, creux):
    """Le tour du plat vu d'en haut, sans les encoches (moins larges que deux fois `creux`) ni les pointes du scan : une suite de points (x, z)."""
    gonfler = lambda m, r: nd.distance_transform_edt(~m) <= r / PAS
    m = nd.binary_fill_holes(~gonfler(~gonfler(masque, creux), creux)); m = gonfler(~gonfler(~m, 0.004), 0.004)
    c = max(measure.find_contours(nd.gaussian_filter(m.astype(np.float32), 0.003 / PAS), 0.5), key=len)[:-1, ::-1]
    return o + (lisser(c, 0.003 / PAS) + 0.5) * PAS


def repartir(C, n):
    """n points sur le contour, plus serrés dans les virages pour qu'ils restent ronds."""
    C = C[::max(len(C) // 400, 1)]; d = np.linalg.norm(np.roll(C, -1, 0) - C, axis=1); v = np.roll(C, -4, 0) - np.roll(C, 4, 0); a = np.arctan2(v[:, 1], v[:, 0])
    vire = np.abs((np.roll(a, -4) - np.roll(a, 4) + np.pi) % (2 * np.pi) - np.pi)
    s = np.r_[0, np.cumsum(d / d.sum() + lisser(vire, 6) / max(vire.sum(), 1e-9))]; q = np.linspace(0, s[-1], n, endpoint=False); C = np.r_[C, C[:1]]
    return np.c_[np.interp(q, s, C[:, 0]), np.interp(q, s, C[:, 1])]


# ---- la paroi : sa forme, puis ses couleurs ----
def paroi(C, y, retrait, rond, etages=ETAGES):
    """Les tours de la paroi, du bord à la table. C, y : le contour et sa hauteur ; retrait : de combien le pied rentre sous le bord (mètres) ;
    rond : 1 pour une paroi droite, 2 pour un bol. Rend un tableau (tours, colonnes, 3)."""
    dehors = vers_dehors(C); e = np.minimum(LEVRE, y * 0.2); R = [np.c_[C + dehors * (e * np.cos(a))[:, None], y - e + e * np.sin(a)] for a in np.radians([60, 25, -15])]
    # le pied a la forme du bord, en plus petit : le même retrait dans la longueur et dans la largeur du plat
    X, h = R[-1][:, :2], R[-1][:, 2]; S = lisser(C, 6); c = (S.min(0) + S.max(0)) / 2; axes = np.linalg.eigh(np.cov((S - c).T))[1]; p = (S - c) @ axes
    B = c + p * np.maximum(1 - retrait / np.maximum(np.abs(p).max(0), 1e-6), 0.2) @ axes.T
    for a in np.linspace(0, np.pi / 2, etages + 1)[1:]: R.append(np.c_[B + (X - B) * np.cos(a) ** (2 / rond), h * (1 - np.sin(a) ** (2 / rond))])
    return np.stack(R)[..., [0, 2, 1]]


def mesurer(vues, V, C, y):
    """La forme de la paroi : celle qui, ajoutée au scan (V), remplit le mieux les silhouettes prises d'assez bas pour la voir. Rend (retrait, rond)."""
    demi = np.ptp(C, axis=0).min() / 2; defaut = min(0.3 * demi, 0.8 * float(np.median(y))), 1.3; L = []
    for v in vues:
        if v.get('mask') is None or v['C'][1] > 0.8 * np.linalg.norm(v['C']): continue
        k = max(max(v['mask'].shape) / 360, 1); h, l = (int(x / k) for x in v['mask'].shape); m = np.asarray(Image.fromarray(v['mask']).resize((l, h)))
        q = (projeter(V, v) / k).astype(int); q = q[(q >= 0).all(1) & (q[:, 0] < l) & (q[:, 1] < h)]; s = np.zeros((h, l), bool); s[q[:, 1], q[:, 0]] = True
        s = nd.binary_closing(np.pad(s, 4), iterations=3)[4:-4, 4:-4]
        if (s & ~m).sum() < 0.1 * s.sum(): L.append((v, k, m, s))      # une silhouette mal détourée ne compte pas
    if len(L) < 3: return defaut
    vus = {}
    def ecart(retrait, rond):
        if (retrait, rond) not in vus:
            R = paroi(C, y, retrait * demi, rond, 14); t = []
            for v, k, m, s in L:
                im = Image.fromarray(s); d = ImageDraw.Draw(im)
                for r in R: d.polygon((projeter(r, v) / k).ravel().tolist(), fill=1)
                t.append((np.asarray(im) ^ m).sum() / m.sum())
            vus[retrait, rond] = np.mean(np.sort(t)[:max(3, int(0.8 * len(t)))])
        return vus[retrait, rond]
    a, b = min(((r, n) for r in (0, .15, .3, .45, .6) for n in (1, 1.3, 1.7, 2.2)), key=lambda x: ecart(*x))
    if max(vus.values()) - vus[a, b] < 0.01: return defaut      # filmé d'en haut seulement : les photos ne disent rien de la paroi
    a, b = min(((r, n) for r in (a - .07, a, a + .07) for n in (b * .88, b, b * 1.13) if r >= 0 and n >= 1), key=lambda x: ecart(*x))
    print(f'paroi mesurée sur {len(L)} silhouettes : écart {vus[a, b] * 100:.1f} % (de {min(vus.values()) * 100:.1f} à {max(vus.values()) * 100:.1f} %)', flush=True)
    return a * demi, b


def autour_du_bord(vues, C, R, bord, V, F, teintes):
    """Ce que les photos montrent autour du plat. Rend le rapport entre la couleur du dehors de l'assiette et celle de son bord (rouge, vert,
    bleu ; 1 si c'est la même), et la couleur de la table à côté de chaque colonne. R : les tours de la paroi ; bord : la couleur du bord.
    Une paroi blanche paraît grise sur les photos, parce qu'elle est à l'ombre : on ne la grise pas une deuxième fois, la 3D a déjà ses ombres."""
    K = len(C); n = normales(np.gradient(R, axis=0), np.roll(R, -1, 1) - np.roll(R, 1, 1)); n *= np.sign((n * (R - R.mean((0, 1)))).sum()); R, n = R[4:].reshape(-1, 3), n[4:].reshape(-1, 3)
    k = slice(None, None, max(len(F) // 6000, 1)); T = V[F[k]]; clair = teintes[k]; dessus = normales(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); T = T.mean(1)
    q = C + 0.02 * vers_dehors(C); table = np.c_[q[:, 0], np.zeros(K), q[:, 1]]; autres, tables = [], []
    for v in vues:
        if v.get('mask') is None: continue
        im = np.asarray(Image.open(v['image']).convert('RGB')); plein, vide = nd.binary_erosion(v['mask'], iterations=5), ~nd.binary_dilation(v['mask'], iterations=8)
        def lire(P, n, face, zone):
            """Les couleurs de la photo aux points qu'elle voit de face, et lesquels."""
            q = projeter(P, v).round().astype(int); d = v['C'] - P; vus = (n * d).sum(1) > face * np.linalg.norm(d, axis=1)
            vus &= (q >= 0).all(1) & (q[:, 0] < zone.shape[1]) & (q[:, 1] < zone.shape[0]); vus[vus] = zone[q[vus, 1], q[vus, 0]]
            return im[q[vus, 1], q[vus, 0]].astype(np.float32), vus
        c, vus = lire(T, dessus, 0.5, plein)
        if len(c) < 200: continue
        gain = np.median((clair[vus] + 8) / (c + 8), axis=0); c, vus = lire(table, np.array([[0, 1, 0]]), 0.1, vide)      # toutes les photos à la lumière du scan
        x = np.full((K, 3), np.nan); x[vus] = c * gain; tables.append(x); c, vus = lire(R, n, 0.35, plein)
        if v['C'][1] < 0.8 * np.linalg.norm(v['C']) and len(c) > 30: autres.append(c * gain / np.maximum(np.tile(bord, (len(R) // K, 1))[vus], 20))
    table = 0.5 * bord
    if tables:
        x = np.stack(tables); k = ~np.isnan(x[..., 0]).all(0)
        if k.sum() > K / 4: m = np.nanmedian(x[:, k], axis=0); i = np.nonzero(k)[0]; table = lisser(np.stack([np.interp(np.arange(K), i, m[:, c], period=K) for c in range(3)], 1), 2, 6)
    if len(autres) < 2: return np.ones(3), table
    r = np.median(np.concatenate(autres), axis=0) / 0.6; clarte = r.mean(); autre = np.clip(max((0.65 - clarte) / 0.2, (np.abs(r / clarte - 1).max() - 0.15) / 0.1), 0, 1)
    print('dehors du plat : couleur du bord x', r.round(2), 'donc une autre couleur' if autre > 0.5 else 'donc la même', flush=True)
    return 1 + autre * (np.minimum(r, 1.3) - 1), table


# ---- l'assemblage ----
def coudre(a, b, ta, tb):
    """Bande de triangles entre deux tours fermés. a, b : numéros des sommets ; ta, tb : leur place autour du plat, croissante (1 = un tour)."""
    F, i, j = [], 0, 0; ta, tb = np.r_[ta, ta[0] + 1], np.r_[tb, tb[0] + 1]; a, b = np.r_[a, a[0]], np.r_[b, b[0]]
    while i < len(a) - 1 or j < len(b) - 1:
        if j == len(b) - 1 or (i < len(a) - 1 and ta[i + 1] <= tb[j + 1]): F.append([a[i + 1], a[i], b[j]]); i += 1
        else: F.append([a[i], b[j], b[j + 1]]); j += 1
    return np.array(F)


def fermer(V, F, teintes, vues=()):
    """V, F : le scan, sommets soudés ; teintes : la couleur de chaque face (0 à 255) ; vues : les photos du film.
    Rend les sommets du scan, lisière lissée, les faces gardées, et la paroi : V, F, uv (sa place dans l'image : un tour en largeur, du bord au pied
    en hauteur, vers le bas) et image ; avec la lisière (bord) et, à côté d'elle, la couleur du bord et celle de la table.
    Pas de paroi (None) si la surface est déjà fermée."""
    bord = lisiere(F); garde = np.arange(len(F))
    if len(bord) < 60: return V, garde, None
    rabat, faire = rabats(V, F, bord); garde = garde[~rabat]; garde = garde[sans_dents(F[garde])]; F, teintes = F[garde], teintes[garde]; bord = lisiere(F); V = V.copy(); V[:, 1] = np.maximum(V[:, 1], 0)
    if faire: masque, o, _ = vu_de_haut(V, F)
    else:      # le scan touche la table : on suit sa lisière, pas son plus grand contour
        q = V[bord][:, [0, 2]]; o = q.min(0) - 0.05; im = Image.new('1', tuple(int(x) for x in np.ceil((q.max(0) + 0.05 - o) / PAS)))
        ImageDraw.Draw(im).polygon(((q - o) / PAS).ravel().tolist(), fill=1); masque = np.asarray(im)
    C = repartir(contour(masque, o, 0.015 if faire else 0.006), COLONNES); K = COLONNES; P = V[bord][:, [0, 2]]
    if aire(C) * aire(P) < 0: C = C[::-1]      # le même sens que la lisière
    y = lisser(np.median(V[bord, 1][cKDTree(P).query(C, k=min(15, len(bord)))[1]], axis=1), 4, 6)

    # la lisière se pose sur ce contour net ; la surface juste à côté la suit, sans pli
    suite = np.roll(C, -1, 0) - C; t = np.clip(((P[:, None] - C) * suite).sum(2) / (suite ** 2).sum(1), 0, 1)
    k = np.linalg.norm(P[:, None] - C - t[..., None] * suite, axis=2).argmin(1); t = t[np.arange(len(P)), k]; q = C[k] + t[:, None] * suite[k]
    ecart = np.c_[q[:, 0], y[k] + t * (np.roll(y, -1)[k] - y[k]), q[:, 1]] - V[bord]
    ecart *= np.clip((0.009 - np.linalg.norm(ecart, axis=1)) / 0.004, 0, 1)[:, None]      # une encoche profonde reste où elle est : la paroi la comble
    loin, i = cKDTree(V[bord]).query(V, distance_upper_bound=0.008); p = np.isfinite(loin); doux = lisser(ecart, 1.5)
    V[p] += ((1 - loin[p] / 0.008) ** 2)[:, None] * doux[i[p]]; V[bord] += ecart - doux
    tour = np.unwrap((k + t) / K, period=1); tour = np.minimum(np.maximum.accumulate(tour), tour[0] + 1)

    retrait, rond = mesurer(vues, V[np.unique(F)], C, y) if faire else (min(0.004, float(np.median(y)) / 4), 1)
    # la couleur du bord, prise un peu à l'intérieur : tout au bord, le scan a déjà pris celle de la table
    m = V[F].mean(1); loin = cKDTree(V[bord]).query(m)[0]; k = np.nonzero((loin > 0.0015) & (loin < 0.004))[0]
    couleur = lisser(np.median(teintes[k[cKDTree(m[k][:, [0, 2]]).query(C, k=min(30, len(k)))[1]]], axis=1), 4, 10)
    rapport, table = autour_du_bord(vues, C, paroi(C, y, retrait, rond, 28), couleur, V, F, teintes); h = np.linspace(0, 1, 24)[:, None, None]
    image = couleur * (1 + np.clip((h - 0.1) / 0.1, 0, 1) * (rapport - 1)) * (1 - 0.25 * h)      # un peu plus sombre vers la table
    R = paroi(C, y, retrait, rond); N = len(R)
    # la lisière est recopiée dans la paroi, qui a sa propre image ; un point au milieu ferme le dessous
    W = R.reshape(-1, 3); uv = np.c_[np.tile(np.arange(K) / K, N), np.repeat(np.r_[0, .033, .067, np.linspace(.1, 1, N - 3)], K)]; c = C.mean(0)
    W = np.r_[W, V[bord], [[c[0], 0, c[1]]]]; uv = np.r_[uv, np.c_[tour % 1, np.zeros(len(bord))], [[0, 1]]]
    G = np.arange(N * K).reshape(N, K); D = np.roll(G, -1, 1); debut = int(np.ceil(tour[0] * K)); fond = np.full(K, len(W) - 1)
    f = np.r_[coudre(N * K + np.arange(len(bord)), G[0][(debut + np.arange(K)) % K], tour, (debut + np.arange(K)) / K),
              np.c_[D[:-1].ravel(), G[:-1].ravel(), G[1:].ravel()], np.c_[D[:-1].ravel(), G[1:].ravel(), D[1:].ravel()], np.c_[D[-1], G[-1], fond]]
    f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
    # une face à cheval sur le départ du tour prend ses derniers points un tour plus loin
    f_uv = uv[f]; f_uv[-K:, 2, 0] = f_uv[-K:, 0, 0]; cheval = np.ptp(f_uv[:, :, 0], axis=1) > 0.5; f_uv[..., 0] += cheval[:, None] & (f_uv[..., 0] < 0.5)
    s, i, inv = np.unique(np.c_[f.ravel(), (f_uv.reshape(-1, 2) * 1e6).round()], axis=0, return_index=True, return_inverse=True)
    print(f'paroi : bord à {np.median(y) * 100:.1f} cm, pied en retrait de {retrait * 100:.1f} cm, arrondi {rond:.1f}' if faire else f'dessous fermé : lisière à {np.median(y) * 100:.1f} cm', flush=True)
    k = (tour * K).round().astype(int) % K
    return V, garde, dict(V=W[f.ravel()[i]], F=inv.reshape(-1, 3), uv=f_uv.reshape(-1, 2)[i], image=image, bord=V[bord], couleur=couleur[k], table=table[k])
