/* Server-side npm registry proxy for WebNoder (no dependencies).
 *
 * The browser asks this server (same origin, session cookie) for packages; the
 * server adds the registry credentials and streams the answer back. Registry
 * tokens therefore never reach the browser, the workspace, or the lockfile,
 * and access follows your SSO session (see ./sso.mjs).
 *
 *   GET <basePath>/<name>          packument (tarball URLs rewritten to the proxy)
 *   GET <basePath>/-/t/<n>/<id>    tarball, streamed (byte ranges passed through)
 *   GET <basePath>/-/whoami        the signed-in user
 *   GET <basePath>/-/ping          health check
 * Writes (publish, unpublish, dist-tag, login) are refused.
 *
 * Browser side:
 *   new WebNoderKernel({ registries: { default: '/__webnoder__/registry/' } })
 */
import { jsonResponse, toNodeMiddleware } from './http-adapter.mjs';

/* Scoped names are lowercase. Unscoped names may carry capitals: npm still
 * serves legacy packages such as JSONStream and Base64, and they sit in many
 * dependency trees (NTF-152). Names are case-sensitive, so none is folded. */
const PACKAGE_NAME = /^(?:@[a-z0-9][a-z0-9._~-]*\/[a-z0-9._~-][a-z0-9._~-]*|[A-Za-z0-9._~-][A-Za-z0-9._~-]*)$/;
const SCOPE_NAME = /^@[a-z0-9][a-z0-9._~-]*$/;
const PASS_REQUEST_HEADERS = ['accept', 'range', 'if-none-match', 'if-modified-since', 'npm-command', 'user-agent'];
const PASS_RESPONSE_HEADERS = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'etag', 'last-modified'];

/* UTF-8 base64url through TextEncoder/TextDecoder, not the deprecated escape functions (NTF-172). */
function utf8Base64(text) {
  let bin = '';
  for (const byte of new TextEncoder().encode(text)) bin += String.fromCharCode(byte);
  return btoa(bin);
}
function b64url(text) { return utf8Base64(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function unb64url(text) {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) throw new Error('bad id');
  const value = text.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(value + '='.repeat((4 - (value.length % 4)) % 4));
  return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bin, ch => ch.charCodeAt(0)));
}
/* Tarball ids are signed so the proxy only fetches URLs it wrote into a
 * packument itself (NTF-136): a forged id cannot point the service token at
 * another repository or at the registry's management API. */
async function hmacKey(secret) {
  const raw = typeof secret === 'string' ? new TextEncoder().encode(secret) : secret;
  return globalThis.crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
}
async function signTarball(key, index, name, href) {
  const mac = new Uint8Array(await globalThis.crypto.subtle.sign('HMAC', key, new TextEncoder().encode(index + '\n' + name + '\n' + href)));
  let bin = '';
  for (let i = 0; i < 18; i++) bin += String.fromCharCode(mac[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
/** The package a standard npm tarball path belongs to (`<base><name>/-/<file>.tgz`), or null. */
function tarballPackageName(target, upstreamUrl) {
  const basePathname = new URL(upstreamUrl).pathname;
  if (target.search || target.hash || !target.pathname.startsWith(basePathname)) return null;
  const match = /^((?:@[^/]+\/)?[^/@][^/]*)\/-\/(?:@[^/]+\/)?[^/]+\.tgz$/.exec(target.pathname.slice(basePathname.length));
  if (!match) return null;
  let name;
  try { name = decodeURIComponent(match[1]); } catch { return null; }
  if (name.length > 214 || !PACKAGE_NAME.test(name) || name.split('/').some(part => part === '.' || part === '..')) return null;
  return name;
}
function isLoopback(hostname) { return ['localhost', '127.0.0.1', '[::1]', '::1'].includes(String(hostname).toLowerCase()); }

function normaliseUpstream(value, label) {
  const spec = typeof value === 'string' ? { url: value } : (value && typeof value === 'object' ? { ...value } : null);
  if (!spec || !spec.url) throw new TypeError('createRegistryProxy: ' + label + ' needs a registry URL.');
  let u;
  try { u = new URL(String(spec.url)); } catch { throw new TypeError('createRegistryProxy: ' + label + ' URL is invalid.'); }
  if (u.username || u.password) throw new TypeError('createRegistryProxy: put credentials in `token`/`basic`, not in the ' + label + ' URL.');
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && isLoopback(u.hostname))) throw new TypeError('createRegistryProxy: ' + label + ' must use https:// (http:// only for localhost).');
  u.search = ''; u.hash = '';
  if (!u.pathname.endsWith('/')) u.pathname += '/';
  const tarballOrigins = (spec.tarballOrigins || []).map(origin => new URL(origin).origin);
  return { label, url: u.href, origin: u.origin, tarballOrigins, token: spec.token, basic: spec.basic, username: spec.username, password: spec.password, headers: spec.headers };
}

function authorizationFor(creds) {
  if (!creds || typeof creds !== 'object') return {};
  const headers = {};
  if (typeof creds.token === 'string' && creds.token) headers.authorization = 'Bearer ' + creds.token;
  else if (typeof creds.basic === 'string' && creds.basic) headers.authorization = 'Basic ' + creds.basic;
  else if (typeof creds.username === 'string' && typeof creds.password === 'string') headers.authorization = 'Basic ' + utf8Base64(creds.username + ':' + creds.password);
  if (creds.headers && typeof creds.headers === 'object') {
    for (const [key, value] of Object.entries(creds.headers)) {
      const name = String(key).toLowerCase();
      if (/^(?:authorization|x-[a-z0-9-]+|npm-[a-z0-9-]+)$/.test(name)) headers[name] = String(value);
    }
  }
  return headers;
}

async function readLimited(response, limit) {
  const declared = Number(response.headers.get('content-length')) || 0;
  if (declared > limit) throw Object.assign(new Error('Registry response too large.'), { status: 502 });
  if (!response.body) return new Uint8Array(0);
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) { await reader.cancel().catch(() => {}); throw Object.assign(new Error('Registry response too large.'), { status: 502 }); }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { out.set(chunk, offset); offset += chunk.length; }
  return out;
}

/**
 * @param {object} options
 * @param {string|object} [options.upstream]   default registry (https://registry.npmjs.org/) as a URL or { url, token | basic | username+password | headers, tarballOrigins }
 * @param {Record<string,string|object>} [options.scopes]  per-scope registries, e.g. { '@acme': { url, token } }
 * @param {Function} [options.credentials]     async ({ upstream, session, request }) => { token | basic | headers } | null, for per-user or short-lived tokens
 * @param {Function} [options.authenticate]    async (request) => session | null, e.g. oidc.authenticate (required unless allowAnonymous)
 * @param {boolean}  [options.allowAnonymous]  serve without a session (only for trusted networks)
 * @param {Function} [options.authorize]       async (session, { name, scope, upstream }) => boolean, per-package access control
 * @param {string}   [options.tarballSecret]   shared key (32+ characters) for signed tarball ids when several proxy instances serve one site
 * @param {string}   [options.publicOrigin]    the site's public origin, used in rewritten tarball URLs (required with trustProxy)
 * @param {boolean}  [options.trustProxy]      read X-Forwarded-Proto/-Host (only behind a proxy that sets them)
 */
export function createRegistryProxy(options = {}) {
  if (typeof options.authenticate !== 'function' && options.allowAnonymous !== true) {
    throw new TypeError('createRegistryProxy: pass `authenticate` (for example oidc.authenticate) or `allowAnonymous: true`.');
  }
  /* Tarball links are written from publicOrigin, else from the request's own
   * origin. Behind a proxy that origin would come from X-Forwarded-Host, which
   * nothing checks, so trusting the proxy requires naming the origin (NTF-172). */
  let publicOrigin = null;
  if (options.publicOrigin !== undefined && options.publicOrigin !== null) {
    let parsed = null;
    try { parsed = new URL(String(options.publicOrigin)); } catch { /* reported below */ }
    if (!parsed || (parsed.protocol !== 'https:' && parsed.protocol !== 'http:')) throw new TypeError('createRegistryProxy: publicOrigin must be an http(s) URL such as https://ide.example.com.');
    publicOrigin = parsed.origin;
  }
  if (options.trustProxy && !publicOrigin) {
    throw new TypeError('createRegistryProxy: set `publicOrigin` (for example https://ide.example.com) when `trustProxy` is on; tarball URLs must not come from X-Forwarded-Host.');
  }
  const basePath = '/' + String(options.basePath || '/__webnoder__/registry').replace(/^\/+|\/+$/g, '');
  const fetchImpl = options.fetch || globalThis.fetch;
  const upstreams = [normaliseUpstream(options.upstream || 'https://registry.npmjs.org/', 'upstream')];
  const scopeIndex = Object.create(null);
  for (const [rawScope, spec] of Object.entries(options.scopes || {})) {
    const scope = String(rawScope).toLowerCase();
    if (!SCOPE_NAME.test(scope)) throw new TypeError('createRegistryProxy: invalid scope ' + rawScope + ' (expected "@org").');
    scopeIndex[scope] = upstreams.push(normaliseUpstream(spec, scope + ' registry')) - 1;
  }
  if (options.tarballSecret !== undefined && (typeof options.tarballSecret !== 'string' || options.tarballSecret.length < 32)) {
    throw new TypeError('createRegistryProxy: tarballSecret must be a string of at least 32 characters.');
  }
  /* A per-instance random key unless the deployment shares one: with several
   * instances behind a load balancer, set `tarballSecret` so ids written by
   * one instance verify on the others. Lockfiles written earlier keep working
   * for standard npm tarball paths, which are re-validated without a signature. */
  const tarballKey = hmacKey(options.tarballSecret || globalThis.crypto.getRandomValues(new Uint8Array(32)));
  const maxPackumentBytes = options.maxPackumentBytes || 64 * 1024 * 1024;
  const timeoutMs = options.timeoutMs || 120000;
  /* Bounded in-memory packument cache (NTF-153): an npm install asks for
   * hundreds of documents, and each upstream document is re-parsed and
   * re-serialized per request without this. Hard cap on entries and bytes,
   * plus a short TTL. */
  const packumentCache = new Map();
  const MAX_PACKUMENT_CACHE_ENTRIES = options.maxPackumentCacheEntries === undefined ? 256 : Number(options.maxPackumentCacheEntries);
  const MAX_PACKUMENT_CACHE_BYTES = 512 * 1024 * 1024;
  const PACKUMENT_TTL_MS = Number.isFinite(options.packumentTtlMs) ? Number(options.packumentTtlMs) : 5 * 60 * 1000;
  let packumentCacheBytes = 0;
  const cacheStore = (key, entry, bodyBytes) => {
    const existing = packumentCache.get(key);
    if (existing) packumentCacheBytes -= existing.bytes;
    if (packumentCache.size >= MAX_PACKUMENT_CACHE_ENTRIES) {
      const oldest = packumentCache.keys().next().value;
      const evicted = packumentCache.get(oldest);
      packumentCache.delete(oldest);
      if (evicted) packumentCacheBytes -= evicted.bytes;
    }
    while (packumentCacheBytes + bodyBytes > MAX_PACKUMENT_CACHE_BYTES && packumentCache.size) {
      const oldest = packumentCache.keys().next().value;
      const evicted = packumentCache.get(oldest);
      packumentCache.delete(oldest);
      if (evicted) packumentCacheBytes -= evicted.bytes;
    }
    packumentCache.set(key, entry);
    packumentCacheBytes += bodyBytes;
  };
  const cacheDrop = (key) => { const entry = packumentCache.get(key); if (entry) { packumentCacheBytes -= entry.bytes; packumentCache.delete(key); } };
  /* A small semaphore bounds concurrent upstream fetches (NTF-153). */
  const MAX_CONCURRENT_UPSTREAM_FETCHES = 32;
  let inFlight = 0;
  const waiters = [];
  const waitSlot = async () => {
    if (inFlight < MAX_CONCURRENT_UPSTREAM_FETCHES) { inFlight++; return; }
    await new Promise(resolve => waiters.push(resolve));
  };
  const releaseSlot = () => {
    const next = waiters.shift();
    if (next) next();
    else inFlight--;
  };

  async function credentialsFor(upstream, session, request) {
    const fixed = authorizationFor(upstream);
    if (typeof options.credentials !== 'function') return fixed;
    const dynamic = await options.credentials({ upstream: upstream.url, scope: upstream.label.startsWith('@') ? upstream.label.split(' ')[0] : null, session, request });
    return { ...fixed, ...authorizationFor(dynamic) };
  }

  /* Upstream fetch that never forwards credentials across origins. */
  async function upstreamFetch(url, headers, upstream, method) {
    let target = new URL(url);
    let sendHeaders = { ...headers };
    for (let hop = 0; hop < 6; hop++) {
      const response = await fetchImpl(target.href, { method, headers: sendHeaders, redirect: 'manual', signal: AbortSignal.timeout(timeoutMs) });
      if (![301, 302, 303, 307, 308].includes(response.status)) return response;
      const location = response.headers.get('location');
      await response.body?.cancel().catch(() => {});
      if (!location) return response;
      const next = new URL(location, target);
      if (next.protocol !== 'https:' && !(next.protocol === 'http:' && isLoopback(next.hostname))) throw Object.assign(new Error('Registry redirected to an insecure URL.'), { status: 502 });
      if (next.origin !== upstream.origin) {
        const { authorization, ...rest } = sendHeaders;
        sendHeaders = Object.fromEntries(Object.entries(rest).filter(([key]) => !key.startsWith('x-') && !key.startsWith('npm-')));
      }
      target = next;
    }
    throw Object.assign(new Error('Too many registry redirects.'), { status: 502 });
  }

  function forwardedHeaders(request) {
    const headers = {};
    for (const name of PASS_REQUEST_HEADERS) { const value = request.headers.get(name); if (value) headers[name] = value; }
    headers['accept-encoding'] = 'identity';
    return headers;
  }

  function relayResponse(response, extra = {}) {
    const headers = new Headers({ 'x-content-type-options': 'nosniff', 'cross-origin-resource-policy': 'same-origin', vary: 'cookie, authorization', ...extra });
    for (const name of PASS_RESPONSE_HEADERS) { const value = response.headers.get(name); if (value) headers.set(name, value); }
    return headers;
  }

  function upstreamError(response, what) {
    if (response.status === 404) return jsonResponse(404, { error: 'Not found' });
    if (response.status === 401 || response.status === 403) return jsonResponse(502, { error: 'upstream_auth', message: 'The registry rejected the proxy credentials for ' + what + '.' });
    if (response.status === 304) return new Response(null, { status: 304, headers: relayResponse(response, { 'cache-control': 'private, no-cache' }) });
    if (response.status === 429) return jsonResponse(503, { error: 'upstream_busy', message: 'The registry is rate limiting requests; retry shortly.' }, { 'retry-after': response.headers.get('retry-after') || '5' });
    return jsonResponse(502, { error: 'upstream_error', message: 'The registry answered HTTP ' + response.status + ' for ' + what + '.' });
  }

  async function servePackument(request, name, session) {
    const scope = name.startsWith('@') ? name.split('/')[0] : null;
    const index = scope && scopeIndex[scope] !== undefined ? scopeIndex[scope] : 0;
    const upstream = upstreams[index];
    if (typeof options.authorize === 'function' && !(await options.authorize(session, { name, scope, upstream: upstream.url }))) return jsonResponse(403, { error: 'forbidden', message: 'You do not have access to ' + name + '.' });
    const origin = publicOrigin || new URL(request.url).origin;
    const cacheKey = index + ':' + name;
    if (request.method === 'HEAD') {
      /* HEAD must not download or parse the packument (NTF-153). It forwards
       * the upstream's own headers, so If-None-Match/ETag flow through. */
      const auth = await credentialsFor(upstream, session, request);
      const headers = { ...forwardedHeaders(request), ...auth };
      headers.accept = 'application/vnd.npm.install-v1+json; q=1.0, application/json; q=0.8';
      delete headers.range;
      const upstreamResponse = await upstreamFetch(upstream.url + name.replace('/', '%2f'), headers, upstream, 'HEAD');
      await upstreamResponse.body?.cancel().catch(() => {});
      if (!upstreamResponse.ok) return upstreamError(upstreamResponse, name);
      return new Response(null, {
        status: 200,
        headers: relayResponse(upstreamResponse, { 'cache-control': 'private, max-age=60' }),
      });
    }
    const cached = packumentCache.get(cacheKey);
    if (cached && Date.now() - cached.fetchedAt < PACKUMENT_TTL_MS) {
      const maxAge = Math.floor(PACKUMENT_TTL_MS / 1000);
      const out = new Headers({ 'content-type': 'application/json', 'cache-control': 'private, max-age=' + maxAge, etag: cached.etag, 'x-content-type-options': 'nosniff', 'cross-origin-resource-policy': 'same-origin', vary: 'cookie, authorization' });
      const noneMatch = request.headers.get('if-none-match');
      if (noneMatch && noneMatch === cached.etag) return new Response(null, { status: 304, headers: out });
      return new Response(cached.body, { status: 200, headers: out });
    }
    await waitSlot();
    let response;
    try {
      const auth = await credentialsFor(upstream, session, request);
      const headers = { ...forwardedHeaders(request), ...auth };
      headers.accept = request.headers.get('accept') || 'application/vnd.npm.install-v1+json; q=1.0, application/json; q=0.8';
      delete headers.range;
      /* Forward the client's validator to the upstream; a 304 means we can
       * keep the client on its (valid) copy, without re-rewriting it. */
      if (request.headers.get('if-none-match')) headers['if-none-match'] = request.headers.get('if-none-match');
      response = await upstreamFetch(upstream.url + name.replace('/', '%2f'), headers, upstream, 'GET');
    } finally { releaseSlot(); }
    if (!response.ok) return upstreamError(response, name);
    const bytes = await readLimited(response, maxPackumentBytes);
    let doc;
    try { doc = JSON.parse(new TextDecoder().decode(bytes)); } catch { return jsonResponse(502, { error: 'upstream_error', message: 'The registry returned an invalid packument for ' + name + '.' }); }
    for (const version of Object.values(doc && doc.versions || {})) {
      const tarball = version && version.dist && version.dist.tarball;
      if (typeof tarball !== 'string') continue;
      let t;
      try { t = new URL(tarball); } catch { continue; }
      if (t.origin !== upstream.origin && !upstream.tarballOrigins.includes(t.origin)) continue;
      const file = (t.pathname.split('/').pop() || 'package.tgz').replace(/[^A-Za-z0-9._-]/g, '');
      const sig = await signTarball(await tarballKey, index, name, t.href);
      version.dist.tarball = origin + basePath + '/-/t/' + index + '/' + b64url(t.href) + '.' + b64url(name) + '.' + sig + '/' + file;
    }
    const body = JSON.stringify(doc);
    const etag = '"' + [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body)))].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32) + '"';
    cacheStore(cacheKey, { body, etag, bytes: body.length, fetchedAt: Date.now() }, body.length);
    const out = relayResponse(response, { 'content-type': 'application/json', 'cache-control': 'private, max-age=' + Math.floor(PACKUMENT_TTL_MS / 1000), etag });
    out.delete('content-length');
    return new Response(body, { status: 200, headers: out });
  }

  async function serveTarball(request, index, id, session) {
    const upstream = upstreams[index];
    if (!upstream) return jsonResponse(404, { error: 'Not found' });
    const [urlPart, namePart, sigPart] = id.split('.');
    let target, name = null;
    try { target = new URL(unb64url(urlPart)); } catch { return jsonResponse(404, { error: 'Not found' }); }
    /* Only the upstream's own origin (or origins it explicitly lists): no open proxy. */
    const sameOrigin = target.origin === upstream.origin;
    if (!sameOrigin && !upstream.tarballOrigins.includes(target.origin)) return jsonResponse(404, { error: 'Not found' });
    if (target.username || target.password) return jsonResponse(404, { error: 'Not found' });
    if (namePart && sigPart) {
      let claimed;
      try { claimed = unb64url(namePart); } catch { claimed = null; }
      if (claimed && timingSafeEqual(sigPart, await signTarball(await tarballKey, index, claimed, target.href))) name = claimed;
    }
    /* Unsigned (or signed by another instance): accept only a standard npm
     * tarball path under this upstream's registry path. */
    if (name === null) name = tarballPackageName(target, upstream.url);
    if (name === null) return jsonResponse(404, { error: 'Not found' });
    if (typeof options.authorize === 'function') {
      const scope = name.startsWith('@') ? name.split('/')[0] : null;
      if (!(await options.authorize(session, { name, scope, upstream: upstream.url }))) return jsonResponse(403, { error: 'forbidden' });
    }
    const auth = sameOrigin ? await credentialsFor(upstream, session, request) : {};
    const response = await upstreamFetch(target.href, { ...forwardedHeaders(request), ...auth }, upstream, request.method === 'HEAD' ? 'HEAD' : 'GET');
    if (!(response.status === 200 || response.status === 206)) return upstreamError(response, 'a tarball');
    return new Response(request.method === 'HEAD' ? null : response.body, {
      status: response.status,
      headers: relayResponse(response, { 'cache-control': 'private, max-age=600' }),
    });
  }

  async function handle(request) {
    const url = new URL(request.url);
    if (url.pathname !== basePath && !url.pathname.startsWith(basePath + '/')) return null;
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return jsonResponse(405, { error: 'method_not_allowed', message: 'This registry proxy is read-only; publish from CI or the registry itself.' }, { allow: 'GET, HEAD' });
    }
    let session = null;
    try {
      if (typeof options.authenticate === 'function') session = await options.authenticate(request);
      if (!session && options.allowAnonymous !== true) return jsonResponse(401, { error: 'unauthenticated', message: 'Sign in to install private packages.' });
      const rest = url.pathname.slice(basePath.length + 1);
      if (rest === '-/ping') return jsonResponse(200, {});
      if (rest === '-/whoami') {
        if (!session) return jsonResponse(401, { error: 'unauthenticated' });
        const user = session.user || session;
        return jsonResponse(200, { username: String(user.email || user.name || user.sub || 'user') });
      }
      const tarball = /^-\/t\/(\d{1,3})\/([A-Za-z0-9_-]{8,8192}(?:\.[A-Za-z0-9_-]{1,400}\.[A-Za-z0-9_-]{16,64})?)(?:\/[A-Za-z0-9._-]*)?$/.exec(rest);
      if (tarball) return await serveTarball(request, Number(tarball[1]), tarball[2], session);
      let name;
      try { name = decodeURIComponent(rest); } catch { name = null; }
      if (!name || name.length > 214 || !PACKAGE_NAME.test(name) || name.split('/').some(part => part === '.' || part === '..')) return jsonResponse(404, { error: 'Not found' });
      return await servePackument(request, name, session);
    } catch (error) {
      if (typeof options.onError === 'function') { try { options.onError(error); } catch { /* ignore */ } }
      const timedOut = error && (error.name === 'TimeoutError' || error.name === 'AbortError');
      return jsonResponse(timedOut ? 504 : (error && error.status) || 502, { error: 'upstream_unavailable', message: timedOut ? 'The registry did not answer in time.' : 'The registry could not be reached.' });
    }
  }

  return { handle, middleware: toNodeMiddleware(handle, { trustProxy: Boolean(options.trustProxy) }), basePath };
}
