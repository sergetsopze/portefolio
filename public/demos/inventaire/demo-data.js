/**
 * Démo autonome du tableau de bord Inventaire.
 * Remplace google.script.run (Apps Script) par un faux serveur en mémoire,
 * alimenté par des données 100 % fictives (établissement, personnes, matériel).
 * Les actions (valider, refuser, restituer…) modifient ces données le temps de la visite.
 */
(function () {
  'use strict';

  // Générateur pseudo-aléatoire à graine fixe : les données sont identiques à chaque visite.
  var seed = 20261209;
  function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
  function pick(a) { return a[Math.floor(rnd() * a.length)]; }
  function pad(n, w) { n = String(n); while (n.length < w) n = '0' + n; return n; }
  function iso(t) { var d = new Date(t); return d.getFullYear() + '-' + pad(d.getMonth() + 1, 2) + '-' + pad(d.getDate(), 2); }
  var DAY = 864e5, now = Date.now();
  var today = new Date(); today.setHours(0, 0, 0, 0); today = today.getTime();

  // ── Parc fictif ─────────────────────────────────────────────
  var CATALOGUE = [
    { cat: 'PC portable', pre: 'LPT', n: 42, items: [['Laptop', 'Dell', 'Latitude 5440'], ['Laptop', 'HP', 'EliteBook 840'], ['Laptop', 'Lenovo', 'ThinkPad T14']] },
    { cat: 'Vidéoprojecteur', pre: 'VPR', n: 12, items: [['Vidéoprojecteur', 'Epson', 'EB-W51'], ['Vidéoprojecteur', 'BenQ', 'MW560']] },
    { cat: 'Tablette', pre: 'TAB', n: 14, items: [['Tablette', 'Apple', 'iPad 10'], ['Tablette', 'Samsung', 'Galaxy Tab S9']] },
    { cat: 'Casque audio', pre: 'CSQ', n: 18, items: [['Casque', 'Jabra', 'Evolve2 40'], ['Casque', 'Logitech', 'H390']] },
    { cat: 'Webcam', pre: 'WCM', n: 10, items: [['Webcam', 'Logitech', 'C920'], ['Webcam', 'Logitech', 'Brio 300']] },
    { cat: 'Point d\'accès Wi-Fi', pre: 'APW', n: 8, items: [['Point d\'accès', 'Ubiquiti', 'U6 Lite'], ['Routeur 4G', 'TP-Link', 'M7350']] },
    { cat: 'Appareil photo', pre: 'APN', n: 6, items: [['Appareil photo', 'Canon', 'EOS 250D'], ['Caméra', 'Sony', 'ZV-1']] },
    { cat: 'Câbles et adaptateurs', pre: 'CBL', n: 20, items: [['Câble HDMI 3 m', 'Generic', 'HDMI 2.0'], ['Adaptateur USB-C', 'Belkin', 'USB-C vers HDMI']] },
    { cat: 'Barre de son', pre: 'BAR', n: 6, items: [['Barre de son', 'JBL', 'Bar 2.0'], ['Enceinte', 'Bose', 'SoundLink']] },
    { cat: 'Clavier et souris', pre: 'KBM', n: 12, items: [['Kit clavier souris', 'Logitech', 'MK270'], ['Souris', 'Logitech', 'M185']] }
  ];
  var SALLES = ['Salle A101', 'Salle A204', 'Salle B012', 'Bureau IT', 'Réserve IT', 'Amphithéâtre'];
  var inventory = [];
  CATALOGUE.forEach(function (c) {
    for (var i = 1; i <= c.n; i++) {
      var m = pick(c.items), r = rnd();
      inventory.push({
        id: c.pre + pad(i, 3), name: m[0] + ' ' + m[1], model: m[2], quantity: 1,
        state: r < 0.04 ? 'Hors service' : r < 0.07 ? 'À réparer' : 'Bon état',
        status: r < 0.04 ? 'Hors service' : r < 0.07 ? 'Maintenance' : 'Disponible',
        domain: 'Informatique', category: c.cat, brand: m[1], remark: '',
        localisation: pick(SALLES), sn: 'SN' + pad(Math.floor(rnd() * 1e8), 8)
      });
    }
  });

  // ── Personnes et services fictifs ───────────────────────────
  var PRENOMS = ['Léa', 'Hugo', 'Chloé', 'Nathan', 'Inès', 'Lucas', 'Camille', 'Yanis', 'Sarah', 'Théo', 'Manon', 'Adam', 'Jade', 'Rayan', 'Clara', 'Noah', 'Emma', 'Malik', 'Lina', 'Tom'];
  var NOMS = ['Martin', 'Bernard', 'Durand', 'Petit', 'Moreau', 'Laurent', 'Garcia', 'Roux', 'Fontaine', 'Chevalier', 'Blanc', 'Mercier', 'Bonnet', 'Lambert', 'Faure', 'Henry'];
  var SERVICES = ['Licence Info 1', 'Licence Info 2', 'BTS Réseaux', 'Marketing digital', 'Comptabilité', 'Direction', 'Pédagogie', 'Accueil', 'Ressources humaines'];
  var FONCTIONS = ['Étudiant', 'Formateur', 'Personnel administratif'];
  var OBJETS = ['Cours en salle', 'Soutenance de projet', 'Télétravail', 'Atelier pratique', 'Événement portes ouvertes', 'Examen'];
  var people = [];
  for (var p = 0; p < 34; p++) {
    var pr = pick(PRENOMS), no = pick(NOMS);
    people.push({ nom: pr + ' ' + no, email: (pr + '.' + no).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '') + '@example.org', service: pick(SERVICES), fonction: pick(FONCTIONS) });
  }

  // ── Demandes fictives sur 14 mois ───────────────────────────
  var demandes = [];
  var available = inventory.filter(function (i) { return i.status === 'Disponible'; });
  var busy = {};
  var counter = 0;
  function addDemande(created, statut, len, nItems) {
    counter++;
    var who = pick(people), items = [];
    for (var k = 0; k < nItems; k++) {
      var it = pick(available);
      if (items.indexOf(it) === -1 && (statut !== 'Validé' || !busy[it.id])) items.push(it);
    }
    if (!items.length) items.push(available[counter % available.length]);
    var due = created + len * DAY, d = {
      id: 'DEM-' + pad(counter, 4), created: created, nom: who.nom, email: who.email, service: who.service, fonction: who.fonction,
      materiel: items.map(function (i) { return i.id + ' - ' + i.name + ' (' + i.model + ')'; }).join(', '),
      items: items.map(function (i) { return i.id; }), dateRetour: iso(due), objet: pick(OBJETS), statut: statut,
      decidedAt: null, adminNom: '', sortie: null, retour: null, prolongations: 0,
      pdfSortie: '', pdfRetour: '', token: 'demo'
    };
    if (statut === 'Refusé' || statut === 'Annulé') { d.decidedAt = created + 4 * 3600e3; d.adminNom = statut === 'Refusé' ? 'Support IT' : 'Annulation par l\'utilisateur'; }
    if (statut === 'Validé' || statut === 'Restitué') { d.sortie = created + (1 + rnd() * 5) * 3600e3; d.adminNom = 'Support IT'; d.pdfSortie = 'https://example.org/fiches/sortie-' + d.id + '.pdf'; }
    if (statut === 'Restitué') {
      // 85 % des retours à l'heure, les autres avec 1 à 4 jours de retard.
      d.retour = Math.max(d.sortie + 3600e3, due + (rnd() < 0.15 ? Math.ceil(rnd() * 4) * DAY : -rnd() * 1.5 * DAY));
      d.decidedAt = d.retour; d.pdfRetour = 'https://example.org/fiches/retour-' + d.id + '.pdf';
      if (rnd() < 0.1) d.prolongations = 1;
    }
    if (statut === 'Validé') items.forEach(function (i) { busy[i.id] = true; i.status = 'Emprunté'; i.quantity = 0; });
    demandes.push(d);
    return d;
  }
  // Historique : la fréquentation suit le calendrier scolaire (creux l'été, pic à la rentrée).
  var start = today - 420 * DAY;
  for (var t = start; t < today - 12 * DAY; t += DAY) {
    var dt = new Date(t), wd = dt.getDay(), mo = dt.getMonth();
    if (wd === 0) continue;
    var rate = (mo === 6 || mo === 7) ? 0.12 : (mo === 8 || mo === 9) ? 1.1 : 0.75;
    if (wd === 6) rate *= 0.25;
    var n = rnd() < rate ? (rnd() < 0.3 ? 2 : 1) : 0;
    for (var j = 0; j < n; j++) {
      var r = rnd(), created = t + (8 + rnd() * 9) * 3600e3, len = 1 + Math.floor(rnd() * 14);
      addDemande(created, r < 0.08 ? 'Refusé' : r < 0.11 ? 'Annulé' : 'Restitué', len, rnd() < 0.8 ? 1 : 2);
    }
  }
  // Emprunts en cours (dont quelques retards) et demandes récentes à traiter.
  [-9, -6, -3, -1].forEach(function (dueIn) { addDemande(today + (dueIn - 7) * DAY + 10 * 3600e3, 'Validé', 7, 1); });
  [0, 1, 3, 5, 9, 12, 16, 20].forEach(function (dueIn) { var len = 4 + Math.floor(rnd() * 8); addDemande(today + (dueIn - len) * DAY + 9 * 3600e3, 'Validé', len, rnd() < 0.7 ? 1 : 2); });
  [2, 1, 0.3, 0.1].forEach(function (ago) { addDemande(now - ago * DAY, 'En attente', 3 + Math.floor(rnd() * 10), rnd() < 0.7 ? 1 : 2); });
  demandes[demandes.length - 2].materiel += ', PRJ099 - Ancien projecteur';
  demandes[demandes.length - 2].items.push('PRJ099');

  // Restitution et prolongation déclarées sur le portail, en attente de traitement.
  var actives = demandes.filter(function (d) { return d.statut === 'Validé'; });
  var requests = {};
  requests[actives[1].id] = { restitution: { date: now - 5 * 3600e3, observations: 'Rendu complet avec le chargeur, bon état.', checklist: null } };
  requests[actives[6].id] = { prolongation: { newDate: iso(today + 14 * DAY), motif: 'Projet tutoré prolongé d\'une semaine.' } };

  // Deux incohérences volontaires pour illustrer le contrôle des données.
  inventory[5].status = 'Emprunté'; inventory[5].quantity = 0;
  inventory[60].status = 'Emprunté'; inventory[60].quantity = 0;

  // ── Logo fictif ─────────────────────────────────────────────
  var LOGO = 'data:image/svg+xml;utf8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="210" height="64" viewBox="0 0 210 64">'
    + '<circle cx="32" cy="38" r="18" fill="#2380e0"/><rect x="6" y="38" width="52" height="22" fill="#fff"/>'
    + '<path d="M8 44h48" stroke="#0b3f7a" stroke-width="4" stroke-linecap="round"/>'
    + '<path d="M16 52h32" stroke="#6bbad9" stroke-width="4" stroke-linecap="round"/>'
    + '<circle cx="47" cy="17" r="5" fill="#d9414a"/>'
    + '<text x="70" y="38" font-family="Segoe UI, Arial, sans-serif" font-size="24" font-weight="800" fill="#0b3f7a" letter-spacing="1">HORIZON</text>'
    + '<text x="71" y="54" font-family="Segoe UI, Arial, sans-serif" font-size="10.5" fill="#74808f" letter-spacing="2">INSTITUT · DÉMO</text>'
    + '</svg>');

  // ── Faux serveur (mêmes fonctions que Stats.gs / Gestion.gs) ──
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function findD(id) { return demandes.filter(function (d) { return d.id === id; })[0]; }
  function setItems(ids, status) {
    inventory.forEach(function (i) { if (ids.indexOf(i.id) !== -1) { i.status = status; i.quantity = status === 'Disponible' ? 1 : 0; } });
  }
  var SERVER = {
    getLogoBase64: function () { return LOGO; },
    getDashboardData: function () {
      return {
        generatedAt: Date.now(), timeZone: 'Europe/Paris', institution: 'Institut Horizon (démo)', version: '2.5.0',
        portailUrl: '', sheetUrl: '', sheetName: 'Données fictives (démo)', sheetId: 'demo',
        inventory: clone(inventory), demandes: clone(demandes), requests: clone(requests)
      };
    },
    manageDemande: function (id, action, opts) {
      var d = findD(id); opts = opts || {};
      if (!d) return { success: false, message: 'Demande introuvable : ' + id };
      switch (action) {
        case 'valider':
          var missing = d.items.filter(function (x) { var it = inventory.filter(function (i) { return i.id === x; })[0]; return !it || it.status !== 'Disponible'; });
          if (missing.length) {
            d.statut = 'Refusé'; d.decidedAt = Date.now(); d.adminNom = 'Support IT';
            return { success: false, message: 'Matériel indisponible : ' + missing.join(', ') + '. Un e-mail de refus a été envoyé au demandeur (simulation).' };
          }
          d.statut = 'Validé'; d.sortie = Date.now(); d.decidedAt = d.sortie; d.adminNom = 'Support IT';
          d.pdfSortie = 'https://example.org/fiches/sortie-' + d.id + '.pdf'; setItems(d.items, 'Emprunté');
          return { success: true, message: 'Demande ' + id + ' validée. Fiche de sortie générée et envoyée à ' + d.email + ' (simulation).' };
        case 'refuser':
          d.statut = 'Refusé'; d.decidedAt = Date.now(); d.adminNom = 'Support IT';
          return { success: true, message: 'Demande ' + id + ' refusée. E-mail envoyé à ' + d.email + ' (simulation).' };
        case 'approuver_prolongation':
          d.dateRetour = opts.newDate || (requests[id] && requests[id].prolongation.newDate) || d.dateRetour; d.prolongations++;
          delete requests[id];
          return { success: true, message: 'Prolongation approuvée. Nouvelle date de retour enregistrée (simulation).' };
        case 'refuser_prolongation':
          delete requests[id];
          return { success: true, message: 'Prolongation refusée. E-mail envoyé au demandeur (simulation).' };
        case 'valider_restitution':
        case 'enregistrer_retour':
          d.statut = 'Restitué'; d.retour = Date.now(); d.decidedAt = d.retour; d.pdfRetour = 'https://example.org/fiches/retour-' + d.id + '.pdf';
          setItems(d.items, 'Disponible'); delete requests[id];
          return { success: true, message: 'Restitution de ' + id + ' confirmée. Fiche de retour envoyée (simulation).' };
        case 'refuser_restitution':
          delete requests[id];
          return { success: true, message: 'Restitution refusée. L\'emprunteur a été prévenu (simulation).' };
      }
      return { success: false, message: 'Action inconnue : ' + action };
    },
    resetItemsAvailable: function (ids) {
      setItems(ids || [], 'Disponible');
      return { success: true, message: (ids || []).length + ' équipement(s) remis en « Disponible » (simulation).' };
    }
  };

  // Même interface que google.script.run : withSuccessHandler(...).withFailureHandler(...).fonction(args)
  function Runner(ok, ko) { this._ok = ok; this._ko = ko; }
  Runner.prototype.withSuccessHandler = function (f) { return new Runner(f, this._ko); };
  Runner.prototype.withFailureHandler = function (f) { return new Runner(this._ok, f); };
  Object.keys(SERVER).forEach(function (name) {
    Runner.prototype[name] = function () {
      var args = arguments, self = this;
      setTimeout(function () {
        try { var res = SERVER[name].apply(null, args); if (self._ok) self._ok(res); }
        catch (e) { if (self._ko) self._ko(e); }
      }, name === 'getDashboardData' ? 350 : 600);
    };
  });
  window.google = { script: { run: new Runner() } };
})();
