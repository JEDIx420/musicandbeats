const base = new URL(self.registration.scope);
const studio = new URL('index.html', base).href;
const classic = new URL('classic.html', base).href;
const prefix = 'musicandbeats:' + base.pathname + ':';
const cacheName = prefix + 'v46.0';
// Include the lazy-loaded setlist player and PDF worker on first install.
// A performer can open either view offline without having visited it before.
const shell = [
  'index.html', 'studio-icon.svg', 'manifest.webmanifest',
  'studio-180.png', 'studio-192.png', 'studio-512.png',
  'setlist/charts.js', 'setlist/library.js', 'setlist/transport.js', 'setlist/session-samples.js',
  'setlist/format.mjs', 'setlist/exchange.mjs', 'setlist/prompt.mjs', 'setlist/feel.mjs',
  'setlist/editor.mjs', 'setlist/arranger.mjs', 'setlist/stage.css', 'setlist/stage.mjs', 'setlist/pdf.js',
  'setlist/vendor/pdf.min.mjs', 'setlist/vendor/pdf.worker.min.mjs',
  'setlist/sample.pdf',
].map(file => new URL(file, base).href);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll(shell.map(url => new Request(url, {cache: 'reload'})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    // Don't clear caches belonging to other projects on the same github.io origin.
    await Promise.all(keys.filter(key => key.startsWith(prefix) && key !== cacheName)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') event.waitUntil(self.skipWaiting());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const path = request.url.split(/[?#]/)[0];
  if (path === classic) {
    event.respondWith(Response.redirect(base.href, 302));
    return;
  }
  const key = path === base.href ? studio : path;
  if (!shell.includes(key)) return;

  // Prefer the current release. A failed cache write must never prevent playback.
  const result = (async () => {
    const cache = await caches.open(cacheName).catch(() => null);
    let response;
    try {
      response = await fetch(request, {cache: 'no-cache'});
    } catch {
      // Fall through to the same URL in the installed app.
    }
    if (response?.ok && cache) {
      const write = cache.put(key, response.clone()).catch(() => {});
      return {response, write};
    }
    if (response && response.status < 500) return {response};
    const saved = await cache?.match(key).catch(() => null);
    return {response: saved || response || Response.error()};
  })();
  event.respondWith(result.then(r => r.response));
  event.waitUntil(result.then(r => r.write));
});
