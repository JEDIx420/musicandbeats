// The installed app keeps its original scope. Cache the two experiences separately.
const base = new URL(self.registration.scope);
const studio = new URL('index.html', base).href;
const classic = new URL('classic.html', base).href;
const prefix = 'musicandbeats:' + base.pathname + ':';
const cacheName = prefix + 'v40.0';
const shell = [studio, new URL('studio-icon.svg', base).href, new URL('manifest.webmanifest', base).href];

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
  const url = new URL(request.url);
  const local = url.origin === base.origin && url.pathname.startsWith(base.pathname);
  const sample = url.href.startsWith('https://cdn.jsdelivr.net/gh/surikov/webaudiofontdata');
  if (!local && !sample) return;

  // Serve only known navigation routes. Query strings share the correct offline entry.
  const path = url.href.split(/[?#]/)[0];
  const key = path === base.href ? studio : path;
  const page = key === studio || key === classic;
  const asset = local && /\.(js|css|svg|webmanifest)$/.test(path);
  if (!page && !asset && !sample) return;

  // Classic modules and instrument banks are cached as used. Playing Jam Studio
  // should never download the entire older workstation in the background.
  const result = (async () => {
    const cache = await caches.open(cacheName);
    const id = sample ? request : key;
    if (sample) {
      const prior = await cache.match(id);
      if (prior) return {response: prior};
    }
    try {
      const response = await fetch(request, {cache: 'no-cache'});
      if (response.ok || (sample && response.type === 'opaque')) {
        const write = cache.put(id, response.clone()).catch(() => {});
        return {response, write};
      }
      if (response.status < 500) return {response};
      return {response: (await cache.match(id)) || response};
    } catch {
      return {response: (await cache.match(id)) || Response.error()};
    }
  })();
  event.respondWith(result.then(r => r.response));
  event.waitUntil(result.then(r => r.write));
});
