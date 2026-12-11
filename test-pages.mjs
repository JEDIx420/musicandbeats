import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const bytes = path => readFileSync(new URL(path, import.meta.url));
const file = path => bytes(path).toString('utf8');
const worker = file('sw.js');
const studio = file('index.html');
const classic = file('classic.html');

test('Jam Studio is the only playable page and old bookmarks return to it', () => {
  assert.match(studio, /<title>Music &amp; Beats · Jam Studio<\/title>/);
  assert.doesNotMatch(studio, /classic\.html|Open Classic/i);
  assert.match(studio, /serviceWorker\.register\('\.\/sw.js'/);
  assert.doesNotMatch(classic, /mb-booting|<script|<iframe/);
  assert.match(classic, /http-equiv="refresh" content="0; url=\.\/"/);
  assert.match(classic, /<a href="\.\/">Open Jam Studio<\/a>/);
});

test('The installation manifest and mobile icons work at either hosting path', () => {
  const {id, scope, start_url, icons, display} = JSON.parse(file('manifest.webmanifest'));
  assert.deepEqual([id,scope,start_url,display], ['./','./','./','standalone']);
  assert.match(studio, /rel="apple-touch-icon" href="\.\/studio-180\.png"/);
  assert.match(studio, /Install on your device/);
  assert(icons.some(i => i.purpose === 'maskable' && i.sizes === '512x512'));
  for (const size of [180,192,512]) {
    const src = 'studio-' + size + '.png';
    if (size !== 180) assert(icons.some(i => i.src === src && i.sizes === size + 'x' + size &&
      i.type === 'image/png' && i.purpose === 'any'));
    const png = bytes(src);
    assert.equal(png.toString('hex',0,8),'89504e470d0a1a0a');
    assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[size,size]);
  }
  for (const icon of icons) assert(bytes(icon.src).length > 0);
  for (const code of [file('update-guard.js'), worker])
    assert(code.includes(JSON.parse(file('build-version.json')).build));
});

for (const scope of ['https://jedix420.github.io/musicandbeats/', 'https://example.com/']) {
  test('Only Jam Studio is cached and old bookmarks redirect at ' + scope, async () => {
    const handlers = {};
    const store = new Map();
    const cache = {
      addAll: async requests => {
        for (const req of requests) store.set(req.url, new Response(bytes(req.url.slice(scope.length))));
      },
      match: async key => store.get(key)?.clone(),
      put: async (key, value) => store.set(key,value)
    };
    const deleted = [];
    const caches = {
      open: async () => cache,
      keys: async () => ['unrelated', 'musicandbeats:' + new URL(scope).pathname + ':old'],
      delete: async key => deleted.push(key)
    };
    const self = {
      registration:{scope}, addEventListener:(name, handler)=>{handlers[name]=handler},
      clients:{claim: async ()=>{}}, skipWaiting:async ()=>{}
    };
    let online = false;
    const fetch = async req => {
      if (!online) throw new Error('offline');
      const path = new URL(req.url).pathname.slice(new URL(scope).pathname.length);
      return new Response(bytes(path || 'index.html'));
    };
    runInNewContext(worker,{self,caches,URL,Request,Response,fetch});
    async function emit(name,path='') {
      const pending = [];
      let result;
      handlers[name]({
        request:new Request(new URL(path,scope)),
        waitUntil:p=>pending.push(p), respondWith:p=>{result=p}
      });
      await Promise.all(pending);
      return result;
    }
    await emit('install');
    await emit('activate');
    assert.deepEqual(deleted,['musicandbeats:' + new URL(scope).pathname + ':old']);
    assert.equal(store.size,6);
    assert.equal(await (await emit('fetch','?ref=music')).text(), studio);
    for (const network of [false,true]) {
      online = network;
      const redirect = await emit('fetch','classic.html?again');
      assert.equal(redirect.status,302);
      assert.equal(redirect.headers.get('location'),scope);
      assert.equal(await (await emit('fetch','index.html')).text(),studio);
      assert.equal(await (await emit('fetch','')).text(),studio);
      assert.equal(await emit('fetch','other.html'),undefined);
      assert.equal(await emit('fetch','v39.js'),undefined);
      for (const icon of ['studio-icon.svg','studio-180.png','studio-192.png','studio-512.png']) {
        assert.deepEqual(Buffer.from(await (await emit('fetch',icon)).arrayBuffer()),bytes(icon));
      }
    }
    assert.equal(store.has(scope + 'classic.html'),false);
    caches.open = async () => { throw new Error('No cache access'); };
    assert.equal(await (await emit('fetch','')).text(),studio);
  });
}
