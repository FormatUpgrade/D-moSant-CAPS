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
  const $ = (s, r) => (r \vert{}\vert{} document).querySelector(s); const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  function esc(s) {
  const str = s == null ? '' : String(s);
  let out = '';
  for (let i = 0; i < str.length; i++) {
    const ch = str.charAt(i);
    const code = str.charCodeAt(i);
    if (code === 38) out += '&';
    else if (code === 60) out += '<';
    else if (code === 62) out += '>';
    else if (code === 34) out += '"';
    else if (code === 39) out += ''';
    else out += ch;
  }
  return out;
}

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
  function badge(st) { const s = STATUTS[st]; return '<span class="badge badge-' + st + '"><span aria-hidden="true">' + s.icon + '</span> ' + s.label + '
