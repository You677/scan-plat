"""Une texture propre pour le plat, et le dehors de son assiette.
OpenMVS colle des milliers de minuscules morceaux de photos ; sur téléphone ils « bavent » les uns sur les autres (points gris et bleus).
On redéplie le plat en grands morceaux (deplier.py) et on recopie les couleurs dans une nouvelle image, avec des marges remplies.
La paroi que la caméra n'a pas vue vient d'assiette.py : ses couleurs occupent une bande en bas de l'image."""
import numpy as np
import trimesh
from PIL import Image
from scipy import ndimage
from scipy.spatial import cKDTree
from assiette import fermer
from brillance import texture_gltf
from deplier import CASE, deplier

VIDE = 255, 0, 255      # la couleur qu'OpenMVS donne aux faces qu'aucune photo ne montre (voir build.py)
BANDE = 5      # hauteur de la bande de la paroi, en cases de 8 pixels (voir deplier.py)


def lire(image, uv):
    """La couleur de l'image à chaque place (u, v)."""
    x, y = uv[:, 0] * image.shape[1] - 0.5, (1 - uv[:, 1]) * image.shape[0] - 0.5
    return np.stack([ndimage.map_coordinates(image[..., k], [y, x], order=1, mode='nearest') for k in range(3)], 1)


def nettoyer_bord(couleurs, P, paroi):
    """Tout au bord du plat, le scan a pris un peu de la couleur de la table : on y remet celle du bord, juste à côté.
    Un filet peint sur le bord de l'assiette n'est pas un mélange du bord et de la table : il reste."""
    loin, i = cKDTree(paroi['bord']).query(P, distance_upper_bound=0.0045); k = np.nonzero(np.isfinite(loin))[0]
    if not len(k): return
    c, b, t = couleurs[k], paroi['couleur'][i[k]], paroi['table'][i[k]]; p = lambda x, y: (x * y).sum(1); fixe = 0.01 * p(b, b) + 1
    d = (p(b, b) + fixe) * (p(t, t) + fixe) - p(b, t) ** 2; y = (p(c, t) * (p(b, b) + fixe) - p(c, b) * p(b, t)) / d      # c = x fois le bord + y fois la table
    y = np.clip(y, 0, p(c, t) / np.maximum(p(t, t), 1)); x = np.maximum(p(c - y[:, None] * t, b) / np.maximum(p(b, b), 1), 0)
    reste = np.linalg.norm(c - x[:, None] * b - y[:, None] * t, axis=1); w = np.clip((0.0045 - loin[k]) / 0.002, 0, 1) * np.clip((45 - reste) / 20, 0, 1)
    couleurs[k] += w[:, None] * (b - c)


def refaire(m, sortie, vues, forme, S=2048):
    """m : le plat coloré par OpenMVS, en mètres, posé sur la table (y = 0) ; vues, forme : les photos du film et le bord du plat (voir bord.py).
    Écrit le plat fini, avec une image de S x S pixels."""
    tex = m.visual.material; tex = np.asarray((getattr(tex, 'baseColorTexture', None) or tex.image).convert('RGB')).astype(np.float32)
    P, F = np.asarray(m.vertices), np.asarray(m.faces); fuv = np.asarray(m.visual.uv, np.float64)[F]      # la place de chaque coin dans l'ancienne image
    # sommets soudés par position : les coutures de l'ancienne image disparaissent
    _, inv = np.unique(np.round(P / (np.ptp(P, axis=0).max() * 1e-5)).astype(np.int64), axis=0, return_inverse=True); inv = inv.reshape(-1)
    V = np.zeros((inv.max() + 1, 3)); V[inv] = P; F = inv[F]; k = (F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2]); F, fuv = F[k], fuv[k]
    V[:, 1] = np.maximum(V[:, 1], 0); teintes, milieu = lire(tex, fuv.mean(1)), V[F].mean(1)
    # ce qu'aucune photo ne montre (un creux entre deux frites), et les fentes refermées au bord, prennent la couleur des faces d'à côté
    vide = np.abs(teintes - VIDE).max(1) < 40
    if len(forme['fentes']): vide |= cKDTree(forme['fentes']).query(milieu, distance_upper_bound=0.0002)[0] < 0.0002
    connues, autour = teintes[~vide], cKDTree(milieu[~vide]); voisines = lambda P: connues[autour.query(P, k=12)[1]].mean(1)
    if vide.any(): teintes[vide] = voisines(milieu[vide]); print(f'faces sans photo : {vide.sum()}', flush=True)
    V, garde, paroi = fermer(V, F, teintes, vues, forme); F, fuv, vide = F[garde], fuv[garde], vide[garde]

    # 1) la nouvelle image : où va chaque face, et quelle face couvre chaque pixel
    vmap, Fn, place, ids = deplier(V, F, S, BANDE)
    pix = place[Fn]; ys, xs = np.nonzero(ids >= 0); f = ids[ys, xs]
    # 2) chaque pixel, placé dans sa face (coordonnées barycentriques), va chercher sa couleur dans l'ancienne image
    a = pix[f, 0]; v0, v1, v2 = pix[f, 1] - a, pix[f, 2] - a, np.stack([xs + 0.5, ys + 0.5], 1) - a
    den = v0[:, 0] * v1[:, 1] - v1[:, 0] * v0[:, 1]; den[np.abs(den) < 1e-12] = 1e-12
    l1, l2 = (v2[:, 0] * v1[:, 1] - v1[:, 0] * v2[:, 1]) / den, (v0[:, 0] * v2[:, 1] - v2[:, 0] * v0[:, 1]) / den
    L = np.clip(np.stack([1 - l1 - l2, l1, l2], 1), 0.02, 1); L /= L.sum(1, keepdims=True)      # un peu à l'intérieur de la face
    c, ici = lire(tex, (fuv[f] * L[:, :, None]).sum(1)), (V[F[f]] * L[:, :, None]).sum(1); k = vide[f]
    if k.any(): c[k] = voisines(ici[k])
    nettoyer_bord(c, ici, paroi)
    out = np.zeros((S, S, 3), np.float32); out[ys, xs] = c
    # 3) marges : chaque pixel vide prend la couleur du pixel plein le plus proche
    _, (iy, ix) = ndimage.distance_transform_edt(ids < 0, return_indices=True); out = out[iy, ix]
    # 4) points parasites : petits morceaux gris ou bleus pris sur une mauvaise photo (table, reflet). Un pixel froid nettement plus terne
    #    que son voisinage prend la couleur médiane autour de lui ; les grains de couscous, beiges et chauds, sont gardés.
    yf, xf = np.nonzero(out[..., 2] >= out[..., 0] - 8); terne = 0
    sat = lambda x: x.max(-1) - x.min(-1)
    bord = np.pad(out, ((3, 3), (3, 3), (0, 0)), mode='reflect')
    for k in range(0, len(yf), 200000):      # médiane des 7 x 7 pixels autour, pour ces points seulement
        y, x = yf[k:k + 200000], xf[k:k + 200000]
        med, ici = np.median(np.stack([bord[y + i, x + j] for i in range(7) for j in range(7)]), axis=0), out[y, x]
        t = (sat(med) - sat(ici) > 25) & (np.abs(ici - med).sum(-1) > 60); terne += t.sum(); out[y[t], x[t]] = med[t]
    print(f'points parasites corrigés : {terne / S / S * 100:.1f} % des pixels', flush=True)

    V, F, uv = V[vmap], Fn, np.c_[place[:, 0] / S, 1 - place[:, 1] / S]
    # la bande de la paroi fait un tour de plat et un peu plus : les faces à cheval sur le départ y trouvent aussi leur couleur
    h = BANDE * CASE; image = paroi['image']; tour = image.shape[1]; image = np.concatenate([image[:, -1:], image, image[:, :2]], 1).clip(0, 255).astype(np.uint8)
    out[S - h:] = np.asarray(Image.fromarray(image).resize((S, h), Image.BICUBIC))
    u = (paroi['uv'][:, 0] * tour + 1.5) / image.shape[1]; v = 1 - (S - h + 4 + paroi['uv'][:, 1] * (h - 8)) / S
    F = np.r_[F, paroi['F'] + len(V)]; V = np.r_[V, paroi['V']]; uv = np.r_[uv, np.c_[u, v]]
    img = Image.fromarray(out.clip(0, 255).astype(np.uint8))
    mat = trimesh.visual.material.PBRMaterial(baseColorTexture=img, metallicRoughnessTexture=texture_gltf(img), metallicFactor=0.0, roughnessFactor=1.0, doubleSided=True)
    trimesh.Trimesh(vertices=V, faces=F, visual=trimesh.visual.TextureVisuals(uv=uv, material=mat), process=False).export(sortie)
    print(f'texture refaite : {len(F)} faces, {S} x {S}', flush=True)
