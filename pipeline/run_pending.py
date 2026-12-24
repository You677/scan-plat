"""Calcule la 3D des plats qui viennent d'arriver (statut « calcul » dans plats/plats.json), avec leurs ingrédients
et leur petite version pour la carte. Chaque fichier est écrit à sa place, et la liste va dans /tmp/resultats.json pour apply.py.
Usage : run_pending.py [avant.json]           avec la version précédente de plats.json, on ne prend que les plats arrivés depuis
        run_pending.py --liste [avant.json]   écrit seulement les films à télécharger
        run_pending.py --echec [avant.json]   note que ces plats n'ont pas pu être calculés"""
from concurrent.futures import ThreadPoolExecutor
import json, os, subprocess, sys, time

W = '/tmp/plat-work'
OUTILS = '/opt/plat3d/node/node_modules'
GLTF = os.path.join(OUTILS, '@gltf-transform/cli/bin/cli.js')


def lire(chemin):
    try: return json.load(open(chemin))
    except (OSError, ValueError): return []


def lancer(nom, *a, **env):
    """Une étape secondaire : si elle échoue, le plat sort quand même."""
    t = time.time(); r = subprocess.run([str(x) for x in a], env=dict(os.environ, NODE_PATH=OUTILS, **env))
    print(f'{nom} : {time.time() - t:.1f} s', '' if r.returncode == 0 else 'ÉCHEC', flush=True)
    return r.returncode == 0


REPRISES = '/tmp/reprises/'
source = lambda p: p.get('images') or p.get('video') or (REPRISES + p['id'] if p.get('photos') else '')


def reprendre(p):
    """Un plat déjà calculé n'a plus ses photos sur le site : on les relit dans l'historique (photos : « commit:dossier »), sans les y remettre."""
    commit, dossier = p['photos'].split(':', 1); os.makedirs(source(p), exist_ok=True); subprocess.run(['git', 'fetch', '-q', '--depth=1', '--filter=blob:none', 'origin', commit])
    for f in subprocess.run(['git', 'ls-tree', '--name-only', commit, dossier + '/'], capture_output=True, text=True).stdout.split():
        with open(os.path.join(source(p), os.path.basename(f)), 'wb') as g: subprocess.run(['git', 'show', f'{commit}:{f}'], stdout=g)


marque = lambda p: (p['id'], p.get('essai', 0))      # « essai » augmente quand on relance le calcul d'un plat
avant = [a for a in sys.argv[1:] if not a.startswith('--')]
deja = {marque(p) for p in lire(avant[0]) if p.get('statut') == 'calcul'} if avant else set()
a_faire = [p for p in lire('plats/plats.json') if p.get('statut') == 'calcul' and marque(p) not in deja and source(p)]
if '--liste' in sys.argv:
    print(''.join(f'/{source(p)}\n' for p in a_faire), end=''); sys.exit()
if '--echec' in sys.argv:
    json.dump({p['id']: None for p in a_faire}, open('/tmp/resultats.json', 'w')); json.dump({}, open('/tmp/paquets.json', 'w')); sys.exit()
resultats = {}
for p in a_faire:
    i = p['id']; glb = f'plats/{i}.glb'; petit = f'plats/vignettes/{i}.glb'; zones = f'plats/etiquettes/{i}.json'
    print('=== plat', i, flush=True); os.makedirs('plats/vignettes', exist_ok=True)
    if source(p).startswith(REPRISES): reprendre(p)
    if not os.path.exists(source(p)): print('film introuvable', source(p)); resultats[i] = None; continue
    photographe = subprocess.Popen(['node', 'pipeline/vignette.js', '.', i, '--attendre'], stdin=subprocess.PIPE, env=dict(os.environ, NODE_PATH=OUTILS))
    if not lancer('modèle', sys.executable, 'pipeline/build.py', source(p), glb, p.get('taille') or '', WORK=W, TOUCHES=f'{sys.executable} pipeline/touches.py {i}') or not os.path.exists(glb):
        photographe.communicate(); resultats[i] = None; continue
    def ingredients():
        doigts = lire(W + '/ingredients.json')
        if doigts and not os.path.exists(zones): lancer('ingrédients', 'node', 'pipeline/zones.js', glb, W + '/ingredients.json', zones)
    def vignette():
        if lancer('petite version', sys.executable, 'pipeline/mini.py', glb, petit, VUES='/tmp/vues.json') and \
                all(lancer(c[0], 'node', GLTF, c[0], petit, petit, *c[1:]) for c in (['webp', '--quality', '80'], ['meshopt', '--level', 'medium'])):
            t = time.time(); photographe.communicate(b'\n'); print(f'image détourée : {time.time() - t:.1f} s', flush=True)
        else:
            photographe.communicate()
            if os.path.exists(petit): os.remove(petit)      # une petite 3D à moitié faite ferait un trou dans la carte
    with ThreadPoolExecutor() as e: list(e.map(lambda f: f(), (ingredients, vignette)))
    resultats[i] = [f for f in (glb, glb[:-4] + '.usdz', zones, petit, f'plats/vignettes/{i}.webp') if os.path.exists(f)]
json.dump(resultats, open('/tmp/resultats.json', 'w'))
json.dump({p['id']: p['images'] for p in a_faire if os.path.isdir(p.get('images') or '') and any(f.endswith('.tar') for f in os.listdir(p['images']))}, open('/tmp/paquets.json', 'w'))
print(json.dumps(resultats, indent=1), flush=True)
