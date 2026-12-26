'use strict';

/* =========================================================================
   Patrimoine — calculs. Aucun affichage ici : ce fichier se teste seul
   (voir tests/), et les deux versions, Mac et iPhone, s'en servent tel quel.
   ========================================================================= */

let D = null;               // données du portefeuille
const CLASS_ORDER = ['Produits Structurés', 'Allocation OPCVM', 'FCPR', 'SCPI', 'Fonds en Euros'];

/* ------------------------------------------------------------- formatage */

const nf2 = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nf0 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
const nf4 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 4 });

/* Vrai signe moins typographique (U+2212), jamais le trait d'union du clavier :
   il a la chasse d'un chiffre, donc les colonnes restent alignées. */
const mn = (s) => String(s).replace(/-/g, '−');

/* Espace insécable avant € et % : la valeur et son unité ne doivent jamais se
   retrouver sur deux lignes différentes. */
const NB = ' ';

/* Mode discret : le montant n'est jamais écrit dans la page, il n'est donc ni
   lisible, ni copiable, ni visible dans une capture. */
let discret = false;
const CACHE_MONTANT = '••••' + NB + '€';
const eur = (n) => discret ? CACHE_MONTANT : mn(nf2.format(n || 0)) + NB + '€';
const eur0 = (n) => discret ? CACHE_MONTANT : mn(nf0.format(n || 0)) + NB + '€';
const signedEur = (n) => discret ? CACHE_MONTANT : (n > 0 ? '+' : '') + mn(nf2.format(n || 0)) + NB + '€';

function pct(n, d = 2) {
  const s = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d })
    .format(n || 0);
  return (n > 0 ? '+' : '') + mn(s) + NB + '%';
}

/** Montants courts pour les axes : 13,1 k€ */
function eurAxis(n) {
  if (discret) return '••';
  const a = Math.abs(n);
  if (a >= 1e6) return mn(nf4.format(n / 1e6).replace(/,?0+$/, '')) + NB + 'M€';
  if (a >= 1000) return mn(new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(n / 1000)) + NB + 'k€';
  return mn(nf0.format(n)) + NB + '€';
}

const dateFR = (iso) => {
  if (!iso) return '—';
  const [y, m, d] = String(iso).slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
};
// date locale : toISOString() seul donnerait la veille entre minuit et 2 h
const todayISO = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
};
// une même date est relue des centaines de fois par affichage : on garde la conversion
const memoTs = new Map();
const toTs = (iso) => {
  const k = String(iso).slice(0, 10);
  let t = memoTs.get(k);
  if (t === undefined) memoTs.set(k, t = new Date(k + 'T12:00:00').getTime());
  return t;
};

const fmtJour = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: '2-digit' });
const tsLabel = (ts) => fmtJour.format(ts);
function tsLabelYear(ts) {
  return String(new Date(ts).getFullYear());
}

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ------------------------------------------------------------- calculs */

const valeurLigne = (l) => (Number(l.parts) || 0) * (Number(l.vl) || 0);
const coutLigne = (l) => (l.pru == null ? null : (Number(l.parts) || 0) * Number(l.pru));

function totalPortefeuille() {
  return D.lignes.reduce((s, l) => s + valeurLigne(l), 0);
}
function versementsNets() {
  const v = (D.versements || []).reduce((s, x) => s + (Number(x.montant) || 0), 0);
  const r = (D.rachats || []).reduce((s, x) => s + (Number(x.montant) || 0), 0);
  return v - r;
}
/**
 * Primes encore « dans » le contrat, au sens fiscal : chaque rachat rembourse
 * une part de capital et une part de gain, au prorata de la valeur au jour du
 * retrait. Seule la part de capital vient en déduction des primes.
 */
function primesNettes() {
  const v = (D.versements || []).reduce((s, x) => s + (Number(x.montant) || 0), 0);
  const r = (D.rachats || []).reduce((s, x) => s + (x.capital ?? (Number(x.montant) || 0)), 0);
  return v - r;
}
/** +/- value latente des seules lignes qui affichent un prix de revient. */
function plusValueSupports() {
  return D.lignes
    .filter((l) => l.pru != null)
    .reduce((s, l) => s + (valeurLigne(l) - coutLigne(l)), 0);
}
/** Somme réellement investie dans les parts (PRU quand connu, valeur sinon). */
function capitalInvesti() {
  return D.lignes.reduce((s, l) => s + (l.pru != null ? coutLigne(l) : valeurLigne(l)), 0);
}
function anneesContrat(atISO) {
  const a = toTs(D.contrat.ouverture);
  const b = atISO ? toTs(atISO) : Date.now();
  return (b - a) / (365.2425 * 864e5);
}

function allocation() {
  const map = new Map();
  for (const l of D.lignes) {
    const k = l.classe || 'Autre';
    map.set(k, (map.get(k) || 0) + valeurLigne(l));
  }
  const total = totalPortefeuille() || 1;
  return CLASS_ORDER.filter((k) => map.has(k))
    .concat(Array.from(map.keys()).filter((k) => !CLASS_ORDER.includes(k)))
    .map((k) => ({
      classe: k,
      valeur: map.get(k),
      part: (map.get(k) / total) * 100
    }));
}

/* ------------------------------------------------------------------ frais */

/* Valeurs de départ neutres, pour un fichier sans grille tarifaire. La vraie
   grille du contrat vit dans les données et se règle dans Réglages : ce fichier
   est public, il ne doit rien dire du contrat. */
const DEFAUTS_FRAIS = {
  modeGestion: 'libre',
  fraisGestionUCLibre: 1,
  fraisGestionUCMandat: 1.5,
  fraisGestionEuro: 0.8,
  garantieDeces: false,
  fraisEntreeVersement: 3,
  fraisArbitrage: 0,
  fraisSortie: 0
};

const SCHEMA = 3;

/**
 * Prélèvement automatique : valeurs neutres. Le vrai (montant, jour, ventilation
 * par ISIN) vit dans les données. Le contrat interdit les versements programmés
 * sur les SCPI et les FCPR : ils ne figurent jamais dans `repartition`.
 */
const DEFAUT_PROGRAMME = { montant: 0, jour: 1, actif: false, depuis: null, repartition: [] };

/** Met à jour un fichier de données plus ancien vers le schéma courant. */
function migrer(d) {
  d.versements ||= [];
  d.rachats ||= [];
  d.historique ||= [];
  const r = (d.reglages ||= {});

  if ((d.version || 1) < 2) {
    // La v1 tournait sur des frais fictifs, faute de grille tarifaire.
    // On les remplace tous par les tarifs réels du contrat.
    Object.assign(r, DEFAUTS_FRAIS);
    delete r.fraisGestionUC;
    delete r.fraisGestionEuroPlaceholder;
    d.version = 2;
  }
  for (const [k, v] of Object.entries(DEFAUTS_FRAIS)) if (r[k] === undefined) r[k] = v;
  r.versementProgramme = Object.assign({}, DEFAUT_PROGRAMME, r.versementProgramme || {});
  r.versementProgramme.sauts ||= [];
  // la projection part par défaut du prélèvement réellement en place
  if (r.versementMensuel === undefined || (d.version === 2 && !r.versementMensuel)) {
    r.versementMensuel = r.versementProgramme.actif ? r.versementProgramme.montant : 0;
  }
  r.aConfirmer = ['rendementFondsEuros'];

  // le fonds euros passe en suivi automatique : ses intérêts sont calculables
  const fe = d.lignes.find((l) => l.type === 'fondsEuros');
  if (fe && (d.version || 1) < 3) {
    fe.auto = true;
    fe.baseMontant ??= round6((fe.parts || 0) * (fe.vl || 1));
    fe.baseDate ??= fe.vlDate || todayISO();
    d.version = 3;
  }

  genererVersementsProgrammes(d);
  return d;
}

/** Date du `jour` du mois, ramenée au dernier jour si le mois est plus court. */
function dateJourDuMois(annee, mois, jour) {
  const dernier = new Date(annee, mois + 1, 0).getDate();
  return new Date(annee, mois, Math.min(jour, dernier), 12);
}

/**
 * Inscrit les prélèvements automatiques échus qui manquent encore.
 * Ils portent `auto: true` : régénérables et supprimables sans casser la saisie manuelle.
 */
function genererVersementsProgrammes(d) {
  const vp = d.reglages.versementProgramme;
  if (!vp?.actif || !vp.montant || !vp.depuis) return 0;

  // un seul prélèvement par mois : changer le jour ne doit pas inscrire une
  // deuxième échéance pour les mois déjà prélevés
  const deja = new Set(d.versements.filter((v) => v.auto).map((v) => v.date.slice(0, 7)));
  const sauts = new Set(vp.sauts || []);
  const debut = new Date(vp.depuis + 'T12:00:00');
  const fin = new Date();
  let cur = dateJourDuMois(debut.getFullYear(), debut.getMonth(), vp.jour);
  if (cur < debut) cur = dateJourDuMois(debut.getFullYear(), debut.getMonth() + 1, vp.jour);

  let n = 0;
  while (cur <= fin) {
    const iso = cur.toISOString().slice(0, 10);
    const mois = iso.slice(0, 7);
    if (!deja.has(mois) && !sauts.has(mois)) {
      d.versements.push({
        date: iso, montant: vp.montant, libelle: 'Prélèvement programmé', auto: true
      });
      n++;
    }
    cur = dateJourDuMois(cur.getFullYear(), cur.getMonth() + 1, vp.jour);
  }
  if (n) d.versements.sort((a, b) => toTs(a.date) - toTs(b.date));
  // rattrape aussi les échéances déjà inscrites mais jamais converties en parts
  for (const v of d.versements) if (v.auto) investirVersement(d, v);
  return n;
}

/**
 * Marque un mois (AAAA-MM) sans versement, ou le rétablit. Si l'échéance est
 * déjà inscrite, ses parts sont retirées ; au rétablissement, elle est recréée.
 */
function sauterMois(d, mois, sauter) {
  const vp = d.reglages.versementProgramme;
  const sauts = new Set(vp.sauts || []);
  if (sauter) {
    sauts.add(mois);
    const duMois = (v) => v.auto && v.date.startsWith(mois);
    for (const v of d.versements) if (duMois(v)) retirerVersement(d, v);
    d.versements = d.versements.filter((v) => !duMois(v));
  } else {
    sauts.delete(mois);
  }
  vp.sauts = [...sauts].sort();
  return genererVersementsProgrammes(d);
}

/** « novembre 2026 », à partir de AAAA-MM. */
function moisLong(mois) {
  return new Date(mois + '-15T12:00:00').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
}

/**
 * Convertit un prélèvement programmé en parts. Sans cela l'argent est compté
 * comme sorti du compte sans jamais entrer dans le portefeuille : la valeur est
 * sous-estimée d'autant et l'écart part gonfler la ligne « frais ».
 *
 * Les frais d'entrée sont retirés avant investissement, les parts achetées à la
 * VL du jour de l'échéance (celle de l'historique si on l'a, la VL courante
 * sinon) et le PRU repasse en moyenne pondérée. Le détail est gardé dans
 * `v.applique`, ce qui rend l'opération idempotente et réversible.
 */
function investirVersement(d, v) {
  const rep = d.reglages.versementProgramme?.repartition;
  if (v.applique || !rep?.length) return false;

  const net = (Number(v.montant) || 0) * (1 - (d.reglages.fraisEntreeVersement || 0) / 100);
  const vlsDuJour = (d.historique.find((h) => h.date === v.date) || {}).vls || {};
  const detail = [];

  for (const part of rep) {
    const l = d.lignes.find((x) => x.isin === part.isin);
    if (!l) continue;
    const vl = Number(vlsDuJour[part.isin]) || Number(l.vl);
    if (!vl) continue;
    const montant = net * (part.pct / 100);
    const parts = montant / vl;
    const avant = Number(l.parts) || 0;
    // pas d'arrondi ici : sur une ligne à 3 000 € la part, arrondir au millionième
    // de part suffit à décaler le PRU d'un demi-centime au retrait.
    if (l.pru != null) l.pru = (avant * l.pru + montant) / (avant + parts);
    l.parts = avant + parts;
    detail.push({ isin: part.isin, parts, montant, vl });
  }
  if (!detail.length) return false;
  // Les points d'historique à partir de l'échéance ont été relevés sans ces
  // parts : sans ce rattrapage la courbe finit sous la valeur du bandeau.
  decalerHistorique(d, v.date, detail, +1);
  v.applique = detail;
  return true;
}

/** Ajoute (sens +1) ou retire (sens −1) la valeur de `detail` aux points d'historique
 *  postérieurs à `date`, chacun valorisé aux VL qu'il a lui-même enregistrées. */
function decalerHistorique(d, date, detail, sens) {
  for (const h of d.historique || []) {
    if (h.date < date) continue;
    let delta = 0;
    for (const a of detail) delta += a.parts * (Number(h.vls?.[a.isin]) || a.vl);
    h.total += sens * delta;
  }
}

/** Défait exactement ce qu'`investirVersement` a posé. */
function retirerVersement(d, v) {
  if (v.applique) decalerHistorique(d, v.date, v.applique, -1);
  for (const a of v.applique || []) {
    const l = d.lignes.find((x) => x.isin === a.isin);
    if (!l) continue;
    const restant = (Number(l.parts) || 0) - a.parts;
    if (l.pru != null && restant > 1e-9) {
      l.pru = (l.parts * l.pru - a.montant) / restant;
    }
    l.parts = Math.max(0, restant);
  }
  delete v.applique;
}

/**
 * Retire réellement les parts d'un rachat. `r.support` : un ISIN, ou
 * 'prorata' pour répartir sur toutes les lignes sauf celles dont la sortie
 * est pénalisée (FCPR bloqués). Le PRU ne bouge pas : vendre ne change pas
 * le prix d'achat de ce qui reste. Détail gardé dans `r.applique`, comme
 * pour un versement, donc réversible.
 */
function executerRachat(d, r) {
  if (r.applique) return false;
  const vlsDuJour = (d.historique.find((h) => h.date === r.date) || {}).vls || {};
  const vl = (l) => Number(vlsDuJour[l.isin]) || Number(l.vl) || 0;
  const t = toTs(r.date);
  const libres = d.lignes.filter((l) =>
    !(l.sortieAnticipee && t < toTs(l.sortieAnticipee.jusquA)));
  const cibles = r.support && r.support !== 'prorata'
    ? d.lignes.filter((l) => l.isin === r.support)
    : libres;
  const val = (l) => (Number(l.parts) || 0) * vl(l);
  const base = cibles.reduce((s, l) => s + val(l), 0);
  if (!base) return false;

  // part de capital et de gain, figée au jour du rachat (fiscalité)
  const totalAvant = d.lignes.reduce((s, l) => s + val(l), 0);
  const primes = (d.versements || []).reduce((s, x) => s + (Number(x.montant) || 0), 0)
    - (d.rachats || []).filter((x) => x !== r).reduce((s, x) => s + (x.capital ?? (Number(x.montant) || 0)), 0);
  const partGain = totalAvant > 0 ? Math.max(0, (totalAvant - primes) / totalAvant) : 0;
  r.gain = r.montant * partGain;
  r.capital = r.montant - r.gain;

  const montant = Math.min(Number(r.montant) || 0, base);
  const detail = [];
  for (const l of cibles) {
    const v = vl(l);
    if (!v) continue;
    const m = montant * (val(l) / base);
    const parts = Math.min(Number(l.parts) || 0, m / v);
    if (parts <= 0) continue;
    const avant = Number(l.parts) || 0;
    l.parts = avant - parts;
    // le fonds euros est recalculé depuis sa base : c'est elle qu'on réduit
    if (l.type === 'fondsEuros' && l.baseMontant != null && avant > 0) {
      l.baseMontant = round6(l.baseMontant * (l.parts / avant));
    }
    detail.push({ isin: l.isin, parts, montant: parts * v, vl: v, fe: l.type === 'fondsEuros' ? avant : undefined });
  }
  decalerHistorique(d, r.date, detail, -1);
  r.applique = detail;
  return true;
}

/** Remet les parts d'un rachat, à l'identique. */
function annulerRachat(d, r) {
  if (!r.applique) return;
  decalerHistorique(d, r.date, r.applique, +1);
  for (const a of r.applique) {
    const l = d.lignes.find((x) => x.isin === a.isin);
    if (!l) continue;
    const avant = Number(l.parts) || 0;
    l.parts = avant + a.parts;
    if (l.type === 'fondsEuros' && l.baseMontant != null && avant > 0) {
      l.baseMontant = round6(l.baseMontant * (l.parts / avant));
    }
  }
  delete r.applique;
}

const round6 = (n) => Math.round(n * 1e6) / 1e6;

/**
 * Le fonds en euros n'a pas de cotation : sa valeur liquidative vaut 1,00 € par
 * construction et le capital ne bouge que lorsque les intérêts sont crédités
 * (une fois par an). Plutôt que de le laisser figé, on capitalise au jour le
 * jour au taux paramétré, à partir du dernier montant certifié par le relevé.
 * Calcul idempotent : il repart toujours de `baseMontant` / `baseDate`.
 */
function accrueFondsEuros() {
  let n = 0;
  for (const l of D.lignes) {
    if (l.type !== 'fondsEuros' || !l.auto) continue;
    if (l.baseMontant == null) l.baseMontant = round6(valeurLigne(l));
    if (!l.baseDate) l.baseDate = l.vlDate || todayISO();

    const jours = Math.max(0, (Date.now() - toTs(l.baseDate)) / 864e5);
    const taux = (Number(D.reglages.rendementFondsEuros) || 0) / 100;
    l.vl = 1;
    l.parts = round6(l.baseMontant * Math.pow(1 + taux, jours / 365.25));
    l.source = 'intérêts estimés';
    l.vlDate = todayISO();
    n++;
  }
  return n;
}

/** Nom court du distributeur : « SIGLE — Nom complet » → la partie après le tiret. */
function distributeur() {
  const d = String(D.contrat?.distributeur || '');
  return (d.split(' — ')[1] || d).trim();
}

/** Supports dont la sortie est pénalisée ou l'arbitrage bloqué à la date donnée. */
function bloques(atISO) {
  const t = toTs(atISO || todayISO());
  return D.lignes
    .filter((l) => l.sortieAnticipee && t < toTs(l.sortieAnticipee.jusquA))
    .map((l) => ({ nom: l.nom, isin: l.isin, taux: l.sortieAnticipee.taux, jusquA: l.sortieAnticipee.jusquA }));
}

/** Part du portefeuille placée en fonds euros (0 à 1). */
function partFondsEuros() {
  const t = totalPortefeuille();
  if (!t) return 0;
  return D.lignes
    .filter((l) => l.classe === 'Fonds en Euros')
    .reduce((s, l) => s + valeurLigne(l), 0) / t;
}

/** Frais de gestion UC selon le mode de gestion retenu. */
function fraisUC() {
  const r = D.reglages;
  return r.modeGestion === 'mandat' ? r.fraisGestionUCMandat : r.fraisGestionUCLibre;
}

/** Taux de gestion annuel effectif, pondéré par l'allocation réelle. */
function fraisGestionEffectif() {
  const pe = partFondsEuros();
  return fraisUC() * (1 - pe)
    + D.reglages.fraisGestionEuro * pe
    + (D.reglages.garantieDeces ? 0.14 : 0);
}

/**
 * Décompose le coût des frais sur l'horizon.
 * `manqueAGagner` = écart avec un contrat identique sans aucun frais : il inclut
 * les intérêts que les sommes prélevées n'ont pas pu produire.
 */
function coutDesFrais(v0, mois, taux, fraisPct, mensuelBrut, fraisEntreePct) {
  const mensuelNet = mensuelBrut * (1 - fraisEntreePct / 100);
  const rm = Math.pow(1 + taux / 100, 1 / 12) - 1;
  const fm = fraisPct / 100 / 12;

  let v = v0, gestion = 0;
  for (let m = 1; m <= mois; m++) {
    const apresPerf = v * (1 + rm);
    const prel = apresPerf * fm;
    gestion += prel;
    v = apresPerf - prel + mensuelNet;
  }
  const entree = (mensuelBrut - mensuelNet) * mois;
  const sansFrais = projeter(v0, mois, taux, 0, mensuelBrut)[mois].v;

  return {
    entree,
    gestion,
    preleve: entree + gestion,
    valeurFinale: v,
    sansFrais,
    manqueAGagner: sansFrais - v
  };
}

/**
 * Pénalités de sortie propres à certains supports (un pourcentage du montant
 * racheté, jusqu'à une date donnée). `facteur` ramène la valeur d'aujourd'hui
 * à la valeur projetée à la date du rachat.
 */
function penalitesSortie(atISO, facteur = 1) {
  const t = toTs(atISO);
  const details = [];
  let total = 0;
  for (const l of D.lignes) {
    const s = l.sortieAnticipee;
    if (!s || t >= toTs(s.jusquA)) continue;
    const montant = valeurLigne(l) * facteur * (s.taux / 100);
    total += montant;
    details.push({ nom: l.nom, taux: s.taux, montant, jusquA: s.jusquA });
  }
  return { total, details };
}

/** Fiscalité d'un rachat total en assurance-vie. */
function fiscaliteRachatTotal(valeur, atISO, verses = primesNettes()) {
  const gain = valeur - verses;
  const ans = anneesContrat(atISO);
  const PS = 0.172;
  if (gain <= 0) {
    return { gain, ir: 0, ps: 0, net: valeur, ans, apres8: ans >= 8, abattementUtilise: 0 };
  }
  if (ans >= 8) {
    const abat = D.reglages.foyer === 'couple' ? 9200 : 4600;
    const used = Math.min(gain, abat);
    const tauxIR = D.reglages.primesVersees150k ? 0.128 : 0.075;
    const ir = Math.max(0, gain - abat) * tauxIR;
    const ps = gain * PS;
    return { gain, ir, ps, net: valeur - ir - ps, ans, apres8: true, abattementUtilise: used };
  }
  const ir = gain * 0.128;
  const ps = gain * PS;
  return { gain, ir, ps, net: valeur - ir - ps, ans, apres8: false, abattementUtilise: 0 };
}

/** Capitalisation mensuelle, frais de gestion prélevés mensuellement. */
function projeter(v0, mois, tauxAnnuel, fraisPct, mensuel) {
  const rm = Math.pow(1 + tauxAnnuel / 100, 1 / 12) - 1;
  const fm = fraisPct / 100 / 12;
  const g = (1 + rm) * (1 - fm);
  const pts = [{ m: 0, v: v0 }];
  let v = v0;
  for (let m = 1; m <= mois; m++) {
    v = v * g + mensuel;
    pts.push({ m, v });
  }
  return pts;
}

/** Versement mensuel nécessaire pour atteindre `cible`. */
function mensuelRequis(v0, mois, tauxAnnuel, fraisPct, cible) {
  const rm = Math.pow(1 + tauxAnnuel / 100, 1 / 12) - 1;
  const g = (1 + rm) * (1 - fraisPct / 100 / 12);
  const gn = Math.pow(g, mois);
  if (Math.abs(g - 1) < 1e-12) return (cible - v0) / mois;
  return ((cible - v0 * gn) * (g - 1)) / (gn - 1);
}

/**
 * Rendement annuel nécessaire pour atteindre `cible` (dichotomie).
 * → 'acquis'   : la cible est atteinte même dans le pire des cas
 * → null       : hors d'atteinte même à 60 %/an
 */
function tauxRequis(v0, mois, fraisPct, mensuel, cible) {
  let lo = -20, hi = 60;
  const f = (r) => projeter(v0, mois, r, fraisPct, mensuel)[mois].v - cible;
  if (f(lo) > 0) return 'acquis';
  if (f(hi) < 0) return null;
  for (let i = 0; i < 90; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid) < 0) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

/* ---------------------------------------------------------- statistiques */

/** Ce qui entre réellement dans les supports pour un versement (frais d'entrée déduits). */
function netInvesti(v) {
  if (v.applique) return v.applique.reduce((s, a) => s + a.montant, 0);
  return (Number(v.montant) || 0) * (1 - (D.reglages.fraisEntreeVersement || 0) / 100);
}

/** Mouvements datés : versements (+) et rachats (−). `net` : après frais d'entrée. */
function flux(net) {
  return (D.versements || [])
    .map((v) => ({ date: v.date, m: net ? netInvesti(v) : Number(v.montant) || 0 }))
    .concat((D.rachats || []).map((r) => ({ date: r.date, m: -(Number(r.montant) || 0) })));
}

/**
 * Indice de performance « hors versements » (base 1), relevé par relevé.
 * Entre deux points, on retire de la variation l'argent versé ou racheté
 * entre-temps : il ne reste que ce qu'ont fait les supports, frais de gestion
 * compris. La valeur du jour s'ajoute si l'historique n'a pas encore de point aujourd'hui.
 */
let memoIndice = { rev: -1, val: null };
let revision = 0;           // avance à chaque changement des données (voir touche())
const touche = () => { revision++; };
function indicePerf() {
  if (memoIndice.rev !== revision) memoIndice = { rev: revision, val: calculerIndice() };
  return memoIndice.val;
}
function calculerIndice() {
  const h = (D.historique || []).slice().sort((a, b) => toTs(a.date) - toTs(b.date));
  const today = todayISO();
  if (h.length && h[h.length - 1].date < today) h.push({ date: today, total: totalPortefeuille() });
  const f = flux(true);
  const out = [];
  let idx = 1;
  for (let i = 0; i < h.length; i++) {
    if (i) {
      const prev = h[i - 1], cur = h[i];
      const entre = f.filter((x) => x.date > prev.date && x.date <= cur.date)
        .reduce((s, x) => s + x.m, 0);
      if (prev.total > 0) idx *= (cur.total - entre) / prev.total;
    }
    out.push({ date: h[i].date, t: toTs(h[i].date), idx, total: h[i].total });
  }
  return out;
}

/** Performance de l'indice sur les `jours` derniers jours (base : dernier point avant la coupure). */
function perfSur(ind, jours) {
  if (ind.length < 2) return null;
  const cut = Date.now() - jours * 864e5;
  const base = ind.filter((p) => p.t <= cut).pop() || ind[0];
  const last = ind[ind.length - 1];
  if (base === last) return null;
  return { pct: (last.idx / base.idx - 1) * 100, depuis: base.date };
}

/**
 * Volatilité annualisée : somme des carrés des variations rapportée au temps
 * écoulé. Les relevés sont irréguliers (week-ends, jours sans ouverture de
 * l'app) : chaque variation compte pour la durée qu'elle couvre.
 */
function risque(ind) {
  let sq = 0, ans = 0, pic = ind[0]?.idx || 1, picDate = ind[0]?.date, pire = 0;
  for (let i = 1; i < ind.length; i++) {
    const r = ind[i].idx / ind[i - 1].idx - 1;
    sq += r * r;
    ans += (ind[i].t - ind[i - 1].t) / (365.25 * 864e5);
    if (ind[i].idx > pic) { pic = ind[i].idx; picDate = ind[i].date; }
    pire = Math.min(pire, ind[i].idx / pic - 1);
  }
  const last = ind[ind.length - 1];
  return {
    vol: ind.length >= 12 && ans >= 30 / 365.25 ? Math.sqrt(sq / ans) * 100 : null,
    repli: last ? (last.idx / pic - 1) * 100 : 0,
    pire: pire * 100,
    picDate
  };
}

/**
 * Rendement depuis l'ouverture, méthode de Dietz modifiée : le gain est rapporté
 * aux sommes versées, chacune pondérée par la part de la période où elle a été investie.
 * `net` : flux après frais d'entrée, pour isoler la performance des supports.
 */
function dietz(net) {
  const T0 = toTs(D.contrat.ouverture), T1 = Date.now(), span = T1 - T0;
  if (!(span > 0)) return null;
  const f = flux(net);
  const somme = f.reduce((s, x) => s + x.m, 0);
  const pond = f.reduce((s, x) => s + x.m * Math.min(1, Math.max(0, (T1 - toTs(x.date)) / span)), 0);
  return pond > 0 ? ((totalPortefeuille() - somme) / pond) * 100 : null;
}

/** Taux de rendement interne annualisé (dichotomie sur la valeur actuelle nette). */
function tri() {
  const f = flux(false);
  const T1 = Date.now(), V = totalPortefeuille();
  const van = (r) => V - f.reduce((s, x) =>
    s + x.m * Math.pow(1 + r, (T1 - toTs(x.date)) / (365.25 * 864e5)), 0);
  let lo = -0.9, hi = 3;
  if (van(lo) * van(hi) > 0) return null;
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2;
    if (van(lo) * van(mid) <= 0) hi = mid; else lo = mid;
  }
  return ((lo + hi) / 2) * 100;
}

/** Mois où la valeur dépasserait l'argent versé, au scénario central et au rythme actuel. */
function pointMort() {
  const p = readProjInputs();
  const v0 = totalPortefeuille(), verse = versementsNets();
  if (v0 >= verse) return { atteint: true };
  const hit = projeter(v0, 12 * 40, p.central, p.frais, p.mensuelNet)
    .find((x) => x.m && x.v >= verse + p.mensuel * x.m);
  if (!hit) return { jamais: true, hausse: (verse / v0 - 1) * 100 };
  const d = new Date(); d.setMonth(d.getMonth() + hit.m);
  return { date: d, mois: hit.m, hausse: (verse / v0 - 1) * 100 };
}

function plusAns(iso, n) {
  const d = new Date(iso);
  d.setFullYear(d.getFullYear() + n);
  return d.toISOString().slice(0, 10);
}

function historiqueVL(isin) {
  return (D.historique || [])
    .slice()
    .sort((a, b) => toTs(a.date) - toTs(b.date))
    .map((h) => h.vls && h.vls[isin])
    .filter((v) => typeof v === 'number');
}

/** Âge, en jours, de la valeur affichée pour une ligne. */
function ageVL(l) {
  if (!l.vlDate) return null;
  return Math.floor((Date.now() - toTs(l.vlDate)) / 864e5);
}

function readProjInputs() {
  const r = D.reglages;
  return {
    horizon: r.horizonAnnees,
    mensuel: r.versementMensuel,                       // versement brut, avant frais d'entrée
    central: r.scenarioCentral,
    bas: r.scenarioBas,
    haut: r.scenarioHaut,
    frais: fraisGestionEffectif(),
    fraisEntree: r.fraisEntreeVersement,
    get mensuelNet() { return this.mensuel * (1 - this.fraisEntree / 100); }
  };
}

/* ------------------------------------------------------------- durées */

/** 7,66 ans → « 7 ans 8 mois ». */
function dureeCourte(ans) {
  let a = Math.floor(ans), m = Math.round((ans - a) * 12);
  if (m === 12) { a++; m = 0; }
  const ta = a ? `${a}${NB}an${a > 1 ? 's' : ''}` : '';
  const tm = m ? `${m}${NB}mois` : '';
  return [ta, tm].filter(Boolean).join(' ') || 'moins d\'un mois';
}

/** Écart lisible entre aujourd'hui et une date : « dans 8 j », « dans 2 ans ». */
function dansCombien(iso) {
  const j = Math.round((toTs(iso) - toTs(todayISO())) / 864e5);
  if (j <= 0) return 'aujourd\'hui';
  if (j === 1) return 'demain';
  if (j < 45) return `dans ${j}${NB}j`;
  const mois = Math.round(j / 30.44);
  if (mois < 24) return `dans ${mois}${NB}mois`;
  return `dans ${dureeCourte(j / 365.25)}`;
}

const isoLocal = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);

/** Dates à venir qui comptent pour le contrat, de la plus proche à la plus lointaine. */
function echeances() {
  const auj = todayISO();
  const out = [];
  const add = (date, titre, sous) => { if (date && date >= auj) out.push({ date, titre, sous }); };

  const vp = D.reglages.versementProgramme;
  if (vp?.actif && vp.montant) {
    const n = new Date();
    let d = dateJourDuMois(n.getFullYear(), n.getMonth(), vp.jour);
    if (isoLocal(d) < auj) d = dateJourDuMois(n.getFullYear(), n.getMonth() + 1, vp.jour);
    // la prochaine échéance réelle : on passe les mois marqués sans versement
    let premierSaut = null;
    while ((vp.sauts || []).includes(isoLocal(d).slice(0, 7))) {
      premierSaut ||= isoLocal(d).slice(0, 7);
      d = dateJourDuMois(d.getFullYear(), d.getMonth() + 1, vp.jour);
    }
    add(isoLocal(d), `Prélèvement de ${eur0(vp.montant)}`,
      premierSaut ? `pas de versement en ${moisLong(premierSaut)}, reprise ensuite` : 'versement programmé, chaque mois');
  }

  const sl = structureLigne();
  const st = sl?.structure;
  if (st) {
    add(st.premiereConstatation, 'Premier remboursement anticipé possible', sl.nom);
    add(st.echeance, 'Échéance maximale du produit structuré', sl.nom);
  }

  const blocs = new Map();
  for (const l of D.lignes) {
    const j = l.sortieAnticipee?.jusquA;
    if (j) blocs.set(j, (blocs.get(j) || []).concat(l.nom));
  }
  for (const [j, noms] of blocs) {
    add(j, `Fin de la pénalité de sortie (${noms.length > 1 ? noms.length + ' supports' : '1 support'})`, noms.join(', '));
  }

  add(plusAns(D.contrat.ouverture, 8), 'Le contrat a 8 ans', 'fiscalité des retraits allégée');

  const pm = pointMort();
  if (pm.date) add(isoLocal(pm.date), 'Retour au-dessus du versé', 'estimation, scénario central');

  if (Number(D.reglages.objectifMontant) > 0) {
    add(D.reglages.objectifDate, `Objectif : ${eur0(D.reglages.objectifMontant)}`, 'voir Projection');
  }
  return out.sort((x, y) => (x.date < y.date ? -1 : 1));
}

const PS_TAUX = 0.172;
const abattement = () => (D.reglages.foyer === 'couple' ? 9200 : 4600);
const ANNEE_MS = 365.25 * 864e5;

/* ================================================================ RETRAITS */

/** Valeur et primes estimées à une date, au scénario central et au rythme actuel. */
function etatA(atISO) {
  const p = readProjInputs();
  const mois = Math.max(0, Math.round((toTs(atISO) - Date.now()) / (30.44 * 864e5)));
  return {
    v: projeter(totalPortefeuille(), mois, p.central, p.frais, p.mensuelNet)[mois].v,
    primes: primesNettes() + p.mensuel * mois
  };
}

/** Gains déjà sortis par des rachats dans l'année civile (l'abattement est annuel). */
function gainsRetiresAnnee(atISO) {
  const an = String(atISO).slice(0, 4);
  return (D.rachats || [])
    .filter((r) => String(r.date).slice(0, 4) === an)
    .reduce((s, r) => s + (r.gain || 0), 0);
}

/**
 * Fiscalité d'un rachat partiel. Chaque euro retiré contient la même
 * proportion de gain que le contrat entier : c'est cette part seule qui est
 * imposée. Après 8 ans, l'abattement annuel s'applique avant l'impôt.
 */
function simulerRetrait(montant, atISO) {
  const { v, primes } = etatA(atISO);
  const m = Math.max(0, Math.min(montant, v));
  const partGain = v > 0 ? Math.max(0, (v - primes) / v) : 0;
  const gain = m * partGain;
  const apres8 = anneesContrat(atISO) >= 8;
  const abatDispo = apres8 ? Math.max(0, abattement() - gainsRetiresAnnee(atISO)) : 0;
  const tauxIR = apres8 && !D.reglages.primesVersees150k ? 0.075 : 0.128;
  const ir = Math.max(0, gain - abatDispo) * tauxIR;
  const ps = gain * PS_TAUX;
  return {
    m, v, partGain, gain, apres8, abatDispo, tauxIR, ir, ps,
    net: m - ir - ps,
    maxSansIR: apres8 && partGain > 0 ? Math.min(v, abatDispo / partGain) : null
  };
}

/**
 * Stratégie « un retrait par an » à partir des 8 ans : chaque année on retire
 * juste assez pour consommer l'abattement, pas plus. Les versements
 * programmés s'arrêtent au premier retrait (payer des frais d'entrée pour
 * retirer le même mois n'aurait pas de sens).
 */
function planRetraits(nbAnnees = 10) {
  const p = readProjInputs();
  const a8 = plusAns(D.contrat.ouverture, 8);
  const tA8 = toTs(a8);
  const rm = Math.pow(1 + p.central / 100, 1 / 12) - 1;
  const fm = p.frais / 100 / 12;
  const abat = abattement();
  const tauxIR = D.reglages.primesVersees150k ? 0.128 : 0.075;

  let v = totalPortefeuille(), primes = primesNettes();
  let prochain = Math.max(tA8, Date.now());
  const lignes = [];
  const d = new Date();
  for (let m = 1; lignes.length < nbAnnees && m < 12 * 60; m++) {
    d.setMonth(d.getMonth() + 1);
    const t = d.getTime();
    const g = (1 + rm) * (1 - fm);
    v *= g;
    if (t < tA8) { v += p.mensuelNet; primes += p.mensuel; }
    if (t >= prochain) {
      if (v < 1) break;   // contrat entièrement retiré
      const pg = Math.max(0, (v - primes) / v);
      const r = pg > 0.001 ? Math.min(v, abat / pg) : 0;
      if (!r) break;
      lignes.push({ annee: d.getFullYear(), v, pg, r, gain: r * pg, ps: r * pg * PS_TAUX });
      primes -= r * (1 - pg);
      v -= r;
      prochain = new Date(prochain).setFullYear(new Date(prochain).getFullYear() + 1);
    }
  }
  const totalSorti = lignes.reduce((s, x) => s + x.r, 0);
  const totalGains = lignes.reduce((s, x) => s + x.gain, 0);
  // même somme retirée en une fois à la fin : un seul abattement au lieu de N
  const irEnUneFois = Math.max(0, totalGains - abat) * tauxIR;
  return { a8, lignes, totalSorti, totalGains, irEnUneFois, tauxIR };
}

/* ============================================================ RÉÉQUILIBRAGE */

/**
 * Arbitrages pour revenir à la cible. Les supports bloqués (FCPR) ne peuvent
 * pas être vendus : leur poids reste tel quel, et l'argent des autres est
 * réparti selon leurs cibles respectives. SCPI et produit structuré sont
 * laissés de côté par défaut : les vendre se fait mal (délai, décote).
 */
function planReequilibrage(tout) {
  const total = totalPortefeuille();
  const t = Date.now();
  const fixe = (l) => l.cible == null
    || (l.sortieAnticipee && t < toTs(l.sortieAnticipee.jusquA))
    || (!tout && (l.classe === 'SCPI' || l.classe === 'Produits Structurés'));
  const mobiles = D.lignes.filter((l) => !fixe(l));
  const pool = mobiles.reduce((s, l) => s + valeurLigne(l), 0);
  const sc = mobiles.reduce((s, l) => s + l.cible, 0);
  if (!pool || !sc) return null;

  const mouvements = mobiles.map((l) => {
    const vise = pool * (l.cible / sc);
    return { l, delta: vise - valeurLigne(l), vise };
  }).filter((m) => Math.abs(m.delta) >= 5);

  const apres = (l) => {
    const m = mouvements.find((x) => x.l === l);
    return (valeurLigne(l) + (m ? m.delta : 0)) / total * 100;
  };
  const derive = (f) => D.lignes.filter((l) => l.cible != null)
    .reduce((s, l) => s + Math.abs(f(l) - l.cible), 0) / 2;

  return {
    ventes: mouvements.filter((m) => m.delta < 0).sort((a, b) => a.delta - b.delta),
    achats: mouvements.filter((m) => m.delta > 0).sort((a, b) => b.delta - a.delta),
    fixes: D.lignes.filter((l) => l.cible != null && fixe(l)),
    avant: derive((l) => valeurLigne(l) / total * 100),
    apres: derive(apres),
    volume: mouvements.filter((m) => m.delta < 0).reduce((s, m) => s - m.delta, 0)
  };
}

/** Répartition du prélèvement qui corrige la dérive sans rien vendre. */
function repartitionCorrective() {
  const total = totalPortefeuille();
  const eligibles = D.lignes.filter((l) => l.cible != null
    && (l.classe === 'Allocation OPCVM' || l.classe === 'Fonds en Euros'));
  const trous = eligibles
    .map((l) => ({ l, g: Math.max(0, (l.cible / 100) * total - valeurLigne(l)) }))
    .filter((x) => x.g > 1);
  const somme = trous.reduce((s, x) => s + x.g, 0);
  if (!somme) return null;
  const mensuelNet = readProjInputs().mensuelNet;
  return {
    parts: trous.sort((a, b) => b.g - a.g).map((x) => ({ l: x.l, pct: (x.g / somme) * 100 })),
    mois: mensuelNet ? Math.ceil(somme / mensuelNet) : null
  };
}

/* ================================================================ MARCHÉS */

const MARCHES = { '990100': { nom: 'MSCI World', variante: 'NETR' } };

/** Niveaux d'un indice suivi, en [ts, niveau], triés. */
function niveauxMarche(code) {
  const m = D.marches?.[code];
  return (m?.points || []).map(([d, v]) => ({ t: toTs(d), v })).sort((a, b) => a.t - b.t);
}

/** Série « % depuis t0 » d'un indice, calée sur les dates de l'indice de performance. */
function marcheRebase(code, t0, t1) {
  const pts = niveauxMarche(code);
  if (pts.length < 2) return null;
  const base = pts.filter((p) => p.t <= t0).pop() || pts[0];
  const out = pts.filter((p) => p.t >= t0 && p.t <= t1).map((p) => ({ t: p.t, v: (p.v / base.v - 1) * 100 }));
  if (!out.length || out[0].t > t0) out.unshift({ t: t0, v: 0 });
  return out.length >= 2 ? out : null;
}

/** Rapatrie les niveaux MSCI utiles (depuis le Mac seulement : pas d'accès direct depuis l'iPhone). */
async function majMarches() {
  if (!window.api?.marches) return;
  const h = (D.historique || []).map((x) => x.date).sort();
  const debutPerf = h[0] ? plusJours(h[0], -10) : plusJours(todayISO(), -120);
  const demandes = Object.entries(MARCHES).map(([code, m]) => ({ code, variante: m.variante, debut: debutPerf, nom: m.nom }));
  const st = structureLigne()?.structure;
  if (st?.code) {
    demandes.push({ code: st.code, variante: st.variante || 'NETR',
      debut: plusJours(st.dateInitiale || todayISO(), -400), nom: st.sousJacent || 'sous-jacent' });
  }
  D.marches ||= {};
  for (const q of demandes) {
    try {
      const pts = await window.api.marches(q);
      if (pts && pts.length) D.marches[q.code] = { nom: q.nom, variante: q.variante, points: pts, maj: new Date().toISOString() };
    } catch (e) { /* hors ligne : on garde le cache */ }
  }
}

function plusJours(iso, n) {
  const d = new Date(toTs(iso) + n * 864e5);
  return d.toISOString().slice(0, 10);
}

/* ======================================================= PRODUIT STRUCTURÉ */

const STRUCTURE_DEFAUT = {
  sousJacent: '', code: '', variante: 'NETR', decrement: 50,
  niveauInitial: null, dateInitiale: null, premiereConstatation: null, echeance: null,
  barriereDepart: 100, pas: 0, barriereMin: null, barriereFinale: null, gainAnnuel: null, protection: null,
  indiceExact: false   // vrai si `code` désigne l'indice du produit lui-même, décrément déjà retiré
};

function structureLigne() {
  return D.lignes.find((l) => l.classe === 'Produits Structurés' && l.structure);
}

/** Barrière de remboursement anticipé en vigueur à une date (null avant la 1re constatation). */
function barriereA(st, t) {
  if (!st.premiereConstatation || t < toTs(st.premiereConstatation)) return null;
  const ans = Math.floor((t - toTs(st.premiereConstatation)) / ANNEE_MS);
  const b = st.barriereDepart - (st.pas || 0) * ans;
  return st.barriereMin != null ? Math.max(st.barriereMin, b) : b;
}

/**
 * Niveau du sous-jacent en % du niveau initial. MSCI publie l'indice
 * « décrément » sous la variante DIV : le niveau du produit se lit alors tel
 * quel. À défaut, on le reconstitue depuis l'indice de base dividendes
 * réinvestis, en retirant chaque jour 50 points / 365 ; sans niveau initial
 * connu, on suppose un indice proche de 1 000 points, soit ≈ 5 %/an.
 */
function trajectoireStructure(st) {
  const pts = niveauxMarche(st.code);
  if (!st.dateInitiale || pts.length < 2) return null;
  const t0 = toTs(st.dateInitiale);
  const avant = pts.filter((p) => p.t <= t0);
  const dep = avant.length ? avant[avant.length - 1] : null;
  if (!dep) return null;
  if (st.indiceExact) {
    const serie = [{ t: t0, x: 1 }].concat(pts.filter((q) => q.t > t0).map((p) => ({ t: p.t, x: p.v / dep.v })));
    return { serie, dec: (st.decrement || 0) / dep.v, estime: false, initial: dep.v, niveau: pts[pts.length - 1].v };
  }
  const dec = st.niveauInitial ? (st.decrement || 0) / st.niveauInitial : 0.05;
  const serie = [{ t: t0, x: 1 }];
  let x = 1, prev = dep;
  for (const p of pts.filter((q) => q.t > t0)) {
    x = x * (p.v / prev.v) - dec * ((p.t - prev.t) / ANNEE_MS);
    serie.push({ t: p.t, x });
    prev = p;
  }
  return { serie, dec, estime: !st.niveauInitial };
}

/** Volatilité annualisée de l'indice de base (rendements quotidiens). */
function volIndice(code) {
  const pts = niveauxMarche(code);
  const r = [];
  for (let i = 1; i < pts.length; i++) r.push(Math.log(pts[i].v / pts[i - 1].v));
  if (r.length < 30) return 0.2;
  const m = r.reduce((s, x) => s + x, 0) / r.length;
  return Math.sqrt(r.reduce((s, x) => s + (x - m) ** 2, 0) / (r.length - 1) * 252);
}

/**
 * Chances de remboursement anticipé, par tirage aléatoire : 4 000 trajectoires
 * hebdomadaires, volatilité mesurée sur l'indice, tendance = scénario central
 * moins le décrément. Un ordre de grandeur, pas une promesse.
 */
let memoRappel = { cle: '', val: null };
function chancesRappel(st, x0, dec) {
  const cle = JSON.stringify([st, x0.toFixed(4), dec, D.reglages.scenarioCentral, niveauxMarche(st.code).length]);
  if (memoRappel.cle !== cle) memoRappel = { cle, val: tirerRappel(st, x0, dec) };
  return memoRappel.val;
}
function tirerRappel(st, x0, dec) {
  const sigma = volIndice(st.code);
  const mu = (D.reglages.scenarioCentral || 5) / 100 - dec;
  const dt = 7 / 365.25;
  const drift = (mu - sigma * sigma / 2) * dt;
  const vol = sigma * Math.sqrt(dt);
  const tFin = toTs(st.echeance);
  const N = 4000;
  const parAnnee = new Map();
  let jamais = 0, perteEcheance = 0;
  let seed = 42;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() || 1e-12)) * Math.cos(2 * Math.PI * rnd());
  // les barrières sont les mêmes pour tous les tirages : on les calcule une fois
  const seuils = [], ans = [];
  for (let t = Date.now(); t < tFin;) {
    t += dt * ANNEE_MS;
    const b = barriereA(st, t);
    seuils.push(b == null ? Infinity : b / 100);
    ans.push(new Date(t).getFullYear());
  }
  const pas = seuils.length;
  for (let i = 0; i < N; i++) {
    let x = x0, rappel = null;
    for (let k = 0; k < pas; k++) {
      x *= Math.exp(drift + vol * gauss());
      if (x >= seuils[k]) { rappel = ans[k]; break; }
    }
    // dernier jour : une barrière plus basse suffit à toucher le gain
    if (!rappel && st.barriereFinale != null && x * 100 >= st.barriereFinale) rappel = ans[pas - 1];
    if (rappel) parAnnee.set(rappel, (parAnnee.get(rappel) || 0) + 1);
    else { jamais++; if (st.protection != null && x * 100 < st.protection) perteEcheance++; }
  }
  const annees = [...parAnnee.keys()].sort();
  let cumul = 0;
  return {
    sigma,
    cumul: annees.map((a) => ({ annee: a, p: (cumul += parAnnee.get(a)) / N })),
    jamais: jamais / N,
    perte: st.protection != null ? perteEcheance / N : null
  };
}

/**
 * Valeur estimée du produit, en % du nominal. Aucun prix n'est publié : on
 * actualise les remboursements de trajectoires tirées au hasard, puis on
 * rapporte le résultat à celui du même calcul au premier jour, où le produit
 * valait 100. Ce rapport efface les frais et les défauts du modèle en grande
 * partie. Reste un ordre de grandeur : la banque et l'assureur ont leur prix.
 */
let memoEstime = { cle: '', val: null };
function estimerStructure(st, x, dec) {
  if (!(st.gainAnnuel > 0) || st.protection == null || !st.echeance || !st.premiereConstatation) return null;
  const cle = JSON.stringify([st, x.toFixed(4), dec, todayISO()]);
  if (memoEstime.cle === cle) return memoEstime.val;
  const sigma = volIndice(st.code), TAUX = 0.027, CREDIT = 0.01, dt = 14 / 365.25, rac = sigma * Math.sqrt(dt);
  const t0 = toTs(st.dateInitiale), fin = toTs(st.echeance), g = st.gainAnnuel / 100;
  const prix = (depart, x0) => {
    const T = [];
    for (let t = depart; t < fin;) {
      t = Math.min(fin, t + dt * ANNEE_MS);
      const b = barriereA(st, t);
      T.push({ b: b == null ? Infinity : b / 100, gain: 1 + g * ((t - t0) / ANNEE_MS), act: Math.exp(-(TAUX + CREDIT) * ((t - depart) / ANNEE_MS)) });
    }
    let seed = 7, somme = 0;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    const N = 3000, d = T[T.length - 1];
    for (let i = 0; i < N; i++) {
      let y = x0, paye = 0;
      for (const p of T) {
        y = Math.max(0, y + (TAUX * y - dec) * dt + y * rac * Math.sqrt(-2 * Math.log(rnd() || 1e-12)) * Math.cos(2 * Math.PI * rnd()));
        if (y >= p.b) { paye = p.gain * p.act; break; }
      }
      if (!paye) paye = d.act * (y * 100 >= (st.barriereFinale ?? 100) ? d.gain : y * 100 >= st.protection ? 1 : y);
      somme += paye;
    }
    return somme / N;
  };
  const val = 100 * prix(Date.now(), x) / prix(t0, 1);
  memoEstime = { cle, val };
  return val;
}

/* ================================================================ TERRAIN */

/* De la plus stable à la plus mobile : l'ordre des couches du paysage. */
const COUCHES = ['Fonds en Euros', 'SCPI', 'FCPR', 'Produits Structurés', 'Allocation OPCVM'];

/** Argent net versé à une date. */
function verseA(iso) {
  const s = (t) => (t || []).reduce((a, x) => a + (x.date <= iso ? Number(x.montant) || 0 : 0), 0);
  return s(D.versements) - s(D.rachats);
}

/**
 * Valeur de chaque classe à chaque relevé. Les parts d'époque se retrouvent en
 * défaisant les mouvements postérieurs ; le total de chaque relevé fait foi, et
 * les classes sont ramenées à lui.
 */
function terrain(jours) {
  let h = (D.historique || []).slice().sort((a, b) => toTs(a.date) - toTs(b.date));
  const auj = todayISO();
  if (h.length && h[h.length - 1].date < auj) {
    h.push({ date: auj, total: totalPortefeuille(), vls: Object.fromEntries(D.lignes.map((l) => [l.isin, l.vl])) });
  }
  if (jours > 0) {
    const cut = Date.now() - jours * 864e5, f = h.filter((x) => toTs(x.date) >= cut);
    if (f.length >= 2) h = f;
  }
  const noms = COUCHES.concat([...new Set(D.lignes.map((l) => l.classe))].filter((c) => !COUCHES.includes(c)))
    .filter((c) => D.lignes.some((l) => l.classe === c && valeurLigne(l) > 0));
  const mvts = (D.versements || []).map((v) => [v, -1]).concat((D.rachats || []).map((r) => [r, 1]))
    .filter(([m]) => m.applique);
  const dernier = Object.fromEntries(D.lignes.map((l) => [l.isin, Number(l.vl) || 0]));
  const points = h.map((x) => {
    const parts = noms.map(() => 0);
    for (const l of D.lignes) {
      let n = Number(l.parts) || 0;
      for (const [m, sens] of mvts) if (m.date > x.date) for (const a of m.applique) if (a.isin === l.isin) n += sens * a.parts;
      const i = noms.indexOf(l.classe);
      if (i >= 0) parts[i] += Math.max(0, n) * (Number(x.vls?.[l.isin]) || dernier[l.isin]);
    }
    const k = x.total / (parts.reduce((a, b) => a + b, 0) || 1);
    return { t: toTs(x.date), date: x.date, total: x.total, verse: verseA(x.date), parts: parts.map((p) => p * k) };
  });
  return { noms, points };
}
