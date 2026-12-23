// Ce qui fait la nuit autour de la devanture (devanture.js) : le trottoir mouillé et ses reflets, la vitre, la pluie, la laque qui se repeint, et l'image finale avec son halo.
import * as THREE from 'three';

const BRUIT = `
float hache(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float bruit(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hache(i),hache(i+vec2(1,0)),f.x),mix(hache(i+vec2(0,1)),hache(i+vec2(1,1)),f.x),f.y);}
float nuage(vec2 p){return .5*bruit(p)+.27*bruit(p*2.1+7.)+.15*bruit(p*4.3+3.)+.08*bruit(p*8.7);}`;

// ---------- le sol : des dalles, la bordure, puis les pavés ; la devanture s'y reflète pour de vrai ----------
export class Sol {
  constructor() {
    this.image = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }); this.oeil = new THREE.PerspectiveCamera(); this.versImage = new THREE.Matrix4();
    this.u = { tR: { value: this.image.texture }, mR: { value: this.versImage }, t: { value: 0 }, cNeon: { value: new THREE.Color() }, kNeon: { value: 0 }, kFen: { value: 0 }, bas: { value: 0 }, kLampes: { value: 0 }, phare: { value: new THREE.Vector4() }, oeilP: { value: new THREE.Vector3() } };
    this.objet = new THREE.Mesh(new THREE.PlaneGeometry(9, 7).rotateX(-Math.PI / 2).translate(0, 0, 3.45), new THREE.ShaderMaterial({ uniforms: this.u,
      vertexShader: 'uniform mat4 mR;varying vec4 vR;varying vec3 vP;void main(){vec4 p=modelMatrix*vec4(position,1.);vP=p.xyz;vR=mR*p;gl_Position=projectionMatrix*viewMatrix*p;}',
      fragmentShader: `uniform sampler2D tR;uniform float t,kNeon,kFen,bas,kLampes;uniform vec3 cNeon,oeilP;uniform vec4 phare;varying vec4 vR;varying vec3 vP;${BRUIT}
      // une pierre taillée : son bombé, son creux de joint, sa pente à elle
      vec4 pierre(vec2 p,vec2 s,float joint){float r=floor(p.y/s.y);p.x+=mod(r,2.)*s.x*.5;vec2 c=floor(p/s),q=(p/s-c)*2.-1.;float g=hache(c+r);vec2 b=pow(abs(q),vec2(joint));vec2 n=sign(q)*b*pow(abs(q),vec2(2.))*.5+(vec2(hache(c+3.),hache(c+9.))-.5)*.05;float creux=1.-smoothstep(1.-.5/joint,1.,max(abs(q.x),abs(q.y)));return vec4(n,creux,g);}
      vec2 gouttes(vec2 p){vec2 s=vec2(0);for(int k=0;k<2;k++){float f=float(k);vec2 g=p*(5.+f*3.)+f*4.7,c=floor(g),q=fract(g)-.5;float h=hache(c+f),a=fract(t*(.7+.4*h)+h*7.);q-=(vec2(hache(c+1.3),hache(c+2.7))-.5)*.5;float d=length(q),o=sin((d-a*.42)*52.)*smoothstep(.09,.0,abs(d-a*.42))*(1.-a);s+=normalize(q+1e-4)*o;}return s;}
      void main(){
        float bord=smoothstep(1.13,1.15,vP.z),caniveau=smoothstep(1.27,1.29,vP.z);vec4 a=pierre(vP.xz+vec2(.1,0),vec2(.62,.38),16.),b=pierre(vP.xz,vec2(.15,.115),3.),s=mix(a,b,caniveau);if(bord>.5&&caniveau<.5)s=pierre(vP.xz,vec2(.9,3.),22.);
        float eau=smoothstep(.47,.6,nuage(vP.xz*vec2(1.5,2.3)+2.))*mix(1.,.75,caniveau),grain=bruit(vP.xz*170.);
        vec3 V=normalize(oeilP-vP);float F=.34+.66*pow(1.-clamp(V.y,0.,1.),3.);vec2 n=s.xy*(1.-eau)+(vec2(bruit(vP.xz*38.),bruit(vP.xz*38.+9.))-.5)*.1*(1.-eau)+gouttes(vP.xz)*.05*(.25+eau);
        vec2 uv=vR.xy/vR.w;uv+=n*vec2(.035,.075);float flou=mix(.085,.008,eau),j=hache(gl_FragCoord.xy+fract(t));vec3 R=vec3(0);float W=0.;
        for(int i=0;i<12;i++){float k=(float(i)+j)/12.*2.-1.,w=1.-.7*k*k;R+=min(texture2D(tR,uv+vec2(flou*.16*sin(k*9.+j*6.),flou*k)).rgb,vec3(5.))*w;W+=w;}R/=W;
        // la lumière qui tombe sur la pierre : la vitrine, l'enseigne, les lampes, la nuit, une voiture
        float dx=max(abs(vP.x)-.62,0.);vec3 E=vec3(.09,.13,.24)+vec3(1.,.66,.34)*kFen*1.15*exp(-dx*dx*7.)*exp(-pow(vP.z-.38,2.)*1.7)*mix(.5,1.,bas)+cNeon*kNeon*.34*exp(-vP.x*vP.x*.7-pow(vP.z-.5,2.)*.8)+vec3(1.,.74,.45)*kLampes*.26*exp(-vP.x*vP.x*.8-vP.z*vP.z*1.1);
        vec3 dp=phare.xyz-vP;E+=vec3(.85,.92,1.)*phare.w*.3/(.6+dot(dp,dp));
        vec3 P=mix(vec3(.17,.175,.19),vec3(.105,.11,.125),caniveau)*(.7+.5*s.w)*(.78+.4*grain)*mix(.25,1.,s.z)*mix(1.,.45,eau);
        vec3 c=P*E+R*F*mix(.95,1.35,eau)*mix(.5,1.,s.z);c*=smoothstep(6.4,2.2,vP.z)*.9+.1;gl_FragColor=vec4(c,1.);}` }));
  }
  neon(c) { this.u.cNeon.value.copy(c); }
  taille(l, h) { const k = Math.min(1, 620 / Math.max(l, h)) * 1.2; this.image.setSize(Math.round(l * k), Math.round(h * k)); }
  pas(t, { fenetre, neon, lampes, phares, bas }) { const u = this.u; u.t.value = t; u.kFen.value = fenetre; u.kNeon.value = neon; u.kLampes.value = lampes; u.bas.value = bas; u.phare.value.set(phares.position.x, phares.position.y, phares.position.z, phares.intensity); }
  // la même scène, vue de sous la rue
  refleter(rendu, S, cam, caches) {
    const o = this.oeil, p = cam.position; this.u.oeilP.value.copy(p); const vise = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion).add(p); o.position.set(p.x, -p.y, p.z); o.up.set(0, -1, 0); o.lookAt(vise.x, -vise.y, vise.z); o.updateMatrixWorld(); o.projectionMatrix.copy(cam.projectionMatrix); o.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
    this.versImage.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(o.projectionMatrix).multiply(o.matrixWorldInverse);
    const V = caches.map((x) => x.visible); caches.forEach((x) => { x.visible = false; }); rendu.setRenderTarget(this.image); rendu.clear(); rendu.render(S, o); rendu.setRenderTarget(null); caches.forEach((x, i) => { x.visible = V[i]; }); rendu.shadowMap.autoUpdate = false;
  }
}

// ---------- la vitre : les lumières d'en face y glissent quand on bouge ----------
export class Verre {
  constructor({ x, bas, haut }) {
    this.u = { t: { value: 0 }, k: { value: 0 }, phare: { value: new THREE.Vector4() } };
    this.objet = new THREE.Mesh(new THREE.PlaneGeometry(2 * x, haut - bas), new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec3 p;void main(){vec4 q=modelMatrix*vec4(position,1.);p=q.xyz;gl_Position=projectionMatrix*viewMatrix*q;}',
      fragmentShader: `uniform float t,k;uniform vec4 phare;varying vec3 p;${BRUIT}
      float rond(vec2 a,vec2 b,float r){return smoothstep(r,r*.82,length(a-b));}
      void main(){vec3 d=normalize(p-cameraPosition);d.z=-d.z;vec2 q=(p+d*(4.2/d.z)).xy;vec3 c=vec3(.012,.02,.04)*smoothstep(-.5,3.,q.y);
        c+=vec3(1.,.62,.26)*(rond(q,vec2(-1.5,1.9),.13)+rond(q,vec2(1.75,2.05),.12))*.1;c+=vec3(.35,.55,1.)*(rond(q,vec2(.9,.9),.09)+rond(q,vec2(-.7,2.5),.1)+rond(q,vec2(2.3,1.4),.08))*.09;c+=vec3(1.,.16,.1)*(rond(q,vec2(-2.2,.8),.06)+rond(q,vec2(-2.02,.8),.06))*.16;
        c+=vec3(.8,.9,1.)*phare.w*.05*exp(-pow((q.x-phare.x*1.2)*1.4,2.)-pow((q.y-.6)*1.8,2.));
        gl_FragColor=vec4(c,1.);}` }));
    this.objet.position.set(0, (bas + haut) / 2, 0.002); this.objet.renderOrder = 3;
  }
  pas(t, k, phares) { this.u.t.value = t; this.u.k.value = k; this.u.phare.value.set(phares.position.x, 0, 0, phares.intensity); }
}

// ---------- la pluie ----------
export class Pluie {
  constructor(n = 420) {
    const P = new Float32Array(n * 6), b = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const h = (k) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); }; for (const j of [0, 1]) { P.set([(h(1) - 0.5) * 4.4, h(2) * 3.4, 0.25 + h(3) ** 1.4 * 1.9], (i * 2 + j) * 3); b[i * 2 + j] = j; } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('bout', new THREE.BufferAttribute(b, 1)); this.u = { t: { value: 0 } };
    this.objet = new THREE.LineSegments(g, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'uniform float t;attribute float bout;varying float a;void main(){vec3 p=position;float v=4.6+fract(p.x*7.)*1.6;p.y=mod(p.y-t*v,3.4)+bout*(.05+.05*fract(p.x*3.));p.x+=p.y*.035;a=(1.-bout*.9)*(.25+.75*exp(-p.z*.7))*(.35+.65*smoothstep(1.3,.2,abs(p.x)));gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}',
      fragmentShader: 'varying float a;void main(){gl_FragColor=vec4(vec3(.75,.82,1.)*a*.34,1.);}' })); this.objet.frustumCulled = false; this.objet.renderOrder = 5;
  }
  pas(t) { this.u.t.value = t; }
}

// ---------- la laque : quand la couleur change, elle passe sur la devanture comme un coup de rouleau ----------
export function laquer(m, couleur) {
  const u = { cA: { value: new THREE.Color(couleur) }, cB: { value: new THREE.Color(couleur) }, front: { value: 9 } }; let dite = couleur;
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vM;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvM=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vM;uniform vec3 cA,cB;uniform float front;').replace('#include <color_fragment>', 'float pq=front-(vM.x*.75-vM.y*.5);diffuseColor.rgb=mix(cA,cB,smoothstep(0.,.05,pq));').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=mix(vec3(1.,.8,.5),cB,.5)*exp(-pq*pq*60.)*.9*step(front,4.);'); };
  m.userData.peindre = (c) => { if (c === dite) return; dite = c; u.cA.value.lerp(u.cB.value, u.front.value > 0 ? 1 : 0); u.cB.value.set(c); u.front.value = -2.1; };
  m.userData.pas = (dt) => { if (u.front.value < 6) u.front.value += dt * 1.9; };
  return m;
}

// ---------- l'image finale : la lumière forte déborde, puis les tons, le vignettage et un grain léger ----------
export class Pellicule {
  constructor() {
    this.scene = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }); this.flous = Array.from({ length: 5 }, () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }));
    const plein = 'varying vec2 v;void main(){v=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}', passe = (f, uniforms, o = {}) => new THREE.ShaderMaterial({ uniforms, vertexShader: plein, fragmentShader: f, depthTest: false, depthWrite: false, ...o });
    this.descendre = passe('uniform sampler2D t;uniform vec2 p;uniform float seuil;varying vec2 v;vec3 l(vec2 o){vec3 c=min(texture2D(t,v+o*p).rgb,vec3(6.));return seuil>0.?c*smoothstep(seuil,seuil+.9,max(c.r,max(c.g,c.b))):c;}void main(){gl_FragColor=vec4((l(vec2(0))*4.+l(vec2(-1.))+l(vec2(1.))+l(vec2(1.,-1.))+l(vec2(-1.,1.)))/8.,1.);}', { t: { value: null }, p: { value: new THREE.Vector2() }, seuil: { value: 0 } });
    this.monter = passe('uniform sampler2D t;uniform vec2 p;uniform float k;varying vec2 v;vec3 l(vec2 o){return texture2D(t,v+o*p).rgb;}void main(){gl_FragColor=vec4((l(vec2(-2.,0.))+l(vec2(2.,0.))+l(vec2(0.,2.))+l(vec2(0.,-2.))+2.*(l(vec2(1.))+l(vec2(-1.))+l(vec2(1.,-1.))+l(vec2(-1.,1.))))/12.*k,1.);}', { t: { value: null }, p: { value: new THREE.Vector2() }, k: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });
    // les tons « neutres » de Khronos : les couleurs du plat restent celles du scan
    this.tirage = passe(`uniform sampler2D t,h;uniform float g;varying vec2 v;${BRUIT}
      vec3 neutre(vec3 c){float x=min(c.r,min(c.g,c.b)),o=x<.08?x-6.25*x*x:.04;c-=o;float p=max(c.r,max(c.g,c.b));if(p<.76)return c;float d=.24,n=1.-d*d/(p+d-.76);c*=n/p;float q=1.-1./(.15*(p-n)+1.);return mix(c,vec3(n),q);}
      void main(){vec3 c=texture2D(t,v).rgb+texture2D(h,v).rgb*.5;vec2 q=v-vec2(.5,.62);c*=1.-.55*smoothstep(.25,.95,length(q*vec2(1.15,1.)));c=neutre(c);c=mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(vec3(.0031308),c));gl_FragColor=vec4(c+(hache(gl_FragCoord.xy+g)-.5)*.022,1.);}`, { t: { value: this.scene.texture }, h: { value: this.flous[0].texture }, g: { value: 0 } });
    this.cadre = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.tirage); this.cadre.frustumCulled = false; this.S = new THREE.Scene().add(this.cadre); this.oeil = new THREE.Camera();
  }
  taille(rendu) { const s = rendu.getDrawingBufferSize(new THREE.Vector2()); this.scene.setSize(s.x, s.y); this.flous.forEach((f, i) => f.setSize(Math.max(2, s.x >> (i + 1 + (s.x > 700))), Math.max(2, s.y >> (i + 1 + (s.x > 700))))); }
  passe(rendu, m, vers, de, k) { const u = m.uniforms; if (de) { u.t.value = de.texture; u.p.value.set(1 / de.width, 1 / de.height); } if (u.k) u.k.value = k; if (u.seuil) u.seuil.value = k; this.cadre.material = m; rendu.setRenderTarget(vers); rendu.render(this.S, this.oeil); }
  dessiner(rendu, S, cam, t) {
    rendu.setRenderTarget(this.scene); rendu.clear(); rendu.render(S, cam); rendu.shadowMap.autoUpdate = true; const auto = rendu.autoClear, F = this.flous;
    F.forEach((f, i) => this.passe(rendu, this.descendre, f, i ? F[i - 1] : this.scene, i ? 0 : 0.95)); rendu.autoClear = false; for (let i = F.length - 1; i; i--) this.passe(rendu, this.monter, F[i - 1], F[i], 0.85); rendu.autoClear = auto;
    this.tirage.uniforms.g.value = (t * 60) % 97; this.passe(rendu, this.tirage, null); rendu.setRenderTarget(null);
  }
}
