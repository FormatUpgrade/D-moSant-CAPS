/* Santé CAPS : démonstration fictive.
   Tout reste dans le navigateur (localStorage + IndexedDB). Aucun serveur, aucun envoi. */
(function () {
  'use strict';

  /* ===================== Constantes ===================== */
  const KEY = 'santecaps_demo_v3';
  const SKEY = 'santecaps_session_v3';
  const PKEY = 'santecaps_prefs_v1';
  const DEMO_PASS = '1234';
  const GESTION_LOGIN = 'gestionnaire.rh';

  const STATUTS = {
    recu: { label: 'Reçu', icon: '📥', ordre: 0 },
    verifier: { label: 'À vérifier', icon: '🔍', ordre: 1 },
    completer: { label: 'À compléter', icon: '✏️', ordre: 2 },
    valide: { label: 'Validé', icon: '✅', ordre: 3 }
  };
  const TYPES = {
    arret: { label: 'Arrêt maladie', icon: '🩺', aide: 'Document donné par un médecin' },
    prolongation: { label: 'Prolongation d’arrêt', icon: '📅', aide: 'Mon arrêt continue plus longtemps' },
    absence: { label: 'Justificatif d’absence', icon: '📝', aide: 'Une autre raison d’absence' }
  };
  const MOTIFS = [
    'Document illisible',
    'Dates manquantes ou incohérentes',
    'Document incomplet (signature, cachet)',
    'Mauvais type de document',
    'Autre problème'
  ];

  /* ===================== Utilitaires ===================== */
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&', '<': '<', '>': '>', '"': '"', [String.fromCharCode(39)]: ''' }[c]));
  const pad = n => String(n).padStart(2, '0');
  const toISO = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const parseD = s => { const p = s.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); };
  const fmtD = s => (s ? parseD(s).toLocaleDateString('fr-FR') : '');
  const fmtDT = iso => new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const jours = (a, b) => Math.round((parseD(b) - parseD(a)) / 864e5) + 1;
  const nbJours = n => n + ' jour' + (n > 1 ? 's' : '');
  const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const makeLogin = (prenom, nom) => (norm(prenom) + '.' + norm(nom)).replace(/[^a-z0-9.]+/g, '').replace(/^\.+|\.+$/g, '');
  const fmtSize = n => (n < 1048576 ? Math.max(1, Math.round(n / 1024)) + ' Ko' : (n / 1048576).toFixed(1).replace('.', ',') + ' Mo');
  const nomComplet = a => a.nom.toUpperCase() + ' ' + a.prenom;

  function safeGetStorage(store, k) {
    try { return store.getItem(k); } catch (e) { return null; }
  }
  function safeSetStorage(store, k, v) {
    try { store.setItem(k, v); return true; } catch (e) { return false; }
  }
  function safeRemoveStorage(store, k) {
    try { store.removeItem(k); } catch (e) { /* ignoré */ }
  }

  function periode(d) {
    if (!d.fin) return 'depuis le ' + fmtD(d.debut) + ' (fin inconnue)';
    if (d.fin === d.debut) return 'le ' + fmtD(d.debut);
    return 'du ' + fmtD(d.debut) + ' au ' + fmtD(d.fin);
  }
  function dureeTxt(d) { return d.fin ? nbJours(jours(d.debut, d.fin)) : 'à confirmer'; }
  function badge(st) { const s = STATUTS[st]; return '<span class="badge badge-' + st + '"><span aria-hidden="true">' + s.icon + '</span> ' + s.label + '</span>'; }

  let toastT;
  function toast(msg) {
    const t = $('#toast');
    if (!t) return;
    t.textContent = msg;
    clearTimeout(toastT);
    toastT = setTimeout(() => { t.textContent = ''; }, 8000);
  }

  /* ===================== Données (départ à zéro) ===================== */
  let memState = null;

  function seed() {
    const agents = [
      { id: 'a1', login: 'lea.bernard', password: DEMO_PASS, prenom: 'Léa', nom: 'Bernard', service: 'Atelier', responsable: 'Hélène Vasseur', email: 'lea.bernard@demo-sante-caps.fr' },
      { id: 'a2', login: 'karim.haddad', password: DEMO_PASS, prenom: 'Karim', nom: 'Haddad', service: 'Logistique', responsable: 'Hélène Vasseur', email: 'karim.haddad@demo-sante-caps.fr' },
      { id: 'a3', login: 'sophie.lemoine', password: DEMO_PASS, prenom: 'Sophie', nom: 'Lemoine', service: 'Accueil', responsable: 'Paul Girard', email: 'sophie.lemoine@demo-sante-caps.fr' },
      { id: 'a4', login: 'julien.roche', password: DEMO_PASS, prenom: 'Julien', nom: 'Roche', service: 'Maintenance', responsable: 'Paul Girard', email: 'julien.roche@demo-sante-caps.fr' },
      { id: 'a5', login: 'nadia.cordier', password: DEMO_PASS, prenom: 'Nadia', nom: 'Cordier', service: 'Administration', responsable: 'Paul Girard', email: 'nadia.cordier@demo-sante-caps.fr' }
    ];

    const gestionnaire = {
      login: GESTION_LOGIN,
      password: DEMO_PASS,
      label: 'Gestionnaire RH (démo)'
    };

    return { v: 3, counter: 1, gestionnaire: gestionnaire, agents: agents, dossiers: [] };
  }

  function sanitizeDossier(d) {
    if (!d || typeof d !== 'object') return null;
    const fichier = d.fichier && d.fichier.name ? d.fichier : null;
    if (!fichier && d.statut === 'valide') return null;
    return d;
  }

  function normalizeState(s) {
    const fallback = seed();
    if (!s || !Array.isArray(s.agents) || !Array.isArray(s.dossiers)) return null;
    const agents = s.agents.map((a, idx) => ({
      id: a.id || ('a' + (idx + 1)),
      login: norm((a.login || makeLogin(a.prenom || '', a.nom || '')).trim()),
      password: String(a.password || DEMO_PASS),
      prenom: String(a.prenom || ''),
      nom: String(a.nom || ''),
      service: String(a.service || ''),
      responsable: String(a.responsable || ''),
      email: String(a.email || '')
    }));
    const gestionnaire = {
      login: norm((s.gestionnaire && s.gestionnaire.login) || GESTION_LOGIN),
      password: String((s.gestionnaire && s.gestionnaire.password) || DEMO_PASS),
      label: String((s.gestionnaire && s.gestionnaire.label) || fallback.gestionnaire.label)
    };
    const dossiers = s.dossiers.map(sanitizeDossier).filter(Boolean);
    return {
      v: 3,
      counter: Number(s.counter) || 1,
      gestionnaire: gestionnaire,
      agents: agents,
      dossiers: dossiers
    };
  }

  function load() {
    try {
      const str = safeGetStorage(window.localStorage, KEY);
      if (str) {
        const normState = normalizeState(JSON.parse(str));
        if (normState) {
          memState = normState;
          persist(normState);
          return normState;
        }
      }
    } catch (e) { /* on repart d'un état vierge */ }
    const s = seed();
    memState = s;
    persist(s);
    return s;
  }
  function persist(s) {
    const target = s || state;
    memState = target;
    return safeSetStorage(window.localStorage, KEY, JSON.stringify(target));
  }

  let state = load();
  const agentOf = id => state.agents.find(a => a.id === id);
  const dossierOf = id => state.dossiers.find(d => d.id === id);
  const byRecent = (x, y) => y.createdAt.localeCompare(x.createdAt);
  function nextNum() { const n = state.counter++; return 'CAPS-' + new Date().getFullYear() + '-' + String(n).padStart(4, '0'); }

  /* ===================== Fichiers (IndexedDB) ===================== */
  const memFiles = new Map();
  const idb = {
    db: null,
    open() {
      if (this.db) return Promise.resolve(this.db);
      if (!('indexedDB' in window)) return Promise.reject(new Error('no idb'));
      return new Promise((res, rej) => {
        const r = indexedDB.open('santecaps_files', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('files');
        r.onsuccess = () => { this.db = r.result; res(this.db); };
        r.onerror = () => rej(r.error);
      });
    },
    async put(key, blob) {
      const db = await this.open();
      return new Promise((res, rej) => {
        const tx = db.transaction('files', 'readwrite');
        tx.objectStore('files').put(blob, key);
        tx.oncomplete = res; tx.onerror = () => rej(tx.error);
      });
    },
    async get(key) {
      const db = await this.open();
      return new Promise((res, rej) => {
        const rq = db.transaction('files').objectStore('files').get(key);
        rq.onsuccess = () => res(rq.result || null); rq.onerror = () => rej(rq.error);
      });
    },
    async clear() {
      const db = await this.open();
      return new Promise((res, rej) => {
        const tx = db.transaction('files', 'readwrite');
        tx.objectStore('files').clear();
        tx.oncomplete = res; tx.onerror = () => rej(tx.error);
      });
    }
  };
  async function putFile(key, blob) { memFiles.set(key, blob); try { await idb.put(key, blob); } catch (e) { /* mémoire seulement */ } }
  async function getFile(key) { if (memFiles.has(key)) return memFiles.get(key); try { return await idb.get(key); } catch (e) { return null; } }

  function compressImage(file) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, 1600 / Math.max(img.width, img.height));
        const w = Math.round(img.width * k), h = Math.round(img.height * k);
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        c.toBlob(b => { URL.revokeObjectURL(url); b ? res(b) : rej(new Error('blob')); }, 'image/jpeg', 0.85);
      };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('image')); };
      img.src = url;
    });
  }

  /* ===================== Préférences d'affichage ===================== */
  let prefs = { size: '1', contrast: 'off', readable: 'off', motion: 'off' };
  try { Object.assign(prefs, JSON.parse(safeGetStorage(window.localStorage, PKEY)) || {}); } catch (e) { /* valeurs par défaut */ }
  function applyPrefs() {
    const h = document.documentElement;
    h.dataset.size = prefs.size; h.dataset.contrast = prefs.contrast;
    h.dataset.readable = prefs.readable; h.dataset.motion = prefs.motion;
    $$('[data-action="pref-size"]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.val === prefs.size)));
    $$('[data-action="pref-toggle"]').forEach(b => b.setAttribute('aria-pressed', String(prefs[b.dataset.key] === 'on')));
    safeSetStorage(window.localStorage, PKEY, JSON.stringify(prefs));
  }

  /* ===================== Session simulée ===================== */
  let memSession = null;
  function getSession() {
    try {
      const s = safeGetStorage(window.sessionStorage, SKEY);
      return s ? JSON.parse(s) : memSession;
    } catch (e) { return memSession; }
  }
  function setSession(s) {
    memSession = s;
    if (s) safeSetStorage(window.sessionStorage, SKEY, JSON.stringify(s));
    else safeRemoveStorage(window.sessionStorage, SKEY);
  }
  function go(h) { if (location.hash === h) render(); else location.hash = h; }

  /* ===================== En-tête ===================== */
  function renderHeader() {
    const hdr = $('#site-header');
    if (!hdr) return;
    const s = getSession();
    const a = s && s.role === 'agent' ? agentOf(s.agentId) : null;
    const home = s ? (s.role === 'agent' ? '#/agent' : '#/gestion') : '#/';
    hdr.innerHTML =
      '<div class="header-inner">' +
      '<a class="brand" href="' + home + '"><img data-logo src="logo_caps.png" alt="" class="logo-sm"><span class="brand-name">Santé CAPS</span><span class="sr-only"> : accueil</span></a>' +
      (s ? '<div class="who"><span class="who-name">' + (a ? esc(a.prenom + ' ' + a.nom) : esc(state.gestionnaire.label)) + '</span>' +
        '<span class="role-tag">' + (a ? 'Agent' : 'Gestionnaire') + '</span>' +
        '<button type="button" class="btn btn-secondary btn-small" data-action="logout">Se déconnecter</button></div>' : '') +
      '</div>';
  }

  /* ===================== Vues : accueil et connexion ===================== */
  let loginPrefill = { login: '', pass: '', error: '' };

  function setPrefill(login, pass) {
    loginPrefill = { login: login, pass: pass, error: '' };
  }

  function viewHome() {
    return {
      title: 'Accueil',
      html:
        '<section class="hero">' +
        '<img data-logo src="logo_caps.png" alt="Logo CAPS" class="logo-md">' +
        '<h1 id="page-title" tabindex="-1">Santé CAPS</h1>' +
        '<p class="lead">Déposez vos justificatifs d’absence simplement, en quelques étapes.</p>' +
        '<h2>Vous êtes :</h2>' +
        '<div class="choices">' +
        '<a class="big-btn" href="#/connexion-agent"><span class="pict" aria-hidden="true">🙋</span><span><strong>Je suis agent</strong><small>Connexion avec identifiant et mot de passe</small></span></a>' +
        '<a class="big-btn" href="#/connexion-gestion"><span class="pict" aria-hidden="true">🗂️</span><span><strong>Je suis gestionnaire</strong><small>Connexion espace RH et administration</small></span></a>' +
        '</div></section>'
    };
  }

  function viewLoginAgent() {
    const err = loginPrefill.error;
    const valLogin = loginPrefill.login;
    const valPass = loginPrefill.pass;
    loginPrefill.error = '';

    return {
      title: 'Connexion agent',
      html:
        '<a class="back" href="#/">← Retour</a>' +
        '<h1 id="page-title" tabindex="-1">Connexion agent</h1>' +
        '<p class="lead">Saisissez votre identifiant (format <code>prenom.nom</code>) et votre mot de passe de démonstration.</p>' +
        (err ? '<div class="alert alert-err" role="alert"><span class="alert-icon" aria-hidden="true">⚠️</span><div><strong>Connexion impossible</strong><br>' + esc(err) + '</div></div>' : '') +
        '<div class="grid-2">' +
        '<form class="card" data-form="login-agent" novalidate>' +
        '<h2>S’identifier</h2>' +
        '<div class="field"><label for="ag-login">Identifiant</label><input type="text" id="ag-login" name="login" value="' + esc(valLogin) + '" autocomplete="username" placeholder="ex. sophie.lemoine"' + (err ? ' aria-invalid="true"' : '') + '></div>' +
        '<div class="field"><label for="ag-pass">Mot de passe</label><input type="password" id="ag-pass" name="password" value="' + esc(valPass) + '" autocomplete="current-password" placeholder="••••"' + (err ? ' aria-invalid="true"' : '') + '></div>' +
        '<button type="submit" class="btn btn-primary">Se connecter</button>' +
        '</form>' +
        '<section class="card" aria-labelledby="h-demo-ag">' +
        '<h2 id="h-demo-ag">Comptes agents fictifs (démo)</h2>' +
        '<p class="small muted">Mot de passe commun : <code>' + esc(DEMO_PASS) + '</code>. Cliquez sur « Préremplir » pour tester un compte :</p>' +
        '<ul class="demo-creds">' +
        state.agents.map(a =>
          '<li><span><strong>' + esc(a.prenom + ' ' + a.nom) + '</strong> · <code>' + esc(a.login) + '</code> <span class="muted small">(' + esc(a.service) + ')</span></span>' +
          '<button type="button" class="btn btn-secondary btn-small" data-action="fill-agent" data-login="' + esc(a.login) + '" data-pass="' + esc(a.password) + '">Préremplir</button></li>'
        ).join('') +
        '</ul></section></div>'
    };
  }

  function viewLoginGestion() {
    const err = loginPrefill.error;
    const valLogin = loginPrefill.login;
    const valPass = loginPrefill.pass;
    loginPrefill.error = '';

    return {
      title: 'Connexion gestionnaire',
      html:
        '<a class="back" href="#/">← Retour</a>' +
        '<h1 id="page-title" tabindex="-1">Connexion gestionnaire</h1>' +
        '<p class="lead">Saisissez l’identifiant et le mot de passe de démonstration pour accéder à l’espace RH.</p>' +
        (err ? '<div class="alert alert-err" role="alert"><span class="alert-icon" aria-hidden="true">⚠️</span><div><strong>Connexion impossible</strong><br>' + esc(err) + '</div></div>' : '') +
        '<div class="grid-2">' +
        '<form class="card" data-form="login-gestion" novalidate>' +
        '<h2>Espace gestionnaire / admin</h2>' +
        '<div class="field"><label for="mg-login">Identifiant</label><input type="text" id="mg-login" name="login" value="' + esc(valLogin) + '" autocomplete="username" placeholder="gestionnaire.rh"' + (err ? ' aria-invalid="true"' : '') + '></div>' +
        '<div class="field"><label for="mg-pass">Mot de passe</label><input type="password" id="mg-pass" name="password" value="' + esc(valPass) + '" autocomplete="current-password" placeholder="••••"' + (err ? ' aria-invalid="true"' : '') + '></div>' +
        '<button type="submit" class="btn btn-primary">Accéder à l’espace gestionnaire</button>' +
        '</form>' +
        '<section class="card" aria-labelledby="h-demo-mg">' +
        '<h2 id="h-demo-mg">Compte gestionnaire fictif (démo)</h2>' +
        '<ul class="demo-creds">' +
        '<li><span>Identifiant : <code>' + esc(state.gestionnaire.login) + '</code><br>Mot de passe : <code>' + esc(state.gestionnaire.password) + '</code></span>' +
        '<button type="button" class="btn btn-secondary btn-small" data-action="fill-gestion" data-login="' + esc(state.gestionnaire.login) + '" data-pass="' + esc(state.gestionnaire.password) + '">Préremplir</button></li>' +
        '</ul></section></div>'
    };
  }

  /* ===================== Vues : espace agent ===================== */
  function timelineHTML(d) {
    return '<ol class="timeline">' + d.events.slice().reverse().map(e =>
      '<li><time datetime="' + esc(e.at) + '">' + fmtDT(e.at) + '</time><span>' + esc(e.text) + '</span></li>').join('') + '</ol>';
  }
  function messagesHTML(d, viewer) {
    if (!d.messages.length) return '<p class="muted">Aucun message pour l’instant.</p>';
    const a = agentOf(d.agentId);
    return '<ul class="msgs">' + d.messages.map(m => {
      const mine = m.from === viewer;
      const who = viewer === 'agent'
        ? (mine ? 'Votre réponse' : 'Message du service RH')
        : (mine ? 'Vous (RH)' : 'Réponse de ' + a.prenom + ' ' + a.nom);
      return '<li class="msg msg-' + m.from + '"><p class="msg-meta"><strong>' + esc(who) + '</strong> <time datetime="' + esc(m.at) + '">' + fmtDT(m.at) + '</time>' +
        (m.motif ? ' <span class="badge badge-neutral">' + esc(m.motif) + '</span>' : '') +
        (m.cc ? ' <span class="muted">(responsable prévenu)</span>' : '') + '</p><p>' + esc(m.text) + '</p></li>';
    }).join('') + '</ul>';
  }

  function viewAgentHome() {
    const s = getSession(), a = agentOf(s.agentId);
    const mine = state.dossiers.filter(d => d.agentId === a.id).sort(byRecent);
    const unread = d => d.messages.filter(m => m.from === 'gestion' && !m.lu).length;
    const alerts = mine.filter(d => unread(d) || (d.requiresProof && d.statut === 'completer')).map(d => {
      if (d.requiresProof && d.statut === 'completer') {
        return '<div class="alert alert-err" role="status"><span class="alert-icon" aria-hidden="true">❗</span><div><strong>Justificatif impérativement demandé par le service RH.</strong><br>' +
          'Absence enregistrée : « ' + esc(TYPES[d.type].label) + ' », ' + esc(periode(d)) + '. ' +
          '<a href="#/agent/depot/' + d.id + '">Déposer mon justificatif maintenant</a> · <a href="#/agent/dossier/' + d.id + '">Voir les détails</a></div></div>';
      }
      return '<div class="alert alert-warn" role="status"><span class="alert-icon" aria-hidden="true">💬</span><div><strong>Vous avez un message du service RH.</strong><br>' +
        'Dossier « ' + esc(TYPES[d.type].label) + ' », ' + esc(periode(d)) + '. <a href="#/agent/dossier/' + d.id + '">Lire le message</a></div></div>';
    }).join('');
    const list = mine.length
      ? '<ul class="dossier-list">' + mine.map(d =>
        '<li class="card"><div class="dc-top"><strong>' + esc(TYPES[d.type].label) + '</strong>' + badge(d.statut) + '</div>' +
        '<p>' + esc(periode(d)) + '</p>' +
        (d.requiresProof && d.statut === 'completer' ? '<p><span class="badge badge-warn">❗ Justificatif attendu</span></p>' : '') +
        (unread(d) ? '<p><span class="badge badge-warn">💬 ' + unread(d) + ' nouveau message</span></p>' : '') +
        '<div class="btn-row" style="margin-top:0.5rem">' +
        (d.statut === 'completer' ? '<a class="btn btn-primary btn-small" href="#/agent/depot/' + d.id + '">📤 Déposer le justificatif</a>' : '') +
        '<a class="btn btn-secondary btn-small" href="#/agent/dossier/' + d.id + '">Voir le dossier<span class="sr-only"> ' + esc(TYPES[d.type].label) + ', ' + esc(periode(d)) + '</span></a></div></li>').join('') + '</ul>'
      : '<p class="card">Aucun dossier ou absence enregistrée pour le moment. Vous pouvez déposer un justificatif ci-dessus.</p>';
    return {
      title: 'Mon espace',
      html:
        '<h1 id="page-title" tabindex="-1">Bonjour ' + esc(a.prenom) + '</h1>' + alerts +
        '<div class="cta-row"><a class="big-btn primary" href="#/agent/depot"><span class="pict" aria-hidden="true">📤</span><span><strong>Déposer un justificatif</strong><small>Arrêt maladie, prolongation ou absence</small></span></a></div>' +
        '<section class="card" aria-labelledby="h-infos"><h2 id="h-infos">Mes informations</h2>' +
        '<dl class="dl"><dt>Identifiant</dt><dd><code>' + esc(a.login) + '</code></dd><dt>Nom</dt><dd>' + esc(a.nom) + '</dd><dt>Prénom</dt><dd>' + esc(a.prenom) + '</dd><dt>Service</dt><dd>' + esc(a.service) + '</dd><dt>Responsable</dt><dd>' + esc(a.responsable) + '</dd></dl>' +
        '<p class="muted small">Ces informations sont remplies automatiquement. Seuls les gestionnaires/administrateurs peuvent les modifier.</p></section>' +
        '<section aria-labelledby="h-dep"><h2 id="h-dep">Mes dépôts et absences</h2>' + list + '</section>'
    };
  }

  function viewAgentDossier(id) {
    const s = getSession(), d = dossierOf(id);
    if (!d || d.agentId !== s.agentId) return null;
    let ch = false;
    d.messages.forEach(m => { if (m.from === 'gestion' && !m.lu) { m.lu = true; ch = true; } });
    if (ch) persist();
    const t = TYPES[d.type];
    const docLabel = d.fichier ? d.fichier.name : 'Aucun justificatif déposé pour l’instant';
    return {
      title: t.label,
      html:
        '<a class="back" href="#/agent">← Retour à mon espace</a>' +
        '<h1 id="page-title" tabindex="-1">' + esc(t.label) + '</h1>' +
        '<p>' + badge(d.statut) + '</p>' +
        (d.statut === 'completer'
          ? '<div class="alert alert-warn"><span class="alert-icon" aria-hidden="true">✏️</span><div><strong>' +
            (d.requiresProof ? 'Un justificatif est impérativement demandé pour cette absence.' : 'Le service RH a besoin d’un nouveau document.') +
            '</strong><br>Consultez le message ci-dessous, puis déposez votre justificatif.<div class="btn-row"><a class="btn btn-primary" href="#/agent/depot/' + d.id + '">📤 ' + (d.fichier ? 'Déposer un nouveau document' : 'Déposer le justificatif') + '</a></div></div></div>'
          : '') +
        '<section class="card"><h2>Mon dossier</h2><dl class="dl">' +
        '<dt>Numéro</dt><dd>' + esc(d.num) + '</dd>' +
        '<dt>Période</dt><dd>' + esc(periode(d)) + '</dd>' +
        '<dt>Durée</dt><dd>' + esc(dureeTxt(d)) + '</dd>' +
        '<dt>Document</dt><dd>' + esc(docLabel) + '</dd>' +
        '<dt>Enregistré le</dt><dd>' + fmtDT(d.createdAt) + '</dd></dl></section>' +
        '<section class="card" aria-labelledby="h-msg"><h2 id="h-msg">Messages</h2>' + messagesHTML(d, 'agent') +
        (d.messages.length
          ? '<form data-form="reply" data-id="' + d.id + '" novalidate style="margin-top:1rem"><div class="field"><label for="reply-text">Répondre au service RH</label><textarea id="reply-text" name="text" rows="3" maxlength="500"></textarea><p class="field-error" id="reply-err" role="alert"></p></div><button class="btn btn-primary" type="submit">Envoyer ma réponse</button></form>'
          : '') + '</section>' +
        '<section class="card" aria-labelledby="h-hist"><h2 id="h-hist">Historique</h2>' + timelineHTML(d) + '</section>'
    };
  }

  /* ===================== Assistant de dépôt ===================== */
  let wiz = null;
  const viewUrls = [];
  const dlgUrls = [];
  let lastTriggerEl = null;

  function clearWizUrl() {
    if (wiz && wiz.fileUrl) {
      URL.revokeObjectURL(wiz.fileUrl);
      wiz.fileUrl = null;
    }
  }

  function initWiz(replaceId) {
    clearWizUrl();
    const s = getSession();
    wiz = { step: 1, type: '', debut: '', fin: '', finInconnue: false, commentaire: '', file: null, fileUrl: null, lisible: false, errors: [], replaceId: null, num: null, doneId: null };
    if (replaceId && s) {
      const d = dossierOf(replaceId);
      if (d && d.agentId === s.agentId) {
        wiz.replaceId = d.id; wiz.type = d.type; wiz.debut = d.debut; wiz.fin = d.fin || ''; wiz.finInconnue = !d.fin; wiz.step = 2;
      }
    }
  }

  function viewDepot() {
    const s = getSession(), a = agentOf(s.agentId);
    if (!wiz) initWiz();
    const errs = wiz.errors || [];
    wiz.errors = [];
    const step = wiz.step;
    const errMsg = id => { const e = errs.find(x => x.id === id); return e ? e.msg : ''; };
    const fieldErr = id => (errMsg(id) ? '<p class="field-error" id="' + id + '-err">⚠️ ' + esc(errMsg(id)) + '</p>' : '');
    const aria = id => (errMsg(id) ? ' aria-invalid="true" aria-describedby="' + id + '-err"' : '');

    const head = step < 5
      ? '<a class="back" href="#/agent">← Annuler et revenir à mon espace</a>' +
        '<p class="stepcount">Étape ' + step + ' sur 4</p>' +
        '<div class="bar" role="progressbar" aria-label="Progression du dépôt" aria-valuemin="1" aria-valuemax="4" aria-valuenow="' + step + '" aria-valuetext="Étape ' + step + ' sur 4"><span style="width:' + step * 25 + '%"></span></div>'
      : '';
    const summary = errs.length
      ? '<div class="alert alert-err" role="alert" id="err-sum" tabindex="-1"><span class="alert-icon" aria-hidden="true">⚠️</span><div><strong>' +
        (errs.length > 1 ? 'Il y a ' + errs.length + ' points à corriger' : 'Il y a un point à corriger') + '</strong><ul>' +
        errs.map(e => '<li><a href="#" data-action="focus-field" data-id="' + e.id + '">' + esc(e.msg) + '</a></li>').join('') + '</ul></div></div>'
      : '';
    const nav = (back, label) =>
      '<div class="btn-row">' + (back ? '<button type="button" class="btn btn-secondary" data-action="wiz-back">← Retour</button>' : '') +
      '<button type="submit" class="btn btn-primary">' + label + '</button></div>';

    let body = '';
    let title = 'Déposer un justificatif';

    if (step === 1) {
      body =
        '<h1 id="page-title" tabindex="-1">Quel document voulez-vous déposer ?</h1>' +
        '<form data-form="wiz" novalidate><fieldset><legend class="sr-only">Type de document</legend>' +
        Object.keys(TYPES).map(k =>
          '<label class="choice"><input type="radio" name="type" id="type-' + k + '" value="' + k + '"' + (wiz.type === k ? ' checked' : '') + (k === 'arret' ? aria('type-arret') : '') + '>' +
          '<span class="choice-body"><span class="pict" aria-hidden="true">' + TYPES[k].icon + '</span><span><strong>' + esc(TYPES[k].label) + '</strong><small>' + esc(TYPES[k].aide) + '</small></span></span></label>').join('') +
        fieldErr('type-arret') + '</fieldset>' + nav(false, 'Continuer →') + '</form>';
    } else if (step === 2) {
      const target = wiz.replaceId ? dossierOf(wiz.replaceId) : null;
      body =
        '<h1 id="page-title" tabindex="-1">Quelles sont les dates ?</h1>' +
        (target ? '<p class="alert alert-warn">' + (target.requiresProof ? 'Vous déposez le justificatif demandé pour cette absence : vérifiez ou ajustez les dates.' : 'Vous mettez à jour un dossier existant : vérifiez ou ajustez les dates si besoin.') + '</p>' : '') +
        '<p class="lead">Recopiez les dates écrites sur votre document.</p>' +
        '<form data-form="wiz" novalidate>' +
        '<div class="field"><label for="debut">Premier jour d’absence</label><input type="date" id="debut" name="debut" value="' + esc(wiz.debut) + '"' + aria('debut') + '>' + fieldErr('debut') + '</div>' +
        '<div class="field"><label for="fin">Dernier jour d’absence</label><input type="date" id="fin" name="fin" value="' + esc(wiz.fin) + '"' + (wiz.finInconnue ? ' disabled' : '') + aria('fin') + '>' + fieldErr('fin') + '</div>' +
        '<label class="check"><input type="checkbox" id="fin-inconnue" name="finInconnue"' + (wiz.finInconnue ? ' checked' : '') + '> Je ne connais pas encore la date de fin</label>' +
        '<p id="duree" class="label" aria-live="polite"></p>' +
        (wiz.type !== 'absence' ? '<p class="note">ℹ️ Pour un arrêt maladie, on envoie en général le document sous 48 heures. Si vous êtes en retard, déposez-le quand même.</p>' : '') +
        nav(true, 'Continuer →') + '</form>';
    } else if (step === 3) {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      body =
        '<h1 id="page-title" tabindex="-1">Ajoutez votre document</h1>' +
        (wiz.replaceId ? '<p class="alert alert-warn">Vous ajoutez ou mettez à jour le justificatif du dossier.</p>' : '') +
        '<p class="lead">Prenez une photo ou choisissez un fichier. Formats acceptés : PDF, JPG, PNG.</p>' +
        '<form data-form="wiz" novalidate>' +
        '<div class="upload-row">' +
        '<input type="file" id="f-photo" class="file-input sr-only" accept="image/*" capture="environment">' +
        '<label for="f-photo" class="btn btn-primary btn-xl"><span aria-hidden="true">📷</span> Prendre une photo</label>' +
        '<input type="file" id="f-file" class="file-input sr-only" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png">' +
        '<label for="f-file" class="btn btn-secondary btn-xl"><span aria-hidden="true">📁</span> Choisir un fichier</label></div>' +
        '<p id="file-error" class="field-error" role="alert"></p>' + fieldErr('f-file') +
        '<div id="file-zone" tabindex="-1"></div>' +
        '<div class="field"><label for="commentaire">Un message pour le service RH (facultatif)</label>' +
        '<textarea id="commentaire" name="commentaire" rows="3" maxlength="500">' + esc(wiz.commentaire) + '</textarea>' +
        (SR ? '<p style="margin-top:0.5rem"><button type="button" class="btn btn-secondary btn-small" data-action="dictate" aria-pressed="false">🎤 Dicter</button></p>' : '') + '</div>' +
        nav(true, 'Continuer →') + '</form>';
    } else if (step === 4) {
      body =
        '<h1 id="page-title" tabindex="-1">Vérifiez avant d’envoyer</h1>' +
        '<form data-form="wiz" novalidate><div class="card"><dl class="dl">' +
        '<dt>Nom</dt><dd>' + esc(a.prenom + ' ' + a.nom) + '</dd>' +
        '<dt>Service</dt><dd>' + esc(a.service) + '</dd>' +
        '<dt>Responsable</dt><dd>' + esc(a.responsable) + '</dd>' +
        '<dt>Type</dt><dd>' + esc(TYPES[wiz.type].label) + '</dd>' +
        '<dt>Période</dt><dd>' + esc(periode({ debut: wiz.debut, fin: wiz.finInconnue ? null : wiz.fin })) + '</dd>' +
        '<dt>Durée</dt><dd>' + esc(dureeTxt({ debut: wiz.debut, fin: wiz.finInconnue ? null : wiz.fin })) + '</dd>' +
        '<dt>Document</dt><dd>' + esc(wiz.file.name) + ' (' + fmtSize(wiz.file.size) + ')</dd>' +
        (wiz.commentaire ? '<dt>Message</dt><dd>' + esc(wiz.commentaire) + '</dd>' : '') +
        '</dl></div>' +
        '<label class="check"><input type="checkbox" id="lisible" name="lisible"' + (wiz.lisible ? ' checked' : '') + aria('lisible') + '> J’ai vérifié que mon document est lisible.</label>' + fieldErr('lisible') +
        nav(true, '✔ Envoyer mon justificatif') + '</form>';
    } else {
      const d = dossierOf(wiz.doneId);
      title = 'Dépôt envoyé';
      body =
        '<div class="done"><div class="big-icon" aria-hidden="true">✅</div>' +
        '<h1 id="page-title" tabindex="-1">C’est envoyé !</h1>' +
        '<p>Votre numéro de dossier :</p><p class="num">' + esc(wiz.num) + '</p>' +
        '<p>Gardez ce numéro. Le service RH va vérifier votre document.<br>Vous verrez le statut dans « Mes dépôts et absences ».</p>' +
        '<div class="btn-row" style="justify-content:center">' +
        (d ? '<a class="btn btn-primary" href="#/agent/dossier/' + d.id + '">Voir mon dossier</a>' : '') +
        '<a class="btn btn-secondary" href="#/agent">Retour à mon espace</a></div></div>';
    }

    return {
      title: title,
      html: head + summary + body,
      after: () => {
        if (step === 2) updateDuree();
        if (step === 3) updateFileZone();
        if (errs.length) { const el = $('#err-sum'); if (el) el.focus(); }
      }
    };
  }

  function updateDuree() {
    const el = $('#duree');
    if (!el) return;
    const d = $('#debut').value, f = $('#fin').value, inc = $('#fin-inconnue').checked;
    $('#fin').disabled = inc;
    if (d && inc) el.textContent = 'Durée : à confirmer.';
    else if (d && f && f >= d) el.textContent = 'Durée : ' + nbJours(jours(d, f)) + '.';
    else el.textContent = '';
  }

  function updateFileZone() {
    const z = $('#file-zone');
    if (!z) return;
    if (!wiz.file) { z.innerHTML = '<p class="file-empty">Aucun document choisi pour l’instant.</p>'; return; }
    const isImg = wiz.file.type.indexOf('image/') === 0;
    z.innerHTML =
      '<div class="file-card">' +
      (isImg ? '<img class="thumb" src="' + wiz.fileUrl + '" alt="Aperçu de votre photo">' : '<div class="thumb-pdf" aria-hidden="true">📄</div>') +
      '<div class="meta"><strong>✔ Document ajouté</strong><br>' + esc(wiz.file.name) + ' (' + fmtSize(wiz.file.size) + ')</div>' +
      '<button type="button" class="btn btn-secondary btn-small" data-action="wiz-remove-file">Retirer</button></div>';
  }

  async function handleFile(file) {
    const err = $('#file-error');
    err.textContent = '';
    if (!file) return;
    const okType = /^(application\/pdf|image\/(jpeg|png))$/.test(file.type) || /\.(pdf|jpe?g|png)$/i.test(file.name);
    if (!okType) { err.textContent = 'Ce format n’est pas accepté. Choisissez un PDF, une photo JPG ou PNG.'; return; }
    if (file.size > 10 * 1048576) { err.textContent = 'Le fichier est trop lourd (10 Mo maximum). Essayez une photo plus légère.'; return; }
    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    let blob, name = file.name, type;
    try {
      if (isPdf) { blob = file.slice(0, file.size, 'application/pdf'); type = 'application/pdf'; }
      else { blob = await compressImage(file); name = name.replace(/\.[^.]+$/, '') + '.jpg'; type = 'image/jpeg'; }
    } catch (e) { err.textContent = 'Impossible de lire cette image. Essayez une autre photo.'; return; }
    clearWizUrl();
    wiz.file = { blob: blob, name: name, type: type, size: blob.size };
    wiz.fileUrl = URL.createObjectURL(blob);
    updateFileZone();
    toast('Document ajouté : ' + name);
  }

  function submitWizard(f) {
    const fd = new FormData(f);
    const errs = [];
    const step = wiz.step;
    if (step === 1) {
      wiz.type = fd.get('type') || '';
      if (!wiz.type) errs.push({ id: 'type-arret', msg: 'Choisissez le type de document.' });
    } else if (step === 2) {
      wiz.finInconnue = !!fd.get('finInconnue');
      wiz.debut = fd.get('debut') || '';
      wiz.fin = wiz.finInconnue ? '' : (fd.get('fin') || '');
      const today = toISO(new Date());
      if (!wiz.debut) errs.push({ id: 'debut', msg: 'Indiquez le premier jour d’absence.' });
      else if (jours(wiz.debut, today) > 366) errs.push({ id: 'debut', msg: 'Cette date semble très ancienne. Vérifiez l’année.' });
      if (!wiz.finInconnue) {
        if (!wiz.fin) errs.push({ id: 'fin', msg: 'Indiquez le dernier jour, ou cochez « Je ne connais pas encore la date de fin ».' });
        else if (wiz.debut && wiz.fin < wiz.debut) errs.push({ id: 'fin', msg: 'Le dernier jour doit être après le premier jour.' });
        else if (wiz.debut && jours(wiz.debut, wiz.fin) > 366) errs.push({ id: 'fin', msg: 'La durée semble trop longue. Vérifiez les dates.' });
      }
    } else if (step === 3) {
      wiz.commentaire = (fd.get('commentaire') || '').trim();
      if (!wiz.file) errs.push({ id: 'f-file', msg: 'Ajoutez votre document : une photo ou un fichier.' });
    } else if (step === 4) {
      wiz.lisible = !!fd.get('lisible');
      if (!wiz.lisible) errs.push({ id: 'lisible', msg: 'Cochez la case pour confirmer que votre document est lisible.' });
      else { finalizeDeposit(); return; }
    }
    if (errs.length) { wiz.errors = errs; render(); return; }
    wiz.step++;
    render();
  }

  async function finalizeDeposit() {
    const s = getSession();
    const now = new Date().toISOString();
    const key = 'f_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
    await putFile(key, wiz.file.blob);
    const fichier = { name: wiz.file.name, type: wiz.file.type, size: wiz.file.size, key: key };
    let d;
    if (wiz.replaceId && (d = dossierOf(wiz.replaceId))) {
      d.type = wiz.type || d.type;
      d.debut = wiz.debut;
      d.fin = wiz.finInconnue ? null : wiz.fin;
      d.fichier = fichier;
      d.statut = 'recu';
      d.requiresProof = false;
      d.events.push({ at: now, text: 'Justificatif déposé par l’agent (' + periode(d) + ')' });
      if (wiz.commentaire) d.messages.push({ id: 'm' + Date.now(), from: 'agent', at: now, motif: '', cc: false, lu: false, text: wiz.commentaire });
    } else {
      d = {
        id: 'd' + Date.now(), num: nextNum(), agentId: s.agentId, type: wiz.type, debut: wiz.debut,
        fin: wiz.finInconnue ? null : wiz.fin, commentaire: wiz.commentaire, fichier: fichier,
        statut: 'recu', requiresProof: false, createdAt: now,
        events: [{ at: now, text: 'Dossier déposé par l’agent' }, { at: now, text: 'Accusé de réception envoyé' }],
        messages: []
      };
      state.dossiers.unshift(d);
    }
    if (!persist()) toast('Attention : l’enregistrement local a échoué (navigation privée ?). Le dépôt reste visible tant que la page est ouverte.');
    clearWizUrl();
    wiz.step = 5; wiz.doneId = d.id; wiz.num = d.num;
    render();
  }

  /* ===================== Espace gestionnaire ===================== */
  const filt = { q: '', status: '', sort: 'recent' };

  function gestionNav(cur) {
    return '<div class="gestion-top">' +
      '<nav class="tabs" aria-label="Sections du gestionnaire">' +
      '<a href="#/gestion"' + (cur === 'dossiers' ? ' aria-current="page"' : '') + '>Dossiers</a>' +
      '<a href="#/gestion/agents"' + (cur === 'agents' ? ' aria-current="page"' : '') + '>Agents & accès</a></nav>' +
      '<button type="button" class="btn btn-primary" data-action="open-add-absence">➕ Ajouter une absence</button>' +
      '</div>';
  }

  function viewGestion() {
    return {
      title: 'Justificatifs reçus',
      html:
        '<h1 id="page-title" tabindex="-1">Justificatifs reçus</h1>' + gestionNav('dossiers') +
        '<div id="stats" class="stats" role="group" aria-label="Filtrer par statut"></div>' +
        '<div class="toolbar">' +
        '<div class="field"><label for="q">Rechercher</label><input type="search" id="q" value="' + esc(filt.q) + '" placeholder="Nom, service, numéro…" autocomplete="off"></div>' +
        '<div class="field"><label for="fs">Statut</label><select id="fs"><option value="">Tous</option>' +
        Object.keys(STATUTS).map(k => '<option value="' + k + '"' + (filt.status === k ? ' selected' : '') + '>' + STATUTS[k].label + '</option>').join('') + '</select></div>' +
        '<div class="field"><label for="so">Trier par</label><select id="so">' +
        [['recent', 'Dépôt le plus récent'], ['nom', 'Nom'], ['debut', 'Date d’arrêt'], ['statut', 'Statut (à traiter d’abord)']].map(o => '<option value="' + o[0] + '"' + (filt.sort === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select></div>' +
        '<button type="button" class="btn btn-secondary" data-action="export-csv">⬇️ Exporter (CSV)</button></div>' +
        '<p id="count" class="muted" aria-live="polite"></p><div id="list"></div>',
      after: () => { renderList(); }
    };
  }

  function getRows() {
    const q = norm(filt.q.trim());
    let rows = state.dossiers.map(d => ({ d: d, a: agentOf(d.agentId) })).filter(r => r.a);
    if (filt.status) rows = rows.filter(r => r.d.statut === filt.status);
    if (q) rows = rows.filter(r => norm([r.a.nom, r.a.prenom, r.a.prenom + ' ' + r.a.nom, r.a.nom + ' ' + r.a.prenom, r.a.login, r.a.service, r.d.num, r.d.fichier ? r.d.fichier.name : ''].join(' ')).indexOf(q) !== -1);
    const sorters = {
      recent: (x, y) => byRecent(x.d, y.d),
      nom: (x, y) => x.a.nom.localeCompare(y.a.nom, 'fr') || x.a.prenom.localeCompare(y.a.prenom, 'fr'),
      debut: (x, y) => y.d.debut.localeCompare(x.d.debut),
      statut: (x, y) => STATUTS[x.d.statut].ordre - STATUTS[y.d.statut].ordre || byRecent(x.d, y.d)
    };
    return rows.sort(sorters[filt.sort] || sorters.recent);
  }

  function renderList() {
    if (!$('#list')) return;
    const rows = getRows();
    $('#stats').innerHTML =
      '<button type="button" class="stat" data-action="filter-status" data-status="" aria-pressed="' + (!filt.status) + '"><span class="stat-n">' + state.dossiers.length + '</span><span>Tous</span></button>' +
      Object.keys(STATUTS).map(k =>
        '<button type="button" class="stat" data-action="filter-status" data-status="' + k + '" aria-pressed="' + (filt.status === k) + '"><span class="stat-n">' + state.dossiers.filter(d => d.statut === k).length + '</span><span>' + STATUTS[k].icon + ' ' + STATUTS[k].label + '</span></button>').join('');
    $('#count').textContent = rows.length + (rows.length > 1 ? ' dossiers affichés' : ' dossier affiché');
    if (!rows.length) {
      $('#list').innerHTML = '<div class="card empty"><p>Aucun dossier enregistré pour l’instant.</p><p class="small">Utilisez « Ajouter une absence » pour créer une demande de justificatif, ou connectez-vous comme agent pour déposer un justificatif.</p></div>';
      return;
    }
    $('#list').innerHTML =
      '<div class="table-wrap"><table class="dossiers" role="table" aria-label="Liste des justificatifs">' +
      '<thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">Agent</th><th role="columnheader" scope="col">Période d’absence</th><th role="columnheader" scope="col">Fichier</th><th role="columnheader" scope="col">Statut</th><th role="columnheader" scope="col">Actions</th></tr></thead>' +
      '<tbody role="rowgroup">' + rows.map(r => {
        const d = r.d, a = r.a;
        const rep = d.messages.filter(m => m.from === 'agent' && !m.lu).length;
        const fileCell = d.fichier
          ? '<button type="button" class="link-btn" data-action="open-preview" data-id="' + d.id + '"><span aria-hidden="true">📄</span> <span class="file-btn">' + esc(d.fichier.name) + '</span><span class="sr-only"> : voir l’aperçu</span></button>'
          : '<span class="muted">En attente de dépôt</span>';
        return '<tr role="row">' +
          '<td role="cell" data-label="Agent"><span><a href="#/gestion/dossier/' + d.id + '"><strong>' + esc(nomComplet(a)) + '</strong></a><span class="sub">' + esc(a.service) + ' · ' + esc(d.num) + '</span></span></td>' +
          '<td role="cell" data-label="Période"><span>' + esc(periode(d)) + '<span class="sub">' + esc(TYPES[d.type].label) + ' · ' + esc(dureeTxt(d)) + '</span></span></td>' +
          '<td role="cell" data-label="Fichier">' + fileCell + '</td>' +
          '<td role="cell" data-label="Statut"><span>' + badge(d.statut) + (d.requiresProof && d.statut === 'completer' ? '<span class="sub">❗ Justificatif demandé</span>' : '') + (rep ? '<span class="sub">💬 Réponse de l’agent</span>' : '') + '</span></td>' +
          '<td role="cell" data-label="Actions"><div class="actions"><button type="button" class="btn btn-small" data-action="open-contact" data-id="' + d.id + '">✉️ Contacter<span class="sr-only"> ' + esc(a.prenom + ' ' + a.nom) + '</span></button></div></td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  function viewGestionDossier(id) {
    const d = dossierOf(id);
    if (!d) return null;
    const a = agentOf(d.agentId);
    let ch = false;
    d.messages.forEach(m => { if (m.from === 'agent' && !m.lu) { m.lu = true; ch = true; } });
    if (ch) persist();
    const docTitle = d.fichier ? ('Document : ' + d.fichier.name) : 'Document : en attente de dépôt';
    return {
      title: nomComplet(a),
      html:
        '<a class="back" href="#/gestion">← Retour à la liste</a>' +
        '<h1 id="page-title" tabindex="-1">' + esc(nomComplet(a)) + '</h1>' +
        '<p>' + badge(d.statut) + ' <span class="muted">' + esc(TYPES[d.type].label) + ' · ' + esc(d.num) + '</span></p>' +
        '<div class="grid-2"><section class="card" aria-labelledby="h-d"><h2 id="h-d">Dossier</h2><dl class="dl">' +
        '<dt>Identifiant</dt><dd><code>' + esc(a.login) + '</code></dd>' +
        '<dt>Service</dt><dd>' + esc(a.service) + '</dd>' +
        '<dt>Responsable</dt><dd>' + esc(a.responsable) + '</dd>' +
        '<dt>E-mail</dt><dd>' + esc(a.email) + ' <span class="muted">(simulé)</span></dd>' +
        '<dt>Période</dt><dd>' + esc(periode(d)) + '</dd>' +
        '<dt>Durée</dt><dd>' + esc(dureeTxt(d)) + '</dd>' +
        '<dt>Enregistré le</dt><dd>' + fmtDT(d.createdAt) + '</dd></dl>' +
        '<div class="btn-row">' +
        (d.fichier && d.statut !== 'valide' ? '<button type="button" class="btn btn-primary" data-action="set-status" data-id="' + d.id + '" data-status="valide">✅ Valider</button>' : '') +
        (d.statut !== 'verifier' ? '<button type="button" class="btn btn-secondary" data-action="set-status" data-id="' + d.id + '" data-status="verifier">🔍 Marquer à vérifier</button>' : '') +
        '<button type="button" class="btn btn-secondary" data-action="open-contact" data-id="' + d.id + '">✉️ Contacter l’agent</button></div></section>' +
        '<section class="card" aria-labelledby="h-doc"><h2 id="h-doc">' + esc(docTitle) + '</h2><div id="preview-box" class="preview" aria-live="polite">Chargement…</div></section></div>' +
        '<section class="card" aria-labelledby="h-m"><h2 id="h-m">Messages</h2>' + messagesHTML(d, 'gestion') + '</section>' +
        '<section class="card" aria-labelledby="h-h"><h2 id="h-h">Historique</h2>' + timelineHTML(d) + '</section>',
      after: () => { fillPreview(d, $('#preview-box'), viewUrls); }
    };
  }

  function viewAgents() {
    return {
      title: 'Agents & accès',
      html:
        '<h1 id="page-title" tabindex="-1">Agents & accès</h1>' + gestionNav('agents') +
        '<p class="lead">Ces informations et identifiants fictifs sont utilisés pour la simulation. Les agents ne peuvent pas les modifier.</p>' +
        '<form class="card" data-form="gestion-creds" novalidate>' +
        '<h2>Accès gestionnaire / admin (démo)</h2>' +
        '<div class="grid-form">' +
        '<div class="field"><label for="mg-edit-login">Identifiant gestionnaire</label><input type="text" id="mg-edit-login" name="login" value="' + esc(state.gestionnaire.login) + '" autocomplete="off"></div>' +
        '<div class="field"><label for="mg-edit-pass">Mot de passe gestionnaire</label><input type="text" id="mg-edit-pass" name="password" value="' + esc(state.gestionnaire.password) + '" autocomplete="off"></div>' +
        '</div>' +
        '<p class="field-error" id="mg-creds-err" role="alert"></p>' +
        '<button type="submit" class="btn btn-primary btn-small">Enregistrer l’accès gestionnaire</button></form>' +
        state.agents.map(a =>
          '<form class="card" data-form="agent" data-id="' + a.id + '" novalidate>' +
          '<h2 id="ag-' + a.id + '-h">' + esc(a.prenom + ' ' + a.nom) + '</h2><div class="grid-form">' +
          '<div class="field"><label for="ag-' + a.id + '-prenom">Prénom</label><input type="text" id="ag-' + a.id + '-prenom" name="prenom" value="' + esc(a.prenom) + '" autocomplete="off"></div>' +
          '<div class="field"><label for="ag-' + a.id + '-nom">Nom</label><input type="text" id="ag-' + a.id + '-nom" name="nom" value="' + esc(a.nom) + '" autocomplete="off"></div>' +
          '<div class="field"><label for="ag-' + a.id + '-login">Identifiant</label><input type="text" id="ag-' + a.id + '-login" name="login" value="' + esc(a.login) + '" autocomplete="off"></div>' +
          '<div class="field"><label for="ag-' + a.id + '-pass">Mot de passe (démo)</label><input type="text" id="ag-' + a.id + '-pass" name="password" value="' + esc(a.password) + '" autocomplete="off"></div>' +
          '<div class="field"><label for="ag-' + a.id + '-service">Service</label><input type="text" id="ag-' + a.id + '-service" name="service" value="' + esc(a.service) + '" autocomplete="off"></div>' +
          '<div class="field"><label for="ag-' + a.id + '-resp">Responsable</label><input type="text" id="ag-' + a.id + '-resp" name="responsable" value="' + esc(a.responsable) + '" autocomplete="off"></div>' +
          '<div class="field"><label for="ag-' + a.id + '-email">E-mail (simulé)</label><input type="email" id="ag-' + a.id + '-email" name="email" value="' + esc(a.email) + '" autocomplete="off"></div></div>' +
          '<p class="field-error" id="ag-' + a.id + '-err" role="alert"></p>' +
          '<button type="submit" class="btn btn-primary btn-small">Enregistrer<span class="sr-only"> ' + esc(a.prenom + ' ' + a.nom) + '</span></button></form>').join('')
    };
  }

  /* ===================== Fenêtres de dialogue ===================== */
  const dlg = $('#dlg');
  function openDialog(html, trigger) {
    lastTriggerEl = trigger || document.activeElement;
    if (!dlg) return;
    dlg.innerHTML = html;
    if (typeof dlg.showModal === 'function') {
      if (!dlg.open) dlg.showModal();
    } else {
      dlg.setAttribute('open', '');
    }
  }
  function closeDialog() {
    if (!dlg) return;
    if (typeof dlg.close === 'function') {
      if (dlg.open) dlg.close();
    } else {
      dlg.removeAttribute('open');
      dlg.dispatchEvent(new Event('close'));
    }
  }
  if (dlg) {
    dlg.addEventListener('close', () => {
      dlgUrls.splice(0).forEach(u => URL.revokeObjectURL(u));
      dlg.innerHTML = '';
      if (lastTriggerEl && lastTriggerEl.isConnected && typeof lastTriggerEl.focus === 'function') {
        lastTriggerEl.focus();
      }
      lastTriggerEl = null;
    });
    dlg.addEventListener('click', e => { if (e.target === dlg) closeDialog(); });
  }

  async function fillPreview(d, box, bucket) {
    if (!box) return;
    if (!d.fichier || !d.fichier.key) {
      box.innerHTML =
        '<div class="fake-doc">' +
        '<div class="fake-doc-head"><span><span class="big-icon" aria-hidden="true">📄</span> <strong>Aucun justificatif déposé</strong></span><span class="badge badge-warn">En attente</span></div>' +
        '<p class="small muted">Ce dossier est en attente de dépôt d’un justificatif par l’agent. Dès qu’il téléverse un PDF ou une photo, l’aperçu s’affichera ici.</p>' +
        '</div>';
      return;
    }
    const blob = await getFile(d.fichier.key);
    if (!blob) { box.innerHTML = '<p class="fake-doc">Fichier introuvable dans ce navigateur.</p>'; return; }
    const url = URL.createObjectURL(blob);
    bucket.push(url);
    const links = '<div class="preview-links"><a href="' + url + '" target="_blank" rel="noopener">Ouvrir dans un nouvel onglet</a><a href="' + url + '" download="' + esc(d.fichier.name) + '">Télécharger</a></div>';
    if (blob.type.indexOf('image/') === 0) {
      box.innerHTML = '<img class="doc-img" src="' + url + '" alt="Aperçu du document ' + esc(d.fichier.name) + '">' + links;
    } else {
      box.innerHTML = '<object class="doc-pdf" data="' + url + '" type="application/pdf" aria-label="Aperçu du document ' + esc(d.fichier.name) + '"><p>L’aperçu PDF n’est pas disponible sur cet appareil.</p></object>' + links;
    }
  }

  function openPreview(id, trigger) {
    const d = dossierOf(id), a = agentOf(d.agentId), s = getSession();
    const isGestion = s && s.role === 'gestion';
    const docName = d.fichier ? d.fichier.name : 'En attente de justificatif';
    openDialog(
      '<div class="dlg-body"><h2 id="dlg-title">' + esc(docName) + '</h2>' +
      '<p class="muted">' + esc(nomComplet(a)) + ' · ' + esc(TYPES[d.type].label) + ' · ' + esc(periode(d)) + '</p>' +
      '<div id="dlg-preview" class="preview">Chargement…</div>' +
      '<div class="btn-row">' +
      (isGestion && d.fichier && d.statut !== 'valide' ? '<button type="button" class="btn btn-primary" data-action="set-status" data-id="' + d.id + '" data-status="valide">✅ Valider</button>' : '') +
      (isGestion ? '<button type="button" class="btn btn-secondary" data-action="open-contact" data-id="' + d.id + '">✉️ Contacter l’agent</button>' : '') +
      '<button type="button" class="btn btn-secondary" data-action="close-dialog">Fermer</button></div></div>',
      trigger
    );
    fillPreview(d, $('#dlg-preview'), dlgUrls);
  }

  function openAddAbsence(trigger) {
    const today = toISO(new Date());
    openDialog(
      '<form class="dlg-body" data-form="add-absence" novalidate>' +
      '<h2 id="dlg-title">Ajouter une absence</h2>' +
      '<p class="muted">Enregistrez une absence pour un agent. Le dossier passera en « À compléter » et l’agent recevra une notification l’invitant à déposer son justificatif.</p>' +
      '<div class="field"><label for="abs-agent">Agent concerné</label><select id="abs-agent" name="agentId">' +
      state.agents.map(a => '<option value="' + esc(a.id) + '">' + esc(nomComplet(a)) + ' — ' + esc(a.service) + '</option>').join('') +
      '</select></div>' +
      '<div class="field"><label for="abs-type">Type de justificatif attendu</label><select id="abs-type" name="type">' +
      Object.keys(TYPES).map(k => '<option value="' + esc(k) + '">' + esc(TYPES[k].label) + '</option>').join('') +
      '</select></div>' +
      '<div class="field"><label for="abs-debut">Premier jour d’absence</label><input type="date" id="abs-debut" name="debut" value="' + esc(today) + '"><p class="field-error" id="abs-debut-err" role="alert"></p></div>' +
      '<div class="field"><label for="abs-fin">Dernier jour d’absence</label><input type="date" id="abs-fin" name="fin" value="' + esc(today) + '"><p class="field-error" id="abs-fin-err" role="alert"></p></div>' +
      '<label class="check"><input type="checkbox" id="abs-fin-inc" name="finInconnue"> Fin d’absence non connue pour l’instant</label>' +
      '<div class="field"><label for="abs-msg">Consigne pour l’agent (facultatif)</label><textarea id="abs-msg" name="message" rows="3" maxlength="500" placeholder="Ex. Merci de déposer votre arrêt maladie sous 48 h."></textarea></div>' +
      '<label class="check"><input type="checkbox" name="cc"> Prévenir aussi le responsable de l’agent</label>' +
      '<div class="btn-row"><button type="submit" class="btn btn-primary">Enregistrer et notifier l’agent</button><button type="button" class="btn btn-secondary" data-action="close-dialog">Annuler</button></div>' +
      '</form>',
      trigger
    );
  }

  function motifText(a, d, motif) {
    return 'Bonjour ' + a.prenom + ', votre justificatif (' + TYPES[d.type].label.toLowerCase() + ', ' + periode(d) + ') pose un souci : ' + motif.toLowerCase() +
      '. Pouvez-vous déposer un nouveau document depuis votre espace ? Merci.';
  }

  function openContact(id, trigger) {
    const d = dossierOf(id), a = agentOf(d.agentId);
    openDialog(
      '<form class="dlg-body" data-form="contact" data-id="' + d.id + '" novalidate>' +
      '<h2 id="dlg-title">Contacter ' + esc(a.prenom + ' ' + a.nom) + '</h2>' +
      '<p class="muted">Le message s’affichera dans le dossier de l’agent. Le statut passera à « À compléter ».</p>' +
      '<fieldset><legend class="label">Quel est le problème ?</legend>' +
      MOTIFS.map((m, i) => '<label class="check"><input type="radio" name="motif" value="' + esc(m) + '"' + (i === 0 ? ' checked' : '') + '> ' + esc(m) + '</label>').join('') + '</fieldset>' +
      '<div class="field"><label for="c-msg">Votre message</label><textarea id="c-msg" name="text" rows="5" maxlength="600">' + esc(motifText(a, d, MOTIFS[0])) + '</textarea><p class="field-error" id="c-err" role="alert"></p></div>' +
      '<label class="check"><input type="checkbox" name="cc"> Prévenir aussi le responsable : ' + esc(a.responsable) + '</label>' +
      '<div class="btn-row"><button type="submit" class="btn btn-primary">Envoyer le message</button><button type="button" class="btn btn-secondary" data-action="close-dialog">Annuler</button></div></form>',
      trigger
    );
  }

  /* ===================== Routage ===================== */
  function view404() {
    return { title: 'Page introuvable', html: '<h1 id="page-title" tabindex="-1">Page introuvable</h1><p><a class="btn btn-primary" href="#/">Retour à l’accueil</a></p>' };
  }

  function render() {
    const appEl = $('#app');
    if (!appEl) return;
    stopDictate();
    viewUrls.splice(0).forEach(u => URL.revokeObjectURL(u));
    const p = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
    const s = getSession();
    let v = null;
    if (!p[0]) {
      if (s) { location.hash = s.role === 'agent' ? '#/agent' : '#/gestion'; return; }
      v = viewHome();
    } else if (p[0] === 'connexion-agent') v = viewLoginAgent();
    else if (p[0] === 'connexion-gestion') v = viewLoginGestion();
    else if (p[0] === 'agent') {
      if (!s || s.role !== 'agent' || !agentOf(s.agentId)) { setSession(null); location.hash = '#/connexion-agent'; return; }
      if (!p[1]) v = viewAgentHome();
      else if (p[1] === 'depot') v = viewDepot();
      else if (p[1] === 'dossier') v = viewAgentDossier(p[2]);
    } else if (p[0] === 'gestion') {
      if (!s || s.role !== 'gestion') { setSession(null); location.hash = '#/connexion-gestion'; return; }
      if (!p[1]) v = viewGestion();
      else if (p[1] === 'agents') v = viewAgents();
      else if (p[1] === 'dossier') v = viewGestionDossier(p[2]);
    }
    if (!v) v = view404();
    appEl.innerHTML = v.html;
    renderHeader();
    document.title = v.title + ' · Santé CAPS (démo)';
    const h = $('#page-title');
    if (h) h.focus({ preventScroll: true });
    window.scrollTo(0, 0);
    if (v.after) v.after();
  }

  function onHash() {
    const p = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
    if (p[0] === 'agent' && p[1] === 'depot') initWiz(p[2]);
    render();
  }

  /* ===================== Dictée vocale ===================== */
  let rec = null;
  function stopDictate() {
    if (rec) {
      try { rec.stop(); } catch (e) { /* ignoré */ }
      rec = null;
    }
  }
  function toggleDictate(btn) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return;
    if (rec) { stopDictate(); return; }
    const ta = $('#commentaire');
    rec = new SR();
    rec.lang = 'fr-FR'; rec.continuous = true; rec.interimResults = false;
    rec.onresult = ev => {
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        if (ev.results[i].isFinal && ta) ta.value = (ta.value + ' ' + ev.results[i][0].transcript).trim();
      }
    };
    const end = () => {
      rec = null;
      if (btn && btn.isConnected) {
        btn.setAttribute('aria-pressed', 'false');
        btn.textContent = '🎤 Dicter';
      }
    };
    rec.onend = end;
    rec.onerror = end;
    try { rec.start(); btn.setAttribute('aria-pressed', 'true'); btn.textContent = '⏹️ Arrêter la dictée'; } catch (e) { end(); }
  }

  /* ===================== Export CSV ===================== */
  function exportCSV() {
    const rows = [['Nom', 'Prénom', 'Identifiant', 'Service', 'Responsable', 'Type', 'Début', 'Fin', 'Durée (jours)', 'Statut', 'Fichier', 'Enregistré le', 'N° dossier']];
    getRows().forEach(r => rows.push([
      r.a.nom, r.a.prenom, r.a.login, r.a.service, r.a.responsable, TYPES[r.d.type].label, fmtD(r.d.debut), r.d.fin ? fmtD(r.d.fin) : 'inconnue',
      r.d.fin ? jours(r.d.debut, r.d.fin) : '', STATUTS[r.d.statut].label, r.d.fichier ? r.d.fichier.name : 'En attente', fmtDT(r.d.createdAt), r.d.num
    ]));
    const cell = v => { let s = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    const csv = '\uFEFF' + rows.map(r => r.map(cell).join(';')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url; link.download = 'justificatifs-sante-caps.csv';
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast('Export téléchargé (' + (rows.length - 1) + ' lignes).');
  }

  /* ===================== Événements ===================== */
  document.addEventListener('error', e => {
    if (e.target && e.target.tagName === 'IMG' && e.target.hasAttribute('data-logo')) e.target.hidden = true;
  }, true);

  document.addEventListener('click', async e => {
    const t = e.target.closest('[data-action]');
    if (!t) return;
    if (t.tagName === 'A') e.preventDefault();
    const act = t.dataset.action, id = t.dataset.id;
    switch (act) {
      case 'pref-size': prefs.size = t.dataset.val; applyPrefs(); break;
      case 'pref-toggle': prefs[t.dataset.key] = prefs[t.dataset.key] === 'on' ? 'off' : 'on'; applyPrefs(); break;
      case 'fill-agent':
        setPrefill(t.dataset.login || '', t.dataset.pass || '');
        if ($('#ag-login')) $('#ag-login').value = loginPrefill.login;
        if ($('#ag-pass')) $('#ag-pass').value = loginPrefill.pass;
        toast('Identifiant et mot de passe préremplis.');
        break;
      case 'fill-gestion':
        setPrefill(t.dataset.login || '', t.dataset.pass || '');
        if ($('#mg-login')) $('#mg-login').value = loginPrefill.login;
        if ($('#mg-pass')) $('#mg-pass').value = loginPrefill.pass;
        toast('Identifiant et mot de passe gestionnaire préremplis.');
        break;
      case 'logout': setSession(null); loginPrefill = { login: '', pass: '', error: '' }; go('#/'); break;
      case 'wiz-back': wiz.step = Math.max(1, wiz.step - 1); render(); break;
      case 'wiz-remove-file':
        clearWizUrl();
        wiz.file = null; updateFileZone(); $('#file-zone').focus(); break;
      case 'focus-field': { const el = document.getElementById(id); if (el) el.focus(); break; }
      case 'dictate': toggleDictate(t); break;
      case 'open-preview': openPreview(id, t); break;
      case 'open-add-absence': openAddAbsence(t); break;
      case 'open-contact': openContact(id, t); break;
      case 'close-dialog': closeDialog(); break;
      case 'filter-status':
        filt.status = t.dataset.status; { const fs = $('#fs'); if (fs) fs.value = filt.status; }
        renderList(); { const b = $('.stat[aria-pressed="true"]'); if (b) b.focus(); } break;
      case 'export-csv': exportCSV(); break;
      case 'set-status': {
        const d = dossierOf(id);
        if (t.dataset.status === 'valide' && !d.fichier) {
          toast('Impossible de valider un dossier sans justificatif déposé.');
          return;
        }
        d.statut = t.dataset.status;
        if (d.statut === 'valide') d.requiresProof = false;
        d.events.push({ at: new Date().toISOString(), text: d.statut === 'valide' ? 'Validé par le service RH' : 'Passé « ' + STATUTS[d.statut].label + ' » par le service RH' });
        persist(); closeDialog(); render();
        toast('Dossier passé en « ' + STATUTS[d.statut].label + ' ».');
        break;
      }
      case 'reset-demo':
        openDialog('<div class="dlg-body"><h2 id="dlg-title">Réinitialiser la démo ?</h2><p>Tous les dossiers, absences et modifications seront effacés et la simulation repartira à zéro.</p>' +
          '<div class="btn-row"><button type="button" class="btn btn-primary" data-action="confirm-reset">Oui, réinitialiser à zéro</button><button type="button" class="btn btn-secondary" data-action="close-dialog">Annuler</button></div></div>', t);
        break;
      case 'confirm-reset':
        safeRemoveStorage(window.localStorage, KEY);
        safeRemoveStorage(window.localStorage, 'santecaps_demo_v2');
        safeRemoveStorage(window.localStorage, 'santecaps_demo_v1');
        memFiles.clear();
        try { await idb.clear(); } catch (er) { /* ignoré */ }
        clearWizUrl();
        state = seed(); persist(); setSession(null); wiz = null;
        loginPrefill = { login: '', pass: '', error: '' };
        closeDialog(); go('#/'); toast('La démo a été réinitialisée à zéro.');
        break;
    }
  });

  document.addEventListener('submit', e => {
    const f = e.target.closest('form[data-form]');
    if (!f) return;
    e.preventDefault();
    const kind = f.dataset.form;
    if (kind === 'login-agent') {
      const fd = new FormData(f);
      const login = norm((fd.get('login') || '').trim());
      const pass = String(fd.get('password') || '');
      const found = state.agents.find(a => norm(a.login) === login && a.password === pass);
      if (!found) {
        loginPrefill = { login: (fd.get('login') || '').trim(), pass: pass, error: 'Identifiant ou mot de passe incorrect. Vérifiez vos identifiants de démo.' };
        render();
        return;
      }
      loginPrefill = { login: '', pass: '', error: '' };
      setSession({ role: 'agent', agentId: found.id });
      go('#/agent');
    } else if (kind === 'login-gestion') {
      const fd = new FormData(f);
      const login = norm((fd.get('login') || '').trim());
      const pass = String(fd.get('password') || '');
      if (login !== norm(state.gestionnaire.login) || pass !== state.gestionnaire.password) {
        loginPrefill = { login: (fd.get('login') || '').trim(), pass: pass, error: 'Identifiant ou mot de passe gestionnaire incorrect.' };
        render();
        return;
      }
      loginPrefill = { login: '', pass: '', error: '' };
      setSession({ role: 'gestion' });
      go('#/gestion');
    } else if (kind === 'add-absence') {
      const fd = new FormData(f);
      const agentId = fd.get('agentId');
      const a = agentOf(agentId);
      const type = TYPES[fd.get('type')] ? fd.get('type') : 'arret';
      const finInconnue = !!fd.get('finInconnue');
      const debut = (fd.get('debut') || '').trim();
      const fin = finInconnue ? '' : (fd.get('fin') || '').trim();
      const customMsg = (fd.get('message') || '').trim();
      const cc = !!fd.get('cc');
      const errD = $('#abs-debut-err'), errF = $('#abs-fin-err');
      errD.textContent = ''; errF.textContent = '';
      if (!a) { toast('Agent introuvable.'); return; }
      if (!debut) { errD.textContent = 'Indiquez le premier jour d’absence.'; $('#abs-debut').focus(); return; }
      if (!finInconnue) {
        if (!fin) { errF.textContent = 'Indiquez le dernier jour ou cochez « Fin d’absence non connue ».'; $('#abs-fin').focus(); return; }
        if (fin < debut) { errF.textContent = 'Le dernier jour doit être après le premier jour.'; $('#abs-fin').focus(); return; }
      }
      const now = new Date().toISOString();
      const d = {
        id: 'd' + Date.now(),
        num: nextNum(),
        agentId: a.id,
        type: type,
        debut: debut,
        fin: finInconnue ? null : fin,
        commentaire: '',
        fichier: null,
        statut: 'completer',
        requiresProof: true,
        createdAt: now,
        events: [
          { at: now, text: 'Absence enregistrée par le service RH (' + periode({ debut: debut, fin: finInconnue ? null : fin }) + ')' },
          { at: now, text: 'Demande de justificatif envoyée à l’agent' + (cc ? ' (responsable prévenu)' : '') }
        ],
        messages: [{
          id: 'm' + Date.now(),
          from: 'gestion',
          at: now,
          motif: 'Justificatif obligatoire',
          cc: cc,
          lu: false,
          text: customMsg || ('Bonjour ' + a.prenom + ', une absence (' + TYPES[type].label.toLowerCase() + ', ' + periode({ debut: debut, fin: finInconnue ? null : fin }) + ') a été enregistrée. Merci de déposer impérativement votre justificatif depuis votre espace.')
        }]
      };
      state.dossiers.unshift(d);
      persist();
      closeDialog();
      render();
      toast('Absence ajoutée pour ' + a.prenom + ' ' + a.nom + '. L’agent est notifié pour déposer son justificatif.');
    } else if (kind === 'wiz') submitWizard(f);
    else if (kind === 'contact') {
      const d = dossierOf(f.dataset.id), a = agentOf(d.agentId), fd = new FormData(f);
      const text = (fd.get('text') || '').trim();
      if (!text) { $('#c-err').textContent = 'Écrivez un message pour l’agent.'; $('#c-msg').focus(); return; }
      const now = new Date().toISOString(), motif = fd.get('motif') || '';
      d.messages.push({ id: 'm' + Date.now(), from: 'gestion', at: now, motif: motif, text: text, cc: !!fd.get('cc'), lu: false });
      d.statut = 'completer';
      d.events.push({ at: now, text: 'Message envoyé par le service RH : ' + motif + (fd.get('cc') ? ' (responsable prévenu)' : '') });
      persist(); closeDialog(); render();
      toast('Message envoyé à ' + a.prenom + ' ' + a.nom + '. Le dossier passe en « À compléter ».');
    } else if (kind === 'reply') {
      const d = dossierOf(f.dataset.id), text = (new FormData(f).get('text') || '').trim();
      if (!text) { $('#reply-err').textContent = 'Écrivez votre réponse avant d’envoyer.'; $('#reply-text').focus(); return; }
      const now = new Date().toISOString();
      d.messages.push({ id: 'm' + Date.now(), from: 'agent', at: now, motif: '', text: text, cc: false, lu: false });
      d.events.push({ at: now, text: 'Réponse de l’agent' });
      persist(); render(); toast('Votre réponse a été envoyée.');
    } else if (kind === 'gestion-creds') {
      const fd = new FormData(f), err = $('#mg-creds-err');
      const newLogin = norm((fd.get('login') || '').trim());
      const newPass = String(fd.get('password') || '').trim();
      if (!newLogin || !newPass) { err.textContent = 'L’identifiant et le mot de passe sont obligatoires.'; return; }
      err.textContent = '';
      state.gestionnaire.login = newLogin;
      state.gestionnaire.password = newPass;
      persist();
      toast('Accès gestionnaire mis à jour.');
    } else if (kind === 'agent') {
      const a = agentOf(f.dataset.id), fd = new FormData(f), err = $('#ag-' + a.id + '-err');
      const v = k => (fd.get(k) || '').trim();
      const loginClean = norm(v('login') || makeLogin(v('prenom'), v('nom')));
      const passClean = String(fd.get('password') || '').trim();
      if (!v('prenom') || !v('nom') || !v('service') || !v('responsable') || !loginClean || !passClean) {
        err.textContent = 'Tous les champs sont obligatoires.';
        return;
      }
      if (!/^\S+@\S+\.\S+$/.test(v('email'))) { err.textContent = 'L’adresse e-mail n’est pas valide.'; return; }
      err.textContent = '';
      a.prenom = v('prenom'); a.nom = v('nom'); a.login = loginClean; a.password = passClean;
      a.service = v('service'); a.responsable = v('responsable'); a.email = v('email');
      persist();
      $('#ag-' + a.id + '-h').textContent = a.prenom + ' ' + a.nom;
      toast('Informations de ' + a.prenom + ' ' + a.nom + ' enregistrées.');
    }
  });

  document.addEventListener('change', async e => {
    const t = e.target;
    if (t.matches && t.matches('input.file-input')) { const f = t.files && t.files[0]; await handleFile(f); t.value = ''; }
    else if (t.id === 'fin-inconnue') updateDuree();
    else if (t.id === 'abs-fin-inc') { const finEl = $('#abs-fin'); if (finEl) finEl.disabled = t.checked; }
    else if (t.name === 'motif' && t.closest('[data-form="contact"]')) {
      const ta = $('#c-msg');
      if (ta && !ta.dataset.dirty) { const d = dossierOf(t.closest('form').dataset.id); ta.value = motifText(agentOf(d.agentId), d, t.value); }
    } else if (t.id === 'fs') { filt.status = t.value; renderList(); }
    else if (t.id === 'so') { filt.sort = t.value; renderList(); }
  });

  document.addEventListener('input', e => {
    const t = e.target;
    if (t.id === 'debut' || t.id === 'fin') updateDuree();
    else if (t.id === 'c-msg') t.dataset.dirty = '1';
    else if (t.id === 'q') { filt.q = t.value; renderList(); }
  });

  window.addEventListener('hashchange', onHash);

  /* ===================== Démarrage ===================== */
  applyPrefs();
  onHash();
})();
