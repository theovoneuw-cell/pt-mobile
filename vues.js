'use strict';

/* Affichage. Un écran n'est calculé que lorsqu'on le regarde : renderAll()
   marque tout « à refaire », et seul l'écran ouvert est dessiné. */

let dataDir = '';
let sortKey = 'valeur';
let sortDir = -1;
let histRange = 90;

const CLASSES = {
  'Allocation OPCVM': { court: 'Fonds OPCVM', c: '--c-opcvm' },
  'Produits Structurés': { court: 'Produit structuré', c: '--c-struct' },
  'FCPR': { court: 'FCPR', c: '--c-fcpr' },
  'SCPI': { court: 'SCPI', c: '--c-scpi' },
  'Fonds en Euros': { court: 'Fonds en euros', c: '--c-euros', clair: true }
};
const classe = (k) => CLASSES[k] || { court: k || 'Autre', c: '--encre-3' };
const couleur = (k) => `var(${classe(k).c})`;
const signe = (n) => (n > 0 ? 'pos' : n < 0 ? 'neg' : '');

const VIEWS = ['dashboard', 'supports', 'projection', 'reglages'];
const ECRANS = {
  dashboard: () => renderDashboard(),
  'supports:lignes': () => renderLignes(),
  'supports:allocation': () => { renderCible(); renderReequilibrage(); },
  'supports:structure': () => renderStructure(),
  'projection:capital': () => renderProjection(),
  'projection:retraits': () => { renderRetraits(); renderFiscalite(); },
  'projection:frais': () => { renderCoutFrais(); renderFraisEntree(); },
  reglages: () => renderReglages()
};
let vue = 'dashboard';
const sous = { supports: 'lignes', projection: 'capital' };
const aFaire = new Set(Object.keys(ECRANS));
const ecran = () => (sous[vue] ? `${vue}:${sous[vue]}` : vue);

/** Les données ont changé : on redessine l'écran ouvert, les autres attendront leur tour. */
function renderAll() {
  touche();
  for (const k in ECRANS) aFaire.add(k);
  renderRail();
  renderEcran();
}
function renderEcran() {
  const k = ecran();
  if (aFaire.delete(k)) ECRANS[k]();
}

/* ------------------------------------------------------------ fragments */

const ligneR = (k, v, cls = '', plus = '') =>
  `<div class="row ${plus}"><span class="k">${k}</span><span class="v num ${cls}">${v}</span></div>`;
const moins = (n) => (n ? '−' + eur0(n) : eur0(0));
const taux = (n) => mn(nf2.format(n).replace(/,00$/, '').replace(/(,\d)0$/, '$1')) + NB + '%';
const carre = (c) => `<svg class="puce" width="11" height="11" aria-hidden="true"><rect width="11" height="11" rx="3" fill="${c}"/></svg>`;
const puce = (k) => carre(couleur(k));

/** Barre divergente : à droite si l'écart est positif, à gauche sinon. */
const barre = (v, max, coul) => {
  const w = Math.min(50, (Math.abs(v) / (max || 1)) * 50).toFixed(1);
  return `<span class="ecart"><i class="${v >= 0 ? 'plus' : 'moins'}" style="width:${w}%;background:${coul}"></i></span>`;
};

function mini(vals, coul, w = 78, h = 26) {
  if (vals.length < 3) return '';
  const lo = Math.min(...vals), hi = Math.max(...vals), e = hi - lo;
  if (!e) return '';
  const pts = vals.map((v, i) => `${((i / (vals.length - 1)) * w).toFixed(1)},${(h - 3 - ((v - lo) / e) * (h - 6)).toFixed(1)}`);
  return `<svg class="mini" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><path fill="${coul}" d="M0,${h}L${pts.join('L')}L${w},${h}Z"/></svg>`;
}

const ROUE = '<span class="ch"><i style="--n:0">' + [...'0123456789'].map((c) => `<b>${c}</b>`).join('') + '</i></span>';

/** Largeur de chaque chiffre, en em : un « 1 » est plus étroit qu'un « 0 ». */
let memoLargeurs = null;
function largeurs(el) {
  if (memoLargeurs) return memoLargeurs;
  const roue = el.querySelector('.ch > i');
  if (!roue) return [];
  const corps = parseFloat(getComputedStyle(el).fontSize);
  const L = [...roue.children].map((b) => b.getBoundingClientRect().width / corps);
  if (L[0] > 0 && document.fonts.check('800 20px Mona')) memoLargeurs = L;
  return L;
}

/** Grand montant dont chaque chiffre roule jusqu'à sa nouvelle position. */
function poserMontant(el, n, { vif = false, rond = false } = {}) {
  const txt = rond ? eur0(n) : eur(n);
  if (el.__txt === txt) return;
  el.__txt = txt;
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', txt);
  const [ent, cts] = txt.replace(NB + '€', '').split(',');
  const gabarit = ent.replace(/\d/g, '0');
  if (el.__forme !== gabarit) {
    el.__forme = gabarit;
    el.innerHTML = [...ent].map((c) => (/\d/.test(c) ? ROUE : c === '•' || c === '−' ? `<span class="cache">${c}</span>` : '<span class="mille"></span>')).join('')
      + '<span class="cents"></span>';
    void el.offsetWidth;          // la position de départ doit exister pour que le chiffre roule
  }
  const chiffres = ent.replace(/\D/g, '');
  const L = largeurs(el);
  el.querySelectorAll('.ch > i').forEach((r, i) => {
    r.style.transitionDuration = r.parentNode.style.transitionDuration = vif ? '90ms' : '';
    r.style.setProperty('--n', chiffres[i]);
    r.parentNode.style.width = L[chiffres[i]] + 'em';
  });
  el.lastChild.textContent = (cts ? ',' + cts : '') + NB + '€';
}

/* ------------------------------------------------------------- charpente */

function renderRail() {
  $('#brandSub').textContent = D.contrat.nom || '';
  $('#syncNote').textContent = `${D.lignes.length} supports, ${D.lignes.filter((l) => l.auto).length} suivis seuls`;
  const d = D.derniereMaj && new Date(D.derniereMaj);
  const q = d ? 'Cours du ' + d.toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Jamais actualisé';
  $('#lastSync').textContent = q;
  $('#majTel').textContent = q;
  const st = structureLigne();
  $('#subStruct').hidden = !st;
  if (!st && sous.supports === 'structure') choisirSous('supports', 'lignes');
}

/* --------------------------------------------------------------- accueil */

let premierPaysage = true;

function renderDashboard() {
  const total = totalPortefeuille(), verse = versementsNets(), ecart = total - verse;
  const ter = terrain(histRange), P = ter.points;

  // sous le grand chiffre : le dernier mouvement, puis l'écart avec l'argent versé
  const ind = indicePerf();
  const releves = new Set((D.historique || []).map((h) => h.date));
  const vrais = ind.filter((p) => releves.has(p.date));
  let jour = '';
  if (vrais.length >= 2) {
    const [a, b] = vrais.slice(-2);
    const veille = Math.round((toTs(b.date) - toTs(a.date)) / 864e5) === 1;
    jour = `<b>${signedEur(a.total * (b.idx / a.idx - 1))}</b> ${veille ? 'depuis la veille' : 'depuis le ' + dateFR(a.date).slice(0, 5)}`;
  }
  const delta = (e, v) => `<b>${signedEur(e)}</b> face au versé (${pct(v ? (e / v) * 100 : 0)})`;
  const repos = () => {
    poserMontant($('#heroValue'), total);
    $('#heroJour').innerHTML = jour;
    $('#heroDelta').innerHTML = delta(ecart, verse);
  };
  repos();

  if (P.length >= 2) {
    Paysage.contrat($('#paysage'), {
      points: P,
      couches: ter.noms.map((n) => ({ nom: classe(n).court, couleur: couleur(n), clair: classe(n).clair })),
      verseTxt: 'versé ' + eur0(verse),
      libelle: `Valeur du ${dateFR(P[0].date)} au ${dateFR(P[P.length - 1].date)} : de ${eur0(P[0].total)} à ${eur0(total)}, pour ${eur0(verse)} versés.`,
      surLecture: (i) => {
        if (i == null) return repos();
        const p = P[i];
        poserMontant($('#heroValue'), p.total, { vif: true });
        $('#heroJour').innerHTML = `<b>${new Date(p.t).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</b>`;
        $('#heroDelta').innerHTML = delta(p.total - p.verse, p.verse);
      },
      surAstre: () => toast(ecart >= 0
        ? 'Il fait beau : ton contrat vaut plus que ce que tu as versé.'
        : `Il se lève quand le contrat rattrape l'argent versé. Encore ${eur0(-ecart)}.`, 4200)
    }, premierPaysage);
    premierPaysage = false;
  }

  renderCompte(total, verse);
  renderMosaique(total);
  renderMarche();
  renderIndicateurs(ind);
  renderEcheances();
}

/** Versé − frais ± gains = valeur : le compte tombe juste, au centime. */
function renderCompte(total, verse) {
  const frais = verse - capitalInvesti(), pv = plusValueSupports();
  const entree = (D.versements || []).reduce((s, v) => s + ((Number(v.montant) || 0) - netInvesti(v)), 0);
  const seg = (v, c) => (v > 0 ? `<span style="flex:${v} 0 0;background:${c}"></span>` : '');
  const nb = (D.versements || []).length;
  $('#compte').innerHTML = `
    <div class="cascade" aria-hidden="true">
      ${seg(total - Math.max(0, pv), 'var(--encre)')}${seg(pv, 'var(--hausse)')}${seg(-pv, 'var(--baisse)')}${seg(frais, 'var(--filet-fort)')}
    </div>
    <div class="etapes">
      <div><b class="num">${eur(verse)}</b>Versé<small>en ${nb} versement${nb > 1 ? 's' : ''}</small></div>
      <div style="--c:var(--filet-fort)"><b class="num">${frais >= 0 ? '−' : '+'}${eur(Math.abs(frais))}</b>${frais >= 0 ? 'Frais prélevés' : 'Revenus ajoutés'}<small>dont ${eur0(entree)} à l'entrée</small></div>
      <div style="--c:var(${pv >= 0 ? '--hausse' : '--baisse'})"><b class="num">${signedEur(pv)}</b>${pv >= 0 ? 'Gains' : 'Pertes'} des supports<small>${D.lignes.filter((l) => l.pru != null).length} prix d'achat connus</small></div>
      <div style="--c:var(--encre)"><b class="num">${eur(total)}</b>Valeur<small>aujourd'hui</small></div>
    </div>`;
}

function renderMosaique(total) {
  const host = $('#mosaique');
  const dessiner = () => {
    const W = host.clientWidth, H = host.clientHeight;
    if (!W) return;
    host.__w = W;
    const groupes = allocation().filter((a) => a.valeur > 0).sort((a, b) => b.valeur - a.valeur);
    host.innerHTML = mosaique(groupes.map((g) => ({ v: g.valeur, k: g.classe })), W, H).map((g) => {
      const lignes = D.lignes.filter((l) => (l.classe || 'Autre') === g.i.k && valeurLigne(l) > 0)
        .sort((a, b) => valeurLigne(b) - valeurLigne(a));
      return mosaique(lignes.map((l) => ({ v: valeurLigne(l), l })), g.w, g.h).map((t) => {
        const l = t.i.l, w = t.w - 3, h = t.h - 3;
        const p = l.pru ? ((l.vl - l.pru) / l.pru) * 100 : null;
        const grand = w > 118 && h > 104, petit = W < 500 ? w < 170 : w < 100 || h < 70;
        const n = Math.max(1, Math.floor((h - (petit ? 16 : 22) - (grand && !petit ? 46 : petit ? 19 : 24)) / (petit ? 14.8 : 17.7)));
        const cadre = `left:${(g.x + t.x + 1.5).toFixed(1)}px;top:${(g.y + t.y + 1.5).toFixed(1)}px;width:${w.toFixed(1)}px;height:${h.toFixed(1)}px`;
        return `<button class="tuile${classe(l.classe).clair ? ' clair' : ''}${petit ? ' petite' : ''}" data-fiche="${esc(l.id)}" title="${esc(l.nom)}"
          style="${cadre};--c:${couleur(l.classe)};--l:${n};--t:${petit ? (w < 80 ? 14 : 16) : grand ? 22 : 17}px">
          <span class="n">${l.type === 'fondsEuros' ? 'Fonds en euros' : esc(nomCourt(l.nom))}</span>
          <span class="g">${p == null ? '' : pct(p, 1)}${(grand && !petit) || p == null ? `<small>${eur0(valeurLigne(l))}</small>` : ''}</span>
        </button>`;
      }).join('');
    }).join('');
  };
  dessiner();
  $('#mosaiqueNote').textContent = 'la surface suit la valeur, le chiffre le gain depuis l\'achat';
  host.__f = dessiner;
  if (!host.__ro) {
    host.__ro = new ResizeObserver(() => { if (host.clientWidth && host.clientWidth !== host.__w) host.__f(); });
    host.__ro.observe(host);
  }
}

/** Un nom tout en capitales se lit mal : on le repasse en casse normale. */
function nomCourt(nom) {
  if (nom !== nom.toUpperCase() || nom.length < 9) return nom;
  return nom.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
}

function renderMarche() {
  let ind = indicePerf();
  if (histRange > 0) {
    const cut = Date.now() - histRange * 864e5, f = ind.filter((p) => p.t >= cut);
    if (f.length >= 2) ind = f;
  }
  const host = $('#perfChart');
  if (ind.length < 2) { $('#marcheChiffres').innerHTML = ''; return Charts.vide(host, 'Il faut au moins deux relevés pour comparer.'); }
  const pts = ind.map((p) => ({ t: p.t, v: (p.idx / ind[0].idx - 1) * 100 }));
  const fin = pts[pts.length - 1].v;
  const code = Object.keys(MARCHES)[0];
  const m = marcheRebase(code, pts[0].t, pts[pts.length - 1].t);
  const finM = m && m[m.length - 1].v;
  $('#marcheChiffres').innerHTML = `<div class="duel">
    <div style="color:var(--marque)"><b>${pct(fin, 1)}</b>Tes supports</div>
    ${m ? `<div class="doux"><b>${pct(finM, 1)}</b>${MARCHES[code].nom}</div>` : ''}</div>`;
  Charts.draw(host, {
    height: 220,
    series: [{ name: 'Tes supports', color: 'var(--marque)', width: 3, points: pts }]
      .concat(m ? [{ name: MARCHES[code].nom, color: 'var(--encre-2)', width: 2, points: m }] : []),
    yFormat: (n) => pct(n, Number.isInteger(n) ? 0 : 1), xFormat: tsLabel,
    ariaLabel: `Performance hors versements : ${pct(fin, 1)}${m ? `, contre ${pct(finM, 1)} pour le ${MARCHES[code].nom}` : ''}.`,
    hoverFormat: (t, v) => `<b>${pct(v[0].p.v)}</b><span>${tsLabel(t)}</span>${v[1] ? `<span>${v[1].s.name} ${pct(v[1].p.v)}</span>` : ''}`
  });
}

function renderIndicateurs(ind) {
  const out = [];
  const add = (k, v, pied, aide, cls = '') => out.push(`<details class="ind"><summary><span class="k">${k}</span>
    <span class="v num ${cls}">${v}<span class="pied">${pied}</span></span></summary><p>${aide}</p></details>`);

  const r = dietz(false), rs = dietz(true);
  const t = anneesContrat() >= 1 ? tri() : null;
  if (r != null) {
    add('Rendement net', pct(r), t != null ? `soit ${pct(t)} par an` : `${pct(rs)} hors frais d'entrée`,
      'Gain rapporté à l\'argent versé, chaque versement comptant pour la durée où il a été investi (méthode de Dietz). Tous les frais sont dedans.', signe(r));
  }
  const p30 = perfSur(ind, 30), p7 = perfSur(ind, 7);
  if (p30) {
    add('Sur 30 jours', pct(p30.pct), p7 ? `${pct(p7.pct)} sur 7 jours` : `depuis le ${dateFR(p30.depuis)}`,
      'Ce que les supports ont fait entre deux relevés, une fois retiré l\'argent versé entre-temps.', signe(p30.pct));
  }
  const rq = risque(ind);
  const [vmin, vmax] = D.contrat.volatiliteCible || [];
  if (rq.vol != null) {
    add('Volatilité', taux(rq.vol), rq.repli < -0.1 ? `à ${pct(rq.repli)} du plus haut` : 'au plus haut',
      `Amplitude des variations, ramenée à l'année. ${vmax != null ? `Ton profil ${esc((D.contrat.profilInvestisseur || '').toLowerCase())} prévoit ${vmin} à ${vmax}${NB}%. ` : ''}Le plus haut date du ${dateFR(rq.picDate)}. Les SCPI et le produit structuré, sans cotation quotidienne, tirent ce chiffre vers le bas.`);
  }
  const pm = pointMort();
  add('Point mort', pm.atteint ? 'Dépassé' : pm.jamais ? 'Hors d\'atteinte' : pm.date.toLocaleDateString('fr-FR', { month: 'short', year: 'numeric' }),
    pm.atteint ? 'au-dessus du versé' : `il manque ${taux(pm.hausse)}`,
    `Date à laquelle la valeur dépasserait l'argent versé, avec le rendement central de la projection (${taux(D.reglages.scenarioCentral)} par an) et le versement actuel.`, pm.atteint ? 'pos' : '');
  const reste = 8 - anneesContrat();
  add('Fiscalité allégée', reste > 0 ? `dans ${dureeCourte(reste)}` : 'Acquise', reste > 0 ? 'le ' + dateFR(plusAns(D.contrat.ouverture, 8)) : 'depuis les 8 ans',
    'Après 8 ans, les gains retirés profitent d\'un abattement annuel et d\'un impôt plus bas.');
  $('#indicateurs').innerHTML = out.join('');
}

function renderEcheances() {
  const liste = echeances().slice(0, 5);
  $('#echeances').innerHTML = liste.length ? liste.map((x) => `<div class="ech">
      <div class="q">${dansCombien(x.date).replace(/^./, (c) => c.toUpperCase())}</div>
      <div class="d">${new Date(toTs(x.date)).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}</div>
      ${esc(x.titre)}<small>${esc(nomCourt(x.sous))}</small></div>`).join('')
    : '<div class="vide">Rien de prévu pour l\'instant.</div>';
}

/* -------------------------------------------------------------- supports */

function dateCours(l) {
  if (l.type === 'fondsEuros') return '<span title="Capital garanti, intérêts ajoutés chaque jour au taux du fonds">intérêts</span>';
  const vieux = !l.auto && (ageVL(l) ?? 0) > 120;
  return `<span class="${vieux ? 'vieux' : ''}" title="${l.auto ? 'Cours relevé seul' : 'Valeur saisie à la main'}">${l.vlDate ? tsLabel(toTs(l.vlDate)) : '—'}</span>`;
}

function renderLignes() {
  const total = totalPortefeuille() || 1;
  $('#supportsTitle').textContent = `${D.lignes.length} supports`;
  const rows = D.lignes.map((l) => {
    const valeur = valeurLigne(l), cout = coutLigne(l);
    return { l, valeur, poids: (valeur / total) * 100, perfPct: l.pru ? ((l.vl - l.pru) / l.pru) * 100 : null, perfEur: cout == null ? null : valeur - cout };
  });
  rows.sort((a, b) => {
    if (sortKey === 'nom') return a.l.nom.localeCompare(b.l.nom, 'fr') * sortDir;
    const x = a[sortKey], y = b[sortKey];
    return x == null ? 1 : y == null ? -1 : (x - y) * sortDir;
  });
  // la carotte de terrain : les mêmes couches que l'accueil, avec leur part
  const couches = allocation().filter((a) => a.valeur > 0).sort((a, b) => b.valeur - a.valeur);
  $('#carotte').innerHTML = `<div class="strates" aria-hidden="true">${couches.map((a) => `<span style="flex:${a.valeur} 0 0;background:${couleur(a.classe)}"></span>`).join('')}</div>
    <div class="strates-noms">${couches.map((a) => `<div>${puce(a.classe)}<span>${esc(classe(a.classe).court)}<small>${eur0(a.valeur)}</small></span><b>${nf0.format((a.valeur / total) * 100)}${NB}%</b></div>`).join('')}</div>`;
  const crayon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z"/></svg>';
  $('#linesBody').innerHTML = rows.map(({ l, valeur, poids, perfPct, perfEur }) => `<tr data-fiche="${esc(l.id)}" tabindex="0">
      <td><b title="${esc(l.nom)}">${puce(l.classe)}${esc(nomCourt(l.nom))}</b><small>${esc(l.categorie || l.classe)}</small></td>
      <td class="t1"><b>${eur(valeur)}</b></td>
      <td class="doux">${taux(poids)}</td>
      <td class="doux">${discret ? '••' : nf4.format(l.parts)}</td>
      <td>${nf2.format(l.vl)}</td>
      <td class="doux">${l.pru == null ? '—' : nf2.format(l.pru)}</td>
      <td class="t2 ${signe(perfPct)}">${perfPct == null ? '<span class="doux">—</span>' : `<b>${pct(perfPct)}</b><small>${signedEur(perfEur)}</small>`}</td>
      <td>${mini(l.type === 'fondsEuros' || !l.auto ? [] : historiqueVL(l.isin), couleur(l.classe)) || '<span class="doux">—</span>'}</td>
      <td class="doux">${dateCours(l)}</td>
      <td class="mac"><button class="btn nu" data-edit="${esc(l.id)}" aria-label="Modifier ${esc(l.nom)}">${crayon}</button></td>
    </tr>`).join('');
  $('#linesFoot').innerHTML = `<tr><td>Total</td><td class="t1">${eur(total)}</td><td colspan="8"></td></tr>`;
  $$('#linesTable th.sortable').forEach((th) =>
    th.setAttribute('aria-sort', th.dataset.s !== sortKey ? 'none' : sortDir < 0 ? 'descending' : 'ascending'));

  const manuels = D.lignes.filter((l) => !l.auto);
  const vieux = manuels.filter((l) => (ageVL(l) ?? 0) > 120);
  $('#supportsNote').hidden = !manuels.length;
  $('#supportsNote').innerHTML = `${manuels.map((l) => esc(nomCourt(l.nom))).join(', ')} : sans prix public, la valeur vient de ton dernier relevé.
    ${vieux.length ? `<b>À revoir, plus de 4 mois :</b> ${vieux.map((l) => esc(nomCourt(l.nom))).join(', ')}.` : ''}`;
}

function renderCible() {
  const total = totalPortefeuille() || 1;
  const lignes = D.lignes.filter((l) => l.cible != null);
  $('#blocCible').hidden = !lignes.length;
  if (!lignes.length) return;
  const rows = lignes.map((l) => { const reel = (valeurLigne(l) / total) * 100; return { l, reel, ecart: reel - l.cible }; })
    .sort((a, b) => b.l.cible - a.l.cible || b.reel - a.reel);
  const max = Math.max(...rows.map((r) => Math.abs(r.ecart)), 0.5);
  $('#cibleBody').innerHTML = rows.map(({ l, reel, ecart }) => `<tr data-fiche="${esc(l.id)}">
      <td><b title="${esc(l.nom)}">${puce(l.classe)}${esc(nomCourt(l.nom))}</b><small class="tel">cible ${taux(l.cible)}</small></td>
      <td class="doux">${taux(l.cible)}</td>
      <td class="t1"><b>${taux(reel)}</b></td>
      <td class="t2 doux">${ecart >= 0 ? '+' : ''}${mn(nf2.format(ecart))} pt</td>
      <td>${barre(ecart, max, couleur(l.classe))}</td>
      <td class="doux">${l.volatilite != null ? taux(l.volatilite) : '—'}</td>
      <td class="doux">${l.srri != null ? l.srri + '/7' : '—'}</td></tr>`).join('');

  const c = D.contrat, [vmin, vmax] = c.volatiliteCible || [];
  $('#cibleNote').textContent = `signée le ${dateFR(c.signature || c.ouverture)}`;
  const derive = rows.reduce((s, r) => s + Math.abs(r.ecart), 0) / 2;
  const b = bloques();
  $('#cibleAlerte').innerHTML = `Dérive depuis la souscription : <b>${nf2.format(derive)} points</b>, due aux performances${(D.arbitrages || []).length ? ' et aux arbitrages notés' : ''}.
    ${c.volatiliteSouscription != null && vmax != null ? `Volatilité mesurée à la souscription : <b>${taux(c.volatiliteSouscription)}</b>, pour ${vmin} à ${vmax}${NB}% conseillés sur ton profil ${esc((c.profilInvestisseur || '').toLowerCase())}. L'allocation est classée ${esc((c.profilAllocation || '').toLowerCase())} : tu as signé une attestation qui le reconnaît.` : ''}
    ${b.length ? `Sortie bloquée jusqu'au ${dateFR(b[0].jusquA)} : ${b.map((x) => esc(nomCourt(x.nom))).join(', ')}.` : ''}`;
}

function renderReequilibrage() {
  const card = $('#cardReeq');
  card.hidden = !D.lignes.some((l) => l.cible != null);
  if (card.hidden) return;
  $('#reeqTout').checked = !!D.reglages.reeqTout;
  const plan = planReequilibrage(!!D.reglages.reeqTout);
  if (!plan) { $('#reeqVente').innerHTML = $('#reeqAchat').innerHTML = $('#reeqNote').innerHTML = ''; return; }
  const liste = (t, s, vide) => (t.length
    ? t.map((m) => `<div class="row">${puce(m.l.classe)}<span class="coupe">${esc(nomCourt(m.l.nom))}</span><span class="v num">${s}${eur0(Math.abs(m.delta))}</span></div>`).join('')
    : `<div class="row doux">${vide}</div>`);
  $('#reeqVente').innerHTML = liste(plan.ventes, '−', 'Rien à vendre.');
  $('#reeqAchat').innerHTML = liste(plan.achats, '+', 'Rien à acheter.');
  const cout = plan.volume * (D.reglages.fraisArbitrage || 0) / 100;
  const rc = repartitionCorrective();
  $('#reeqNote').innerHTML = `La dérive passerait de <b>${nf2.format(plan.avant)}</b> à <b>${nf2.format(plan.apres)} points</b> en arbitrant ${eur0(plan.volume)}${cout ? `, pour ${eur0(cout)} de frais` : ', sans frais'}.
    ${plan.fixes.length ? `Laissés tels quels : ${plan.fixes.map((l) => esc(nomCourt(l.nom))).join(', ')}.` : ''}
    ${rc ? `<br>Sans rien vendre : demande à ton conseiller d'orienter le prélèvement vers ${rc.parts.slice(0, 4).map((x) => `${esc(nomCourt(x.l.nom))} (${nf0.format(x.pct)}${NB}%)`).join(', ')}${rc.mois ? `. L'écart serait comblé en ${rc.mois} mois environ` : ''}.` : ''}`;
}

/* ----------------------------------------------------- produit structuré */

function renderStructure() {
  const l = structureLigne();
  if (!l) return;
  const st = Object.assign({}, STRUCTURE_DEFAUT, l.structure);
  $('#structTitre').textContent = nomCourt(l.nom);
  const now = Date.now();
  const traj = trajectoireStructure(st);
  const x = traj ? traj.serie[traj.serie.length - 1].x : null;
  const bNow = barriereA(st, now);
  const b = bNow ?? barriereA(st, toTs(st.premiereConstatation || todayISO()));

  $('#structRows').innerHTML =
    ligneR(`Indice, face au départ${traj?.niveau ? `<small>${nf2.format(traj.niveau)} points, contre ${nf2.format(traj.initial)}</small>` : ''}`, x == null ? '—' : taux(x * 100), x == null ? '' : x >= 1 ? 'pos' : 'neg')
    + ligneR(bNow != null ? 'Barrière aujourd\'hui' : `Première barrière<small>${st.premiereConstatation ? 'le ' + dateFR(st.premiereConstatation) : 'date à renseigner'}</small>`, b != null ? taux(b) : '—')
    + (x != null && b != null ? ligneR('Écart à la barrière', pct(x * 100 - b, 1).replace('%', 'pt'), signe(x * 100 - b)) : '')
    + '<div id="structEstime"></div>'
    + ligneR('Chances de toucher le gain<small id="chancesSous">d\'ici l\'échéance</small>', '<span id="chances">…</span>')
    + '<div id="chancesPerte"></div>'
    + ligneR('Barrière, évolution', `${taux(st.barriereDepart)}${st.pas ? `, −${nf2.format(st.pas).replace(',00', '')} pt/an` : ''}${st.barriereMin != null ? `<small>plancher ${taux(st.barriereMin)}</small>` : ''}`)
    + ligneR('Gain si remboursé', st.gainAnnuel ? `${taux(st.gainAnnuel)} par an` : 'à renseigner')
    + ligneR('À l\'échéance' + (st.barriereFinale != null ? `<small>gain au-dessus de ${taux(st.barriereFinale)}</small>` : ''), st.protection != null ? `capital rendu<small>si l'indice finit à ${taux(st.protection)} ou plus</small>` : 'à renseigner')
    + ligneR('Échéance maximale', st.echeance ? dateFR(st.echeance) : '—')
    + `<div class="row"><span class="k">Sous-jacent</span><span class="v long">${esc(st.sousJacent || '—')}</span></div>`;

  const host = $('#structChart');
  if (traj && traj.serie.length >= 2) {
    Charts.draw(host, {
      height: 320,
      series: [{ name: 'Indice', color: 'var(--c-struct)', width: 3, point: true, endLabel: nf0.format(x * 100) + NB + '%',
        points: traj.serie.map((p) => ({ t: p.t, v: p.x * 100 })) }],
      refLines: [{ v: 100, label: b === 100 ? 'départ et barrière' : 'départ' }].concat(b != null && b !== 100 ? [{ v: b, label: 'barrière' }] : []),
      yFormat: (n) => nf0.format(n) + NB + '%', xFormat: tsLabel,
      ariaLabel: `Indice à ${taux(x * 100)} de son niveau de départ.`,
      hoverFormat: (t, v) => `<b>${taux(v[0].p.v)}</b><span>${tsLabel(t)}</span>`
    });
  } else {
    Charts.vide(host, st.dateInitiale && now < toTs(st.dateInitiale) ? `La constatation initiale a lieu le ${dateFR(st.dateInitiale)}.`
      : 'Les niveaux de l\'indice arriveront à la prochaine actualisation, sur le Mac.');
  }

  $('#structNote').innerHTML = `${traj?.estime ? '<b>Niveau initial inconnu.</b> L\'indice du produit est reconstitué depuis l\'indice de base, avec un décrément de 5 % par an. Renseigne le niveau de ta brochure pour un calcul exact. ' : ''}<span id="structSim"></span>`;

  // 4 000 trajectoires simulées : après l'affichage, pour ne jamais le retarder
  if (x == null || !st.echeance) { $('#chances').textContent = '—'; return; }
  setTimeout(() => {
    const ch = chancesRappel(st, x, traj.dec);
    $('#chances').textContent = nf0.format((1 - ch.jamais) * 100) + NB + '%';
    const an = new Date(toTs(st.premiereConstatation || todayISO())).getFullYear() + 1;
    const p2 = ch.cumul.find((c) => c.annee >= an);
    if (p2) $('#chancesSous').textContent = `dont ${nf0.format(p2.p * 100)}${NB}% d'ici fin ${p2.annee}`;
    if (ch.perte != null) $('#chancesPerte').innerHTML = ligneR('Risque de perte à l\'échéance', nf0.format(ch.perte * 100) + NB + '%', 'neg');
    const est = estimerStructure(st, x, traj.dec);
    if (est != null) {
      const v = (l.parts || 0) * 10 * est;
      $('#structEstime').innerHTML = ligneR(`Valeur estimée<small>dernier relevé : ${eur0(valeurLigne(l))}</small>`, `≈ ${eur0(v)}<small>${nf0.format(est)}${NB}% du nominal</small>`);
    }
    $('#structSim').textContent = `${est != null ? 'Aucun prix public n\'existe pour ce produit : la valeur estimée est un calcul de l\'app, à quelques points près. Elle n\'entre pas dans ton total, qui garde la valeur du dernier relevé. ' : ''}Chances tirées de 4${NB}000 trajectoires simulées, avec la volatilité de l'indice (${nf0.format(ch.sigma * 100)}${NB}% par an) : un ordre de grandeur.`;
  }, 30);
}

/* ------------------------------------------------------------ projection */

/** Points d'une projection, allégés : 160 suffisent à l'écran. */
function serieProj(v0, mois, t, frais, mensuel) {
  const pas = Math.max(1, Math.floor(mois / 160)), t0 = Date.now();
  return projeter(v0, mois, t, frais, mensuel).filter((x, i) => i % pas === 0 || x.m === mois)
    .map((x) => ({ t: t0 + x.m * 30.44 * 864e5, v: x.v, m: x.m }));
}

function renderProjection() {
  const p = readProjInputs();
  const v0 = totalPortefeuille(), mois = Math.round(p.horizon * 12);
  for (const [id, v] of [['sHorizon', p.horizon], ['sMensuel', p.mensuel], ['sCentral', p.central], ['sBas', p.bas], ['sHaut', p.haut]]) {
    if (document.activeElement !== $('#' + id)) $('#' + id).value = v;
  }
  const ans = p.horizon + (p.horizon > 1 ? ' ans' : ' an');
  $('#vHorizon').textContent = ans;
  $('#vMensuel').textContent = p.mensuel ? eur0(p.mensuel) : 'aucun';
  $('#vCentral').textContent = taux(p.central);
  $('#vBas').textContent = taux(p.bas);
  $('#vHaut').textContent = taux(p.haut);
  $('#vFrais').textContent = taux(p.frais) + ' par an';
  $('#vFraisEntree').textContent = taux(p.fraisEntree);

  const S = [['Favorable', p.haut, '--c-fcpr'], ['Central', p.central, '--c-opcvm'], ['Prudent', p.bas, '--c-scpi']]
    .map(([nom, t, c]) => ({ nom, taux: t, couleur: `var(${c})`, points: serieProj(v0, mois, t, p.frais, p.mensuelNet) }));
  const verse0 = versementsNets(), verseFin = verse0 + p.mensuel * mois;
  const fin = (s) => s.points[s.points.length - 1].v;
  const cen = S[1];
  const verse = { nom: 'Argent versé', couleur: 'var(--c-euros)', clair: true, points: cen.points.map((x) => ({ t: x.t, v: verse0 + p.mensuel * x.m })) };

  const repos = () => {
    $('#projTitre').textContent = `Dans ${ans}`;
    poserMontant($('#projValeur'), fin(cen), { rond: true });
    $('#projHeadNote').innerHTML = `scénario central, entre <b>${eur0(fin(S[2]))}</b> et <b>${eur0(fin(S[0]))}</b>`;
  };
  repos();
  // les plus hautes au fond : chaque courbe reste visible
  Paysage.futur($('#projChart'), {
    series: S.concat(verse).sort((a, b) => fin(b) - fin(a)),
    xFormat: tsLabelYear, valeurLue: (i) => cen.points[i].v,
    libelle: `Projection sur ${ans} : ${eur0(fin(cen))} au scénario central, entre ${eur0(fin(S[2]))} et ${eur0(fin(S[0]))}.`,
    surLecture: (i) => {
      if (i == null) return repos();
      const x = cen.points[i];
      $('#projTitre').textContent = new Date(x.t).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }).replace(/^./, (c) => c.toUpperCase());
      poserMontant($('#projValeur'), x.v, { vif: true, rond: true });
      $('#projHeadNote').innerHTML = `<b>${eur0(verse.points[i].v)}</b> versés, entre <b>${eur0(S[2].points[i].v)}</b> et <b>${eur0(S[0].points[i].v)}</b>`;
    }
  });

  $('#scenarios').innerHTML = S.slice().reverse().map((s) => `<tr class="${s === cen ? 'central' : ''}">
    <td>${carre(s.couleur)}${s.nom}</td><td>${taux(s.taux)}</td><td>${eur0(fin(s))}</td>
    <td class="${signe(fin(s) - verseFin)}">${fin(s) >= verseFin ? '+' : ''}${eur0(fin(s) - verseFin)}</td></tr>`).join('')
    + `<tr><td>${carre('var(--c-euros)')}Versé</td><td></td><td>${eur0(verseFin)}</td><td></td></tr>`;
  renderObjectif(v0, p);
}

function renderObjectif(v0, p) {
  const cible = Number(D.reglages.objectifMontant) || 0;
  const date = D.reglages.objectifDate || plusAns(todayISO(), 10);
  if (document.activeElement !== $('#objMontant')) $('#objMontant').value = cible || '';
  $('#objDate').value = date;
  const mois = Math.max(1, Math.round((toTs(date) - Date.now()) / (30.44 * 864e5)));
  const atteint = projeter(v0, mois, p.central, p.frais, p.mensuelNet)[mois].v;
  if (!(cible > 0)) {
    $('#objRows').innerHTML = `<div class="vide">Fixe un montant : tu sauras si tu y arrives, et sinon combien verser. Au rythme actuel, tu aurais <b>${eur0(atteint)}</b> à cette date.</div>`;
    return;
  }
  const mReq = mensuelRequis(v0, mois, p.central, p.frais, cible) / (1 - p.fraisEntree / 100);
  const tReq = tauxRequis(v0, mois, p.frais, p.mensuelNet, cible);
  const hit = projeter(v0, 720, p.central, p.frais, p.mensuelNet).find((x) => x.v >= cible);
  let quandAtteint = 'jamais à ce rythme';
  if (hit) { const d = new Date(); d.setMonth(d.getMonth() + hit.m); quandAtteint = d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }); }
  $('#objRows').innerHTML =
    ligneR('À cette date', `${eur0(atteint)} <small>${nf0.format((atteint / cible) * 100)}${NB}%</small>`)
    + ligneR(atteint >= cible ? 'Marge' : 'Il manquerait', eur0(Math.abs(atteint - cible)), atteint >= cible ? 'pos' : 'neg')
    + ligneR('Versement nécessaire', mReq <= 0 ? 'aucun, déjà acquis' : eur0(mReq) + ' par mois')
    + ligneR('Ou rendement nécessaire', tReq === 'acquis' ? 'aucun, déjà acquis' : tReq == null ? 'hors d\'atteinte' : taux(tReq) + ' par an')
    + ligneR('Atteint au rythme actuel', quandAtteint);
}

function renderRetraits() {
  const r = D.reglages;
  if (r.retraitMontant == null) r.retraitMontant = 2000;
  const date = r.retraitDate || todayISO(), m = Number(r.retraitMontant) || 0;
  if (document.activeElement !== $('#retMontant')) $('#retMontant').value = r.retraitMontant || '';
  $('#retDate').value = date;
  const s = simulerRetrait(m, date), pen = bloques(date);
  $('#retraitNote').textContent = !m ? '' : toTs(date) > Date.now() + 864e5 ? 'valeur projetée, scénario central' : 'aux valeurs du jour';
  $('#retRows').innerHTML = !m
    ? `<div class="vide">Indique un montant pour voir l'impôt et ce que tu reçois. Le contrat vaudrait <b>${eur0(s.v)}</b> à cette date.</div>`
    : ligneR('Valeur du contrat', eur0(s.v))
      + ligneR(`Dont gain imposable<small>${taux(s.partGain * 100)} de chaque euro retiré</small>`, eur0(s.gain))
      + (s.apres8 ? ligneR('Abattement disponible cette année', eur0(s.abatDispo)) : '')
      + ligneR(`Impôt sur le revenu (${taux(s.tauxIR * 100)})`, moins(s.ir))
      + ligneR(`Prélèvements sociaux (17,2${NB}%)`, moins(s.ps))
      + ligneR('Tu reçois', eur0(s.net), '', 'total')
      + (s.maxSansIR != null ? ligneR('Maximum sans impôt cette année', eur0(s.maxSansIR), 'pos') : '')
      + (pen.length ? `<p class="note">Retrait pris hors ${pen.map((b) => esc(nomCourt(b.nom))).join(', ')} : en sortir avant le ${dateFR(pen[0].jusquA)} coûterait ${taux(pen[0].taux)} du montant.</p>` : '');

  const plan = planRetraits(10), L = plan.lignes;
  $('#planNote').textContent = `dès le ${dateFR(plan.a8)}, scénario central`;
  if (!L.length || !L[0].r) {
    $('#planRows').innerHTML = '<div class="vide">Pas de gain à retirer dans ce scénario.</div>';
    $('#planConseil').innerHTML = '';
    return;
  }
  $('#planRows').innerHTML = `<table><thead><tr><th>Année</th><th>Retrait</th><th>Dont gain</th><th>Prélèv. sociaux</th></tr></thead>
    <tbody>${L.map((x) => `<tr><td>${x.annee}</td><td><b>${eur0(x.r)}</b></td><td class="doux">${eur0(x.gain)}</td><td class="doux">−${eur0(x.ps)}</td></tr>`).join('')}</tbody></table>`;
  const dernier = L[L.length - 1];
  $('#planConseil').innerHTML = `Chaque année, tu retires juste de quoi consommer l'abattement. Tu sors <b>${eur0(plan.totalSorti)}</b> en ${L.length} an${L.length > 1 ? 's' : ''} sans impôt sur le revenu${dernier.r >= dernier.v - 1 ? ', et le contrat est vide' : ''}. En une seule fois, l'impôt serait d'environ <b>${eur0(plan.irEnUneFois)}</b>.
    ${D.reglages.fraisEntreeVersement ? `Retirer pour reverser ne vaut pas le coup : tu repaierais ${taux(D.reglages.fraisEntreeVersement)} d'entrée.` : ''}`;
}

function renderFiscalite() {
  const p = readProjInputs(), mois = Math.round(p.horizon * 12), v0 = totalPortefeuille();
  const v = projeter(v0, mois, p.central, p.frais, p.mensuelNet)[mois].v;
  const date = plusAns(todayISO(), p.horizon);
  const f = fiscaliteRachatTotal(v, date, primesNettes() + p.mensuel * mois), pen = penalitesSortie(date, v / (v0 || 1));
  $('#fiscDateNote').textContent = `en ${date.slice(0, 4)}, scénario central`;
  $('#fiscRows').innerHTML = ligneR('Valeur du contrat', eur0(v))
    + ligneR('Dont gain imposable', eur0(Math.max(0, f.gain)))
    + (f.abattementUtilise ? ligneR('Abattement appliqué', eur0(f.abattementUtilise)) : '')
    + ligneR('Impôt sur le revenu', moins(f.ir))
    + ligneR(`Prélèvements sociaux (17,2${NB}%)`, moins(f.ps))
    + (pen.total ? ligneR(`Pénalités de sortie<small>${pen.details.map((x) => esc(nomCourt(x.nom))).join(', ')}</small>`, moins(pen.total)) : '')
    + ligneR('Net pour toi', eur0(f.net - pen.total), '', 'total');
  const a8 = dateFR(plusAns(D.contrat.ouverture, 8));
  $('#fiscNote').innerHTML = f.apres8
    ? `Le contrat aura plus de 8 ans (le ${a8}) : abattement annuel de ${D.reglages.foyer === 'couple' ? '9 200' : '4 600'}${NB}€, puis impôt à 7,5${NB}%. Les prélèvements sociaux restent dus sur tout le gain.`
    : `Le contrat aura moins de 8 ans (ils tombent le <b>${a8}</b>) : le gain est taxé à 30${NB}%. Attendre cet anniversaire change nettement le net.`;
}

function renderCoutFrais() {
  const p = readProjInputs(), v0 = totalPortefeuille(), mois = Math.round(p.horizon * 12);
  const c = coutDesFrais(v0, mois, p.central, p.frais, p.mensuel, p.fraisEntree);
  const verse = versementsNets() + p.mensuel * mois;
  $('#fraisHorizonNote').textContent = `sur ${p.horizon} ans, scénario central`;
  $('#fraisRows').innerHTML = ligneR(`Sur les versements (${taux(p.fraisEntree)})`, moins(c.entree))
    + ligneR(`Gestion (${taux(p.frais)} par an)`, moins(c.gestion))
    + ligneR('Intérêts que ces sommes n\'ont pas produits', moins(c.manqueAGagner - c.preleve))
    + ligneR('Manque à gagner', moins(c.manqueAGagner), '', 'total');
  Charts.draw($('#fraisChart'), {
    height: 230, zeroBased: true,
    series: [
      { name: 'Sans frais', color: 'var(--encre-2)', width: 2, endLabel: 'sans frais', points: serieProj(v0, mois, p.central, 0, p.mensuel) },
      { name: 'Ton contrat', color: 'var(--marque)', width: 3, endLabel: 'ton contrat', points: serieProj(v0, mois, p.central, p.frais, p.mensuelNet) }
    ],
    yFormat: eurAxis, xFormat: tsLabelYear,
    ariaLabel: `Avec et sans frais sur ${p.horizon} ans : écart final de ${eur0(c.manqueAGagner)}.`,
    hoverFormat: (t, v) => `<b>${eur0(v[1].p.v)}</b><span>${tsLabelYear(t)}, sans frais ${eur0(v[0].p.v)}</span>`
  });
  $('#fraisConseil').innerHTML = `Soit <b>${nf0.format(verse ? (c.manqueAGagner / verse) * 100 : 0)}${NB}%</b> de tout ce que tu auras versé. Arbitrages ${D.reglages.fraisArbitrage ? `à ${taux(D.reglages.fraisArbitrage)}` : 'gratuits'}, pas de frais de sortie. Les frais internes des fonds sont déjà déduits de leur cours.`;
}

function renderFraisEntree() {
  const p = readProjInputs(), r = D.reglages;
  const cmp = (r.comparaison ||= { entree: 0, gestionUC: 0.5, gestionEuro: 0.5 });
  const v0 = totalPortefeuille(), mois = Math.round(p.horizon * 12);
  const deja = (D.versements || []).reduce((s, v) => s + ((Number(v.montant) || 0) - netInvesti(v)), 0);
  const parMois = p.mensuel * p.fraisEntree / 100;
  const fin = (g, e) => projeter(v0, mois, p.central, g, p.mensuel * (1 - e / 100))[mois].v;
  const actuel = fin(p.frais, p.fraisEntree);
  $('#entreeRows').innerHTML = ligneR('Déjà payés', '−' + eur(deja))
    + ligneR(`Sur chaque versement de ${eur0(p.mensuel)}`, '−' + eur(parMois))
    + ligneR(`D'ici ${p.horizon} ans`, moins(parMois * mois))
    + [2, 1, 0].filter((x) => x < p.fraisEntree).map((x) => ligneR(`Si tu négocies ${x}${NB}%`, '+' + eur0(fin(p.frais, x) - actuel), 'pos')).join('');
  for (const [id, k] of [['cmpEntree', 'entree'], ['cmpUC', 'gestionUC'], ['cmpEuro', 'gestionEuro']]) $('#' + id).value = cmp[k];
  const pe = partFondsEuros(), g = cmp.gestionUC * (1 - pe) + cmp.gestionEuro * pe, ligne = fin(g, cmp.entree);
  $('#cmpRows').innerHTML = ligneR(`Ton contrat dans ${p.horizon} ans`, eur0(actuel))
    + ligneR('Contrat en ligne', eur0(ligne))
    + ligneR('Écart', (actuel > ligne ? '+' : '') + eur0(actuel - ligne), signe(actuel - ligne), 'total');
  $('#entreeConseil').innerHTML = `Changer de contrat obligerait à tout racheter${bloques().length ? ' (impôt, pénalités sur les supports bloqués)' : ' (impôt sur les gains)'} et à repartir de zéro pour les 8 ans. Plus réaliste : négocier les frais d'entrée du prélèvement, ou placer les nouveaux versements ailleurs.`;
}

/* -------------------------------------------------------------- réglages */

const quand = (iso) => new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

async function renderAutoPub() {
  if (window.api.auto) {
    const a = await window.api.auto.etat();
    $('#autoActif').checked = !!a.actif;
    $('#autoInfo').textContent = a.dernier ? `Dernière fois le ${quand(a.dernier.date)} : ${a.dernier.message}` : '';
  }
  if (window.api.pub) {
    const p = await window.api.pub.etat();
    $('#pubMdp').placeholder = p.mdp ? 'enregistré, laisser vide pour le garder' : '12 caractères au moins';
    for (const id of ['#pubLien', '#pubBtn', '#pubRenouveler']) $(id).disabled = !p.pret;
    $('#pubMdpNote').hidden = !p.mdpCourt;
    $('#pubInfo').innerHTML = p.configure === false ? 'envoi non configuré' : !p.mdp ? 'choisis d\'abord un mot de passe'
      : !p.dernier ? 'jamais' : p.dernier.ok ? quand(p.dernier.date)
        : `<span class="neg">échec le ${quand(p.dernier.date)}</span><br>${esc(p.dernier.erreur)}`;
  }
}

function renderReglages() {
  $('#rTheme').value = Theme.choix;
  if (window.api.web) {
    $('#telPublie').textContent = window.api.publieLe?.() ? quand(window.api.publieLe()) : '—';
    $('#telCours').textContent = D.derniereMaj ? quand(D.derniereMaj) : '—';
    return;
  }
  renderAutoPub();
  const r = D.reglages, vp = r.versementProgramme;
  const val = {
    cNom: D.contrat.nom, cAssureur: D.contrat.assureur, cNumero: D.contrat.numero, cOuverture: D.contrat.ouverture,
    rMode: r.modeGestion, rFraisUC: fraisUC(), rFraisEuro: r.fraisGestionEuro, rFraisEntree: r.fraisEntreeVersement, rFraisArb: r.fraisArbitrage,
    rRendEuro: r.rendementFondsEuros, rFoyer: r.foyer, vpMontant: vp.montant, vpJour: vp.jour, vpDepuis: vp.depuis
  };
  for (const k in val) $('#' + k).value = val[k] ?? '';
  $('#rMode').options[0].textContent = `Mandat d'arbitrage, ${taux(r.fraisGestionUCMandat)}`;
  $('#rMode').options[1].textContent = `Gestion libre, ${taux(r.fraisGestionUCLibre)}`;
  $('#rDeces').checked = !!r.garantieDeces;
  $('#aConfirmer').hidden = !(r.aConfirmer || []).length;
  const pe = partFondsEuros() * 100;
  $('#fraisEffectif').textContent = taux(fraisGestionEffectif()) + ' par an';
  $('#fraisNote').innerHTML = `Moyenne pondérée : <b>${taux(pe)}</b> en fonds euros, <b>${taux(100 - pe)}</b> en unités de compte.`;
  $('#dataPath').textContent = dataDir + '/portefeuille.json';

  $('#vpActif').checked = !!vp.actif;
  const nb = (D.versements || []).filter((v) => v.auto).length;
  $('#vpInfo').textContent = vp.actif ? `${nb} déjà passé${nb > 1 ? 's' : ''}` : '';
  // la case porte sur l'échéance du mois en cours, qu'elle soit passée ou à venir
  const auj = new Date(), mois = isoLocal(auj).slice(0, 7);
  const ech = isoLocal(dateJourDuMois(auj.getFullYear(), auj.getMonth(), vp.jour));
  const saute = vp.sauts.includes(mois), possible = !!(vp.actif && vp.montant && vp.depuis && ech >= vp.depuis);
  $('#vpSaut').checked = saute;
  $('#vpSaut').disabled = !possible && !saute;
  $('#vpSautInfo').textContent = saute ? `rien en ${moisLong(mois)}` : possible ? `${eur0(vp.montant)} le ${dateFR(ech).slice(0, 5)}` : '';

  const mouv = (D.versements || []).map((x, i) => ({ ...x, type: 'versement', i }))
    .concat((D.rachats || []).map((x, i) => ({ ...x, type: 'rachat', i })))
    .concat(vp.sauts.map((m) => { const [a, n] = m.split('-').map(Number); return { type: 'saut', mois: m, date: isoLocal(dateJourDuMois(a, n - 1, vp.jour)) }; }))
    .sort((a, b) => toTs(b.date) - toTs(a.date));
  const croix = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  $('#mouvRows').innerHTML = mouv.map((m) => (m.type === 'saut'
    ? `<div class="row"><span class="num">${dateFR(m.date)}</span><span class="coupe doux pousse">Pas de versement</span><button class="btn nu" data-retablir="${m.mois}">Rétablir</button></div>`
    : `<div class="row"><span class="num">${dateFR(m.date)}</span><span class="coupe doux pousse">${esc(m.libelle || (m.type === 'versement' ? 'Versement' : 'Rachat'))}${m.gain != null ? `, dont ${eur0(m.gain)} de gain` : ''}</span>
      <span class="v num">${m.type === 'versement' ? '+' : '−'}${eur(m.montant)}</span><button class="btn nu" data-delmouv="${m.type}:${m.i}" aria-label="Supprimer">${croix}</button></div>`)).join('')
    || '<div class="vide">Aucun mouvement.</div>';
  $('#histRows').innerHTML = (D.historique || []).slice().sort((a, b) => toTs(b.date) - toTs(a.date)).map((h) => `<div class="row">
      <span class="num">${dateFR(h.date)}</span><span class="doux pousse">${h.source === 'releve' ? 'relevé' : ''}</span>
      <span class="v num">${eur(h.total)}</span><button class="btn nu" data-delhist="${h.date}" aria-label="Supprimer">${croix}</button></div>`).join('')
    || '<div class="vide">Un point s\'ajoute à chaque actualisation des cours.</div>';
}

/* ----------------------------------------------------- fiche d'un support */

function ouvrirFiche(id) {
  const l = D.lignes.find((x) => x.id === id);
  if (!l) return;
  const val = valeurLigne(l), p = l.pru ? ((l.vl - l.pru) / l.pru) * 100 : null;
  const rep = (D.reglages.versementProgramme?.actif && D.reglages.versementProgramme.repartition || []).find((r) => r.isin === l.isin);
  const bloque = bloques().find((b) => b.isin === l.isin);
  const html = `<div class="fiche-tete">
      <div class="petit">${esc([l.categorie || l.classe, l.isin].filter(Boolean).join(', '))}</div>
      <div class="fiche-val num">${eur(val)}</div>
      <div>${p != null ? `<b>${pct(p)}</b>, soit ${signedEur(val - coutLigne(l))} depuis l'achat` : esc(l.classe)}</div>
      <div class="graphe" id="ficheChart"></div>
    </div>
    <div class="fiche-corps">
      ${ligneR(`Cours${l.vlDate ? `<small>au ${dateFR(l.vlDate)}</small>` : ''}`, nf2.format(l.vl) + NB + '€')}
      ${l.pru != null ? ligneR('Prix de revient', nf2.format(l.pru) + NB + '€') : ''}
      ${ligneR('Parts', discret ? '••' : nf4.format(l.parts))}
      ${ligneR(`Poids dans le contrat${l.cible != null ? `<small>cible ${taux(l.cible)}</small>` : ''}`, taux((val / (totalPortefeuille() || 1)) * 100))}
      ${rep ? ligneR('Part du prélèvement mensuel', taux(rep.pct)) : ''}
      ${l.volatilite != null ? ligneR('Volatilité', taux(l.volatilite)) : ''}
      ${l.srri != null ? ligneR('Risque', `${l.srri} sur 7`) : ''}
      ${bloque ? ligneR(`Pénalité de sortie<small>jusqu'au ${dateFR(bloque.jusquA)}</small>`, taux(bloque.taux), 'neg') : ''}
      ${ligneR('Suivi', l.type === 'fondsEuros' ? 'intérêts calculés' : l.auto ? 'automatique' : 'à la main')}
      ${l.note ? `<p class="note">${esc(l.note)}</p>` : ''}
    </div>`;
  openModal(nomCourt(l.nom), [], {
    html, lecture: true, okLabel: 'Fermer', fond: l.classe,
    boutons: [
      !window.api.web && ['Modifier', () => { closeModal(); editLine(l.id); }],
      /^https:\/\/www\.boursorama\.com\//.test(l.url || '') && ['Boursorama', () => window.api.openExternal(l.url)]
    ].filter(Boolean),
    apres: () => dessinerFiche(l)
  });
}

function dessinerFiche(l) {
  const host = $('#ficheChart');
  const pts = l.type === 'fondsEuros' ? [] : (D.historique || []).filter((h) => typeof h.vls?.[l.isin] === 'number')
    .map((h) => ({ t: toTs(h.date), v: h.vls[l.isin] })).sort((a, b) => a.t - b.t);
  const auj = toTs(todayISO());
  if (pts.length && pts[pts.length - 1].t < auj && l.vl) pts.push({ t: auj, v: Number(l.vl) });
  if (pts.length < 2 || pts.every((p) => p.v === pts[0].v)) { host.remove(); return; }
  Charts.draw(host, {
    height: 180,
    series: [{ name: 'Cours', color: 'var(--encre)', width: 3, points: pts }],
    refLines: l.pru != null ? [{ v: l.pru, label: 'prix de revient' }] : [],
    yFormat: (n) => nf2.format(n).replace(/,00$/, ''), xFormat: tsLabel,
    ariaLabel: `Cours de ${l.nom}, de ${nf2.format(pts[0].v)} à ${nf2.format(pts[pts.length - 1].v)} €.`,
    hoverFormat: (t, v) => `<b>${nf2.format(v[0].p.v)}${NB}€</b><span>${tsLabel(t)}</span>${l.pru ? `<span>${pct((v[0].p.v / l.pru - 1) * 100)} depuis l'achat</span>` : ''}`
  });
}
