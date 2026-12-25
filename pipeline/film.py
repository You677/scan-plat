"""Les photos tirées d'un film (réparties sur tout le tour, la plus nette de chaque intervalle) et la silhouette du plat sur une photo.
Le calcul 3D (build.py) et la reconnaissance (reconnaitre.py) tournent sur deux machines : le même choix des deux côtés permet
de parler de la même photo."""
import os, subprocess, tarfile
import numpy as np, scipy.ndimage as nd
from PIL import Image

PHOTOS, COTE = 72, 1200      # nombre de photos gardées, et leur grand côté en pixels
detoureur = None


def choisir(source, W, combien, cote):
    """Range les photos gardées dans W/images et rend leurs noms, dans l'ordre du film."""
    os.makedirs(W + '/images', exist_ok=True)
    if not os.path.isdir(source):
        dur = float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', source]).strip() or 40)
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', source, '-vf', f"fps={min(5, max(1, 110 / dur)):.3f},scale='if(gt(iw,ih),min(1600,iw),-2)':'if(gt(iw,ih),-2,min(1600,ih))'", '-q:v', '2', W + '/video_%04d.jpg'], check=True)
        dossier, L = W, sorted(f for f in os.listdir(W) if f.startswith('video_'))
    else:
        dossier = source; paquets = sorted(f for f in os.listdir(source) if f.endswith('.tar'))
        if paquets:
            dossier = W + '/film'; os.makedirs(dossier)
            for f in paquets:
                with tarfile.open(os.path.join(source, f)) as t: t.extractall(dossier, filter='data')
        L = sorted(f for f in os.listdir(dossier) if f.lower().endswith(('.jpg', '.jpeg', '.png')))
    def nettete(f):
        im = Image.open(os.path.join(dossier, f)); im.draft('L', (400, 400)); return nd.laplace(np.asarray(im.convert('L'), np.float32)).var()
    if len(L) > combien:
        garde = {max(g, key=nettete) for g in np.array_split(L, combien)}
        L = [f for f in L if f in garde]
    for f in L:
        im = Image.open(os.path.join(dossier, f)).convert('RGB')
        if max(im.size) > cote: im.thumbnail((cote, cote), Image.LANCZOS)
        im.save(f'{W}/images/{os.path.splitext(f)[0]}.jpg', quality=95)
    return [os.path.splitext(f)[0] + '.jpg' for f in L]


def silhouette(im):
    """Ce que le détourage prend pour le plat : la tache la plus grosse."""
    global detoureur
    if detoureur is None:
        import onnxruntime as ort
        detoureur = ort.InferenceSession(os.environ.get('U2NET') or os.path.expanduser('~/.u2net/u2net.onnx'), providers=['CPUExecutionProvider'])
    a = np.asarray(im.resize((320, 320), Image.LANCZOS), np.float32); a /= max(a.max(), 1e-6)
    a = ((a - (.485, .456, .406)) / (.229, .224, .225)).transpose(2, 0, 1)[None].astype(np.float32)
    m = detoureur.run(None, {detoureur.get_inputs()[0].name: a})[0][0, 0]; m = (m - m.min()) / max(np.ptp(m), 1e-6)
    m = np.asarray(Image.fromarray((m * 255).astype(np.uint8), 'L').resize(im.size, Image.LANCZOS)) > 127
    lab, k = nd.label(m)
    return lab == (np.argmax(nd.sum(m, lab, range(1, k + 1))) + 1) if k > 1 else m
