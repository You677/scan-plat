"""Calcule la 3D des plats qui viennent d'arriver (statut « calcul » dans plats/plats.json), avec leurs ingrédients
et leur petite version pour la carte. Chaque fichier est écrit à sa place, et la liste va dans /tmp/resultats.json pour apply.py.
Usage : run_pending.py [avant.json]   avec la version précédente de plats.json, on ne prend que les plats arrivés depuis."""
import json, os, shutil, subprocess, sys, time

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


source = lambda p: p.get('images') or p.get('video') or ''
deja = {p['id'] for p in lire(sys.argv[1]) if p.get('statut') == 'calcul'} if len(sys.argv) > 1 else set()
a_faire = [p for p in lire('plats/plats.json') if p.get('statut') == 'calcul' and p['id'] not in deja and os.path.exists(source(p) or ' ')]
resultats = {}
for p in a_faire:
    i = p['id']; glb = f'plats/{i}.glb'; petit = f'plats/vignettes/{i}.glb'; zones = f'plats/etiquettes/{i}.json'
    print('=== plat', i, flush=True); os.makedirs('plats/vignettes', exist_ok=True); env = {}
    if p.get('touches'):
        json.dump(p['touches'], open('/tmp/touches.json', 'w')); env['TOUCHES'] = '/tmp/touches.json'
    if not lancer('modèle', sys.executable, 'pipeline/build.py', source(p), glb, p.get('taille') or 25, WORK=W, **env) or not os.path.exists(glb):
        resultats[i] = None; continue
    fichiers = [glb, glb[:-4] + '.usdz']
    if p.get('touches') and not os.path.exists(zones) and lancer('ingrédients', 'node', 'pipeline/zones.js', glb, W + '/ingredients.json', zones): fichiers.append(zones)
    if lancer('petite version', sys.executable, 'pipeline/mini.py', glb, petit, VUES='/tmp/vues.json') and \
            all(lancer(c[0], 'node', GLTF, *c[:1], petit, petit, *c[1:]) for c in (['webp', '--quality', '80'], ['meshopt', '--level', 'medium'])):
        fichiers.append(petit)
        if lancer('image détourée', 'node', 'pipeline/vignette.js', '.', i): fichiers.append(f'plats/vignettes/{i}.webp')
    resultats[i] = [f for f in fichiers if os.path.exists(f)]
json.dump(resultats, open('/tmp/resultats.json', 'w'))
json.dump({p['id']: p['images'] for p in a_faire if p.get('images') and any(f.endswith('.tar') for f in os.listdir(p['images']))}, open('/tmp/paquets.json', 'w'))
print(json.dumps(resultats, indent=1), flush=True)
