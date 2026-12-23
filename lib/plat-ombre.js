// Le plat qui n'est pas encore filmé : une assiette sous sa cloche, avec ses couverts, sombre comme une ombre.
// platOmbre(couleur du reflet) → un groupe posé à plat (y vers le haut), d'environ 1,3 de large, prêt à projeter son ombre.
import * as THREE from 'three';

const V = (x, y) => new THREE.Vector2(x, y);

export function platOmbre(reflet) {
  // presque noir, un peu brillant ; le bord des formes prend la couleur du mur
  const matiere = (rugueux, braise) => new THREE.MeshPhysicalMaterial({ color: '#090607', roughness: rugueux, metalness: 0, sheen: braise, sheenColor: new THREE.Color(reflet), sheenRoughness: 0.3, side: THREE.DoubleSide });
  const g = new THREE.Group(), porcelaine = matiere(0.36, 0.16), metal = matiere(0.27, 0.62), pose = (geo, m, x = 0, y = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, 0); o.castShadow = true; g.add(o); return o; };

  // l'assiette, de son pied jusqu'au bord
  pose(new THREE.LatheGeometry(new THREE.SplineCurve([V(0, 0.012), V(0.2, 0.012), V(0.3, 0.016), V(0.35, 0.03), V(0.39, 0.052), V(0.485, 0.074), V(0.5, 0.07), V(0.492, 0.06), V(0.4, 0.034), V(0.34, 0.014), V(0.26, 0), V(0, 0)]).getPoints(90), 128), porcelaine);
  // la cloche, son bourrelet, son bouton
  const dome = []; for (let i = 0; i <= 60; i++) { const a = i / 60 * Math.PI / 2; dome.push(V(0.345 * Math.cos(a) ** 0.86, 0.05 + 0.3 * Math.sin(a) ** 0.94)); }
  pose(new THREE.LatheGeometry([V(0.352, 0.036), V(0.366, 0.04), V(0.368, 0.05), V(0.36, 0.058), ...dome], 128), metal);
  pose(new THREE.LatheGeometry(new THREE.SplineCurve([V(0.05, 0.346), V(0.024, 0.356), V(0.016, 0.372), V(0.03, 0.388), V(0.044, 0.41), V(0.034, 0.434), V(0, 0.442)]).getPoints(40), 64), metal);

  // les couverts, découpés à plat puis un peu courbés
  const couvert = (forme, x, courbe) => {
    const geo = new THREE.ExtrudeGeometry(forme, { depth: 0.008, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.005, bevelSegments: 4, curveSegments: 20 }), p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + courbe(p.getY(i))); geo.rotateX(-Math.PI / 2); geo.computeVertexNormals(); return pose(geo, metal, x, 0.012);
  };
  const F = new THREE.Shape(); F.moveTo(-0.014, -0.42); F.quadraticCurveTo(0, -0.436, 0.014, -0.42); F.lineTo(0.009, 0.06); F.bezierCurveTo(0.012, 0.13, 0.046, 0.13, 0.046, 0.2); F.lineTo(0.043, 0.4);
  for (const [a, b] of [[0.043, 0.031], [0.019, 0.007], [-0.007, -0.019], [-0.031, -0.043]]) { if (a !== 0.043) { F.lineTo(a, 0.225); F.lineTo(a, 0.4); } F.quadraticCurveTo((a + b) / 2, 0.41, b, 0.4); if (b !== -0.043) F.lineTo(b, 0.225); }
  F.lineTo(-0.046, 0.2); F.bezierCurveTo(-0.046, 0.13, -0.012, 0.13, -0.009, 0.06); F.closePath();
  couvert(F, -0.585, (y) => (y > 0.05 ? 0.035 * Math.sin((y - 0.05) / 0.36 * Math.PI) : 0));
  const K = new THREE.Shape(); K.moveTo(-0.014, -0.42); K.quadraticCurveTo(0, -0.436, 0.014, -0.42); K.lineTo(0.011, -0.02); K.lineTo(0.017, 0.02); K.lineTo(0.017, 0.36); K.quadraticCurveTo(0.016, 0.405, 0.004, 0.42); K.bezierCurveTo(-0.03, 0.36, -0.032, 0.12, -0.028, 0.03); K.lineTo(-0.011, -0.01); K.closePath();
  couvert(K, 0.575, () => 0);
  g.teindre = (c) => { for (const m of [porcelaine, metal]) m.sheenColor.copy(c); };
  return g;
}
