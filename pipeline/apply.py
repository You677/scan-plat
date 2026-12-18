"""Reporte les résultats dans plats.json (relu juste avant, pour ne rien écraser)."""
import json
res = json.load(open('/tmp/resultats.json'))
plats = json.load(open('plats/plats.json'))
for p in plats:
    if p['id'] in res:
        if res[p['id']]: p['modele'] = res[p['id']]; p['statut'] = 'pret'
        else: p['statut'] = 'echec'
json.dump(plats, open('plats/plats.json', 'w'), ensure_ascii=False, indent=1)
