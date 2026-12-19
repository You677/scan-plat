"""Calcule la 3D de chaque plat qui n'en a pas encore (statut « calcul »)."""
import json, subprocess, sys, os
J = 'plats/plats.json'
plats = json.load(open(J))
src = lambda p: p.get('images') or p.get('video') or ''
todo = [p for p in plats if p.get('statut') == 'calcul' and src(p) and os.path.exists(src(p))]
results = {}
for p in todo:
    out = f"plats/{p['id']}.glb"
    print('=== plat', p['id'], flush=True)
    r = subprocess.run([sys.executable, 'pipeline/build.py', src(p), out, str(p.get('taille') or 25)])
    results[p['id']] = out if r.returncode == 0 and os.path.exists(out) else None
json.dump(results, open('/tmp/resultats.json', 'w'))
print(results)
