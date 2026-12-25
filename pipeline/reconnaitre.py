"""Trouve tout seul les ingrédients d'un plat sur trois photos du film, avec une petite IA libre (Qwen3-VL-4B) qui tourne sur cette machine.
Les noms viennent de la carte quand elle les donne (champ « noms » du plat). Sinon l'IA les choisit dans VOCABULAIRE, une liste de noms
simples : elle ne peut donc rien écrire d'autre. Le nom du plat (champ « titre ») l'aide alors à choisir. Les autres photos servent à vérifier la première (voir accorder.py).
Le calcul 3D tourne pendant ce temps sur une autre machine et lit la réponse à la fin (voir touches.py).
Usage : reconnaitre.py [avant.json]   écrit dans /tmp/noms.json { id: [{nom, img, x, y, vue}] }, x et y de 0 à 1 sur la photo img
Variables : IA (dossier de llama.cpp et du modèle, voir outils-ia.yml), U2NET."""
import base64, io, json, os, shutil, subprocess, sys, time, urllib.request
import numpy as np
from PIL import Image

import film
from run_pending import a_calculer, preparer_film

IA = os.environ.get('IA', '/opt/plat3d-ia')
PORT = 8099
COTE = 768          # grand côté de l'image montrée à l'IA : au-delà, elle est bien plus lente sans mieux voir
VOCABULAIRE = """Viande, Poulet, Poisson, Saucisse, Merguez, Boulettes, Steak, Jambon, Bacon, Pepperoni, Crevettes, Moules, Calamars, Saumon, Thon, Œuf, Tofu, Falafel,
Pâtes, Nouilles, Riz, Semoule, Lentilles, Pois chiches, Haricots, Maïs, Frites, Pommes de terre, Purée, Pain, Brioche, Galette, Pâte à pizza, Pâte feuilletée,
Tomate, Salade verte, Carotte, Courgette, Aubergine, Poivron, Piment vert, Piment rouge, Oignon, Concombre, Brocoli, Champignons, Épinards, Petits pois, Haricots verts, Chou, Navet, Potiron, Avocat, Olives, Cornichons, Radis, Betterave, Asperges, Algue nori, Gingembre, Wasabi,
Fromage, Mozzarella, Parmesan, Feta, Burrata, Crème, Yaourt, Beurre, Sauce, Sauce tomate, Bouillon, Mayonnaise, Herbes, Basilic, Persil, Coriandre, Menthe, Ciboule, Sésame, Citron, Noix, Amandes, Raisins secs,
Fraise, Framboise, Myrtilles, Banane, Pomme, Orange, Mangue, Ananas, Kiwi, Figue, Chocolat, Caramel, Chantilly, Glace, Mousse de lait, Café, Biscuit, Gâteau, Crêpe, Gaufre, Meringue, Cannelle, Cacao"""
VOCABULAIRE = [n.strip() for n in VOCABULAIRE.replace('\n', ' ').split(',')]
REGLES = ('Pour chacun, « point_2d » : [x, y] de 0 à 1000, un point posé exactement dessus, au milieu de son plus beau morceau, jamais sur un autre ingrédient. '
          'Ne compte ni l’assiette, ni la table, ni les couverts. N’invente rien.')
LIBRE = ('Voici un plat de restaurant{}. Quels ingrédients un client reconnaît-il à l’œil nu ? Donne les principaux, du plus visible au moins visible, une seule fois chacun. '
         'Si tu hésites entre plusieurs aliments, prends le nom le plus général (« Viande » plutôt que « Poulet »). ')
CARTE = 'Voici un plat de restaurant. Il contient : {}. Trouve sur la photo chacun de ces ingrédients, une seule fois chacun. Laisse de côté ceux que tu ne vois pas. '


def demarrer():
    """Lance llama.cpp avec le modèle, et attend qu'il réponde."""
    p = subprocess.Popen([f'{IA}/llama/llama-server', '-m', f'{IA}/modele.gguf', '--mmproj', f'{IA}/images.gguf', '--host', '127.0.0.1', '--port', str(PORT),
                          '-c', '4096', '-np', '1', '-t', str(os.cpu_count()), '--no-warmup', '--jinja'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(240):
        try: urllib.request.urlopen(f'http://127.0.0.1:{PORT}/health'); return p
        except OSError: time.sleep(.5)
        if p.poll() is not None: break
    sys.exit('la petite IA ne démarre pas')


def demander(im, noms, carte, titre=''):
    """Les ingrédients vus sur une image : [(nom, x, y)], x et y de 0 à 1. `noms` : ceux que l'IA a le droit de donner."""
    b = io.BytesIO(); im.save(b, 'JPEG', quality=92); nombre = {'type': 'integer', 'minimum': 0, 'maximum': 1000}
    forme = {'type': 'array', 'minItems': 1 if carte else 3, 'maxItems': min(len(noms), 6 if not carte else 8), 'items': {'type': 'object', 'required': ['nom', 'point_2d'], 'properties': {
        'nom': {'enum': noms}, 'point_2d': {'type': 'array', 'items': nombre, 'minItems': 2, 'maxItems': 2}}}}
    q = {'temperature': 0, 'max_tokens': 300, 'response_format': {'type': 'json_schema', 'json_schema': {'name': 'ingredients', 'schema': forme}}, 'messages': [{'role': 'user', 'content': [
        {'type': 'image_url', 'image_url': {'url': 'data:image/jpeg;base64,' + base64.b64encode(b.getvalue()).decode()}},      # l'image d'abord : dans l'autre ordre, l'IA vise bien moins juste
        {'type': 'text', 'text': (CARTE.format(', '.join(noms)) if carte else LIBRE.format(f', « {titre} »' if titre else '')) + REGLES}]}]}
    t = time.time(); r = urllib.request.urlopen(urllib.request.Request(f'http://127.0.0.1:{PORT}/v1/chat/completions', json.dumps(q).encode(), {'Content-Type': 'application/json'}), timeout=150)
    vus = {}
    for e in json.loads(json.load(r)['choices'][0]['message']['content']): vus.setdefault(e['nom'], [v / 1000 for v in e['point_2d']])
    print(f'{time.time() - t:.0f} s :', {n: [round(v, 2) for v in p] for n, p in vus.items()}, flush=True)
    return [(n, *p) for n, p in vus.items()]


def meilleures_vues(W, L, combien=3):
    """Les photos qui montrent le mieux le plat : prises d'assez haut (la silhouette d'une assiette s'arrondit), le plat au milieu de l'image et
    coupé le moins possible, chacune d'un autre côté. Le téléphone filme parfois autre chose en passant (une personne, la pièce) : la silhouette
    n'a alors pas les couleurs des autres. Rend [(nom de la photo, cadre autour du plat)]."""
    notes, couleurs = [], []
    for k in np.unique(np.linspace(0, len(L) - 1, min(20, len(L))).round().astype(int)):
        im = Image.open(f'{W}/images/{L[k]}').convert('RGB'); m = film.silhouette(im); y, x = np.where(m); l, h = im.size
        if len(x) < 0.02 * l * h: continue
        x0, x1, y0, y1 = x.min(), x.max(), y.min(), y.max(); coupe = (m[:, [0, -1]].sum() + m[[0, -1]].sum()) / (2 * (x1 - x0 + y1 - y0 + 2))
        milieu = np.hypot(x.mean() / l - .5, y.mean() / h - .5) * 2
        c = np.bincount(np.asarray(im)[m] // 43 @ [36, 6, 1], minlength=216) / m.sum(); couleurs.append(c)
        notes.append((min(m.sum() / (x1 - x0 + 1) ** 2, .8) + min(m.mean(), .3) - .8 * milieu - coupe, k, (x0, y0, x1, y1), im.size))
    pareil = np.minimum(np.array(couleurs)[:, None], np.array(couleurs)[None]).sum(2).mean(1) if notes else []
    notes = sorted(((n[0] + 3 * q, *n[1:]) for n, q in zip(notes, pareil)), key=lambda n: -n[0]); vues = []
    for note, k, (x0, y0, x1, y1), (l, h) in notes:
        if any(abs(k - v) < len(L) / 10 for v, _ in vues): continue
        # de la marge, car le détourage oublie souvent une assiette blanche ; s'il n'a gardé qu'un morceau, on montre toute la photo
        mx, my = 0.12 * (x1 - x0), 0.12 * (y1 - y0); cadre = (0, 0, l, h) if (x1 - x0) * (y1 - y0) < 0.12 * l * h else tuple(int(v) for v in (max(x0 - mx, 0), max(y0 - my, 0), min(x1 + mx, l), min(y1 + my, h)))
        vues.append((k, cadre))
        if len(vues) == combien: break
    return [(L[k], cadre) for k, cadre in vues]


def reconnaitre(dossier, noms, W, titre=''):
    """Les ingrédients d'un film, sur trois photos, regardées chacune sans savoir ce que les autres ont donné."""
    shutil.rmtree(W, ignore_errors=True); os.makedirs(W); t = time.time(); vues = meilleures_vues(W, film.choisir(dossier, W, film.PHOTOS, film.COTE))
    print(f'photos {[v[0] for v in vues]} en {time.time() - t:.0f} s', flush=True); r = []
    for vue, (nom_photo, cadre) in enumerate(vues):
        im = Image.open(f'{W}/images/{nom_photo}').convert('RGB'); l, h = im.size; x0, y0, x1, y1 = cadre; im = im.crop(cadre); im.thumbnail((COTE, COTE), Image.LANCZOS)
        try: vus = demander(im, noms or VOCABULAIRE, bool(noms), titre)
        except (OSError, ValueError, KeyError) as e: print('photo laissée de côté :', repr(e), flush=True); continue
        r += [dict(nom=n, img=nom_photo, x=round((x0 + x * (x1 - x0)) / l, 4), y=round((y0 + y * (y1 - y0)) / h, 4), vue=vue) for n, x, y in vus]
    return r


if __name__ == '__main__':
    resultats, serveur = {}, None
    try:
        for p in a_calculer():
            if p.get('touches'): continue      # déjà montrés à la main
            dossier = preparer_film(p)
            if not dossier: continue
            serveur = serveur or demarrer(); print('=== plat', p['id'], p.get('noms') or 'sans carte', flush=True)
            resultats[p['id']] = reconnaitre(dossier, p.get('noms') or [], '/tmp/ia-work', p.get('titre') or '')
    finally:
        if serveur: serveur.kill()
        json.dump(resultats, open('/tmp/noms.json', 'w'), ensure_ascii=False)
