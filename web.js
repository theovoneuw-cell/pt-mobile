'use strict';

/* =========================================================================
   Version iPhone : la même app que sur le Mac, installée sur l'écran d'accueil.

   Ce fichier remplace le pont Electron (`window.api`). `donnees.json` arrive
   chiffré ; l'ouvrir demande la clé du lien (après le « # » de l'adresse) et
   le mot de passe. Voir publication.js pour le détail du chiffrement.

   Sur le téléphone, rien n'est gardé en clair : la clé dérivée est rangée
   dans IndexedDB en « non extractible » (elle sert, mais ne se lit pas), et la
   copie des chiffres pour l'ouverture hors ligne reste chiffrée.
   ========================================================================= */

(function () {
  if (window.api) return;
  if (window.top !== window.self) { document.documentElement.hidden = true; throw new Error('cadre refusé'); }

  const CONTEXTE = new TextEncoder().encode('patrimoine-v3');
  const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const b64url = (s) => b64(s.replace(/-/g, '+').replace(/_/g, '/'));
  const installee = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

  /* ------------------------------------------------------------- stockage */

  let base = null;
  const ouvrirBase = () => (base ||= new Promise((ok, ko) => {
    const r = indexedDB.open('patrimoine', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('coffre');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  }));
  async function coffre(mode, faire) {
    const db = await ouvrirBase();
    return new Promise((ok, ko) => {
      const tx = db.transaction('coffre', mode), r = faire(tx.objectStore('coffre'));
      tx.oncomplete = () => ok(r?.result);
      tx.onerror = tx.onabort = () => ko(tx.error);
    });
  }
  const lire = (k) => coffre('readonly', (s) => s.get(k)).catch(() => undefined);
  const ranger = (k, v) => coffre('readwrite', (s) => s.put(v, k)).catch(() => {});

  /* ---------------------------------------------------------- chiffrement */

  async function deriver(mdp, cleLien, enc) {
    const sel = b64(enc.sel);
    const brut = await crypto.subtle.importKey('raw', new TextEncoder().encode(mdp.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
    const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: sel, iterations: enc.it, hash: 'SHA-256' }, brut, 256));
    const maitre = new Uint8Array(64);
    maitre.set(bits); maitre.set(cleLien, 32);
    const hk = await crypto.subtle.importKey('raw', maitre, 'HKDF', false, ['deriveKey']);
    maitre.fill(0); bits.fill(0);
    return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: sel, info: CONTEXTE }, hk,
      { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }

  async function ouvrir(cle, enc) {
    const clair = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(enc.iv), additionalData: CONTEXTE }, cle, b64(enc.ct));
    const n = new DataView(clair).getUint32(0);
    const flux = new Blob([new Uint8Array(clair, 4, n)]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Response(flux).json();
  }

  async function telecharger() {
    const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 12000);
    try {
      const r = await fetch('donnees.json', { cache: 'no-store', signal: ctrl.signal });
      const e = r.ok ? await r.json() : null;
      return e && e.v === 3 ? e : null;
    } catch (e) { return null; } finally { clearTimeout(t); }
  }

  /* --------------------------------------------------------------- écrans */

  const DECOR = `<svg class="porte-decor" viewBox="0 0 400 260" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
    <circle cx="286" cy="66" r="46" fill="var(--astre)"/>
    <path fill="var(--c-opcvm)" d="M0 128C30 112 52 108 76 116 104 126 122 92 152 88 178 84 196 106 220 100 250 92 270 60 304 54 334 50 350 74 372 66 384 62 392 54 400 50V260H0Z"/>
    <path fill="var(--c-struct)" d="M0 166C44 148 90 150 136 162 190 176 238 154 290 134 332 118 366 126 400 116V260H0Z"/>
    <path fill="var(--c-fcpr)" d="M0 200C52 188 100 190 156 200 216 210 276 186 328 174 360 168 384 172 400 170V260H0Z"/>
    <path fill="var(--c-scpi)" d="M0 230C60 220 120 222 176 230 240 238 312 214 400 210V260H0Z"/></svg>`;

  function porte(html) {
    document.getElementById('porte')?.remove();
    const el = document.createElement('div');
    el.id = 'porte';
    el.className = 'porte';
    el.innerHTML = `<div class="porte-corps">${html}</div>${DECOR}`;
    document.body.appendChild(el);
    return el;
  }

  function ecranInstaller() {
    const lien = /#k=[\w-]{43}$/.test(location.hash);
    porte(lien
      ? `<h1>Plus que trois gestes</h1>
        <ol><li>Touche l'icône <b><svg viewBox="0 0 18 14" width="18" height="14" aria-label="aux trois traits" role="img" style="vertical-align:-1px"><path d="M1 2h16M1 7h16M1 12h10" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/></svg></b> à gauche de l'adresse, puis <b>Partager</b>.</li>
        <li>Choisis <b>Sur l'écran d'accueil</b>, au besoin sous <b>Voir plus</b>, puis <b>Ajouter</b>.</li>
        <li>Ouvre Patrimoine depuis l'écran d'accueil et tape ton mot de passe.</li></ol>
        <p>Rien n'est enregistré dans Safari.</p>`
      : `<h1>Patrimoine</h1><p>Cette page s'ouvre avec le code affiché sur le Mac : Réglages, puis « Installer sur l'iPhone ».</p>`);
  }

  function ecranHorsLigne() {
    return new Promise((ok) => {
      const el = porte(`<h1>Pas de réseau</h1><p>Il en faut une première fois pour recevoir tes chiffres. Ensuite, l'app s'ouvre aussi hors ligne.</p>
        <button class="btn fort" type="button">Réessayer</button>`);
      const b = el.querySelector('button');
      b.onclick = async () => {
        b.disabled = true;
        const e = await telecharger();
        b.disabled = false;
        if (e) { el.remove(); ok(e); }
      };
    });
  }

  /** Mot de passe (et lien, si l'adresse l'a perdu) ; se résout avec { cle, donnees }. */
  function ecranMotDePasse(enc) {
    return new Promise((ok) => {
      const duLien = (s) => { const m = /#k=([\w-]{43})/.exec(s || ''); return m && b64url(m[1]); };
      const k = duLien(location.hash);
      const el = porte(`<h1>Bonjour</h1>
        <form autocomplete="off">
          ${k ? '' : '<div class="champ"><label for="porteLien">Lien secret, copié depuis le Mac</label><input id="porteLien" type="text" autocapitalize="off" autocorrect="off" spellcheck="false" required /></div>'}
          <div class="champ"><label for="porteMdp">Mot de passe</label><input id="porteMdp" type="password" autocomplete="current-password" required /></div>
          <button class="btn fort" type="submit">Ouvrir</button>
          <p class="porte-erreur" role="alert" hidden></p>
        </form>`);
      const f = el.querySelector('form'), b = f.querySelector('button'), err = f.querySelector('.porte-erreur');
      const dire = (t) => { err.textContent = t; err.hidden = !t; };
      f.onsubmit = async (ev) => {
        ev.preventDefault();
        const mdp = f.querySelector('#porteMdp'), lien = k || duLien(f.querySelector('#porteLien').value);
        if (!lien) return dire('Ce lien n\'est pas complet. Copie-le depuis les Réglages du Mac.');
        b.disabled = true; b.textContent = 'Ouverture…'; dire('');
        try {
          const cle = await deriver(mdp.value, lien, enc);
          const donnees = await ouvrir(cle, enc);
          mdp.value = '';
          mdp.blur();
          el.classList.add('ouverte');
          setTimeout(() => el.remove(), 520);
          ok({ cle, donnees });
        } catch (e) {
          b.disabled = false; b.textContent = 'Ouvrir';
          dire(k ? 'Mot de passe incorrect. S\'il est bon, le lien a changé : réinstalle l\'app avec le nouveau code.' : 'Mot de passe ou lien incorrect.');
          mdp.select();
        }
      };
    });
  }

  /* ------------------------------------------------------------ déroulé */

  let cle = null, courant = null, publie = null, duMac = {}, surDonnees = null;

  /* Les simulations faites sur le téléphone lui appartiennent. Chacune tient
     tant que le Mac n'a pas changé ce même réglage. */
  const SIMULATION = ['horizonAnnees', 'versementMensuel', 'scenarioCentral', 'scenarioBas', 'scenarioHaut',
    'objectifMontant', 'objectifDate', 'retraitMontant', 'retraitDate', 'comparaison', 'reeqTout'];
  const pareil = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

  async function adopter(d, enc) {
    courant = enc;
    publie = d.publieLe || null;
    const r = (d.reglages ||= {});
    duMac = JSON.parse(JSON.stringify(Object.fromEntries(SIMULATION.map((k) => [k, r[k]]))));
    const p = await lire('simulation');
    if (p) {
      try {
        const mien = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: p.iv }, cle, p.ct)));
        for (const k in mien) if (pareil(mien[k].mac, duMac[k])) r[k] = mien[k].moi;
      } catch (e) { /* clé changée : ces réglages sont perdus, sans gravité */ }
    }
    return d;
  }

  async function garder(enc) { await ranger('chiffre', enc); }

  async function demander(enc) {
    const r = await ecranMotDePasse(enc);
    cle = r.cle;
    await ranger('cle', cle);
    await garder(enc);
    navigator.storage?.persist?.().catch(() => {});
    return adopter(r.donnees, enc);
  }

  /** Va chercher le dernier envoi du Mac. */
  async function rafraichir() {
    const enc = await telecharger();
    if (!enc) return 'hors ligne';
    if (enc.ct === courant?.ct) return 'identique';
    let d;
    try { d = await adopter(await ouvrir(cle, enc), enc); await garder(enc); }
    catch (e) { d = await demander(enc); }          // mot de passe ou lien changé sur le Mac
    surDonnees?.(d);
    return 'nouveau';
  }

  let suivi = null;
  const verifier = () => (suivi ||= rafraichir().finally(() => { suivi = null; }));

  window.api = {
    web: true,

    async load() {
      if (!installee()) { ecranInstaller(); return new Promise(() => {}); }
      cle = await lire('cle');
      const garde = await lire('chiffre');
      if (cle && garde) {
        try {
          const d = await adopter(await ouvrir(cle, garde), garde);
          setTimeout(verifier, 400);                // la copie s'affiche tout de suite, le réseau suit
          return d;
        } catch (e) { /* copie abîmée : on repart du réseau */ }
      }
      return demander(await telecharger() || await ecranHorsLigne());
    },

    async save(d) {
      const mien = {};
      for (const k of SIMULATION) if (!pareil(d.reglages[k], duMac[k])) mien[k] = { mac: duMac[k] ?? null, moi: d.reglages[k] };
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, cle, new TextEncoder().encode(JSON.stringify(mien)));
      await ranger('simulation', { iv, ct });
      return true;
    },

    dataDir: async () => '',
    recharger: verifier,
    publieLe: () => publie,
    onDonnees(cb) { surDonnees = cb; },
    openExternal: async (url) => { if (/^https:\/\//.test(url)) window.open(url, '_blank', 'noopener'); return true; },

    async verrouiller() {
      await coffre('readwrite', (s) => s.clear()).catch(() => {});
      location.reload();
    }
  };

  // au retour au premier plan : le Mac a-t-il envoyé du neuf ?
  let vu = Date.now(), aRecharger = false;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') { vu = Date.now(); return; }
    if (aRecharger) return location.reload();
    if (courant && Date.now() - vu > 60e3) verifier();
  });

  /* Écran d'accueil avec barre d'état transparente : iOS calcule 100 % et
     100dvh SANS la barre d'état, mais dessine depuis le haut de l'écran. On
     donne donc à la page la hauteur réelle de l'écran. */
  function pleinEcran() {
    if (!navigator.standalone) return;
    const portrait = matchMedia('(orientation: portrait)').matches;   // screen.* est toujours en portrait
    const h = portrait ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height);
    document.documentElement.style.setProperty('--app-h', h + 'px');
  }
  pleinEcran();
  addEventListener('orientationchange', () => setTimeout(pleinEcran, 250));

  if ('serviceWorker' in navigator && installee()) {
    const deja = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (deja) aRecharger = true; });
    addEventListener('load', () => navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {}));
  }
})();
