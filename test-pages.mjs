import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const file = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const worker = file('sw.js');
const studio = file('index.html');
const classic = file('classic.html');

test('The Pages entry point is Jam Studio and the previous app is reachable', () => {
  assert.match(studio, /<title>Music &amp; Beats · Jam Studio<\/title>/);
  assert.match(studio, /href="\.\/classic\.html"/);
  assert.match(studio, /serviceWorker\.register\('\.\/sw.js'/);
  assert.match(classic, /mb-booting/);
  for (const [,path] of classic.matchAll(/(?:src|href)="([^"#]+)"/g)) {
    if (!path.includes(':')) assert(file(path.split('?')[0]).length > 0, path);
  }
  const {id, scope, start_url, icons} = JSON.parse(file('manifest.webmanifest'));
  assert.deepEqual([id,scope,start_url], ['./','./','./']);
  for (const icon of icons) assert(file(icon.src).includes('<svg'));
  for (const code of [file('update-guard.js'), worker])
    assert(code.includes(JSON.parse(file('build-version.json')).build));
});

for (const scope of ['https://jedix420.github.io/musicandbeats/', 'https://example.com/']) {
  test('Studio and Classic keep separate offline routes at ' + scope, async () => {
    const handlers = {};
    const store = new Map();
    const cache = {
      addAll: async requests => {
        for (const req of requests) store.set(req.url, new Response(file(req.url.slice(scope.length))));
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
      return new Response(file(new URL(req.url).pathname.slice(new URL(scope).pathname.length)));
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
    assert.equal(store.size,3);
    assert.equal(await (await emit('fetch','?ref=music')).text(), studio);
    online = true;
    assert.equal(await (await emit('fetch','classic.html')).text(),classic);
    await emit('fetch','v39.js');
    online = false;
    assert.equal(await (await emit('fetch','classic.html?again')).text(),classic);
    assert.equal(await (await emit('fetch','v39.js')).text(),file('v39.js'));
    assert.equal(await (await emit('fetch','index.html')).text(),studio);
    assert.equal(await (await emit('fetch','')).text(),studio);
    assert.equal(await emit('fetch','other.html'),undefined);
  });
}
