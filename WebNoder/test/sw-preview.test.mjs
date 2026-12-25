import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

/* The service worker serves preview ports by forwarding each request to the open IDE tab.
 * The worker is loaded for real; the browser parts (clients, caches, registration) are fakes
 * that only record what the worker asks for. */

const here = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(here, '..', 'o', 'site', 'coi-sw.js'), 'utf8');
const ORIGIN = 'https://ide.example.app';

function loadWorker({ windows, shellBody = 'shell', origin = ORIGIN, scope, userAgent }) {
  const listeners = {};
  const posted = [];
  const cache = { add: async () => {}, put: async () => {}, match: async () => undefined, keys: async () => [] };
  const self = {
    location: { origin },
    addEventListener: (type, fn) => { listeners[type] = fn; },
    skipWaiting: async () => {},
    clients: {
      claim: async () => {},
      matchAll: async () => windows.map(w => ({
        id: w.id,
        url: w.url,
        postMessage(message, transfer) { posted.push({ message, transfer, client: w }); if (w.answer) w.answer(message, transfer[0]); },
      })),
    },
    registration: { scope, unregister: async () => true },
    ...(userAgent ? { navigator: { userAgent } } : {}),
  };
  const sandbox = {
    self, Response, Request, Headers, URL, MessageChannel, TextEncoder, TextDecoder, setTimeout, clearTimeout,
    caches: { open: async () => cache, match: async () => undefined, keys: async () => [], delete: async () => true },
    fetch: async () => new Response(shellBody, { status: 200, headers: { 'content-type': 'text/html' } }),
    console,
  };
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: 'coi-sw.js' });
  const fetchEvent = (url, method = 'GET', body, extra = {}) => {
    const request = new Request(url, { method, body, headers: extra.headers });
    let answer;
    const event = { request, clientId: extra.clientId, resultingClientId: extra.resultingClientId, respondWith: promise => { answer = promise; } };
    listeners.fetch(event);
    return { event, answer: () => answer };
  };
  const messageEvent = (data, sourceId, sourceUrl = ORIGIN + '/') => {
    if (listeners.message) listeners.message({ data, source: sourceId ? { id: sourceId, url: sourceUrl } : null });
  };
  return { fetchEvent, messageEvent, posted };
}

const kernelTab = answer => ({
  url: ORIGIN + '/',
  answer(message, port) {
    const body = new TextEncoder().encode('<h1>' + message.method + ' ' + message.url + '</h1>');
    port.postMessage({ status: 200, statusMessage: 'OK', headers: { 'content-type': 'text/html; charset=utf-8' }, body });
  },
  ...answer,
});

test('a preview request is forwarded to the IDE tab with its port, path, method and headers, and the reply is returned', async () => {
  const tab = kernelTab();
  const worker = loadWorker({ windows: [tab] });
  const { answer } = worker.fetchEvent(ORIGIN + '/__webnoder_preview__/3000/hello?x=1');
  const response = await answer();
  assert.equal(response.status, 200);
  assert.equal(await response.text(), '<h1>GET /hello?x=1</h1>');
  assert.equal(response.headers.get('content-type'), 'text/html; charset=utf-8');
  assert.equal(response.headers.get('cross-origin-embedder-policy'), 'credentialless', 'isolation headers still apply');
  const sent = worker.posted[0].message;
  assert.equal(sent.type, 'webnoder-sw-http');
  assert.equal(sent.port, 3000);
  assert.equal(sent.url, '/hello?x=1');
  assert.equal(sent.method, 'GET');
});

test('a preview root maps to "/"', async () => {
  const worker = loadWorker({ windows: [kernelTab()] });
  const response = await worker.fetchEvent(ORIGIN + '/__webnoder_preview__/8080').answer();
  assert.equal(await response.text(), '<h1>GET /</h1>');
});

test('HEAD returns the status and headers without a body', async () => {
  const worker = loadWorker({ windows: [kernelTab()] });
  const response = await worker.fetchEvent(ORIGIN + '/__webnoder_preview__/3000/page', 'HEAD').answer();
  assert.equal(response.status, 200);
  assert.equal(await response.text(), '');
});

test('without an open IDE tab the preview says so instead of hanging', async () => {
  const worker = loadWorker({ windows: [{ url: ORIGIN + '/__webnoder_preview__/3000/' }] });
  const response = await worker.fetchEvent(ORIGIN + '/__webnoder_preview__/3000/').answer();
  assert.equal(response.status, 503);
  assert.match(await response.text(), /Open the WebNoder IDE tab/);
});

test('an error from the IDE tab becomes a 502 with the reason', async () => {
  const failing = { url: ORIGIN + '/', answer(message, port) { port.postMessage({ error: 'ECONNREFUSED: nothing listens on port 3000' }); } };
  const worker = loadWorker({ windows: [failing] });
  const response = await worker.fetchEvent(ORIGIN + '/__webnoder_preview__/3000/').answer();
  assert.equal(response.status, 502);
  assert.match(await response.text(), /ECONNREFUSED/);
});

test('invalid preview ports are rejected without contacting the IDE', async () => {
  const worker = loadWorker({ windows: [kernelTab()] });
  const response = await worker.fetchEvent(ORIGIN + '/__webnoder_preview__/70000/x').answer();
  assert.equal(response.status, 404);
  assert.equal(worker.posted.length, 0);
});

test('ordinary shell requests never reach the preview path', async () => {
  const worker = loadWorker({ windows: [kernelTab()], shellBody: 'the shell' });
  const response = await worker.fetchEvent(ORIGIN + '/index.html').answer();
  assert.equal(await response.text(), 'the shell');
  assert.equal(worker.posted.length, 0, 'the IDE tab must not be asked for shell files');
});

test('the IDE tab itself is never chosen as the preview client when only the preview tab is open', async () => {
  const previewTab = { url: ORIGIN + '/__webnoder_preview__/3000/', answer(message, port) { port.postMessage({ status: 200, headers: {}, body: new Uint8Array() }); } };
  const worker = loadWorker({ windows: [previewTab] });
  const response = await worker.fetchEvent(ORIGIN + '/__webnoder_preview__/3000/').answer();
  assert.equal(response.status, 503, 'a preview tab cannot answer its own request');
});

test('after a preview navigation claims a client, root-relative subresources reach the same virtual port', async () => {
  const tab = kernelTab();
  const worker = loadWorker({ windows: [tab] });
  await worker.fetchEvent(ORIGIN + '/__webnoder_preview__/3000/', 'GET', undefined, { resultingClientId: 'client-1' }).answer();
  assert.equal(worker.posted.length, 1);
  const response = await worker.fetchEvent(ORIGIN + '/src/main.ts', 'GET', undefined, { clientId: 'client-1' }).answer();
  assert.equal(await response.text(), '<h1>GET /src/main.ts</h1>');
  const sent = worker.posted.at(-1).message;
  assert.equal(sent.port, 3000);
  assert.equal(sent.url, '/src/main.ts');
});

test('an unclaimed client is never routed to a preview port', async () => {
  const tab = kernelTab();
  const worker = loadWorker({ windows: [tab] });
  await worker.fetchEvent(ORIGIN + '/__webnoder_preview__/3000/', 'GET', undefined, { resultingClientId: 'client-1' }).answer();
  await worker.fetchEvent(ORIGIN + '/src/main.ts', 'GET', undefined, { clientId: 'client-2' }).answer();
  assert.equal(worker.posted.length, 1, 'the IDE tab must not be asked for unclaimed clients');
});

test('an invalid port under the preview prefix is rejected even for a claimed client', async () => {
  const tab = kernelTab();
  const worker = loadWorker({ windows: [tab] });
  await worker.fetchEvent(ORIGIN + '/__webnoder_preview__/3000/', 'GET', undefined, { resultingClientId: 'client-1' }).answer();
  const response = await worker.fetchEvent(ORIGIN + '/__webnoder_preview__/70000/x', 'GET', undefined, { clientId: 'client-1' }).answer();
  assert.equal(response.status, 404);
  assert.equal(worker.posted.length, 1, 'an invalid port must not reach the IDE tab');
});

test('preview HTML documents get the iframe loader and WebSocket shim; other responses do not', async () => {
  const tab = kernelTab();
  const worker = loadWorker({ windows: [tab] });
  const doc = await worker.fetchEvent(ORIGIN + '/__webnoder_preview__/3000/', 'GET', undefined, { headers: { 'sec-fetch-dest': 'iframe' } }).answer();
  const text = await doc.text();
  assert.match(text, /__webnoderSwWsShim/);
  assert.match(text, /Powered by Beyoneer\.xyz/);
  assert.match(text, /previewLoading\.destroy\(\)/);
  assert.match(text, /BroadcastChannel\('webnoder-preview-ws'\)/);
  assert.equal(doc.headers.get('content-length'), null, 'stale content-length must be dropped');
  const plain = await worker.fetchEvent(ORIGIN + '/__webnoder_preview__/3000/', 'GET').answer();
  assert.equal(await plain.text(), '<h1>GET /</h1>', 'non-document responses pass through unchanged');
});

test('service-worker VirtualCookieJar isolates cookies per preview port and strips Set-Cookie from host headers', async () => {
  const seen = [];
  const tab = {
    url: ORIGIN + '/',
    answer(message, port) {
      seen.push({ port: message.port, url: message.url, cookie: message.headers.cookie || '' });
      if (message.url === '/login') {
        port.postMessage({ status: 200, headers: { 'content-type': 'text/plain', 'set-cookie': ['sid=p' + message.port + '; Path=/; HttpOnly', 'prefs=dark; Path=/'] }, body: new TextEncoder().encode('ok') });
      } else if (message.url === '/logout') {
        port.postMessage({ status: 200, headers: { 'content-type': 'text/plain', 'set-cookie': 'sid=; Path=/; Max-Age=0' }, body: new TextEncoder().encode('bye') });
      } else {
        port.postMessage({ status: 200, headers: { 'content-type': 'text/plain' }, body: new TextEncoder().encode('hi') });
      }
    },
  };
  const worker = loadWorker({ windows: [tab] });
  const loginRes = await worker.fetchEvent(ORIGIN + '/__webnoder_preview__/3000/login').answer();
  assert.equal(loginRes.headers.get('set-cookie'), null, 'Set-Cookie must not leak into IDE host origin');

  await worker.fetchEvent(ORIGIN + '/__webnoder_preview__/3000/me').answer();
  assert.match(seen[seen.length - 1].cookie, /sid=p3000/);
  assert.match(seen[seen.length - 1].cookie, /prefs=dark/);

  await worker.fetchEvent(ORIGIN + '/__webnoder_preview__/4000/me').answer();
  assert.equal(seen[seen.length - 1].cookie, '', 'cookies on port 3000 must never leak to port 4000');

  /* The IDE origin's own cookies (an HttpOnly SSO session) never reach project code (NTF-140). */
  await worker.fetchEvent(ORIGIN + '/__webnoder_preview__/4000/me', 'GET', undefined, { headers: { cookie: '__Host-webnoder-session=SECRET' } }).answer();
  assert.equal(seen[seen.length - 1].cookie, '', 'host cookies are dropped');
  await worker.fetchEvent(ORIGIN + '/__webnoder_preview__/3000/me', 'GET', undefined, { headers: { cookie: '__Host-webnoder-session=SECRET' } }).answer();
  assert.ok(!seen[seen.length - 1].cookie.includes('SECRET'), 'only the virtual jar is sent');
  assert.match(seen[seen.length - 1].cookie, /sid=p3000/);

  await worker.fetchEvent(ORIGIN + '/__webnoder_preview__/3000/logout').answer();
  await worker.fetchEvent(ORIGIN + '/__webnoder_preview__/3000/me').answer();
  assert.ok(!seen[seen.length - 1].cookie.includes('sid='), 'Max-Age=0 deletes sid');
  assert.match(seen[seen.length - 1].cookie, /prefs=dark/);
});

test('service-worker routes wildcard subdomain p<port>-<id> hostnames only when the configured preview origin matches', async () => {
  const subOrigin = 'https://p3005-alpha.preview.example.test';
  const mk = () => {
    const seen = [];
    const worker = loadWorker({
      origin: subOrigin,
      windows: [{
        id: 'ide',
        url: subOrigin + '/',
        answer(message, port) {
          seen.push(message);
          port.postMessage({ status: 200, headers: { 'content-type': 'text/html' }, body: new TextEncoder().encode('<html><head></head><body>sub</body></html>') });
        },
      }],
    });
    return { seen, worker };
  };
  // Without a configured pattern the subdomain rule is off (NTF-142): an IDE
  // served on a name that looks like p3005 keeps its own routing.
  const off = mk();
  const shell = await off.worker.fetchEvent(subOrigin + '/hello?a=1', 'GET', undefined, { headers: { 'sec-fetch-dest': 'iframe' } }).answer();
  assert.equal(off.seen.length, 0, 'unconfigured p-prefixed host must not reach the kernel');
  assert.notEqual(await shell.text(), '<html><head></head><body>sub</body></html>');
  // With the pattern configured the request routes to the matching port.
  const on = mk();
  on.worker.messageEvent({ type: 'webnoder-sw-open', port: 3005, previewOrigin: 'https://*.preview.example.test' }, 'ide', subOrigin + '/');
  const resp = await on.worker.fetchEvent(subOrigin + '/hello?a=1', 'GET', undefined, { headers: { 'sec-fetch-dest': 'iframe' } }).answer();
  assert.equal(resp.status, 200);
  assert.equal(on.seen[0].port, 3005);
  assert.equal(on.seen[0].url, '/hello?a=1');
  const html = await resp.text();
  assert.match(html, /__webnoderSwWsShim/);
});

test('service-worker routes subpath-scoped preview requests when hosted under a subdirectory', async () => {
  // The IDE registers coi-sw.js relative to itself, so its tab lives inside the scope.
  const tab = kernelTab({ url: ORIGIN + '/o/site/' });
  const worker = loadWorker({ windows: [tab], scope: ORIGIN + '/o/site/' });
  const response = await worker.fetchEvent(ORIGIN + '/o/site/__webnoder_preview__/3000/hello?x=1').answer();
  assert.equal(response.status, 200);
  assert.equal(await response.text(), '<h1>GET /hello?x=1</h1>');
});

test('service-worker rewrites 3xx Location headers to keep redirects on the preview route', async () => {
  const tab = {
    url: ORIGIN + '/',
    answer(message, port) {
      port.postMessage({ status: 302, statusMessage: 'Found', headers: { location: '/dashboard?ok=1' }, body: new Uint8Array() });
    },
  };
  const worker = loadWorker({ windows: [tab] });
  const response = await worker.fetchEvent(ORIGIN + '/__webnoder_preview__/3000/').answer();
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), '/__webnoder_preview__/3000/dashboard?ok=1');

  const absTab = {
    url: ORIGIN + '/',
    answer(message, port) {
      port.postMessage({ status: 307, statusMessage: 'Temporary Redirect', headers: { Location: 'http://localhost:3000/next' }, body: new Uint8Array() });
    },
  };
  const worker2 = loadWorker({ windows: [absTab] });
  const response2 = await worker2.fetchEvent(ORIGIN + '/__webnoder_preview__/3000/').answer();
  assert.equal(response2.headers.get('location'), '/__webnoder_preview__/3000/next');
});

test('claimed preview navigation propagates the virtual port to the resulting client', async () => {
  const tab = kernelTab();
  const worker = loadWorker({ windows: [tab] });
  await worker.fetchEvent(ORIGIN + '/__webnoder_preview__/3000/', 'GET', undefined, { resultingClientId: 'c-1' }).answer();
  await worker.fetchEvent(ORIGIN + '/about', 'GET', undefined, { clientId: 'c-1', resultingClientId: 'c-2' }).answer();
  const sub = await worker.fetchEvent(ORIGIN + '/about.js', 'GET', undefined, { clientId: 'c-2' }).answer();
  assert.equal(await sub.text(), '<h1>GET /about.js</h1>');
});

test('multi-tab kernelClient probes skip non-IDE tabs and route to the tab running the port', async () => {
  const nonIde = { id: 'tab-non-ide', url: ORIGIN + '/docs.html' };
  const idleIde = {
    id: 'tab-idle',
    url: ORIGIN + '/',
    answer(message, port) {
      if (message.type === 'webnoder-sw-probe') { port.postMessage({ ok: true, hasPort: false }); return; }
      port.postMessage({ status: 500, headers: {}, body: new TextEncoder().encode('WRONG_IDLE_TAB') });
    },
  };
  const activeIde = {
    id: 'tab-active',
    url: ORIGIN + '/',
    answer(message, port) {
      if (message.type === 'webnoder-sw-probe') { port.postMessage({ ok: true, hasPort: message.port === 3000 }); return; }
      port.postMessage({ status: 200, headers: { 'content-type': 'text/plain' }, body: new TextEncoder().encode('FROM_ACTIVE_TAB') });
    },
  };
  const worker = loadWorker({ windows: [nonIde, idleIde, activeIde] });
  const response = await worker.fetchEvent(ORIGIN + '/__webnoder_preview__/3000/').answer();
  assert.equal(await response.text(), 'FROM_ACTIVE_TAB');

  const secondActive = {
    id: 'tab-second',
    url: ORIGIN + '/',
    answer(message, port) {
      if (message.type === 'webnoder-sw-probe') { port.postMessage({ ok: true, hasPort: message.port === 3000 }); return; }
      port.postMessage({ status: 200, headers: { 'content-type': 'text/plain' }, body: new TextEncoder().encode('FROM_SECOND_TAB') });
    },
  };
  const worker2 = loadWorker({ windows: [activeIde, secondActive] });
  worker2.messageEvent({ type: 'webnoder-sw-open', port: 3000 }, 'tab-second');
  const response2 = await worker2.fetchEvent(ORIGIN + '/__webnoder_preview__/3000/').answer();
  assert.equal(await response2.text(), 'FROM_SECOND_TAB');

  // A preview page (untrusted app code on this origin) cannot claim routing.
  const worker3 = loadWorker({ windows: [activeIde, secondActive] });
  worker3.messageEvent({ type: 'webnoder-sw-open', port: 3000 }, 'tab-second', ORIGIN + '/__webnoder_preview__/3000/');
  worker3.messageEvent({ type: 'webnoder-sw-open', port: 3000 }, 'tab-second', ORIGIN + '/?webnoder-preview=1&port=3000');
  worker3.messageEvent({ type: 'webnoder-sw-open', port: 3000 }, 'tab-second', 'https://elsewhere.example/');
  const response3 = await worker3.fetchEvent(ORIGIN + '/__webnoder_preview__/3000/').answer();
  assert.equal(await response3.text(), 'FROM_ACTIVE_TAB');
});

test('popup viewer windows (?webnoder-preview=1) are excluded from kernel selection', async () => {
  const popupTab = {
    id: 'tab-popup',
    url: ORIGIN + '/?webnoder-preview=1&port=3000&path=%2F',
    answer(_msg, port) {
      port.postMessage({ status: 500, headers: {}, body: new TextEncoder().encode('WRONG_POPUP_TAB') });
    },
  };
  const ideTab = {
    id: 'tab-ide',
    url: ORIGIN + '/',
    answer(message, port) {
      if (message.type === 'webnoder-sw-probe') { port.postMessage({ ok: true, hasPort: true }); return; }
      port.postMessage({ status: 200, headers: { 'content-type': 'text/plain' }, body: new TextEncoder().encode('FROM_IDE_TAB') });
    },
  };
  const worker = loadWorker({ windows: [popupTab, ideTab] });
  const response = await worker.fetchEvent(ORIGIN + '/__webnoder_preview__/3000/').answer();
  assert.equal(await response.text(), 'FROM_IDE_TAB');
});



test('WebKit gets COEP require-corp for preview documents (it does not implement credentialless)', async () => {
  const safari = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Safari/605.1.15';
  const iosChrome = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/159.0 Mobile/15E148 Safari/604.1';
  const chrome = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36';
  const firefox = 'Mozilla/5.0 (X11; Linux x86_64; rv:159.0) Gecko/20100101 Firefox/159.0';
  for (const [userAgent, expected] of [[safari, 'require-corp'], [iosChrome, 'require-corp'], [chrome, 'credentialless'], [firefox, 'credentialless']]) {
    const worker = loadWorker({ windows: [kernelTab()], userAgent });
    const response = await worker.fetchEvent(ORIGIN + '/__webnoder_preview__/3000/').answer();
    assert.equal(response.headers.get('cross-origin-embedder-policy'), expected, userAgent);
    assert.equal(response.headers.get('cross-origin-resource-policy'), 'cross-origin');
  }
});
