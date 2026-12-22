// Choisit l'ambiance (lib/lettrage.js) d'un restaurant d'après sa carte : les mots des plats, les prix et le dessin de la carte.
// Ambiance.choisir(carte) → { style, doute (deuxième style possible, ou null), indices: ['kebab', 'tacos'], prix }
// S'il y a un doute, la page pose une seule question, avec les deux réponses possibles.
(() => {
  const MOTS = {
    street: 'kebab doner chawarma shawarma tacos burger burgers cheeseburger smash sandwich sandwichs pizza pizzas panini wrap wraps nuggets tenders wings frites broche galette durum naan snack hot-dog bagel donut milkshake algerienne samourai biggy bucket cordon menu-enfant canette bowl poke gaufre fast grill maxi mega junior senior pizza-margherita margherita regina calzone ramen ramens bo-bun bun-bo nems gyoza yakitori katsu loaded churros bubble-tea alloco attieke yassa mafe thieboudienne thieb braise braises pastels coupe-faim'.split(' '),
    orient: 'couscous tajine tagine tajines mezze mezzes houmous hommos falafel falafels kefta kofta pastilla brick brik chorba harira mechoui merguez zaalouk baklava labneh taboule libanais libanaise marocain marocaine tunisien tunisienne algerien algerienne oriental orientale mandi kabsa moutabal fattouche kibbe kebbe berbere msemen loukoum menthe halloumi royal ras-el-hanout chakchouka persan turc manakish tikka tandoori biryani korma masala butter-chicken curry currys taouk'.split(' '),
    bistrot: 'entrecote bavette magret confit blanquette tartare terrine rillettes boudin andouillette escargots bistrot brasserie ardoise planche planches bourguignon parmentier cassoulet mayonnaise frisee tatin profiteroles brulee onglet basse-cote moules tete-de-veau pot-au-feu quenelle croque charcuterie comte camembert poelee pichet marche jour maison dauphinois faux-filet cote-de-boeuf ile-flottante burrata risotto tagliatelle tagliatelles carbonara lasagne lasagnes ossobuco osso-buco antipasti primi secondi pizze tiramisu panna-cotta cidre cidres crepe crepes brunch pancakes avocado granola sushi sushis maki makis sashimi sashimis chirashi tempura cafe-gourmand'.split(' '),
    palace: 'homard caviar truffe truffes turbot saint-jacques langoustine langoustines pigeon pigeonneau ris-de-veau wagyu degustation emulsion espuma bisque sommelier accord accords services mignardises amuse-bouche chateaubriand signature oursin bar-de-ligne sole barbue foie-gras gastronomique etoile consomme carpaccio yuzu mousseline fumet nacre rossini morilles meuniere mille-feuille veloute blinis'.split(' '),
  };
  // des mots qu'on trouve partout ne comptent qu'un peu
  const FAIBLES = new Set('galette royal menthe maison jour marche grill bowl crepe maxi junior senior menu accord accords services signature sole bar carpaccio mayonnaise algerienne frites burger burgers comte jus tiramisu panna-cotta crepes curry veloute meuniere truffe truffes braise'.split(' '));
  // au singulier comme au pluriel
  const singulier = (s) => s.split(/[ -]/).map((x) => (x.length > 3 ? x.replace(/[sx]$/, '') : x)).join(' ');
  const LISTES = Object.entries(MOTS).map(([s, L]) => [s, [...new Set(L.map(singulier))]]), PEU = new Set([...FAIBLES].map(singulier));
  const simple = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/œ/g, 'oe').replace(/[’']/g, ' ');
  const mediane = (L) => { const t = [...L].sort((a, b) => a - b); return t.length ? t[Math.floor(t.length / 2)] : null; };
  const rvb = (h) => { const m = /^#(..)(..)(..)$/.exec(h || ''); return m && m.slice(1).map((x) => parseInt(x, 16) / 255); };
  const lum = (h) => { const c = rvb(h); return c && 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]; };
  const vif = (h) => { const c = rvb(h); return !!c && Math.max(...c) > 0.75 && Math.min(...c) < Math.max(...c) * 0.25; };

  function choisir(carte) {
    const C = carte.categories || [], plats = C.flatMap((c) => c.plats || []), t = carte.theme || {};
    const lus = [carte.nom, carte.infos, ...C.flatMap((c) => [c.nom, c.nom_petit, c.note, ...(c.plats || []).flatMap((p) => [p.nom, p.description])])].join(' ').split(/[^\p{L}\p{N}]+/u).filter(Boolean), texte = ' ' + lus.map((x) => singulier(simple(x))).join(' ') + ' ';
    const note = { street: 0, orient: 0, bistrot: 0, palace: 0 }, vus = { street: [], orient: [], bistrot: [], palace: [] };
    for (const [s, L] of LISTES) for (const r of L) {
      const T = texte.split(' ' + r + ' '), n = T.length - 1; if (!n) continue;
      const p = (PEU.has(r) ? 0.4 : 1) * (1 + Math.min(1, (n - 1) * 0.2)); note[s] += p; const i = T[0].split(' ').length - 1; vus[s].push([p, lus.slice(i, i + r.split(' ').length).join(' ').toLowerCase()]);   // le mot tel qu'il est écrit sur la carte
    }
    // le prix d'un plat : on oublie les boissons, les desserts et les suppléments, presque toujours sous 5 €
    const prix = mediane(plats.flatMap((p) => (String(p.prix || '').match(/\d+(?:[.,]\d+)?/g) || []).slice(0, 1).map((x) => parseFloat(x.replace(',', '.')))).filter((x) => x >= 5 && x < 300));
    if (prix != null) {
      if (prix < 11) note.street += 2.5; else if (prix < 15) note.street += 1;
      if (prix >= 14 && prix < 30) { note.bistrot += 1.5; note.orient += 0.5; }
      if (prix >= 28) note.palace += 2; if (prix >= 40) { note.palace += 2.5; note.street -= 2; }
    }
    // le dessin de la carte
    const police = simple([t.police_titre, t.enseigne && t.enseigne.police].join(' '));
    if (/playfair|cormorant|respira|didot|bodoni|garamond/.test(police)) { note.palace += 0.8; note.bistrot += 0.6; }
    if (/lora|serif|bitter|merriweather/.test(police)) note.bistrot += 0.8;
    if (/oswald|anton|bebas|marhey|bangers|lobster/.test(police)) note.street += 0.8;
    if ((t.espace_titre || 0) >= 0.12 && t.titre_gras === false) note.palace += 0.8;
    if ((lum(t.fond) ?? 1) < 0.25 && vif(t.accent)) note.street += 1.5;      // fond noir et couleur qui claque

    const [a, b] = Object.entries(note).sort((x, y) => y[1] - x[1]);
    // le prix et le dessin ne suffisent pas : sans mots qui penchent du même côté, on propose aussi l'ambiance voisine
    const voisin = { street: 'bistrot', orient: 'bistrot', bistrot: 'street', palace: 'bistrot' };
    const style = a[1] > 0 ? a[0] : 'street', mots = vus[style].reduce((x, y) => x + y[0], 0); let doute = b[1] > 1 && b[1] > a[1] * 0.72 ? b[0] : a[1] < 2.5 || mots < 0.9 ? voisin[style] : null;
    // sur une ardoise, la craie est chez elle : on la propose, mais la peinture reste le premier choix
    if (style === 'street' && !doute && t.style === 'ardoise' && (lum(t.fond) ?? 0) < 0.25) doute = 'craie';
    return { style, doute, prix, indices: vus[style].sort((x, y) => y[0] - x[0]).slice(0, 4).map((x) => x[1]), note };
  }
  (typeof window === 'undefined' ? globalThis : window).Ambiance = { choisir };
})();
