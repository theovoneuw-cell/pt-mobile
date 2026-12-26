'use strict';

/* L'app s'ouvre depuis le téléphone, sans attendre le réseau. Une nouvelle
   version (BUILD et FICHIERS sont écrits par build-web.js) s'installe en
   arrière-plan et sert à l'ouverture suivante.
   Les chiffres ne passent jamais par ici : web.js en garde une copie chiffrée. */

const CACHE = 'patrimoine-d7eea6640a';
const FICHIERS = ['./', 'styles.css', 'web.js', 'theme.js', 'charts.js', 'paysage.js', 'calculs.js', 'vues.js', 'app.js', 'fonts/mona-latin.woff2', 'icone.png'];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(FICHIERS.map((f) => new Request(f, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    // d'autres apps vivent sur la même adresse : on ne touche qu'à nos caches
    for (const k of await caches.keys()) if (k.startsWith('patrimoine-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.endsWith('/donnees.json')) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const r = await c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true });
    return r || fetch(e.request);
  })());
});
