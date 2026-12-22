"""Garde de quoi refaire les finitions sur une autre machine : positions du téléphone, repères, et le plat coloré par OpenMVS, avant finition."""
import glob, os, sys
import numpy as np, pycolmap
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
W, D = os.environ.get('WORK', '/tmp/plat-work'), sys.argv[1]
if os.path.isdir(W + '/modele'):
    r = pycolmap.Reconstruction(W + '/modele'); C = []
    for i in sorted(r.images.values(), key=lambda i: i.name):
        if i.has_pose: p = i.cam_from_world(); c = r.cameras[i.camera_id]; C.append((i.name, p.rotation.matrix(), p.translation, c.calibration_matrix(), c.width, c.height))
    n, R, t, K, l, h = zip(*C); np.savez_compressed(D + '/cams.npz', nom=n, R=np.array(R), t=np.array(t), K=np.array(K), L=l, H=h, points=np.array([p.xyz for p in r.points3D.values()], np.float32))
if os.path.exists(W + '/couleurs.ply'):
    b = open(W + '/couleurs.ply', 'rb').read(); png = glob.glob(W + '/couleurs*.png')
    for f in png:
        j = os.path.basename(f)[:-4] + '.jpg'; Image.open(f).convert('RGB').save(f'{D}/{j}', quality=93); b = b.replace(os.path.basename(f).encode(), j.encode())
    open(D + '/couleurs.ply', 'wb').write(b)
if os.path.exists(W + '/scene_dense_mesh.ply'):      # la surface de toute la zone, table comprise, avant de découper le plat
    import trimesh
    m = trimesh.load(W + '/scene_dense_mesh.ply', process=False, force='mesh'); np.savez_compressed(D + '/zone.npz', V=np.asarray(m.vertices, np.float32), F=np.asarray(m.faces, np.int32))
print(os.listdir(D))
