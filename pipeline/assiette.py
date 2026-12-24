"""Le dehors de l'assiette. La caméra voit bien le dessus du plat, jusqu'au bord ; la paroi du dehors, lisse et dans l'ombre, échappe au relief.
On garde le scan découpé par bord.py, on pose sa lisière sur le bord exact, et on ajoute la paroi qui manque entre le bord et la table. Sa forme est celle qui remplit le mieux
les silhouettes des photos, et ses couleurs viennent des photos. Quand le scan descend déjà jusqu'à la table (un burger, un verre),
il reste seulement une petite bande à fermer en bas.
Repère : y vers le haut, en mètres, la table à y = 0.
Une vue = une photo du film : M (matrice 3 x 4, du plat vers les pixels), C (place du téléphone), image (chemin), mask (silhouette, si elle est faite)."""
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from scipy.cluster.vq import kmeans2
from scipy.interpolate import CubicSpline
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
from skimage import measure
import open3d as o3d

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


def dessus(V, F, case=PAS, coins=None):
    """Le plat vu d'en haut : pour chaque case, le numéro de la face qu'on voit (-1 : aucune), et le coin (x, z) de l'image.
    coins : les deux coins (x, z) à regarder ; sinon toute la surface, et cinq centimètres autour."""
    P = V[np.unique(F)]; a, b = coins if coins else (P[:, [0, 2]].min(0) - 0.05, P[:, [0, 2]].max(0) + 0.05)
    l, h = np.ceil((b - a) / case).astype(int); x, z = np.meshgrid(a[0] + (np.arange(l) + 0.5) * case, a[1] + (np.arange(h) + 0.5) * case)
    ici = np.stack([x, np.full_like(x, P[:, 1].max() + 0.1), z, 0 * x, 0 * x - 1, 0 * x], -1)
    vues = scene(V, F).cast_rays(o3d.core.Tensor(ici.astype(np.float32)))['primitive_ids'].numpy().astype(int); return np.where(vues < len(F), vues, -1), a


def scene(V, F):
    """La surface, prête à recevoir des rayons."""
    s = o3d.t.geometry.RaycastingScene(); s.add_triangles(o3d.core.Tensor(V.astype(np.float32)), o3d.core.Tensor(F.astype(np.uint32))); return s


def vu_de_haut(V, F):
    """Le masque du plat vu d'en haut, le coin de l'image, et pour chaque face, à combien au-dessus d'elle passe la surface."""
    ids, o = dessus(V, F); m = V[F].mean(1); q = ((m[:, [0, 2]] - o) / PAS).astype(int); la = ids[q[:, 1], q[:, 0]]
    return ids >= 0, o, np.where(la >= 0, m[la, 1] - m[:, 1], 0)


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
    """Les tours de la paroi, du bord à la table. Le premier est caché sous le scan : aucun jour ne peut se voir entre les deux.
    C, y : le contour et sa hauteur ; retrait : de combien le pied rentre sous le bord (mètres) ; rond : 1 pour une paroi droite, 2 pour un bol.
    Rend un tableau (tours, colonnes, 3)."""
    dehors = vers_dehors(C); e = np.minimum(LEVRE, y * 0.2); R = [np.c_[C - 0.0015 * dehors, y - np.minimum(0.001, y * 0.2)]]
    R += [np.c_[C + dehors * (e * np.cos(a))[:, None], y - e + e * np.sin(a)] for a in np.radians([90, 60, 25, -15])]
    # le pied a la forme du bord, en plus petit : le même retrait dans la longueur et dans la largeur du plat
    X, h = R[-1][:, :2], R[-1][:, 2]; S = lisser(C, 6); c = (S.min(0) + S.max(0)) / 2; axes = np.linalg.eigh(np.cov((S - c).T))[1]; p = (S - c) @ axes
    B = c + p * np.maximum(1 - retrait / np.maximum(np.abs(p).max(0), 1e-6), 0.2) @ axes.T
    for a in np.linspace(0, np.pi / 2, etages + 1)[1:]: R.append(np.c_[B + (X - B) * np.cos(a) ** (2 / rond), h * (1 - np.sin(a) ** (2 / rond))])
    return np.stack(R)[..., [0, 2, 1]]


def tours(R):
    """Les faces qui relient les tours de la paroi, deux par case."""
    G = np.arange(R.shape[0] * R.shape[1]).reshape(R.shape[:2]); D = np.roll(G, -1, 1)
    return np.r_[np.c_[D[:-1].ravel(), G[:-1].ravel(), G[1:].ravel()], np.c_[D[:-1].ravel(), G[1:].ravel(), D[1:].ravel()]]


def sous_la_paroi(P, R, pas=0.001):
    """De combien chaque point est plus bas que la paroi (-1 : la paroi ne passe pas là)."""
    W, f = R[1:].reshape(-1, 3), tours(R[1:]); ids, o = dessus(W, f, pas); q = np.clip(((P[:, [0, 2]] - o) / pas).astype(int), 0, np.array(ids.shape[::-1]) - 1); la = ids[q[:, 1], q[:, 0]]
    return np.where(la >= 0, W[f[la], 1].mean(1) - P[:, 1], -1)


def bas(C, y):
    """La petite bande qui ferme le bas d'un plat que le scan montre jusqu'à la table : elle part de l'intérieur du scan, un peu au-dessus de sa lisière."""
    dehors = vers_dehors(C); return np.stack([np.c_[C - d * dehors, h] for d, h in ((0.0015, y + 0.004), (0.0008, y + 0.0005), (0.0012, y / 2), (0.002, 0 * y))])[..., [0, 2, 1]]


def valider(vues, C, y):
    """Écarte les silhouettes qui ne sont pas celle du plat : sans l'assiette, ou avec des couverts."""
    n = vers_dehors(C); dedans, dehors = np.c_[C[:, 0] - .005 * n[:, 0], y, C[:, 1] - .005 * n[:, 1]], np.c_[C[:, 0] + .012 * n[:, 0], 0 * y, C[:, 1] + .012 * n[:, 1]]; bonnes = 0
    for v in vues:
        if v.get('mask') is None: continue
        def part(P):
            q = projeter(P, v).astype(int); k = (q >= 0).all(1) & (q[:, 0] < v['mask'].shape[1]) & (q[:, 1] < v['mask'].shape[0]); return v['mask'][q[k, 1], q[k, 0]].mean() if k.any() else 1
        devant = ((v['C'] - dehors)[:, [0, 2]] * n).sum(1) > 0      # derrière le plat, la table est cachée
        if part(dedans) < 0.95 or part(dehors[devant]) > 0.1: v['mask'] = None
        else: bonnes += 1
    print(f'silhouettes justes : {bonnes}', flush=True)


def mesurer(vues, V, C, y):
    """La forme de la paroi : celle qui, ajoutée au scan (V), remplit le mieux les silhouettes prises d'assez bas pour la voir, sans passer au-dessus
    du fond de l'assiette. Rend (retrait, rond)."""
    demi = np.ptp(C, axis=0).min() / 2; defaut = min(0.3 * demi, 0.8 * float(np.median(y))), 1.3; L = []
    for v in vues:
        if v.get('mask') is None or v['C'][1] > 0.8 * np.linalg.norm(v['C']): continue
        k = max(max(v['mask'].shape) / 360, 1); h, l = (int(x / k) for x in v['mask'].shape); m = np.asarray(Image.fromarray(v['mask']).resize((l, h)))
        q = (projeter(V, v) / k).astype(int); q = q[(q >= 0).all(1) & (q[:, 0] < l) & (q[:, 1] < h)]; s = np.zeros((h, l), bool); s[q[:, 1], q[:, 0]] = True
        s = nd.binary_closing(np.pad(s, 4), iterations=3)[4:-4, 4:-4]
        if (s & ~m).sum() < 0.1 * s.sum(): L.append((v, k, m, s))      # une silhouette mal détourée ne compte pas
    if len(L) < 3: return defaut
    vus = {}; fond = V[::max(len(V) // 8000, 1)]
    def ecart(retrait, rond):
        if (retrait, rond) not in vus:
            R = paroi(C, y, retrait * demi, rond, 14); t = []
            for v, k, m, s in L:
                im = Image.fromarray(s); d = ImageDraw.Draw(im)
                for r in R: d.polygon((projeter(r, v) / k).ravel().tolist(), fill=1)
                t.append((np.asarray(im) ^ m).sum() / m.sum())
            vus[retrait, rond] = np.mean(np.sort(t)[:max(3, int(0.8 * len(t)))]) + 2 * max((sous_la_paroi(fond, R, 0.002) > -0.0005).mean() - 0.01, 0)
        return vus[retrait, rond]
    a, b = min(((r, n) for r in (0, .15, .3, .45, .6) for n in (1, 1.3, 1.7, 2.2)), key=lambda x: ecart(*x))
    if max(vus.values()) - vus[a, b] < 0.01: return defaut      # filmé d'en haut seulement : les photos ne disent rien de la paroi
    a, b = min(((r, n) for r in (a - .07, a, a + .07) for n in (b * .88, b, b * 1.13) if r >= 0 and n >= 1), key=lambda x: ecart(*x))
    print(f'paroi mesurée sur {len(L)} silhouettes : écart {vus[a, b] * 100:.1f} % (de {min(vus.values()) * 100:.1f} à {max(vus.values()) * 100:.1f} %)', flush=True)
    return a * demi, b


def autour_du_bord(vues, C, R, bord, pres, V, F, teintes):
    """Ce que les photos montrent autour du plat. Rend la couleur du dehors de l'assiette, la même tout autour, et la couleur de la table à côté
    de chaque colonne. R : les tours de la paroi ; bord : la couleur du bord à chaque colonne ; pres : les couleurs des faces du bord.
    La sauce touche souvent le bord par endroits : on sépare ses couleurs en deux groupes, et on garde celui qui ressemble au dehors. Une paroi blanche
    paraît grise sur les photos, parce qu'elle est à l'ombre : on ne la grise pas une deuxième fois, la 3D a déjà ses ombres."""
    K = len(C); n = normales(np.gradient(R, axis=0), np.roll(R, -1, 1) - np.roll(R, 1, 1)); n *= np.sign((n * (R - R.mean((0, 1)))).sum()); bas = R[..., 1] < 0.7 * (R[4, :, 1] if len(R) > 6 else 0); R, n = R[bas], n[bas]      # plus bas que le liseré de couleur que beaucoup d'assiettes ont au bord
    k = slice(None, None, max(len(F) // 6000, 1)); T = V[F[k]]; clair = teintes[k]; dessus = normales(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); T = T.mean(1); de_biais = []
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
        x = np.full((K, 3), np.nan); x[vus] = c * gain; tables.append(x)
        for face, L in ((0.35, autres), (0.12, de_biais)):
            c, vus = lire(R, n, face, plein)
            if v['C'][1] < 0.8 * np.linalg.norm(v['C']) and len(c) > 30: L.append(c * gain)
    evasee = len(autres) < 2; autres = de_biais if evasee else autres      # une paroi très évasée ne se voit jamais de face
    table = 0.5 * bord
    if tables:
        x = np.stack(tables); k = ~np.isnan(x[..., 0]).all(0)
        if k.sum() > K / 4: m = np.nanmedian(x[:, k], axis=0); i = np.nonzero(k)[0]; table = lisser(np.stack([np.interp(np.arange(K), i, m[:, c], period=K) for c in range(3)], 1), 2, 6)
    clair = pres.sum(1); deux, groupe = kmeans2(pres.astype(float), pres[[clair.argmin(), clair.argmax()]].astype(float), minit='matrix'); nb = np.bincount(groupe, minlength=2)
    if len(autres) < 2: return np.median(pres[groupe == (1 if nb[1] >= 0.15 * nb.sum() else 0)], axis=0), table      # sans photo du dehors : le plus clair, car un liseré ou une sauce sont plus foncés que l'assiette
    teinte = lambda c: c / np.maximum(c.mean(-1, keepdims=True), 1); vu = np.median(np.concatenate(autres), axis=0) / 0.6
    dehors = np.median(pres[groupe == (np.abs(teinte(deux) - teinte(vu)).max(1) + (nb < 0.15 * nb.sum())).argmin()], axis=0)
    if evasee: vu *= dehors.mean() / vu.mean()      # vue d'aussi loin de face, elle est dans l'ombre : seule sa teinte est sûre
    r = vu / np.maximum(dehors, 20); clarte = r.mean(); autre = np.clip(max((0.65 - clarte) / 0.2, (np.abs(r / clarte - 1).max() - 0.15) / 0.1), 0, 1)
    print('dehors du plat :', vu.round(), 'sur les photos,', dehors.round(), 'au bord, donc', 'une autre couleur' if autre > 0.5 else 'la même', flush=True)
    return dehors * (1 + autre * (np.minimum(r, 1.3) - 1)), table


# ---- l'assemblage ----
def au_dessus(V, F, R):
    """La paroi est le dessous du plat : ce que le scan montre plus bas qu'elle est la table, on le retire, avec les miettes que ça laisse. Mais une face
    qu'on voit d'en haut est bien le fond du plat, un peu trop creux : on la remonte sur la paroi, la retirer ferait un trou.
    Rend les sommets du scan, et les faces à garder."""
    bas = np.nonzero(sous_la_paroi(V, R) > 0.0005)[0]; loin = np.zeros(len(V))
    if len(bas):      # près du bord, une paroi raide et l'intérieur du bol se touchent presque : la vraie distance compte aussi
        proche = scene(R[1:].reshape(-1, 3), tours(R[1:])).compute_closest_points(o3d.core.Tensor(V[bas].astype(np.float32)))['points'].numpy(); d = np.linalg.norm(proche - V[bas], axis=1)
        haut = np.zeros(len(V), bool); haut[F[vu_de_haut(V, F)[2] < 0.0015]] = True; k = haut[bas] & (d < 0.008); loin[bas] = np.where(k, 0, d)
        V = V.copy(); V[bas[k]] = proche[k] + [0, 0.0003, 0]
    garde = (loin[F].max(1) < 0.003) & (loin[F].min(1) < 0.001)
    m = morceaux(F[garde], len(V))[F[garde][:, 0]]; garde[garde] = np.bincount(m)[m] >= 150; return V, garde


def fermer(V, F, teintes, vues, forme):
    """V, F : le scan, sommets soudés ; teintes : la couleur de chaque face (0 à 255) ; vues : les photos du film ; forme : le bord du plat, C et y,
    et faire = faux quand le scan descend déjà jusqu'à la table (voir bord.py).
    Rend les sommets du scan, ses faces à garder, et la paroi : V, F, uv (sa place dans l'image : un tour en largeur, du bord au pied en hauteur, vers le bas) et image ;
    avec les points du bord et, à côté de chacun, la couleur du plat et celle de la table."""
    K = COLONNES; faire = forme['faire']
    if faire:
        n = len(forme['C']); q = np.c_[forme['C'], forme['y']]; q = CubicSpline(np.arange(n + 1), np.r_[q, q[:1]], bc_type='periodic')(np.linspace(0, n, 4 * n, endpoint=False))
        C = repartir(q[:, :2], K); y = q[cKDTree(q[:, :2]).query(C)[1], 2]; valider(vues, C, y); retrait, rond = mesurer(vues, V[np.unique(F)], C, y); R = paroi(C, y, retrait, rond)
        V, garde = au_dessus(V, F, R); F, teintes = F[garde], teintes[garde]
    else:      # le scan touche la table : on suit sa lisière, pas son plus grand contour
        k = lisiere(F); P = V[k][:, [0, 2]]; o = P.min(0) - 0.05; im = Image.new('1', tuple(int(x) for x in np.ceil((P.max(0) + 0.05 - o) / PAS)))
        ImageDraw.Draw(im).polygon(((P - o) / PAS).ravel().tolist(), fill=1); C = repartir(contour(np.asarray(im), o, 0.006), K)
        y = lisser(np.median(V[k, 1][cKDTree(P).query(C, k=min(15, len(k)))[1]], axis=1), 4, 6); R = bas(C, y); garde = np.ones(len(F), bool)
    # la couleur du bord, prise un peu à l'intérieur : tout au bord, le scan a déjà pris celle de la table
    bord = np.c_[C[:, 0], y, C[:, 1]]; m = V[F].mean(1); loin = cKDTree(bord).query(m)[0]; k = np.nonzero((loin > 0.0015) & (loin < 0.005))[0]
    couleur = lisser(np.median(teintes[k[cKDTree(m[k][:, [0, 2]]).query(C, k=min(30, len(k)))[1]]], axis=1), 4, 10)
    # juste sous l'arrondi, la paroi prend la couleur du dehors, la même tout autour : la sauce qui touche le bord ne coule pas dehors
    dehors, table = autour_du_bord(vues, C, paroi(C, y, retrait, rond, 28) if faire else R, couleur, teintes[k], V, F, teintes)
    h = np.linspace(0, 1, 48)[:, None, None]; t = np.clip((h - 0.065) / 0.035, 0, 1); image = (couleur * (1 - t) + dehors * t) * (1 - 0.25 * h)      # un peu plus sombre vers la table
    print(f'paroi : bord à {np.median(y) * 100:.1f} cm, pied en retrait de {retrait * 100:.1f} cm, arrondi {rond:.1f}' if faire else f'dessous fermé : lisière à {np.median(y) * 100:.1f} cm', flush=True)
    # les tours reliés entre eux, et un point au milieu pour fermer le dessous
    N = len(R); c = C.mean(0); W = np.r_[R.reshape(-1, 3), [[c[0], 0, c[1]]]]; haut = np.r_[0, .01, .02, .04, .067, np.linspace(.1, 1, N - 5)] if faire else np.linspace(0, 1, N)
    uv = np.r_[np.c_[np.tile(np.arange(K) / K, N), np.repeat(haut, K)], [[0, 1]]]; G = np.arange(N * K).reshape(N, K); D = np.roll(G, -1, 1)
    f = np.r_[tours(R), np.c_[D[-1], G[-1], np.full(K, N * K)]]
    if aire(C) > 0: f = f[:, ::-1]      # les faces regardent dehors
    # une face à cheval sur le départ du tour prend ses derniers points un tour plus loin ; le point du milieu, lui, est partout
    f_uv = uv[f]; f_uv[-K:, f[-1].argmax(), 0] = f_uv[-K:, 1, 0]; cheval = np.ptp(f_uv[:, :, 0], axis=1) > 0.5; f_uv[..., 0] += cheval[:, None] & (f_uv[..., 0] < 0.5)
    s, i, inv = np.unique(np.c_[f.ravel(), (f_uv.reshape(-1, 2) * 1e6).round()], axis=0, return_index=True, return_inverse=True)
    return V, garde, dict(V=W[f.ravel()[i]], F=inv.reshape(-1, 3), uv=f_uv.reshape(-1, 2)[i], image=image, bord=bord, couleur=couleur, table=table)
