"""Dernière passe sur le GLB.
Matières compatibles avec « Voir sur ma table » sur iPhone (Quick Look) : pas de KHR_materials_unlit, couleur de base 1,
presque mat, non métallique. Images en JPEG de très bonne qualité plutôt qu'en PNG : le plat s'ouvre deux fois plus vite sur un téléphone.
Usage : fixmat.py entree.glb [sortie.glb]"""
import io, json, struct, sys
from PIL import Image

src, dst = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else sys.argv[1]
b = open(src, 'rb').read()
jl = struct.unpack_from('<I', b, 12)[0]
j = json.loads(b[20:20 + jl])
donnees = b[28 + jl:]
couleurs, brillances = set(), set()
for m in j.get('materials', []):
    (m.get('extensions') or {}).pop('KHR_materials_unlit', None)
    if 'extensions' in m and not m['extensions']: del m['extensions']
    pbr = m.setdefault('pbrMetallicRoughness', {})
    # mat comme un vrai plat ; la carte de brillance fait briller la sauce
    pbr['baseColorFactor'] = [1, 1, 1, 1]; pbr['metallicFactor'] = 0; pbr['roughnessFactor'] = 1 if 'metallicRoughnessTexture' in pbr else 0.85
    m['doubleSided'] = True
    for cle, ou in (('baseColorTexture', couleurs), ('metallicRoughnessTexture', brillances)):
        if cle in pbr: ou.add(j['textures'][pbr[cle]['index']].get('source'))
for k in ('extensionsUsed', 'extensionsRequired'):
    if k in j:
        j[k] = [e for e in j[k] if e != 'KHR_materials_unlit']
        if not j[k]: del j[k]

vues = [donnees[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']] for v in j.get('bufferViews', [])]
for i, im in enumerate(j.get('images', [])):
    if 'bufferView' not in im or im.get('mimeType') != 'image/png' or i not in couleurs | brillances: continue
    p = Image.open(io.BytesIO(vues[im['bufferView']])).convert('RGB'); f = io.BytesIO()
    if i not in couleurs: p.thumbnail((512, 512), Image.LANCZOS)      # la brillance change doucement : une petite image suffit
    p.save(f, 'JPEG', quality=93, subsampling=0, optimize=True)
    vues[im['bufferView']] = f.getvalue(); im['mimeType'] = 'image/jpeg'
suite = bytearray()
for v, d in zip(j.get('bufferViews', []), vues):
    suite += b'\0' * (-len(suite) % 4); v['byteOffset'] = len(suite); v['byteLength'] = len(d); suite += d
suite += b'\0' * (-len(suite) % 4)
if j.get('buffers'): j['buffers'][0]['byteLength'] = len(suite)

js = json.dumps(j, separators=(',', ':')).encode()
js += b' ' * (-len(js) % 4)
open(dst, 'wb').write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(suite)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(suite), 0x004E4942) + bytes(suite))
print(f'matières corrigées, {(len(js) + len(suite)) / 1e6:.1f} Mo', dst)
