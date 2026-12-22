// Lecture d'une carte imprimée (PDF) : rubriques, plats, prix, suppléments, notes, listes, couleurs, fond, cadres et photos.
// Tout se passe dans le navigateur du restaurateur : rien n'est envoyé tant qu'il n'enregistre pas.
// Le PDF doit contenir du vrai texte (sorti d'un logiciel) ; une photo de carte n'a pas de texte à lire.
import * as pdfjs from './pdfjs/pdf.min.mjs';
pdfjs.GlobalWorkerOptions.workerSrc = new URL('./pdfjs/pdf.worker.min.mjs', import.meta.url).href;

const { OPS, Util } = pdfjs;
const borne = (v, a, b) => Math.max(a, Math.min(b, v));
const mediane = (L) => { if (!L.length) return 0; const t = [...L].sort((a, b) => a - b); return t[t.length >> 1]; };
const plusFrequent = (L, cle, poids = () => 1) => { const n = new Map(); L.forEach((x) => { const k = cle(x); if (k != null) n.set(k, (n.get(k) || 0) + poids(x)); }); return [...n].sort((a, b) => b[1] - a[1])[0]?.[0]; };
const lisse = (s) => s.replace(/[\uFB00-\uFB06]/g, (c) => c.normalize('NFKC')).replace(/[\s\u00a0]+/g, ' ');

const PRIX = /^[+*]?\s*€?\s*\d{1,3}(?:\s?[.,]\s?\d{1,2})?\s*(?:€|eur(?:os?)?)?(?:\s?\d{2})?(?:\s*[/|]\s*€?\s*\d{1,3}(?:[.,]\d{1,2})?\s*€?)*$/i;
const PRIX_FIN = /^(.*?[^\s.…·_-])[\s.…·_-]+(\+?\s?€?\s?\d{1,3}(?:[.,]\d{2}\s*€?|\s*€(?:\s?\d{2})?))$/;
const PUCE = /^[•●▪▸►➤➢›»◦‣✓✔–-]\s*(?=\S)/;
const POINTS = /\s*(?:[.…·_]\s?){3,}\s*/g;

// Un tracé fait de quelques lignes droites (cadre de découpe d'une photo), pas un détourage.
const rectangle = (a) => { const d = a[1] && a[1][0]; if (!d) return false; let n = 0; for (let i = 0; i < d.length;) { const o = d[i]; if (o > 1 && o < 4) return false; n += o < 2; i += o < 2 ? 3 : 1; } return n <= 8; };

// ---------- 1. Ce qu'il y a sur la page : textes (place, taille, couleur, police), images et tracés ----------
function lirePage(ops, vue, police) {
  let ctm = vue.slice(), e = { f: null, corps: 0, esp: 0, mot: 0, ech: 1, inter: 0, haut: 0, c: '#000000', mode: 0 };
  let tm = [1, 0, 0, 1, 0, 0], tl = tm; const pile = [], out = [], images = [], traces = [], coupes = new Map(); let coupe = -1;
  const garder = () => pile.push([ctm, { ...e }]), rendre = () => { if (pile.length) [ctm, e] = pile.pop(); };
  const hex = (a) => (typeof a[0] === 'string' ? a[0].toLowerCase() : '#' + [0, 1, 2].map((i) => Math.round(a[i] <= 1 && !Number.isInteger(a[i]) ? a[i] * 255 : a[i]).toString(16).padStart(2, '0')).join(''));
  const place = (x, y) => { const m = Util.transform(ctm, tm); return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; };
  const ligne = (x, y) => { tl = Util.transform(tl, [1, 0, 0, 1, x, y]); tm = tl; };
  const boite = (x0, y0, x1, y1) => {
    const L = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => [ctm[0] * x + ctm[2] * y + ctm[4], ctm[1] * x + ctm[3] * y + ctm[5]]), X = L.map((q) => q[0]), Y = L.map((q) => q[1]);
    return { x0: Math.min(...X), y0: Math.min(...Y), x1: Math.max(...X), y1: Math.max(...Y) };
  };
  const montrer = (G) => {
    if (!G || !e.f) return;
    const k = Math.abs(e.f.k), puce = e.f.puce, L = []; let av = 0;
    for (const g of G) { if (g == null) continue; if (typeof g === 'number') av -= g / 1000; else { L.push([g, av]); av = 0; } }
    // lettres espacées exprès (titres) : l'écart habituel entre deux lettres n'est pas une espace entre deux mots
    const suivi = L.length > 3 ? Math.max(0, mediane(L.slice(1).map((q) => q[1]))) : 0;
    let s = '', x = 0, x0 = null, x1 = 0;
    for (const [g, ecart] of L) {
      x += ecart * e.corps * e.ech; if (ecart - suivi > 0.2 && s && !s.endsWith(' ')) s += ' ';
      const blanc = g.isSpace || /^\s*$/.test(g.unicode || ''), w = ((g.width || 0) * k * e.corps + e.esp + (g.isSpace ? e.mot : 0)) * e.ech;
      if (!blanc) { if (x0 == null) x0 = x; x1 = x + w - e.esp * e.ech; }
      s += puce && !blanc ? '•' : (g.unicode || ''); x += w;
    }
    const m = Util.transform(ctm, tm), [px, py] = place(x0 ?? 0, e.haut), [qx, qy] = place(x1, e.haut);
    tm = Util.transform(tm, [1, 0, 0, 1, x + av * e.corps * e.ech, 0]);
    s = lisse(s); if (!s.trim()) return;
    const t = e.corps * Math.hypot(m[2], m[3]), a = Math.round(Math.atan2(m[1], m[0]) * 180 / Math.PI);
    out.push({ s, a, t, x0: px, y0: py, x1: qx, y1: qy, c: e.c, gras: e.f.gras, ital: e.f.ital, police: e.f.nom, esp: (e.corps ? e.esp / e.corps : 0) + suivi, invisible: e.mode === 3 });
  };
  ops.fnArray.forEach((f, i) => {
    const a = ops.argsArray[i];
    switch (f) {
      case OPS.save: case OPS.beginGroup: garder(); break;
      case OPS.restore: case OPS.endGroup: rendre(); break;
      case OPS.transform: ctm = Util.transform(ctm, a); break;
      case OPS.paintFormXObjectBegin: garder(); if (a[0]) ctm = Util.transform(ctm, a[0]); break;
      case OPS.paintFormXObjectEnd: rendre(); break;
      case OPS.beginText: tm = tl = [1, 0, 0, 1, 0, 0]; break;
      case OPS.setFont: e.f = police(a[0]); e.corps = a[1]; break;
      case OPS.setTextMatrix: tm = tl = Array.from(a.length === 6 ? a : a[0]); break;
      case OPS.moveText: ligne(a[0], a[1]); break;
      case OPS.setLeadingMoveText: e.inter = -a[1]; ligne(a[0], a[1]); break;
      case OPS.setLeading: e.inter = Math.abs(a[0]); break;
      case OPS.nextLine: ligne(0, -e.inter); break;
      case OPS.setCharSpacing: e.esp = a[0]; break;
      case OPS.setWordSpacing: e.mot = a[0]; break;
      case OPS.setHScale: e.ech = a[0] > 5 ? a[0] / 100 : a[0]; break;
      case OPS.setTextRise: e.haut = a[0]; break;
      case OPS.setTextRenderingMode: e.mode = a[0]; break;
      case OPS.setFillRGBColor: e.c = hex(a); break;
      case OPS.setGState: (a[0] || []).forEach(([k, v]) => { if (k === 'Font' && v) { e.f = police(v[0]); e.corps = v[1]; } }); break;
      case OPS.showText: case OPS.showSpacedText: montrer(a[0]); break;
      case OPS.nextLineShowText: ligne(0, -e.inter); montrer(a[0]); break;
      case OPS.nextLineSetSpacingShowText: e.mot = a[0]; e.esp = a[1]; ligne(0, -e.inter); montrer(a[2]); break;
      case OPS.clip: case OPS.eoClip: coupe = i; break;
      case OPS.paintImageXObject: case OPS.paintInlineImageXObject: images.push({ rang: images.length, id: typeof a[0] === 'string' ? a[0] : null, l: a[1] || a[0]?.width, h: a[2] || a[0]?.height, ...boite(0, 0, 1, 1) }); break;
      case OPS.constructPath:
        if (a[0] !== OPS.endPath) { if (a[2]) traces.push({ ...boite(a[2][0], a[2][1], a[2][2], a[2][3]), c: e.c }); } else if (coupe >= 0 && a[2]) coupes.set(coupe, { ...boite(a[2][0], a[2][1], a[2][2], a[2][3]), droite: rectangle(a) });
        coupe = -1; break;
    }
  });
  const vus = out.filter((x) => !x.invisible);
  return { texte: vus.length ? vus : out, images, traces, coupes };
}

// Morceaux voisins sur la même ligne = une phrase. Un prix reste toujours à part.
function phrases(M) {
  const rangs = [];
  M.filter((m) => Math.abs(m.a) < 3).sort((p, q) => p.y0 - q.y0).forEach((m) => {
    const r = rangs.find((x) => Math.abs(x.y - m.y0) < 0.3 * Math.min(x.t, m.t));
    if (r) { r.L.push(m); if (m.t > r.t) { r.t = m.t; r.y = m.y0; } } else rangs.push({ y: m.y0, t: m.t, L: [m] });
  });
  const out = [];
  rangs.forEach((r) => {
    let p = null;
    r.L.sort((a, b) => a.x0 - b.x0);
    // certains logiciels dessinent les lettres une par une : l'écart habituel entre deux lettres n'est pas une espace
    const E = []; r.L.forEach((m, i) => { const q = r.L[i - 1]; if (q && q.s.trim().length < 3 && m.s.trim().length < 3 && Math.abs(q.t - m.t) < 0.5) { const g = (m.x0 - q.x1) / m.t; if (g > -0.2 && g < 1) E.push(g); } });
    const suivi = E.length > 3 ? Math.max(0, mediane(E)) : 0; if (suivi > 0.02) r.L.forEach((m) => { m.esp = Math.max(m.esp, suivi); });
    r.L.forEach((m) => {
      const T = p && Math.max(p.t, m.t), g = p && m.x0 - p.x1, mp = PRIX.test(m.s.trim()), pp = p && PRIX.test(p.s.trim());
      if (!p || g > 1.05 * T || (g > 0.55 * T && mp !== pp) || (g > 0.4 * T && /^\+/.test(m.s))) { p = { s: m.s, x0: m.x0, x1: m.x1, y: m.y0, t: m.t, parts: [{ ...m }] }; out.push(p); return; }
      const lien = g > (0.12 + suivi) * Math.min(p.t, m.t) && !/\s$/.test(p.s) && !/^\s/.test(m.s) ? ' ' : '', z = p.parts[p.parts.length - 1];
      p.s += lien + m.s; p.x1 = Math.max(p.x1, m.x1);
      if (Math.abs(z.t - m.t) < 0.4 && z.c === m.c && z.gras === m.gras) { z.s += lien + m.s; z.x1 = m.x1; } else p.parts.push({ ...m, s: lien + m.s });
      if (m.t > p.t) { p.t = m.t; p.y = m.y0; }
    });
  });
  return out.map((p) => {
    const g = plusFrequent(p.parts, (x) => x, (x) => x.s.replace(/[\s.…·_]/g, '').length); // les pointillés ne comptent pas
    return { ...p, s: lisse(p.s).trim(), c: g.c, gras: g.gras, ital: g.ital, police: g.police, esp: g.esp };
  }).filter((p) => p.s && !/^[.…·_\s-]+$/.test(p.s));
}

// Textes couchés le long de la page (« tout supplément +2 € »)
function mentions(M) {
  const L = [];
  M.filter((m) => Math.abs(Math.abs(m.a) - 90) < 4).sort((p, q) => p.x0 - q.x0 || (p.a < 0 ? q.y0 - p.y0 : p.y0 - q.y0)).forEach((m) => {
    const p = L.find((q) => Math.abs(q.x - m.x0) < m.t && q.a === m.a);
    if (p) { p.s += (Math.abs(m.y0 - p.fin) > m.t * 0.5 ? '   ' : '') + m.s.trim(); p.fin = m.y1; p.y0 = Math.min(p.y0, m.y0, m.y1); p.y1 = Math.max(p.y1, m.y0, m.y1); }
    else L.push({ s: m.s.trim(), x: m.x0, a: m.a, fin: m.y1, y0: Math.min(m.y0, m.y1), y1: Math.max(m.y0, m.y1) });
  });
  return L;
}

// ---------- 2. Ranger les phrases : titres, plats, prix, descriptions, suppléments, notes, listes ----------
function ranger(pages) {
  const P = [];
  pages.forEach((pg, n) => phrases(pg.texte).forEach((p) => {
    p.page = n; p.s = p.s.replace(POINTS, ' … ').replace(/ … $/, '').trim();
    // « Salade ....... 12,90 € » d'un seul tenant : on sépare le nom et le prix
    const m = !PRIX.test(p.s) && !/^\*|suppl/i.test(p.s) && PRIX_FIN.exec(p.s);
    if (m) {
      const w = (p.x1 - p.x0) * m[2].length / p.s.length;
      P.push({ ...p, s: m[1].replace(/\s*…$/, '').trim(), x1: p.x1 - w - p.t * 0.3 }, { ...p, s: m[2].trim(), x0: p.x1 - w, parts: [p.parts[p.parts.length - 1]] });
    } else P.push(p);
  }));
  const pris = new Set(), libres = (f = () => true) => P.filter((p) => !pris.has(p) && f(p));
  const prix = P.filter((p) => PRIX.test(p.s) && !/^[+*]/.test(p.s)), autres = P.filter((p) => !prix.includes(p));
  const chevauche = (a, b, m = 0) => Math.min(a.x1, b.x1) + m > Math.max(a.x0, b.x0);
  const milieu = (a) => (a.x0 + a.x1) / 2, parHauteur = (a, b) => a.page - b.page || a.y - b.y || a.x0 - b.x0;

  // le nom d'un plat : la phrase juste à gauche de son prix, sur la même ligne (deux prix côte à côte : verre / bouteille)
  const noms = new Map(), seuls = [];
  prix.sort(parHauteur).forEach((q) => {
    pris.add(q);
    const n = autres.filter((p) => p.page === q.page && Math.abs(p.y - q.y) < 0.6 * Math.max(p.t, q.t) && p.x1 <= q.x0 + 3 && !/^\*|^\+/.test(p.s)).sort((a, b) => b.x1 - a.x1)[0];
    const deja = n && noms.get(n);
    if (!n || (deja && q.x0 - deja[deja.length - 1].x1 > 9 * q.t)) seuls.push(q);
    else if (deja) { deja.push(q); deja.sort((a, b) => a.x0 - b.x0); } else noms.set(n, [q]);
  });
  // peu de noms en face des prix : carte centrée ou grille de photos. Le nom est au-dessus ou au-dessous du prix, toujours décalé
  // pareil. On essaie chaque écriture (police, taille, couleur) et on garde celle qui donne un nom à chaque prix.
  if (noms.size < prix.length * 0.5) {
    const groupes = new Map(), cle = (p) => [p.police, Math.round(p.t * 2), p.c, p.gras].join('|');
    autres.filter((p) => /[a-zà-ÿœ]{2}/i.test(p.s) && p.s.length < 60).forEach((p) => { const k = cle(p); if (!groupes.has(k)) groupes.set(k, []); groupes.get(k).push(p); });
    let mieux = null;
    for (const L of groupes.values()) {
      if (L.length < prix.length * 0.6) continue;
      for (const ecart of [(p, q) => milieu(q) - milieu(p), (p, q) => q.x0 - p.x0, (p, q) => q.x1 - p.x0]) for (const sens of [1, -1]) {
        const paires = prix.flatMap((q) => L.filter((p) => p.page === q.page && (q.y - p.y) * sens > 0 && Math.abs(q.y - p.y) < 13 * p.t).map((p) => ({ p, q, e: ecart(p, q), d: Math.abs(q.y - p.y) }))), votes = new Map();
        paires.forEach((x) => { const k = Math.round(x.e / 3); if (!votes.has(k)) votes.set(k, new Set()); votes.get(k).add(x.q); });
        [...votes].sort((a, b) => b[1].size - a[1].size).slice(0, 4).forEach(([k]) => {
          const M = new Map(), dq = new Set(); let D = 0;
          paires.filter((x) => Math.abs(x.e - k * 3) < 4.6).sort((a, b) => a.d - b.d).forEach((x) => { if (M.has(x.p) || dq.has(x.q)) return; M.set(x.p, [x.q]); dq.add(x.q); D += x.d; });
          const note = M.size / prix.length * 10 + L[0].t * 0.05 + (L[0].gras ? 0.1 : 0) - D / (M.size || 1) / L[0].t * 0.06; if (M.size > prix.length * 0.75 && (!mieux || note > mieux.note)) mieux = { note, M };
        });
      }
    }
    if (mieux) { noms.clear(); mieux.M.forEach((Q, n) => noms.set(n, Q)); const faits = new Set([...noms.values()].flat()); seuls.length = 0; prix.forEach((q) => { if (!faits.has(q)) seuls.push(q); }); }
  }
  const empile = [...noms].filter(([n, Q]) => Math.abs(n.y - Q[0].y) > n.t * 0.7).length > noms.size / 2;
  const plats = [...noms].map(([n, Q]) => { pris.add(n); return { page: n.page, y: n.y, x0: empile ? Math.min(n.x0, Q[0].x0) : n.x0, x1: empile ? Math.max(n.x1, Q[0].x1) : Q[Q.length - 1].x1, t: n.t, n, Q, desc: [] }; });
  const tN = mediane(plats.map((d) => d.t)) || mediane(autres.map((p) => p.t)) || 12;
  const gN = plats.filter((d) => d.n.gras).length > plats.length / 2, couleurN = plusFrequent(plats, (d) => d.n.c);

  // listes à puces (accompagnements, sauces…), avec leur petit titre juste au-dessus
  const listes = [];
  libres((p) => PUCE.test(p.s)).sort((a, b) => a.page - b.page || Math.round(a.x0 / 4) - Math.round(b.x0 / 4) || a.y - b.y).forEach((p) => {
    const g = listes.find((l) => l.page === p.page && Math.abs(l.x0 - p.x0) < 4 && p.y - l.y1 > 0 && p.y - l.y1 < 2.6 * p.t);
    pris.add(p); if (g) { g.L.push(p); g.y1 = p.y; g.x1 = Math.max(g.x1, p.x1); } else listes.push({ page: p.page, x0: p.x0, x1: p.x1, y: p.y, y1: p.y, t: p.t, L: [p], titre: null });
  });
  listes.forEach((l) => {
    const t = libres((p) => p.page === l.page && p.y < l.y && l.y - p.y < 3 * Math.max(p.t, l.t) && p.s.length < 44 && !/^[*+]/.test(p.s) && (Math.abs(p.x0 - l.x0) < 6 || Math.abs(milieu(p) - milieu(l)) < 14))
      .filter((p) => p.gras || p.s === p.s.toUpperCase() || /:$/.test(p.s) || p.t > l.t * 1.08).sort((a, b) => b.y - a.y)[0];
    if (t && t.t < tN * 1.4) { l.titre = t; l.y = t.y; pris.add(t); }
  });

  // titres de rubrique : plus gros que les noms de plats, ou en capitales grasses
  const maj = (x) => /[A-ZÀ-Þ]{2}/.test(x) && x === x.toUpperCase(), nomsMaj = plats.filter((d) => maj(d.n.s)).length > plats.length / 2;
  const titres = libres((p) => p.s.length < 42 && !/^[*+(]/.test(p.s) && /[a-zà-ÿœ]{2}/i.test(p.s) &&
    (p.t >= tN * 1.24 || (p.t >= tN * 1.04 && (maj(p.s) || (p.gras && !gN))) || (p.t >= tN * 0.98 && maj(p.s) && !nomsMaj && (p.gras || p.esp > 0.06)))).sort(parHauteur);
  for (let i = titres.length - 1; i > 0; i--) {   // un titre écrit sur deux lignes ne fait qu'un
    const a = titres[i - 1], b = titres[i];
    if (a.page === b.page && Math.abs(a.t - b.t) < 1 && b.y - a.y < a.t * 1.35 && chevauche(a, b) && a.police === b.police && a.c === b.c) { a.s += ' ' + b.s; a.parts = a.parts.concat(b.parts); a.x1 = Math.max(a.x1, b.x1); a.x0 = Math.min(a.x0, b.x0); pris.add(b); titres.splice(i, 1); }
  }
  titres.forEach((t) => pris.add(t));
  // le nom du restaurant : le plus gros texte, écrit avant tout le reste, avec la petite ligne qui le suit
  const enseigne = {};
  if (titres.length > 1) {
    const e = [...titres].sort((a, b) => b.t - a.t)[0], tT = mediane(titres.filter((t) => t !== e).map((t) => t.t));
    if (e.t > tT * 1.3 && titres.every((t) => t === e || t.page > e.page || t.y > e.y) && !plats.some((d) => d.page < e.page || (d.page === e.page && d.y < e.y))) {
      enseigne.nom = e.s; enseigne.p = e; titres.splice(titres.indexOf(e), 1);
      const i = libres((p) => p.page === e.page && p.y > e.y && p.y - e.y < e.t * 1.6 + tN * 2 && p.s.length > 6 && p.s.length < 90 && chevauche(p, e)).sort((a, b) => a.y - b.y)[0]; if (i) { enseigne.infos = i.s; pris.add(i); }
    }
  }
  const cats = titres.map((t) => ({ t, page: t.page, y: t.y, plats: [], listes: [], supplements: [], notes: [], mentions: [] }));
  const nue = (o) => { const c = { t: null, page: o.page, y: Math.max(0, o.y - tN * 2), plats: [], listes: [], supplements: [], notes: [], mentions: [] }; cats.push(c); cats.sort(parHauteur); return c; };
  const boite = (c) => { const L = [...(c.t ? [c.t] : []), ...c.plats]; return { x0: Math.min(...L.map((d) => d.x0)), x1: Math.max(...L.map((d) => d.x1)) }; };
  const seulRang = (t) => !titres.some((u) => u !== t && u.page === t.page && Math.abs(u.y - t.y) < t.t * 1.5);
  const couvre = (t, o) => {
    if (chevauche(t, o, tN * 1.5)) return true;
    if (seulRang(t) && Math.abs(milieu(t) - pages[t.page].l / 2) < pages[t.page].l * 0.05) return true;   // titre centré sur toute la page
    return t.x0 <= o.x0 + tN && !titres.some((u) => u !== t && u.page === t.page && u.x0 > t.x1 && u.x0 <= o.x0 + tN * 2 && u.y <= o.y);
  };
  const auDessus = (o, large) => cats.filter((c) => c.page === o.page && c.y < o.y + 2 && (!c.t || couvre(c.t, o) || (large && c.plats.length && chevauche(boite(c), o, tN * 1.5)))).sort((a, b) => b.y - a.y)[0];

  // chaque plat va sous le titre le plus proche au-dessus de lui, dans sa colonne ; sans titre : suite de la page d'avant
  plats.sort(parHauteur).forEach((d) => {
    const c = auDessus(d) || cats.filter((k) => k.page < d.page && k.plats.length).pop() || nue(d);
    c.plats.push(d);
  });
  // un nom écrit sur deux lignes : la deuxième ligne n'est pas un autre plat
  const pasLigne = mediane(cats.flatMap((c) => c.plats.slice(1).map((d, i) => d.y - c.plats[i].y).filter((v) => v > 0)));
  if (pasLigne > tN * 1.7) libres((p) => Math.abs(p.t - tN) < tN * 0.07 && p.gras === gN && p.c === couleurN && !/^[*+(]/.test(p.s) && p.s.length < 60).sort((a, b) => a.y - b.y).forEach((p) => {
    const d = plats.filter((z) => z.page === p.page && Math.abs(z.y - p.y) < tN * 1.42 && (Math.abs(z.x0 - p.x0) < 3 || Math.abs(milieu(z.n) - milieu(p)) < tN)).sort((a, b) => Math.abs(a.y - p.y) - Math.abs(b.y - p.y))[0];
    if (!d) return; pris.add(p); d.n = { ...d.n, s: p.y < d.y ? p.s + ' ' + d.n.s : d.n.s + ' ' + p.s }; if (p.y > d.y) d.bas = p.y; else d.y = p.y;
  });
  // plats sans prix, écrits comme les autres et alignés sur eux
  libres((p) => Math.abs(p.t - tN) < tN * 0.07 && p.gras === gN && p.c === couleurN && !/^[*+(]/.test(p.s) && p.s.length < 60).forEach((p) => {
    const c = auDessus(p, true); if (!c || !c.plats.some((d) => Math.abs(d.x0 - p.x0) < 3 && Math.abs(d.y - p.y) < tN * 6)) return;
    pris.add(p); c.plats.push({ page: p.page, y: p.y, x0: p.x0, x1: p.x1, t: p.t, n: p, Q: [], desc: [] });
  });
  cats.forEach((c) => c.plats.sort(parHauteur));
  // prix décalé d'une ligne : il revient au plat sans prix le plus proche
  for (let i = seuls.length - 1; i >= 0; i--) {
    const q = seuls[i], d = cats.flatMap((c) => c.plats).filter((z) => !z.Q.length && z.page === q.page && z.x0 < q.x0 && Math.abs(z.y - q.y) < tN * 1.6).sort((a, b) => Math.abs(a.y - q.y) - Math.abs(b.y - q.y))[0];
    if (d) { d.Q = [q]; d.x1 = Math.max(d.x1, q.x1); seuls.splice(i, 1); }
  }
  // descriptions : les petites lignes juste sous le nom
  cats.forEach((c) => c.plats.forEach((d, i) => {
    let y = d.bas || d.y, t = d.t; const fin = c.plats.slice(i + 1).find((z) => z.page === d.page && z.y > d.y && Math.abs(z.x0 - d.x0) < tN * 6)?.y ?? 1e9;
    for (;;) {
      const x = libres((p) => p.page === d.page && p.y > y + 1 && p.y < Math.min(fin - 1, y + Math.max(t, p.t) * 1.75) && p.t < tN * 0.98 && !/^[*+]/.test(p.s) && p.x0 > d.x0 - tN && p.x0 < d.x1)
        .filter((p) => Math.abs(p.x0 - d.x0) < tN * 1.6 || Math.abs(milieu(p) - milieu(d)) < tN * 2 || Math.abs(milieu(p) - milieu(d.n)) < tN * 1.2).sort((a, b) => a.y - b.y)[0];
      if (!x) break; pris.add(x); d.desc.push(x); y = x.y; t = x.t;
    }
  }));

  // plusieurs prix par plat : le nom des colonnes (« Junior », « Senior ») est écrit au-dessus d'elles
  cats.forEach((c) => {
    const n = plusFrequent(c.plats, (d) => d.Q.length), M = c.plats.filter((d) => d.Q.length === n); if (!(n > 1) || M.length < 2) return;
    const col = Array.from({ length: n }, (_, i) => mediane(M.map((d) => milieu(d.Q[i])))), haut = Math.min(...c.plats.map((d) => d.y));
    const L = col.map((x) => libres((p) => p.page === c.page && p.y < haut && haut - p.y < tN * 5 && p.s.length < 14 && Math.abs(milieu(p) - x) < tN * 2.2).sort((a, b) => b.y - a.y || Math.abs(milieu(a) - x) - Math.abs(milieu(b) - x))[0]);
    if (L.every(Boolean) && new Set(L).size === n) { L.forEach((p) => pris.add(p)); c.tailles = L.map((p) => p.s.replace(/\s*:$/, '')); }
  });

  // suppléments, notes et listes : à la rubrique juste au-dessus
  const suite = (o) => auDessus(o, true) || cats.filter((c) => c.page === o.page && c.y < o.y).pop() || cats.filter((c) => c.page <= o.page).pop();
  listes.forEach((l) => { const c = suite(l); if (c) c.listes.push(l); });
  libres((p) => /suppl[ée]?m/i.test(p.s) || (/^\*/.test(p.s) && /\+\s*\d/.test(p.s))).sort(parHauteur).forEach((p) => {
    const c = suite(p), m = /^\*?\s*(.*?)\s*[:…]?\s*(\+?\s*\d{1,3}(?:[.,]\d{1,2})?\s*€?)$/.exec(p.s); if (!c || !m || !/\d/.test(m[2])) return;
    pris.add(p); const sp = { texte: m[1], prix: m[2].replace(/\s/g, ''), p }; c.supplements.push(sp);
    const d = libres((z) => z.page === p.page && z.y > p.y && z.y - p.y < p.t * 1.3 && z.t < p.t * 0.85 && Math.abs(milieu(z) - milieu(p)) < 20)[0]; if (d) { pris.add(d); sp.detail = d.s; }
  });
  libres((p) => /^(€|eur(os?)?|\d{1,2})$/i.test(p.s)).forEach((p) => pris.add(p));   // symbole ou numéro de page tout seul
  let der = null;
  libres().sort(parHauteur).forEach((p) => {
    if (der && der.page === p.page && p.y - der.y < Math.max(p.t, der.t) * 1.7 && p.y > der.y && Math.abs(p.t - der.t) < 1.5 && !/^\*/.test(p.s) && chevauche(p, der)) { der.n.push(p.s); der.y = p.y; pris.add(p); return; }
    const c = suite(p); if (!c || !/^\*/.test(p.s) || p.s.length < 12) return;
    der = { page: p.page, y: p.y, t: p.t, x0: p.x0, x1: p.x1, n: [p.s] }; c.notes.push(der); pris.add(p);
  });
  pages.forEach((pg, n) => mentions(pg.texte).forEach((m) => { const c = cats.filter((k) => k.page === n && k.plats.length).sort((a, b) => Math.abs(a.y - m.y0) - Math.abs(b.y - m.y0))[0]; if (c) c.mentions.push(m.s); }));

  // ordre de lecture : quand la page a des colonnes, on descend la première avant de passer à la suivante
  const ordre = [];
  pages.forEach((_, n) => {
    const C = cats.filter((c) => c.page === n && c.plats.length), autresC = cats.filter((c) => c.page === n && !c.plats.length), cols = [];
    C.sort((a, b) => boite(a).x0 - boite(b).x0).forEach((c) => { const b = boite(c), k = cols.find((q) => Math.min(q.x1, b.x1) - Math.max(q.x0, b.x0) > 0.35 * Math.min(q.x1 - q.x0, b.x1 - b.x0)); if (k) { k.L.push(c); k.x0 = Math.min(k.x0, b.x0); k.x1 = Math.max(k.x1, b.x1); } else cols.push({ x0: b.x0, x1: b.x1, L: [c] }); });
    ordre.push(...autresC, ...cols.sort((a, b) => a.x0 - b.x0).flatMap((k) => k.L.sort((a, b) => a.y - b.y)));
  });
  cats.splice(0, cats.length, ...ordre);
  return { P, cats, seuls, libres, pris, tN, gN, couleurN, boite, maj, enseigne, empile };
}

// ---------- 3. Les images : fond, cadres et photos, redessinés un par un sur fond transparent ----------
const PEINTURE = new Set(['stroke', 'closeStroke', 'fill', 'eoFill', 'fillStroke', 'eoFillStroke', 'closeFillStroke', 'closeEOFillStroke', 'showText', 'showSpacedText', 'nextLineShowText', 'nextLineSetSpacingShowText', 'shadingFill',
  'paintImageMaskXObject', 'paintImageMaskXObjectGroup', 'paintImageXObject', 'paintInlineImageXObject', 'paintInlineImageXObjectGroup', 'paintImageXObjectRepeat', 'paintImageMaskXObjectRepeat', 'paintSolidColorImageMask', 'constructPath', 'rawFillPath'].map((n) => OPS[n]));
const IMAGE = new Set([OPS.paintImageXObject, OPS.paintInlineImageXObject]);
const toile = (l, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(l)); c.height = Math.max(1, Math.round(h)); return c; };
const pixels = (c) => c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height);

// Dessine la zone z de la page en ne gardant que ce que garder(f, args, rang d'image) accepte.
// entier : les découpes droites (bord de page, cadre de la photo) sont ignorées, les détourages restent.
async function rendre(pg, ech, z, garder, { fond = 'rgba(0,0,0,0)', entier = false } = {}) {
  const vue = pg.page.getViewport({ scale: ech, offsetX: -z.x0 * ech, offsetY: -z.y0 * ech }), c = toile((z.x1 - z.x0) * ech, (z.y1 - z.y0) * ech);
  let rang = 0;
  await pg.page.render({ canvasContext: c.getContext('2d', { willReadFrequently: true }), canvas: null, viewport: vue, background: fond, operationsFilter: (i, L) => {
    const f = L.fnArray[i], a = L.argsArray[i];
    if (entier && (f === OPS.clip || f === OPS.eoClip)) { const k = pg.coupes.get(i); return !(k && k.droite); }
    if (!PEINTURE.has(f) || (f === OPS.constructPath && a[0] === OPS.endPath)) return true;
    return garder(f, a, IMAGE.has(f) ? rang++ : -1);
  } }).promise;
  return c;
}
// Recadre sur ce qui est visible. plein = part de pixels opaques dans le cadre (1 = photo rectangulaire).
function recadrer(c, seuil = 10) {
  const { data: d, width: W, height: H } = pixels(c); let x0 = W, y0 = H, x1 = -1, y1 = -1, op = 0, vis = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = d[(y * W + x) * 4 + 3]; if (a > seuil) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (a > 60) vis++; if (a > 245) op++; } }
  if (x1 < 0) return null;
  const r = toile(x1 - x0 + 1, y1 - y0 + 1); r.getContext('2d').drawImage(c, -x0, -y0);
  return { c: r, x: x0, y: y0, plein: op / (r.width * r.height), vis: vis / (r.width * r.height) };
}
// Bords coupés net : la rangée du bord est presque aussi pleine que ses voisines (le haut d'une assiette ronde ne l'est pas).
function bordsNets(c) {
  const { data: d, width: W, height: H } = pixels(c), op = (i, j) => d[(j * W + i) * 4 + 3] > 200, q = Math.max(4, Math.round(Math.min(W, H) * 0.03)), part = (N, f) => { let n = 0; for (let i = 0; i < N; i++) n += f(i); return n / N; };
  const net = (N, f, fin) => { const u = part(N, (i) => f(i, fin < 0 ? 1 : fin - 2)), w = part(N, (i) => f(i, fin < 0 ? q : fin - 1 - q)); return u > 0.1 && u > w * 0.72; };
  return W < 12 || H < 12 ? { g: false, d: false, h: false, b: false } : { g: net(H, (j, i) => op(i, j), -1), d: net(H, (j, i) => op(i, j), W), h: net(W, op, -1), b: net(W, op, H) };
}
function reduire(c, l) { if (c.width <= l) return c; const r = toile(l, c.height * l / c.width), g = r.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, r.width, r.height); return r; }
// WebP si le navigateur sait l'écrire ; sinon JPEG (fond) ou PNG (images transparentes)
const enFichier = (c, q, transparent) => new Promise((ok) => c.toBlob((b) => (b && b.type === 'image/webp' ? ok({ b, ext: 'webp' }) : c.toBlob((x) => ok({ b: x, ext: transparent ? 'png' : 'jpg' }), transparent ? 'image/png' : 'image/jpeg', q)), 'image/webp', q));
const surface = (b) => Math.max(0, b.x1 - b.x0) * Math.max(0, b.y1 - b.y0);
const commun = (a, b) => ({ x0: Math.max(a.x0, b.x0), y0: Math.max(a.y0, b.y0), x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1) });
const union = (L) => ({ x0: Math.min(...L.map((b) => b.x0)), y0: Math.min(...L.map((b) => b.y0)), x1: Math.max(...L.map((b) => b.x1)), y1: Math.max(...L.map((b) => b.y1)) });
const marge = (b, m, v = m) => ({ x0: b.x0 - m, y0: b.y0 - v, x1: b.x1 + m, y1: b.y1 + v });
const dedans = (a, b) => a.x0 >= b.x0 && a.x1 <= b.x1 && a.y0 >= b.y0 && a.y1 <= b.y1;
const TRACE = (f) => f === OPS.constructPath || f === OPS.rawFillPath || f === OPS.shadingFill;
const TEXTE = (f) => f === OPS.showText || f === OPS.showSpacedText || f === OPS.nextLineShowText || f === OPS.nextLineSetSpacingShowText;

// Le cadre dessiné autour d'une rubrique, tel quel : on garde ses quatre bords, le site étire seulement les côtés.
async function cadreDe(c, pg, suivante, tN) {
  const L = [...c.plats.flatMap((d) => [d.n, ...d.Q, ...d.desc]), ...c.supplements.map((x) => x.p)];
  if (!L.length || !c.t) return null;
  const C = { x0: Math.min(c.t.x0, ...L.map((x) => x.x0)), x1: Math.max(...L.map((x) => x.x1)), y0: c.y - c.t.t * 0.8, y1: Math.max(...L.map((x) => x.y)) };
  const E = { x0: C.x0 - tN * 3.2, x1: C.x1 + tN * 3.2, y0: c.y - c.t.t * 2.6, y1: Math.min(C.y1 + tN * 5, suivante ? suivante.y - suivante.t.t * 0.75 : 1e9) };
  // d'abord les grands traits (les côtés), puis les éclats de pinceau qui les touchent
  const T = pg.traces.filter((t) => dedans(t, E)), l = C.x1 - C.x0, h = C.y1 - C.y0, G = T.filter((t) => t.x1 - t.x0 > l * 0.45 || t.y1 - t.y0 > h * 0.45);
  if (!G.some((t) => t.y1 - t.y0 > h * 0.45) || !G.some((t) => t.x1 - t.x0 > l * 0.45)) return null;
  const B = union(G), U = union([...G, ...T.filter((t) => t.y0 > B.y0 - 6 && t.y1 < B.y1 + 6 && t.x0 > C.x0 - tN * 1.5 && t.x1 < C.x1 + tN * 2.5)]);
  if (U.x0 > C.x0 + tN * 0.8 || U.x1 < C.x1 - tN * 0.4 || U.y1 < C.y1 - 1 || U.y0 > c.y + 2) return null;
  const Z = marge(U, 2), ech = 2, coin = Math.min(16, (Z.x1 - Z.x0) / 5, (Z.y1 - Z.y0) / 3), c0 = await rendre(pg, ech, Z, TRACE), g = c0.getContext('2d'), k = Math.round(coin * ech);
  // l'intérieur ne garde qu'un aplat uni ; les petits dessins entre les plats ne doivent pas être étirés
  const d = g.getImageData(k, k, c0.width - 2 * k, c0.height - 2 * k).data, plein = []; for (let i = 0; i < d.length; i += 4 * 97) plein.push(d[i + 3]);
  const uni = mediane(plein) > 200; if (!uni) g.clearRect(k, k, c0.width - 2 * k, c0.height - 2 * k);
  return { toile: c0, coin: k, ech, haut: +((U.y0 - c.y) / c.t.t).toFixed(2), zone: U, uni };
}

// ---------- Photos ----------
// L'image telle qu'elle est dans le PDF, en tout petit : sert à reconnaître la même photo d'une page à l'autre.
function empreinte(pg, im) {
  try {
    const o = (im.id && im.id.startsWith('g_') ? pg.page.commonObjs : pg.page.objs).get(im.id), v = toile(16, 16), g = v.getContext('2d', { willReadFrequently: true });
    if (!o || !o.bitmap) return null; g.drawImage(o.bitmap, 0, 0, 16, 16); return g.getImageData(0, 0, 16, 16).data;
  } catch { return null; }
}
const memes = (a, b) => { if (!a || !b) return false; let t = 0; for (let i = 0; i < a.length; i++) t += Math.abs(a[i] - b[i]); return t / a.length < 5; };
const opaques = (c) => { const d = pixels(c).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 200) n++; return n; };

// Ce que l'on voit vraiment sur la page imprimée : on la redessine sans la photo et on compare.
async function visibles(pg, unites) {
  const e = Math.min(0.6, 380 / pg.l), z = { x0: 0, y0: 0, x1: pg.l, y1: pg.h }, tous = unites.flatMap((u) => u.rangs), dessine = (R) => rendre(pg, e, z, (f, a, k) => R.has(k) || pg.fonds.has(k), { fond: '#808080' });
  const A = pixels(await dessine(new Set(tous)));
  for (const u of unites) {
    const B = pixels(await dessine(new Set(tous.filter((k) => !u.rangs.includes(k))))); let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, n = 0;
    for (let y = 0; y < A.height; y++) for (let x = 0; x < A.width; x++) { const i = (y * A.width + x) * 4; if (Math.abs(A.data[i] - B.data[i]) + Math.abs(A.data[i + 1] - B.data[i + 1]) + Math.abs(A.data[i + 2] - B.data[i + 2]) > 30) { n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
    u.vu = n / e / e; u.v = n ? { x0: x0 / e, y0: y0 / e, x1: (x1 + 1) / e, y1: (y1 + 1) / e } : null; if (!n) continue;
    const s = recadrer(await rendre(pg, e, z, (f, a, k) => u.rangs.includes(k)), 40);   // seule, avec ses découpes : ce que la page en montre si rien ne la recouvre
    u.a = s ? { x0: s.x / e, y0: s.y / e, x1: (s.x + s.c.width) / e, y1: (s.y + s.c.height) / e } : u.v; u.nets = s ? bordsNets(s.c) : {};
  }
}

// Les photos d'une page, chacune à sa place sur le papier. biblio garde la version la plus complète de chaque image :
// une photo coupée par le bord d'une page est souvent entière sur la page voisine.
async function photosDe(pg, n, biblio) {
  const dernier = Math.max(-1, ...pg.fonds), U = [];
  pg.images.forEach((im) => {   // une photo et son ombre, posées au même endroit, vont ensemble ; ce qui est sous le fond ne se voit pas
    if (im.fond || im.rang < dernier || (im.l < 40 && im.h < 40)) return;
    const u = U.find((x) => Math.abs(x.b.x0 - im.x0) < 1.5 && Math.abs(x.b.y0 - im.y0) < 1.5 && Math.abs(x.b.y1 - im.y1) < 1.5);
    if (u) { u.L.push(im); u.rangs.push(im.rang); u.b = union([u.b, im]); } else U.push({ L: [im], rangs: [im.rang], b: { x0: im.x0, y0: im.y0, x1: im.x1, y1: im.y1 } });
  });
  if (!U.length || U.length > 60) return [];
  await visibles(pg, U);
  const page = pg.l * pg.h, out = [];
  for (const u of U) {
    const l = u.b.x1 - u.b.x0, ech = borne(Math.max(...u.L.map((x) => (x.l || 600) / (x.x1 - x.x0))) * 1.15, 1, Math.min(2.6, 1100 / l)), im = u.L[u.L.length - 1];
    let c = await rendre(pg, ech, u.b, (f, a, k) => u.rangs.includes(k), { entier: true }), o = opaques(c); const sig = empreinte(pg, im), w = u.b.x1 - u.b.x0, h = u.b.y1 - u.b.y0;
    let m = biblio.find((x) => x.lh === im.l + 'x' + im.h && Math.abs(x.w / x.h - w / h) < 0.02 && memes(x.sig, sig));
    if (!m) biblio.push(m = { lh: im.l + 'x' + im.h, w, h, sig, c, n: 0 });
    if (o / ech / ech / w / h > m.n) { m.n = o / ech / ech / w / h; m.c = c; }   // la plus complète des copies
    if (u.vu > page * 0.0012) out.push({ m, b: u.b, a: u.a, nets: u.nets, v: u.v, vu: u.vu });
  }
  return out;
}

// Les images qui se touchent sur le papier forment une seule photo (verre et glaçons, bol et basilic).
function assembler(P, pg) {
  const G = P.map((p) => ({ L: [p], v: p.v }));
  for (let encore = true; encore;) {
    encore = false;
    for (let i = 0; i < G.length && !encore; i++) for (let j = i + 1; j < G.length; j++) if (surface(commun(marge(G[i].v, 1), G[j].v)) > 0.06 * Math.min(surface(G[i].v), surface(G[j].v))) { G[i].L.push(...G[j].L); G[i].v = union([G[i].v, G[j].v]); G.splice(j, 1); encore = true; break; }
  }
  return G.map((g) => {
    g.L.sort((a, b) => P.indexOf(a) - P.indexOf(b));   // même ordre de dessin que sur la carte
    const mx = pg.l * 0.03, my = pg.h * 0.03;
    g.L.forEach((p) => {
      const r = p.m.r || (p.m.r = recadrer(p.m.c, 24)); if (!r) return;
      const kx = (p.b.x1 - p.b.x0) / p.m.c.width, ky = (p.b.y1 - p.b.y0) / p.m.c.height, z = { x0: p.b.x0 + r.x * kx, y0: p.b.y0 + r.y * ky, x1: p.b.x0 + (r.x + r.c.width) * kx, y1: p.b.y0 + (r.y + r.c.height) * ky }, v = marge(p.a, 2.5);
      // un bord coupé net à l'intérieur de la page a été voulu par le graphiste : on le respecte. Ailleurs la photo revient entière,
      // sauf si presque tout est hors de la page (tas de glaçons) : on garde alors le morceau imprimé
      const { g: cg, d: cd, h: ch, b: cb } = p.nets, e = { x0: cg && v.x0 > mx ? v.x0 : z.x0, y0: ch && v.y0 > my ? v.y0 : z.y0, x1: cd && v.x1 < pg.l - mx ? v.x1 : z.x1, y1: cb && v.y1 < pg.h - my ? v.y1 : z.y1 };
      p.z = p.vu / (surface(e) * Math.max(r.vis, 0.05)) < 0.27 ? commun(z, { x0: Math.max(0, v.x0), y0: Math.max(0, v.y0), x1: Math.min(pg.l, v.x1), y1: Math.min(pg.h, v.y1) }) : e;
    });
    g.L = g.L.filter((p) => p.z && surface(p.z) > 0); if (!g.L.length) return null;
    const z = union(g.L.map((p) => p.z)), ech = Math.min(2.4, 900 / (z.x1 - z.x0), Math.max(...g.L.map((p) => p.m.c.width / (p.b.x1 - p.b.x0)))), c = toile((z.x1 - z.x0) * ech, (z.y1 - z.y0) * ech), x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high';
    g.L.forEach((p) => { x.save(); x.beginPath(); x.rect((p.z.x0 - z.x0) * ech, (p.z.y0 - z.y0) * ech, (p.z.x1 - p.z.x0) * ech, (p.z.y1 - p.z.y0) * ech); x.clip(); x.drawImage(p.m.c, (p.b.x0 - z.x0) * ech, (p.b.y0 - z.y0) * ech, (p.b.x1 - p.b.x0) * ech, (p.b.y1 - p.b.y0) * ech); x.restore(); });
    const r = recadrer(c, 24); if (!r || r.plein < 0.03) return null;
    const W = r.c.width, H = r.c.height, coupe = bordsNets(r.c);
    const b = { x0: z.x0 + r.x / ech, y0: z.y0 + r.y / ech }; b.x1 = b.x0 + W / ech; b.y1 = b.y0 + H / ech;
    return { toile: r.c, page: pg.n, b, v: g.v, vu: g.L.reduce((t, p) => t + p.vu, 0), plein: r.plein, rect: r.plein > 0.97, coupe, rond: !coupe.g && !coupe.d && !coupe.h && !coupe.b && Math.abs(W / H - 1) < 0.06 && Math.abs(r.plein - 0.77) < 0.05, sources: g.L.map((p) => p.m) };
  }).filter(Boolean);
}

const rvb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const enHex = (v) => '#' + v.map((x) => Math.round(borne(x, 0, 255)).toString(16).padStart(2, '0')).join('');
const vivacite = (h) => { const v = rvb(h), M = Math.max(...v); return M ? (M - Math.min(...v)) / M : 0; };
const clarte = (h) => { const [r, g, b] = rvb(h); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
const melange = (a, b, k) => { const x = rvb(a), y = rvb(b); return enHex(x.map((v, i) => v * k + y[i] * (1 - k))); };
// La police du site la plus proche de celle de la carte (celle du PDF appartient à son créateur, on ne la recopie pas)
function policeProche(nom = '') {
  const n = nom.toLowerCase();
  if (/playfair|bodoni|didot|abril|butler|bigcaslon/.test(n)) return 'Playfair Display';
  if (/garamond|times|georgia|baskerville|caslon|minion|palatino|lora|merriweather|cormorant|trajan|cinzel|roman|serif(?!.*sans)/.test(n) && !/sans/.test(n)) return 'Lora';
  if (/oswald|bebas|condensed|compressed|narrow|league|leaguegothic|impact|antonio|anton|din.*(cond|narrow)|fjalla/.test(n)) return 'Oswald';
  if (/montserrat|gotham|raleway|century ?gothic|futura/.test(n)) return 'Montserrat';
  return 'Figtree';
}

// ---------- 4. La carte complète ----------
// Rend { resto, fichiers: Map(nom -> Blob), restes: [textes à ranger à la main], photos: [autres photos trouvées] }.
export async function lireCarte(donnees, dire = () => {}) {
  const doc = await pdfjs.getDocument({ data: donnees, fontExtraProperties: true }).promise, N = Math.min(doc.numPages, 40), pages = [];
  for (let n = 1; n <= N; n++) {
    dire(`Lecture de la page ${n} sur ${N}`);
    const page = await doc.getPage(n), vue = page.getViewport({ scale: 1 }), ops = await page.getOperatorList(), cache = {};
    const police = (k) => {
      if (cache[k]) return cache[k]; let f = null; try { f = page.commonObjs.get(k); } catch { /* police absente */ }
      const nom = ((f && f.name) || '').replace(/^[A-Z]{6}\+/, '');
      return cache[k] = { nom, k: (f && f.fontMatrix && f.fontMatrix[0]) || 0.001, gras: /bold|black|heavy|semib|demi/i.test(nom) || !!(f && f.bold), ital: /ital|obli/i.test(nom) || !!(f && f.italic), puce: /wingding|dingbat|webding|symbol/i.test(nom) };
    };
    const p = { page, l: vue.width, h: vue.height, ...lirePage(ops, vue.transform, police) };
    const grand = (b) => (Math.min(b.x1, p.l) - Math.max(b.x0, 0)) / p.l > 0.85 && (Math.min(b.y1, p.h) - Math.max(b.y0, 0)) / p.h > 0.85;
    p.images.forEach((im) => { im.fond = grand(im); }); p.fonds = new Set(p.images.filter((im) => im.fond).map((im) => im.rang)); p.traces = p.traces.filter((t) => !grand(t)); p.n = n - 1; pages.push(p);
  }
  if (pages.reduce((t, p) => t + p.texte.length, 0) < 8) throw Object.assign(new Error('photo'), { code: 'photo' });
  const R = ranger(pages), { cats, tN } = R, pleines = cats.filter((c) => c.plats.length);
  if (!pleines.length) throw Object.assign(new Error('vide'), { code: 'vide' });
  const fichiers = new Map(), poser = async (nom, c, q, transparent) => { const { b, ext } = await enFichier(c, q, transparent); fichiers.set(nom + '.' + ext, b); return nom + '.' + ext; };

  dire('Couleurs et fond de la carte');
  const P0 = pages[pleines[0].page], tout = { x0: 0, y0: 0, x1: P0.l, y1: P0.h };
  // la couleur qu'il y a vraiment derrière un texte : on regarde la page sans ses textes
  const loupe = async (garder) => { const P = pixels(await rendre(P0, 300 / P0.l, tout, garder, { fond: '#ffffff' })), e = P.width / P0.l; return (L) => { const V = L.flatMap((p) => [0.05, 0.35, 0.65, 0.95].map((k) => { const i = (borne(Math.round((p.y - p.t * 0.3) * e), 0, P.height - 1) * P.width + borne(Math.round((p.x0 + (p.x1 - p.x0) * k) * e), 0, P.width - 1)) * 4; return [0, 1, 2].map((q) => P.data[i + q]); })); const m = [0, 1, 2].map((q) => mediane(V.map((v) => v[q]))); return { hex: enHex(m), uni: V.filter((v) => dist(v, m) < 30).length > V.length * 0.7 }; }; };
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), ici = pleines.filter((c) => c.page === P0.n), derriere = await loupe((f) => !TEXTE(f));
  const fond = derriere(ici.flatMap((c) => c.plats.map((d) => d.n))).hex, noms = pleines.flatMap((c) => c.plats.map((d) => d.n)), T = pleines.filter((c) => c.t).map((c) => c.t);
  const texte = plusFrequent(noms, (x) => x.c, (x) => x.s.length) || '#000000', sombre = clarte(fond) < 0.45;
  const cTitre = plusFrequent(T, (x) => x.c, (x) => x.s.length) || texte, cPrix = plusFrequent(pleines.flatMap((c) => c.plats.flatMap((d) => d.Q)), (x) => x.c) || texte;
  const vives = R.P.concat(T).filter((x) => vivacite(x.c) > 0.35 && x.c !== texte && Math.abs(clarte(x.c) - clarte(fond)) > 0.2);
  const accent = plusFrequent(vives, (x) => x.c, (x) => x.s.length) || (sombre ? '#ffed00' : cTitre), prop = (f) => mediane(T.map(f));
  const theme = {
    style: '', fond, texte, doux: melange(texte, fond, 0.72), accent, titres: cTitre, prix: cPrix, fond_image: '',
    police_titre: policeProche(plusFrequent(T, (x) => x.police, (x) => x.s.length)), police_texte: policeProche(plusFrequent(noms, (x) => x.police, (x) => x.s.length)),
    style_noms: noms.some((x) => /Playfair|Lora/.test(policeProche(x.police))) || T.some((x) => /Playfair|Lora/.test(policeProche(x.police))) ? 'bistrot' : 'street',   // proposition, à changer dans « Ma carte »
    taille_titre: +borne((prop((x) => x.t) || tN * 1.5) / tN, 1.1, 2.4).toFixed(2), espace_titre: +borne(prop((x) => Math.max(...x.parts.map((q) => q.esp))) || 0, 0, 0.3).toFixed(3), capitales: T.length > 0 && T.every((x) => R.maj(x.s)),
    cadres: 'aucun', centre: T.filter((t, i) => { const c = pleines.filter((k) => k.t)[i], b = R.boite({ t: null, plats: c.plats }); return Math.abs((t.x0 + t.x1) / 2 - (b.x0 + b.x1) / 2) < (b.x1 - b.x0) * 0.06; }).length > T.length / 2,
  };
  // les détails d'écriture : graisse, italique, lettres espacées, pointillés, style du nom du restaurant
  const D = pleines.flatMap((c) => c.plats.flatMap((d) => d.desc)), esp = (L) => mediane(L.map((x) => Math.max(...x.parts.map((q) => q.esp)))), point = pages.reduce((n, p) => n + p.texte.reduce((k, m) => k + (m.s.match(/[.·_]/g) || []).length * /^[\s.…·_]+$|[.·_]{5}/.test(m.s) + 3 * (m.s.match(/…/g) || []).length, 0), 0);
  if (T.length && !(T.filter((x) => x.gras).length > T.length / 2)) theme.titre_gras = false;
  if (R.gN) theme.plat_gras = true;
  if (esp(noms) > 0.03) theme.plat_espace = +borne(esp(noms), 0, 0.2).toFixed(3);
  if (D.length) {
    if (D.filter((x) => x.ital).length > D.length / 2) theme.desc_italique = true;
    const cD = plusFrequent(D, (x) => x.c, (x) => x.s.length); if (cD !== texte) theme.desc_couleur = cD;
    theme.desc_taille = +borne(mediane(D.map((x) => x.t)) / tN, 0.74, 0.92).toFixed(2);
  }
  if (point > noms.length * 8) theme.points = true;
  if (R.enseigne.p) { const p = R.enseigne.p; theme.enseigne = { taille: +borne(p.t / tN, 1.2, 3.4).toFixed(2), couleur: p.c, gras: !!p.gras, espace: +borne(Math.max(...p.parts.map((q) => q.esp)), 0, 0.3).toFixed(3), centre: Math.abs((p.x0 + p.x1) / 2 - pages[p.page].l / 2) < pages[p.page].l * 0.05, police: policeProche(p.police) }; }
  // prix dans une pastille de couleur, titres sur un bandeau
  const autour = (L) => { if (!L.length) return ''; const c = derriere(L); return c.uni && dist(rvb(c.hex), rvb(fond)) > 45 ? c.hex : ''; }, pastille = autour(ici.flatMap((c) => c.plats.flatMap((d) => d.Q))), bandeau = autour(ici.filter((c) => c.t).map((c) => c.t));
  if (pastille) theme.pastille = pastille; else if (Math.abs(clarte(cPrix) - clarte(fond)) < 0.18) theme.prix = texte;
  if (bandeau) theme.bandeau = bandeau; else if (Math.abs(clarte(cTitre) - clarte(fond)) < 0.18) theme.titres = texte;
  if (R.empile && theme.centre) theme.prix_dessous = true;
  const iFond = P0.images.find((im) => im.fond);
  if (iFond) {   // des panneaux de couleur entre la photo de fond et les textes : on les garde, sinon le texte devient illisible
    const f = (await loupe((q, a, k) => k === iFond.rang))(ici.flatMap((c) => c.plats.map((d) => d.n))); if (dist(rvb(f.hex), rvb(fond)) > 60) theme.panneau = fond;
  }
  if (iFond) theme.fond_image = await poser('fond', reduire(await rendre(P0, 1300 / P0.h, tout, (f, a, k) => k === iFond.rang, { fond }), 1100), 0.82, false);

  // cadres et photos
  const biblio = [], poses = [], toutes = [];
  for (let n = 0; n < pages.length; n++) {
    dire(`Cadres et photos, page ${n + 1} sur ${N}`);
    const C = cats.filter((c) => c.page === n);
    for (const c of C) {
      const s = C.filter((k) => k.t && k !== c && k.y > c.y && k.t.x0 < R.boite(c).x1 && k.t.x1 > R.boite(c).x0).sort((a, b) => a.y - b.y)[0];
      c.cadre = c.plats.length ? await cadreDe(c, pages[n], s, tN) : null;
    }
    poses.push(await photosDe(pages[n], n, biblio));
  }
  const k = 15.5 / tN;   // du papier à l'écran : les photos gardent leur taille par rapport aux textes
  poses.forEach((P, n) => assembler(P, pages[n]).forEach((ph) => {
    toutes.push(ph); const pg = pages[n], C = pleines.filter((c) => c.page === n); if (!C.length) return;
    const zone = (c) => { const L = [c.t, ...c.plats].filter(Boolean), l = c.listes; return { x0: Math.min(...L.map((d) => d.x0), ...l.map((d) => d.x0)), x1: Math.max(...L.map((d) => d.x1), ...l.map((d) => d.x1)), y0: c.y - tN, y1: Math.max(...c.plats.map((d) => d.y), ...l.map((d) => d.y1), ...c.notes.map((d) => d.y)) }; };
    const ecart = (c) => { const z = zone(c), v = ph.v; return Math.hypot(Math.max(0, z.x0 - v.x1, v.x0 - z.x1), Math.max(0, z.y0 - v.y1, v.y0 - z.y1)) + 0.05 * Math.abs((v.y0 + v.y1) / 2 - (z.y0 + z.y1) / 2); };
    const c = C.sort((a, b) => ecart(a) - ecart(b))[0], z = zone(c), cy = (ph.v.y0 + ph.v.y1) / 2, cx = (ph.v.x0 + ph.v.x1) / 2 / pg.l, l = ph.b.x1 - ph.b.x0;
    const bas = Math.max(...c.plats.map((d) => d.y), c.y), cote = ph.coupe.g || (cx < 0.42 && !ph.coupe.d) ? 'gauche' : ph.coupe.d || cx > 0.58 ? 'droite' : 'centre';
    const enHaut = cy < c.y - tN * 0.5 || (cy < (z.y0 + bas) / 2 && ph.v.y1 < bas);
    // à côté des listes (accompagnements, sauces), comme sur le papier : une seule colonne de listes, la photo en face
    const L = c.listes, colonne = L.length && L.every((x) => Math.abs(x.x0 - L[0].x0) < tN * 2) && !(c.images || []).length, face = colonne && (cote === 'gauche' ? ph.v.x1 < L[0].x0 + tN : cote === 'droite' && ph.v.x0 > Math.max(...L.map((x) => x.x1)) - tN * 3);
    (c.photos = c.photos || []).push({ ph, y: ph.v.y0, place: enHaut ? 'haut' : face ? 'liste' : 'bas', cote, l: Math.round(l * k), bord: Math.round((cote === 'droite' ? pg.l - ph.b.x1 : cote === 'gauche' ? ph.b.x0 : 0) * k), note: ph.vu });
  }));
  // une photo par plat (grilles) : chaque photo touche le nom ou le prix d'un seul plat
  pleines.forEach((c) => {
    if (!c.photos || c.photos.length < 2) return; const M = new Map();
    const ecart = (v, d) => { const L = [d.n, ...d.Q, ...d.desc], b = { x0: Math.min(...L.map((q) => q.x0)), x1: Math.max(...L.map((q) => q.x1)), y0: Math.min(...L.map((q) => q.y - q.t)), y1: Math.max(...L.map((q) => q.y)) }; return Math.hypot(Math.max(0, b.x0 - v.x1, v.x0 - b.x1), Math.max(0, b.y0 - v.y1, v.y0 - b.y1)) + 0.02 * Math.hypot((v.x0 + v.x1 - b.x0 - b.x1) / 2, (v.y0 + v.y1 - b.y0 - b.y1) / 2); };
    c.photos.forEach((x) => { const d = [...c.plats].sort((p, q) => ecart(x.ph.v, p) - ecart(x.ph.v, q))[0], e = ecart(x.ph.v, d); if (e < tN * 3 && (!M.has(d) || e < M.get(d).e)) M.set(d, { x, e }); });
    if (M.size < c.photos.length * 0.6 || M.size < c.plats.length * 0.5) return;
    M.forEach(({ x }, d) => { d.photo = x; x.ph.prise = true; c.photos.splice(c.photos.indexOf(x), 1); });
  });
  // à l'écran : deux photos au-dessus et trois en dessous au plus, les mieux visibles
  pleines.forEach((c) => {
    if (!c.photos) return; const garde = (p, n) => c.photos.filter((x) => x.place === p).sort((a, b) => b.note - a.note).slice(0, n);
    const liste = garde('liste', 9); liste.slice(1).forEach((x) => { x.place = 'bas'; });
    const haut = garde('haut', 2), bas = garde('bas', 3), h0 = Math.min(...haut.map((x) => x.ph.b.y0)), b1 = Math.max(...bas.map((x) => x.ph.b.y1));
    haut.forEach((x) => { x.dec = Math.round((x.ph.b.y0 - h0) * k); }); bas.forEach((x) => { x.dec = Math.round((b1 - x.ph.b.y1) * k); });
    c.photos = [...haut, ...liste.slice(0, 1), ...bas]; c.photos.forEach((x) => { x.ph.prise = true; });
  });

  // ce qui n'entre dans aucune case (petit menu dessiné, pictogramme…) est repris en image, tel quel
  const restes = [];
  for (let n = 0; n < pages.length; n++) {
    const cadres = cats.filter((c) => c.page === n && c.cadre).map((c) => marge(c.cadre.zone, 4)), pg = pages[n];
    const seules = cats.filter((c) => c.page === n).flatMap((c) => c.listes.filter((l) => !l.titre).map((l) => ({ l, c, x0: l.x0, x1: l.x1, y0: l.y - l.t, y1: l.y1 + l.t * 0.3 })));
    const L = R.libres((p) => p.page === n).concat(R.seuls.filter((q) => q.page === n)).map((p) => ({ p, x0: p.x0, x1: p.x1, y0: p.y - p.t * 0.85, y1: p.y + p.t * 0.3 }));
    const blocs = [];
    L.forEach((x) => blocs.push({ T: [x], b: x }));
    for (let encore = true; encore;) {   // les morceaux voisins se regroupent, avec la petite liste d'à côté
      encore = false;
      for (let i = 0; i < blocs.length && !encore; i++) {
        const s = seules.find((z) => !blocs[i].T.includes(z) && surface(commun(marge(blocs[i].b, tN * 0.9), z)) > 0); if (s) { blocs[i].T.push(s); blocs[i].b = union([blocs[i].b, s]); encore = true; break; }
        for (let j = i + 1; j < blocs.length; j++) if (surface(commun(marge(blocs[i].b, tN * 0.9), blocs[j].b)) > 0) { blocs[i].T.push(...blocs[j].T); blocs[i].b = union([blocs[i].b, blocs[j].b]); blocs.splice(j, 1); encore = true; break; }
      }
    }
    for (const b of blocs) {
      const D = pg.traces.filter((t) => !cadres.some((k) => dedans(t, k)) && surface(commun(marge(b.b, tN * 1.6), t)) > 0), mots = b.T.flatMap((x) => (x.l ? x.l.L.map((q) => q.s) : [x.p.s])).map((x) => x.replace(PUCE, ''));
      const c = cats.filter((k) => k.page === n && k.plats.length && k.y < b.b.y1).pop();
      if (!c || !D.length) { restes.push({ page: n + 1, texte: mots.join(', ') }); continue; }
      b.T.filter((x) => x.l).forEach((x) => x.c.listes.splice(x.c.listes.indexOf(x.l), 1));
      const z = marge(union([b.b, ...D]), 3), im = recadrer(await rendre(pg, 3, z, (f) => TRACE(f) || TEXTE(f)));
      if (im) (c.images = c.images || []).push({ toile: im.c, l: im.c.width / 3, x: z.x0, mots: mots.join(', ') });
    }
  }

  dire('Préparation des images');
  const s = (x) => x.replace(/\s+([,.])/g, '$1').trim(), titreListe = (x) => s(x).replace(/\s*:$/, ''), faites = [];
  const photo = async (x) => {
    const { ph } = x, d = faites.find((f) => Math.abs(f.r - ph.toile.width / ph.toile.height) < 0.03 && f.sources.length === ph.sources.length && f.sources.every((q, n) => q === ph.sources[n]));
    const src = d ? d.src : await poser('photo-' + (faites.length + 1), reduire(ph.toile, Math.round(borne(x.l * 2.4, 320, 900))), 0.84, !ph.rect); if (!d) faites.push({ sources: ph.sources, r: ph.toile.width / ph.toile.height, src });
    const o = { src, place: x.place, cote: x.cote, l: x.l, r: +(ph.toile.height / ph.toile.width).toFixed(3), bord: x.bord }, coupe = Object.keys(ph.coupe).filter((q) => ph.coupe[q]).join('');
    if (ph.rect) o.rect = true; else if (coupe) o.coupe = coupe; if (x.place === 'haut' && ph.b.y0 < -4) o.hors = +(-ph.b.y0 / (ph.b.y1 - ph.b.y0)).toFixed(2); if (ph.rond) o.rond = true; if (x.dec > 2) o.dec = x.dec; return o;
  };
  const categories = []; let i = 0;
  for (const c of cats) {
    if (!c.plats.length && !c.listes.length) { if (c.t) restes.push({ page: c.page + 1, texte: c.t.s }); continue; }
    i++;
    const grand = c.t ? c.t.parts.filter((q) => q.t > c.t.t * 0.8 && q.s.trim()) : [], petit = c.t ? c.t.parts.filter((q) => q.t <= c.t.t * 0.8 && q.s.trim()) : [];
    const o = { nom: s(grand.map((q) => q.s).join('')) || (c.t ? c.t.s : 'La carte') };
    if (petit.length) o.nom_petit = s(petit.map((q) => q.s).join(''));
    o.plats = [];
    for (const d of c.plats) {
      const e = { nom: s(d.n.s), prix: d.Q.map((q) => q.s.replace(/\s+€/, ' €')).join(' / ') }; if (d.desc.length) e.description = s(d.desc.map((q) => q.s).join(' '));
      if (d.photo) { const p = await photo({ ...d.photo, l: 170 }); e.photo = { src: p.src, r: p.r }; if (p.rect) e.photo.rect = true; }
      o.plats.push(e);
    }
    if (c.tailles) o.tailles = c.tailles;
    if (c.supplements.length) o.supplements = c.supplements.map(({ texte: t, prix, detail }) => (detail ? { texte: t, prix, detail } : { texte: t, prix }));
    if (c.notes.length) o.note = c.notes.map((k) => s(k.n.join(' '))).join('\n');
    if (c.listes.length) o.listes = c.listes.sort((a, b) => a.y - b.y).map((l) => ({ titre: l.titre ? titreListe(l.titre.s) : '', items: l.L.map((q) => q.s.replace(PUCE, '')) }));
    if (c.mentions.length) o.mention = c.mentions.join('   ');
    if (c.cadre) o.cadre = { src: await poser('cadre-' + i, c.cadre.toile, 0.9, true), coin: c.cadre.coin, ech: c.cadre.ech, haut: c.cadre.haut, uni: c.cadre.uni };
    if (c.photos && c.photos.length) { o.photos = []; for (const x of c.photos) o.photos.push(await photo(x)); }
    if (c.images) { o.images = []; for (const [n, im] of c.images.entries()) o.images.push({ src: await poser(`detail-${i}-${n + 1}`, im.toile, 0.9, true), l: Math.round(im.l * k * 1.25), alt: im.mots, ...(c.listes.length && im.x < Math.min(...c.listes.map((q) => q.x0)) ? { avant: true } : {}) }); }
    categories.push(o);
  }
  const { nom, infos } = R.enseigne;
  return { resto: { ...(nom ? { nom } : {}), ...(infos ? { infos } : {}), theme, categories }, fichiers, restes, photos: toutes.filter((x) => !x.prise).slice(0, 12), nPlats: categories.reduce((t, c) => t + c.plats.length, 0) };
}
export { lirePage, phrases, mentions, ranger, rendre, recadrer, pdfjs, OPS };
