// Service worker minimal : rend le site installable (appli sur l'écran d'accueil).
// Il ne met PAS le jeu en cache (pas de vieille version après une mise à jour) :
// tout passe par le réseau ; seule une petite page « hors ligne » est gardée pour quand il n'y a pas d'internet.
const CACHE = 'cool-games-offline-1';
const OFFLINE = 'offline.html';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.add(OFFLINE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.mode !== 'navigate') return; // le reste (scripts, images, WebSocket) : le navigateur fait comme d'habitude
  e.respondWith(fetch(e.request).catch(() => caches.match(OFFLINE)));
});
