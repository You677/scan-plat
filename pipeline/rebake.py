"""Texture propre : OpenMVS colle des milliers de minuscules morceaux de photos ; sur téléphone ils
« bavent » les uns sur les autres (points gris et bleus). On redéplie le plat en grands morceaux
(xatlas) et on recopie les couleurs dans une nouvelle texture, avec des marges remplies.
Le bord extérieur du plat (mal vu par la caméra, déchiqueté) est remplacé par une paroi nette,
de la couleur du rebord, avec un fond plat.
Usage : rebake.py entree.glb [sortie.glb] [taille_texture]"""
import io, sys
import numpy as np
import trimesh, xatlas
import os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from brillance import texture_gltf
from PIL import Image, ImageDraw
from scipy import ndimage
from scipy.spatial import ConvexHull

src = sys.argv[1]
dst = sys.argv[2] if len(sys.argv) > 2 else src
S = int(sys.argv[3]) if len(sys.argv) > 3 else 2048

m = trimesh.load(src, force='mesh', process=False)
tex = m.visual.material.baseColorTexture if hasattr(m.visual.material, 'baseColorTexture') else m.visual.material.image
tex = np.asarray(tex.convert('RGB')).astype(np.float32)
TH, TW = tex.shape[:2]
uv_old = np.asarray(m.visual.uv, dtype=np.float64)
F = np.asarray(m.faces)
fuv = uv_old[F]                                   # (F,3,2) anciennes coordonnées par coin

# sommets soudés par position (les coutures de l'ancienne texture disparaissent)
P = np.asarray(m.vertices)
scale = np.ptp(P, axis=0).max()
_, inv = np.unique(np.round(P / (scale * 1e-5)).astype(np.int64), axis=0, return_inverse=True)
inv = inv.reshape(-1)
V = np.zeros((inv.max() + 1, 3)); V[inv] = P
Fw = inv[F]
keep = (Fw[:, 0] != Fw[:, 1]) & (Fw[:, 1] != Fw[:, 2]) & (Fw[:, 0] != Fw[:, 2])
Fw, fuv = Fw[keep], fuv[keep]

# --- paroi nette -------------------------------------------------------------------------------
y0, H = V[:, 1].min(), np.ptp(V[:, 1])
h = (V[:, 1] - y0) / H
c2 = V[:, [0, 2]]
hull = c2[ConvexHull(c2).vertices]                        # contour du plat vu d'en haut
ctr = hull.mean(0)
def dist_bord(pts):                                       # distance au contour (approx. polygone convexe)
    d = np.full(len(pts), np.inf)
    for i in range(len(hull)):
        a, b = hull[i], hull[(i + 1) % len(hull)]
        ab = b - a; t = np.clip(((pts - a) @ ab) / (ab @ ab), 0, 1)
        d = np.minimum(d, np.linalg.norm(pts - (a + t[:, None] * ab), axis=1))
    return d
db = dist_bord(c2)
fn = np.cross(V[Fw[:, 1]] - V[Fw[:, 0]], V[Fw[:, 2]] - V[Fw[:, 0]])
fn /= np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-12)
pres = (db[Fw].min(1) < 0.035 * np.ptp(hull, axis=0).max())  # faces collées au bord extérieur
mur = pres & (np.abs(fn[:, 1]) < 0.5)                      # ... et à peu près verticales : l'ancienne paroi
bas = pres & (h[Fw].max(1) < 0.45)                         # le bas près du bord (déchiqueté)
garde = ~(mur | bas)
# couleur du rebord : médiane des couleurs des faces horizontales près du bord, en haut
reb = garde & (db[Fw].min(1) < 0.04 * np.ptp(hull, axis=0).max()) & (fn[:, 1] > 0.5) & (h[Fw].mean(1) > 0.5)
cuv = fuv[reb].mean(1)
cs = np.stack([ndimage.map_coordinates(tex[..., k], [(1 - cuv[:, 1]) * TH - 0.5, cuv[:, 0] * TW - 0.5], order=1, mode='nearest') for k in range(3)], 1) if reb.any() else np.zeros((0, 3))
cs = cs[(cs.max(1) - cs.min(1)) < 45]                     # le rebord (assiette, barquette) est peu coloré
coul_reb = np.median(cs, 0) if len(cs) > 20 else np.array([200, 195, 185.])
coul_mur = coul_reb * 0.85                                 # la paroi est un peu dans l'ombre
Fw, fuv = Fw[garde], fuv[garde]
# hauteur du haut de la paroi : là où s'arrête la géométrie gardée près du bord
pres_v = np.unique(Fw[db[Fw].min(1) < 0.04 * np.ptp(hull, axis=0).max()])
ytop = np.percentile(V[pres_v, 1], 30) if len(pres_v) else y0 + 0.6 * H
# polygone du bord, un peu agrandi en haut et resserré en bas (comme une vraie barquette)
n_ = len(hull)
haut = ctr + (hull - ctr) * 1.01
basp = ctr + (hull - ctr) * 0.94
Vm = np.concatenate([np.c_[haut[:, 0], np.full(n_, ytop), haut[:, 1]], np.c_[basp[:, 0], np.full(n_, y0), basp[:, 1]], [[ctr[0], y0, ctr[1]]]])
Fm = []
for i in range(n_):
    j = (i + 1) % n_
    Fm += [[i, j, n_ + j], [i, n_ + j, n_ + i]]           # paroi
    Fm += [[n_ + i, 2 * n_, n_ + j]]                        # fond
Fm = np.array(Fm) + len(V)
# orientation vers l'extérieur
cen = np.r_[ctr[0], (ytop + y0) / 2, ctr[1]]
Vall = np.concatenate([V, Vm])
nrm = np.cross(Vall[Fm[:, 1]] - Vall[Fm[:, 0]], Vall[Fm[:, 2]] - Vall[Fm[:, 0]])
out_dir = Vall[Fm].mean(1) - cen
inv_ = (nrm * out_dir).sum(1) < 0
Fm[inv_] = Fm[inv_][:, [0, 2, 1]]
V = Vall
print(f'paroi refaite : {(~garde).sum()} faces abîmées retirées, haut de paroi à {(ytop - y0) * 100:.1f} cm')

opts = xatlas.PackOptions(); opts.resolution = S; opts.padding = 4; opts.bilinear = True
used = np.unique(Fw); remap = -np.ones(len(V), np.int64); remap[used] = np.arange(len(used))
atlas = xatlas.Atlas(); atlas.add_mesh(V[used].astype(np.float32), remap[Fw].astype(np.uint32))
atlas.generate(pack_options=opts)
vmap, Fn, uvn = atlas[0]
assert len(Fn) == len(Fw), 'xatlas a changé le nombre de faces'
vmap = used[vmap]

# 1) quelle face couvre chaque pixel de la nouvelle texture
pix = uvn[Fn] * [S, S]; pix[..., 1] = S - pix[..., 1]          # v vers le bas
ids = Image.new('I', (S, S), 0); dr = ImageDraw.Draw(ids)
for i, t in enumerate(pix):
    dr.polygon([tuple(p) for p in t], fill=i + 1)
ids = np.asarray(ids).astype(np.int64) - 1
ys, xs = np.nonzero(ids >= 0); f = ids[ys, xs]
# 2) barycentriques dans le nouveau triangle -> position dans l'ancienne texture
a, b, c = pix[f, 0], pix[f, 1], pix[f, 2]
q = np.stack([xs + 0.5, ys + 0.5], 1)
v0, v1, v2 = b - a, c - a, q - a
den = v0[:, 0] * v1[:, 1] - v1[:, 0] * v0[:, 1]; den[np.abs(den) < 1e-12] = 1e-12
l1 = (v2[:, 0] * v1[:, 1] - v1[:, 0] * v2[:, 1]) / den
l2 = (v0[:, 0] * v2[:, 1] - v2[:, 0] * v0[:, 1]) / den
l0 = 1 - l1 - l2
L = np.clip(np.stack([l0, l1, l2], 1), 0.02, 1); L /= L.sum(1, keepdims=True)  # un peu à l'intérieur
uo = (fuv[f] * L[:, :, None]).sum(1)
ox = uo[:, 0] * TW - 0.5; oy = (1 - uo[:, 1]) * TH - 0.5
col = np.stack([ndimage.map_coordinates(tex[..., k], [oy, ox], order=1, mode='nearest') for k in range(3)], 1)
out = np.zeros((S, S, 3), np.float32); out[ys, xs] = col
# 3) marges : chaque pixel vide prend la couleur du pixel plein le plus proche
vide = ids < 0
if vide.any():
    _, (iy, ix) = ndimage.distance_transform_edt(vide, return_indices=True)
    out = out[iy, ix]
# 4) points parasites : petits morceaux gris/bleus pris sur une mauvaise photo (table, reflet).
#    Un pixel gris/bleuté nettement plus terne que son voisinage prend la couleur médiane du voisinage.
med = np.stack([ndimage.median_filter(out[..., k], size=7) for k in range(3)], -1)
sat = lambda x: x.max(-1) - x.min(-1)
# seulement les points froids (gris, bleutés) : les grains de couscous, beiges et chauds, sont gardés
froid = out[..., 2] >= out[..., 0] - 8
terne = froid & (sat(med) - sat(out) > 25) & (np.abs(out - med).sum(-1) > 60)
out[terne] = med[terne]
print(f'points parasites corrigés : {terne.mean() * 100:.1f} % des pixels')
# case de couleur unie pour la paroi, dans une zone vide de la texture
d_vide = ndimage.distance_transform_edt(vide)
d_vide[:12, :] = d_vide[-12:, :] = d_vide[:, :12] = d_vide[:, -12:] = 0  # pas collé au bord de l'image
py, px = np.unravel_index(np.argmax(d_vide), d_vide.shape)
r = int(max(2, min(8, d_vide[py, px] - 2)))
out[py - r:py + r + 1, px - r:px + r + 1] = coul_mur
uv_mur = np.array([(px + 0.5) / S, 1 - (py + 0.5) / S])
img = Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))

mat = trimesh.visual.material.PBRMaterial(baseColorTexture=img, metallicRoughnessTexture=texture_gltf(img), metallicFactor=0.0, roughnessFactor=1.0, doubleSided=True)
mv_ = np.unique(Fm); mm = -np.ones(len(V), np.int64); mm[mv_] = np.arange(len(mv_)) + len(vmap)
Vout = np.concatenate([V[vmap], V[mv_]]); Fout = np.concatenate([Fn, mm[Fm]])
UVout = np.concatenate([uvn, np.tile(uv_mur, (len(mv_), 1))])
nm = trimesh.Trimesh(vertices=Vout, faces=Fout, visual=trimesh.visual.TextureVisuals(uv=UVout, material=mat), process=False)
nm.export(dst)
print(f'texture refaite : {len(Fn)} faces, {S}x{S}', dst)
