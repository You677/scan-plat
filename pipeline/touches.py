"""Les ingrédients d'un plat, posés sur ses photos : ceux montrés du doigt (champ « touches » de plats.json), sinon ceux que la petite IA
a reconnus pendant le calcul, sur une autre machine (reconnaitre.py, tâche « noms » de plat-3d.yml).
On lit la version la plus récente du site : la personne a pu montrer ses ingrédients pendant le calcul (champ « attend » tant qu'elle n'a pas fini).
Usage : python touches.py IDENTIFIANT -> liste JSON [{nom, img, x, y}], avec en plus vue (le numéro de la photo) quand c'est l'IA"""
import io, json, os, subprocess, sys, time, zipfile

ident, branche = sys.argv[1], os.environ.get('GITHUB_REF_NAME')
git = lambda *a: subprocess.run(['git', *a], capture_output=True, text=True)
ICI = f"repos/{os.environ.get('GITHUB_REPOSITORY')}/actions/runs/{os.environ.get('GITHUB_RUN_ID')}"
api = lambda chemin: subprocess.run(['gh', 'api', chemin], capture_output=True).stdout
journal = lambda *a: print(*a, file=sys.stderr, flush=True)


def fiche():
    texte = ''
    if branche and git('fetch', '-q', '--depth=1', '--filter=blob:none', 'origin', branche).returncode == 0:
        texte = git('show', 'FETCH_HEAD:plats/plats.json').stdout
    return next((p for p in json.loads(texte or open('plats/plats.json').read()) if p['id'] == ident), {})


def reconnus():
    """La réponse de la petite IA. None tant qu'elle travaille ; liste vide si elle n'a rien trouvé ou si elle a échoué."""
    if not os.environ.get('GITHUB_RUN_ID') or not os.environ.get('GH_TOKEN'): return []
    try:
        trouve = [a['id'] for a in json.loads(api(ICI + '/artifacts'))['artifacts'] if a['name'] == 'noms']
        if trouve:
            with zipfile.ZipFile(io.BytesIO(api(f"repos/{os.environ['GITHUB_REPOSITORY']}/actions/artifacts/{trouve[-1]}/zip"))) as z: return json.loads(z.read('noms.json')).get(ident, [])
        taches = [t for t in json.loads(api(ICI + '/jobs'))['jobs'] if t['name'] == 'noms']
        return None if taches and taches[0]['status'] != 'completed' else []
    except (ValueError, KeyError, zipfile.BadZipFile) as e: journal('réponse illisible, nouvel essai :', e); return None


limite, r = time.time() + 300, []
while time.time() < limite:
    p = fiche()
    if p.get('touches'): r = p['touches']; journal('montrés du doigt'); break
    if not p.get('attend'):
        r = reconnus()
        if r is not None: journal(len(r), 'points reconnus par la petite IA'); break
    time.sleep(5)
print(json.dumps(r or [], ensure_ascii=False))
