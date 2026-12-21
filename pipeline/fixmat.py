"""Matières compatibles avec « Voir sur ma table » sur iPhone (Quick Look) :
pas de KHR_materials_unlit, couleur de base 1, presque mat, non métallique."""
import json, struct, sys
src, dst = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else sys.argv[1]
b = open(src, 'rb').read()
jl = struct.unpack_from('<I', b, 12)[0]
j = json.loads(b[20:20 + jl])
for m in j.get('materials', []):
    (m.get('extensions') or {}).pop('KHR_materials_unlit', None)
    if 'extensions' in m and not m['extensions']: del m['extensions']
    pbr = m.setdefault('pbrMetallicRoughness', {})
    pbr['baseColorFactor'] = [1, 1, 1, 1]; pbr['metallicFactor'] = 0; pbr['roughnessFactor'] = 1 if 'metallicRoughnessTexture' in pbr else 0.85  # mat comme un vrai plat ; la carte de brillance fait briller la sauce
    m['doubleSided'] = True
for k in ('extensionsUsed', 'extensionsRequired'):
    if k in j:
        j[k] = [e for e in j[k] if e != 'KHR_materials_unlit']
        if not j[k]: del j[k]
js = json.dumps(j, separators=(',', ':')).encode()
js += b' ' * ((4 - len(js) % 4) % 4)
rest = b[20 + jl:]
out = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + len(rest)) + struct.pack('<II', len(js), 0x4E4F534A) + js + rest
open(dst, 'wb').write(out)
print('matières corrigées', dst)
