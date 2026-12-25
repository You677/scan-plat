"""Essai : quelle petite IA reconnaît et situe le mieux les ingrédients d'un plat ? Réponses dans essais/ia/resultats.json."""
import base64, glob, io, json, os, subprocess, sys, time, urllib.request
from PIL import Image
MODELES = {n: (f'/tmp/ia/{n}.gguf', f'/tmp/ia/{n}-mm.gguf') for n in sys.argv[1:]}
CARTE = {'couscous': 'Couscous poulet : semoule, poulet, pomme de terre, sauce tomate', 'pates': 'Pâtes à la viande : pâtes, viande mijotée, piment vert, carotte', 'burger': 'Burger maison : steak haché, cheddar, salade, frites',
         'bol': 'Ramen : nouilles, porc, œuf, algue nori, cébette', 'pizza': 'Margherita : sauce tomate, mozzarella, basilic', 'sushi': 'Assortiment de sushis : saumon, thon, riz, avocat', 'tasse': 'Cappuccino : café, mousse de lait, cacao'}
REGLES = ('« nom » : nom français court, comme sur une carte. « point_2d » : [x, y] de 0 à 1000, un point posé exactement sur l’ingrédient, au milieu de son plus beau morceau. '
          '« bbox_2d » : [x1, y1, x2, y2] de 0 à 1000, autour de ce morceau. « sur » : de 0 à 100, à quel point tu es sûr du nom. Ne compte ni l’assiette, ni la table, ni les couverts.')
LIBRE = ('Voici un plat de restaurant. Quels ingrédients un client reconnaît-il à l’œil nu ? Donne les principaux, 6 au maximum, du plus visible au moins visible, un seul élément par ingrédient. '
         'Si tu hésites entre plusieurs aliments, donne le nom général (« Viande » plutôt que « Agneau »). N’invente rien. ' + REGLES)
AVEC = ('Voici un plat de restaurant. Sur la carte : « {} ». Trouve sur la photo chacun de ces ingrédients, avec le nom écrit sur la carte. Laisse de côté ceux qu’on ne voit pas : n’invente rien. ' + REGLES)
nombre = {'type': 'integer', 'minimum': 0, 'maximum': 1000}
FORME = {'type': 'array', 'maxItems': 8, 'items': {'type': 'object', 'required': ['nom', 'point_2d', 'bbox_2d', 'sur'], 'properties': {'nom': {'type': 'string', 'maxLength': 30},
         'point_2d': {'type': 'array', 'items': nombre, 'minItems': 2, 'maxItems': 2}, 'bbox_2d': {'type': 'array', 'items': nombre, 'minItems': 4, 'maxItems': 4}, 'sur': nombre}}}
R = []
for n, (g, mm) in MODELES.items():
    t = time.time(); srv = subprocess.Popen(['/tmp/ia/llama/llama-server', '-m', g, '--mmproj', mm, '--port', '8099', '-c', '6000', '-t', '4', '--no-warmup', '--jinja'], stdout=open(f'/tmp/ia/{n}.log', 'w'), stderr=subprocess.STDOUT)
    for _ in range(240):
        try: urllib.request.urlopen('http://127.0.0.1:8099/health'); break
        except Exception: time.sleep(.5)
    print(n, 'prêt en', round(time.time() - t, 1), flush=True)
    for f in ['essais/ia/images/%s.jpg' % x for x in ('pates-a', 'couscous-a', 'bol-3d', 'pizza-3d', 'burger-b', 'sushi-3d', 'pates-b', 'tasse-3d')]:
        i = os.path.basename(f)[:-4]; m = Image.open(f); m.thumbnail((640, 640)); b = io.BytesIO(); m.save(b, 'JPEG', quality=92); image = 'data:image/jpeg;base64,' + base64.b64encode(b.getvalue()).decode()
        for quoi, texte in (('libre', LIBRE), ('carte', AVEC.format(CARTE[i.split('-')[0]]))):
            t = time.time(); q = {'temperature': 0, 'max_tokens': 700, 'chat_template_kwargs': {'enable_thinking': False}, 'response_format': {'type': 'json_schema', 'json_schema': {'name': 'i', 'schema': FORME}},
                                  'messages': [{'role': 'user', 'content': [{'type': 'image_url', 'image_url': {'url': image}}, {'type': 'text', 'text': texte}]}]}
            try:
                rep = json.load(urllib.request.urlopen(urllib.request.Request('http://127.0.0.1:8099/v1/chat/completions', json.dumps(q).encode(), {'Content-Type': 'application/json'}), timeout=200))
                T = rep['timings']; rep = rep['choices'][0]['message']['content']; print({k: round(v, 1) for k, v in T.items() if isinstance(v, (int, float))}, flush=True)
            except Exception as e: rep = 'ERREUR ' + repr(e) + (e.read().decode()[:300] if hasattr(e, 'read') else '')
            R.append(dict(modele=n, image=i, quoi=quoi, s=round(time.time() - t, 1), rep=rep)); print(R[-1], flush=True)
            json.dump(R, open(f'essais/ia/rapide-{"-".join(MODELES)}.json', 'w'), ensure_ascii=False, indent=1)
    srv.kill(); srv.wait(); print(open(f'/tmp/ia/{n}.log').read()[-1500:])
