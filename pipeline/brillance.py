"""Carte de brillance : la sauce (couleurs vives) brille un peu comme une vraie sauce,
l'assiette et le reste restent mats. Rugosité 0,70 sur le plus saturé (reflet discret, fidèle au scan), 0,85 ailleurs."""
import numpy as np
from PIL import Image, ImageFilter


def rugosite(img):
    a = np.asarray(img.convert('RGB')).astype(np.float32) / 255
    mx, mn = a.max(-1), a.min(-1)
    sat = (mx - mn) / np.maximum(mx, 1e-3)
    t = np.clip((sat - 0.35) / 0.35, 0, 1); t = t * t * (3 - 2 * t)
    r = 0.85 - 0.15 * t  # léger : on reste fidèle au scan
    return Image.fromarray((r * 255).astype(np.uint8), 'L').filter(ImageFilter.GaussianBlur(1.5))


def texture_gltf(img):
    """Texture metallicRoughness glTF : vert = rugosité, bleu = métal (0)."""
    g = rugosite(img)
    z = Image.new('L', g.size, 0)
    return Image.merge('RGB', (z, g, z))
