/* Santé CAPS : démonstration fictive.
   Tout reste dans le navigateur (localStorage + IndexedDB). Aucun serveur, aucun envoi. */
(function () {
  'use strict';

  /* ===================== Constantes ===================== */
  const KEY = 'santecaps_demo_v1';
  const SKEY = 'santecaps_session_v1';
  const PKEY = 'santecaps_prefs_v1';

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
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = n => String(n).padStart(2, '0');
  const toISO = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const parseD = s => { const p = s.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); };
  const fmtD = s => (s ? parseD(s).toLocaleDateString('fr-FR') : '');
  const fmtDT = iso => new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const jours = (a, b) => Math.round((parseD(b) - parseD(a)) / 864e5) + 1;
  const nbJours = n => n + ' jour' + (n > 1 ? 's' : '');
  const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const fmtSize = n => (n < 1048576 ? Math.max(1, Math.round(n / 1024)) + ' Ko' : (n / 1048576).toFixed(1).replace('.', ',') + ' Mo');
  const nomComplet = a => a.nom.toUpperCase() + ' ' + a.prenom;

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
    t.textContent = msg;
    clearTimeout(toastT);
    toastT = setTimeout(() => { t.textContent = ''; }, 8000);
  }

  /* ===================== Données ===================== */
  function seed() {
    const t = new Date();
    const day = n => toISO(new Date(t.getFullYear(), t.getMonth(), t.getDate() + n));
    const at = (n, h) => new Date(t.getFullYear(), t.getMonth(), t.getDate() + n, h || 9, 0).toISOString();
    const num = n => 'CAPS-' + t.getFullYear() + '-' + String(n).padStart(4, '0');
    const file = (name) => ({ name: name, type: /\.pdf$/i.test(name) ? 'application/pdf' : 'image/jpeg', size: 0, key: null });

    const agents = [
      { id: 'a1', prenom: 'Léa', nom: 'Bernard', service: 'Atelier', responsable: 'Hélène Vasseur', email: 'lea.bernard@demo-sante-caps.fr' },
      { id: 'a2', prenom: 'Karim', nom: 'Haddad', service: 'Logistique', responsable: 'Hélène Vasseur', email: 'karim.haddad@demo-sante-caps.fr' },
      { id: 'a3', prenom: 'Sophie', nom: 'Lemoine', service: 'Accueil', responsable: 'Paul Girard', email: 'sophie.lemoine@demo-sante-caps.fr' },
      { id: 'a4', prenom: 'Julien', nom: 'Roche', service: 'Maintenance', responsable: 'Paul Girard', email: 'julien.roche@demo-sante-caps.fr' },
      { id: 'a5', prenom: 'Nadia', nom: 'Cordier', service: 'Administration', responsable: 'Paul Girard', email: 'nadia.cordier@demo-sante-caps.fr' }
    ];

    const dossiers = [
      {
        id: 'd1', num: num(142), agentId: 'a1', type: 'arret', debut: day(-3), fin: day(4), commentaire: '',
        fichier: file('arret_maladie_bernard.pdf'), statut: 'recu', createdAt: at(-2),
        events: [{ at: at(-2), text: 'Dossier déposé par l’agent' }, { at: at(-2), text: 'Accusé de réception envoyé' }], messages: []
      },
      {
        id: 'd2', num: num(131), agentId: 'a2', type: 'arret', debut: day(-12), fin: day(-6), commentaire: '',
        fichier: file('arret_haddad.pdf'), statut: 'valide', createdAt: at(-11),
        events: [{ at: at(-11), text: 'Dossier déposé par l’agent' }, { at: at(-10, 10), text: 'Validé par le service RH' }], messages: []
      },
      {
        id: 'd3', num: num(139), agentId: 'a2', type: 'prolongation', debut: day(-5), fin: day(9), commentaire: '',
        fichier: file('prolongation_haddad.pdf'), statut: 'verifier', createdAt: at(-4),
        events: [{ at: at(-4), text: 'Dossier déposé par l’agent' }, { at: at(-3, 11), text: 'Passé « À vérifier » par le service RH' }], messages: []
      },
      {
        id: 'd4', num: num(140), agentId: 'a3', type: 'absence', debut: day(-2), fin: day(-2), commentaire: '',
        fichier: file('justificatif_lemoine.jpg'), statut: 'completer', createdAt: at(-2, 8),
        events: [
          { at: at(-2, 8), text: 'Dossier déposé par l’agent' },
          { at: at(-1, 14), text: 'Message envoyé par le service RH : Dates manquantes ou incohérentes' }
        ],
        messages: [{
          id: 'm1', from: 'gestion', at: at(-1, 14), motif: 'Dates manquantes ou incohérentes', cc: false, lu: false,
          text: 'Bonjour Sophie, les dates de votre justificatif ne sont pas lisibles sur la photo. Pouvez-vous déposer un nouveau document depuis votre espace ? Merci.'
        }]
      },
      {
        id: 'd5', num: num(118), agentId: 'a4', type: 'arret', debut: day(-22), fin: day(-15), commentaire: '',
        fichier: file('arret_roche.pdf'), statut: 'valide', createdAt: at(-21),
        events: [{ at: at(-21), text: 'Dossier déposé par l’agent' }, { at: at(-20, 9), text: 'Validé par le service RH' }], messages: []
      },
      {
        id: 'd6', num: num(143), agentId: 'a5', type: 'arret', debut: day(-1), fin: null, commentaire: '',
        fichier: file('arret_cordier.jpg'), statut: 'recu', createdAt: at(-1, 16),
        events: [{ at: at(-1, 16), text: 'Dossier déposé par l’agent' }, { at: at(-1, 16), text: 'Accusé de réception envoyé' }], messages: []
      },
      {
        id: 'd7', num: num(97), agentId: 'a1', type: 'absence', debut: day(-40), fin: day(-40), commentaire: '',
        fichier: file('justificatif_bernard.pdf'), statut: 'valide', createdAt: at(-39),
        events: [{ at: at(-39), text: 'Dossier déposé par l’agent' }, { at: at(-38, 10), text: 'Validé par le service RH' }], messages: []
      }
    ];
    return { v: 1, counter: 144, agents: agents, dossiers: dossiers };
  }

  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      if (s && s.v === 1 && Array.isArray(s.agents) && Array.isArray(s.dossiers)) return s;
    } catch (e) { /* on repart des données de démo */ }
    const s = seed();
    persist(s);
    return s;
  }
  function persist(s) {
    try { localStorage.setItem(KEY, JSON.stringify(s || state)); return true; } catch (e) { return false; }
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
  try { Object.assign(prefs, JSON.parse(localStorage.getItem(PKEY)) || {}); } catch (e) { /* valeurs par défaut */ }
  function applyPrefs() {
    const h = document.documentElement;
    h.dataset.size = prefs.size; h.dataset.contrast = prefs.contrast;
    h.dataset.readable = prefs.readable; h.dataset.motion = prefs.motion;
    $$('[data-action="pref-size"]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.val === prefs.size)));
    $$('[data-action="pref-toggle"]').forEach(b => b.setAttribute('aria-pressed', String(prefs[b.dataset.key] === 'on')));
    try { localStorage.setItem(PKEY, JSON.stringify(prefs)); } catch (e) { /* ignoré */ }
  }

  /* ===================== Session simulée ===================== */
  let memSession = null;
  function getSession() {
    try { const s = sessionStorage.getItem(SKEY); return s ? JSON.parse(s) : null; } catch (e) { return memSession; }
  }
  function setSession(s) {
    memSession = s;
    try { s ? sessionStorage.setItem(SKEY, JSON.stringify(s)) : sessionStorage.removeItem(SKEY); } catch (e) { /* ignoré */ }
  }
  function go(h) { if (location.hash === h) render(); else location.hash = h; }

  /* ===================== En-tête ===================== */
  function renderHeader() {
    const s = getSession();
    const a = s && s.role === 'agent' ? agentOf(s.agentId) : null;
    const home = s ? (s.role === 'agent' ? '#/agent' : '#/gestion') : '#/';
    $('#site-header').innerHTML =
      '<div class="header-inner">' +
      '<a class="brand" href="' + home + '"><img data-logo src="logo_caps.png" alt="" class="logo-sm"><span class="brand-name">Santé CAPS</span><span class="sr-only"> : accueil</span></a>' +
      (s ? '<div class="who"><span class="who-name">' + (a ? esc(a.prenom + ' ' + a.nom) : 'Gestionnaire RH (démo)') + '</span>' +
        '<span class="role-tag">' + (a ? 'Agent' : 'Gestionnaire') + '</span>' +
        '<button type="button" class="btn btn-secondary btn-small" data-action="logout">Se déconnecter</button></div>' : '') +
      '</div>';
  }

  /* ===================== Vues : accueil et connexion ===================== */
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
        '<a class="big-btn" href="#/connexion-agent"><span class="pict" aria-hidden="true">🙋</span><span><strong>Je suis agent</strong><small>Je dépose un justificatif</small></span></a>' +
        '<a class="big-btn" href="#/connexion-gestion"><span class="pict" aria-hidden="true">🗂️</span><span><strong>Je suis gestionnaire</strong><small>Je consulte et je traite les dossiers</small></span></a>' +
        '</div></section>'
    };
  }

  function viewLoginAgent() {
    return {
      title: 'Connexion agent',
      html:
        '<a class="back" href="#/">← Retour</a>' +
        '<h1 id="page-title" tabindex="-1">Qui êtes-vous ?</h1>' +
        '<p class="lead">Choisissez votre nom. C’est un compte de démonstration : il n’y a pas de mot de passe.</p>' +
        '<ul class="list-plain">' +
        state.agents.map(a =>
          '<li><button type="button" class="big-btn" data-action="login-agent" data-id="' + a.id + '">' +
          '<span class="pict" aria-hidden="true">🙋</span><span><strong>' + esc(a.prenom + ' ' + a.nom) + '</strong><small>' + esc(a.service) + '</small></span></button></li>'
        ).join('') + '</ul>'
    };
  }

  function viewLoginGestion() {
    return {
      title: 'Connexion gestionnaire',
      html:
        '<a class="back" href="#/">← Retour</a>' +
        '<h1 id="page-title" tabindex="-1">Espace gestionnaire</h1>' +
        '<p class="lead">C’est un compte de démonstration : il n’y a pas de mot de passe.</p>' +
        '<button type="button" class="big-btn" data-action="login-gestion"><span class="pict" aria-hidden="true">🗂️</span><span><strong>Entrer comme gestionnaire RH</strong><small>Voir les justificatifs reçus</small></span></button>'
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
    const alerts = mine.filter(d => unread(d)).map(d =>
      '<div class="alert alert-warn" role="status"><span class="alert-icon" aria-hidden="true">💬</span><div><strong>Vous avez un message du service RH.</strong><br>' +
      'Dossier « ' + esc(TYPES[d.type].label) + ' », ' + esc(periode(d)) + '. <a href="#/agent/dossier/' + d.id + '">Lire le message</a></div></div>').join('');
    const list = mine.length
      ? '<ul class="dossier-list">' + mine.map(d =>
        '<li class="card"><div class="dc-top"><strong>' + esc(TYPES[d.type].label) + '</strong>' + badge(d.statut) + '</div>' +
        '<p>' + esc(periode(d)) + '</p>' +
        (unread(d) ? '<p><span class="badge badge-warn">💬 ' + unread(d) + ' nouveau message</span></p>' : '') +
        '<a class="btn btn-secondary btn-small" href="#/agent/dossier/' + d.id + '">Voir le dossier<span class="sr-only"> ' + esc(TYPES[d.type].label) + ', ' + esc(periode(d)) + '</span></a></li>').join('') + '</ul>'
      : '<p class="card">Vous n’avez encore rien déposé.</p>';
    return {
      title: 'Mon espace',
      html:
        '<h1 id="page-title" tabindex="-1">Bonjour ' + esc(a.prenom) + '</h1>' + alerts +
        '<div class="cta-row"><a class="big-btn primary" href="#/agent/depot"><span class="pict" aria-hidden="true">📤</span><span><strong>Déposer un justificatif</strong><small>Arrêt maladie, prolongation ou absence</small></span></a></div>' +
        '<section class="card" aria-labelledby="h-infos"><h2 id="h-infos">Mes informations</h2>' +
        '<dl class="dl"><dt>Nom</dt><dd>' + esc(a.nom) + '</dd><dt>Prénom</dt><dd>' + esc(a.prenom) + '</dd><dt>Service</dt><dd>' + esc(a.service) + '</dd><dt>Responsable</dt><dd>' + esc(a.responsable) + '</dd></dl>' +
        '<p class="muted small">Ces informations sont remplies automatiquement. Seuls les administrateurs peuvent les modifier.</p></section>' +
        '<section aria-labelledby="h-dep"><h2 id="h-dep">Mes dépôts</h2>' + list + '</section>'
    };
  }

  function viewAgentDossier(id) {
    const s = getSession(), d = dossierOf(id);
    if (!d || d.agentId !== s.agentId) return null;
    let ch = false;
    d.messages.forEach(m => { if (m.from === 'gestion' && !m.lu) { m.lu = true; ch = true; } });
    if (ch) persist();
    const t = TYPES[d.type];
    return {
      title: t.label,
      html:
        '<a class="back" href="#/agent">← Retour à mon espace</a>' +
        '<h1 id="page-title" tabindex="-1">' + esc(t.label) + '</h1>' +
        '<p>' + badge(d.statut) + '</p>' +
        (d.statut === 'completer'
          ? '<div class="alert alert-warn"><span class="alert-icon" aria-hidden="true">✏️</span><div><strong>Le service RH a besoin d’un nouveau document.</strong><br>Lisez le message ci-dessous, puis déposez un document à jour.<div class="btn-row"><a class="btn btn-primary" href="#/agent/depot/' + d.id + '">📤 Déposer un nouveau document</a></div></div></div>'
          : '') +
        '<section class="card"><h2>Mon dossier</h2><dl class="dl">' +
        '<dt>Numéro</dt><dd>' + esc(d.num) + '</dd>' +
        '<dt>Période</dt><dd>' + esc(periode(d)) + '</dd>' +
        '<dt>Durée</dt><dd>' + esc(dureeTxt(d)) + '</dd>' +
        '<dt>Document</dt><dd>' + esc(d.fichier.name) + '</dd>' +
        '<dt>Déposé le</dt><dd>' + fmtDT(d.createdAt) + '</dd></dl></section>' +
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

  function initWiz(replaceId) {
    const s = getSession();
    wiz = { step: 1, type: '', debut: '', fin: '', finInconnue: false, commentaire: '', file: null, fileUrl: null, lisible: false, errors: [], replaceId: null, num: null, doneId: null };
    if (replaceId && s) {
      const d = dossierOf(replaceId);
      if (d && d.agentId === s.agentId) {
        wiz.replaceId = d.id; wiz.type = d.type; wiz.debut = d.debut; wiz.fin = d.fin || ''; wiz.finInconnue = !d.fin; wiz.step = 3;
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
      body =
        '<h1 id="page-title" tabindex="-1">Quelles sont les dates ?</h1>' +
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
        (wiz.replaceId ? '<p class="alert alert-warn">Vous remplacez le document d’un dossier existant.</p>' : '') +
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
        '<p>Gardez ce numéro. Le service RH va vérifier votre document.<br>Vous verrez le statut dans « Mes dépôts ».</p>' +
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
    if (wiz.fileUrl) URL.revokeObjectURL(wiz.fileUrl);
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
      d.fichier = fichier;
      d.statut = 'recu';
      d.events.push({ at: now, text: 'Nouveau document déposé par l’agent' });
      if (wiz.commentaire) d.messages.push({ id: 'm' + Date.now(), from: 'agent', at: now, motif: '', cc: false, lu: false, text: wiz.commentaire });
    } else {
      d = {
        id: 'd' + Date.now(), num: nextNum(), agentId: s.agentId, type: wiz.type, debut: wiz.debut,
        fin: wiz.finInconnue ? null : wiz.fin, commentaire: wiz.commentaire, fichier: fichier,
        statut: 'recu', createdAt: now,
        events: [{ at: now, text: 'Dossier déposé par l’agent' }, { at: now, text: 'Accusé de réception envoyé' }],
        messages: []
      };
      state.dossiers.unshift(d);
    }
    if (!persist()) toast('Attention : l’enregistrement local a échoué (navigation privée ?). Le dépôt reste visible tant que la page est ouverte.');
    wiz.step = 5; wiz.doneId = d.id; wiz.num = d.num;
    render();
  }

  /* ===================== Espace gestionnaire ===================== */
  const filt = { q: '', status: '', sort: 'recent' };

  function gestionNav(cur) {
    return '<nav class="tabs" aria-label="Sections du gestionnaire">' +
      '<a href="#/gestion"' + (cur === 'dossiers' ? ' aria-current="page"' : '') + '>Dossiers</a>' +
      '<a href="#/gestion/agents"' + (cur === 'agents' ? ' aria-current="page"' : '') + '>Agents</a></nav>';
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
    if (q) rows = rows.filter(r => norm([r.a.nom, r.a.prenom, r.a.prenom + ' ' + r.a.nom, r.a.nom + ' ' + r.a.prenom, r.a.service, r.d.num, r.d.fichier.name].join(' ')).indexOf(q) !== -1);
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
    if (!rows.length) { $('#list').innerHTML = '<div class="card empty">Aucun dossier ne correspond à votre recherche.</div>'; return; }
    $('#list').innerHTML =
      '<div class="table-wrap"><table class="dossiers" role="table" aria-label="Liste des justificatifs">' +
      '<thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">Agent</th><th role="columnheader" scope="col">Période d’arrêt</th><th role="columnheader" scope="col">Fichier</th><th role="columnheader" scope="col">Statut</th><th role="columnheader" scope="col">Actions</th></tr></thead>' +
      '<tbody role="rowgroup">' + rows.map(r => {
        const d = r.d, a = r.a;
        const rep = d.messages.filter(m => m.from === 'agent' && !m.lu).length;
        return '<tr role="row">' +
          '<td role="cell" data-label="Agent"><span><a href="#/gestion/dossier/' + d.id + '"><strong>' + esc(nomComplet(a)) + '</strong></a><span class="sub">' + esc(a.service) + ' · ' + esc(d.num) + '</span></span></td>' +
          '<td role="cell" data-label="Période"><span>' + esc(periode(d)) + '<span class="sub">' + esc(TYPES[d.type].label) + ' · ' + esc(dureeTxt(d)) + '</span></span></td>' +
          '<td role="cell" data-label="Fichier"><button type="button" class="link-btn" data-action="open-preview" data-id="' + d.id + '"><span aria-hidden="true">📄</span> <span class="file-btn">' + esc(d.fichier.name) + '</span><span class="sr-only"> : voir l’aperçu</span></button></td>' +
          '<td role="cell" data-label="Statut"><span>' + badge(d.statut) + (rep ? '<span class="sub">💬 Réponse de l’agent</span>' : '') + '</span></td>' +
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
    return {
      title: nomComplet(a),
      html:
        '<a class="back" href="#/gestion">← Retour à la liste</a>' +
        '<h1 id="page-title" tabindex="-1">' + esc(nomComplet(a)) + '</h1>' +
        '<p>' + badge(d.statut) + ' <span class="muted">' + esc(TYPES[d.type].label) + ' · ' + esc(d.num) + '</span></p>' +
        '<div class="grid-2"><section class="card" aria-labelledby="h-d"><h2 id="h-d">Dossier</h2><dl class="dl">' +
        '<dt>Service</dt><dd>' + esc(a.service) + '</dd>' +
        '<dt>Responsable</dt><dd>' + esc(a.responsable) + '</dd>' +
        '<dt>E-mail</dt><dd>' + esc(a.email) + ' <span class="muted">(simulé)</span></dd>' +
        '<dt>Période</dt><dd>' + esc(periode(d)) + '</dd>' +
        '<dt>Durée</dt><dd>' + esc(dureeTxt(d)) + '</dd>' +
        '<dt>Déposé le</dt><dd>' + fmtDT(d.createdAt) + '</dd></dl>' +
        '<div class="btn-row">' +
        (d.statut !== 'valide' ? '<button type="button" class="btn btn-primary" data-action="set-status" data-id="' + d.id + '" data-status="valide">✅ Valider</button>' : '') +
        (d.statut !== 'verifier' ? '<button type="button" class="btn btn-secondary" data-action="set-status" data-id="' + d.id + '" data-status="verifier">🔍 Marquer à vérifier</button>' : '') +
        '<button type="button" class="btn btn-secondary" data-action="open-contact" data-id="' + d.id + '">✉️ Contacter l’agent</button></div></section>' +
        '<section class="card" aria-labelledby="h-doc"><h2 id="h-doc">Document : ' + esc(d.fichier.name) + '</h2><div id="preview-box" class="preview" aria-live="polite">Chargement…</div></section></div>' +
        '<section class="card" aria-labelledby="h-m"><h2 id="h-m">Messages</h2>' + messagesHTML(d, 'gestion') + '</section>' +
        '<section class="card" aria-labelledby="h-h"><h2 id="h-h">Historique</h2>' + timelineHTML(d) + '</section>',
      after: () => { fillPreview(d, $('#preview-box'), viewUrls); }
    };
  }

  function viewAgents() {
    return {
      title: 'Agents',
      html:
        '<h1 id="page-title" tabindex="-1">Agents</h1>' + gestionNav('agents') +
        '<p class="lead">Ces informations sont reprises automatiquement dans les dépôts. Les agents ne peuvent pas les modifier.</p>' +
        state.agents.map(a =>
          '<form class="card" data-form="agent" data-id="' + a.id + '" novalidate>' +
          '<h2 id="ag-' + a.id + '-h">' + esc(a.prenom + ' ' + a.nom) + '</h2><div class="grid-form">' +
          '<div class="field"><label for="ag-' + a.id + '-prenom">Prénom</label><input type="text" id="ag-' + a.id + '-prenom" name="prenom" value="' + esc(a.prenom) + '" autocomplete="off"></div>' +
          '<div class="field"><label for="ag-' + a.id + '-nom">Nom</label><input type="text" id="ag-' + a.id + '-nom" name="nom" value="' + esc(a.nom) + '" autocomplete="off"></div>' +
          '<div class="field"><label for="ag-' + a.id + '-service">Service</label><input type="text" id="ag-' + a.id + '-service" name="service" value="' + esc(a.service) + '" autocomplete="off"></div>' +
          '<div class="field"><label for="ag-' + a.id + '-resp">Responsable</label><input type="text" id="ag-' + a.id + '-resp" name="responsable" value="' + esc(a.responsable) + '" autocomplete="off"></div>' +
          '<div class="field"><label for="ag-' + a.id + '-email">E-mail (simulé)</label><input type="email" id="ag-' + a.id + '-email" name="email" value="' + esc(a.email) + '" autocomplete="off"></div></div>' +
          '<p class="field-error" id="ag-' + a.id + '-err" role="alert"></p>' +
          '<button type="submit" class="btn btn-primary btn-small">Enregistrer<span class="sr-only"> ' + esc(a.prenom + ' ' + a.nom) + '</span></button></form>').join('')
    };
  }

  /* ===================== Fenêtres de dialogue ===================== */
  const dlg = $('#dlg');
  function openDialog(html) { dlg.innerHTML = html; if (!dlg.open) dlg.showModal(); }
  function closeDialog() { if (dlg.open) dlg.close(); }
  dlg.addEventListener('close', () => { dlgUrls.splice(0).forEach(u => URL.revokeObjectURL(u)); dlg.innerHTML = ''; });
  dlg.addEventListener('click', e => { if (e.target === dlg) closeDialog(); });

  async function fillPreview(d, box, bucket) {
    if (!box) return;
    if (!d.fichier.key) {
      box.innerHTML = '<div class="fake-doc"><div class="big-icon" aria-hidden="true">📄</div><p><strong>Document fictif de démonstration</strong><br>Aucun fichier réel n’est associé à ce dossier d’exemple. Les documents que vous déposerez vous-même s’afficheront ici.</p></div>';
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

  function openPreview(id) {
    const d = dossierOf(id), a = agentOf(d.agentId), s = getSession();
    const isGestion = s && s.role === 'gestion';
    openDialog(
      '<div class="dlg-body"><h2 id="dlg-title">' + esc(d.fichier.name) + '</h2>' +
      '<p class="muted">' + esc(nomComplet(a)) + ' · ' + esc(TYPES[d.type].label) + ' · ' + esc(periode(d)) + '</p>' +
      '<div id="dlg-preview" class="preview">Chargement…</div>' +
      '<div class="btn-row">' +
      (isGestion && d.statut !== 'valide' ? '<button type="button" class="btn btn-primary" data-action="set-status" data-id="' + d.id + '" data-status="valide">✅ Valider</button>' : '') +
      (isGestion ? '<button type="button" class="btn btn-secondary" data-action="open-contact" data-id="' + d.id + '">✉️ Contacter l’agent</button>' : '') +
      '<button type="button" class="btn btn-secondary" data-action="close-dialog">Fermer</button></div></div>');
    fillPreview(d, $('#dlg-preview'), dlgUrls);
  }

  function motifText(a, d, motif) {
    return 'Bonjour ' + a.prenom + ', votre justificatif (' + TYPES[d.type].label.toLowerCase() + ', ' + periode(d) + ') pose un souci : ' + motif.toLowerCase() +
      '. Pouvez-vous déposer un nouveau document depuis votre espace ? Merci.';
  }

  function openContact(id) {
    const d = dossierOf(id), a = agentOf(d.agentId);
    openDialog(
      '<form class="dlg-body" data-form="contact" data-id="' + d.id + '" novalidate>' +
      '<h2 id="dlg-title">Contacter ' + esc(a.prenom + ' ' + a.nom) + '</h2>' +
      '<p class="muted">Le message s’affichera dans le dossier de l’agent. Le statut passera à « À compléter ».</p>' +
      '<fieldset><legend class="label">Quel est le problème ?</legend>' +
      MOTIFS.map((m, i) => '<label class="check"><input type="radio" name="motif" value="' + esc(m) + '"' + (i === 0 ? ' checked' : '') + '> ' + esc(m) + '</label>').join('') + '</fieldset>' +
      '<div class="field"><label for="c-msg">Votre message</label><textarea id="c-msg" name="text" rows="5" maxlength="600">' + esc(motifText(a, d, MOTIFS[0])) + '</textarea><p class="field-error" id="c-err" role="alert"></p></div>' +
      '<label class="check"><input type="checkbox" name="cc"> Prévenir aussi le responsable : ' + esc(a.responsable) + '</label>' +
      '<div class="btn-row"><button type="submit" class="btn btn-primary">Envoyer le message</button><button type="button" class="btn btn-secondary" data-action="close-dialog">Annuler</button></div></form>');
  }

  /* ===================== Routage ===================== */
  function view404() {
    return { title: 'Page introuvable', html: '<h1 id="page-title" tabindex="-1">Page introuvable</h1><p><a class="btn btn-primary" href="#/">Retour à l’accueil</a></p>' };
  }

  function render() {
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
      if (!s || s.role !== 'agent') { location.hash = '#/connexion-agent'; return; }
      if (!p[1]) v = viewAgentHome();
      else if (p[1] === 'depot') v = viewDepot();
      else if (p[1] === 'dossier') v = viewAgentDossier(p[2]);
    } else if (p[0] === 'gestion') {
      if (!s || s.role !== 'gestion') { location.hash = '#/connexion-gestion'; return; }
      if (!p[1]) v = viewGestion();
      else if (p[1] === 'agents') v = viewAgents();
      else if (p[1] === 'dossier') v = viewGestionDossier(p[2]);
    }
    if (!v) v = view404();
    $('#app').innerHTML = v.html;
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
  function toggleDictate(btn) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return;
    if (rec) { rec.stop(); return; }
    const ta = $('#commentaire');
    rec = new SR();
    rec.lang = 'fr-FR'; rec.continuous = true; rec.interimResults = false;
    rec.onresult = ev => {
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        if (ev.results[i].isFinal) ta.value = (ta.value + ' ' + ev.results[i][0].transcript).trim();
      }
    };
    const end = () => { rec = null; btn.setAttribute('aria-pressed', 'false'); btn.textContent = '🎤 Dicter'; };
    rec.onend = end;
    rec.onerror = end;
    try { rec.start(); btn.setAttribute('aria-pressed', 'true'); btn.textContent = '⏹️ Arrêter la dictée'; } catch (e) { end(); }
  }

  /* ===================== Export CSV ===================== */
  function exportCSV() {
    const rows = [['Nom', 'Prénom', 'Service', 'Responsable', 'Type', 'Début', 'Fin', 'Durée (jours)', 'Statut', 'Fichier', 'Déposé le', 'N° dossier']];
    getRows().forEach(r => rows.push([
      r.a.nom, r.a.prenom, r.a.service, r.a.responsable, TYPES[r.d.type].label, fmtD(r.d.debut), r.d.fin ? fmtD(r.d.fin) : 'inconnue',
      r.d.fin ? jours(r.d.debut, r.d.fin) : '', STATUTS[r.d.statut].label, r.d.fichier.name, fmtDT(r.d.createdAt), r.d.num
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
      case 'login-agent': setSession({ role: 'agent', agentId: id }); go('#/agent'); break;
      case 'login-gestion': setSession({ role: 'gestion' }); go('#/gestion'); break;
      case 'logout': setSession(null); go('#/'); break;
      case 'wiz-back': wiz.step = Math.max(1, wiz.step - 1); render(); break;
      case 'wiz-remove-file':
        if (wiz.fileUrl) URL.revokeObjectURL(wiz.fileUrl);
        wiz.file = null; wiz.fileUrl = null; updateFileZone(); $('#file-zone').focus(); break;
      case 'focus-field': { const el = document.getElementById(id); if (el) el.focus(); break; }
      case 'dictate': toggleDictate(t); break;
      case 'open-preview': openPreview(id); break;
      case 'open-contact': openContact(id); break;
      case 'close-dialog': closeDialog(); break;
      case 'filter-status':
        filt.status = t.dataset.status; { const fs = $('#fs'); if (fs) fs.value = filt.status; }
        renderList(); { const b = $('.stat[aria-pressed="true"]'); if (b) b.focus(); } break;
      case 'export-csv': exportCSV(); break;
      case 'set-status': {
        const d = dossierOf(id);
        d.statut = t.dataset.status;
        d.events.push({ at: new Date().toISOString(), text: d.statut === 'valide' ? 'Validé par le service RH' : 'Passé « ' + STATUTS[d.statut].label + ' » par le service RH' });
        persist(); closeDialog(); render();
        toast('Dossier passé en « ' + STATUTS[d.statut].label + ' ».');
        break;
      }
      case 'reset-demo':
        openDialog('<div class="dlg-body"><h2 id="dlg-title">Réinitialiser la démo ?</h2><p>Tous les dépôts que vous avez faits seront effacés et les dossiers d’exemple reviendront.</p>' +
          '<div class="btn-row"><button type="button" class="btn btn-primary" data-action="confirm-reset">Oui, réinitialiser</button><button type="button" class="btn btn-secondary" data-action="close-dialog">Annuler</button></div></div>');
        break;
      case 'confirm-reset':
        try { localStorage.removeItem(KEY); } catch (er) { /* ignoré */ }
        memFiles.clear();
        try { await idb.clear(); } catch (er) { /* ignoré */ }
        state = seed(); persist(); setSession(null); wiz = null;
        closeDialog(); go('#/'); toast('La démo a été réinitialisée.');
        break;
    }
  });

  document.addEventListener('submit', e => {
    const f = e.target.closest('form[data-form]');
    if (!f) return;
    e.preventDefault();
    const kind = f.dataset.form;
    if (kind === 'wiz') submitWizard(f);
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
    } else if (kind === 'agent') {
      const a = agentOf(f.dataset.id), fd = new FormData(f), err = $('#ag-' + a.id + '-err');
      const v = k => (fd.get(k) || '').trim();
      if (!v('prenom') || !v('nom') || !v('service') || !v('responsable')) { err.textContent = 'Tous les champs sont obligatoires.'; return; }
      if (!/^\S+@\S+\.\S+$/.test(v('email'))) { err.textContent = 'L’adresse e-mail n’est pas valide.'; return; }
      err.textContent = '';
      a.prenom = v('prenom'); a.nom = v('nom'); a.service = v('service'); a.responsable = v('responsable'); a.email = v('email');
      persist();
      $('#ag-' + a.id + '-h').textContent = a.prenom + ' ' + a.nom;
      toast('Informations de ' + a.prenom + ' ' + a.nom + ' enregistrées.');
    }
  });

  document.addEventListener('change', async e => {
    const t = e.target;
    if (t.matches && t.matches('input.file-input')) { const f = t.files && t.files[0]; await handleFile(f); t.value = ''; }
    else if (t.id === 'fin-inconnue') updateDuree();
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
