"""Vérifie les ingrédients que la petite IA a cherchés sur trois photos (reconnaitre.py), une fois leurs points posés sur le modèle 3D."""
import numpy as np

PRES, MEME_PLACE, MEME_COULEUR = 0.13, 0.06, 9      # distances en part de la taille du plat ; écart de couleur (Lab, la lumière compte pour moitié)


def accorder(points, taille):
    """On garde un ingrédient quand deux photos au moins le placent au même endroit, ou sur la même matière s'il y en a partout (des pâtes, des frites).
    Deux noms ne vont jamais au même endroit, et un nom moins sûr qu'un autre ne va pas sur la même matière que lui : c'est un ingrédient de la
    carte qu'on ne voit pas (le riz caché sous le poisson). Une flèche en moins vaut mieux qu'une flèche fausse.
    points : [{nom, pos, vue, couleur}] ; taille : celle du plat, dans l'unité de pos."""
    loin = lambda a, b: np.linalg.norm(np.subtract(a['pos'], b['pos'])) / taille
    matiere = lambda a, b: np.linalg.norm((np.asarray(a['couleur']) - b['couleur']) * (0.5, 1, 1)) < MEME_COULEUR
    noms = list(dict.fromkeys(p['nom'] for p in points)); choix = {}
    for n in noms:
        L = [p for p in points if p['nom'] == n]
        for p in L: p['note'] = sum(p['vue'] != q['vue'] and (loin(p, q) < PRES or matiere(p, q)) for q in L)
        choix[n] = sorted((p for p in L if p['note']), key=lambda p: (-p['note'], p['vue']))
        print(f"{n} : {'confirmé' if choix[n] else 'pas confirmé'}", [int(p['note']) for p in L], flush=True)
    gardes = []
    for n in sorted(noms, key=lambda n: (-choix[n][0]['note'] if choix[n] else 0, len(choix[n]))):      # le plus sûr choisit d'abord sa place
        p = next((p for p in choix[n] if all(loin(p, q) > MEME_PLACE and not (p['note'] < q['note'] and matiere(p, q)) for q in gardes)), None)
        if p: gardes.append(p)
        elif choix[n]: print(n, ': même endroit ou même matière qu’un autre, laissé de côté', flush=True)
    return sorted(gardes, key=lambda p: noms.index(p['nom']))
