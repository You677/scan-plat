"""Vidéo d'un plat -> modèle 3D (GLB) avec couleurs.
Étapes : images de la vidéo -> COLMAP (position du téléphone) -> détourage (rembg)
-> sculpture par silhouettes -> maillage coloré -> GLB.
Usage : python build.py VIDEO SORTIE.glb [taille_cm]
"""
import os, sys, subprocess, glob, shutil
import numpy as np
from PIL import Image
from scipy import ndimage as nd
from scipy.spatial import cKDTree
from skimage import measure
import open3d as o3d, trimesh

video, out_glb = sys.argv[1], sys.argv[2]
taille_cm = float(sys.argv[3]) if len(sys.argv) > 3 and sys.argv[3] else 25.0
W = os.environ.get('WORK', '/tmp/plat-work')
shutil.rmtree(W, ignore_errors=True); os.makedirs(W + '/images'); os.makedirs(W + '/sparse')
env = dict(os.environ, QT_QPA_PLATFORM='offscreen')
def run(*a):
    print('>', ' '.join(a), flush=True)
    r = subprocess.run(a, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors='replace')
    if r.returncode:
        print(r.stdout[-4000:], flush=True); raise subprocess.CalledProcessError(r.returncode, a)

# 1. images (une vidéo, ou un dossier d'images déjà extraites par le téléphone)
if os.path.isdir(video):
    fr = sorted(f for f in os.listdir(video) if f.lower().endswith(('.jpg', '.jpeg', '.png')))
    for i, f in enumerate(fr):
        Image.open(os.path.join(video, f)).convert('RGB').save(W + '/images/f_%04d.jpg' % (i + 1), quality=95)
else:
  dur = float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', video]).strip() or 40)
  fps = min(5, max(1, 110 / dur))
  run('ffmpeg', '-loglevel', 'error', '-i', video, '-vf', f'fps={fps:.3f},scale=\'if(gt(iw,ih),min(1600,iw),-2)\':\'if(gt(iw,ih),-2,min(1600,ih))\'', '-q:v', '2', W + '/images/f_%04d.jpg')
print('images', len(os.listdir(W + '/images')))

# 2. COLMAP
db = W + '/db.db'
run('colmap', 'feature_extractor', '--database_path', db, '--image_path', W + '/images',
    '--ImageReader.single_camera', '1', '--ImageReader.camera_model', 'SIMPLE_RADIAL',
    '--SiftExtraction.use_gpu', '0', '--SiftExtraction.peak_threshold', '0.0015', '--SiftExtraction.edge_threshold', '15',
    '--SiftExtraction.max_num_features', '8000')
run('colmap', 'sequential_matcher', '--database_path', db, '--SiftMatching.use_gpu', '0',
    '--SequentialMatching.overlap', '25', '--SequentialMatching.quadratic_overlap', '1')
run('colmap', 'mapper', '--database_path', db, '--image_path', W + '/images', '--output_path', W + '/sparse',
    '--Mapper.init_min_num_inliers', '30', '--Mapper.abs_pose_min_num_inliers', '15', '--Mapper.init_min_tri_angle', '4')
best = max(glob.glob(W + '/sparse/*'), key=lambda d: os.path.getsize(d + '/images.bin'))
os.makedirs(W + '/txt'); run('colmap', 'model_converter', '--input_path', best, '--output_path', W + '/txt', '--output_type', 'TXT')

def qmat(q):
    w, x, y, z = q
    return np.array([[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)], [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]])
L = [l for l in open(W + '/txt/images.txt') if not l.startswith('#')]
cams = []
for i in range(0, len(L), 2):
    t = L[i].split(); R = qmat(np.array(list(map(float, t[1:5])))); tr = np.array(list(map(float, t[5:8])))
    cams.append(dict(name=t[9], R=R, t=tr, C=-R.T @ tr))
c = [l for l in open(W + '/txt/cameras.txt') if not l.startswith('#')][0].split()
IW, IH = int(c[2]), int(c[3])
K = np.array([[float(c[4]), 0, float(c[5])], [0, float(c[4]), float(c[6])], [0, 0, 1]]); Ki = np.linalg.inv(K)
print('cameras', len(cams), flush=True)
pts = []
for l in open(W + '/txt/points3D.txt'):
    if not l.startswith('#'): pts.append(list(map(float, l.split()[1:4])))
pts = np.array(pts)

# 3. détourage
from rembg import new_session, remove
sess = new_session('u2net')
for cm in cams:
    im = Image.open(W + '/images/' + cm['name']).convert('RGB'); cm['img'] = np.asarray(im)
    m = np.asarray(remove(im, session=sess, only_mask=True)) > 127
    lab, k = nd.label(m)
    if k > 1:  # garder la tache la plus grosse
        m = lab == (np.argmax(nd.sum(m, lab, range(1, k + 1))) + 1)
    cm['mask'] = nd.binary_dilation(nd.binary_fill_holes(m), iterations=2)

# 4. centre de l'objet, table, taille
def solve(rays):
    A = np.zeros((3, 3)); b = np.zeros(3)
    for C, d in rays: P = np.eye(3) - np.outer(d, d); A += P; b += P @ C
    return np.linalg.solve(A, b)
rays = []
for cm in cams:
    if cm['mask'].sum() < 200: continue
    y, x = nd.center_of_mass(cm['mask']); d = cm['R'].T @ (Ki @ [x, y, 1]); rays.append((cm['C'], d / np.linalg.norm(d)))
X0 = solve(rays)
for _ in range(4):
    res = np.array([np.linalg.norm((np.eye(3) - np.outer(d, d)) @ (X0 - C)) for C, d in rays])
    X0 = solve([r for r, e in zip(rays, res) if e <= np.percentile(res, 70)])
sizes = []
for cm in cams:
    ys, xs = np.where(cm['mask'])
    if len(xs) < 200: continue
    depth = (cm['R'] @ X0 + cm['t'])[2]; sizes.append(max(np.ptp(xs), np.ptp(ys)) * depth / K[0, 0])
S = float(np.median(sizes)); print('taille objet (unités)', S, flush=True)
pc = o3d.geometry.PointCloud(o3d.utility.Vector3dVector(pts))
near = pts[np.linalg.norm(pts - X0, axis=1) < 3 * S]
pcn = o3d.geometry.PointCloud(o3d.utility.Vector3dVector(near if len(near) > 50 else pts))
pl, _ = pcn.segment_plane(S * 0.03, 3, 3000); n = np.array(pl[:3]); d0 = pl[3]
Cs = np.array([cm['C'] for cm in cams])
if np.median(Cs @ n + d0) < 0: n, d0 = -n, -d0  # n = vers le haut (côté du téléphone)
base = X0 - (X0 @ n + d0) * n
if (X0 @ n + d0) > S or (X0 @ n + d0) < -S * 0.2:  # table mal trouvée : on part du bas de l'objet
    base = X0 - 0.5 * S * n
up = n; e1 = np.cross(up, [1, 0, 0] if abs(up[0]) < 0.9 else [0, 1, 0]); e1 /= np.linalg.norm(e1); e2 = np.cross(up, e1)

# 5. sculpture
half = 0.8 * S; Hm = 1.1 * S; vs = 2 * half / 150
a = np.arange(-half, half, vs); h = np.arange(vs / 2, Hm, vs)
A_, B_, H_ = np.meshgrid(a, a, h, indexing='ij'); shp = A_.shape
P = (base + A_[..., None] * e1 + B_[..., None] * e2 + H_[..., None] * up).reshape(-1, 3)
inm = np.zeros(len(P), np.int16); vis = np.zeros(len(P), np.int16)
for cm in cams:
    Q = P @ cm['R'].T + cm['t']; u = K[0, 0] * Q[:, 0] / Q[:, 2] + K[0, 2]; v = K[1, 1] * Q[:, 1] / Q[:, 2] + K[1, 2]
    ok = (u >= 0) & (u < IW - 1) & (v >= 0) & (v < IH - 1) & (Q[:, 2] > 0)
    idx = np.where(ok)[0]; vis[idx] += 1; inm[idx[cm['mask'][v[ok].astype(int), u[ok].astype(int)]]] += 1
occ = ((inm / np.maximum(vis, 1) >= 0.85) & (vis >= 10)).reshape(shp)
lab, k = nd.label(occ)
if k == 0: sys.exit('objet introuvable')
occ = lab == (np.argmax(nd.sum(occ, lab, range(1, k + 1))) + 1)
hull = occ.copy()
print('voxels', occ.sum(), 'hauteur', np.where(occ)[2].max() * vs / S, flush=True)

# 5b. Hauteur : une vidéo filmée surtout d'en haut ne dit pas bien la hauteur (la forme
# s'étire vers le haut). On prend l'empreinte près de la table, puis un relief arrondi
# plafonné à HAUT x largeur, sans jamais dépasser ce que la sculpture autorise.
HAUT = float(os.environ.get('HAUT', '0.3'))
k0 = max(1, int(0.08 * S / vs))
foot = nd.binary_fill_holes(occ[:, :, :k0 + 1].any(2))
lab, k = nd.label(foot)
if k > 1: foot = lab == (np.argmax(nd.sum(foot, lab, range(1, k + 1))) + 1)
ys_, xs_ = np.where(foot); larg = max(np.ptp(ys_), np.ptp(xs_)) * vs
hmax = HAUT * larg; dt = nd.distance_transform_edt(foot) * vs
hm = nd.gaussian_filter(hmax * np.sqrt(np.clip(dt / (0.15 * larg), 0, 1)), 1.5) * foot
occ = occ & (h[None, None, :] < hm[..., None])
occ[:, :, 0] |= foot
print('relief : largeur', larg, 'hauteur max', hmax, flush=True)

# 6. maillage + couleurs
vol = nd.gaussian_filter(np.pad(occ.astype(np.float32), 2), 1.0)
v, f, _, _ = measure.marching_cubes(vol, 0.5)
v = (v - 2) * vs; v[:, 0] -= half; v[:, 1] -= half
m = o3d.geometry.TriangleMesh(o3d.utility.Vector3dVector(v), o3d.utility.Vector3iVector(f[:, ::-1].copy()))
m = m.simplify_quadric_decimation(60000); m.remove_unreferenced_vertices(); m.compute_vertex_normals()
lv = np.asarray(m.vertices); ln = np.asarray(m.vertex_normals); faces = np.asarray(m.triangles)
Wp = base + lv[:, :1] * e1 + lv[:, 1:2] * e2 + lv[:, 2:3] * up
Nw = ln[:, :1] * e1 + ln[:, 1:2] * e2 + ln[:, 2:3] * up
acc = np.zeros((len(Wp), 3)); wsum = np.zeros(len(Wp))
for cm in cams:
    Q = Wp @ cm['R'].T + cm['t']; u = K[0, 0] * Q[:, 0] / Q[:, 2] + K[0, 2]; vv = K[1, 1] * Q[:, 1] / Q[:, 2] + K[1, 2]
    vd = cm['C'] - Wp; vd /= np.linalg.norm(vd, axis=1)[:, None]; cs = (vd * Nw).sum(1)
    ok = (u >= 1) & (u < IW - 1) & (vv >= 1) & (vv < IH - 1) & (cs > 0.2)
    ui = u[ok].astype(int); vi = vv[ok].astype(int); ok2 = cm['mask'][vi, ui]
    idx = np.where(ok)[0][ok2]; w = cs[idx] ** 4
    acc[idx] += cm['img'][vi[ok2], ui[ok2]] * w[:, None]; wsum[idx] += w
col = acc / np.maximum(wsum, 1e-9)[:, None]; seen = wsum > 0
if (~seen).any() and seen.any():
    _, j = cKDTree(lv[seen]).query(lv[~seen]); col[~seen] = col[seen][j] * 0.9
# 7. export : Y vers le haut, en mètres
V = np.c_[lv[:, 0], lv[:, 2], -lv[:, 1]]
sc = (taille_cm / 100) / max(np.ptp(V[:, 0]), np.ptp(V[:, 2]))
V = V * sc; V[:, [0, 2]] -= (V[:, [0, 2]].max(0) + V[:, [0, 2]].min(0)) / 2; V[:, 1] -= V[:, 1].min()
# glTF attend des couleurs de sommets « linéaires » : sans cette conversion, les sombres ressortent délavés
cl = np.clip(col / 255, 0, 1); cl = np.where(cl <= 0.04045, cl / 12.92, ((cl + 0.055) / 1.055) ** 2.4)
tm = trimesh.Trimesh(V, faces, vertex_colors=np.c_[cl * 255, np.full(len(col), 255)].round().astype(np.uint8), process=False)
carved = tm

# 8. OpenMVS (si disponible) : vrai relief + vraie texture, découpé avec la silhouette
def openmvs():
    img = os.environ.get('OPENMVS_IMAGE'); binp = os.environ.get('OPENMVS_BIN')
    if not img and not binp: return None
    def mvs(*a):
        if binp: run(*a)
        else: run('docker', 'run', '--rm', '-v', f'{W}:{W}', '-w', W, img, *a)
    run('colmap', 'image_undistorter', '--image_path', W + '/images', '--input_path', best,
        '--output_path', W + '/dense', '--output_type', 'COLMAP', '--max_image_size', '1600')
    run('colmap', 'model_converter', '--input_path', W + '/dense/sparse', '--output_path', W + '/dense/sparse', '--output_type', 'TXT')
    B = (binp.rstrip('/') + '/') if binp else '/usr/local/bin/OpenMVS/'
    mvs(B + 'InterfaceCOLMAP', '-i', W + '/dense', '-o', W + '/scene.mvs', '--image-folder', W + '/dense/images', '-w', W)
    mvs(B + 'DensifyPointCloud', W + '/scene.mvs', '--resolution-level', '1', '--number-views', '6', '-w', W)
    mvs(B + 'ReconstructMesh', W + '/scene_dense.mvs', '-w', W)
    meshf = W + '/scene_dense_mesh.ply'
    print('fichiers', sorted(os.listdir(W)), flush=True)
    mvs(B + 'TextureMesh', W + '/scene_dense.mvs', '--mesh-file', meshf, '--export-type', 'obj',
        '--max-texture-size', '4096', '-o', W + '/scene_texture.mvs', '-w', W)
    np.savez(W + '/crop.npz', hull=hull, base=base, e1=e1, e2=e2, up=up, half=half, vs=vs, S=S, taille=taille_cm)
    objs = glob.glob(W + '/*texture*.obj')
    if not objs: return None
    mm = trimesh.load(objs[0], process=False, force='mesh')
    print('openmvs maillage', len(mm.vertices), len(mm.faces), flush=True)
    # découpe : faces dont le centre est dans la silhouette (un peu élargie) et au-dessus de la table
    big = nd.binary_dilation(hull, iterations=4)
    cen = mm.triangles_center - base
    la, lb, lh = cen @ e1, cen @ e2, cen @ up
    ia = np.floor((la + half) / vs).astype(int); ib = np.floor((lb + half) / vs).astype(int); ih = np.floor(lh / vs).astype(int)
    ok = (ia >= 0) & (ia < big.shape[0]) & (ib >= 0) & (ib < big.shape[1]) & (ih >= 0) & (ih < big.shape[2]) & (lh > 0.015 * S)
    keep = np.zeros(len(cen), bool); keep[ok] = big[ia[ok], ib[ok], ih[ok]]
    if keep.sum() < 500: return None
    mm.update_faces(keep); mm.remove_unreferenced_vertices()
    # garder le plus gros morceau
    # les sommets sont dédoublés par la texture : on calcule les morceaux sur une copie « soudée »
    wm = trimesh.Trimesh(mm.vertices.copy(), mm.faces.copy(), process=False); wm.merge_vertices(merge_tex=True, merge_norm=True)
    cc = trimesh.graph.connected_components(wm.face_adjacency, nodes=np.arange(len(wm.faces)), min_len=1)
    big_cc = max(cc, key=len); km = np.zeros(len(mm.faces), bool); km[big_cc] = True
    mm.update_faces(km); mm.remove_unreferenced_vertices()
    P = mm.vertices - base
    V = np.c_[P @ e1, P @ up, -(P @ e2)]
    sc = (taille_cm / 100) / max(np.ptp(V[:, 0]), np.ptp(V[:, 2]))
    V = V * sc; V[:, [0, 2]] -= (V[:, [0, 2]].max(0) + V[:, [0, 2]].min(0)) / 2; V[:, 1] -= V[:, 1].min()
    mm.vertices = V
    print('openmvs gardé', len(mm.faces), 'faces', flush=True)
    if len(mm.faces) < 5000: return None
    return mm

final = carved
try:
    m2 = openmvs()
    if m2 is not None: final = m2
except Exception as e:
    print('OpenMVS a échoué, on garde la sculpture :', e, flush=True)
final.export(out_glb)
# allègement : moins de triangles et texture 2048 px (s'ouvre vite sur un téléphone)
if final is not carved:
    try:
        run('npx', '--yes', '@gltf-transform/cli@4', 'weld', out_glb, out_glb)
        run('npx', '--yes', '@gltf-transform/cli@4', 'simplify', out_glb, out_glb, '--ratio', '0.25', '--error', '0.0005')
        run('npx', '--yes', '@gltf-transform/cli@4', 'resize', out_glb, out_glb, '--width', '2048', '--height', '2048')
    except Exception as e: print('allègement ignoré :', e, flush=True)
# matières compatibles iPhone/Android, puis fichier spécial iPhone (USDZ)
here = os.path.dirname(os.path.abspath(__file__))
try: run(sys.executable, os.path.join(here, 'base.py'), out_glb)  # dessous net et plat
except Exception as e: print('base ignorée :', e, flush=True)
try: run(sys.executable, os.path.join(here, 'rebake.py'), out_glb)  # texture propre + paroi nette
except Exception as e: print('texture propre ignorée :', e, flush=True)
run(sys.executable, os.path.join(here, 'fixmat.py'), out_glb)
try: run(sys.executable, os.path.join(here, 'usdz.py'), out_glb, out_glb[:-4] + '.usdz')
except Exception as e: print('usdz ignoré :', e, flush=True)
print('ok', out_glb, flush=True)
