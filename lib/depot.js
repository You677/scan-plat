// Le site est rangé dans un dépôt GitHub public. Ce fichier s'occupe de la clé gardée sur cet appareil,
// de la lecture des fichiers du site et de l'envoi de plusieurs fichiers en une seule fois.
(() => {
  const DEPOT = 'You677/scan-plat';
  const API = 'https://api.github.com/repos/' + DEPOT;
  const BRUT = 'https://raw.githubusercontent.com/' + DEPOT + '/main/';
  const attendre = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const cle = () => localStorage.getItem('ghToken') || '';
  // GitHub répond aussi 403 quand on lui parle trop vite : la clé n'y est pour rien, il faut juste patienter
  const saturee = (x) => x.status === 429 || (x.status === 403 && (!!x.getResponseHeader('Retry-After') || x.getResponseHeader('X-RateLimit-Remaining') === '0' || /rate limit/i.test(x.responseText)));
  const refuse = (e) => !!e && !e.saturee && [401, 403].includes(e.status);

  // XMLHttpRequest plutôt que fetch : lui seul dit où en est l'envoi
  function api(chemin, corps, { methode, avance, avec = cle() } = {}) {
    return new Promise((ok, ko) => {
      const x = new XMLHttpRequest();
      x.open(methode || (corps ? 'POST' : 'GET'), API + chemin);
      x.setRequestHeader('Accept', 'application/vnd.github+json');
      if (avec) x.setRequestHeader('Authorization', 'Bearer ' + avec);
      if (corps) x.setRequestHeader('Content-Type', 'application/json');
      const debut = Date.now(), patienter = () => { x.timeout = Date.now() - debut + 45e3; };   // plus rien ne bouge depuis 45 s : on abandonne, et l'appelant recommence
      patienter(); x.upload.onprogress = (e) => { patienter(); if (avance) avance(e.loaded); };
      x.onload = () => { let r = null; try { r = JSON.parse(x.responseText); } catch { /* réponse vide */ } x.status < 300 ? ok(r) : ko(Object.assign(new Error('GitHub ' + x.status), { status: x.status, saturee: saturee(x), attente: +x.getResponseHeader('Retry-After') || 0 })); };
      x.onerror = x.ontimeout = () => ko(new Error('réseau'));
      x.send(corps ? JSON.stringify(corps) : null);
    });
  }

  async function essayer(valeur) {
    const r = await api('', null, { avec: valeur });
    if (!r.permissions || !r.permissions.push) throw Object.assign(new Error('clé sans droit d’écriture'), { status: 403 });
    // GitHub annonce les droits de la personne, pas ceux de la clé : seul un vrai envoi prouve qu'elle peut écrire (ce fichier d'essai n'est rattaché à rien)
    await api('/git/blobs', { content: 'essai', encoding: 'utf-8' }, { avec: valeur });
    localStorage.setItem('ghToken', valeur); navigator.storage?.persist?.().catch(() => {});      // demande au navigateur de ne pas faire le ménage ici
  }
  // Une clé GitHub finit par expirer : autant le savoir en ouvrant la page. On ne l'oublie que si GitHub dit deux fois qu'il ne la connaît pas (401).
  async function verifier() {
    if (!cle()) return false;
    for (let t = 0; t < 2; t++) {
      try { await api('', null); return true; } catch (e) { if (e.status !== 401) return true; }
      if (!t) await attendre(1500);
    }
    oublier(); return false;
  }
  // Ce qu'il faut dire quand une clé est refusée
  const DROITS = 'Cette clé peut lire ton site, mais pas y enregistrer. Sur GitHub, choisis « Only select repositories », puis scan-plat, avec « Contents : Read and write ».';
  const PERIMEE = 'Ta clé a expiré, ou elle a été supprimée sur GitHub. Fais-en une nouvelle et colle-la ici.';
  const raison = (e) => (!e.status ? 'Pas de connexion. Réessaie dans un instant.' : e.saturee || e.status >= 500 ? 'GitHub est occupé. Réessaie dans une minute.' : e.status === 401 ? 'GitHub ne reconnaît pas cette clé. Copie-la en entier, puis recommence.' : DROITS);
  // Une clé refusée pendant un envoi : renvoie quoi dire. Sans le droit d'écrire, elle reste là, elle ouvre encore la page.
  const refusee = (e) => { if (e && e.status === 403) return DROITS; oublier(); return PERIMEE; };
  const oublier = () => localStorage.removeItem('ghToken');
  // La page de GitHub où faire une clé, déjà remplie : un an, et seulement le droit d'écrire dans un dépôt.
  const FAIRE = 'https://github.com/settings/personal-access-tokens/new?' + new URLSearchParams({ name: 'scan-plat', description: 'Enregistrer les plats et les démos', target_name: DEPOT.split('/')[0], expires_in: 366, contents: 'write' });

  // Un fichier tout juste envoyé n'est sur le site qu'une minute plus tard : en attendant on le lit directement dans le dépôt.
  async function lire(chemin) {
    let r = null;
    try { r = await fetch(chemin + (chemin.includes('?') ? '&' : '?') + Date.now(), { cache: 'no-store' }); } catch { /* on essaie le dépôt */ }
    if (r && r.ok) return r;
    const s = await fetch(BRUT + chemin.split('?')[0], { cache: 'no-store' });
    if (!s.ok) throw Object.assign(new Error('introuvable : ' + chemin), { status: s.status });
    return s;
  }
  const json = async (chemin) => (await lire(chemin)).json();
  // La version du moment, sans attendre la mise à jour du site. Sans clé, GitHub accorde 60 lectures par heure et par connexion : à garder pour
  // les attentes courtes. Si la limite est atteinte, on se contente de la version du site.
  const frais = async (chemin) => {
    const r = await fetch(API + '/contents/' + chemin + '?ref=main&' + Date.now(), { cache: 'no-store', headers: { Accept: 'application/vnd.github.raw+json', ...(cle() ? { Authorization: 'Bearer ' + cle() } : {}) } }).catch(() => null);
    return r && r.ok ? r : lire(chemin);
  };

  // Un fichier tout neuf met une minute à arriver sur le site. Renvoie ce qu'il faut mettre devant son chemin : rien s'il y est, sinon l'adresse du dépôt.
  const base = (chemin) => fetch(chemin, { method: 'HEAD', cache: 'no-store' }).then((r) => (r.ok ? '' : BRUT), () => BRUT);

  const b64 = (b) => new Promise((ok, ko) => { const f = new FileReader(); f.onload = () => ok(f.result.slice(f.result.indexOf(',') + 1)); f.onerror = () => ko(f.error); f.readAsDataURL(b); });
  const texte = (s) => decodeURIComponent(escape(atob(s.replace(/\n/g, ''))));

  // Dépose un fichier sans l'enregistrer encore : on peut envoyer les photos pendant que la personne finit de remplir la page.
  // Renvoie son empreinte, à donner ensuite à envoyer() à la place du fichier.
  async function deposer(blob, avance = () => {}) {
    const contenu = await b64(blob);
    for (let t = 0; ; t++) {
      try { return (await api('/git/blobs', { content: contenu, encoding: 'base64' }, { avance: (n) => avance(Math.min(1, n / contenu.length)) })).sha; }
      catch (e) { avance(0); if (t > 3 || (refuse(e) && !e.attente)) throw e; await attendre(Math.max(1500 * (t + 1), e.attente * 1000)); }
    }
  }

  /* Envoie des fichiers en un seul enregistrement.
     fichiers : [[chemin, Blob ou empreinte rendue par deposer()], …] ; modifier : { chemin: (ancien) => nouveau } pour les JSON partagés, relus juste avant ;
     retirer : (chemin) => vrai pour les fichiers à enlever ; avance : (0 à 1) => …  Renvoie l'identifiant de l'enregistrement. */
  async function envoyer({ fichiers = [], modifier = {}, retirer, message, avance = () => {} }) {
    const poids = fichiers.map(([, b]) => (b.size || 0)), total = poids.reduce((a, b) => a + b, 1), parti = fichiers.map(() => 0), arbre = [], reste = fichiers.map((f, i) => [...f, i]);
    await Promise.all([0, 1, 2].map(async () => {
      while (reste.length) {
        const [chemin, b, i] = reste.shift(), sha = typeof b === 'string' ? b : await deposer(b, (k) => { parti[i] = k * poids[i]; avance(parti.reduce((x, y) => x + y, 0) / total); });
        arbre.push({ path: chemin, mode: '100644', type: 'blob', sha });
      }
    }));
    for (let essai = 0; ; essai++) {   // on recommence si le site a bougé entre-temps
      const ref = (await api('/git/ref/heads/main?' + Date.now())).object.sha, tete = await api('/git/commits/' + ref), plus = [];
      for (const chemin in modifier) {
        let ancien; try { ancien = JSON.parse(texte((await api('/contents/' + chemin + '?ref=' + ref)).content)); } catch (e) { if (e.status !== 404) throw e; }
        const b = await api('/git/blobs', { content: JSON.stringify(modifier[chemin](ancien), null, 1) + '\n', encoding: 'utf-8' });
        plus.push({ path: chemin, mode: '100644', type: 'blob', sha: b.sha });
      }
      if (retirer) for (const f of (await api('/git/trees/' + tete.tree.sha + '?recursive=1')).tree || []) if (f.type === 'blob' && retirer(f.path) && !arbre.some((a) => a.path === f.path)) plus.push({ path: f.path, mode: '100644', type: 'blob', sha: null });
      const t = await api('/git/trees', { base_tree: tete.tree.sha, tree: [...arbre, ...plus] }), c = await api('/git/commits', { message, tree: t.sha, parents: [ref] });
      try { await api('/git/refs/heads/main', { sha: c.sha }, { methode: 'PATCH' }); avance(1); return c.sha; } catch (e) { if (e.status !== 422 || essai > 4) throw e; await attendre(400 * (essai + 1)); }
    }
  }

  // Regroupe des photos dans un paquet .tar : quelques gros envois passent mieux qu'une centaine de petits.
  function paquet(liste) {
    const morceaux = [];
    for (const [nom, b] of liste) {
      const e = new Uint8Array(512), ecrire = (s, o) => { for (let i = 0; i < s.length; i++) e[o + i] = s.charCodeAt(i); };
      ecrire(nom, 0); ecrire('0000644\0', 100); ecrire('0000000\0', 108); ecrire('0000000\0', 116); ecrire(b.size.toString(8).padStart(11, '0') + '\0', 124); ecrire('00000000000\0', 136); ecrire('        ', 148); ecrire('0', 156); ecrire('ustar\0' + '00', 257);
      ecrire(e.reduce((a, x) => a + x, 0).toString(8).padStart(6, '0') + '\0 ', 148);
      morceaux.push(e, b, new Uint8Array((512 - b.size % 512) % 512));
    }
    return new Blob([...morceaux, new Uint8Array(1024)], { type: 'application/x-tar' });
  }

  const court = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30).replace(/-$/, '');
  // Identifiant d'un nouveau fichier : le nom, puis quatre caractères pour ne jamais retomber sur un ancien
  const identifiant = (nom, defaut) => (court(nom) || defaut) + '-' + Date.now().toString(36).slice(-4);

  window.Depot = { SITE: 'https://you677.github.io/scan-plat/', cle, essayer, verifier, raison, refusee, FAIRE, refuse, api, lire, json, frais, base, deposer, envoyer, paquet, identifiant };
})();
