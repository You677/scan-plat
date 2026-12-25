"""Reporte les résultats de run_pending.py dans plats.json (relu juste avant, pour ne rien écraser).
Les paquets de photos envoyés par le téléphone (scans/<id>/*.tar.scelle) ne servent plus une fois le plat calculé : leur dossier est noté dans
/tmp/a_retirer.txt pour alléger le site. Ils restent dans l'historique du dépôt, à la version notée dans « photos »."""
import datetime, json, os, subprocess

resultats = json.load(open('/tmp/resultats.json'))
plats = json.load(open('plats/plats.json'))
vues = json.load(open('/tmp/vues.json')) if os.path.exists('/tmp/vues.json') else {}   # mesures notées par mini.py
paquets = json.load(open('/tmp/paquets.json')) if os.path.exists('/tmp/paquets.json') else {}   # dossiers de paquets, notés par run_pending.py
for p in plats:
    i = p['id']
    if i not in resultats: continue
    r = resultats[i]
    if not r: p['statut'] = 'echec'; continue      # le film et les ingrédients touchés restent là, pour pouvoir relancer
    for k in ('touches', 'attend', 'essai', 'noms', 'titre'): p.pop(k, None)
    p['modele'] = r[0]; p['statut'] = 'pret'
    if f'plats/{i}.usdz' in r: p['usdz'] = f'plats/{i}.usdz'
    if i in vues: p['vue'] = vues[i]
    if i in paquets: p['photos'] = f"{os.environ.get('GITHUB_SHA', '')}:{p.pop('images')}"
# une démo abandonnée en route (les photos sont parties, jamais la carte) s'efface au bout d'un jour
sur_le_site = subprocess.run(['git', 'ls-tree', '-r', '--name-only', 'HEAD'], capture_output=True, text=True).stdout.split('\n')
hier = (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(days=1)).isoformat()
perdus = {p['id'] for p in plats if p.get('demo') and p.get('cree', '9') < hier and f"demos/{p['demo']}/carte.bin" not in sur_le_site}
plats = [p for p in plats if p['id'] not in perdus]
json.dump(plats, open('plats/plats.json', 'w'), ensure_ascii=False, indent=1)
la = {p['id'] for p in plats}      # un plat retiré pendant son calcul ne laisse pas de fichiers derrière lui
open('/tmp/a_ajouter.txt', 'w').write(''.join(f + '\n' for i, r in resultats.items() if i in la for f in r or []))
restes = [f for f in sur_le_site for i in perdus if f.startswith((f'plats/{i}.', f'plats/etiquettes/{i}.', f'plats/vignettes/{i}.', f'scans/{i}/'))]
open('/tmp/a_retirer.txt', 'w').write(''.join(d + '\n' for d in [d for i, d in paquets.items() if resultats.get(i)] + restes))
