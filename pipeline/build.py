"""Photos (ou vidéo) d'un plat -> modèle 3D (GLB et USDZ), en deux minutes environ sur une machine de GitHub.
Étapes : choix des photos -> position du téléphone (COLMAP) -> détourage -> sculpture par silhouettes
-> relief et couleurs calculés seulement sur le plat (OpenMVS) -> finitions.
Usage : python build.py SOURCE SORTIE.glb [taille_cm]
SOURCE : un dossier de photos (.jpg, ou paquets .tar envoyés par le téléphone) ou une vidéo.
Si aucun relief propre ne sort, le programme s'arrête en erreur : la démo garde alors les photos du plat, sans montrer un modèle raté.
Variables : OPENMVS_BIN (dossier des programmes OpenMVS), WORK (dossier de travail), REGLAGES (JSON qui remplace des réglages),
TOUCHES (commande qui donne les ingrédients touchés sur les photos : [{nom, img, x, y}], x et y de 0 à 1) -> WORK/ingredients.json."""
import glob, json, os, runpy, shlex, shutil, subprocess, sys, tarfile, time
import numpy as np
from PIL import Image
from scipy import ndimage as nd
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
from skimage import measure
from skimage.morphology import convex_hull_image
import open3d as o3d, pycolmap, trimesh

ICI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, ICI)
import bord
from assiette import LEVRE, vers_dehors
from rebake import refaire
# photos : nombre gardé pour retrouver les positions ; relief : parmi elles, celles qui servent au relief et aux couleurs ; cote : grand côté
# en pixels ; points : repères par photo ; paires : photos comparées à chacune ; masques : photos détourées ; vues : photos voisines comparées
# pour le relief ; faces : triangles du modèle. Essayé sur le couscous : davantage de photos et de passes prend 10 minutes pour le même rendu.
N = dict(photos=72, relief=40, cote=1200, points=4000, paires=12, masques=20, vues=4, dense=['--iters', '2', '--geometric-iters', '0'], faces=60000)
N.update(json.loads(os.environ.get('REGLAGES', '{}')))
source, sortie = sys.argv[1], sys.argv[2]
taille_cm = float(sys.argv[3]) if len(sys.argv) > 3 and sys.argv[3] else None      # sans mesure, la taille habituelle d'un plat de cette forme
W = os.environ.get('WORK', '/tmp/plat-work')
pycolmap.logging.minloglevel = 2
debut = chrono = time.time()


def etape(nom):
    """Note le temps passé depuis l'étape précédente."""
    global chrono
    t = time.time(); print(f'[{t - debut:6.1f} s] {nom} : {t - chrono:.1f} s', flush=True); chrono = t


def run(*a):
    # les bibliothèques d'OpenMVS voyagent avec lui (voir .github/workflows/outils.yml)
    env = dict(os.environ, LD_LIBRARY_PATH=os.path.join(os.path.dirname(os.path.dirname(a[0])), 'lib')) if os.path.isabs(a[0]) else None
    r = subprocess.run(a, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors='replace')
    if r.returncode:
        print('>', ' '.join(a), '\n', r.stdout[-4000:], flush=True); raise subprocess.CalledProcessError(r.returncode, a)


# ---- 1. Photos : réparties sur tout le tour, la plus nette de chaque intervalle ----
def choisir_photos():
    if not os.path.isdir(source):
        dur = float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', source]).strip() or 40)
        run('ffmpeg', '-loglevel', 'error', '-i', source, '-vf', f"fps={min(5, max(1, 110 / dur)):.3f},scale='if(gt(iw,ih),min(1600,iw),-2)':'if(gt(iw,ih),-2,min(1600,ih))'", '-q:v', '2', W + '/video_%04d.jpg')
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
    if len(L) > N['photos']:
        garde = {max(g, key=nettete) for g in np.array_split(L, N['photos'])}
        L = [f for f in L if f in garde]
    for f in L:
        im = Image.open(os.path.join(dossier, f)).convert('RGB')
        if max(im.size) > N['cote']: im.thumbnail((N['cote'], N['cote']), Image.LANCZOS)
        im.save(f'{W}/images/{os.path.splitext(f)[0]}.jpg', quality=95)
    return [os.path.splitext(f)[0] + '.jpg' for f in L]


# ---- 2. Position du téléphone pour chaque photo ----
def positions(L, points, voisines, fin=False):
    db = W + '/db.db'
    if os.path.exists(db): os.remove(db)
    ex = pycolmap.FeatureExtractionOptions(); ex.use_gpu = False
    ex.sift.max_num_features = points; ex.sift.peak_threshold = 0.0015; ex.sift.edge_threshold = 15; ex.sift.first_octave = 0
    # les repères suivent la pente : sans ça, un plat vu d'en haut et le même vu de côté n'ont plus rien en commun
    ex.sift.estimate_affine_shape = True; ex.sift.domain_size_pooling = fin
    lecture = pycolmap.ImageReaderOptions(); lecture.camera_model = 'SIMPLE_RADIAL'
    pycolmap.extract_features(db, W + '/images', image_names=L, camera_mode=pycolmap.CameraMode.SINGLE, reader_options=lecture, extraction_options=ex, device=pycolmap.Device.cpu)
    etape('points de repère')
    # Quelles photos se ressemblent ? On compare d'abord les 500 plus gros repères de chacune, puis tout seulement pour ces paires.
    d = pycolmap.Database.open(db); I = sorted(d.read_all_images(), key=lambda i: i.name); D = []
    for i in I:
        k, x = d.read_keypoints(i.image_id), d.read_descriptors(i.image_id)
        x = np.asarray(getattr(x, 'data', x) if not isinstance(x, np.ndarray) else x)
        gros = np.argsort(-np.hypot(k[:, 2], k[:, 3]) if k.shape[1] >= 6 else -k[:, 2])[:500]
        x = x[gros].astype(np.float32); D.append(x / np.maximum(np.linalg.norm(x, axis=1, keepdims=True), 1e-9))
    d.close(); n = len(I); S = np.zeros((n, n), int)
    for a in range(n):
        for b in range(a + 1, n):
            m = D[a] @ D[b].T; r = np.arange(len(m)); j = m.argmax(1); un = m[r, j].copy(); m[r, j] = -1
            S[a, b] = S[b, a] = (np.arccos(np.clip(un, -1, 1)) < .8 * np.arccos(np.clip(m.max(1), -1, 1))).sum()
    P = {(a, a + k) for a in range(n) for k in range(1, 6) if a + k < n}
    for a in range(n): P |= {(min(a, b), max(a, b)) for b in np.argsort(-S[a])[:voisines] if S[a, b] >= 8}
    open(W + '/paires.txt', 'w').write('\n'.join(f'{I[a].name} {I[b].name}' for a, b in sorted(P)))
    ap = pycolmap.FeatureMatchingOptions(); ap.use_gpu = False
    li = pycolmap.ImportedPairingOptions(); li.match_list_path = W + '/paires.txt'
    ge = pycolmap.TwoViewGeometryOptions(); ge.ransac.max_num_trials = 2000
    pycolmap.match_image_pairs(db, matching_options=ap, pairing_options=li, verification_options=ge, device=pycolmap.Device.cpu)
    # deux photos éloignées dans le film doivent avoir la table ou le plat en commun : deux murs qui se ressemblent ne suffisent pas
    d = pycolmap.Database.open(db); rang = {i.image_id: k for k, i in enumerate(I)}; K = {i: d.read_keypoints(i)[:, 1] > 0.38 * d.read_all_cameras()[0].height for i in rang}
    for q, g in zip(*d.read_two_view_geometries()):
        a, b = pycolmap.pair_id_to_image_pair(q); m = np.asarray(g.inlier_matches)
        if len(m) and abs(rang[a] - rang[b]) > 5 and (K[a][m[:, 0]] & K[b][m[:, 1]]).sum() < 12: d.delete_two_view_geometry(a, b); d.delete_matches(a, b)
    d.close()
    etape(f'comparaison de {len(P)} paires')
    o = pycolmap.IncrementalPipelineOptions(); o.mapper.init_min_num_inliers = 30; o.mapper.abs_pose_min_num_inliers = 15; o.mapper.init_min_tri_angle = 4
    shutil.rmtree(W + '/sparse', ignore_errors=True); os.makedirs(W + '/sparse')
    R = pycolmap.incremental_mapping(db, W + '/images', W + '/sparse', o)
    r = max(R.values(), key=lambda x: x.num_reg_images()) if R else None
    if r: ecarter(r)
    etape(f'positions du téléphone ({r.num_reg_images() if r else 0} photos sur {n})')
    return r


def ecarter(rec):
    """Écarte les photos mal placées. Le téléphone avance sans sauter : celles qui sont loin de leurs voisines dans le film sont fausses, si elles n'ont
    presque rien en commun avec les autres. Puis celles dont les repères tombent à côté, ou qui tiennent à trop peu de repères pour être sûres."""
    L = sorted((i for i in rec.images.values() if i.has_pose), key=lambda i: i.name); n = len(L); C = np.array([i.projection_center() for i in L]); D = np.linalg.norm(C[:, None] - C, axis=2)
    pas = np.median(np.diag(D, 1)); loin = np.abs(np.arange(n)[:, None] - np.arange(n)); chaine = connected_components((loin <= 3) & (D < np.minimum(4 * loin, 6) * pas), directed=False)[1]
    vus = [{p.point3D_id for p in i.points2D if p.has_point3D()} for i in L]; repere = lambda c: set().union(*(v for v, k in zip(vus, chaine) if k == c))
    # on part du plus long morceau de film sans saut ; un autre morceau est sûr aussi dès que trois de ses photos voient les mêmes repères que les morceaux sûrs
    surs = {np.bincount(chaine).argmax()}; sures = repere(*surs); liees = lambda: [len(v & sures) >= 0.2 * len(v) for v in vus]
    while neufs := {c for c, nb in enumerate(np.bincount(chaine, liees())) if nb >= 3} - surs:
        surs |= neufs; sures = sures.union(*map(repere, neufs))
    fausses = [i for i, c, liee in zip(L, chaine, liees()) if c not in surs and not liee]
    for tour in range(4):
        if fausses:
            print('photos mal placées, écartées :', ' '.join(i.name for i in fausses), flush=True)
            for i in fausses: rec.deregister_frame(i.frame_id)
            rec.tear_down()
        L = [i for i in rec.images.values() if i.has_pose]; c = pycolmap.BundleAdjustmentConfig()
        for i in L: c.add_image(i.image_id)
        c.fix_gauge(pycolmap.BundleAdjustmentGauge.TWO_CAMS_FROM_WORLD); b = pycolmap.create_default_ceres_bundle_adjuster(pycolmap.BundleAdjustmentOptions(), c, rec)
        if fausses: b.solve()      # les autres photos se replacent sans elles
        o = pycolmap.BACovarianceOptions(); o.params = pycolmap.BACovarianceOptionsParams.POSES; o = pycolmap.estimate_ba_covariance(o, rec, b)
        if o is None: break
        X = {k: p.xyz for k, p in rec.points3D.items()}; milieu = np.median(list(X.values()), axis=0); ecart, flou = np.zeros((2, len(L)))      # en pixels, et en part de la distance au plat
        for k, i in enumerate(L):
            P = [(p.xy, X[p.point3D_id]) for p in i.points2D if p.has_point3D()]; x, Y = (np.array(q) for q in zip(*P)); p = i.cam_from_world(); q = o.get_cam_cov_from_world(i.image_id)
            ecart[k] = np.median(np.linalg.norm(rec.cameras[i.camera_id].img_from_cam(Y @ p.rotation.matrix().T + p.translation) - x, axis=1))
            if q is not None: flou[k] = np.sqrt(np.trace(np.asarray(q)[3:, 3:])) / np.linalg.norm(i.projection_center() - milieu)
        douteuse = (ecart > 2 * np.median(ecart)) | (flou > max(2.5 * np.median(flou), 0.015)); fausses = [i for i, k in zip(L, douteuse) if k]
        if not fausses or len(L) - len(fausses) < 0.6 * n: break


def cameras(rec):
    """Rotation, translation et centre de chaque photo, plus la focale (sans la déformation de l'objectif)."""
    C = []
    for i in rec.images.values():
        if not i.has_pose: continue
        p = i.cam_from_world(); c = rec.cameras[i.camera_id]; R, t = p.rotation.matrix(), p.translation
        K = c.calibration_matrix(); C.append(dict(name=i.name, R=R, t=t, C=-R.T @ t, K=K, L=c.width, H=c.height, camera=c))
    return sorted(C, key=lambda c: c['name'])


# ---- 3. Détourage : quelques photos suffisent pour sculpter la silhouette ----
detoureur = None


def espacer(L, combien):
    """Autant d'éléments de la liste, bien répartis."""
    return [L[k] for k in np.unique(np.linspace(0, len(L) - 1, min(combien, len(L))).round().astype(int))] if L else []


def detourer(choisies):
    global detoureur
    if detoureur is None:
        import onnxruntime as ort
        detoureur = ort.InferenceSession(os.environ.get('U2NET') or os.path.expanduser('~/.u2net/u2net.onnx'), providers=['CPUExecutionProvider'])
    s, entree = detoureur, detoureur.get_inputs()[0].name
    for c in choisies:
        im = Image.open(W + '/images/' + c['name']).convert('RGB'); a = np.asarray(im.resize((320, 320), Image.LANCZOS), np.float32); a /= max(a.max(), 1e-6)
        a = ((a - (.485, .456, .406)) / (.229, .224, .225)).transpose(2, 0, 1)[None].astype(np.float32)
        m = s.run(None, {entree: a})[0][0, 0]; m = (m - m.min()) / max(np.ptp(m), 1e-6)
        m = np.asarray(Image.fromarray((m * 255).astype(np.uint8), 'L').resize(im.size, Image.LANCZOS)) > 127
        lab, k = nd.label(m)
        if k > 1: m = lab == (np.argmax(nd.sum(m, lab, range(1, k + 1))) + 1)   # la tache la plus grosse
        c['mask'] = nd.binary_dilation(nd.binary_fill_holes(m), iterations=2)


# ---- 4. Centre du plat, table, puis sculpture : ce qui est dans presque toutes les silhouettes ----
def projeter(P, c):
    Q = P @ c['R'].T + c['t']; z = np.where(np.abs(Q[:, 2]) < 1e-9, 1e-9, Q[:, 2])
    return c['K'][0, 0] * Q[:, 0] / z + c['K'][0, 2], c['K'][1, 1] * Q[:, 1] / z + c['K'][1, 2], Q[:, 2]


def dedans(P, cams, part=0):
    """Pour chaque point : la part des silhouettes qui le contiennent, et le nombre de photos où il se voit.
    `part` : on arrête de compter (0) dès qu'un point ne peut plus atteindre cette part-là."""
    vues = [c for c in cams if 'mask' in c and c['mask'].sum() >= 200]; oui, vu, k = np.zeros(len(P)), np.zeros(len(P)), np.arange(len(P))
    for c in vues:
        u, v, z = projeter(P[k], c); i = np.where((u >= 0) & (u < c['L'] - 1) & (v >= 0) & (v < c['H'] - 1) & (z > 0))[0]
        vu[k[i]] += 1; oui[k[i]] += c['mask'][v[i].astype(int), u[i].astype(int)]
        if part: k = k[vu[k] - oui[k] <= (1 - part) * len(vues)]
    if part: reste = np.zeros(len(P), bool); reste[k] = True; oui *= reste
    return oui / np.maximum(vu, 1), vu


def centrer(cams):
    """Le centre du plat, là où se croisent les regards vers le milieu de chaque silhouette, et sa taille."""
    vues = [c for c in cams if 'mask' in c and c['mask'].sum() >= 200]; rayons = []
    for c in vues:
        y, x = nd.center_of_mass(c['mask']); d = c['R'].T @ (np.linalg.inv(c['K']) @ [x, y, 1]); rayons.append((c['C'], d / np.linalg.norm(d)))
    def croiser(L):
        A = np.zeros((3, 3)); b = np.zeros(3)
        for C, d in L: P = np.eye(3) - np.outer(d, d); A += P; b += P @ C
        return np.linalg.solve(A, b)
    X0 = croiser(rayons)
    for _ in range(4):
        e = np.array([np.linalg.norm((np.eye(3) - np.outer(d, d)) @ (X0 - C)) for C, d in rayons])
        X0 = croiser([r for r, x in zip(rayons, e) if x <= np.percentile(e, 70)])
    return X0, float(np.median([max(np.ptp(np.where(c['mask'])[1]), np.ptp(np.where(c['mask'])[0])) * (c['R'] @ X0 + c['t'])[2] / c['K'][0, 0] for c in vues]))


def verticale(cams, X0):
    """Vers le haut : on tient le téléphone droit en tournant autour du plat. Rend aussi si le tour est assez large pour s'y fier."""
    C, X = (np.array([c[k] if k == 'C' else c['R'][0] for c in cams]) for k in 'CR'); k = np.ones(len(X), bool)
    for _ in range(4): _, w, v = np.linalg.svd(X[k], full_matrices=False); n = v[2]; x = np.abs(X @ n); k = x <= np.percentile(x, 75)      # sans les photos les plus penchées
    return n * np.sign(np.median((C - X0) @ n)), w[1] >= 0.25 * w[0]


def cadrer(cams, pts, combien):
    """Détoure des photos bien réparties, puis cherche le plat entier : son centre X0 et sa taille S. Une photo prise de tout près montre un bout du plat, et le
    détourage n'y garde parfois qu'un piment : aucune silhouette n'est sûre à elle seule. Mises à plat, à la bonne hauteur, celles qui montrent le plat
    entier se superposent. On les fait voter, puis on oublie celles qui contredisent le vote et on en détoure d'autres à leur place.
    La bonne hauteur est près de celle des repères du plat (pts), que presque toutes les silhouettes contiennent.
    Chaque photo garde `part`, la part du plat qu'elle montre."""
    for tour in range(3):
        detourer(espacer([c for c in cams if 'essayee' not in c and c.get('part', 1) > 0.4], combien - sum('mask' in c for c in cams)))
        for c in cams:
            if 'mask' in c: c['essayee'] = True
        if not tour:
            X0, S = centrer(cams); n, large = verticale(cams, X0)
            if not large: break      # filmé d'un seul côté
        part, vu = dedans(pts, cams); k = (part > 0.7) & (vu >= 0.5 * sum('mask' in c for c in cams)); milieu = np.median(pts[k], axis=0) if k.sum() > 100 else X0
        f = np.cross(n, cams[0]['R'][0]); f /= np.linalg.norm(f); g = np.cross(f, n); a = ((np.arange(150) + 0.5) / 75 - 1) * 2.5 * S; A, B = np.meshgrid(a, a, indexing='ij'); plan = milieu + A[..., None] * f + B[..., None] * g
        mieux = None
        for h in np.arange(-0.3, 0.21, 0.025) * S:
            part, vu = dedans((plan + h * n).reshape(-1, 3), cams); vote = np.where(vu >= 0.4 * sum('mask' in c for c in cams), part, 0).reshape(A.shape); lab, k = nd.label(vote > 0.4)
            if not k: continue
            plat = nd.binary_fill_holes(lab == 1 + np.argmax(nd.sum(vote, lab, range(1, k + 1))))
            if plat[[0, -1]].any() or plat[:, [0, -1]].any(): continue      # une silhouette couchée jusqu'au loin : bien trop bas
            flou = ((vote > 0.2) & (vote < 0.6)).sum() / 75 / np.sqrt(plat.sum())      # à la bonne hauteur, le bord du vote est net
            if mieux is None or flou < mieux[0]: mieux = flou, h, plat
        if mieux is None: break
        flou, h, plat = mieux; i = np.argwhere(plat); q = np.c_[a[i[:, 0]], a[i[:, 1]]]; t = np.radians(np.arange(0, 180, 10)); etendue = np.ptp(q @ np.array([np.cos(t), np.sin(t)]), axis=0)
        X1, S1 = milieu + h * n + np.array([f, g]).T @ ((q.min(0) + q.max(0)) / 2), float(np.median(etendue)); P = plan[plat] + h * n; faux = []
        for c in cams:
            u, v, z = projeter(P, c); k = (u >= 0) & (u < c['L'] - 1) & (v >= 0) & (v < c['H'] - 1) & (z > 0); c['part'] = k.mean()
            if 'mask' not in c: continue
            ici = np.zeros((c['H'] // 8 + 1, c['L'] // 8 + 1), bool)      # où la photo peut montrer le plat : ce qui dépasse au-dessus, et le dehors d'un bol
            for e in (-0.45, -0.3, -0.15, 0, 0.25, 0.5): x, y, z2 = projeter(P + e * S1 * n, c); j = (x >= 0) & (x < c['L']) & (y >= 0) & (y < c['H']) & (z2 > 0); ici[(y[j] / 8).astype(int), (x[j] / 8).astype(int)] = True
            ici = nd.binary_dilation(ici, iterations=4); m = c['mask'][::8, ::8]; plein = c['mask'][v[k].astype(int), u[k].astype(int)].mean() if k.any() else 0
            if c['part'] < 0.4 or plein < 0.75 or (m & ~ici[:m.shape[0], :m.shape[1]]).sum() > 0.2 * m.sum(): faux.append(c)
        if len(faux) > sum('mask' in c for c in cams) - 5:      # le vote ne convainc personne (une tasse vue sans sa soucoupe) : on garde tout
            for c in cams: c['part'] = 1
            break
        X0, S = X1, S1
        for c in faux: del c['mask']
        print(f"cadrage : taille {S:.3f}, flou {flou:.3f}, {len(faux)} silhouettes fausses, {sum('mask' in c for c in cams)} gardées", flush=True)
        if not faux: break
    return X0, S


def trouver_table(cams, pts, X0, S):
    """Le plan de la table : n (vers le haut) et d, avec x . n + d = 0. La verticale vient du téléphone.
    La hauteur vient des repères vus à côté du plat, car une pizza a souvent plus de repères que la table qui la porte."""
    C = np.array([c['C'] for c in cams]); n, large = verticale(cams, X0); part, vu = dedans(pts, cams); autour = (part < 0.4) & (vu >= 4) & (np.linalg.norm(pts - X0, axis=1) < 3 * S)
    if not large and autour.sum() > 50:      # filmé d'un seul côté : la verticale vient alors des repères eux-mêmes
        n = np.array(o3d.geometry.PointCloud(o3d.utility.Vector3dVector(pts[autour])).segment_plane(S * 0.03, 3, 3000)[0][:3])
    droit = n = n * np.sign(np.median((C - X0) @ n)); h = (pts - X0) @ n / S; loin = np.linalg.norm(pts - X0 - h[:, None] * S * n, axis=1) / S
    k = autour & (loin < 1) & (h > -1.1) & (h < 0.25)      # tout près du plat, il n'y a guère que la table
    if k.sum() < 40: k = autour & (loin < 2.2) & (h > -1.1) & (h < 0.25)
    P, poids = pts[k], 1 / (1 + loin[k] ** 2)
    if len(P) < 12: return n, 0.1 * S - X0 @ n
    # une table unie a peu de repères, et les objets posés autour en ont beaucoup : la table est le plus bas des plans bien marqués, car rien ne se voit dessous
    H, b = np.histogram(h[k], bins=270, range=(-1.1, 0.25), weights=poids); H = nd.gaussian_filter1d(H, 3); pics = np.nonzero((H >= nd.maximum_filter1d(H, 9)) & (H > 0.45 * H.max()))[0]; d = -(X0 @ n) - (b[pics[0]] + 0.0025) * S
    for tol in (.06, .04, .025, .015, .01, .01):
        i = np.abs(P @ n + d) < tol * S
        if i.sum() < 12: break
        c = np.average(P[i], axis=0, weights=poids[i]); q = np.linalg.svd((P[i] - c) * np.sqrt(poids[i])[:, None], full_matrices=False)[2][2]; q *= np.sign(q @ droit)
        n = q if q @ droit > np.cos(np.radians(10)) and i.sum() > 150 else droit; d = -(n @ c)      # trop peu de repères : la pente du téléphone est plus sûre
    print(f'table : {i.sum()} repères, à {np.degrees(np.arccos(min(n @ droit, 1))):.1f}° de la verticale du téléphone', flush=True)
    return n, d


def emprise(cams, base, e1, e2, n, S, N=200, portee=1.6):
    """Le plat vu d'en haut, assiette comprise : les silhouettes, plus tout ce qui n'a pas les couleurs de la table autour. Il faut les deux :
    le détourage oublie souvent une assiette blanche, et rien ne la distingue d'une nappe blanche. Rend la carte (N x N) et la taille d'une case."""
    a = ((np.arange(N) + 0.5) / N * 2 - 1) * portee * S; A, B = np.meshgrid(a, a, indexing='ij'); r = np.hypot(A, B) / S; pas = 2 * portee / N
    P = (base + A[..., None] * e1 + B[..., None] * e2).reshape(-1, 3); part = np.max([dedans(P + h * S * n, cams)[0] for h in (.02, .06, .1)], 0).reshape(N, N); C = []
    for c in cams[::max(len(cams) // 24, 1)]:
        im = Image.open(W + '/images/' + c['name']).convert('RGB'); im = np.asarray(im.resize((c['L'] // 2, c['H'] // 2), Image.BILINEAR)); u, v, z = projeter(P, c)
        k = (u >= 0) & (v >= 0) & (u < c['L'] - 2) & (v < c['H'] - 2) & (z > 0); x = np.full(len(P), -1); q = im[(v[k] / 2).astype(int), (u[k] / 2).astype(int)] // 8
        x[k] = q @ [1024, 32, 1]; C.append(x)
    C = np.stack(C); vu = (C >= 0).sum(0).reshape(N, N); table = (part < 0.25) & (r > 0.8) & (vu >= 6)
    if table.sum() < 1500: table = (part < 0.25) & (r > 0.55) & (vu >= 4)
    x = C[:, table.ravel()]; H = nd.gaussian_filter(np.bincount(x[x >= 0], minlength=32768).reshape(32, 32, 32).astype(float), 1.2).ravel(); rare = -np.log(H / H.sum() + 1e-7)
    x = np.where(C >= 0, rare[C], np.nan); x[:, (C >= 0).sum(0) == 0] = 0; x = nd.gaussian_filter(np.nanmedian(x, 0).reshape(N, N), 2)
    m = np.median(x[table]); autre = (x - m) / max(1.48 * np.median(np.abs(x[table] - m)), 0.25) > 4
    # ce qui est plus étroit que quatre centimètres (couverts, bord d'une serviette) ne fait pas partie du plat
    rond = lambda m, r: nd.distance_transform_edt(m) * pas > r
    plat = ~rond(~rond((autre | (part >= 0.5)) & (vu >= len(C) / 2), 0.08), 0.08); lab, k = nd.label(plat)
    if not k: return part >= 0.5, pas
    return nd.binary_fill_holes(lab == 1 + np.argmax(nd.sum((part >= 0.5) & (r < 0.6), lab, range(1, k + 1)))), pas


def sculpter(cams, pts, X0, S):
    n, d = trouver_table(cams, pts, X0, S); base = X0 - (X0 @ n + d) * n; vues = [c for c in cams if 'mask' in c and c['mask'].sum() >= 200]
    # le devant du plat est le côté d'où part le tour
    f = cams[0]['C'] - X0; f -= (f @ n) * n; f /= np.linalg.norm(f); e2 = -f; e1 = np.cross(e2, n); plat, pas = emprise(cams, base, e1, e2, n, S)
    sol = nd.distance_transform_edt(~convex_hull_image(plat)) * pas < 0.1      # le plat et ses alentours
    half, vs = max(0.8, np.abs((np.argwhere(sol) + 0.5) * pas - 1.6).max() + 0.02) * S, 1.6 * S / 150
    a, h = np.arange(-half, half, vs), np.arange(vs / 2, 1.1 * S, vs); i = np.clip(((a / S + 1.6) / pas).astype(int), 0, len(plat) - 1); plat, sol = (x[np.ix_(i, i)] for x in (plat, sol))
    A, B = np.nonzero(sol); part, vu = dedans((base + a[A][:, None] * e1 + a[B][:, None] * e2 + h[:, None, None] * n).reshape(-1, 3), cams, 0.85)
    plein = np.zeros((*sol.shape, len(h)), bool); plein[A, B] = ((part >= 0.85) & (vu >= min(10, len(vues) // 3))).reshape(len(h), -1).T
    lab, k = nd.label(plein)
    if not k: sys.exit('objet introuvable')
    plein = lab == (np.argmax(nd.sum(plein, lab, range(1, k + 1))) + 1)
    print('taille du plat', round(S, 3), 'cubes', int(plein.sum()), 'hauteur', round(np.where(plein)[2].max() * vs / S, 3), 'emprise', (np.ptp(np.argwhere(plat), 0) * vs / S).round(2), flush=True)
    return dict(plein=plein, plat=plat, sol=sol, base=base, e1=e1, e2=e2, haut=n, half=half, vs=vs, S=S)


def vers_photos(V, G):
    """L'inverse de vers_glb."""
    return G['base'] + (V + G['ref'][1]) / G['ref'][0] @ np.array([G['e1'], G['haut'], -G['e2']])


def vers_glb(P, G):
    """Repère des photos -> repère du modèle : Y vers le haut, en mètres, la table à y = 0. G['ref'] : l'échelle, et le milieu du plat."""
    Q = P - G['base']; return np.c_[Q @ G['e1'], Q @ G['haut'], -(Q @ G['e2'])] * G['ref'][0] - G['ref'][1]


# ---- 5. Relief et couleurs, seulement sur le plat : la pièce et la table coûtaient les trois quarts du temps ----
def repartir(cams, G, combien):
    """Des photos prises de tous les côtés et à toutes les hauteurs : chacune est la plus éloignée de celles déjà gardées."""
    D = np.array([c['C'] - G['base'] for c in cams]); D /= np.linalg.norm(D, axis=1, keepdims=True)
    garde = [0]; loin = np.linalg.norm(D - D[0], axis=1)
    while len(garde) < min(combien, len(cams)):
        garde.append(int(loin.argmax())); loin = np.minimum(loin, np.linalg.norm(D - D[garde[-1]], axis=1))
    return {cams[i]['name'] for i in garde}


def taille_habituelle(largeur, bord, haut):
    """La largeur (cm) d'un plat d'après sa forme, car un film ordinaire ne dit pas l'échelle : une assiette fait 27 cm, un bol 17, une tasse 9, ou 15 avec sa
    soucoupe. largeur, hauteur du bord et du plat entier : dans la même unité."""
    return 15.0 if bord < 0.25 * largeur and haut > 0.75 * largeur else float(np.interp(bord / largeur, (0.25, 0.45, 0.9), (27, 17, 9)))


def detacher(m, cams, G):
    """Le plat seul, séparé de la table et de tout ce qui l'entoure, et son bord (voir bord.py). G prend la hauteur et la pente exactes de la table,
    et dans G['ref'] la vraie taille du plat : son bord mesure taille_cm, ou la taille habituelle. None si rien ne dépasse de la table."""
    F = np.asarray(m.faces); haut = np.where(G['plein'])[2].max() * G['vs']; taille = (taille_cm or taille_habituelle(G['S'], 0, haut)) / 100
    c = bord.lisser(max(measure.find_contours(np.pad(G['plein'].any(2), 1).astype(float), 0.5), key=len)[:-1], 2) - 1; ombre = G['base'] + (c * G['vs'] - G['half']) @ np.array([G['e1'], G['e2']])
    G['ref'] = taille / G['S'], np.zeros(3); V = vers_glb(m.vertices, G); bien = bord.bien_vues(V, F); a, b, c = bord.aplanir(V, F, bien)
    n = G['haut'] - a * G['e1'] + b * G['e2']; G['base'] = G['base'] + c / G['ref'][0] * G['haut']; G['haut'] = n / np.linalg.norm(n)
    e = np.cross(G['e2'], G['haut']); G['e1'] = e / np.linalg.norm(e); G['e2'] = np.cross(G['haut'], G['e1']); V = vers_glb(m.vertices, G)
    vues = photos(cams, G); r = bord.chercher(V, F, vues, bien, taille, vers_glb(ombre, G)[:, [0, 2]])
    if r is None: return None, None
    C, y, note = r; l = bord.longueur(C); taille = (taille_cm or taille_habituelle(l, np.median(y), haut * G['ref'][0])) / 100; k = taille / l; o = (C.min(0) + C.max(0)) / 2 * k; C, y = C * k - o, y * k; G['ref'] = k * G['ref'][0], np.array([o[0], 0, o[1]]); V = vers_glb(m.vertices, G)
    print(f'largeur : {taille * 100:.0f} cm', '' if taille_cm else '(taille habituelle)', flush=True)
    vues = [dict(v, **x) for v, x in zip(vues, photos(cams, G))]      # chercher y a noté où l'on voit la table
    print(f'bord du plat : à {np.median(y) * 100:.1f} cm de la table, netteté {note:.2f}', flush=True)
    marges = bord.marges(note); garde, faire = bord.garder(V, F, bien, C, y, vues, *marges)
    # allégé avant les couleurs, puis complété jusqu'au bord exact
    s = o3d.geometry.TriangleMesh(o3d.utility.Vector3dVector(V), o3d.utility.Vector3iVector(F[garde])); s.remove_unreferenced_vertices()
    if len(garde) > N['faces']: s = s.simplify_quadric_decimation(N['faces'], boundary_weight=3.0)
    V, F, tour = np.asarray(s.vertices), np.asarray(s.triangles), None
    if faire: F = bord.ebarber(V, F, C, y, *marges); C = C - LEVRE * vers_dehors(C); V, F, tour = bord.completer(V, F, C, y)
    F, neuves = bord.boucher(V, F, tour); m = V[neuves].mean(1)      # les fentes refermées tout près du bord : une photo y montrerait le dehors de l'assiette
    return trimesh.Trimesh(V, F, process=False), dict(C=C, y=y, faire=faire, fentes=m[np.abs(bord.vers_dedans(m, C, y)[0]) < 0.012] if faire and len(m) else np.zeros((0, 3)))


def openmvs(programme, *a): run(os.path.join(os.environ['OPENMVS_BIN'], programme), *a, '-w', W)


def preparer(cams, G):
    """Les photos choisies pour le relief, chacune avec la zone du plat, au format d'OpenMVS."""
    garde = repartir(cams, G, N['relief']); plat = pycolmap.Reconstruction(W + '/modele')
    for i in list(plat.images.values()):
        if i.has_pose and i.name not in garde: plat.deregister_frame(i.frame_id)
    os.makedirs(W + '/choisies'); plat.write(W + '/choisies')
    ordre = W + '/dense'; o = pycolmap.UndistortCameraOptions(); o.max_image_size = N['cote']
    pycolmap.undistort_images(ordre, W + '/choisies', W + '/images', image_names=sorted(garde), output_type='COLMAP', undistort_options=o)
    plat = pycolmap.Reconstruction(ordre + '/sparse'); plat.write_text(ordre + '/sparse')
    # zone utile de chaque photo : la silhouette sculptée, et l'assiette avec un peu de table autour
    gros = nd.binary_dilation(G['plein'], iterations=5); gros[:, :, :int(0.1 * G['S'] / G['vs'])] |= G['sol'][..., None]
    ia, ib, ih = np.where(gros & ~nd.binary_erosion(gros, iterations=2))
    P = G['base'] + (ia[:, None] * G['vs'] - G['half']) * G['e1'] + (ib[:, None] * G['vs'] - G['half']) * G['e2'] + ((ih[:, None] + .5) * G['vs']) * G['haut']
    os.makedirs(W + '/zones'); part = []
    for c in cameras(plat):
        q = 8; g = np.zeros((c['H'] // q + 1, c['L'] // q + 1), bool); u, v, z = projeter(P, c); k = (z > 0) & (u >= 0) & (v >= 0) & (u < c['L']) & (v < c['H'])
        g[(v[k] / q).astype(int), (u[k] / q).astype(int)] = True; g = nd.binary_fill_holes(nd.binary_closing(np.pad(g, 6), iterations=4)[6:-6, 6:-6]); part.append(g.mean())
        Image.fromarray(g.astype(np.uint8) * 255).resize((c['L'], c['H']), Image.NEAREST).save(f"{W}/zones/{os.path.splitext(c['name'])[0]}.mask.png", compress_level=1)
    print(f'le plat occupe {np.mean(part) * 100:.0f} % des photos', flush=True)
    openmvs('InterfaceCOLMAP', '-i', ordre, '-o', W + '/scene.mvs', '--image-folder', ordre + '/images')


def modeler(cams, G):
    """Le plat en relief et en couleurs, son bord, et le repère G ajusté."""
    for f in glob.glob(W + '/*.dmap'): os.remove(f)      # OpenMVS reprendrait le relief de la tentative d'avant
    openmvs('DensifyPointCloud', W + '/scene.mvs', '--resolution-level', '1', '--number-views', str(N['vues']),
            '--min-resolution', '320', '--mask-path', W + '/zones', '--ignore-mask-label', '0', '--estimate-roi', '0', '--crop-to-roi', '0', *N['dense'])
    etape('relief')
    openmvs('ReconstructMesh', W + '/scene_dense.mvs')
    etape('surface')
    m = trimesh.load(W + '/scene_dense_mesh.ply', process=False, force='mesh'); print('surface brute', len(m.faces), 'faces', flush=True)
    G = dict(G); m, forme = detacher(m, cams, G)
    if m is None or len(m.faces) < 5000: raise ValueError("la surface trouvée n'est pas un plat")
    V, F = np.asarray(m.vertices), np.asarray(m.faces); P, Q = bord.decoudre(V, F); trimesh.Trimesh(vers_photos(P, G), Q, process=False).export(W + '/plat.ply')
    etape('découpe')
    # une seule image de couleurs, au format PLY : OpenMVS 2.3 plante en écrivant un OBJ qui n'a qu'une image
    openmvs('TextureMesh', W + '/scene_dense.mvs', '--mesh-file', W + '/plat.ply', '--export-type', 'ply', '--max-texture-size', '8192', '--empty-color', str(0xFF00FF),
            '-o', W + '/couleurs.mvs')
    m = trimesh.load(W + '/couleurs.ply', process=False, force='mesh'); m.vertices = vers_glb(m.vertices, G)
    m, perdues = bord.recoller(m, V, F); forme['fentes'] = np.r_[forme['fentes'], perdues]; print('faces rendues sans couleur par OpenMVS :', len(perdues), flush=True)
    etape('couleurs')
    return m, forme, G


# ---- 6. Ingrédients touchés du doigt sur une photo : le même endroit sur le modèle fini ----
def reporter(t, cams):
    """La photo touchée n'a pas de position : les repères qu'elle partage avec une autre photo disent où le doigt tombe sur celle-ci."""
    d = pycolmap.Database.open(W + '/db.db'); I = {i.name: i for i in d.read_all_images()}; mieux = None
    if t['img'] in I:
        a = I[t['img']]; ka = d.read_keypoints(a.image_id)[:, :2]; c = d.read_camera(a.camera_id); p = np.array([t['x'] * c.width, t['y'] * c.height])
        for c in cams:
            b = I[c['name']].image_id; m = np.asarray(d.read_two_view_geometry(a.image_id, b).inlier_matches)
            if len(m) < 12: continue
            A, B = ka[m[:, 0]], d.read_keypoints(b)[m[:, 1], :2]; loin = np.linalg.norm(A - p, axis=1); pres = np.argsort(loin)[:12]
            X = np.c_[A[pres] - p, np.ones(len(pres))]; M = np.linalg.lstsq(X, B[pres], rcond=None)[0]
            note = loin[pres].mean() + 6 * np.linalg.norm(X @ M - B[pres], axis=1).mean()      # des repères proches du doigt, et d'accord entre eux
            if mieux is None or note < mieux[0]: mieux = note, c, dict(t, x=M[2, 0] / c['L'], y=M[2, 1] / c['H'])
    d.close(); return mieux[1:] if mieux else (None, t)


def retrouver(touches, cams, G):
    """Chaque doigt posé sur une photo devient un point sur le modèle."""
    m = trimesh.load(sortie, force='mesh', process=False); scene = o3d.t.geometry.RaycastingScene(); trouves = []
    scene.add_triangles(o3d.core.Tensor(np.asarray(m.vertices, np.float32)), o3d.core.Tensor(np.asarray(m.faces, np.uint32)))
    for t in touches:
        t['img'] = os.path.splitext(t['img'])[0] + '.jpg'; c = next((c for c in cams if c['name'] == t['img']), None)
        if c is None: c, t = reporter(t, cams)
        if c is None: print('photo sans position :', t['img'], flush=True); continue
        x, y = np.ravel(c['camera'].cam_from_img(np.array([t['x'] * c['L'], t['y'] * c['H']])))[:2]
        o, p = vers_glb(np.array([c['C'], c['C'] + c['R'].T @ [x, y, 1]]), G)
        d = p - o; d /= np.linalg.norm(d); loin = scene.cast_rays(o3d.core.Tensor(np.r_[o, d][None].astype(np.float32)))['t_hit'].item(); ici = o + d * loin
        if not np.isfinite(loin):      # le doigt a touché juste à côté du modèle : l'endroit le plus proche, à moins de 2 cm
            v = m.vertices - o; ecart = np.linalg.norm(v - (v @ d)[:, None] * d, axis=1); ici = m.vertices[ecart.argmin()]
            if ecart.min() > 0.02: print('à côté du plat :', t['nom'], flush=True); continue
        trouves.append(dict(nom=t['nom'], pos=[round(float(v), 4) for v in ici]))
    json.dump(trouves, open(W + '/ingredients.json', 'w'), ensure_ascii=False)
    print(len(trouves), 'ingrédients replacés sur', len(touches), flush=True)


def photos(cams, G):
    """Les photos du film dans le repère du modèle (voir assiette.py)."""
    s, o = G['ref']; B = np.array([G['e1'], G['haut'], -G['e2']])
    return [dict(M=c['K'] @ np.c_[c['R'] @ B.T / s, c['R'] @ (G['base'] + B.T @ o / s) + c['t']], C=B @ (c['C'] - G['base']) * s - o,
                 image=W + '/images/' + c['name'], mask=c.get('mask')) for c in cams]


def finir(script, *a):
    """Lance une finition dans ce même programme, pour ne pas recharger les bibliothèques à chaque fois."""
    av = sys.argv; sys.argv = [script, *a]
    try: runpy.run_path(os.path.join(ICI, script), run_name='__main__')
    finally: sys.argv = av


shutil.rmtree(W, ignore_errors=True); os.makedirs(W + '/images')
L = choisir_photos(); etape(f'{len(L)} photos choisies')
rec = positions(L, N['points'], N['paires'])
if rec is None or rec.num_reg_images() < 0.55 * len(L):   # photos difficiles : on cherche plus finement
    r2 = positions(L, 8000, 40, True)
    if r2 is not None and (rec is None or r2.num_reg_images() > rec.num_reg_images()): rec = r2
if rec is None: sys.exit('photos impossibles à relier entre elles')
os.makedirs(W + '/modele'); rec.write(W + '/modele'); cams = cameras(rec)
pts = np.array([p.xyz for p in rec.points3D.values()]); X0, S = cadrer(cams, pts, N['masques']); etape('détourage'); toutes = cams
cams = [c for c in cams if c.get('part', 1) >= 0.3]      # les photos où le plat est presque hors du cadre n'apprennent rien sur lui
G = sculpter(cams, pts, X0, S); etape('silhouette')
preparer(cams, G); etape('préparation du relief')
for essai in 1, 2:      # le relief n'est jamais deux fois le même : une seconde tentative suffit souvent
    try:
        m, forme, g = modeler(cams, G); refaire(m, sortie, photos(cams, g), forme); G = g; break
    except Exception as e: print(f'tentative {essai} ratée :', repr(e), flush=True)
else: sys.exit('aucun relief propre pour ce plat')
etape('finition')
finir('fixmat.py', sortie)
if os.environ.get('TOUCHES'):
    try: retrouver(json.loads(subprocess.check_output(shlex.split(os.environ['TOUCHES']))), toutes, G)
    except Exception as e: print('ingrédients ignorés :', e, flush=True)
    etape('ingrédients')
try: finir('usdz.py', sortie, sortie[:-4] + '.usdz')   # fichier spécial iPhone
except Exception as e: print('usdz ignoré :', e, flush=True)
etape('fichiers')
print('ok', sortie, flush=True)
