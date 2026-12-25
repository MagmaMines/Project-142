import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

/* Cache policy and state persistence of o/site/coi-sw.js, with a working
 * in-memory Cache Storage (test/sw-preview.test.mjs covers preview routing). */

const source = fs.readFileSync(new URL('../o/site/coi-sw.js', import.meta.url), 'utf8');
const ORIGIN = 'https://ide.example.app';

function memoryCaches() {
  const stores = new Map();
  const keyOf = (request, ignoreSearch) => { const url = new URL(typeof request === 'string' ? request : request.url, ORIGIN); if (ignoreSearch) url.search = ''; return url.href; };
  const open = async name => {
    if (!stores.has(name)) stores.set(name, new Map());
    const entries = stores.get(name);
    return {
      put: async (request, response) => { entries.set(keyOf(request), { url: keyOf(request), body: await response.arrayBuffer(), status: response.status, headers: [...response.headers] }); },
      match: async (request, options = {}) => {
        const wanted = keyOf(request, options.ignoreSearch);
        for (const entry of entries.values()) if (keyOf(entry.url, options.ignoreSearch) === wanted) return new Response(entry.body.slice(0), { status: entry.status, headers: entry.headers });
        return undefined;
      },
      add: async () => {},
      keys: async () => [...entries.values()].map(entry => ({ url: entry.url })),
      delete: async request => entries.delete(keyOf(request)),
    };
  };
  return {
    stores,
    api: {
      open,
      match: async () => { throw new Error('global caches.match must not be used: it reads every cache on the origin'); },
      keys: async () => [...stores.keys()],
      delete: async name => stores.delete(name),
    },
  };
}

function loadWorker({ caches = memoryCaches(), network, windows = [], scope = ORIGIN + '/', onUnregister = () => {} } = {}) {
  const listeners = {};
  const fetched = [];
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type, fn) => { listeners[type] = fn; },
    skipWaiting: async () => {},
    clients: { claim: async () => {}, matchAll: async () => windows.map(w => ({ id: w.id, url: w.url, postMessage(message, transfer) { w.answer && w.answer(message, transfer[0]); } })) },
    registration: { scope, unregister: async () => { onUnregister(); return true; } },
  };
  const sandbox = {
    self, Response, Request, Headers, URL, MessageChannel, TextEncoder, TextDecoder, setTimeout, clearTimeout, console,
    caches: caches.api,
    fetch: async request => { fetched.push(request.url); return network(request); },
  };
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: 'coi-sw.js' });
  const pending = [];
  const fetchEvent = async (url, { method = 'GET', destination = '', mode, headers, clientId } = {}) => {
    const request = new Request(url, { method, headers });
    Object.defineProperty(request, 'destination', { value: destination });
    if (mode) Object.defineProperty(request, 'mode', { value: mode });
    let answer = null;
    listeners.fetch({ request, clientId, respondWith: promise => { answer = promise; }, waitUntil: promise => pending.push(promise) });
    const response = answer ? await answer : null;
    await Promise.all(pending.splice(0));
    return response;
  };
  const message = async (data, url = ORIGIN + '/') => {
    const replies = [];
    const waits = [];
    listeners.message({ data, source: { id: 'ide', url, postMessage: value => replies.push(value) }, waitUntil: promise => waits.push(promise) });
    await Promise.all(waits);
    return replies;
  };
  return { fetchEvent, message, fetched, caches };
}

const ok = (body, headers = {}) => new Response(body, { status: 200, headers: { 'content-type': 'text/plain', ...headers } });
const cachedUrls = caches => [...(caches.stores.get('webnoder-shell-v6') || new Map()).keys()];

test('API calls, non-GET, Authorization, no-store and out-of-scope requests are never cached', async () => {
  const worker = loadWorker({ scope: ORIGIN + '/ide/', network: request => ok('live ' + request.method + ' ' + new URL(request.url).pathname, request.url.includes('nostore') ? { 'cache-control': 'private, no-store' } : {}) });
  await worker.fetchEvent(ORIGIN + '/ide/api/user');                                         // fetch()/XHR: destination ''
  await worker.fetchEvent(ORIGIN + '/ide/api/save', { method: 'POST' });
  await worker.fetchEvent(ORIGIN + '/ide/app.js', { destination: 'script', headers: { authorization: 'Bearer x' } });
  await worker.fetchEvent(ORIGIN + '/ide/nostore.js', { destination: 'script' });
  await worker.fetchEvent(ORIGIN + '/other-app/app.js', { destination: 'script' });             // outside the worker scope
  await worker.fetchEvent(ORIGIN + '/ide/app.js.map', { destination: 'script' });
  assert.deepEqual(cachedUrls(worker.caches), []);
  const live = await worker.fetchEvent(ORIGIN + '/ide/api/user');
  assert.equal(await live.text(), 'live GET /ide/api/user', 'API responses always come from the network');
  assert.equal(live.headers.get('cross-origin-embedder-policy'), 'credentialless', 'network responses still carry isolation headers');
});

test('static assets are stale-while-revalidate by exact URL, so ?v= cache busting works', async () => {
  let version = 1;
  const worker = loadWorker({ network: request => ok('asset ' + new URL(request.url).search + ' build ' + version) });
  assert.equal(await (await worker.fetchEvent(ORIGIN + '/app.js?v=1', { destination: 'script' })).text(), 'asset ?v=1 build 1');
  assert.deepEqual(cachedUrls(worker.caches), [ORIGIN + '/app.js?v=1']);
  version = 2;
  assert.equal(await (await worker.fetchEvent(ORIGIN + '/app.js?v=1', { destination: 'script' })).text(), 'asset ?v=1 build 1', 'cached copy answers first');
  assert.equal(await (await worker.fetchEvent(ORIGIN + '/app.js?v=1', { destination: 'script' })).text(), 'asset ?v=1 build 2', 'then the revalidated copy');
  assert.equal(await (await worker.fetchEvent(ORIGIN + '/app.js?v=2', { destination: 'script' })).text(), 'asset ?v=2 build 2', 'a new ?v= is never answered from the old entry');
});

test('the cache is capped and never evicts the shell', async () => {
  const worker = loadWorker({ network: () => ok('x') });
  await worker.fetchEvent(ORIGIN + '/', { mode: 'navigate' });
  for (let i = 0; i < 110; i++) await worker.fetchEvent(ORIGIN + '/img/' + i + '.png', { destination: 'image' });
  const urls = cachedUrls(worker.caches);
  assert.equal(urls.length, 96);
  assert.ok(urls.includes(ORIGIN + '/'), 'shell kept');
  assert.ok(!urls.includes(ORIGIN + '/img/0.png') && urls.includes(ORIGIN + '/img/109.png'), 'oldest assets evicted first');
});

test('offline navigation falls back to this worker\'s shell cache only', async () => {
  let online = true;
  const worker = loadWorker({ network: () => { if (!online) throw new TypeError('offline'); return ok('<h1>shell</h1>', { 'content-type': 'text/html' }); } });
  await worker.fetchEvent(ORIGIN + '/', { mode: 'navigate' });
  online = false;
  const fallback = await worker.fetchEvent(ORIGIN + '/some/route?x=1', { mode: 'navigate' });
  assert.equal(await fallback.text(), '<h1>shell</h1>');
  const empty = loadWorker({ network: () => { throw new TypeError('offline'); } });
  const offline = await empty.fetchEvent(ORIGIN + '/', { mode: 'navigate' });
  assert.equal(offline.status, 503);
  assert.match(await offline.text(), /Offline/);
});

test('a same-origin window outside the worker scope is never chosen as the preview kernel', async () => {
  const seen = [];
  const outsider = { id: 'other-app', url: ORIGIN + '/other-app/', answer: (message, port) => { seen.push(message.type); port.postMessage({ status: 200, headers: {}, body: new Uint8Array() }); } };
  const worker = loadWorker({ scope: ORIGIN + '/ide/', windows: [outsider], network: () => ok('x') });
  const response = await worker.fetchEvent(ORIGIN + '/ide/__webnoder_preview__/3000/');
  assert.equal(response.status, 503);
  assert.match(await response.text(), /Open the WebNoder IDE tab/);
  assert.deepEqual(seen, [], 'the other application received no preview traffic');
});

test('preview cookies survive a worker restart (persistent, non-HttpOnly only) and can be cleared', async () => {
  const caches = memoryCaches();
  const cookieSeen = [];
  const kernel = { id: 'ide', url: ORIGIN + '/', answer(message, port) {
    cookieSeen.push(message.headers.cookie || '');
    port.postMessage({ status: 200, headers: message.url === '/login' ? { 'set-cookie': ['sid=abc; Path=/; Max-Age=3600', 'httponly=1; Max-Age=3600; HttpOnly', 'gone=1; Max-Age=0'] } : {}, body: new Uint8Array() });
  } };
  const first = loadWorker({ caches, windows: [kernel], network: () => ok('x') });
  await first.message({ type: 'webnoder-sw-open', port: 3000, ns: 'proj-a' });
  await first.fetchEvent(ORIGIN + '/__webnoder_preview__/3000/login');
  await first.fetchEvent(ORIGIN + '/__webnoder_preview__/3000/account');
  assert.equal(cookieSeen.at(-1), 'sid=abc; httponly=1', 'both cookies sent in the same worker');
  // The browser stops the idle worker; a fresh instance shares only Cache Storage.
  const second = loadWorker({ caches, windows: [kernel], network: () => ok('x') });
  await second.message({ type: 'webnoder-sw-open', port: 3000, ns: 'proj-a' });
  await second.fetchEvent(ORIGIN + '/__webnoder_preview__/3000/account');
  assert.equal(cookieSeen.at(-1), 'sid=abc', 'persistent non-HttpOnly cookie restored after restart');
  assert.ok(!cookieSeen.at(-1).includes('httponly'), 'HttpOnly cookies are never restored from storage (NTF-133)');
  await second.fetchEvent(ORIGIN + '/__webnoder_preview__/4000/');
  assert.equal(cookieSeen.at(-1), '', 'cookies stay per port');
  assert.equal(JSON.stringify(await second.message({ type: 'clear-preview-cookies', port: 3000 })), '[{"type":"preview-cookies-cleared"}]'); // vm realm: compare by value
  const third = loadWorker({ caches, windows: [kernel], network: () => ok('x') });
  await third.message({ type: 'webnoder-sw-open', port: 3000, ns: 'proj-a' });
  await third.fetchEvent(ORIGIN + '/__webnoder_preview__/3000/account');
  assert.equal(cookieSeen.at(-1), '', 'cleared cookies stay cleared across restarts');
});

test('preview cookies are namespaced by project, never shared across projects', async () => {
  const caches = memoryCaches();
  const cookieSeen = [];
  const kernel = { id: 'ide', url: ORIGIN + '/', answer(message, port) {
    cookieSeen.push(message.headers.cookie || '');
    port.postMessage({ status: 200, headers: message.url === '/login' ? { 'set-cookie': 'token=secret; Path=/; Max-Age=3600' } : {}, body: new Uint8Array() });
  } };
  // Project A logs in on port 3000.
  const worker = loadWorker({ caches, windows: [kernel], network: () => ok('x') });
  await worker.message({ type: 'webnoder-sw-open', port: 3000, ns: 'proj-a' });
  await worker.fetchEvent(ORIGIN + '/__webnoder_preview__/3000/login');
  // A fresh worker started for project B (same port, same origin) must not send project A's cookie.
  const other = loadWorker({ caches, windows: [kernel], network: () => ok('x') });
  await other.message({ type: 'webnoder-sw-open', port: 3000, ns: 'proj-b' });
  await other.fetchEvent(ORIGIN + '/__webnoder_preview__/3000/account');
  assert.equal(cookieSeen.at(-1), '', 'project B must not see project A cookies');
  // Project A is still isolated in its own namespace.
  await worker.fetchEvent(ORIGIN + '/__webnoder_preview__/3000/account');
  assert.equal(cookieSeen.at(-1), 'token=secret', 'project A keeps its own cookie');
});

test('install purges caches written under the previous (v5) policy', async () => {
  const caches = memoryCaches();
  await caches.api.open('webnoder-shell-v5');
  await caches.api.open('webnoder-preview-state-v1');
  const listeners = {};
  const sandbox = { self: { location: { origin: ORIGIN }, addEventListener: (t, f) => { listeners[t] = f; }, skipWaiting: async () => {}, clients: { claim: async () => {} }, registration: { scope: ORIGIN + '/' } }, caches: caches.api, Response, Request, Headers, URL, MessageChannel, setTimeout, clearTimeout, console, fetch: async () => ok('x') };
  vm.createContext(sandbox); vm.runInContext(source, sandbox);
  let done; listeners.install({ waitUntil: promise => { done = promise; } }); await done;
  assert.deepEqual([...caches.stores.keys()].sort(), ['webnoder-preview-state-v1', 'webnoder-shell-v6']);
});

test('control messages from preview pages or other origins are ignored', async () => {
  const unregistered = [];
  const worker = loadWorker({ onUnregister: () => unregistered.push(1), network: () => ok('<h1>shell</h1>', { 'content-type': 'text/html' }) });
  await worker.fetchEvent(ORIGIN + '/app.js', { destination: 'script' });
  const before = cachedUrls(worker.caches).length;
  assert.ok(before > 0, 'shell page was cached');
  for (const url of [ORIGIN + '/__webnoder_preview__/3000/', ORIGIN + '/?webnoder-preview=1&port=3000', 'https://evil.example/']) {
    for (const type of ['clear-cache', 'clear-preview-cookies', 'status', 'deregister', 'skip-waiting']) {
      assert.deepEqual(await worker.message({ type }, url), [], type + ' from ' + url + ' got a reply');
    }
  }
  assert.equal(cachedUrls(worker.caches).length, before, 'cache untouched');
  assert.equal(unregistered.length, 0, 'not unregistered');
  assert.equal((await worker.message({ type: 'status' }))[0].type, 'shell-status', 'the IDE itself is still answered');
});
