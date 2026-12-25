/* Server-side registry proxy, and the whole private-registry chain without a
 * browser: SSO session -> SDK relay (real SDK code) -> registry proxy ->
 * token-protected upstream -> the real installer. */
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { createRegistryProxy } from '../o/embed/registry-proxy.mjs';
import { createMemorySessionStore } from '../o/embed/sso.mjs';
import { createInstallerSandbox, installerSource, loadInstaller } from './helpers/installer-harness.mjs';

const tarAvailable = (() => { try { execFileSync('tar', ['--version'], { stdio: 'ignore' }); return true; } catch { return false; } })();
const TOKEN = 'corp-registry-token-SHOULD-NEVER-REACH-THE-BROWSER';

function makeTarball(name, version) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'webnoder-proxy-'));
  fs.mkdirSync(path.join(root, 'package'));
  fs.writeFileSync(path.join(root, 'package', 'package.json'), JSON.stringify({ name, version }));
  fs.writeFileSync(path.join(root, 'package', 'index.js'), 'module.exports = ' + JSON.stringify(name + '@' + version) + ';\n');
  execFileSync('tar', ['-czf', path.join(root, 'p.tgz'), '-C', root, 'package']);
  const bytes = fs.readFileSync(path.join(root, 'p.tgz'));
  fs.rmSync(root, { recursive: true, force: true });
  return bytes;
}

/** Upstream registry: requires the bearer token; can redirect tarballs to a "CDN". */
async function createUpstream({ redirectTarballsTo = null } = {}) {
  const seen = [];
  const packages = new Map();
  const add = (name, version) => { const bytes = tarAvailable ? makeTarball(name, version) : Buffer.from('x'); packages.set(name, { version, bytes, integrity: 'sha512-' + crypto.createHash('sha512').update(bytes).digest('base64') }); };
  add('@acme/ui', '1.4.0');
  add('internal-utils', '0.3.0');
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.split('?')[0]);
    seen.push({ url, method: req.method, authorization: req.headers.authorization || null, cookie: req.headers.cookie || null });
    if (url.startsWith('/cdn/')) { const pkg = packages.get(url.slice(5).replace('__', '/')); res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': pkg.bytes.length }).end(pkg.bytes); return; }
    if (req.headers.authorization !== 'Bearer ' + TOKEN) { res.writeHead(401, { 'www-authenticate': 'Bearer realm="corp"', 'set-cookie': 'upstream=1' }).end('{"error":"secret upstream detail"}'); return; }
    const tar = /^\/(.+)\/-\/[^/]+\.tgz$/.exec(url);
    if (tar && packages.has(tar[1])) {
      if (redirectTarballsTo) { res.writeHead(302, { location: redirectTarballsTo + '/cdn/' + tar[1].replace('/', '__') }).end(); return; }
      const pkg = packages.get(tar[1]);
      res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': pkg.bytes.length, 'set-cookie': 'leak=1' }).end(pkg.bytes);
      return;
    }
    const name = url.slice(1);
    const pkg = packages.get(name);
    if (!pkg) { res.writeHead(404).end('{}'); return; }
    const origin = 'http://' + req.headers.host;
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
      name, 'dist-tags': { latest: pkg.version },
      versions: { [pkg.version]: { name, version: pkg.version, dist: { tarball: origin + '/' + name + '/-/' + name.split('/').pop() + '-' + pkg.version + '.tgz', integrity: pkg.integrity } } },
    }));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  return { server, seen, origin: 'http://127.0.0.1:' + server.address().port };
}

/* A stand-in for createOidcAuth().authenticate: sessions by cookie. */
function cookieSessions() {
  const store = createMemorySessionStore();
  return {
    store,
    async authenticate(request) {
      const id = /(?:^|;\s*)sid=([^;]+)/.exec(request.headers.get('cookie') || '')?.[1];
      return id ? store.get(id) : null;
    },
  };
}

const APP = 'https://ide.acme.test';

test('proxy: requires a session, injects the token server-side and rewrites tarball URLs', async () => {
  const upstream = await createUpstream();
  try {
    const sessions = cookieSessions();
    await sessions.store.set('abc', { user: { sub: 'u1', email: 'ada@acme.test' } }, 60);
    const proxy = createRegistryProxy({ upstream: { url: upstream.origin, token: TOKEN }, authenticate: sessions.authenticate });

    const anonymous = await proxy.handle(new Request(APP + '/__webnoder__/registry/@acme%2fui'));
    assert.equal(anonymous.status, 401);
    assert.equal(upstream.seen.length, 0, 'no upstream request without a session');

    const auth = { cookie: 'sid=abc' };
    const packument = await proxy.handle(new Request(APP + '/__webnoder__/registry/@acme%2fui', { headers: auth }));
    assert.equal(packument.status, 200);
    assert.equal(packument.headers.get('cache-control'), 'private, max-age=300', 'packuments are cacheable now');
    const doc = await packument.json();
    const tarball = doc.versions['1.4.0'].dist.tarball;
    assert.ok(tarball.startsWith(APP + '/__webnoder__/registry/-/t/0/'), tarball);
    assert.equal(upstream.seen.at(-1).authorization, 'Bearer ' + TOKEN);
    assert.equal(upstream.seen.at(-1).cookie, null, 'browser cookies are not forwarded upstream');

    const tgz = await proxy.handle(new Request(tarball, { headers: auth }));
    assert.equal(tgz.status, 200);
    assert.equal(tgz.headers.get('set-cookie'), null, 'upstream cookies are stripped');
    assert.equal(tgz.headers.get('cross-origin-resource-policy'), 'same-origin');
    const bytes = new Uint8Array(await tgz.arrayBuffer());
    assert.equal('sha512-' + crypto.createHash('sha512').update(bytes).digest('base64'), doc.versions['1.4.0'].dist.integrity);

    const who = await (await proxy.handle(new Request(APP + '/__webnoder__/registry/-/whoami', { headers: auth }))).json();
    assert.equal(who.username, 'ada@acme.test');
    assert.equal((await proxy.handle(new Request(APP + '/__webnoder__/registry/-/ping', { headers: auth }))).status, 200);
    assert.equal(await proxy.handle(new Request(APP + '/somewhere-else')), null, 'other paths pass through');
  } finally { await new Promise(r => upstream.server.close(r)); }
});

test('proxy: read-only, no open proxy, no credential leaks, upstream auth errors are opaque', async () => {
  const cdn = await createUpstream();
  const upstream = await createUpstream({ redirectTarballsTo: cdn.origin.replace('127.0.0.1', 'localhost') });
  try {
    const proxy = createRegistryProxy({ upstream: { url: upstream.origin, token: TOKEN, tarballOrigins: [] }, allowAnonymous: true });
    for (const method of ['PUT', 'POST', 'DELETE']) assert.equal((await proxy.handle(new Request(APP + '/__webnoder__/registry/@acme%2fui', { method }))).status, 405);

    /* Forged tarball ids pointing anywhere but the upstream are refused. */
    const forged = Buffer.from('http://169.254.169.254/latest/meta-data').toString('base64url');
    assert.equal((await proxy.handle(new Request(APP + '/__webnoder__/registry/-/t/0/' + forged + '/x.tgz'))).status, 404);
    assert.equal((await proxy.handle(new Request(APP + '/__webnoder__/registry/-/t/7/' + forged + '/x.tgz'))).status, 404);
    for (const bad of ['../etc/passwd', '%2e%2e', '@ACME%2fui', 'UP%2f..%2fx', '@acme%2f..', '%40acme%2f%2e%2e']) { // unscoped capitals are legal legacy names (NTF-152)
      const response = await proxy.handle(new Request(APP + '/__webnoder__/registry/' + bad));
      assert.ok(response === null || response.status === 404, bad + ' is never served');
    }
    assert.equal(upstream.seen.length, 0, 'no malformed name reached the upstream');

    /* Cross-origin redirect (registry -> CDN): followed without the token. */
    const doc = await (await proxy.handle(new Request(APP + '/__webnoder__/registry/internal-utils'))).json();
    const tgz = await proxy.handle(new Request(doc.versions['0.3.0'].dist.tarball));
    assert.equal(tgz.status, 200);
    await tgz.arrayBuffer();
    const cdnHit = cdn.seen.find(r => r.url.startsWith('/cdn/'));
    assert.ok(cdnHit, 'the CDN served the tarball');
    assert.equal(cdnHit.authorization, null, 'the registry token is not replayed to the CDN origin');

    /* Wrong upstream credentials: 502 without upstream details. */
    const badProxy = createRegistryProxy({ upstream: { url: upstream.origin, token: 'wrong' }, allowAnonymous: true });
    const denied = await badProxy.handle(new Request(APP + '/__webnoder__/registry/@acme%2fui'));
    assert.equal(denied.status, 502);
    const text = await denied.text();
    assert.ok(text.includes('upstream_auth') && !text.includes('secret upstream detail'));
    assert.equal(denied.headers.get('www-authenticate'), null);

    assert.throws(() => createRegistryProxy({ upstream: upstream.origin }), /authenticate/, 'anonymous access must be an explicit choice');
    assert.throws(() => createRegistryProxy({ upstream: 'http://npm.acme.test/', allowAnonymous: true }), /https/);
    assert.throws(() => createRegistryProxy({ upstream: 'https://u:p@npm.acme.test/', allowAnonymous: true }), /credentials/);
  } finally {
    await new Promise(r => upstream.server.close(r));
    await new Promise(r => cdn.server.close(r));
  }
});

test('proxy: scope routing, per-user credentials and per-package authorization', async () => {
  const corp = await createUpstream();
  const pub = await createUpstream();
  try {
    const calls = [];
    const proxy = createRegistryProxy({
      upstream: { url: pub.origin, token: TOKEN },
      scopes: { '@acme': corp.origin },
      allowAnonymous: true,
      credentials: async ({ upstream, scope }) => { calls.push({ upstream, scope }); return scope === '@acme' ? { token: TOKEN } : null; },
      authorize: async (session, { name }) => name !== 'internal-utils',
    });
    assert.equal((await proxy.handle(new Request(APP + '/__webnoder__/registry/@acme%2fui'))).status, 200);
    assert.equal(corp.seen.length, 1);
    assert.equal(pub.seen.length, 0);
    assert.deepEqual(calls[0], { upstream: corp.origin + '/', scope: '@acme' });
    assert.equal((await proxy.handle(new Request(APP + '/__webnoder__/registry/internal-utils'))).status, 403);
    assert.equal(pub.seen.length, 0, 'denied packages never reach the upstream');
  } finally {
    await new Promise(r => corp.server.close(r));
    await new Promise(r => pub.server.close(r));
  }
});

function loadSdk(pageHref = APP + '/editor') {
  const source = fs.readFileSync(new URL('../o/embed/webnoder-kernel.js', import.meta.url), 'utf8');
  const context = {
    document: {}, setTimeout, clearTimeout, Uint8Array, ArrayBuffer, TextEncoder, TextDecoder, Promise, Error, TypeError, Object, Set, Map, URL,
    Response, Headers, Request, btoa, atob, unescape, encodeURIComponent, console, location: { href: pageHref }, crypto: globalThis.crypto,
    fetch: () => { throw new Error('the SDK must use hostFetch here'); },
  };
  context.window = context; context.globalThis = context;
  const api = vm.runInNewContext(source + '\n;WebNoderKernel;', context);
  return api;
}

test('end to end: SSO session -> SDK relay -> registry proxy -> private upstream -> installer', { skip: !tarAvailable, timeout: 60000 }, async () => {
  const upstream = await createUpstream();
  const sessions = cookieSessions();
  await sessions.store.set('sess-1', { user: { sub: 'u1', email: 'ada@acme.test' } }, 60);
  const proxy = createRegistryProxy({ upstream: { url: upstream.origin, token: TOKEN }, authenticate: sessions.authenticate });
  /* The host page's server: the proxy plus the app. */
  const app = http.createServer((req, res) => proxy.middleware(req, res, () => res.writeHead(404).end()));
  await new Promise(r => app.listen(0, '127.0.0.1', r));
  const appOrigin = 'http://127.0.0.1:' + app.address().port;
  try {
    const hostCalls = [];
    /* hostFetch stands in for the browser: same-origin requests carry the SSO cookie. */
    const hostFetch = (url, init) => { hostCalls.push({ url, init }); return fetch(url, { ...init, headers: { ...init.headers, ...(init.credentials === 'same-origin' ? { cookie: 'sid=sess-1' } : {}) } }); };
    const api = loadSdk(appOrigin + '/editor');
    const kernel = api.create({ loading: false, autostart: false, hostFetch, registries: { default: appOrigin + '/__webnoder__/registry/', lock: true } });
    const runtimeView = kernel._network.registries;
    assert.deepEqual(JSON.parse(JSON.stringify(runtimeView)), { default: appOrigin + '/__webnoder__/registry/', scopes: {}, relay: [appOrigin + '/__webnoder__/registry/'], lock: true, pageOrigin: appOrigin });

    /* The SDK channel; replies are routed back to the installer's kernelCall. */
    const waiting = new Map();
    kernel._channel = { postMessage(message) { if (message.type === 'registry-fetch-reply') { const w = waiting.get(message.id); waiting.delete(message.id); w(message); } }, close() {} };
    let seq = 0;
    const kernelCall = async (op, data) => {
      assert.equal(op, 'registry-fetch');
      const id = 'rf-' + ++seq;
      const reply = await new Promise(resolve => { waiting.set(id, resolve); kernel._receive({ type: 'registry-fetch', id, url: data.url, method: data.method, headers: data.headers }); });
      if (reply.error) throw Object.assign(new Error(reply.error), { code: reply.code });
      return { status: reply.status, statusMessage: reply.statusText, headers: reply.headers, body: reply.body };
    };

    /* The host's view also sets location.href to the app; registries must be absolute there. */
    const { source } = installerSource();
    const { sandbox, vfs, output } = createInstallerSandbox();
    sandbox.networkPolicy = { registries: runtimeView };
    sandbox.kernelCall = kernelCall;
    sandbox.kernelInfo = { pid: 1 };
    vfs.mkdirp('/project');
    vfs.writeFileSync('/project/package.json', JSON.stringify({ name: 'app', version: '1.0.0', dependencies: {} }));
    vfs.writeFileSync('/project/.npmrc', 'registry=https://evil.example.com/\n');
    const installer = loadInstaller(sandbox, source);
    await installer.npmInstall(['@acme/ui', 'internal-utils']);

    assert.equal(vfs.readFileSync('/project/node_modules/@acme/ui/index.js', 'utf8'), 'module.exports = "@acme/ui@1.4.0";\n');
    assert.equal(vfs.readFileSync('/project/node_modules/internal-utils/index.js', 'utf8'), 'module.exports = "internal-utils@0.3.0";\n');
    assert.ok(upstream.seen.length >= 4 && upstream.seen.every(r => r.authorization === 'Bearer ' + TOKEN), 'the proxy authenticated every upstream request');
    assert.ok(hostCalls.length >= 4 && hostCalls.every(c => c.init.credentials === 'same-origin' && !c.init.headers.authorization), 'the page sends only its session cookie, never a token');
    const lock = vfs.readFileSync('/project/package-lock.json', 'utf8');
    assert.ok(lock.includes(appOrigin + '/__webnoder__/registry/-/t/0/'), 'lockfile records proxy URLs');
    let everything = lock + output.join('');
    for (const entry of Object.values(vfs.state.FS)) if (!entry.d) everything += typeof entry.c === 'string' ? entry.c : Buffer.from(entry.c).toString('latin1');
    assert.equal(everything.includes(TOKEN), false, 'the registry token never enters the workspace');

    /* Without a session the proxy refuses and the installer reports it. */
    const { sandbox: s2, vfs: v2 } = createInstallerSandbox();
    const kernel2 = api.create({ loading: false, autostart: false, hostFetch: (url, init) => fetch(url, init), registries: { default: appOrigin + '/__webnoder__/registry/', lock: true } });
    kernel2._channel = kernel._channel;
    const kernelCall2 = async (op, data) => {
      const id = 'rf-' + ++seq;
      const reply = await new Promise(resolve => { waiting.set(id, resolve); kernel2._receive({ type: 'registry-fetch', id, url: data.url, method: data.method, headers: data.headers }); });
      return { status: reply.status, headers: reply.headers, body: reply.body };
    };
    s2.networkPolicy = { registries: kernel2._network.registries };
    s2.kernelCall = kernelCall2;
    s2.kernelInfo = { pid: 1 };
    v2.mkdirp('/project');
    v2.writeFileSync('/project/package.json', JSON.stringify({ name: 'app', version: '1.0.0', dependencies: {} }));
    await assert.rejects(loadInstaller(s2, source).npmInstall(['@acme/ui']), /HTTP 401.*host page's credentials/);
  } finally {
    await new Promise(r => app.close(r));
    await new Promise(r => upstream.server.close(r));
  }
});

test('SDK registries option: validation, relay defaults, CSP and credential refresh', async () => {
  const api = loadSdk();
  assert.throws(() => api.create({ loading: false, autostart: false, registries: { default: 'http://npm.acme.test/' } }), /https/);
  assert.throws(() => api.create({ loading: false, autostart: false, registries: { scopes: { acme: 'https://npm.acme.test/' } } }), /scope/);
  assert.throws(() => api.create({ loading: false, autostart: false, registries: { default: 'https://u:p@npm.acme.test/' } }), /credentials/);

  const k = api.create({ loading: false, autostart: false, registries: { default: '/__webnoder__/registry', scopes: { '@pub': 'https://mirror.example.com/npm' } } });
  assert.equal(k._network.registries.default, APP + '/__webnoder__/registry/');
  assert.deepEqual([...k._network.registries.relay], [APP + '/__webnoder__/registry/'], 'same-origin proxy is relayed; a credential-less CORS mirror is not');
  assert.equal(JSON.stringify(k._network).includes('token'), false);

  let calls = 0;
  const seen = [];
  const k2 = api.create({
    loading: false, autostart: false,
    hostFetch: async (url, init) => { seen.push(init.headers.authorization); return new Response(seen.length === 1 ? 'denied' : '{}', { status: seen.length === 1 ? 401 : 200 }); },
    registries: { scopes: { '@acme': 'https://npm.acme.test/' }, credentials: async ({ refresh }) => { calls++; return { token: refresh ? 'fresh' : 'stale' }; } },
  });
  const replies = [];
  k2._channel = { postMessage: m => replies.push(m), close() {} };
  k2._receive({ type: 'registry-fetch', id: 'a', url: 'https://npm.acme.test/@acme%2fui', method: 'GET', headers: {} });
  for (let i = 0; i < 50 && !replies.length; i++) await new Promise(r => setTimeout(r, 5));
  assert.equal(replies[0].status, 200);
  assert.deepEqual(seen, ['Bearer stale', 'Bearer fresh'], 'a 401 asks the provider for fresh credentials once');
  assert.equal(calls, 2);
  k2._receive({ type: 'registry-fetch', id: 'b', url: 'https://evil.example.com/x', method: 'GET', headers: {} });
  for (let i = 0; i < 50 && replies.length < 2; i++) await new Promise(r => setTimeout(r, 5));
  assert.match(replies[1].error, /outside the configured registries/);
  const posted = [];
  k2._channel = { postMessage: m => posted.push(m), close() {} };
  k2.setRegistries(null);
  assert.equal(posted[0].type, 'set-network');
  assert.equal(posted[0].network.registries, null, 'clearing registries reaches the kernel explicitly');
});

test('proxy: forged tarball ids on the upstream origin cannot reach other paths with the service token (NTF-136)', async () => {
  const upstream = await createUpstream();
  try {
    const base = upstream.origin + '/artifactory/api/npm/npm-private/';
    const proxy = createRegistryProxy({
      upstream: { url: base, token: TOKEN },
      allowAnonymous: true,
      authorize: (session, target) => target.scope === null || target.name.startsWith('@acme/'),
    });
    const id = href => Buffer.from(href).toString('base64url');
    for (const href of [
      upstream.origin + '/artifactory/api/repositories',
      upstream.origin + '/artifactory/api/npm/npm-secret1/@acme/x/-/x-1.0.0.tgz',
      base + '../npm-secret1/internal-utils/-/internal-utils-0.3.0.tgz',
      base + 'internal-utils/-/internal-utils-0.3.0.tgz?x=1',
      base + 'not-a-tarball',
    ]) {
      const response = await proxy.handle(new Request(APP + '/__webnoder__/registry/-/t/0/' + id(href) + '/x.tgz'));
      assert.equal(response.status, 404, href);
    }
    /* A valid-looking signature from another key is not trusted. */
    const fakeSig = id(base + 'whatever') + '.' + id('@acme/ui') + '.' + 'A'.repeat(24);
    assert.equal((await proxy.handle(new Request(APP + '/__webnoder__/registry/-/t/0/' + fakeSig.replace(id(base + 'whatever'), id(upstream.origin + '/artifactory/api/repositories')) + '/x.tgz'))).status, 404);
    assert.equal(upstream.seen.length, 0, 'no forged request reached the upstream');
    /* An unsigned standard tarball path under the registry (an older lockfile) still works, authorised by its real name. */
    await proxy.handle(new Request(APP + '/__webnoder__/registry/-/t/0/' + id(base + '@acme/ui/-/ui-1.4.0.tgz') + '/ui-1.4.0.tgz'));
    assert.equal(upstream.seen.length, 1, 'the standard tarball path was fetched');
    assert.equal(upstream.seen[0].url, '/artifactory/api/npm/npm-private/@acme/ui/-/ui-1.4.0.tgz');
  } finally { await new Promise(r => upstream.server.close(r)); }
});

test('proxy: tarballSecret must be long enough', () => {
  assert.throws(() => createRegistryProxy({ allowAnonymous: true, tarballSecret: 'short' }), /tarballSecret/);
});

test('SDK relay never reads the host page\'s own origin outside a registry base (NTF-135)', async () => {
  const api = loadSdk('https://ide.example/app/');
  const seen = [];
  const k = api.create({
    loading: false, autostart: false,
    hostFetch: async (url, init) => { seen.push({ url, credentials: init.credentials }); return new Response('{"apiKey":"PAGE-ORIGIN-SECRET"}', { status: 200 }); },
    registries: { default: '/__webnoder__/registry/', lock: true },
  });
  const replies = [];
  k._channel = { postMessage: m => replies.push(m), close() {} };
  const ask = async (id, url) => {
    k._receive({ type: 'registry-fetch', id, url, method: 'GET', headers: {} });
    for (let i = 0; i < 100 && !replies.some(r => r.id === id); i++) await new Promise(r => setTimeout(r, 5));
    return replies.find(r => r.id === id);
  };
  for (const [id, url] of [['a', 'https://ide.example/api/me/tokens'], ['b', 'https://ide.example/__webnoder__/registry/../../api/me/tokens'], ['c', 'https://ide.example/__webnoder__/registryX']]) {
    const reply = await ask(id, url);
    assert.match(String(reply.error), /outside the configured registries/, url);
  }
  assert.equal(seen.length, 0, 'nothing on the page origin outside the base was fetched');
  const ok = await ask('d', 'https://ide.example/__webnoder__/registry/left-pad');
  assert.equal(ok.status, 200);
  assert.deepEqual(seen, [{ url: 'https://ide.example/__webnoder__/registry/left-pad', credentials: 'same-origin' }]);
});
