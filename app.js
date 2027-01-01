'use strict';

/* Actions : enregistrer, actualiser, fenêtres de saisie, réglages, démarrage. */

/* ================================================================ ACTIONS */

async function save() {
  D.majLe = new Date().toISOString();
  await window.api.save(D);
}

function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t.__h);
  t.__h = setTimeout(() => t.classList.remove('show'), ms);
}

/** Ajoute (ou remplace) le point d'historique du jour. */
function snapshot(source) {
  const date = todayISO();
  const vls = {};
  for (const l of D.lignes) vls[l.isin] = l.vl;
  const entry = { date, total: totalPortefeuille(), source, vls };
  D.historique = (D.historique || []).filter((h) => h.date !== date);
  D.historique.push(entry);
  D.historique.sort((a, b) => toTs(a.date) - toTs(b.date));
}

let actualisation = null;
/** Actualise les cours ; renvoie un résumé lisible. Une seule à la fois. */
function refreshQuotes() {
  return (actualisation ||= actualiser().finally(() => { actualisation = null; }));
}

async function actualiser() {
  // sur l'iPhone, les cours viennent du Mac : on va chercher son dernier envoi
  if (window.api.recharger) {
    occupe(true);
    try {
      const r = await window.api.recharger();
      if (r === 'hors ligne') toast('Pas de réseau : ce sont les derniers chiffres reçus.', 3600);
      else if (r === 'identique') toast('Déjà à jour. Le Mac envoie les cours à 9 h 30 et 19 h 30.', 3600);
      return r;
    } finally { occupe(false); }
  }

  // le fonds euros est « auto » lui aussi, mais par capitalisation, pas par cotation
  const cotables = D.lignes.filter((l) => l.auto && l.isin && l.type !== 'fondsEuros');
  occupe(true);
  const jauge = $('#syncProgress i');
  const off = window.api.onProgress(({ done, total }) => {
    jauge.style.transform = `scaleX(${total ? done / total : 0})`;
    $('#syncNote').textContent = `Cours ${done} sur ${total}`;
  });
  try {
    const [res] = await Promise.all([
      cotables.length ? window.api.refreshQuotes(cotables.map((l) => l.isin), cotables.map((l) => ({ isin: l.isin, url: l.url, nom: l.nom, scpi: l.classe === 'SCPI', vl: l.vl }))) : {},
      majMarches()
    ]);
    let ok = 0;
    const ko = [];
    for (const l of cotables) {
      const q = res[l.isin];
      if (!(q && q.vl > 0)) { ko.push(l.nom); continue; }
      l.vl = q.vl;
      if (q.vlDate) l.vlDate = q.vlDate;
      l.source = q.source;
      if (q.url) l.url = q.url;
      ok++;
    }
    accrueFondsEuros();
    // sans un seul cours reçu, on n'écrit pas un relevé du jour avec les valeurs d'hier
    if (ok || !cotables.length) {
      D.derniereMaj = new Date().toISOString();
      snapshot('auto');
    }
    await save();
    renderAll();
    const resume = !cotables.length ? 'aucun support coté'
      : !ok ? 'aucun cours reçu' : `${ok} cours mis à jour` + (ko.length ? `, ${ko.length} introuvable${ko.length > 1 ? 's' : ''}` : '');
    toast(resume.replace(/^./, (c) => c.toUpperCase()) + (ko.length && ok ? ` : ${ko.map(nomCourt).join(', ')}.` : '.'), ko.length ? 4500 : 2600);
    return resume;
  } catch (e) {
    toast('Échec de la mise à jour : ' + e.message, 4000);
    return 'échec : ' + e.message;
  } finally {
    off();
    jauge.style.transform = '';
    occupe(false);
    renderRail();
  }
}

function occupe(on) {
  $('#refreshBtn').disabled = on;
  $('#refreshIcon').classList.toggle('tourne', on);
  $('#syncProgress').hidden = !on || !!window.api.web;
}

/* ------------------------------------------------------------- modale */

let modalResolve = null;

/**
 * Ouvre la fenêtre et rend les valeurs saisies (null si on annule).
 * opts : html, lecture (rien à saisir), collect, okLabel, onDelete, fond (classe
 * d'actifs, qui colore la fiche), boutons [[texte, action]], apres.
 */
function openModal(title, fields, opts = {}) {
  return new Promise((resolve) => {
    const dlg = $('#modal');
    if (dlg.open) closeModal();
    modalResolve = resolve;
    $('#modalTitle').textContent = title;
    $('#modalBody').innerHTML = fields.map((f) => `<div class="champ"><label for="m_${f.key}">${esc(f.label)}</label>${
      f.type === 'select'
        ? `<select id="m_${f.key}">${f.options.map((o) => `<option value="${esc(o.v)}" ${String(o.v) === String(f.value) ? 'selected' : ''}>${esc(o.t)}</option>`).join('')}</select>`
        : `<input id="m_${f.key}" type="${f.type || 'text'}" value="${esc(f.value ?? '')}" ${f.step ? `step="${f.step}"` : ''} ${f.min != null ? `min="${f.min}"` : ''} />`
    }${f.hint ? `<span class="aide">${esc(f.hint)}</span>` : ''}</div>`).join('') + (opts.html || '');
    $('#modalOk').textContent = opts.okLabel || 'Enregistrer';
    $('#modalOk').classList.toggle('fort', !opts.lecture);
    $('#modalCancel').hidden = !!opts.lecture;
    dlg.classList.toggle('fiche', !!opts.fond);
    dlg.style.setProperty('--c', opts.fond ? couleur(opts.fond) : '');
    dlg.style.setProperty('--sur-c', opts.fond && classe(opts.fond).clair ? '#fff' : '#12243f');

    const pied = $('#modal footer');
    pied.querySelectorAll('[data-plus]').forEach((b) => b.remove());
    const plus = (opts.boutons || []).slice();
    if (opts.onDelete) plus.unshift(['Supprimer', () => { closeModal(); opts.onDelete(); }, 'danger']);
    for (const [txt, fn, cls] of plus.reverse()) {
      const b = document.createElement('button');
      b.className = 'btn ' + (cls || '');
      b.dataset.plus = '1';
      b.textContent = txt;
      b.onclick = fn;
      pied.prepend(b);
    }

    dlg.showModal();
    $('#modalBody').scrollTop = 0;
    opts.apres?.();
    if (opts.lecture) $('#modalOk').focus({ preventScroll: true });

    $('#modalOk').onclick = () => {
      const out = opts.lecture ? true : opts.collect ? opts.collect() : Object.fromEntries(fields.map((f) => {
        const v = $('#m_' + f.key).value;
        return [f.key, f.type === 'number' ? (v === '' ? null : Number(v)) : v];
      }));
      modalResolve = null;
      dlg.close();
      resolve(out);
    };
  });
}

function closeModal() {
  $('#modal').close();
  if (modalResolve) { const r = modalResolve; modalResolve = null; r(null); }
}

/* ---------------------------------------------------- édition d'un support */

const CLASS_FIELD = {
  key: 'classe', label: 'Classe d\'actifs', type: 'select',
  options: CLASS_ORDER.map((c) => ({ v: c, t: c }))
};

async function editLine(id) {
  const l = D.lignes.find((x) => x.id === id);
  if (!l) return;
  const res = await openModal(l.nom, [
    { key: 'nom', label: 'Nom du support', value: l.nom },
    { key: 'isin', label: 'Code ISIN', value: l.isin, hint: 'sert à retrouver le cours automatiquement' },
    { ...CLASS_FIELD, value: l.classe },
    { key: 'categorie', label: 'Catégorie', value: l.categorie || '' },
    { key: 'parts', label: 'Nombre de parts', type: 'number', step: 'any', value: l.parts },
    { key: 'vl', label: 'Valeur liquidative (€)', type: 'number', step: 'any', value: l.vl },
    { key: 'pru', label: 'Prix de revient / PRU (€)', type: 'number', step: 'any', value: l.pru ?? '', hint: 'laisser vide si inconnu' },
    { key: 'auto', label: 'Suivi du cours', type: 'select', value: l.auto ? '1' : '0',
      options: [{ v: '1', t: 'Automatique' }, { v: '0', t: 'Manuel' }] }
  ], {
    onDelete: async () => {
      D.lignes = D.lignes.filter((x) => x.id !== id);
      await save(); renderAll(); toast('Support supprimé.');
    }
  });
  if (!res) return;
  Object.assign(l, {
    nom: res.nom.trim(), isin: res.isin.trim().toUpperCase(),
    classe: res.classe, categorie: res.categorie.trim(),
    parts: res.parts ?? 0, vl: res.vl ?? 0,
    pru: res.pru === null || res.pru === '' ? null : res.pru,
    auto: res.auto === '1'
  });
  await save(); renderAll(); toast('Support mis à jour.');
}

async function addLine() {
  const res = await openModal('Nouveau support', [
    { key: 'nom', label: 'Nom du support', value: '' },
    { key: 'isin', label: 'Code ISIN', value: '' },
    { ...CLASS_FIELD, value: 'Allocation OPCVM' },
    { key: 'categorie', label: 'Catégorie', value: '' },
    { key: 'parts', label: 'Nombre de parts', type: 'number', step: 'any', value: 0 },
    { key: 'vl', label: 'Valeur liquidative (€)', type: 'number', step: 'any', value: 0 },
    { key: 'pru', label: 'Prix de revient / PRU (€)', type: 'number', step: 'any', value: '' },
    { key: 'auto', label: 'Suivi du cours', type: 'select', value: '1',
      options: [{ v: '1', t: 'Automatique' }, { v: '0', t: 'Manuel' }] }
  ]);
  if (!res || !res.nom.trim()) return;
  D.lignes.push({
    id: 'l' + Date.now().toString(36),
    nom: res.nom.trim(), isin: res.isin.trim().toUpperCase(),
    classe: res.classe, categorie: res.categorie.trim(),
    parts: res.parts ?? 0, vl: res.vl ?? 0,
    pru: res.pru === null || res.pru === '' ? null : res.pru,
    auto: res.auto === '1', source: 'manuel', vlDate: todayISO(), note: ''
  });
  await save(); renderAll(); toast('Support ajouté.');
}

/* ================================================================= INIT */

const TITRES = { dashboard: 'Patrimoine', supports: 'Supports', projection: 'Projection', reglages: 'Réglages' };
const memo = {
  lire: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  ecrire: (k, v) => { try { localStorage.setItem(k, v); } catch { /* stockage fermé */ } }
};

function setView(name) {
  if (!VIEWS.includes(name)) name = 'dashboard';
  vue = name;
  memo.ecrire('view', name);
  $$('.nav-item').forEach((b) => {
    const on = b.dataset.view === name;
    b.classList.toggle('active', on);
    if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  $$('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + name));
  $('#pageTitle').textContent = TITRES[name];
  montrerCiel();
  renderEcran();
}

/** Le ciel occupe le haut de l'accueil et de la projection du capital. */
function montrerCiel() {
  $('#cielFutur').hidden = sous.projection !== 'capital';
  document.body.classList.toggle('sur-ciel', vue === 'dashboard' || (vue === 'projection' && sous.projection === 'capital'));
  $('.main').scrollTop = 0;
}

function choisirSous(v, p) {
  const nav = document.querySelector(`.sous[data-sub="${v}"]`);
  if (!nav.querySelector(`button[data-p="${p}"]:not([hidden])`)) p = nav.querySelector('button').dataset.p;
  sous[v] = p;
  memo.ecrire('sous:' + v, p);
  nav.querySelectorAll('button').forEach((b) => {
    b.classList.toggle('on', b.dataset.p === p);
    b.setAttribute('aria-pressed', b.dataset.p === p);
  });
  $$(`[data-panel^="${v}:"]`).forEach((x) => x.classList.toggle('on', x.dataset.panel === `${v}:${p}`));
}

function poserDiscret(on) {
  discret = on;
  memo.ecrire('discret', on ? '1' : '');
  document.body.classList.toggle('discret', on);
  const b = $('#discretBtn');
  b.setAttribute('aria-pressed', on);
  b.title = on ? 'Afficher les montants' : 'Masquer les montants';
  b.setAttribute('aria-label', b.title);
}

/** Regroupe les rendus d'un curseur qu'on fait glisser : un par image, pas un par cran. */
const parImage = (fn) => { let a = 0; return () => { a ||= requestAnimationFrame(() => { a = 0; fn(); }); }; };

/** Une hypothèse a changé : la projection se redessine, les écrans liés plus tard. */
function hypothese() {
  for (const k in ECRANS) if (k !== ecran()) aFaire.add(k);
  ECRANS[ecran()]();
}

function bind() {
  $$('.nav-item').forEach((b) => { b.onclick = () => setView(b.dataset.view); });
  $$('.sous').forEach((nav) => {
    nav.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      choisirSous(nav.dataset.sub, b.dataset.p);
      montrerCiel();
      renderEcran();
    };
  });
  const main = $('.main');
  main.addEventListener('scroll', () => main.classList.toggle('defilee', main.scrollTop > 24), { passive: true });

  $('#discretBtn').onclick = () => { poserDiscret(!discret); renderAll(); };
  $('#rTheme').onchange = (e) => Theme.poser(e.target.value);
  $('#refreshBtn').onclick = refreshQuotes;

  const periode = () => $$('#histRange button').forEach((x) => x.classList.toggle('on', Number(x.dataset.r) === histRange));
  periode();
  $('#histRange').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    histRange = Number(b.dataset.r);
    memo.ecrire('periode', histRange);
    periode();
    renderDashboard();
  };

  $('#linesTable').onclick = (e) => {
    const th = e.target.closest('th.sortable');
    if (th) {
      if (sortKey === th.dataset.s) sortDir *= -1;
      else { sortKey = th.dataset.s; sortDir = th.dataset.s === 'nom' ? 1 : -1; }
      renderLignes();
      return;
    }
    const eb = e.target.closest('[data-edit]');
    if (eb) return editLine(eb.dataset.edit);
    const tr = e.target.closest('[data-fiche]');
    if (tr) ouvrirFiche(tr.dataset.fiche);
  };
  $('#linesTable').onkeydown = (e) => {
    const tr = e.target.closest('tr[data-fiche]');
    if (tr && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); ouvrirFiche(tr.dataset.fiche); }
  };
  for (const id of ['#cibleTable', '#mosaique']) {
    $(id).addEventListener('click', (e) => {
      const x = e.target.closest('[data-fiche]');
      if (x) ouvrirFiche(x.dataset.fiche);
    });
  }
  $('#addLineBtn').onclick = addLine;

  // sliders de projection
  const sliders = {
    sHorizon: 'horizonAnnees', sMensuel: 'versementMensuel', sCentral: 'scenarioCentral',
    sBas: 'scenarioBas', sHaut: 'scenarioHaut'
  };
  for (const [id, key] of Object.entries(sliders)) {
    const el = $('#' + id);
    const rendre = parImage(hypothese);
    el.oninput = () => { D.reglages[key] = Number(el.value); rendre(); };
    el.onchange = save;
  }

  $('#objMontant').oninput = () => { D.reglages.objectifMontant = Number($('#objMontant').value); hypothese(); };
  $('#objDate').onchange = () => { D.reglages.objectifDate = $('#objDate').value; hypothese(); save(); };
  $('#objMontant').onchange = save;

  // réglages
  const binds = {
    cNom: ['contrat', 'nom'], cAssureur: ['contrat', 'assureur'],
    cNumero: ['contrat', 'numero'], cOuverture: ['contrat', 'ouverture'],
    rMode: ['reglages', 'modeGestion'], rFraisEuro: ['reglages', 'fraisGestionEuro'],
    rFraisEntree: ['reglages', 'fraisEntreeVersement'], rFraisArb: ['reglages', 'fraisArbitrage'],
    rRendEuro: ['reglages', 'rendementFondsEuros'], rFoyer: ['reglages', 'foyer']
  };
  for (const [id, [grp, key]] of Object.entries(binds)) {
    $('#' + id).onchange = async (e) => {
      const v = e.target.type === 'number' ? Number(e.target.value) : e.target.value;
      D[grp][key] = v;
      if (grp === 'reglages') {
        D.reglages.aConfirmer = (D.reglages.aConfirmer || []).filter((k) => k !== key);
      }
      await save(); renderAll(); toast('Enregistré.');
    };
  }

  // le champ UC édite le tarif du mode de gestion actuellement sélectionné
  $('#rFraisUC').onchange = async (e) => {
    const key = D.reglages.modeGestion === 'mandat' ? 'fraisGestionUCMandat' : 'fraisGestionUCLibre';
    D.reglages[key] = Number(e.target.value);
    await save(); renderAll(); toast('Enregistré.');
  };
  $('#rDeces').onchange = async (e) => {
    D.reglages.garantieDeces = e.target.checked;
    await save(); renderAll(); toast('Enregistré.');
  };

  // prélèvement programmé : on régénère les échéances à chaque changement
  for (const [id, key, type] of [
    ['vpMontant', 'montant', 'n'], ['vpJour', 'jour', 'n'],
    ['vpDepuis', 'depuis', 's'], ['vpActif', 'actif', 'b']
  ]) {
    $('#' + id).onchange = async (e) => {
      const vp = D.reglages.versementProgramme;
      vp[key] = type === 'n' ? Number(e.target.value)
        : type === 'b' ? e.target.checked : e.target.value;
      if (!vp.actif) {
        for (const v of D.versements) if (v.auto) retirerVersement(D, v);
        D.versements = D.versements.filter((v) => !v.auto);
      }
      const n = genererVersementsProgrammes(D);
      D.reglages.versementMensuel = vp.actif ? vp.montant : 0;
      await save(); renderAll();
      toast(n ? `${n} prélèvement(s) ajouté(s).` : 'Enregistré.');
    };
  }

  $('#vpSaut').onchange = async (e) => {
    const mois = isoLocal(new Date()).slice(0, 7);
    sauterMois(D, mois, e.target.checked);
    await save(); renderAll();
    toast(e.target.checked ? `Pas de versement pour ${moisLong(mois)}.` : `Prélèvement de ${moisLong(mois)} rétabli.`);
  };

  // retraits : simulation seulement, rien n'est retiré
  $('#retMontant').oninput = () => { D.reglages.retraitMontant = Number($('#retMontant').value) || 0; renderRetraits(); };
  $('#retMontant').onchange = save;
  $('#retDate').onchange = () => { D.reglages.retraitDate = $('#retDate').value || null; renderRetraits(); save(); };

  for (const [id, key] of [['cmpEntree', 'entree'], ['cmpUC', 'gestionUC'], ['cmpEuro', 'gestionEuro']]) {
    $('#' + id).onchange = () => {
      (D.reglages.comparaison ||= {})[key] = Number($('#' + id).value) || 0;
      renderFraisEntree(); save();
    };
  }

  $('#reeqTout').onchange = (e) => { D.reglages.reeqTout = e.target.checked; renderReequilibrage(); save(); };
  $('#structEdit').onclick = editerStructure;

  $('#releveBtn').onclick = () => $('#releveFile').click();
  $('#releveFile').onchange = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (f) await importerReleve(f);
  };

  if (window.api.auto) {
    $('#autoActif').onchange = async (e) => {
      const r = await window.api.auto.activer(e.target.checked);
      if (r?.erreur) { toast(r.erreur, 4500); e.target.checked = !e.target.checked; }
      else toast(e.target.checked ? 'Actualisation automatique activée.' : 'Actualisation automatique coupée.');
      renderAutoPub();
    };
  }
  if (window.api.pub) {
    const envoyer = async () => {
      $('#pubBtn').disabled = true;
      $('#pubInfo').textContent = 'envoi en cours…';
      const r = await window.api.pub.publier(true);
      toast(r?.ok ? 'Envoyé. L\'iPhone sera à jour dans une minute.' : 'Envoi impossible : ' + (r?.erreur || 'erreur inconnue'), 4500);
      renderAutoPub();
    };
    $('#pubMdp').onchange = async (e) => {
      const mdp = e.target.value;
      if (!mdp) return;
      const r = await window.api.pub.motDePasse(mdp);
      if (r?.erreur) return toast(r.erreur, 4500);
      e.target.value = '';
      await renderAutoPub();
      envoyer();
    };
    $('#pubBtn').onclick = envoyer;
    $('#pubLien').onclick = async () => {
      const qr = await window.api.pub.qr();
      openModal('Installer sur l\'iPhone', [], {
        lecture: true, okLabel: 'Fermer',
        boutons: [['Copier le lien', async () => { await window.api.pub.copierLien(); toast('Lien copié. Il est secret : ne le partage pas.', 3600); }]],
        html: `<div class="qr"><svg viewBox="0 0 ${qr.n} ${qr.n}" shape-rendering="crispEdges" role="img" aria-label="QR code du lien secret"><path d="${qr.d}" fill="#000"/></svg></div>
          <p class="note">1. Vise ce code avec l'appareil photo de l'iPhone et ouvre le lien dans Safari.<br>2. Suis l'écran : icône aux trois traits à gauche de l'adresse, Partager, puis « Sur l'écran d'accueil ».<br>3. Ouvre Patrimoine et tape ton mot de passe, une seule fois.</p>
          <p class="note">Ce code contient la clé secrète. Ne le photographie pas pour l'envoyer.</p>`
      });
    };
    $('#pubRenouveler').onclick = async () => {
      const ok = await openModal('Changer le lien secret ?', [], { okLabel: 'Changer le lien', collect: () => true,
        html: '<p class="note">L\'ancien lien ne marchera plus. Il faudra réinstaller l\'app sur l\'iPhone avec le nouveau code. À faire si tu perds ton téléphone.</p>' });
      if (!ok) return;
      await window.api.pub.renouveler();
      envoyer();
    };
    window.api.pub.onEtat?.(() => { if (vue === 'reglages') renderAutoPub(); });
  }
  if (window.api.verrouiller) $('#verrouBtn').onclick = () => window.api.verrouiller();

  $('#addVersBtn').onclick = () => addMouvement('versement');
  $('#addRachatBtn').onclick = () => addMouvement('rachat');

  $('#mouvRows').onclick = async (e) => {
    const r = e.target.closest('[data-retablir]');
    if (r) {
      sauterMois(D, r.dataset.retablir, false);
      await save(); renderAll();
      toast(`Prélèvement de ${moisLong(r.dataset.retablir)} rétabli.`);
      return;
    }
    const b = e.target.closest('[data-delmouv]');
    if (!b) return;
    const [type, i] = b.dataset.delmouv.split(':');
    const liste = type === 'versement' ? D.versements : D.rachats;
    // un prélèvement auto supprimé reviendrait au lancement suivant : le mois passe en « sans versement »
    if (type === 'versement' && liste[Number(i)]?.auto) {
      const mois = liste[Number(i)].date.slice(0, 7);
      sauterMois(D, mois, true);
      await save(); renderAll();
      toast(`Pas de versement pour ${moisLong(mois)}.`);
      return;
    }
    if (type === 'versement') retirerVersement(D, liste[Number(i)] || {});
    else annulerRachat(D, liste[Number(i)] || {});
    liste.splice(Number(i), 1);
    await save(); renderAll(); toast('Mouvement supprimé.');
  };

  $('#addHistBtn').onclick = async () => {
    const res = await openModal('Ajouter un relevé', [
      { key: 'date', label: 'Date du relevé', type: 'date', value: todayISO() },
      { key: 'total', label: 'Valeur du portefeuille (€)', type: 'number', step: 'any', value: totalPortefeuille().toFixed(2) }
    ]);
    if (!res || res.total == null) return;
    D.historique = (D.historique || []).filter((h) => h.date !== res.date);
    D.historique.push({ date: res.date, total: res.total, source: 'releve' });
    D.historique.sort((a, b) => toTs(a.date) - toTs(b.date));
    await save(); renderAll(); toast('Relevé ajouté.');
  };

  $('#histRows').onclick = async (e) => {
    const b = e.target.closest('[data-delhist]');
    if (!b) return;
    D.historique = D.historique.filter((h) => h.date !== b.dataset.delhist);
    await save(); renderAll(); toast('Relevé supprimé.');
  };

  $('#revealBtn').onclick = () => window.api.reveal();
  $('#backupsBtn').onclick = () => window.api.revealBackups();
  $('#exportBtn').onclick = async () => {
    const p = await window.api.exportFile();
    if (p) toast('Exporté.');
  };
  $('#importBtn').onclick = async () => {
    try {
      const d = await window.api.importFile();
      if (d) { D = migrer(d); accrueFondsEuros(); await save(); renderAll(); toast('Données importées — l\'ancien fichier est dans les sauvegardes.'); }
    } catch (e) { toast('Import impossible : ' + e.message, 4000); }
  };
  $('#resetBtn').onclick = async () => {
    const ok = await openModal('Repartir de zéro ?', [
      { key: 'confirm', label: 'Tape REINIT pour confirmer', value: '',
        hint: 'Tes modifications, ton historique et tes mouvements seront perdus.' }
    ]);
    if (!ok || ok.confirm.trim().toUpperCase() !== 'REINIT') return;
    D = migrer(await window.api.reset());
    accrueFondsEuros(); await save();
    renderAll(); toast('Données d\'origine restaurées — l\'ancien fichier est dans les sauvegardes.');
  };

  const dlg = $('#modal');
  $('#modalCancel').onclick = closeModal;
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); closeModal(); });
  dlg.addEventListener('click', (e) => { if (e.target === dlg) closeModal(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && dlg.open && e.target.tagName === 'INPUT') { e.preventDefault(); $('#modalOk').click(); }
    if (dlg.open) return;
    if (e.key === 'r' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); refreshQuotes(); }
    // Ctrl+1..4 : navigation au clavier
    if ((e.ctrlKey || e.metaKey) && /^[1-4]$/.test(e.key)) {
      e.preventDefault();
      setView(VIEWS[Number(e.key) - 1]);
    }
  });
}

async function editerStructure() {
  const l = structureLigne() || D.lignes.find((x) => x.classe === 'Produits Structurés');
  if (!l) return;
  const st = Object.assign({}, STRUCTURE_DEFAUT, l.structure);
  const res = await openModal('Paramètres du produit structuré', [
    { key: 'sousJacent', label: 'Sous-jacent', value: st.sousJacent },
    { key: 'code', label: 'Code MSCI de l\'indice', value: st.code, hint: 'le nombre dans l\'adresse de sa page, sur msci.com' },
    { key: 'indiceExact', label: 'Cet indice', type: 'select', value: st.indiceExact ? '1' : '0',
      options: [{ v: '1', t: 'est celui du produit, décrément compris' }, { v: '0', t: 'est l\'indice de base, sans décrément' }] },
    { key: 'decrement', label: 'Décrément (points par an)', type: 'number', step: 'any', value: st.decrement },
    { key: 'dateInitiale', label: 'Date de constatation initiale', type: 'date', value: st.dateInitiale || '' },
    { key: 'niveauInitial', label: 'Niveau initial de l\'indice (points)', type: 'number', step: 'any', value: st.niveauInitial ?? '', hint: 'dans la brochure ou l\'avis d\'opéré' },
    { key: 'premiereConstatation', label: 'Première constatation de rappel', type: 'date', value: st.premiereConstatation || '' },
    { key: 'barriereDepart', label: 'Barrière de départ (%)', type: 'number', step: 'any', value: st.barriereDepart },
    { key: 'pas', label: 'Baisse de la barrière par an (points)', type: 'number', step: 'any', value: st.pas },
    { key: 'barriereMin', label: 'Barrière plancher (%)', type: 'number', step: 'any', value: st.barriereMin ?? '' },
    { key: 'barriereFinale', label: 'Barrière de gain à l\'échéance (%)', type: 'number', step: 'any', value: st.barriereFinale ?? '' },
    { key: 'gainAnnuel', label: 'Gain par année écoulée (%)', type: 'number', step: 'any', value: st.gainAnnuel ?? '' },
    { key: 'protection', label: 'Protection du capital à l\'échéance (% du niveau initial)', type: 'number', step: 'any', value: st.protection ?? '' },
    { key: 'echeance', label: 'Échéance maximale', type: 'date', value: st.echeance || '' }
  ]);
  if (!res) return;
  for (const k of Object.keys(res)) if (res[k] === '') res[k] = null;
  res.indiceExact = res.indiceExact === '1';
  res.variante = res.indiceExact ? 'DIV' : 'NETR';
  l.structure = Object.assign({}, st, res);
  await save(); renderAll(); toast('Paramètres enregistrés.');
}

async function addMouvement(type) {
  const fields = [
    { key: 'date', label: 'Date', type: 'date', value: todayISO() },
    { key: 'montant', label: 'Montant (€)', type: 'number', step: 'any', min: 0, value: '' },
    { key: 'libelle', label: 'Libellé', value: type === 'versement' ? 'Versement' : 'Rachat' }
  ];
  if (type === 'rachat') {
    const pen = bloques();
    fields.push({
      key: 'support', label: 'Sur quels supports', type: 'select', value: 'prorata',
      options: [{ v: 'prorata', t: pen.length ? 'Au prorata, hors supports bloqués' : 'Au prorata de tous les supports' }]
        .concat(D.lignes.filter((l) => valeurLigne(l) > 0).map((l) => ({ v: l.isin, t: l.nom }))),
      hint: 'les parts sont retirées des supports choisis, à la valeur du jour'
    });
  }
  const res = await openModal(type === 'versement' ? 'Nouveau versement' : 'Nouveau rachat', fields);
  if (!res || !res.montant) return;
  const target = type === 'versement' ? (D.versements ||= []) : (D.rachats ||= []);
  const mvt = { date: res.date, montant: Math.abs(res.montant), libelle: res.libelle };
  if (type === 'rachat') {
    mvt.support = res.support;
    if (mvt.montant > totalPortefeuille()) { toast('Montant supérieur à la valeur du contrat.', 3500); return; }
    executerRachat(D, mvt);
  }
  target.push(mvt);
  target.sort((a, b) => toTs(a.date) - toTs(b.date));
  await save(); renderAll();
  toast(type === 'rachat' && mvt.gain != null
    ? `Rachat noté : ${eur0(mvt.capital)} de capital, ${eur0(mvt.gain)} de gain.`
    : 'Enregistré.');
}

(async function init() {
  document.body.classList.toggle('web', !!window.api.web);
  poserDiscret(memo.lire('discret') === '1');
  const per = Number(memo.lire('periode') ?? 90);
  if ([0, 30, 90, 365].includes(per)) histRange = per;

  const brut = await window.api.load();
  const avant = JSON.stringify(brut);
  D = migrer(brut);
  dataDir = await window.api.dataDir();
  accrueFondsEuros();
  bind();
  for (const v of ['supports', 'projection']) choisirSous(v, memo.lire('sous:' + v) || sous[v]);
  touche();
  renderRail();
  const params = new URLSearchParams(location.search);
  setView(params.get('view') || (window.api.web ? 'dashboard' : memo.lire('view')) || 'dashboard');

  /* On n'enregistre que si le démarrage a vraiment changé quelque chose (une
     échéance tombée, une migration). Les intérêts du fonds euros se recalculent
     à chaque ouverture : ils ne justifient ni une écriture ni un envoi. */
  if (!window.api.web && sansInterets(JSON.stringify(D)) !== sansInterets(avant)) await save();

  // lancé par l'horloge du Mac (fenêtre cachée) : on actualise, puis on rend la main
  if (params.get('auto') === '1') {
    let msg = 'échec';
    try { msg = await refreshQuotes(); } finally { window.api.autoFini?.(msg); }
  }
  // l'app déjà ouverte reçoit l'actualisation programmée à la place d'une 2e instance
  window.api.onActualiser?.(async () => window.api.autoFini?.(await refreshQuotes()));
  // l'iPhone a reçu un nouvel envoi du Mac
  window.api.onDonnees?.((d) => {
    D = migrer(d);
    accrueFondsEuros();
    renderAll();
    toast('Nouveaux chiffres reçus.');
  });
})();

function sansInterets(json) {
  const d = JSON.parse(json);
  for (const l of d.lignes) if (l.type === 'fondsEuros' && l.auto) { delete l.parts; delete l.vl; delete l.vlDate; delete l.source; }
  return JSON.stringify(d);
}
