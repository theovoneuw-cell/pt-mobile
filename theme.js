'use strict';

/* Posé avant le premier affichage, pour ne jamais voir passer le mauvais thème. */
(function () {
  let choix = 'auto';
  try { choix = localStorage.getItem('theme') || 'auto'; } catch (e) { /* stockage fermé */ }
  const sombre = matchMedia('(prefers-color-scheme: dark)');
  window.Theme = {
    get choix() { return choix; },
    poser(c) {
      choix = c || choix;
      try { localStorage.setItem('theme', choix); } catch (e) { /* idem */ }
      document.documentElement.dataset.theme = choix === 'auto' ? (sombre.matches ? 'dark' : 'light') : choix;
    }
  };
  window.Theme.poser();
  sombre.addEventListener('change', () => window.Theme.poser());
})();
