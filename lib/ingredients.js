/* Le plat s'ouvre : chaque ingrédient scanné sort de l'assiette et une flèche peinte dans l'espace le montre.
   Marche avec <model-viewer> (carte, fiche, réglage) et avec three.js (mode caméra).
   Au repos rien ne change : le plat affiché est exactement le scan. */
(function () {
'use strict';

const NB = 8;                                   // ingrédients au maximum
const CALME = 25, TOURS = 2;                    // visite : secondes sans geste avant de reprendre, passages au maximum
const ICI = (document.currentScript && document.currentScript.src) || new URL('lib/ingredients.js', location.href).href;
const REDUIT = matchMedia('(prefers-reduced-motion: reduce)');
let horloge = () => performance.now() / 1000;   // remplacée pendant les essais, pour dessiner une image précise

// ---------- petits outils ----------
const borne = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t;
const doux = (a, b, x) => { x = borne((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], croix = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const long = (a) => Math.hypot(a[0], a[1], a[2]), unit = (a) => { const l = long(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, melV = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const qAxe = (v, a) => { const s = Math.sin(a / 2); return [v[0] * s, v[1] * s, v[2] * s, Math.cos(a / 2)]; };
const qMul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qMel = (a, b, t) => { const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1, r = a.map((x, i) => mix(x, b[i] * s, t)), l = Math.hypot(...r) || 1; return r.map((x) => x / l); };
const matrice = (p, q, s) => { const [x, y, z, w] = q; return [(1 - 2 * (y * y + z * z)) * s, 2 * (x * y + z * w) * s, 2 * (x * z - y * w) * s, 0, 2 * (x * y - z * w) * s, (1 - 2 * (x * x + z * z)) * s, 2 * (y * z + x * w) * s, 0, 2 * (x * z + y * w) * s, 2 * (y * z - x * w) * s, (1 - 2 * (x * x + y * y)) * s, 0, p[0], p[1], p[2], 1]; };
const fois = (A, B) => { const R = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) R[4 * c + r] = A[r] * B[4 * c] + A[4 + r] * B[4 * c + 1] + A[8 + r] * B[4 * c + 2] + A[12 + r] * B[4 * c + 3]; return R; };
const inverse = (M) => { // rotation, échelle uniforme et déplacement
  const k = 1 / (M[0] * M[0] + M[1] * M[1] + M[2] * M[2]), I = new Array(16).fill(0); I[15] = 1;
  for (let i = 0; i < 3; i++) { let s = 0; for (let j = 0; j < 3; j++) { I[4 * j + i] = M[4 * i + j] * k; s += M[4 * i + j] * M[12 + j]; } I[12 + i] = -s * k; }
  return I;
};
const tourne = (q, v) => { const u = [q[0], q[1], q[2]], t = croix(u, v).map((x) => 2 * x); return add(add(v, t, q[3]), croix(u, t)); };
const poser = (M, p) => [M[0] * p[0] + M[4] * p[1] + M[8] * p[2] + M[12], M[1] * p[0] + M[5] * p[1] + M[9] * p[2] + M[13], M[2] * p[0] + M[6] * p[1] + M[10] * p[2] + M[14]];
// ressort : une valeur qui rejoint sa cible avec de l'inertie
const ressort = (x, raideur, frein) => ({ x, v: 0, but: x, k: raideur, c: frein, pas(dt) { for (let n = Math.ceil(dt / 0.008), h = dt / n; n > 0; n--) { this.v += (this.k * (this.but - this.x) - this.c * this.v) * h; this.x += this.v * h; } return this.x; }, calme() { return Math.abs(this.but - this.x) < 4e-4 && Math.abs(this.v) < 2e-3; } });

// ---------- ce qui s'ajoute au plat pendant qu'il est ouvert ----------
const BRUIT = `float hz(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float bz(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hz(i),hz(i+vec2(1.,0.)),f.x),mix(hz(i+vec2(0.,1.)),hz(i+vec2(1.,1.)),f.x),f.y); }`;
function peindrePlat(mat, U) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
attribute float champ; attribute float quel; attribute vec3 plat; attribute vec3 teinte; attribute vec3 flou;
uniform float uLeve[${NB}]; uniform float uTrait[${NB}]; uniform float uOnde[${NB}]; uniform vec3 uCentre[${NB}]; uniform float uInstant;
varying float vChamp; varying float vTrou; varying float vTrait; varying vec3 vTeinte; varying vec3 vDoux; varying vec3 vIci; varying vec2 vMil;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{ int q=int(quel+.5); vTrou=smoothstep(.015,.22,uLeve[q]); transformed+=plat*vTrou; vChamp=champ; vTrait=uTrait[q]; vTeinte=teinte; vDoux=flou; vIci=position; vMil=uCentre[q].xz;
  float o=uOnde[q]; if(o>0.){ float d=max(0.,-champ); transformed.y+=.0016*o*sin(d*620.-uInstant*17.)*smoothstep(.016,.004,d)*step(champ,0.); } }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
uniform float uNuit; uniform float uFlou; uniform vec3 uLumiere; uniform float uVoile; uniform vec3 uPage;
varying float vChamp; varying float vTrou; varying float vTrait; varying vec3 vTeinte; varying vec3 vDoux; varying vec3 vIci; varying vec2 vMil;
${BRUIT}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
{ diffuseColor.rgb=mix(diffuseColor.rgb,vDoux,uFlou);
  if(vTrou>0.){ vec3 gr=clamp(diffuseColor.rgb/max(vDoux,vec3(.01)),.62,1.5); diffuseColor.rgb=mix(diffuseColor.rgb,vTeinte*mix(vec3(dot(gr,vec3(.333))),gr,.35),smoothstep(-.0012,.0004,vChamp)*vTrou);
    diffuseColor.rgb*=1.-vTrou*(.26*smoothstep(-.0155,-.001,vChamp)+.26*smoothstep(-.003,.008,vChamp)); } }`)
      .replace('#include <opaque_fragment>', `outgoingLight=mix(outgoingLight*(1.-uNuit*(1.-uVoile)),uPage,uVoile);
if(vTrait>0.){ float tr=min(vTrait,1.), et=1.-smoothstep(1.,2.,vTrait), a=atan(vIci.z-vMil.y,vIci.x-vMil.x)/6.28319+.5, l=fwidth(vChamp);
  float coupe=smoothstep(a-.015,a+.015,tr*1.03), tete=exp(-70.*abs(a-tr*1.03))*step(vTrait,1.), w=max(.00042,l*.9);
  float fil=1.-smoothstep(w*.55,w*1.5,abs(vChamp)); float halo=exp(-abs(vChamp)*520.);
  outgoingLight+=uLumiere*et*(coupe*(fil*1.15+halo*.13)+tete*halo*1.3); }
#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'plat-ouvert';
  mat.needsUpdate = true;
}
function peindreMorceau(mat, U) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float champ; attribute float bombe; uniform vec3 uAxe; uniform float uGonfle; varying float vChamp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvChamp=champ; transformed+=uAxe*bombe*uGonfle;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uBord; uniform float uNuitM; uniform float uVoileM; uniform vec3 uPage; uniform vec3 uLumiere; varying float vChamp;')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb*=mix(1.,.62,smoothstep(0.,-.005,vChamp));')
      .replace('#include <opaque_fragment>', 'outgoingLight=mix(outgoingLight*(1.-uNuitM*(1.-uVoileM)),uPage,uVoileM);\nif(uBord>0.){ float l=max(fwidth(vChamp),.0002); outgoingLight+=uLumiere*uBord*(1.-smoothstep(.0003+l*.5,.0008+l*1.6,abs(vChamp))); }\n#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => 'morceau';
  mat.needsUpdate = true;
}

// Trait de pinceau : un ruban qui suit une courbe dans l'espace, avec les poils et les manques d'une brosse sèche
const TRAIT_V = `attribute vec3 trait; uniform vec3 uP[4]; uniform vec3 uOeil; uniform float uLarg; uniform float uLoin; uniform float uTete; uniform float uOmbre; uniform float uLisere; uniform sampler2D uRelief; uniform vec4 uCadre; uniform float uHaut;
varying vec3 vT; varying float vPose;
vec3 bz3(float t){ float u=1.-t; return u*u*u*uP[0]+3.*u*u*t*uP[1]+3.*u*t*t*uP[2]+t*t*t*uP[3]; }
vec3 db3(float t){ float u=1.-t; return 3.*u*u*(uP[1]-uP[0])+6.*u*t*(uP[2]-uP[1])+3.*t*t*(uP[3]-uP[2]); }
void main(){
  float t=trait.x, w; vec3 p, T;
  if(trait.z<.5){ p=bz3(t); T=normalize(db3(max(t,.001))); w=mix(.5,1.,smoothstep(0.,.42,t))*mix(1.,.62,smoothstep(.6,1.,t)); }
  else { float s=trait.z<1.5?1.:-1.; vec3 A=normalize(db3(.985)), V=normalize(uOeil-uP[3]), C=normalize(cross(A,V)); float a=s>0.?.52:.7, L=uTete*(s>0.?1.:.84);
    vec3 D=normalize(-A*cos(a)+C*s*sin(a)); p=uP[3]+A*uLarg*.5+D*L*t+C*s*L*.09*sin(t*3.14159); T=D; w=mix(.8,.5,t); }
  w*=mix(1.,-(modelViewMatrix*vec4(p,1.)).z/uLoin,.7);
  vec3 N=normalize(cross(T,normalize(uOeil-p))); p+=N*trait.y*w*uLarg*(1.+uOmbre*.5+uLisere*1.3);
  vPose=1.;
  if(uOmbre>.5){ vec2 q=(p.xz-uCadre.xy)/uCadre.zw; float h=texture2D(uRelief,q).r; vPose=smoothstep(.1,.3,h)*step(0.,q.x)*step(q.x,1.)*step(0.,q.y)*step(q.y,1.); vPose*=exp(-max(0.,p.y-h*uHaut)*16.); p.y=h*uHaut+.0008; }
  vT=trait; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}`;
const TRAIT_F = `uniform vec3 uEncre; uniform float uTrace; uniform float uFin; uniform float uAlpha; uniform float uGraine; uniform float uRatio; uniform float uOmbre; uniform float uLisere; uniform vec3 uPapier; uniform float uNet; varying vec3 vT; varying float vPose;
${BRUIT}
void main(){
  float hampe=step(vT.z,.5), x=vT.x, y=vT.y, r=mix(5.,uRatio,hampe), g=uGraine+vT.z*3.7;
  float av=mix((uTrace-(vT.z<1.5?.76:.88))/.12,uTrace/.76,hampe);
  if(uOmbre>.5){ float o=(1.-smoothstep(.1,1.,abs(y)))*smoothstep(0.,.05,av-x)*uAlpha*vPose*smoothstep(uFin-.02,uFin+.02,x*hampe+1.-hampe)*.55; gl_FragColor=vec4(vec3(1.-o),1.); return; }
  if(uLisere>.5){ float l=smoothstep(0.,.3,1.-abs(y)-.16*bz(vec2(x*r*.8+g,y>0.?3.:9.)))*smoothstep(-.02,.02,av-x)*smoothstep(-.02,.03,x*hampe+(1.-hampe)-uFin*1.05); if(l<.01) discard; gl_FragColor=vec4(uPapier,l*uAlpha*.94); return; }
  float poil=bz(vec2(x*r*.42+g,y*6.5+g*7.)), fin=bz(vec2(x*r*1.7+g*2.,y*15.+g*3.));
  float sec=mix(.1+.34*x, smoothstep(.55,1.,x)*.4+smoothstep(.07,0.,x)*.2, hampe);
  float bord=1.-abs(y)-(1.-uNet)*(.2*bz(vec2(x*r*1.1+g,(y>0.?5.:11.)+g))+.1*bz(vec2(x*r*3.4,g+(y>0.?2.:8.))));
  float aa=max(fwidth(y),.004), a=smoothstep(0.,aa*1.6,bord);
  a*=max(uNet,smoothstep(sec-.12,sec+.1,poil*.68+fin*.42));   // trait net : ni poils ni manques
  a*=smoothstep(-.012,.012,av-x-.07*poil*step(x,.96)*(1.-step(1.,av)));
  a*=smoothstep(-.02,.03,x*hampe+(1.-hampe)-uFin*1.05+.06*poil);
  if(a<.01) discard; gl_FragColor=vec4(uEncre,a*uAlpha);
}`;
// Le nom en grand, peint derrière l'ingrédient
const NOM_V = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }';
const NOM_F = `uniform sampler2D uTexte; uniform float uTrace; uniform float uAlpha; uniform float uRatio; varying vec2 vUv; ${BRUIT}
void main(){ vec4 c=texture2D(uTexte,vUv); float n=bz(vec2(vUv.x*uRatio*5.,vUv.y*42.)), p=uTrace*1.34-.05; float a=c.a*smoothstep(-.05,.05,p-vUv.x-.2*n); if(a<.01) discard; gl_FragColor=vec4(c.rgb/max(c.a,.001),a*uAlpha); }`;

function ruban() {
  const n = 56, m = 14, V = [], I = [];
  const bande = (k, z) => { const d = V.length / 3; for (let i = 0; i <= k; i++) for (const y of [-1, 1]) V.push(i / k, y, z); for (let i = 0; i < k; i++) { const a = d + 2 * i; I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } };
  bande(n, 0); bande(m, 1); bande(m, 2); return { V: new Float32Array(V), I };
}

// ---------- calcul des morceaux, à côté pour ne pas bloquer l'écran ----------
let ouvrier = null, attente = new Map(), num = 0;
function calculer(donnees) {
  const local = () => new Promise((ok, ko) => { const f = () => { try { ok(donnees.fait === 'proposer' ? self.Morceaux.proposer(self.Morceaux.maillage(donnees.pos, donnees.idx, donnees.uv, donnees.img), donnees.zone) : self.Morceaux.calculer(donnees)); } catch (e) { ko(e); } }; if (self.Morceaux) return f(); const s = document.createElement('script'); s.src = ICI.replace('ingredients.js', 'morceaux.js'); s.onload = f; s.onerror = ko; document.head.appendChild(s); });
  try {
    if (!ouvrier) { ouvrier = new Worker(ICI.replace('ingredients.js', 'morceaux.js')); ouvrier.onmessage = (e) => { const a = attente.get(e.data.id); if (!a) return; attente.delete(e.data.id); e.data.erreur ? a[1](new Error(e.data.erreur)) : a[0](e.data.r); }; ouvrier.onerror = () => { attente.forEach((a) => a[1](new Error('ouvrier'))); attente.clear(); ouvrier = null; }; }
    const id = ++num; return new Promise((ok, ko) => { attente.set(id, [ok, ko]); ouvrier.postMessage({ ...donnees, id }); }).catch(local);
  } catch { return local(); }
}
function lirePhoto(image, l = 768) { try { const c = document.createElement('canvas'); c.width = c.height = l; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(image, 0, 0, l, l); return { l, h: l, d: x.getImageData(0, 0, l, l).data }; } catch { return null; } }

// ancien format (un point) et nouveau (plusieurs points, taille, étalé)
const nombres = (s) => String(s).split(/\s+/).map(Number);
function zone(e) { return { pts: (e.pts || [e.pos]).map((p) => (Array.isArray(p) ? p : nombres(p))), moins: (e.moins || []).map((p) => (Array.isArray(p) ? p : nombres(p))), r: e.r || 0.03, etale: !!e.etale }; }

// ---------- la vitrine ----------
class Vitrine {
  /* h : { K (classes three.js), maille, parent, camera(), dessiner(), boite (élément qui contient le plat), tactile (élément touché) } */
  constructor(h, liste, o = {}) {
    this.h = h; this.o = o; this.liste = liste.slice(0, NB); this.pret = false; this.ouvert = false; this.choix = -1; this.vus = 0; this.style = window.Lettrage?.scene() || { trait: 1 };
    const q = lineaire(o.encre || '#ffffff'); this.sombre = 0.21 * q[0] + 0.72 * q[1] + 0.07 * q[2] < 0.2;   // carte claire, encre foncée
    const K = h.K, u = (value) => ({ value }), V3 = (a = [0, 0, 0]) => new K.V3(...a);
    this.U = { uLeve: u(new Float32Array(NB)), uTrait: u(new Float32Array(NB)), uOnde: u(new Float32Array(NB)), uCentre: u(Array.from({ length: NB }, () => V3())), uInstant: u(0), uNuit: u(0), uFlou: u(0), uVoile: u(0), uPage: u(V3(lineaire(o.papier || '#ffffff'))), uLumiere: u(V3(lineaire(o.lumiere || (this.sombre ? '#ffffff' : o.encre) || '#ffffff'))) };
    this.nuit = ressort(0, 60, 15); this.flou = ressort(0, 50, 14); this.berce = ressort(0, 5, 4.6);
    this.calque = document.createElement('div'); this.calque.className = 'ing-calque'; h.boite.appendChild(this.calque);
    this.legende = document.createElement('div'); this.legende.className = 'ing-legende'; this.legende.innerHTML = '<button type="button" class="ing-fl" aria-label="Ingrédient précédent"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button><p aria-live="polite"></p><button type="button" class="ing-fl" aria-label="Ingrédient suivant"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button>';
    const [p, s] = this.legende.querySelectorAll('button'); p.onclick = () => this.choisir((this.choix + this.L.length - 1) % this.L.length); s.onclick = () => this.choisir((this.choix + 1) % this.L.length); this.legende.hidden = true; h.boite.appendChild(this.legende);
    this.L = [];
  }

  donnees() {
    if (this.D) return this.D; const { h } = this, g = h.maille.geometry, pos = tableau(g.attributes.position);
    return (this.D = { cle: g.uuid, pos, uv: tableau(g.attributes.uv), idx: g.index ? new Uint32Array(g.index.array) : Uint32Array.from({ length: pos.length / 3 }, (_, i) => i), img: lirePhoto(h.maille.material.map && h.maille.material.map.image) });
  }
  async preparer() {
    const { h, U } = this, K = h.K, g = h.maille.geometry, { pos } = this.donnees(), r = await calculer({ ...this.D, zones: this.liste.map(zone) });
    if (this.fini) return this;
    for (const [n, t, k] of [['champ', r.champ, 1], ['quel', r.quel, 1], ['plat', r.plat, 3], ['teinte', r.teinte, 3], ['flou', r.flou, 3]]) g.setAttribute(n, new K.Attribut(t, k));
    // étendue du plat et relief, pour poser l'ombre des flèches sur la nourriture
    const mi = [1e9, 1e9, 1e9], ma = [-1e9, -1e9, -1e9]; for (let i = 0; i < pos.length; i += 3) for (let j = 0; j < 3; j++) { mi[j] = Math.min(mi[j], pos[i + j]); ma[j] = Math.max(ma[j], pos[i + j]); }
    this.mi = mi; this.ma = ma; this.taille = Math.max(ma[0] - mi[0], ma[2] - mi[2]); this.mil = [(mi[0] + ma[0]) / 2, (mi[1] + ma[1]) / 2, (mi[2] + ma[2]) / 2];
    const im = h.maille.material.map.image; this.pixels = (im && (im.width || im.naturalWidth)) || 2048; this.relief = relief(K, pos, mi, ma); this.bordure = bordure(pos, mi, ma);
    this.matPlat = h.maille.material; this.nu = { f: this.matPlat.onBeforeCompile, k: this.matPlat.customProgramCacheKey };
    this.base = this.matPlat.clone(); peindrePlat(this.matPlat, U); this.monter(r.morceaux); if (!this.o.reglage) this.D = null;
    // le texte peint derrière l'ingrédient choisi
    const gn = new K.Geometrie(); gn.setAttribute('position', new K.Attribut(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3)); gn.setAttribute('uv', new K.Attribut(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2)); gn.setIndex([0, 1, 2, 0, 2, 3]);
    this.nom = new K.Maille(gn, new K.Shader({ uniforms: { uTexte: { value: null }, uTrace: { value: 0 }, uAlpha: { value: 1 }, uRatio: { value: 1 } }, vertexShader: NOM_V, fragmentShader: NOM_F, transparent: true, depthWrite: false, side: 2, toneMapped: false }));
    this.nom.frustumCulled = false; this.nom.matrixAutoUpdate = false; this.nom.visible = false; this.nom.renderOrder = 1003; this.nom.raycast = () => {}; this.traceNom = ressort(0, 46, 13.5); h.parent.add(this.nom);
    if (!this.h.boucle) await this.chauffer(); if (this.fini) return this; this.pret = true; this.rendre(); return this;
  }
  /* Les programmes de dessin se compilent maintenant, plat immobile, et pas au moment où il s'ouvre (sinon la première
     ouverture saccade). Tout est affiché le temps d'une image, sans rien peindre : morceaux de taille nulle, traits vides.
     Sur la table, c'est la page qui l'appelle, une fois le plat posé. */
  async chauffer() {
    const O = [this.nom, ...this.L.flatMap((x) => [x.o, ...x.traits])]; for (const x of this.L) { const M = x.o.matrix.elements; for (let i = 0; i < 12; i++) M[i] = 0; x.o.matrixWorldNeedsUpdate = true; }
    for (const o of O) o.visible = true; this.rendre(); for (let i = 0; i < 3; i++) await new Promise((ok) => { const f = setTimeout(ok, 120); requestAnimationFrame(() => { clearTimeout(f); ok(); }); }); for (const o of O) o.visible = false;
  }

  monter(morceaux) { this.L = this.liste.map((e, i) => this.ingredient(e, morceaux[i], this.base, i)); this.L.forEach((x, i) => this.U.uCentre.value[i].set(...x.c)); }
  retirer(L) { L.forEach((x) => { x.b.remove(); for (const o of [x.o, ...x.traits]) { this.h.parent.remove(o); o.geometry.dispose(); o.material.dispose(); } }); }
  /* Réglage : la liste a changé, on recoupe sans recharger le plat. Renvoie faux si une demande plus récente est partie entre-temps. */
  async remplacer(liste) {
    const n = this.demande = (this.demande || 0) + 1, l = liste.slice(0, NB), r = await calculer({ ...this.donnees(), zones: l.map(zone) }); if (this.fini || n !== this.demande) return false;
    const g = this.h.maille.geometry; for (const k of ['champ', 'quel', 'plat', 'teinte']) { const a = g.attributes[k]; a.array.set(r[k]); a.needsUpdate = true; }
    const vieux = this.L; this.liste = l; this.choix = -1; this.monter(r.morceaux); this.retirer(vieux); for (const k of ['uLeve', 'uTrait', 'uOnde']) this.U[k].value.fill(0); this.forme = null; return true;
  }
  /* Réglage : les contours restent allumés, l'ingrédient i est soulevé un peu. net : tout de suite, sans le geste. */
  editer(i, net) { if (!this.pret) return; const t = horloge(); this.ouvert = false; this.choix = -1; this.regle = true; this.legende.hidden = true; this.calque.classList.remove('ouvert', 'gros-plan'); this.traceNom.but = 0;
    this.L.forEach((x) => { x.etape = 'regle'; x.vise = x.i === i; x.net = net || x.i !== i; x.debut = t; x.trace = x.fin = x.onde = 0; x.avant.but = 0; x.b.classList.remove('ecrit'); if (net && x.vise) { x.leve.x = 0.5; x.leve.v = 0; } }); this.tourner(); }
  /* où se trouve à l'écran un point de l'ingrédient, une fois soulevé */
  repere(i, p) { const x = this.L[i]; return x && this.vue ? this.ecran(add(add(p, x.up, x.haut * x.leve.x), x.dehors, x.ecart * x.leve.x)) : null; }
  /* l'ingrédient dont la découpe contient ce point du plat, ou -1 */
  region(p) { const { pos } = this.donnees(), g = this.h.maille.geometry.attributes; let m = -1, d = 1e9; for (let i = 0; i < pos.length; i += 3) { const a = pos[i] - p[0], b = pos[i + 1] - p[1], c = pos[i + 2] - p[2], e = a * a + b * b + c * c; if (e < d) { d = e; m = i / 3; } } return m >= 0 && g.champ.array[m] > 0 ? Math.round(g.quel.array[m]) : -1; }

  ingredient(e, m, base, i) {
    const { h, U } = this, K = h.K, g = new K.Geometrie(); g.setAttribute('position', new K.Attribut(m.pos, 3)); g.setAttribute('uv', new K.Attribut(m.uv, 2)); g.setAttribute('champ', new K.Attribut(m.ch, 1)); g.setAttribute('bombe', new K.Attribut(m.bombe, 1)); g.setIndex(new K.Attribut(m.idx, 1));
    const mat = base.clone(), u = { uBord: { value: 0 }, uNuitM: { value: 0 }, uVoileM: { value: 0 }, uPage: U.uPage, uGonfle: { value: 0 }, uAxe: { value: new K.V3(...m.up) }, uLumiere: U.uLumiere }; peindreMorceau(mat, u);
    const o = new K.Maille(g, mat); o.frustumCulled = false; o.matrixAutoUpdate = false; o.visible = false; o.renderOrder = 1002; h.parent.add(o);
    const r = ruban(), gr = new K.Geometrie(); gr.setAttribute('position', new K.Attribut(r.V, 3)); gr.setAttribute('trait', new K.Attribut(r.V, 3)); gr.setIndex(r.I);
    const uf = { uP: { value: [0, 1, 2, 3].map(() => new K.V3()) }, uOeil: { value: new K.V3() }, uLarg: { value: 0.003 }, uLoin: { value: 1 }, uTete: { value: 0.02 }, uEncre: { value: new K.V3(...srgb(this.style.or || this.o.encre || '#ffffff')) }, uNet: { value: this.style.net ? 1 : 0 }, uTrace: { value: 0 }, uFin: { value: 0 }, uAlpha: { value: 1 }, uGraine: { value: 1.7 + i * 5.31 }, uRatio: { value: 14 }, uOmbre: { value: 0 }, uLisere: { value: 0 }, uPapier: { value: new K.V3(...srgb(this.o.papier || '#ffffff')) }, uRelief: { value: this.relief }, uCadre: { value: new K.V4(this.mi[0], this.mi[2], this.ma[0] - this.mi[0], this.ma[2] - this.mi[2]) }, uHaut: { value: this.ma[1] } };
    const fl = new K.Maille(gr, new K.Shader({ uniforms: uf, vertexShader: TRAIT_V, fragmentShader: TRAIT_F, transparent: true, depthWrite: false, side: 2, toneMapped: false }));
    const om = new K.Maille(gr, new K.Shader({ uniforms: { ...uf, uOmbre: { value: 1 } }, vertexShader: TRAIT_V, fragmentShader: TRAIT_F, transparent: false, blending: 4, premultipliedAlpha: true, depthWrite: false, depthTest: false, side: 2, toneMapped: false }));
    // encre foncée : un liseré couleur papier, posé dessous, la détache de la nourriture
    const li = this.sombre ? new K.Maille(gr, new K.Shader({ uniforms: { ...uf, uLisere: { value: 1 } }, vertexShader: TRAIT_V, fragmentShader: TRAIT_F, transparent: true, depthWrite: false, side: 2, toneMapped: false })) : null, traits = li ? [om, li, fl] : [om, fl];
    for (const x of [o, ...traits]) x.raycast = () => {};   // le doigt touche le plat, pas ce qui flotte au-dessus
    for (const x of traits) { x.frustumCulled = false; x.matrixAutoUpdate = false; x.visible = false; h.parent.add(x); } fl.renderOrder = 1004; om.renderOrder = 1001; if (li) li.renderOrder = 1003.5;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'ing-nom'; b.innerHTML = '<span></span>'; ecrireNom(b.firstChild, e.nom); b.onclick = (ev) => { ev.stopPropagation(); this.choisir(i); }; this.calque.appendChild(b);
    const c = m.centre, S = this.taille, ec = [c[0] - this.mil[0], 0, c[2] - this.mil[2]], el = long(ec), dehors = el > 1e-4 ? unit(ec) : [0, 0, 0];
    return { e, m, c, u, uf, o, traits, b, i, up: m.up, dehors, ecart: Math.min(0.016, el * 0.28), haut: S * (0.17 + 0.03 * ((i * 7) % 3)), leve: ressort(0, 120, 12.5), avant: ressort(0, 62, 13), trace: 0, traceBut: 0, fin: 0, trait: 0, onde: 0, retard: 0, x: ressort(NaN, 90, 17), y: ressort(NaN, 90, 17), balance: ressort(0, 42, 5), arc: ressort(NaN, 70, 15), sens: 0, place: null };
  }

  // ---------- commandes ----------
  /* Le plat s'ouvre : la lumière découpe chaque ingrédient, il monte, la flèche se peint. */
  ouvrir(o = {}) {
    if (!this.pret || this.ouvert) return; this.ouvert = true; this.regle = false; this.choix = -1; const t = horloge(), pas = REDUIT.matches ? 0 : 0.3;
    this.L.forEach((x, k) => { ecrireNom(x.b.firstChild, x.e.nom); x.debut = t + (o.retard || 0) + k * pas; x.etape = 'decoupe'; x.fin = 0; x.trace = 0; x.saut = x.reecrit = 0; });
    this.calque.classList.add('ouvert'); this.annoncer(); this.tourner();
  }
  fermer() {
    if (!this.ouvert) return; this.ouvert = false; this.choix = -1; const t = horloge(); this.legende.hidden = true;
    this.L.forEach((x, k) => { x.etape = 'range'; x.debut = t + k * 0.06; x.avant.but = 0; if (x.saut && !x.reecrit) x.trace = 0; x.saut = x.reecrit = 0; x.b.classList.remove('ecrit'); }); this.calque.classList.remove('ouvert'); this.traceNom.but = 0; this.annoncer(); this.tourner();
  }
  /* Gros plan : l'ingrédient vient vers toi, son nom se peint derrière lui. */
  choisir(i) {
    if (!this.pret) return; if (i === this.choix) i = -1;
    if (!this.ouvert && i >= 0) { this.ouvert = true; const t = horloge(); this.L.forEach((x) => { x.debut = t; x.etape = x.i === i ? 'monte' : 'attend'; x.fin = 0; x.trace = 0; x.trait = 0; }); this.calque.classList.add('ouvert'); }
    const avant = this.choix; this.choix = i;
    this.L.forEach((x) => { x.avant.but = x.i === i ? 1 : 0; if (x.i === i) x.demi = null; if (i < 0 && x.etape === 'attend') { x.etape = 'monte'; x.debut = horloge(); } });
    if (i >= 0) { this.peindreNom(this.L[i].e.nom); const e = this.L[i].e, p = this.legende.querySelector('p'); p.textContent = e.detail || ''; const v = document.createElement('span'); v.className = 'ing-lu'; v.textContent = e.nom + (e.detail || this.guide ? ' : ' : ''); p.prepend(v); p.setAttribute('aria-live', this.guide ? 'off' : 'polite'); if (this.guide && !e.detail) { const g = document.createElement('span'); g.className = 'ing-main'; g.textContent = dit('Touche pour choisir toi-même', 'Touchez pour choisir vous-même'); p.append(g); } if (!this.guide && avant < 0 && navigator.vibrate) try { navigator.vibrate(12); } catch { } }
    this.legende.hidden = i < 0; this.legende.classList.toggle('seul', this.L.length < 2); this.calque.classList.toggle('gros-plan', i >= 0); this.dernier = horloge();
    this.annoncer(); this.tourner();
  }
  remettre() { // fermé d'un coup, sans animation (la fiche se ferme)
    if (!this.pret) return; this.ouvert = false; this.choix = -1; this.legende.hidden = true; this.calque.classList.remove('ouvert', 'gros-plan'); for (const r of [this.nuit, this.flou, this.berce, this.traceNom]) { r.x = r.but = r.v = 0; } this.phase = 0;
    this.L.forEach((x, i) => { x.etape = ''; x.trace = x.trait = x.onde = x.fin = x.saut = x.reecrit = 0; for (const r of [x.leve, x.avant, x.balance]) { r.x = r.but = r.v = 0; } x.x.x = x.y.x = x.arc.x = NaN; x.sens = 0; x.place = null; x.o.visible = false; for (const f of x.traits) f.visible = false; x.b.classList.remove('ecrit'); this.U.uLeve.value[i] = this.U.uTrait.value[i] = this.U.uOnde.value[i] = 0; }); this.nom.visible = false; this.U.uNuit.value = this.U.uVoile.value = this.U.uFlou.value = 0; this.rendre();
  }
  /* L'angle le plus proche où les ingrédients ouverts ne se cachent pas l'un l'autre. th et phi en radians. */
  meilleurAngle(th, phi) {
    const C = this.L.map((x) => [add(add(x.c, x.up, x.haut), x.dehors, x.ecart), x.m.rayon]); let m = null;
    for (let k = -20; k <= 20; k++) { const a = th + k * 0.07, f = [Math.sin(phi) * Math.sin(a), Math.cos(phi), Math.sin(phi) * Math.cos(a)], d = [Math.cos(a), 0, -Math.sin(a)], u = croix(f, d), Q = C.map(([p, r]) => [dot(p, d), dot(p, u), r]); let s = Math.abs(k) * 0.012;
      for (let i = 0; i < Q.length; i++) for (let j = i + 1; j < Q.length; j++) { const e = Math.hypot(Q[i][0] - Q[j][0], Q[i][1] - Q[j][1]), r = Q[i][2] + Q[j][2]; s += Math.max(0, 1.08 - e / r); } if (!m || s < m.s) m = { s, a }; }
    return m ? m.a : th;
  }
  guider(oui) { this.guide = oui; if (!oui) { const g = this.legende.querySelector('.ing-main'); if (g) g.remove(); } }   // vrai pendant la visite
  annoncer() { if (this.o.change) this.o.change(this); }
  toucher() { this.main = horloge(); if (this.ouvert) this.dernier = this.main; if (this.pret && (this.ouvert || this.regle)) this.reveiller(); }   // le client regarde : les ingrédients restent en mouvement
  detruire() {
    this.fini = true; cancelAnimationFrame(this.raf); this.calque.remove(); this.legende.remove(); if (this.sensible) this.sensible.abort();
    if (this.nom) { this.h.parent.remove(this.nom); this.nom.geometry.dispose(); this.nom.material.dispose(); } this.retirer(this.L);
    if (this.matPlat) { this.matPlat.onBeforeCompile = this.nu.f; this.matPlat.customProgramCacheKey = this.nu.k; this.matPlat.needsUpdate = true; } this.L = []; this.pret = false;
  }

  /* Touché au point (x, y) de l'écran ? Renvoie l'ingrédient visé, ou -1. */
  sous(x, y) {
    if (!this.vue) return -1; const b = this.h.boite.getBoundingClientRect(); x -= b.left; y -= b.top; let m = -1, d = 1e9;
    this.L.forEach((q) => { if (!q.p) return; const e = this.ecran(q.p), r = Math.max(26, q.m.rayon * 0.92 * this.echelle(q.p)), k = Math.hypot(e[0] - x, e[1] - y) / r; if (k < 1 && k * e[2] < d) { d = k * e[2]; m = q.i; } }); return m;
  }

  // ---------- projection ----------
  lireVue() {
    const cam = this.h.camera(), b = this.h.boite, P = cam.projectionMatrix.elements, MV = fois(cam.matrixWorldInverse.elements, this.h.parent.matrixWorld.elements), I = inverse(MV);
    this.vue = { l: b.clientWidth, h: b.clientHeight, P: Array.from(P), MV, I, k: long([MV[0], MV[1], MV[2]]), oeil: [I[12], I[13], I[14]], dr: unit([I[0], I[1], I[2]]), ht: unit([I[4], I[5], I[6]]), av: unit([I[8], I[9], I[10]]) }; return this.vue;
  }
  ecran(p) { const { P, MV, l, h } = this.vue, v = poser(MV, p), w = -v[2]; return [((P[0] * v[0] + P[8] * v[2]) / w + 1) / 2 * l, (1 - (P[5] * v[1] + P[9] * v[2]) / w) / 2 * h, w]; }
  espace(x, y, w) { const { P, I, l, h } = this.vue, a = (x / l) * 2 - 1, b = 1 - (y / h) * 2; return poser(I, [(a + P[8]) * w / P[0], (b + P[9]) * w / P[5], -w]); }
  echelle(p) { const { P, MV, l, k } = this.vue; return P[0] * l / 2 * k / Math.max(0.01, -poser(MV, p)[2]); }   // pixels par mètre du plat, à cette distance

  // ---------- une image ----------
  tourner() { this.dernier = horloge(); this.reveiller(); }
  reveiller() { if (this.h.boucle) { this.bouge = true; return; } if (!this.raf) { this.t0 = null; const f = () => { this.raf = 0; if (this.fini) return; if (this.image()) this.raf = requestAnimationFrame(f); }; this.raf = requestAnimationFrame(f); } }
  image() {
    const t = horloge(), ecoule = this.t0 == null ? 0.016 : Math.max(0, t - this.t0), dt = Math.min(0.05, ecoule); this.t0 = t; const vit = REDUIT.matches;
    let bouge = false; const U = this.U; U.uInstant.value = t % 100;
    // la caméra a tourné ? les morceaux prennent un peu de retard, comme s'ils pesaient
    const v = this.lireVue(), az = Math.atan2(v.oeil[0], v.oeil[2]); let da = this.az == null ? 0 : az - this.az; da = Math.atan2(Math.sin(da), Math.cos(da)); this.az = az; if (Math.abs(da) > 1e-4) this.tourne = t;
    // on fait tourner le plat vite : les noms et les flèches s'effacent, et se repeignent à la meilleure place dès qu'il ralentit
    this.vitesse = mix(this.vitesse || 0, Math.abs(da) / Math.max(0.004, ecoule), 1 - Math.exp(-ecoule * 14)); const vite = this.ouvert && this.choix < 0 && !vit && this.vitesse > (this.efface ? 0.4 : 1) && this.L.every((x) => x.etape === 'monte' && t - x.debut > 1.4); if (this.efface && !vite) this.replacer = true; this.efface = vite;
    const vivant = !vit && this.ouvert ? 1 - doux(24, 28, t - this.dernier) : 0;   // au bout d'un moment tout se pose, pour la batterie
    if (this.h.pivoter) { this.berce.but = vivant && t - (this.main || -9) > 2.2 && !this.L.some((x) => x.etape === 'decoupe') ? 1 : 0; this.berce.pas(dt); this.phase = (this.phase || 0) + dt * borne(this.berce.x) * 0.62; this.h.pivoter(0.19 * this.berce.x * Math.sin(this.phase)); if (!this.berce.calme()) bouge = true; }
    for (const x of this.L) {
      const e = t - x.debut;
      if (x.etape === 'decoupe') { x.trait = borne(e / 0.5); if (e > 0.42) { x.etape = 'monte'; x.debut += 0.42; } bouge = true; }
      if (x.etape === 'monte') { const k = t - x.debut; x.leve.but = 1; x.onde = vit ? 0 : Math.max(0, 1 - k / 0.9) * doux(0, 0.08, k); x.trait = x.trait > 0 ? 1 + borne((k - 0.05) / 0.5) : 0; x.trace = borne((k - 0.26) / (vit ? 0.01 : 0.62)); if (k < 1.4) bouge = true; }
      if (x.etape === 'attend') { x.leve.but = 0; x.trace = 0; }
      if (x.etape === 'regle') { x.trait = x.vise ? (x.net ? 1.001 : Math.min(1.001, e / 0.42)) : 1.62; if (x.vise && x.trait < 1) bouge = true; }
      if (x.etape === 'range') { x.fin = borne(e / 0.22); x.trait = 0; if (e > 0.12) x.leve.but = 0; if (x.leve.x < 0.06 && x.leve.but === 0 && !x.pose) { x.pose = t; } x.onde = x.pose && !vit ? Math.max(0, 1 - (t - x.pose) / 0.7) * 0.8 : 0; if (e < 1.6) bouge = true; }
      else x.pose = 0;
      const autre = this.choix >= 0 && x.i !== this.choix; x.leve.but = x.etape === 'regle' ? (x.vise && x.trait >= 1 ? 0.5 : 0) : x.etape === 'range' || x.etape === 'attend' || x.etape === 'decoupe' || !x.etape ? 0 : autre ? 0.34 : 1;
      if (vit) { x.leve.x = x.leve.but; x.avant.x = x.avant.but; } x.leve.pas(dt); x.avant.pas(dt); x.balance.v -= da * 3.2; x.balance.pas(dt);
      if (!x.leve.calme() || !x.avant.calme() || !x.balance.calme()) bouge = true;
      this.placerMorceau(x, t, vivant);
      U.uLeve.value[x.i] = Math.max(0, x.leve.x); U.uTrait.value[x.i] = x.trait >= 2 ? 0 : x.trait; U.uOnde.value[x.i] = x.onde;
    }
    const f = this.choix >= 0; this.nuit.but = f ? 0.86 : this.ouvert ? 0.5 : this.regle ? 0.16 : 0; this.flou.but = f ? 0.85 : 0; this.traceNom.but = f ? 1 : 0; if (vit) { this.nuit.x = this.nuit.but; this.flou.x = this.flou.but; this.traceNom.x = this.traceNom.but; }
    this.nuit.pas(dt); this.flou.pas(dt); this.traceNom.pas(dt); U.uNuit.value = borne(this.nuit.x); U.uVoile.value = this.sombre ? 0.62 * doux(0.5, 0.86, this.nuit.x) : 0; U.uFlou.value = borne(this.flou.x); if (!this.nuit.calme() || !this.flou.calme() || !this.traceNom.calme()) bouge = true;
    if (this.ouvert) bouge = this.ranger(dt, t) || bouge; for (const x of this.L) this.placerFleche(x);
    this.placerNom(); this.rendre(); if (this.o.image) this.o.image(this);
    return (this.bouge = bouge || vivant > 0 || (this.tourne && t - this.tourne < 1));
  }
  rendre() { this.h.dessiner(); }

  placerMorceau(x, t, vivant) {
    const { oeil } = this.vue, l = x.leve.x, a = borne(x.avant.x, 0, 1.2); x.o.visible = l > 0.004 || a > 0.004; if (!x.o.visible) { x.p = this.ouvert ? x.c : null; return; }
    const vers = sub(oeil, x.c), plat = unit([vers[0], 0, vers[2]]), axe = [plat[2], 0, -plat[0]], ph = x.i * 2.1, w = vivant * borne(l);
    // ouvert : au-dessus de sa place, un peu penché vers toi
    let p = add(add(x.c, x.up, x.haut * l), x.dehors, x.ecart * l); p = add(p, [0, 1, 0], 0.0022 * w * Math.sin(t * 1.5 + ph));
    let q = qMul(qAxe([0, 1, 0], x.balance.x + 0.07 * w * Math.sin(t * 0.8 + ph)), qAxe(axe, borne(l) * 0.2 + 0.02 * w * Math.sin(t * 1.1 + ph * 1.7)));
    if (a > 0.001) { // gros plan : devant toi, il tourne doucement
      const g = this.gros(x), tour = 0.42 * Math.sin((t - (x.t1 || (x.t1 = t))) * 0.75) * (vivant || 0.0) + 0.0; p = melV(p, g.p, a); q = qMel(q, this.pose(x, tour), borne(a)); if (a < 1) p = add(p, [0, 1, 0], 0.02 * Math.sin(Math.PI * borne(a)));
    } else x.t1 = 0;
    x.p = p; x.q = q; const M = x.o.matrix.elements, N = matrice(p, q, 1); for (let i = 0; i < 16; i++) M[i] = N[i]; x.o.matrixWorldNeedsUpdate = true;
    x.u.uNuitM.value = this.choix >= 0 ? borne(this.nuit.x * 0.95) * (1 - borne(a)) : borne((this.nuit.x - 0.5) * 1.9); x.u.uVoileM.value = this.U.uVoile.value * (this.choix >= 0 ? 1 - borne(a) : 1); x.u.uGonfle.value = doux(0, 0.5, l); x.u.uBord.value = x.etape === 'monte' ? 0.9 * (1 - doux(0.05, 0.75, t - x.debut)) : 0;
  }
  gros(x) { // où se tiennent l'ingrédient choisi et son nom : un bloc centré, l'ingrédient mord sur les lettres
    const { l, h, P, ht, dr, k } = this.vue, m = this.marges(), H = h - m.haut - m.bas, f = this.nomForme || { r: 3, n: 1 }, R = x.m.rayon;
    if (!x.demi || this.guide) { // hauteur, profondeur et largeur du morceau vu de face, puis la part de sa largeur atteinte dès le haut (pendant la visite la caméra tourne autour : la mesure suit)
      const q = this.pose(x, 0), v = x.m.pos, pas = 3 * Math.max(1, Math.floor(v.length / 1200)), Q = []; for (let i = 0; i < v.length; i += pas) { const p = tourne(q, [v[i], v[i + 1], v[i + 2]]); Q.push([Math.abs(dot(p, dr)), dot(p, ht)]); }
      const a = Math.max(...Q.map((p) => p[1])), b = -Math.min(...Q.map((p) => p[1])), c = Math.max(...Q.map((p) => p[0])); const d = [a / R, b / R, c / R, Math.max(...Q.map((p) => (p[1] > a * 0.7 ? p[0] : 0))) / c]; x.demi = x.demi ? x.demi.map((u, i) => mix(u, d[i], 0.2)) : d;
    }
    const [hu, hd, lg, plat] = x.demi, ln = Math.min(l * 0.94, H * (f.n > 1 ? 0.46 : 0.32) * f.r, 760), hn = ln / f.r, s = hn / (f.n * 0.94 + 0.22), txt = hn - 0.46 * s, mord = mix(0.36, 0.18, plat) * s, max = this.pixels * x.m.fin * R / 1.15;   // un morceau large cache moins les lettres
    const r = Math.max(Math.min(l, H) * 0.2, Math.min(l * (this.guide ? 0.4 : 0.44) / lg, (H * 0.97 - txt + mord) / (hu + hd), max)), bloc = txt - mord + (hu + hd) * r, y0 = m.haut + (H - bloc) / 2 - 0.16 * s, w = Math.max(0.045, P[0] * l / 2 * R * k / r);
    return { p: this.espace(l / 2, y0 + 0.16 * s + txt - mord + hu * r, w), w, ln, hn, yn: y0 + hn / 2 };
  }
  pose(x, tour) { const v = sub(this.vue.oeil, x.c), a = unit([v[0], 0, v[2]]); return qMul(qAxe([0, 1, 0], x.balance.x * 1.6 + tour), qAxe([a[2], 0, -a[0]], 0.3)); }
  marges() { return { haut: 52, bas: 12, cote: 14, ...(this.o.marges || {}), ...(this.choix >= 0 ? { bas: Math.max(64, (this.o.marges || {}).bas || 0) } : {}) }; }

  // ---------- les noms : ils cherchent une place libre autour du plat ----------
  ranger(dt, t) {
    const { l, h } = this.vue, m = this.marges(), L = this.L.filter((x) => x.p); let bouge = false; if (!L.length) return false;
    // sur la table, le plat se promène à l'écran : les noms y sont accrochés, et se cachent s'il sort du champ
    const A = this.h.boucle ? this.ecran(this.mil) : [0, 0, 1]; this.hors = A[2] < 0.04 || A[0] < -0.35 * l || A[0] > 1.35 * l || A[1] < -0.2 * h || A[1] > 1.2 * h; this.calque.style.visibility = this.hors ? 'hidden' : ''; if (this.hors) return true;
    if (!this.plan || this.replacer || (t - this.plan > 0.22 && !this.efface) || this.forme !== l + 'x' + h) { const neuf = this.replacer || this.forme !== l + 'x' + h; this.plan = t; this.replacer = false; if (this.forme !== l + 'x' + h) this.serrer(1); this.forme = l + 'x' + h; this.disposer(L, m, neuf, A); }
    for (const x of L) {
      const [px, py] = x.place; if (!(x.x.x === x.x.x) || REDUIT.matches) { x.x.x = px; x.y.x = py; x.x.v = x.y.v = 0; x.saut = 0; }
      if (!x.saut && x.etape === 'monte' && x.trace >= 1 && this.choix < 0 && (Math.hypot(px - x.x.x, py - x.y.x) > 110 || this.efface)) x.saut = t;
      if (x.saut) { bouge = true; if (this.efface && !x.reecrit) x.saut = Math.max(x.saut, t - 0.16); const k = t - x.saut; if (k < 0.16 || (this.efface && !x.reecrit)) { x.fin = borne(k / 0.16); x.trace = 1; } else { if (!x.reecrit) { x.reecrit = 1; x.sens = 0; this.courber(x, L, px + A[0], py + A[1]); x.arc.x = x.sens; x.arc.v = 0; x.x.x = px; x.y.x = py; x.x.v = x.y.v = 0; } x.fin = 0; x.trace = borne((k - 0.16) / 0.5); if (k > 0.66) x.saut = x.reecrit = 0; } }
      if (!x.saut || x.reecrit) { x.x.but = px; x.y.but = py; } x.x.pas(dt); x.y.pas(dt); if (Math.abs(x.x.but - x.x.x) > 0.2 || Math.abs(x.y.but - x.y.x) > 0.2) bouge = true;
      if (!(x.trace > 0) || !(x.arc.x === x.arc.x)) { x.arc.x = x.sens; x.arc.v = 0; } x.arc.but = x.sens; x.arc.pas(dt); if (!x.arc.calme()) bouge = true;
      x.px = x.x.x + A[0]; x.py = x.y.x + A[1]; if (this.h.boucle) { x.px = borne(x.px, m.cote, l - m.cote - x.l); x.py = borne(x.py, m.haut, h - m.bas - x.hh); }
      x.b.style.transform = `translate(${x.px.toFixed(1)}px,${x.py.toFixed(1)}px)`; x.b.classList.toggle('ecrit', x.trace > 0.02 && !(x.saut && !x.reecrit) && x.etape !== 'range' && this.choix < 0);
    }
    return bouge;
  }
  serrer(k) { this.serre = k; this.calque.style.setProperty('--ing-serre', k); }   // des noms plus petits, quand ils sont nombreux
  disposer(L, m, neuf, A) {
    // pendant que la vue bouge les noms tiennent leur place, à l'arrêt ils prennent la meilleure
    const tient = horloge() - (this.tourne || 0) > 0.3 ? 0.3 : 1, { l, h } = this.vue, B = this.bordure.map((p) => this.ecran(p)), tour = coque(B), ys = tour.map((p) => p[1]), haut = Math.min(...ys), bas = Math.max(...ys); this.pres = Math.min(...B.map((q) => q[2]));
    for (const x of L) { x.l = x.b.offsetWidth; x.hh = x.b.offsetHeight; const c = add(add(x.c, x.up, x.haut), x.dehors, x.ecart); x.s = this.ecran(c); this.etendue(x, this.echelle(c)); if (neuf) x.place = null; }
    const sommet = Math.min(haut, ...L.map((x) => x.s[1] - x.dy)), X = 9, pas = L[0].hh * 1.2;
    // places possibles : au-dessus du plat, en dessous, et sur les côtés quand l'écran est large
    // (chaque place a un numéro, pour reconnaître celle qu'un nom occupe déjà)
    const Y = [], hh = L[0].hh, fond = h - m.bas - hh, suit = this.h.boucle;
    if (suit) for (let k = 0, y = Math.min(fond, sommet - hh - 40); k < 4 && y >= m.haut; k++, y -= pas) Y.push([y, 0, k]); else for (let k = 0, y = m.haut; k < 4 && (y < sommet - hh || (L.length > 3 && k < 2)); k++, y += pas) Y.push([y, 0, k]);
    if (!Y.length) Y.push([m.haut, 0, 0]); const dessous = Math.max(m.haut, Math.min(fond, bas + 46));
    for (let k = 0, y = L.length > 3 ? Math.min(dessous, fond - pas) : dessous; k < 3 && y <= fond + 1; k++, y += pas) Y.push([y, 1, 10 + k]);
    const large = l > 700; if (large) for (let k = 1; k < 6; k++) Y.push([mix(sommet, bas, k / 6), 2, 20 + k]);
    const xs = tour.map((p) => p[0]), portee = Math.max(320, (Math.max(...xs) - Math.min(...xs)) * 1.25);
    const cand = (x) => { const o = [], g = m.cote, d = Math.max(g, l - m.cote - x.l); for (const [y, z, n] of Y) for (let k = 0; k < X; k++) { if (z === 2 && k > 2 && k < X - 3) continue; o.push([suit ? borne(A[0] - x.l / 2 + (k / (X - 1) - 0.5) * portee, g, d) : mix(g, d, k / (X - 1)), y, z, n * X + k]); } return o; };
    const attache = (x, [px, py]) => { const cx = px + x.l / 2, cy = py + x.hh / 2; return [borne(x.s[0], px + x.l * 0.2, px + x.l * 0.8), cy < x.s[1] ? py + x.hh : py, cx, cy]; };
    const seul = (x, c) => {
      const [px, py, z] = c, [ax, ay, cx, cy] = attache(x, c), T = bout(x, ax, ay), dx = T[0] - ax, dy = T[1] - ay, D = Math.hypot(dx, dy), ideal = z === 1 ? 150 : 58; let s = Math.abs(D - ideal) * (D < ideal ? 1.5 : 0.45) + Math.abs(dx) * 0.35;
      for (const [a, b] of [[px, py], [px + x.l, py], [px, py + x.hh], [px + x.l, py + x.hh], [cx, cy]]) if (dedansP(tour, a, b)) s += 90;
      for (const q of L) {
        const k = dedansI(q, borne(q.s[0], px, px + x.l), borne(q.s[1], py, py + x.hh)); if (k < 1.25) s += 420 * (1.25 - k); if (q === x) continue;
        let m = 9; for (let i = 0; i < 7; i++) m = Math.min(m, dedansI(q, ax + dx * i / 6, ay + dy * i / 6)); if (m < 0.95) s += (q.s[2] < x.s[2] ? 240 : 110) * Math.min(1, (0.95 - m) * 3); }
      let sur = 0; for (let i = 0; i < 8; i++) if (dedansP(tour, ax + dx * (i + 0.5) / 8, ay + dy * (i + 0.5) / 8)) sur++; s += sur / 8 * D * 0.35;   // une flèche ne barre pas l'assiette
      if (x.place) s += tient * (Math.min(34, 0.3 * Math.hypot(px - A[0] - x.place[0], py - A[1] - x.place[1])) - (c[3] === x.place[3] ? 50 : 0)); return s;
    };
    const dessus = (a, p, b, q) => Math.max(p[0] - q[0] - b.l, q[0] - p[0] - a.l) < 16 && Math.max(p[1] - q[1] - b.hh, q[1] - p[1] - a.hh) < 4;   // deux noms l'un sur l'autre
    const trait = (x, c) => c.trait || (c.trait = this.points(this.courbe(x, c[0], c[1], x.s, this.sens(x, L, c[0], c[1])).P, 10));   // la flèche telle qu'elle sera peinte
    const deux = (a, p, b, q) => {
      let s = dessus(a, p, b, q) ? 1200 : 0; const A = trait(a, p), C = trait(b, q); if (seCroisent(A, C)) s += 420;
      if (p[2] === q[2] && Math.abs(p[1] - q[1]) < 6) s += 14; if (surNom(A, q, b)) s += 700; if (surNom(C, p, a)) s += 700; return s;
    };
    // on garde les meilleures places de chaque nom (en haut et ailleurs), puis on essaie toutes les combinaisons
    const n = L.length, [kh, kb] = n < 4 ? [9, 7] : n < 5 ? [6, 4] : n < 6 ? [4, 3] : [3, 2], enHaut = Math.max(1, Math.ceil(n * 0.6));
    // (bien réparties : deux places voisines ne servent à rien si un autre nom est déjà à côté)
    const garder = (t, k) => { const o = []; for (const ecart of [2, 0]) for (const q of t) if (o.length < k && !o.includes(q) && o.every((r) => !ecart || r.c[1] !== q.c[1] || Math.abs(r.c[3] % X - q.c[3] % X) >= ecart)) o.push(q); return o; };
    const T = L.map((x) => cand(x).map((c) => ({ c, s: seul(x, c) })).sort((a, b) => a.s - b.s)), O = T.map((t) => garder(t.filter((q) => q.c[2] === 0), kh).concat(garder(t.filter((q) => q.c[2] !== 0), kb)).sort((a, b) => a.s - b.s));
    const paire = L.map((x, i) => L.map((y, j) => (j < i ? O[i].map((p) => O[j].map((q) => deux(x, p.c, y, q.c))) : null))), reste = new Array(n + 1).fill(0); for (let i = n - 1; i >= 0; i--) reste[i] = reste[i + 1] + O[i][0].s;
    const ch = new Array(n).fill(0); let mieux = null;
    const essai = (i, s, hauts) => {
      if (mieux && s + reste[i] >= mieux.s) return; if (i === n) { mieux = { s, ch: ch.slice() }; return; }
      O[i].forEach((q, k) => { ch[i] = k; let c = s + q.s; for (let j = 0; j < i; j++) c += paire[i][j][k][ch[j]]; const g = hauts + (q.c[2] === 0 ? 1 : 0); if (!large && q.c[2] === 0 && g > enHaut) c += 130; essai(i + 1, c, g); });
    };
    essai(0, 0, 0);
    const R = O.map((o, i) => o[mieux.ch[i]]), cout = (i, q) => R.reduce((s, r, j) => (j === i ? s : s + deux(L[i], q.c, L[j], r.c)), q.s) + (!large && q.c[2] === 0 && R.filter((r, j) => j !== i && r.c[2] === 0).length >= enHaut ? 130 : 0);
    for (let k = 0, encore = true; k < 3 && encore; k++) { encore = false; R.forEach((r, i) => { let m = r, c = cout(i, r); for (const q of T[i]) { if (q.s >= c) break; const d = cout(i, q); if (d < c - 1) { m = q; c = d; } } if (m !== r) { R[i] = m; encore = true; } }); }
    if (this.serre > 0.7 && L.some((x, i) => L.some((y, j) => j < i && dessus(x, R[i].c, y, R[j].c)))) { this.serrer(this.serre - 0.08); return this.disposer(L, m, true, A); }
    L.forEach((x, i) => { const [px, py, z, n] = R[i].c; if (!x.place || x.place[3] !== n) x.sens = 0; x.place = [px - A[0], py - A[1], z, n]; this.courber(x, L, px, py); });
  }
  etendue(x, e) { // la silhouette du morceau à l'écran, dans sa pose : demi-hauteur, et rayon dans chaque direction
    const { dr, ht } = this.vue, v = x.m.pos, n = v.length / 3, pas = 3 * Math.max(1, Math.floor(n / 300)), q = x.q || [0, 0, 0, 1], T = new Float32Array(COTES); let b = 0;
    for (let i = 0; i < v.length; i += pas) { const p = tourne(q, [v[i], v[i + 1], v[i + 2]]), u = dot(p, dr) * e, w = -dot(p, ht) * e, k = Math.floor((Math.atan2(w, u) / 2 / Math.PI + 1) * COTES) % COTES; b = Math.max(b, Math.abs(w)); T[k] = Math.max(T[k], Math.hypot(u, w)); }
    x.dy = Math.max(8, b); x.tour = T.map((r, k) => Math.max(8, r || (T[(k + 1) % COTES] + T[(k + COTES - 1) % COTES]) / 2));
  }
  /* La flèche à l'écran, du nom posé en (bx, by) à l'ingrédient dont le centre est en s : les 4 points de sa courbe.
     sens : de quel côté elle se courbe (1 ou -1). */
  courbe(x, bx, by, s, sens) {
    // départ au bord du nom, du côté de l'ingrédient
    const w = x.l, hh = x.hh, cx = bx + w / 2, cy = by + hh / 2; let dx = s[0] - cx, dy = s[1] - cy; const cote = Math.abs(dx) > w * 0.5 + 34 && Math.abs(dy) < Math.max(hh * 2.2, Math.abs(dx) * 0.5); let D, n;
    if (cote) { D = [dx > 0 ? bx + w + 9 : bx - 9, cy + 1]; n = [Math.sign(dx), 0.12 * Math.sign(dy)]; } else { D = [borne(s[0], bx + w * 0.22, bx + w * 0.78), dy > 0 ? by + hh + 3 : by - 4]; if (Math.abs(s[0] - D[0]) < 12) D[0] = borne(D[0] + (cx > this.vue.l / 2 ? 1 : -1) * w * 0.2, bx + 8, bx + w - 8); n = [0.25 * Math.sign(dx), Math.sign(dy)]; }
    dx = s[0] - D[0]; dy = s[1] - D[1]; const d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d, r = versBord(x, -ux, -uy) * 0.8, k = d * 0.42, A = [s[0] - ux * r, s[1] - uy * r];
    return { d, naturel: dx * (dy > 0 ? 1 : -1) >= 0 ? 1 : -1, P: [D, [D[0] + n[0] * k, D[1] + n[1] * k], [A[0] - ux * k * 0.7 - uy * sens * k * 0.75, A[1] - uy * k * 0.7 + ux * sens * k * 0.75], A] };
  }
  /* La flèche se courbe du côté où elle passe le plus loin des autres ingrédients, sans sortir de l'écran. */
  sens(x, L, bx, by, c = this.courbe(x, bx, by, x.s, 1).naturel) {
    const libre = (c) => { let m = 9; this.points(this.courbe(x, bx, by, x.s, c).P, 12).forEach((q, i) => { if (!i || i === 12) return; for (const y of L) if (y !== x) m = Math.min(m, dedansI(y, q[0], q[1])); if (q[0] < 8 || q[0] > this.vue.l - 8) m = Math.min(m, 0.4); }); return m; };
    const m = libre(c); return m < 1.1 && libre(-c) > m + 0.15 ? -c : c;
  }
  courber(x, L, bx, by) { x.sens = this.sens(x, L, bx, by, x.sens || undefined); }
  points(P, n) { return Array.from({ length: n + 1 }, (_, i) => { const t = i / n, u = 1 - t, a = u * u * u, b = 3 * u * u * t, e = 3 * u * t * t, f = t * t * t; return [0, 1].map((j) => a * P[0][j] + b * P[1][j] + e * P[2][j] + f * P[3][j]); }); }
  placerFleche(x) {
    const vis = !this.hors && x.trace > 0 && x.fin < 1 && x.p && x.place && x.avant.x < 0.6 && (this.choix < 0 || x.voile > 0.01); x.voile = REDUIT.matches ? (this.choix < 0 ? 1 : 0) : borne(mix(x.voile == null ? 1 : x.voile, this.choix < 0 ? 1 : 0, 0.28)); for (const f of x.traits) f.visible = !!vis && x.voile > 0; if (!vis) return;
    if (!(x.arc.x === x.arc.x)) x.arc.x = x.sens;
    // les quatre points de l'écran, remis à leur profondeur : le départ est devant le plat, l'arrivée juste au-dessus de l'ingrédient
    const v = this.vue, s = this.ecran(x.p), e = this.echelle(x.p), { P, d } = this.courbe(x, x.px, x.py, s, x.arc.x), z = s[2], larg = 4.1 * this.style.trait / e, za = Math.max(0.045, z - x.m.rayon * 0.62 * v.k), pres = Math.max(0.05, Math.min(z - 0.012 * v.k, this.pres - 0.035 * v.k));
    const [Dp, P1, P2, A] = [pres, Math.max(0.045, mix(pres, z, 0.22) - 0.03 * v.k), Math.max(0.045, za - 0.028 * v.k), za].map((w, i) => this.espace(P[i][0], P[i][1], w));
    const U = x.uf; [Dp, P1, P2, A].forEach((p, i) => U.uP.value[i].set(...p)); U.uOeil.value.set(...v.oeil); U.uLarg.value = larg; U.uLoin.value = z; U.uTete.value = Math.min(21, 12 + d * 0.06) * (this.style.net ? 0.62 : 1) / e; U.uTrace.value = x.trace; U.uFin.value = x.fin; U.uRatio.value = Math.max(9, d / 4.4); U.uAlpha.value = x.voile;
  }
  // ---------- le nom en grand ----------
  peindreNom(nom) {
    const o = this.o, c = document.createElement('canvas'), x = c.getContext('2d'), q = window.Lettrage ? this.style : o, pol = q.police || '"Figtree", system-ui, sans-serif', gr = q.gras || 800, esp = q.espace == null ? 0.02 : q.espace, txt = q.capitales === false ? nom : nom.toLocaleUpperCase('fr'), T = 200, L = 1500, anime = q.danse, teinte = q.or || o.encre || '#fff';
    const mots = txt.split(/\s+/), regle = (t, s) => { x.font = `${gr} ${s}px ${pol}`; try { x.letterSpacing = esp * s + 'px'; } catch { } return x.measureText(t).width; };
    let lignes = [txt]; if (mots.length > 1) { let b = null; for (let i = 1; i < mots.length; i++) { const a = mots.slice(0, i).join(' '), z = mots.slice(i).join(' '), m = Math.max(regle(a, T), regle(z, T)); if (!b || m < b.m) b = { m, l: [a, z] }; } if (regle(txt, T) > T * 5.4) lignes = b.l; }
    const s = Math.min(420, T * L / Math.max(...lignes.map((t) => regle(t, T)))), hl = s * 0.94; c.width = Math.ceil(Math.max(...lignes.map((t) => regle(t, s))) + s * (anime ? 0.34 : 0.12)); c.height = Math.ceil(hl * lignes.length + s * (anime ? 0.36 : 0.22));
    lignes.forEach((t, i) => { regle(t, s); if (anime) { Lettrage.dessiner(x, t, c.width / 2, s * 0.96 + i * hl, s, teinte); return; } x.fillStyle = teinte; x.textBaseline = 'alphabetic'; const w = x.measureText(t).width; x.fillText(t, (c.width - w) / 2 + esp * s / 2, s * 0.86 + i * hl); }); if (anime) Lettrage.frotter(x, s);
    const K = this.h.K, te = new K.Texture(c); te.needsUpdate = true; te.anisotropy = 4; const m = this.nom.material; if (m.uniforms.uTexte.value) m.uniforms.uTexte.value.dispose(); m.uniforms.uTexte.value = te; m.uniforms.uRatio.value = c.width / c.height; this.nomForme = { r: c.width / c.height, n: lignes.length }; if (this.traceNom.but === 1) { this.traceNom.x = 0; this.traceNom.v = 0; }
  }
  placerNom() {
    const n = this.nom; n.visible = this.traceNom.x > 0.01 && !!this.nomForme; if (!n.visible) return; const x = this.L[this.choix] || this.L.find((q) => q.avant.x > 0.05); if (!x) { n.visible = false; return; }
    const { l, P, dr, ht, av, k } = this.vue, g = this.gros(x), w = g.w + x.m.rayon * 1.25 * k, L = g.ln / (P[0] * l / 2 / w) / k, A = L / this.nomForme.r, p = this.espace(l / 2, g.yn, w), M = n.matrix.elements;
    [dr, ht, av].forEach((a, i) => { const s = i === 0 ? L : i === 1 ? A : 1; M[4 * i] = a[0] * s; M[4 * i + 1] = a[1] * s; M[4 * i + 2] = a[2] * s; M[4 * i + 3] = 0; }); M[12] = p[0]; M[13] = p[1]; M[14] = p[2]; M[15] = 1; n.matrixWorldNeedsUpdate = true;
    n.material.uniforms.uTrace.value = borne(this.traceNom.x); n.material.uniforms.uAlpha.value = this.choix >= 0 ? 1 : borne(this.traceNom.x * 1.6);
  }
}

// ---------- géométrie de l'écran ----------
const COTES = 20, versBord = (x, ux, uy) => { const a = (Math.atan2(uy, ux) / 2 / Math.PI + 1) * COTES - 0.5, k = Math.floor(a); return mix(x.tour[k % COTES], x.tour[(k + 1) % COTES], a - k); };   // du centre de l'ingrédient à son bord, dans cette direction
const dedansI = (q, x, y) => { const dx = x - q.s[0], dy = y - q.s[1]; return Math.hypot(dx, dy) / versBord(q, dx, dy); };   // moins de 1 : dans l'ingrédient
function bout(x, ax, ay) { const dx = x.s[0] - ax, dy = x.s[1] - ay, d = Math.hypot(dx, dy) || 1, r = Math.min(d * 0.9, versBord(x, -dx / d, -dy / d) * 0.86); return [x.s[0] - dx / d * r, x.s[1] - dy / d * r]; }
function coque(P) { const p = P.map((q) => [q[0], q[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]), c = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), f = (L) => { const r = []; for (const q of L) { while (r.length > 1 && c(r[r.length - 2], r[r.length - 1], q) <= 0) r.pop(); r.push(q); } r.pop(); return r; }; return f(p).concat(f(p.reverse())); }
function dedansP(P, x, y) { let d = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > y) !== (P[j][1] > y) && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) d = !d; return d; }
function surNom(T, [x, y], e) { return T.some(([u, v]) => u > x - 5 && u < x + e.l + 5 && v > y - 3 && v < y + e.hh + 3); }   // la flèche T passe-t-elle sur le nom e, posé en (x, y) ?
function seCroisent(A, B) { for (let i = 1; i < A.length; i++) for (let j = 1; j < B.length; j++) if (croise(A[i - 1], A[i], B[j - 1], B[j])) return true; return false; }
function croise(a, b, c, d) { const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])); return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b); }
function bordure(pos, mi, ma) { const N = 28, R = Array.from({ length: N }, () => [0, null]), cx = (mi[0] + ma[0]) / 2, cz = (mi[2] + ma[2]) / 2; for (let i = 0; i < pos.length; i += 3) { const x = pos[i] - cx, z = pos[i + 2] - cz, r = x * x + z * z, k = Math.floor((Math.atan2(z, x) / Math.PI / 2 + 0.5) * N) % N; if (r > R[k][0]) R[k] = [r, [pos[i], 0, pos[i + 2]]]; } return R.flatMap(([, p]) => (p ? [[p[0], mi[1], p[2]], [p[0], mi[1] + (ma[1] - mi[1]) * 0.7, p[2]]] : [])); }
function relief(K, pos, mi, ma) {
  const n = 96, H = new Float32Array(n * n), lx = ma[0] - mi[0], lz = ma[2] - mi[2]; for (let i = 0; i < pos.length; i += 3) { const x = Math.min(n - 1, Math.floor((pos[i] - mi[0]) / lx * n)), z = Math.min(n - 1, Math.floor((pos[i + 2] - mi[2]) / lz * n)), k = z * n + x; if (pos[i + 1] > H[k]) H[k] = pos[i + 1]; }
  for (let r = 0; r < 3; r++) { const A = H.slice(); for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) { let s = 0, q = 0; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const u = x + a, w = z + b; if (u >= 0 && w >= 0 && u < n && w < n && A[w * n + u] > 0) { s += A[w * n + u]; q++; } } if (q > 2) H[z * n + x] = Math.max(s / q, A[z * n + x] ? A[z * n + x] * 0.5 : 0); } }
  const D = new Uint8Array(n * n * 4); for (let i = 0; i < n * n; i++) { D[4 * i] = Math.round(255 * H[i] / ma[1]); D[4 * i + 3] = 255; } const t = new K.Texture({ data: D, width: n, height: n }); t.isDataTexture = true; t.flipY = false; t.generateMipmaps = false; t.minFilter = 1006; t.magFilter = 1006; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}
function tableau(a) { if (a.isInterleavedBufferAttribute || a.normalized || !(a.array instanceof Float32Array)) { const k = a.itemSize, T = new Float32Array(a.count * k); for (let i = 0; i < a.count; i++) { T[k * i] = a.getX(i); T[k * i + 1] = a.getY(i); if (k > 2) T[k * i + 2] = a.getZ(i); } return T; } return new Float32Array(a.array); }
function rgb(c) { const x = document.createElement('canvas').getContext('2d'); x.fillStyle = c; const h = x.fillStyle; const m = /^#(..)(..)(..)$/.exec(h); return m ? [1, 2, 3].map((i) => parseInt(m[i], 16) / 255) : [1, 1, 1]; }
const srgb = rgb, lineaire = (c) => rgb(c).map((x) => (x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)));

// ---------- dans <model-viewer> ----------
function surViewer(mv, liste, o = {}) {
  const sym = Object.getOwnPropertySymbols(mv).find((s) => s.description === 'scene'), sc = sym && mv[sym]; if (!sc) return null;
  let maille = null, shader = null; sc.traverse((x) => { if (x.isMesh && x.material && x.material.isMeshStandardMaterial && (!maille || x.geometry.attributes.position.count > maille.geometry.attributes.position.count)) maille = x; if (x.isMesh && x.material && x.material.isShaderMaterial) shader = x.material.constructor; });
  if (!maille || !shader || !maille.material.map) return null;
  const K = { V3: maille.position.constructor, V4: class { constructor(x, y, z, w) { this.isVector4 = true; this.x = x; this.y = y; this.z = z; this.w = w; } toArray(a = [], i = 0) { a[i] = this.x; a[i + 1] = this.y; a[i + 2] = this.z; a[i + 3] = this.w; return a; } clone() { return new this.constructor(this.x, this.y, this.z, this.w); } }, Maille: maille.constructor, Geometrie: maille.geometry.constructor, Attribut: maille.geometry.attributes.position.constructor, Shader: shader, Texture: maille.material.map.constructor };
  let base = 0, virage = 0, balance = 0; const orienter = () => mv.resetTurntableRotation(base + virage + balance), caler = () => { base = mv.turntableRotation || 0; virage = 0; }, boite = o.boite || mv.parentElement, v = new Vitrine({ K, maille, parent: maille.parent, camera: () => sc.getCamera(), dessiner: () => sc.queueRender(), boite, pivoter: o.pivoter === false ? null : (a) => { balance = a; orienter(); } }, liste, o);
  const ouvrir = v.ouvrir.bind(v); v.ouvrir = (q) => { if (!v.pret || v.ouvert) return; if (mv.autoRotate) v.tournait = true; mv.autoRotate = false; caler(); ouvrir(q); };
  const choisir = v.choisir.bind(v); v.choisir = (i) => { if (!v.ouvert) { mv.autoRotate = false; caler(); } choisir(i); };
  v.virer = (a) => { virage = a; orienter(); v.rendre(); };   // le plat fermé tourne sur lui-même (radians)
  // un toucher court choisit, un glissé tourne le plat (et le toucher ne décale plus la vue, ce que la visionneuse fait d'office)
  mv.disableTap = true;
  let d = null; const ac = v.sensible = new AbortController(), s = { signal: ac.signal };
  mv.addEventListener('pointerdown', (e) => { d = d ? null : { x: e.clientX, y: e.clientY, t: performance.now() }; }, s); mv.addEventListener('pointercancel', () => { d = null; }, s);
  mv.addEventListener('pointerup', (e) => {
    const a = d; d = null; if (!a || !v.pret || o.tactile === false || Math.hypot(e.clientX - a.x, e.clientY - a.y) > 9 || performance.now() - a.t > 450) return;
    if (!v.ouvert) { if (mv.positionAndNormalFromPoint(e.clientX, e.clientY)) v.ouvrir(); return; }
    if (v.choix >= 0) return v.choisir(v.choix); const i = v.sous(e.clientX, e.clientY); if (i >= 0) v.choisir(i);
  }, s);
  mv.addEventListener('camera-change', (e) => { if (e.detail && e.detail.source === 'user-interaction') v.toucher(); else if (v.pret && (v.ouvert || v.regle)) v.reveiller(); }, s);
  return v;
}

// ---------- dans une scène three.js (mode caméra) ----------
/* h : { objet (le plat), camera, boite }. La page appelle image() à chaque image tant que v.ouvert ou v.bouge est vrai. */
function dansScene(THREE, h, liste, o = {}) {
  let maille = null; h.objet.traverse((x) => { if (x.isMesh && x.material && x.material.map && (!maille || x.geometry.attributes.position.count > maille.geometry.attributes.position.count)) maille = x; }); if (!maille) return null;
  const K = { V3: THREE.Vector3, V4: THREE.Vector4, Maille: THREE.Mesh, Geometrie: THREE.BufferGeometry, Attribut: THREE.BufferAttribute, Shader: THREE.ShaderMaterial, Texture: THREE.Texture };
  return new Vitrine({ K, maille, parent: maille.parent, camera: () => h.camera, dessiner() {}, boite: h.boite, boucle: true }, liste, o);
}

/* Toute la mise en scène d'une fiche : le plat arrive, s'ouvre, le bouton et les mots de la description suivent.
   o : { id, description, desc (élément), bouton (élément), depart: [azimut, inclinaison], repos, ouvert (cadrages), …réglages de la vitrine } */
// À quelle échelle la visionneuse va montrer un plat (pixels pour une unité de tangente), avant même de l'avoir chargé.
// [R, H] : rayon et hauteur du plat ; forme : le rapport calculé par la visionneuse, s'il est déjà connu.
function echelle(mv, [R, H], forme) { const t = Math.tan(15 * Math.PI / 180), dist = Math.hypot(R, H / 2) / Math.sin(15 * Math.PI / 180), ideal = forme || R / (dist - H * 0.1) / t; return mv.clientHeight / 2 / (t * Math.max(1, ideal * mv.clientHeight / mv.clientWidth)); }
function fiche(mv, o) {
  const F = { v: null, fini: false }, B = o.bouton, repos = o.repos || mv.getAttribute('camera-orbit') || 'auto 55deg auto', deg = (x) => x * Math.PI / 180, cadre = { phi: 63, rayon: 103, haut: 0.01, ...(o.ouvert || {}) };
  let jeton = 0, minuterie = 0, tours = 0, touche = -1e9, enVisite = false;
  const viser = (a, phi, r, dy) => { mv.interpolationDecay = 170; mv.cameraTarget = dy ? `auto ${(F.cy + dy).toFixed(4)}m auto` : 'auto auto auto'; mv.cameraOrbit = `${a}rad ${phi}deg ${r}%`; clearTimeout(F.dc); F.dc = setTimeout(() => { mv.interpolationDecay = 50; }, 1600); };
  const cadrerOuvert = () => { const c = mv.getCameraOrbit(), y = mv.turntableRotation || 0; viser(F.v.meilleurAngle(c.theta - y, deg(cadre.phi)) + y, cadre.phi, cadre.rayon, cadre.haut); };
  const change = (v) => { if (o.desc) for (const m of o.desc.querySelectorAll('.ing-mot')) m.classList.toggle('vu', +m.dataset.i === v.choix); if (!B) return; const g = v.choix >= 0; B.setAttribute('aria-pressed', v.ouvert); B.classList.toggle('retour', g); const t = g ? 'Tout le plat' : 'Ingrédients'; if (B.textContent !== t) B.textContent = t; };
  F.basculer = () => { const v = F.v; if (!v || !v.pret) return; if (v.choix >= 0) return v.choisir(v.choix); if (v.ouvert) { v.fermer(); viser(mv.getCameraOrbit().theta, 55, 100, 0); } else v.ouvrir(); };

  /* La visite : tant que personne ne touche l'écran, le plat se montre tout seul. La caméra va voir chaque ingrédient de près,
     le plat se referme, fait un tour complet (le scan, tel quel), puis se rouvre. Au premier geste tout s'arrête sur place et
     le client a la main ; après un moment de calme la visite reprend. Deux passages au plus, ensuite le plat se repose ouvert.
     Idée reprise du skill « teardown » (github.com/elvarofficial/teardown, licence MIT) ; le code est le nôtre. */
  const occupe = () => !mv.clientWidth || document.hidden || /session-started|object-placed/.test(mv.getAttribute('ar-status') || '');   // fiche fermée, page cachée, plat posé sur la table
  const plusTard = () => { clearTimeout(minuterie); minuterie = F.fini || REDUIT.matches ? 0 : setTimeout(visiter, CALME * 1000); };
  const arreter = () => { jeton++; clearTimeout(minuterie); if (!enVisite) return; enVisite = false; if (F.v) F.v.guider(false); };
  const main = () => {   // un geste : la caméra s'arrête où elle est
    touche = horloge(); if (!F.v || !mv.clientWidth) return; tours = 0;
    if (enVisite) { const c = mv.getCameraOrbit(); clearTimeout(F.dc); mv.interpolationDecay = 50; mv.cameraOrbit = `${c.theta}rad ${c.phi}rad ${c.radius}m`; }
    arreter(); plusTard();
  };
  const ecoute = new AbortController(); for (const n of ['pointerdown', 'wheel', 'keydown']) addEventListener(n, main, { capture: true, passive: true, signal: ecoute.signal });
  document.addEventListener('visibilitychange', () => { if (document.hidden) arreter(); else if (F.v) plusTard(); }, { signal: ecoute.signal });
  const ecartAngle = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
  const cote = (x) => { const v = F.v, a = x.c[0] - v.mil[0], b = x.c[2] - v.mil[2]; return Math.hypot(a, b) < v.taille * 0.08 ? null : Math.atan2(a, b); };   // de quel côté du plat il est ; null : au milieu
  const parcours = () => { const reste = [...F.v.L], suite = []; let a = mv.getCameraOrbit().theta - (mv.turntableRotation || 0); while (reste.length) { const loin = (x) => { const c = cote(x); return c == null ? 0 : Math.abs(ecartAngle(c, a)); }; reste.sort((x, y) => loin(x) - loin(y)); const x = reste.shift(), c = cote(x); if (c != null) a = c; suite.push(x); } return suite; };   // de proche en proche, sans aller-retour
  const allerVoir = (x) => { const c = cote(x); if (c == null) return; const a = mv.getCameraOrbit().theta; viser(a + ecartAngle(c + (mv.turntableRotation || 0), a), cadre.phi, cadre.rayon, cadre.haut); };
  const visiter = async () => {
    const v = F.v; clearTimeout(minuterie); if (!v || !v.pret || F.fini || REDUIT.matches || tours >= TOURS) return; if (occupe()) return plusTard();
    const n = ++jeton, moi = () => n === jeton && !F.fini && F.v === v, pause = (s) => new Promise((ok) => { minuterie = setTimeout(() => { if (!moi()) return ok(false); if (occupe()) { arreter(); plusTard(); return ok(false); } ok(true); }, s * 1000); });
    const lire = 1.8 + 0.4 * v.L.length, ouvrir = () => { v.ouvrir(); return pause(1.4 + 0.3 * v.L.length + lire); };
    enVisite = true; v.guider(true);
    if (!v.ouvert) { if (!await ouvrir()) return; } else if (v.choix >= 0) { v.choisir(-1); if (!await pause(lire)) return; } else if (!await pause(v.L.some((x) => x.trace < 1) ? 1.4 + 0.3 * v.L.length + lire : 0.1)) return;
    for (;;) {
      for (const x of parcours()) { allerVoir(x); v.choisir(x.i); if (!await pause(3.4)) return; }
      v.choisir(-1); cadrerOuvert(); if (!await pause(lire)) return; if (++tours >= TOURS) break;
      v.fermer(); viser(mv.getCameraOrbit().theta, 55, 110, 0); if (!await pause(1.3)) return;
      const t0 = horloge(); await new Promise((ok) => { const f = () => { if (!moi() || occupe()) return ok(); const k = borne((horloge() - t0) / 8); v.virer(2 * Math.PI * doux(0, 1, k)); if (k < 1) requestAnimationFrame(f); else ok(); }; f(); });
      if (!await pause(0.4) || !await ouvrir()) return;
    }
    arreter();
  };

  F.finir = () => { F.fini = true; arreter(); ecoute.abort(); clearTimeout(F.dc); if (F.v) { F.v.detruire(); F.v = null; } if (B) { B.hidden = true; B.onclick = null; } mv.cameraTarget = 'auto auto auto'; mv.interpolationDecay = 50; };
  F.reprendre = (depart) => { arreter(); F.v && F.v.remettre(); return jouer(depart); };
  const jouer = async (depart) => {
    arreter(); tours = 0; const debut = horloge();
    const c = mv.getCameraOrbit(); mv.autoRotate = false; mv.resetTurntableRotation(0); mv.cameraTarget = 'auto auto auto'; if (!REDUIT.matches) { mv.cameraOrbit = depart ? `${depart[0]}deg ${depart[1]}deg ${depart[2] ? depart[2].toFixed(4) + 'm' : '100%'}` : `${c.theta - 0.9}rad ${Math.max(0.3, c.phi - 0.35)}rad 104%`; mv.jumpCameraToGoal(); }
    const t0 = performance.now(); if (!F.pret) F.pret = (async () => { const l = await (o.liste || charger(o.id)); if (F.fini || !l.length) return null; F.cy = mv.getCameraTarget().y; const v = surViewer(mv, l, { ...o, change }); if (!v) return null; F.v = v; const ou = v.ouvrir; v.ouvrir = (q) => { if (v.pret && !v.ouvert) cadrerOuvert(); ou(q); }; const to = v.toucher; v.toucher = () => { to.call(v); main(); }; await v.preparer(); F.l = l; return v; })().catch((e) => { console.error(e); return null; });
    await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))); if (F.fini) return; if (!depart || REDUIT.matches) { mv.interpolationDecay = 150; mv.cameraOrbit = repos; }
    const v = await F.pret; if (F.fini || !v) { mv.cameraOrbit = repos; mv.autoRotate = !!o.tourne; return null; }
    if (o.desc) lier(o.desc, o.description, F.l, (i) => v.choisir(i)); if (B) { B.hidden = false; B.onclick = F.basculer; } await new Promise((ok) => setTimeout(ok, Math.max(0, (o.attente || 650) - (performance.now() - t0)))); if (F.fini) return v;
    if (!v.ouvert) v.ouvrir({ retard: 0.35 }); if (touche > debut) plusTard(); else visiter(); return v;
  };
  F.jouer = jouer; return F;
}

// Relie la description aux ingrédients : toucher « poulet » dans le texte le fait sortir du plat.
function lier(el, texte, liste, action) {
  const T = (texte || '').normalize('NFC'), sans = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''), plat = sans(T).length === T.length ? sans(T) : T.toLowerCase(), trouves = [];
  liste.forEach((e, i) => { const mots = sans((e.nom || '').normalize('NFC')).trim().split(/\s+/).filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[sx]$/, '') + '[sx]?'); if (!mots.length) return; const r = new RegExp('(^|[^a-z0-9œ])(' + mots.join('\\s+') + ')(?![a-z0-9œ])').exec(plat); if (r) { const d = r.index + r[1].length; if (!trouves.some((x) => d < x.f && d + r[2].length > x.d)) trouves.push({ d, f: d + r[2].length, i }); } });
  trouves.sort((a, b) => a.d - b.d); el.textContent = ''; let p = 0;
  trouves.forEach((x) => { el.append(T.slice(p, x.d)); const b = document.createElement('span'); b.className = 'ing-mot'; b.dataset.i = x.i; b.tabIndex = 0; b.setAttribute('role', 'button'); b.textContent = T.slice(x.d, x.f); b.onclick = () => action(x.i); b.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); action(x.i); } }; el.append(b); p = x.f; });
  el.append(T.slice(p));
}

const CSS = `
.ing-calque{position:absolute;inset:0;pointer-events:none;z-index:2;overflow:hidden}
.ing-nom{position:absolute;left:0;top:0;border:0;background:none;padding:6px 4px;margin:0;color:var(--ing-encre,#fff);font:var(--ing-gras,800) calc(var(--ing-taille,17px)*var(--ing-serre,1))/1.05 var(--ing-police,"Figtree",system-ui,sans-serif);letter-spacing:var(--ing-espace,.12em);text-transform:var(--ing-casse,uppercase);white-space:nowrap;text-shadow:var(--ing-ombre,none);pointer-events:none;min-height:0;-webkit-tap-highlight-color:transparent}
.ing-nom span{display:block;opacity:0;clip-path:inset(-20% 100% -20% 0);transition:clip-path .16s ease-in,opacity .16s}
.ing-nom.ecrit{pointer-events:auto}
.ing-nom.ecrit span{opacity:1;clip-path:inset(-30% -10% -30% -6%);transition:clip-path .5s cubic-bezier(.16,1,.3,1),opacity .1s}
.ing-nom::after{content:"";position:absolute;inset:-10px -8px}
.ing-nom:focus-visible{outline:2px solid currentColor;outline-offset:3px}
.ing-legende{position:absolute;left:8px;right:8px;bottom:6px;z-index:3;display:grid;grid-template-columns:48px 1fr 48px;align-items:center;gap:6px;color:var(--ing-encre,#fff);animation:ing-vient .45s cubic-bezier(.16,1,.3,1) both}
.ing-legende[hidden]{display:none}
.ing-legende p{margin:0;text-align:center;font:400 16px/1.35 var(--ing-police-texte,"Figtree",system-ui,sans-serif);text-wrap:balance;color:inherit}
.ing-legende.seul .ing-fl{visibility:hidden}
.ing-fl{width:48px;height:48px;border:0;background:none;color:inherit;padding:12px;border-radius:50%}
.ing-fl svg{display:block;width:24px;height:24px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.ing-fl:focus-visible{outline:2px solid currentColor;outline-offset:-4px}
.ing-mot{cursor:pointer;text-decoration:underline;text-decoration-thickness:1.5px;text-underline-offset:4px;text-decoration-color:color-mix(in srgb,currentColor 45%,transparent)}
.ing-mot:focus-visible{outline:2px solid currentColor;outline-offset:3px}
.ing-mot.vu{text-decoration-color:currentColor;text-decoration-thickness:3px}
.ing-main{font-size:14px;opacity:.8}
.ing-lu{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
@keyframes ing-vient{from{opacity:0;transform:translateY(10px)}}
@media (prefers-reduced-motion:reduce){.ing-nom span,.ing-nom.ecrit span,.ing-legende{transition:none;animation:none}}`;
const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);

// Les noms sont lettrés comme les titres de la carte, quand elle a un lettrage (lib/lettrage.js).
const dit = (tu, vous) => (window.Lettrage ? Lettrage.dit(tu, vous) : vous);
const ecrireNom = (el, nom) => { if (window.Lettrage) Lettrage.ecrire(el, nom); else el.textContent = nom; };

async function charger(id, base = '') { try { const r = await fetch(base + 'plats/etiquettes/' + encodeURIComponent(id) + '.json?' + Date.now(), { cache: 'no-store' }); if (!r.ok) return []; const l = await r.json(); return Array.isArray(l) ? l.filter((e) => e && e.nom && (e.pts || e.pos)) : []; } catch { return []; } }

window.Ingredients = { charger, surViewer, dansScene, fiche, echelle, lier, Vitrine, calculer, lirePhoto, zone, regler(f) { horloge = f; } };
})();
