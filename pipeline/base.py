"""Base nette sous le plat : les bords déchiquetés du bas (zone mal vue par la caméra)
sont coupés net à une hauteur fixe, puis le plat est reposé sur la table (y = 0) :
un dessous plat et propre, sans étirer la texture.
Travaille directement dans le GLB (positions + normales), sans rien changer d'autre."""
import json, struct, sys
import numpy as np

src = sys.argv[1]
dst = sys.argv[2] if len(sys.argv) > 2 else src
BAS = float(sys.argv[3]) if len(sys.argv) > 3 else 0.25   # part de la hauteur considérée comme « bas déchiqueté »
BORD = 0.55                                                # trous de bord plus bas que ça = bord du bas

b = bytearray(open(src, 'rb').read())
jl = struct.unpack_from('<I', b, 12)[0]
j = json.loads(bytes(b[20:20 + jl]))
bin_off = 20 + jl + 8
TYPES = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}


def vue(ai):
    """Vue modifiable sur les données de l'accesseur (gère les données entrelacées)."""
    a = j['accessors'][ai]; bv = j['bufferViews'][a['bufferView']]
    dt = np.dtype(TYPES[a['componentType']]); n = NC[a['type']]
    off = bin_off + bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    stride = bv.get('byteStride', dt.itemsize * n)
    return np.ndarray((a['count'], n), dt, buffer=b, offset=off, strides=(stride, dt.itemsize))


prims = [p for m in j['meshes'] for p in m['primitives']]
ys = np.concatenate([vue(p['attributes']['POSITION'])[:, 1] for p in prims])
y0, H = float(ys.min()), float(ys.max() - ys.min())
total = 0
for p in prims:
    vpos = vue(p['attributes']['POSITION'])
    pos = vpos.astype(np.float64)
    idx = vue(p['indices']).astype(np.int64).reshape(-1, 3) if 'indices' in p else np.arange(len(pos)).reshape(-1, 3)
    # soudure par position (les coutures de texture dupliquent les sommets)
    _, wid = np.unique(np.round(pos / (H * 1e-4)).astype(np.int64), axis=0, return_inverse=True)
    wid = wid.reshape(-1)
    t = wid[idx]
    e = np.sort(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), axis=1)
    ue, cnt = np.unique(e, axis=0, return_counts=True)
    bordw = np.zeros(wid.max() + 1, bool); bordw[ue[cnt == 1].ravel()] = True
    h = (pos[:, 1] - y0) / H
    pose = (h < BAS) | (bordw[wid] & (h < BORD))
    pos[pose, 1] = y0 + BAS * H
    pos[:, 1] -= BAS * H
    total += int(pose.sum())
    vpos[:] = pos
    a = j['accessors'][p['attributes']['POSITION']]
    a['min'] = pos.min(0).tolist(); a['max'] = pos.max(0).tolist()
    if 'NORMAL' in p['attributes']:  # normales recalculées sur la forme soudée
        nw = np.zeros((wid.max() + 1, 3))
        f = np.cross(pos[idx[:, 1]] - pos[idx[:, 0]], pos[idx[:, 2]] - pos[idx[:, 0]])
        for k in range(3): np.add.at(nw, t[:, k], f)
        n = nw[wid]; n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
        vue(p['attributes']['NORMAL'])[:] = n

js = json.dumps(j, separators=(',', ':')).encode(); js += b' ' * ((4 - len(js) % 4) % 4)
rest = bytes(b[20 + jl:])
out = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + len(rest)) + struct.pack('<II', len(js), 0x4E4F534A) + js + rest
open(dst, 'wb').write(out)
print(f'base nette : {total} sommets posés sur la table', dst)
