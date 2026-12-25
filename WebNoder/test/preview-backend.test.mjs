import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../o/runtime/preview-bridge.js', import.meta.url), 'utf8');

function bridge() {
  // Execute the real bridge's fetch/channel setup without unrelated DOM/module
  // inspector machinery. Browser coverage is in browser/react-express-e2e.cjs.
  const posts = [];
  let connect;
  const parent = {};
  const window = {
    __WEBNODER_PREVIEW_CONFIG__: { port: 5173, path: '/', token: 'test', cookies: ['ui=frontend; Path=/'] },
    addEventListener(type, listener) { if (type === 'message') connect = listener; },
    removeEventListener() {},
  };
  const channel = {
    start() {},
    postMessage(message) {
      posts.push(message);
      queueMicrotask(() => channel.onmessage({ data: {
        id: message.id, status: 200, headers: { 'content-type': 'application/json' },
        body: new TextEncoder().encode(JSON.stringify({ port: message.port, method: message.method })),
        setCookies: ['backend=private; Path=/'],
      } }));
    },
  };
  const context = { window, parent, document: {}, location: { pathname: '/' }, URL, Request, Response,
    Headers, DOMException, Uint8Array, Map, Promise, setTimeout: (...args) => setTimeout(...args).unref(), clearTimeout };
  vm.runInNewContext(source.slice(0, source.indexOf('  const INSPECT_MAX')) + '\n})();', context);
  connect({ source: parent, data: { type: 'webnoder-preview', token: 'test' }, ports: [channel] });
  return { fetch: window.fetch, posts, window };
}

test('React fetch on another port using each loopback hostname is refused (NTF-147)', async () => {
  const b = bridge();
  for (const host of ['localhost', '127.0.0.1', '0.0.0.0', '[::1]']) {
    await assert.rejects(
      b.fetch('http://' + host + ':5000/api/items?limit=2', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'नमस्ते 🌍' }),
      }),
      /other ports are disabled/,
      host + ':5000 must be refused',
    );
  }
  const posts = b.posts.length;
  await b.fetch('/api/items?limit=2', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'नमस्ते 🌍' }),
  });
  assert.equal(b.posts.length, posts + 1, 'the mounted port still answers');
  assert.equal(b.posts.at(-1).port, 5173, 'relative URLs stay on the frontend port');
  assert.equal(b.posts.at(-1).path, '/api/items?limit=2');
  assert.deepEqual(JSON.parse(new TextDecoder().decode(b.posts.at(-1).body)), { text: 'नमस्ते 🌍' });
  assert.equal(b.posts.at(-1).headers.cookie, 'ui=frontend', 'frontend document cookies are attached to the mounted port');
});

test('Request objects keep the mounted port; other ports and external URLs stay blocked (NTF-147)', async () => {
  const b = bridge();
  await assert.rejects(
    b.fetch(new Request('http://localhost:5001/items', { method: 'PUT', body: 'changed' })),
    /other ports are disabled/,
  );
  for (const url of ['https://example.com/api', 'http://localhost.example.com:5000/', 'file:///etc/passwd', 'http://user:pass@localhost:5173/']) {
    await assert.rejects(b.fetch(url), /External preview requests are disabled/);
  }
  await b.fetch(new Request('http://localhost:5173/items', { method: 'PUT', body: 'changed' }));
  assert.equal(b.posts.at(-1).port, 5173);
  assert.equal(b.posts.at(-1).method, 'PUT');
  assert.equal(new TextDecoder().decode(b.posts.at(-1).body), 'changed');
  const before = b.posts.length;
  await assert.rejects(b.fetch('http://localhost:5173/items', { signal: AbortSignal.abort() }), { name: 'AbortError' });
  assert.equal(b.posts.length, before);
});


test('sandboxed preview Web Storage supports synchronous writes, reads and property access', () => {
  const b = bridge();
  const storage = b.window.localStorage;
  assert.equal(storage.getItem('missing'), null);
  storage.setItem('note', 'नमस्ते 🌍');
  assert.equal(storage.getItem('note'), 'नमस्ते 🌍');
  storage.count = 42;
  assert.equal(storage.count, '42');
  assert.equal(storage.length, 2);
  assert.deepEqual(Object.keys(storage), ['note', 'count']);
  assert.equal(storage.key(0), 'note');
  assert.equal(storage.key(9), null);
  assert.equal(b.window.sessionStorage.getItem('note'), null);
  delete storage.count;
  assert.equal(storage.getItem('count'), null);
  assert.equal(b.window.sessionStorage.length, 0);
  assert.throws(() => storage.setItem('too-large', 'x'.repeat(2 * 1024 * 1024)), { name: 'QuotaExceededError' });
  assert.equal(storage.getItem('too-large'), null);
  storage.clear();
  assert.equal(storage.length, 0);
});
