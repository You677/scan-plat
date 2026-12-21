"""Reporte les résultats dans plats.json (relu juste avant, pour ne rien écraser)."""
import json, os
res = json.load(open('/tmp/resultats.json'))
plats = json.load(open('plats/plats.json'))
vues = json.load(open('/tmp/vues.json')) if os.path.exists('/tmp/vues.json') else {}   # mesures notées par mini.py
for p in plats:
    if p['id'] in res:
        if res[p['id']]:
            p['modele'] = res[p['id']]; p['statut'] = 'pret'
            u = res[p['id']][:-4] + '.usdz'
            if os.path.exists(u): p['usdz'] = u
            if p['id'] in vues: p['vue'] = vues[p['id']]
        else: p['statut'] = 'echec'
json.dump(plats, open('plats/plats.json', 'w'), ensure_ascii=False, indent=1)
