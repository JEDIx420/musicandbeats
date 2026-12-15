// Retire the former GitHub Pages PWA. Let existing tabs finish their work.
// Other GitHub Pages projects share this origin and own their own caches.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    try {
      const prefix = 'musicandbeats:' + new URL(self.registration.scope).pathname + ':';
      const keys = await caches.keys();
      await Promise.all(keys
        .filter(name => name.startsWith(prefix) && /^v\d+(?:\.\d+)*$/.test(name.slice(prefix.length)))
        .map(name => caches.delete(name)));
    } finally {
      await self.registration.unregister();
    }
  })());
});
