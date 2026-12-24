// Choisit l'ambiance (lib/lettrage.js) d'un restaurant d'après sa carte : les mots des plats, les prix et le dessin de la carte.
// Ambiance.choisir(carte) → { style, indices: ['kebab', 'tacos'], prix }
// Quatre ambiances ne se devinent pas et se choisissent à la main : craie, moderne, chef et deco.
// Ambiance.CARTES : les couleurs d'une carte de chaque ambiance, pour une démo sans PDF.
(() => {
  const MOTS = {
    street: 'kebab doner chawarma shawarma tacos sandwich sandwichs panini wrap wraps nuggets tenders wings frites broche galette durum naan snack algerienne samourai biggy cordon menu-enfant canette bowl gaufre fast grill maxi mega junior senior loaded churros braise braises coupe-faim crousty barquette americain'.split(' '),
    burger: 'burger burgers cheeseburger hamburger smash bacon hot-dog bagel milkshake milkshakes donut donuts bucket onion-rings pulled-pork cheddar pickles coleslaw frites nuggets tenders buns bun bbq'.split(' '),
    pizza: 'pizza pizzas pizze margherita margarita regina reine calzone napolitaine quattro 4-fromages burrata mozzarella parmesan risotto tagliatelle tagliatelles spaghetti penne gnocchi carbonara bolognaise lasagne lasagnes ossobuco osso-buco antipasti primi secondi tiramisu panna-cotta focaccia bruschetta prosciutto italien italienne'.split(' '),
    asie: 'ramen ramens bo-bun bun-bo pho nem nems gyoza gyozas yakitori yakitoris katsu bubble-tea poke wok pad-thai sushi sushis maki makis sashimi sashimis chirashi tempura miso udon soba edamame dim-sum rouleaux-de-printemps loc-lac teriyaki kimchi bibimbap mochi riz-cantonais donburi california'.split(' '),
    orient: 'couscous tajine tagine tajines mezze mezzes houmous hommos falafel falafels kefta kofta pastilla brick brik chorba harira mechoui merguez zaalouk baklava labneh taboule libanais libanaise marocain marocaine tunisien tunisienne algerien algerienne oriental orientale mandi kabsa moutabal fattouche kibbe kebbe berbere msemen loukoum menthe halloumi royal ras-el-hanout chakchouka persan turc manakish taouk'.split(' '),
    afrique: 'alloco attieke yassa mafe thieboudienne thieb pastels ndole garba foutou foufou placali saka-saka gombo bissap gingembre poulet-dg jollof suya accras colombo rougail bokit boudin-creole blaff dombre dombres bananes-plantains plantain plantains braise braises creole antillais antillaise africain africaine senegalais ivoirien'.split(' '),
    grill: 'entrecote bavette onglet basse-cote cote-de-boeuf faux-filet rumsteck tomahawk ribs t-bone picanha brochette brochettes grillade grillades grill braise charbon feu-de-bois cote-d-agneau steak steakhouse angus maturee black-angus'.split(' '),
    cafe: 'brunch pancakes pancake avocado granola cafe-gourmand cappuccino latte matcha cookie cookies muffin muffins cheesecake smoothie smoothies scones cinnamon oeufs-benedicte crepe crepes gaufre gaufres tartine tartines toast petit-dejeuner the chocolat-chaud'.split(' '),
    bistrot: 'entrecote bavette magret confit blanquette tartare terrine rillettes boudin andouillette escargots bistrot brasserie ardoise planche planches bourguignon parmentier cassoulet mayonnaise frisee tatin profiteroles brulee onglet basse-cote moules tete-de-veau pot-au-feu quenelle croque charcuterie comte camembert poelee pichet marche jour maison dauphinois faux-filet cote-de-boeuf ile-flottante cidre cidres'.split(' '),
    palace: 'homard caviar truffe truffes turbot saint-jacques langoustine langoustines pigeon pigeonneau ris-de-veau wagyu degustation emulsion espuma bisque sommelier accord accords services mignardises amuse-bouche chateaubriand signature oursin bar-de-ligne sole barbue foie-gras gastronomique etoile consomme carpaccio yuzu mousseline fumet nacre rossini morilles meuniere mille-feuille veloute blinis'.split(' '),
    mexique: 'quesadilla quesadillas burrito burritos guacamole fajita fajitas enchilada enchiladas nachos chili-con-carne pico-de-gallo jalapeno jalapenos tortilla tortillas tostada tostadas taquitos carnitas al-pastor cochinita mole elote mezcal tequila mexicain mexicaine tacos churros margarita'.split(' '),
    inde: 'tikka tandoori tandoor biryani korma masala butter-chicken curry currys naan cheese-naan samosa samosas pakora pakoras dal dhal palak paneer vindaloo madras raita lassi bhaji bhuna rogan-josh jalfrezi chapati paratha thali gulab-jamun kulfi indien indienne pakistanais'.split(' '),
    grec: 'moussaka souvlaki souvlakis gyros tzatziki tzatzikis feta dolmades dolma spanakopita keftedes tarama saganaki pastitsio stifado kleftiko ouzo retsina tiropita kalamata loukoumades horiatiki greek-salad'.split(' '),
    mer: 'huitre huitres moules bulots bigorneaux crevette crevettes gambas fruits-de-mer crabe tourteau araignee-de-mer palourde palourdes praire praires coques sardine sardines cabillaud daurade dorade lotte maquereau poulpe calamar calamars encornet encornets seiche coquillages coquillage criee bouillabaisse fish-and-chips crustaces poisson poissons'.split(' '),
    creperie: 'galette galettes crepe crepes sarrasin ble-noir froment bretonne breton complete super-complete suzette beurre-sale caramel-beurre-sale cidre cidres bolee kouign-amann far-breton andouille guemene creperie'.split(' '),
    taverne: 'choucroute flammekueche flammekueches flammekuche tarte-flambee tartes-flambees bretzel bretzels spaetzle spaetzles baeckeoffe munster knack knacks currywurst bratwurst jarret jambonneau welsh carbonnade carbonade maroilles estaminet taverne biere bieres pression picon saucisse saucisses'.split(' '),
    glacier: 'glacier glace glaces sorbet sorbets gelato gelati cornet cornets boule boules sundae sundaes banana-split stracciatella coupe-glacee coupes-glacees dame-blanche peche-melba cafe-liegeois chocolat-liegeois granite granita vanille pistache chantilly fraise nougatine esquimau'.split(' '),
    bar: 'mojito mojitos spritz cocktail cocktails mocktail mocktails gin-tonic pina-colada moscow-mule negroni cosmopolitan caipirinha daiquiri margarita old-fashioned expresso-martini espresso-martini bloody-mary sex-on-the-beach tequila-sunrise cuba-libre happy-hour shot shots shooter shooters rhum vodka gin whisky long-drink'.split(' '),
  };
  // des mots qu'on trouve partout ne comptent qu'un peu
  const FAIBLES = new Set('galette royal menthe maison jour marche grill bowl crepe crepes maxi junior senior menu accord accords services signature sole bar carpaccio mayonnaise algerienne frites burger burgers bacon cheddar bbq bun buns comte jus tiramisu panna-cotta curry veloute meuniere truffe truffes braise braises mozzarella parmesan reine nuggets tenders wings gingembre steak the cookie cookies muffin gaufre gaufres cheesecake tartine tartines toast brochette brochettes americain california planche tacos churros margarita curry naan mole feta tzatziki tarama dolma kalamata poisson poissons saumon crevette crevettes gambas galettes complete breton bretonne caramel-beurre-sale cidre cidres biere bieres pression saucisse saucisses munster maroilles jarret glace glaces sorbet sorbets boule boules vanille pistache chantilly fraise cafe-liegeois chocolat-liegeois dame-blanche mojito mojitos spritz cocktail cocktails mocktail mocktails rhum vodka gin whisky granite sardine sardines calamar calamars cabillaud coques'.split(' '));
  // des cuisines à petit prix, sans être du street food
  const SIMPLES = ['burger', 'pizza', 'asie', 'afrique', 'cafe', 'mexique', 'inde', 'grec', 'creperie', 'taverne', 'glacier', 'bar'];
  const CARTES = {
    street: { style: 'ardoise', fond: '#15161a', texte: '#ffffff', doux: '#b9bac0', accent: '#ffed00', police_titre: 'Figtree', police_texte: 'Figtree' },
    craie: { style: 'ardoise', fond: '#15161a', texte: '#ffffff', doux: '#b9bac0', accent: '#ffed00', police_titre: 'Figtree', police_texte: 'Figtree' },
    burger: { fond: '#f6b71e', texte: '#1f1206', doux: '#5d4210', accent: '#c4200f', titres: '#1f1206', prix: '#1f1206', police_titre: 'Montserrat', police_texte: 'Figtree', cadres: 'fin', espace_titre: 0 },
    pizza: { fond: '#9c2118', texte: '#fff5e6', doux: '#efc3ae', accent: '#ffd06b', titres: '#ffd06b', prix: '#fff5e6', police_titre: 'Lora', police_texte: 'Figtree', cadres: 'fin', espace_titre: 0.04 },
    asie: { fond: '#10141f', texte: '#ffffff', doux: '#a9b0c2', accent: '#ff5a3d', titres: '#ff5a3d', prix: '#ffffff', police_titre: 'Montserrat', police_texte: 'Figtree', cadres: 'fin', espace_titre: 0.04 },
    orient: { fond: '#143a38', texte: '#fbf3e2', doux: '#b9c9c0', accent: '#f2b34b', titres: '#f2b34b', prix: '#fbf3e2', police_titre: 'Lora', police_texte: 'Figtree', cadres: 'fin', espace_titre: 0.06 },
    afrique: { fond: '#43200c', texte: '#fff3dc', doux: '#d9b994', accent: '#ffb11f', titres: '#ffb11f', prix: '#fff3dc', police_titre: 'Montserrat', police_texte: 'Figtree', cadres: 'fin', espace_titre: 0.02 },
    grill: { fond: '#1c1a18', texte: '#f4ede3', doux: '#b5aa9d', accent: '#ff8b3d', titres: '#ff8b3d', prix: '#f4ede3', police_titre: 'Oswald', police_texte: 'Figtree', cadres: 'fin', espace_titre: 0.05 },
    cafe: { fond: '#f6d5cf', texte: '#3b1b17', doux: '#7d544d', accent: '#a93a26', titres: '#a93a26', prix: '#3b1b17', police_titre: 'Bricolage', police_texte: 'Figtree', cadres: 'fin', capitales: false, espace_titre: 0 },
    bistrot: { fond: '#f7f7f3', texte: '#1d2b23', doux: '#66736a', accent: '#1f5a3d', titres: '#1f5a3d', prix: '#1d2b23', police_titre: 'Bricolage', police_texte: 'Figtree', cadres: 'fin', capitales: false, espace_titre: 0 },
    moderne: { fond: '#dde5e4', texte: '#0f1a1c', doux: '#536467', accent: '#0d6a62', titres: '#0f1a1c', prix: '#0f1a1c', police_titre: 'Bricolage', police_texte: 'Figtree', cadres: 'aucun', capitales: false, espace_titre: 0 },
    chef: { fond: '#3b452f', texte: '#f5f3e6', doux: '#bcc3aa', accent: '#dfe3a0', titres: '#f5f3e6', prix: '#f5f3e6', police_titre: 'Playfair Display', police_texte: 'Figtree', cadres: 'aucun', capitales: false, espace_titre: 0, titre_gras: false },
    deco: { fond: '#0f2436', texte: '#f5ecd8', doux: '#a9b6c0', accent: '#e4be6c', titres: '#e4be6c', prix: '#f5ecd8', police_titre: 'Playfair Display', police_texte: 'Figtree', cadres: 'fin', espace_titre: 0.1 },
    palace: { fond: '#1d0c12', texte: '#f4e9df', doux: '#bca79f', accent: '#d6b06a', titres: '#d6b06a', prix: '#f4e9df', police_titre: 'Playfair Display', police_texte: 'Lora', cadres: 'aucun', espace_titre: 0.18, titre_gras: false },
    mexique: { fond: '#b0164f', texte: '#fff3d6', doux: '#f3b9c4', accent: '#ffc52e', titres: '#ffc52e', prix: '#fff3d6', police_titre: 'Montserrat', police_texte: 'Figtree', cadres: 'fin', espace_titre: 0.02 },
    inde: { fond: '#5a1a3c', texte: '#ffe9c4', doux: '#d6a9b4', accent: '#ff9d2e', titres: '#ff9d2e', prix: '#ffe9c4', police_titre: 'Lora', police_texte: 'Figtree', cadres: 'fin', espace_titre: 0.04 },
    grec: { fond: '#1c4f8c', texte: '#ffffff', doux: '#bcd2ea', accent: '#8cc4f5', titres: '#ffffff', prix: '#ffffff', police_titre: 'Montserrat', police_texte: 'Figtree', cadres: 'fin', espace_titre: 0.06 },
    mer: { fond: '#d8b88a', texte: '#17313d', doux: '#5d5744', accent: '#0f5a73', titres: '#17313d', prix: '#17313d', police_titre: 'Oswald', police_texte: 'Figtree', cadres: 'fin', espace_titre: 0.06 },
    creperie: { fond: '#f4cf92', texte: '#4a2110', doux: '#83582f', accent: '#bf6a14', titres: '#4a2110', prix: '#4a2110', police_titre: 'Bricolage', police_texte: 'Figtree', cadres: 'aucun', capitales: false, espace_titre: 0 },
    taverne: { fond: '#f0dfb4', texte: '#4d120e', doux: '#806344', accent: '#a51d17', titres: '#a51d17', prix: '#4d120e', police_titre: 'Lora', police_texte: 'Figtree', cadres: 'fin', capitales: false, espace_titre: 0 },
    glacier: { fond: '#bfe6dc', texte: '#4a2130', doux: '#5f6f6b', accent: '#e0567a', titres: '#4a2130', prix: '#4a2130', police_titre: 'Bricolage', police_texte: 'Figtree', cadres: 'aucun', capitales: false, espace_titre: 0 },
    bar: { fond: '#140d24', texte: '#ffffff', doux: '#b3a8c9', accent: '#ff4fa3', titres: '#ff4fa3', prix: '#ffffff', police_titre: 'Montserrat', police_texte: 'Figtree', cadres: 'fin', espace_titre: 0.08 },
  };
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
    const note = Object.fromEntries(LISTES.map(([s]) => [s, 0])), vus = Object.fromEntries(LISTES.map(([s]) => [s, []]));
    for (const [s, L] of LISTES) for (const r of L) {
      const T = texte.split(' ' + r + ' '), n = T.length - 1; if (!n) continue;
      const p = (PEU.has(r) ? 0.4 : 1) * (1 + Math.min(1, (n - 1) * 0.2)); note[s] += p; const i = T[0].split(' ').length - 1; vus[s].push([p, lus.slice(i, i + r.split(' ').length).join(' ').toLowerCase()]);   // le mot tel qu'il est écrit sur la carte
    }
    // le prix d'un plat : on oublie les boissons, les desserts et les suppléments, presque toujours sous 5 €
    const prix = mediane(plats.flatMap((p) => (String(p.prix || '').match(/\d+(?:[.,]\d+)?/g) || []).slice(0, 1).map((x) => parseFloat(x.replace(',', '.')))).filter((x) => x >= 5 && x < 300));
    // le prix ne crée pas une cuisine : hors street food, bistrot et très classe, il n'appuie que ce que les mots ont déjà montré
    const appuie = (L, p) => { for (const s of L) if (note[s] > 0) note[s] += p; };
    if (prix != null) {
      if (prix < 11) { note.street += 2.5; appuie(SIMPLES, 2.5); } else if (prix < 15) { note.street += 1; appuie(SIMPLES, 1); }
      if (prix >= 14 && prix < 30) { note.bistrot += 1.5; appuie(['grill', 'pizza', 'asie', 'inde', 'grec', 'mer', 'taverne'], 1.5); appuie(['burger', 'afrique', 'mexique'], 1); note.orient += 0.5; }
      if (prix >= 28) note.palace += 2; if (prix >= 40) { note.palace += 2.5; note.street -= 2; }
    }
    // le dessin de la carte
    const police = simple([t.police_titre, t.enseigne && t.enseigne.police].join(' '));
    if (/playfair|cormorant|respira|didot|bodoni|garamond/.test(police)) { note.palace += 0.8; note.bistrot += 0.6; }
    if (/lora|serif|bitter|merriweather/.test(police)) note.bistrot += 0.8;
    if (/oswald|anton|bebas|marhey|bangers|lobster/.test(police)) note.street += 0.8;
    if ((t.espace_titre || 0) >= 0.12 && t.titre_gras === false) note.palace += 0.8;
    if ((lum(t.fond) ?? 1) < 0.25 && vif(t.accent)) note.street += 1.5;      // fond noir et couleur qui claque

    const [a] = Object.entries(note).sort((x, y) => y[1] - x[1]), style = a[1] > 0 ? a[0] : 'street';
    return { style, prix, indices: [...new Set(vus[style].sort((x, y) => y[0] - x[0]).map((x) => x[1]))].slice(0, 4), note };
  }
  (typeof window === 'undefined' ? globalThis : window).Ambiance = { choisir, CARTES };
})();
