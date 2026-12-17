/* The first version of HerdLink (React) installed a service worker that keeps serving its cached pages.
   This one replaces it: it deletes those caches, unregisters itself and reloads open tabs onto the current site. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) await caches.delete(k);
    await self.registration.unregister();
    for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate(c.url);
  })());
});
