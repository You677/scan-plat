"""Reporte les résultats de run_pending.py dans plats.json (relu juste avant, pour ne rien écraser).
Les paquets de photos envoyés par le téléphone (scans/<id>/*.tar) ne servent plus une fois le plat calculé : leur dossier est noté dans
/tmp/a_retirer.txt pour alléger le site. Ils restent dans l'historique du dépôt, à la version notée dans « photos »."""
import json, os

resultats = json.load(open('/tmp/resultats.json'))
plats = json.load(open('plats/plats.json'))
vues = json.load(open('/tmp/vues.json')) if os.path.exists('/tmp/vues.json') else {}   # mesures notées par mini.py
paquets = json.load(open('/tmp/paquets.json')) if os.path.exists('/tmp/paquets.json') else {}   # dossiers de paquets, notés par run_pending.py
for p in plats:
    i = p['id']
    if i not in resultats: continue
    r = resultats[i]
    if not r: p['statut'] = 'echec'; continue      # le film et les ingrédients touchés restent là, pour pouvoir relancer
    for k in ('touches', 'attend', 'essai'): p.pop(k, None)
    p['modele'] = r[0]; p['statut'] = 'pret'
    if f'plats/{i}.usdz' in r: p['usdz'] = f'plats/{i}.usdz'
    if i in vues: p['vue'] = vues[i]
    if i in paquets: p['photos'] = f"{os.environ.get('GITHUB_SHA', '')}:{p.pop('images')}"
json.dump(plats, open('plats/plats.json', 'w'), ensure_ascii=False, indent=1)
la = {p['id'] for p in plats}      # un plat retiré pendant son calcul ne laisse pas de fichiers derrière lui
open('/tmp/a_ajouter.txt', 'w').write(''.join(f + '\n' for i, r in resultats.items() if i in la for f in r or []))
open('/tmp/a_retirer.txt', 'w').write(''.join(d + '\n' for i, d in paquets.items() if resultats.get(i)))
