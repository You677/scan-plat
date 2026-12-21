"""Petite version d'un plat, pour qu'il tourne en direct sur la carte : même allure à cette taille,
une douzaine de fois plus légère. On réduit le maillage, on le redéplie (xatlas) et on recopie les
couleurs du modèle d'origine point par point. Le modèle complet n'est pas touché.
Usage : mini.py entree.glb sortie.glb [triangles] [taille_texture]   (VUES=fichier.json pour noter ses mesures)"""
import json, os, sys
import numpy as np
import open3d as o3d, trimesh, xatlas
from PIL import Image, ImageDraw
from scipy import ndimage
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from brillance import texture_gltf

src, dst = sys.argv[1], sys.argv[2]
N = int(sys.argv[3]) if len(sys.argv) > 3 else 30000
S = int(sys.argv[4]) if len(sys.argv) > 4 else 1024

m = trimesh.load(src, force='mesh', process=False)
mt = m.visual.material
tex = mt.baseColorTexture if getattr(mt, 'baseColorTexture', None) is not None else mt.image
tex = np.asarray(tex.convert('RGB')).astype(np.float32); TH, TW = tex.shape[:2]
P, F, UV = np.asarray(m.vertices), np.asarray(m.faces), np.asarray(m.visual.uv, np.float64)

# sommets soudés par position, pour réduire le maillage sans s'arrêter aux coutures de la texture
ech = np.ptp(P, axis=0).max()
_, inv = np.unique(np.round(P / (ech * 1e-5)).astype(np.int64), axis=0, return_inverse=True); inv = inv.reshape(-1)
V = np.zeros((inv.max() + 1, 3)); V[inv] = P; Fw = inv[F]
Fw = Fw[(Fw[:, 0] != Fw[:, 1]) & (Fw[:, 1] != Fw[:, 2]) & (Fw[:, 0] != Fw[:, 2])]
o = o3d.geometry.TriangleMesh(o3d.utility.Vector3dVector(V), o3d.utility.Vector3iVector(Fw))
if len(Fw) > N: o = o.simplify_quadric_decimation(N)
o.remove_unreferenced_vertices(); Vs, Fs = np.asarray(o.vertices), np.asarray(o.triangles)

opts = xatlas.PackOptions(); opts.resolution = S; opts.padding = 3; opts.bilinear = True
atlas = xatlas.Atlas(); atlas.add_mesh(Vs.astype(np.float32), Fs.astype(np.uint32)); atlas.generate(pack_options=opts)
vmap, Fn, uv = atlas[0]; Vn = Vs[vmap]

# quel triangle couvre chaque pixel
pix = uv[Fn] * [S, S]; pix[..., 1] = S - pix[..., 1]
ids = Image.new('I', (S, S), 0); d = ImageDraw.Draw(ids)
for i, t in enumerate(pix): d.polygon([tuple(p) for p in t], fill=i + 1)
ids = np.asarray(ids).astype(np.int64) - 1; ys, xs = np.nonzero(ids >= 0); f = ids[ys, xs]
a, b, c = pix[f, 0], pix[f, 1], pix[f, 2]; v0, v1 = b - a, c - a
den = v0[:, 0] * v1[:, 1] - v1[:, 0] * v0[:, 1]; den[np.abs(den) < 1e-12] = 1e-12

sc = o3d.t.geometry.RaycastingScene(); sc.add_triangles(o3d.core.Tensor(P.astype(np.float32)), o3d.core.Tensor(F.astype(np.uint32)))
som = np.zeros((len(f), 3), np.float32)
for ox, oy in ((.25, .25), (.75, .25), (.25, .75), (.75, .75)):   # 4 points par pixel, puis moyenne
    v2 = np.stack([xs + ox, ys + oy], 1) - a
    l1 = (v2[:, 0] * v1[:, 1] - v1[:, 0] * v2[:, 1]) / den; l2 = (v0[:, 0] * v2[:, 1] - v2[:, 0] * v0[:, 1]) / den
    L = np.clip(np.stack([1 - l1 - l2, l1, l2], 1), 0, 1); L /= L.sum(1, keepdims=True)
    r = sc.compute_closest_points(o3d.core.Tensor((Vn[Fn[f]] * L[:, :, None]).sum(1).astype(np.float32)))
    g = r['primitive_ids'].numpy().astype(np.int64); u = r['primitive_uvs'].numpy()
    q = UV[F[g, 0]] * (1 - u[:, :1] - u[:, 1:]) + UV[F[g, 1]] * u[:, :1] + UV[F[g, 2]] * u[:, 1:]
    X, Y = q[:, 0] * TW - .5, (1 - q[:, 1]) * TH - .5
    som += np.stack([ndimage.map_coordinates(tex[..., k], [Y, X], order=1, mode='nearest') for k in range(3)], 1)
out = np.zeros((S, S, 3), np.float32); out[ys, xs] = som / 4
_, (iy, ix) = ndimage.distance_transform_edt(ids < 0, return_indices=True)
img = Image.fromarray(np.clip(out[iy, ix], 0, 255).astype(np.uint8))

mat = trimesh.visual.material.PBRMaterial(baseColorTexture=img, metallicRoughnessTexture=texture_gltf(img).resize((S // 4, S // 4), Image.LANCZOS), metallicFactor=0.0, roughnessFactor=1.0, doubleSided=True)
trimesh.Trimesh(vertices=Vn, faces=Fn, visual=trimesh.visual.TextureVisuals(uv=uv, material=mat), process=False).export(dst)
# rayon du plat vu de dessus et hauteur (mètres) : la carte s'en sert pour cadrer le plat (lib/plat-vivant.js)
mi, ma = P.min(0), P.max(0); ctr = (mi + ma) / 2
vue = [round(float(np.hypot(P[:, 0] - ctr[0], P[:, 2] - ctr[2]).max()), 4), round(float(ma[1] - mi[1]), 4)]
if os.environ.get('VUES'):
    j = json.load(open(os.environ['VUES'])) if os.path.exists(os.environ['VUES']) else {}
    j[os.path.splitext(os.path.basename(src))[0]] = vue; json.dump(j, open(os.environ['VUES'], 'w'))
print(f'petite version : {len(Fn)} triangles, {len(Vn)} sommets, texture {S}, vue {vue}', dst)
