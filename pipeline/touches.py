"""Les ingrédients montrés du doigt sur une photo du plat (champ « touches » de plats.json).
Le calcul démarre dès que les photos arrivent, pendant que la personne montre encore les ingrédients : on les relit donc
au dernier moment dans la version la plus récente du site, et on attend un peu si elle n'a pas fini (champ « attend »).
Usage : python touches.py IDENTIFIANT -> liste JSON [{nom, img, x, y}]"""
import json, os, subprocess, sys, time

ident, branche = sys.argv[1], os.environ.get('GITHUB_REF_NAME')
git = lambda *a: subprocess.run(['git', *a], capture_output=True, text=True)
fiche = {}
for essai in range(60):
    texte = ''
    if branche and git('fetch', '-q', '--depth=1', '--filter=blob:none', 'origin', branche).returncode == 0:
        texte = git('show', 'FETCH_HEAD:plats/plats.json').stdout
    if not texte: texte = open('plats/plats.json').read()
    fiche = next((p for p in json.loads(texte) if p['id'] == ident), {})
    if fiche.get('touches') or not fiche.get('attend'): break
    time.sleep(5)
print(json.dumps(fiche.get('touches') or [], ensure_ascii=False))
