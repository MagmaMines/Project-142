/* WebNoder single sign-on helpers (server side, no dependencies).
 *
 *   createOidcAuth()      OpenID Connect Authorization Code + PKCE sign-in
 *                         (Okta, Microsoft Entra ID, Google Workspace, Auth0,
 *                         Keycloak, Ping, OneLogin, JumpCloud, ...), with
 *                         server-side sessions, group/domain rules, token
 *                         refresh and RP-initiated logout.
 *   createJwtHeaderAuth() Verifies the signed identity assertion an SSO edge
 *                         proxy adds to every request. This is how SAML IdPs
 *                         are supported: Cloudflare Access, Google IAP and
 *                         similar proxies terminate SAML (or OIDC) and forward
 *                         a JWT that is verified here against the proxy JWKS.
 *   createJwtVerifier()   The JWS/JWKS verifier both build on.
 *
 * Every helper exposes `handle(request) => Promise<Response|null>` for
 * web-standard servers (Next route handlers, Hono, Remix, Workers) and
 * `middleware` for Express / Connect / node:http. Tokens never reach the
 * browser: the browser only holds an opaque, HttpOnly session cookie.
 */
import { jsonResponse, toNodeMiddleware } from './http-adapter.mjs';

let webcrypto = globalThis.crypto;
if (!webcrypto || !webcrypto.subtle) webcrypto = (await import('node:crypto')).webcrypto;
const subtle = webcrypto.subtle;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

/* ---------- encoding ---------- */
export function base64UrlEncode(bytes) {
  let binary = '';
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < view.length; i++) binary += String.fromCharCode(view[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function base64UrlDecode(text) {
  const value = String(text).replace(/-/g, '+').replace(/_/g, '/');
  if (/[^A-Za-z0-9+/]/.test(value)) throw ssoError('ERR_JWT_MALFORMED', 'Invalid base64url data.');
  const binary = atob(value + '='.repeat((4 - (value.length % 4)) % 4));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}
export function randomToken(bytes = 32) {
  const buffer = new Uint8Array(bytes);
  webcrypto.getRandomValues(buffer);
  return base64UrlEncode(buffer);
}
function ssoError(code, message, status = 401) { return Object.assign(new Error(message), { code, status }); }
function trimSlash(value) { return String(value || '').replace(/\/+$/, ''); }
function isLoopback(hostname) { return ['localhost', '127.0.0.1', '[::1]', '::1'].includes(String(hostname).toLowerCase()); }
function requireSecureUrl(value, label) {
  let u;
  try { u = new URL(value); } catch { throw new TypeError(label + ' must be an absolute URL.'); }
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && isLoopback(u.hostname))) throw new TypeError(label + ' must use https:// (http:// only for localhost).');
  return u;
}

/* ---------- JWS / JWKS ---------- */
const JWS_ALGORITHMS = {
  RS256: { kty: 'RSA', importAlg: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, verifyAlg: { name: 'RSASSA-PKCS1-v1_5' } },
  RS384: { kty: 'RSA', importAlg: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-384' }, verifyAlg: { name: 'RSASSA-PKCS1-v1_5' } },
  RS512: { kty: 'RSA', importAlg: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-512' }, verifyAlg: { name: 'RSASSA-PKCS1-v1_5' } },
  PS256: { kty: 'RSA', importAlg: { name: 'RSA-PSS', hash: 'SHA-256' }, verifyAlg: { name: 'RSA-PSS', saltLength: 32 } },
  PS384: { kty: 'RSA', importAlg: { name: 'RSA-PSS', hash: 'SHA-384' }, verifyAlg: { name: 'RSA-PSS', saltLength: 48 } },
  PS512: { kty: 'RSA', importAlg: { name: 'RSA-PSS', hash: 'SHA-512' }, verifyAlg: { name: 'RSA-PSS', saltLength: 64 } },
  ES256: { kty: 'EC', crv: 'P-256', importAlg: { name: 'ECDSA', namedCurve: 'P-256' }, verifyAlg: { name: 'ECDSA', hash: 'SHA-256' } },
  ES384: { kty: 'EC', crv: 'P-384', importAlg: { name: 'ECDSA', namedCurve: 'P-384' }, verifyAlg: { name: 'ECDSA', hash: 'SHA-384' } },
  ES512: { kty: 'EC', crv: 'P-521', importAlg: { name: 'ECDSA', namedCurve: 'P-521' }, verifyAlg: { name: 'ECDSA', hash: 'SHA-512' } },
  EdDSA: { kty: 'OKP', crv: 'Ed25519', importAlg: { name: 'Ed25519' }, verifyAlg: { name: 'Ed25519' } },
};
const DEFAULT_ALGORITHMS = Object.keys(JWS_ALGORITHMS);
// Upper bound on keys tried for one token without a `kid` (a JWKS rarely has more than 2-3).
const MAX_KEY_CANDIDATES = 8;

export function decodeJwt(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3 || parts.some(part => !part && part !== parts[2])) throw ssoError('ERR_JWT_MALFORMED', 'Malformed JWT.');
  let header, payload;
  try {
    header = JSON.parse(decoder.decode(base64UrlDecode(parts[0])));
    payload = JSON.parse(decoder.decode(base64UrlDecode(parts[1])));
  } catch { throw ssoError('ERR_JWT_MALFORMED', 'Malformed JWT.'); }
  if (!header || typeof header !== 'object' || !payload || typeof payload !== 'object' || Array.isArray(payload)) throw ssoError('ERR_JWT_MALFORMED', 'Malformed JWT.');
  return { header, payload, signingInput: parts[0] + '.' + parts[1], signature: parts[2] ? base64UrlDecode(parts[2]) : new Uint8Array(0) };
}

/**
 * Verifies compact JWS tokens against a JWKS endpoint and validates the
 * registered claims. Only asymmetric algorithms are accepted ("none" and HMAC
 * are always rejected), keys are matched by `kid`/`kty`/`alg`/`use`, and an
 * unknown `kid` triggers at most one JWKS refresh per minute (key rotation).
 */
export function createJwtVerifier(options = {}) {
  const issuer = options.issuer ? String(options.issuer) : null;
  const audiences = options.audience === undefined ? [] : [].concat(options.audience).map(String);
  const algorithms = (options.algorithms || DEFAULT_ALGORITHMS).filter(alg => JWS_ALGORITHMS[alg]);
  const tolerance = Number.isFinite(options.clockToleranceSeconds) ? options.clockToleranceSeconds : 60;
  const maxAge = Number.isFinite(options.maxTokenAgeSeconds) ? options.maxTokenAgeSeconds : null;
  const fetchImpl = options.fetch || globalThis.fetch;
  const now = options.now || (() => Date.now());
  let jwksUri = options.jwksUri ? requireSecureUrl(options.jwksUri, 'jwksUri').href : null;
  const resolveJwksUri = options.resolveJwksUri || null;
  let cache = { keys: [], fetchedAt: 0 };
  let inflight = null;
  const imported = new Map();

  async function loadKeys(force) {
    const age = now() - cache.fetchedAt;
    if (!force && cache.keys.length && age < 3600000) return cache.keys;
    if (force && age < 60000 && cache.keys.length) return cache.keys;
    if (!inflight) {
      inflight = (async () => {
        if (!jwksUri && resolveJwksUri) jwksUri = requireSecureUrl(await resolveJwksUri(), 'jwks_uri').href;
        if (!jwksUri) throw ssoError('ERR_JWKS', 'No JWKS endpoint configured.', 500);
        const response = await fetchImpl(jwksUri, { headers: { accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(15000) });
        if (!response.ok) throw ssoError('ERR_JWKS', 'JWKS endpoint returned HTTP ' + response.status + '.', 503);
        const body = await response.json();
        const keys = Array.isArray(body && body.keys) ? body.keys.filter(key => key && typeof key === 'object' && typeof key.kty === 'string') : [];
        cache = { keys, fetchedAt: now() };
        imported.clear();
        return keys;
      })().finally(() => { inflight = null; });
    }
    return inflight;
  }

  /* Every key that may have signed the token. Without a `kid` that is each key
   * of the right type, and all of them are tried (NTF-164): during a rotation
   * the JWKS holds the old and the new key, and either may be the signer. */
  async function keysFor(header, forceRefresh) {
    const spec = JWS_ALGORITHMS[header.alg];
    const keys = await loadKeys(forceRefresh);
    const candidates = keys.filter(key => key.kty === spec.kty
      && (!spec.crv || key.crv === spec.crv)
      && (!key.alg || key.alg === header.alg)
      && (!key.use || key.use === 'sig')
      && (!header.kid || key.kid === header.kid));
    if (!candidates.length) return null;
    return candidates.slice(0, MAX_KEY_CANDIDATES).map(jwk => {
      const cacheKey = header.alg + '|' + (jwk.kid || '') + '|' + JSON.stringify([jwk.n, jwk.x, jwk.y]);
      if (!imported.has(cacheKey)) {
        const { kty, n, e, crv, x, y } = jwk;
        const pending = subtle.importKey('jwk', { kty, n, e, crv, x, y, ext: true }, spec.importAlg, false, ['verify']);
        pending.catch(() => {});
        imported.set(cacheKey, pending);
      }
      return imported.get(cacheKey);
    });
  }

  return {
    async verify(token, expectations = {}) {
      const { header, payload, signingInput, signature } = decodeJwt(token);
      if (typeof header.alg !== 'string' || !algorithms.includes(header.alg)) throw ssoError('ERR_JWT_ALG', 'JWT algorithm is not allowed: ' + String(header.alg));
      if (header.crit !== undefined) throw ssoError('ERR_JWT_CRIT', 'JWT uses unsupported critical header parameters.');
      let keys = await keysFor(header, false);
      if (!keys) keys = await keysFor(header, true);
      if (!keys) throw ssoError('ERR_JWT_KEY', 'No signing key matches this JWT.');
      const data = encoder.encode(signingInput);
      let valid = false;
      for (const pending of keys) {
        let key;
        try { key = await pending; } catch { continue; } // a malformed JWK in the set does not hide the others
        if (await subtle.verify(JWS_ALGORITHMS[header.alg].verifyAlg, key, signature, data)) { valid = true; break; }
      }
      if (!valid) throw ssoError('ERR_JWT_SIGNATURE', 'JWT signature is invalid.');
      const t = Math.floor(now() / 1000);
      const expectedIssuer = expectations.issuer || issuer;
      if (expectedIssuer && trimSlash(payload.iss) !== trimSlash(expectedIssuer)) throw ssoError('ERR_JWT_CLAIM', 'JWT issuer mismatch.');
      const expectedAudiences = expectations.audience ? [].concat(expectations.audience).map(String) : audiences;
      if (expectedAudiences.length) {
        const aud = [].concat(payload.aud === undefined ? [] : payload.aud).map(String);
        if (!aud.some(value => expectedAudiences.includes(value))) throw ssoError('ERR_JWT_CLAIM', 'JWT audience mismatch.');
      }
      if (typeof payload.exp !== 'number' || payload.exp + tolerance < t) throw ssoError('ERR_JWT_EXPIRED', 'JWT has expired.');
      if (payload.nbf !== undefined && (typeof payload.nbf !== 'number' || payload.nbf - tolerance > t)) throw ssoError('ERR_JWT_CLAIM', 'JWT is not yet valid.');
      if (payload.iat !== undefined && (typeof payload.iat !== 'number' || payload.iat - tolerance > t)) throw ssoError('ERR_JWT_CLAIM', 'JWT was issued in the future.');
      if (maxAge !== null && (typeof payload.iat !== 'number' || t - payload.iat > maxAge + tolerance)) throw ssoError('ERR_JWT_EXPIRED', 'JWT is older than the allowed maximum age.');
      if (expectations.nonce !== undefined && payload.nonce !== expectations.nonce) throw ssoError('ERR_JWT_CLAIM', 'JWT nonce mismatch.');
      return payload;
    },
    async refresh() { return loadKeys(true); },
  };
}

/* ---------- sessions ---------- */
/** In-memory session store with TTL. Use a shared store (Redis, a database) when running more than one server instance. */
export function createMemorySessionStore({ maxEntries = 100000, maxPendingLogins = 10000 } = {}) {
  /* Sign-in transactions (`tx:` records, written by every anonymous /login)
   * live in their own bounded map, so a flood of /login requests can only
   * evict other pending logins, never a signed-in user's session (NTF-139). */
  const sessions = new Map();
  const pending = new Map();
  const mapFor = id => (String(id).startsWith('tx:') ? pending : sessions);
  const sweep = map => { const t = Date.now(); for (const [key, entry] of map) if (entry.expires <= t) map.delete(key); };
  return {
    async get(id) { const map = mapFor(id); const entry = map.get(id); if (!entry) return null; if (entry.expires <= Date.now()) { map.delete(id); return null; } return entry.value; },
    async set(id, value, ttlSeconds) {
      const map = mapFor(id);
      const limit = map === pending ? maxPendingLogins : maxEntries;
      if (!map.has(id) && map.size >= limit) sweep(map);
      if (!map.has(id) && map.size >= limit) map.delete(map.keys().next().value);
      map.delete(id);
      map.set(id, { value, expires: Date.now() + ttlSeconds * 1000 });
    },
    async delete(id) { mapFor(id).delete(id); },
    get size() { return sessions.size + pending.size; },
  };
}

function parseCookies(header) {
  const out = Object.create(null);
  for (const part of String(header || '').split(';')) {
    const eq = part.indexOf('=');
    if (eq < 1) continue;
    const name = part.slice(0, eq).trim();
    if (!(name in out)) out[name] = part.slice(eq + 1).trim();
  }
  return out;
}
function serializeCookie(name, value, { maxAge, secure, path = '/', sameSite = 'Lax' } = {}) {
  let cookie = name + '=' + value + '; Path=' + path + '; HttpOnly; SameSite=' + sameSite;
  if (secure) cookie += '; Secure';
  if (maxAge !== undefined) cookie += '; Max-Age=' + Math.max(0, Math.floor(maxAge));
  return cookie;
}
function safeReturnTo(value, fallback = '/') {
  const text = String(value || '');
  if (!text.startsWith('/') || text.startsWith('//') || text.startsWith('/\\') || /[\r\n\t]/.test(text)) return fallback;
  return text.slice(0, 2048);
}
function wantsHtml(request) {
  const mode = request.headers.get('sec-fetch-mode');
  if (mode) return mode === 'navigate';
  return (request.headers.get('accept') || '').includes('text/html');
}
function userFromClaims(claims, groupsClaim) {
  const groups = claims[groupsClaim];
  return {
    sub: String(claims.sub || ''),
    email: typeof claims.email === 'string' ? claims.email : null,
    emailVerified: claims.email_verified === true || claims.email_verified === 'true',
    name: typeof claims.name === 'string' ? claims.name : (typeof claims.preferred_username === 'string' ? claims.preferred_username : null),
    groups: Array.isArray(groups) ? groups.map(String).slice(0, 500) : (typeof groups === 'string' ? [groups] : []),
    issuer: String(claims.iss || ''),
  };
}
async function checkAccess(user, claims, options) {
  const domains = (options.allowedEmailDomains || []).map(d => String(d).toLowerCase().replace(/^@/, ''));
  if (domains.length) {
    const email = String(user.email || '').toLowerCase();
    const domain = email.slice(email.lastIndexOf('@') + 1);
    if (!email.includes('@') || !user.emailVerified || !domains.includes(domain)) throw ssoError('ERR_SSO_FORBIDDEN', 'Your account is not in an allowed email domain.', 403);
  }
  const groups = (options.allowedGroups || []).map(String);
  if (groups.length && !user.groups.some(group => groups.includes(group))) throw ssoError('ERR_SSO_FORBIDDEN', 'Your account is not in a group allowed to use this workspace.', 403);
  if (typeof options.authorize === 'function' && !(await options.authorize(user, claims))) throw ssoError('ERR_SSO_FORBIDDEN', 'Access denied by the workspace policy.', 403);
}
function protectionTest(protect) {
  if (!protect) return () => false;
  if (typeof protect === 'function') return protect;
  return () => true;
}
function deniedResponse(request, loginUrl) {
  if (request.method === 'GET' && wantsHtml(request) && loginUrl) {
    const url = new URL(request.url);
    return new Response(null, { status: 302, headers: { location: loginUrl + '?returnTo=' + encodeURIComponent(url.pathname + url.search), 'cache-control': 'no-store' } });
  }
  return jsonResponse(401, { error: 'unauthenticated', message: 'Sign in required.' }, loginUrl ? { 'x-webnoder-login': loginUrl } : {});
}
/* Whether a GET came from this origin: Sec-Fetch-Site (every current browser
 * sends it), else the Referer. A request with neither is not a browser
 * navigation from another site (curl, a typed URL in an old browser). */
function sameSiteNavigation(request, ownOrigin, fetchSite) {
  if (fetchSite) return fetchSite === 'same-origin' || fetchSite === 'none';
  const referer = request.headers.get('referer');
  if (!referer) return true;
  try { return new URL(referer).origin === ownOrigin; } catch { return false; }
}
function logoutConfirmPage(action) {
  const escaped = String(action).replace(/[&<>"']/g, ch => '&#' + ch.charCodeAt(0) + ';');
  const html = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">'
    + '<title>Sign out</title><body style="font:16px system-ui,sans-serif;max-width:32em;margin:4em auto;padding:0 1em">'
    + '<h1 style="font-size:1.4em">Sign out of WebNoder?</h1><p>Another site sent you here. Sign out only if you meant to.</p>'
    + '<form method="post" action="' + escaped + '"><button type="submit" style="font:inherit;padding:.4em 1.2em">Sign out</button></form></body>';
  return new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'", 'referrer-policy': 'same-origin' } });
}
function errorPage(status, message) {
  return new Response('WebNoder sign-in failed: ' + message + '\n', { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
}

/* ---------- OpenID Connect ---------- */
/**
 * OpenID Connect sign-in for a WebNoder deployment.
 *
 * Routes under `basePath` (default `/__webnoder__/auth`):
 *   GET  /login?returnTo=/path   starts sign-in (PKCE S256, state, nonce)
 *   GET  /callback               completes it and sets the session cookie
 *   GET  /session                { authenticated, user, expiresAt } (no tokens)
 *   POST /logout                 ends the session (and the IdP session when supported)
 *   GET  /logout                 the same from this site; a cross-site GET gets a
 *                                confirmation page instead (no logout CSRF)
 * With `protect`, every other request needs a session: page navigations are
 * redirected to sign-in, other requests get 401.
 */
export function createOidcAuth(options = {}) {
  if (!options.issuer) throw new TypeError('createOidcAuth: `issuer` is required.');
  if (!options.clientId) throw new TypeError('createOidcAuth: `clientId` is required.');
  const issuer = requireSecureUrl(options.issuer, 'issuer').href.replace(/\/$/, '');
  const clientId = String(options.clientId);
  const clientSecret = options.clientSecret ? String(options.clientSecret) : null;
  const basePath = '/' + trimSlash(options.basePath || '/__webnoder__/auth').replace(/^\/+/, '');
  const scopes = [...new Set(['openid', ...(options.scopes || ['profile', 'email'])])];
  const ttl = Number.isFinite(options.sessionTtlSeconds) ? options.sessionTtlSeconds : 8 * 3600;
  const store = options.store || createMemorySessionStore();
  const fetchImpl = options.fetch || globalThis.fetch;
  const groupsClaim = options.groupsClaim || 'groups';
  const keepTokens = Boolean(options.keepTokens);
  const isProtected = protectionTest(options.protect);
  const extraParams = options.authorizationParams && typeof options.authorizationParams === 'object' ? options.authorizationParams : {};
  let discovery = null, discoveredAt = 0, discovering = null;
  const refreshing = new Map();

  async function discover() {
    if (discovery && Date.now() - discoveredAt < 3600000) return discovery;
    if (!discovering) {
      discovering = (async () => {
        const response = await fetchImpl(issuer + '/.well-known/openid-configuration', { headers: { accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(15000) });
        if (!response.ok) throw ssoError('ERR_OIDC_DISCOVERY', 'OpenID discovery returned HTTP ' + response.status + '.', 503);
        const doc = await response.json();
        if (trimSlash(doc.issuer) !== trimSlash(issuer)) throw ssoError('ERR_OIDC_DISCOVERY', 'OpenID discovery issuer mismatch.', 503);
        for (const field of ['authorization_endpoint', 'token_endpoint', 'jwks_uri']) requireSecureUrl(doc[field], field);
        if (Array.isArray(doc.code_challenge_methods_supported) && !doc.code_challenge_methods_supported.includes('S256')) throw ssoError('ERR_OIDC_DISCOVERY', 'The identity provider does not support PKCE S256.', 503);
        discovery = doc; discoveredAt = Date.now();
        return doc;
      })().finally(() => { discovering = null; });
    }
    return discovering;
  }
  const verifier = createJwtVerifier({
    issuer, audience: clientId, fetch: fetchImpl,
    algorithms: options.algorithms, clockToleranceSeconds: options.clockToleranceSeconds,
    resolveJwksUri: async () => (await discover()).jwks_uri,
  });

  const cookieBase = options.cookieName || 'webnoder-session';
  const secureFor = request => options.secureCookies !== undefined ? Boolean(options.secureCookies) : new URL(request.url).protocol === 'https:';
  /* "__Host-" binds the cookie to this exact origin (Secure, Path=/, no Domain). */
  const cookieName = (request, name) => (secureFor(request) ? '__Host-' : '') + name;
  const txCookie = cookieBase + '-tx';
  /* One state cookie per sign-in, named after its state (NTF-165): a second tab
   * that starts sign-in no longer overwrites the first one's cookie. */
  const txCookieFor = state => txCookie + '-' + String(state).slice(0, 16);
  const redirectUriFor = request => options.redirectUri || new URL(basePath + '/callback', options.publicOrigin || request.url).href;

  async function tokenRequest(params) {
    const doc = await discover();
    const headers = { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' };
    const body = new URLSearchParams(params);
    if (clientSecret) headers.authorization = 'Basic ' + btoa(encodeURIComponent(clientId) + ':' + encodeURIComponent(clientSecret));
    else body.set('client_id', clientId);
    const response = await fetchImpl(doc.token_endpoint, { method: 'POST', headers, body, redirect: 'error', signal: AbortSignal.timeout(20000) });
    let json = null;
    try { json = await response.json(); } catch { /* handled below */ }
    if (!response.ok || !json) throw ssoError('ERR_OIDC_TOKEN', 'The identity provider rejected the token request' + (json && typeof json.error === 'string' ? ' (' + json.error.slice(0, 80) + ')' : ' (HTTP ' + response.status + ')') + '.', 401);
    return json;
  }

  async function readSession(request) {
    const id = parseCookies(request.headers.get('cookie'))[cookieName(request, cookieBase)];
    if (!id || !/^[A-Za-z0-9_-]{43}$/.test(id)) return null;
    const session = await store.get('sess:' + id);
    if (!session || session.expiresAt <= Date.now()) return null;
    return { id, ...session };
  }

  async function login(request) {
    const url = new URL(request.url);
    const doc = await discover();
    const state = randomToken(32), nonce = randomToken(32), codeVerifier = randomToken(48);
    const challenge = base64UrlEncode(await subtle.digest('SHA-256', encoder.encode(codeVerifier)));
    const returnTo = safeReturnTo(url.searchParams.get('returnTo'), options.defaultReturnTo || '/');
    await store.set('tx:' + state, { nonce, codeVerifier, returnTo, redirectUri: redirectUriFor(request) }, 600);
    const target = new URL(doc.authorization_endpoint);
    for (const [key, value] of Object.entries(extraParams)) if (value !== undefined && value !== null) target.searchParams.set(key, String(value));
    target.searchParams.set('response_type', 'code');
    target.searchParams.set('client_id', clientId);
    target.searchParams.set('redirect_uri', redirectUriFor(request));
    target.searchParams.set('scope', scopes.join(' '));
    target.searchParams.set('state', state);
    target.searchParams.set('nonce', nonce);
    target.searchParams.set('code_challenge', challenge);
    target.searchParams.set('code_challenge_method', 'S256');
    const headers = new Headers({ location: target.href, 'cache-control': 'no-store' });
    headers.append('set-cookie', serializeCookie(cookieName(request, txCookieFor(state)), state, { maxAge: 600, secure: secureFor(request) }));
    return new Response(null, { status: 302, headers });
  }

  async function callback(request) {
    const url = new URL(request.url);
    const state = url.searchParams.get('state') || '';
    const code = url.searchParams.get('code') || '';
    const validState = /^[A-Za-z0-9_-]{16,128}$/.test(state);
    const txName = cookieName(request, validState ? txCookieFor(state) : txCookie);
    const clearTx = serializeCookie(txName, '', { maxAge: 0, secure: secureFor(request) });
    const fail = (status, message) => { const response = errorPage(status, message); response.headers.append('set-cookie', clearTx); return response; };
    if (url.searchParams.get('error')) return fail(401, 'the identity provider returned "' + String(url.searchParams.get('error')).replace(/[^\w.-]/g, '').slice(0, 60) + '".');
    const bound = validState ? parseCookies(request.headers.get('cookie'))[txName] : undefined;
    /* The state must match the browser that started sign-in (login CSRF). A
     * missing cookie means it expired (10 minutes) or this browser did not
     * start this sign-in; other tabs' sign-ins have their own cookies. */
    if (!state || !code || !bound || bound !== state) return fail(400, 'the sign-in request expired or did not start in this browser. Start sign-in again.');
    const tx = await store.get('tx:' + state);
    await store.delete('tx:' + state);
    if (!tx) return fail(400, 'the sign-in request expired. Try again.');
    let tokens, claims, user;
    try {
      tokens = await tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: tx.redirectUri, code_verifier: tx.codeVerifier });
      if (typeof tokens.id_token !== 'string') throw ssoError('ERR_OIDC_TOKEN', 'The identity provider returned no ID token.');
      claims = await verifier.verify(tokens.id_token, { nonce: tx.nonce });
      const aud = [].concat(claims.aud);
      if (aud.length > 1 && claims.azp !== clientId) throw ssoError('ERR_JWT_CLAIM', 'ID token authorised party mismatch.');
      if (options.maxAuthAgeSeconds && typeof claims.auth_time === 'number' && Date.now() / 1000 - claims.auth_time > options.maxAuthAgeSeconds + 60) throw ssoError('ERR_JWT_CLAIM', 'Authentication is too old.');
      user = userFromClaims(claims, groupsClaim);
      if (!user.sub) throw ssoError('ERR_JWT_CLAIM', 'ID token has no subject.');
      await checkAccess(user, claims, options);
    } catch (error) {
      if (typeof options.onError === 'function') { try { options.onError(error); } catch { /* ignore */ } }
      return fail(error.status === 403 ? 403 : 401, error.status === 403 ? error.message : 'the identity provider response could not be verified.');
    }
    /* A fresh session id on every sign-in (no session fixation). */
    const id = randomToken(32);
    const expiresAt = Date.now() + ttl * 1000;
    const session = { user, expiresAt, createdAt: Date.now() };
    if (keepTokens) session.tokens = {
      accessToken: typeof tokens.access_token === 'string' ? tokens.access_token : null,
      refreshToken: typeof tokens.refresh_token === 'string' ? tokens.refresh_token : null,
      idToken: tokens.id_token,
      accessExpiresAt: Number.isFinite(Number(tokens.expires_in)) ? Date.now() + Number(tokens.expires_in) * 1000 : null,
    };
    await store.set('sess:' + id, session, ttl);
    const headers = new Headers({ location: tx.returnTo, 'cache-control': 'no-store' });
    headers.append('set-cookie', clearTx);
    headers.append('set-cookie', serializeCookie(cookieName(request, cookieBase), id, { maxAge: ttl, secure: secureFor(request) }));
    return new Response(null, { status: 302, headers });
  }

  async function logout(request) {
    const ownOrigin = new URL(request.url).origin;
    const fetchSite = String(request.headers.get('sec-fetch-site') || '').toLowerCase();
    if (request.method === 'POST') {
      const origin = request.headers.get('origin');
      if ((origin && origin !== ownOrigin) || fetchSite === 'cross-site' || fetchSite === 'same-site') return jsonResponse(403, { error: 'forbidden', message: 'Cross-site logout refused.' });
    } else if (!sameSiteNavigation(request, ownOrigin, fetchSite)) {
      /* A link or redirect from another site must not end the session (and the
       * IdP session) by itself (NTF-166): ask, and log out by a same-origin POST. */
      return logoutConfirmPage(new URL(request.url).pathname);
    }
    const session = await readSession(request);
    if (session) await store.delete('sess:' + session.id);
    const back = new URL(safeReturnTo(options.postLogoutRedirect || '/'), options.publicOrigin || request.url).href;
    let location = back;
    try {
      const doc = await discover();
      if (doc.end_session_endpoint && options.idpLogout !== false) {
        const target = new URL(requireSecureUrl(doc.end_session_endpoint, 'end_session_endpoint'));
        target.searchParams.set('client_id', clientId);
        target.searchParams.set('post_logout_redirect_uri', back);
        if (session && session.tokens && session.tokens.idToken) target.searchParams.set('id_token_hint', session.tokens.idToken);
        location = target.href;
      }
    } catch { /* local logout still succeeds */ }
    const headers = new Headers({ 'cache-control': 'no-store' });
    headers.append('set-cookie', serializeCookie(cookieName(request, cookieBase), '', { maxAge: 0, secure: secureFor(request) }));
    if (request.method === 'POST' && !wantsHtml(request)) { headers.set('content-type', 'application/json'); return new Response(JSON.stringify({ ok: true, redirect: location }), { status: 200, headers }); }
    headers.set('location', location);
    return new Response(null, { status: 302, headers });
  }

  async function handle(request) {
    const url = new URL(request.url);
    if (url.pathname === basePath || url.pathname.startsWith(basePath + '/')) {
      const route = url.pathname.slice(basePath.length);
      try {
        if (route === '/login' && request.method === 'GET') return await login(request);
        if (route === '/callback' && request.method === 'GET') return await callback(request);
        if (route === '/logout' && (request.method === 'GET' || request.method === 'POST')) return await logout(request);
        if (route === '/session' && request.method === 'GET') {
          const session = await readSession(request);
          return jsonResponse(200, session ? { authenticated: true, user: session.user, expiresAt: session.expiresAt } : { authenticated: false });
        }
      } catch (error) {
        if (typeof options.onError === 'function') { try { options.onError(error); } catch { /* ignore */ } }
        return errorPage(error.status || 500, error.status && error.status < 500 ? error.message : 'the identity provider is unavailable.');
      }
      return jsonResponse(404, { error: 'not_found' });
    }
    if (isProtected(url.pathname, request) && !(await readSession(request))) return deniedResponse(request, basePath + '/login');
    return null;
  }

  async function getAccessToken(requestOrSession) {
    if (!keepTokens) throw new TypeError('getAccessToken() needs createOidcAuth({ keepTokens: true }).');
    const session = requestOrSession instanceof Request ? await readSession(requestOrSession) : requestOrSession;
    if (!session || !session.tokens) return null;
    const tokens = session.tokens;
    if (tokens.accessToken && (!tokens.accessExpiresAt || tokens.accessExpiresAt - 60000 > Date.now())) return tokens.accessToken;
    if (!tokens.refreshToken) return null;
    if (!refreshing.has(session.id)) {
      refreshing.set(session.id, (async () => {
        const fresh = await tokenRequest({ grant_type: 'refresh_token', refresh_token: tokens.refreshToken });
        const next = {
          ...tokens,
          accessToken: typeof fresh.access_token === 'string' ? fresh.access_token : null,
          refreshToken: typeof fresh.refresh_token === 'string' ? fresh.refresh_token : tokens.refreshToken,
          accessExpiresAt: Number.isFinite(Number(fresh.expires_in)) ? Date.now() + Number(fresh.expires_in) * 1000 : null,
        };
        const remaining = Math.max(1, Math.floor((session.expiresAt - Date.now()) / 1000));
        const { id, ...stored } = session;
        await store.set('sess:' + id, { ...stored, tokens: next }, remaining);
        return next.accessToken;
      })().finally(() => refreshing.delete(session.id)));
    }
    return refreshing.get(session.id);
  }

  return {
    handle,
    middleware: toNodeMiddleware(handle, { trustProxy: Boolean(options.trustProxy) }),
    /** The signed-in user's session (`{ id, user, expiresAt }`) or null. */
    authenticate: readSession,
    getAccessToken,
    loginPath: basePath + '/login',
    discover,
  };
}

/* ---------- SSO edge proxies (SAML or OIDC terminated upstream) ---------- */
/**
 * Trusts the signed identity assertion an SSO proxy forwards, after verifying
 * it. Presets: `cloudflareAccess({ teamDomain, audience })` and
 * `googleIap({ audience })`, or pass `header`, `issuer`, `audience`, `jwksUri`.
 */
export function createJwtHeaderAuth(options = {}) {
  if (!options.header && !options.cookie) throw new TypeError('createJwtHeaderAuth: `header` or `cookie` is required.');
  if (!options.issuer || options.audience === undefined) throw new TypeError('createJwtHeaderAuth: `issuer` and `audience` are required.');
  const verifier = createJwtVerifier(options);
  const groupsClaim = options.groupsClaim || 'groups';
  const isProtected = protectionTest(options.protect === undefined ? true : options.protect);
  async function authenticate(request) {
    const token = (options.header && request.headers.get(options.header)) || (options.cookie && parseCookies(request.headers.get('cookie'))[options.cookie]) || '';
    if (!token) return null;
    try {
      const claims = await verifier.verify(token);
      const user = userFromClaims(claims, groupsClaim);
      if (options.emailVerifiedByProxy !== false && user.email) user.emailVerified = true;
      await checkAccess(user, claims, options);
      return { id: null, user, expiresAt: claims.exp * 1000 };
    } catch (error) {
      if (typeof options.onError === 'function') { try { options.onError(error); } catch { /* ignore */ } }
      return null;
    }
  }
  async function handle(request) {
    const url = new URL(request.url);
    if (options.sessionPath !== null && url.pathname === (options.sessionPath || '/__webnoder__/auth/session')) {
      const session = await authenticate(request);
      return jsonResponse(200, session ? { authenticated: true, user: session.user, expiresAt: session.expiresAt } : { authenticated: false });
    }
    if (isProtected(url.pathname, request) && !(await authenticate(request))) return deniedResponse(request, options.loginUrl || null);
    return null;
  }
  return { handle, middleware: toNodeMiddleware(handle, { trustProxy: Boolean(options.trustProxy) }), authenticate };
}

export function cloudflareAccess({ teamDomain, audience, ...rest } = {}) {
  if (!teamDomain || !audience) throw new TypeError('cloudflareAccess: `teamDomain` and `audience` (the application AUD tag) are required.');
  const issuer = 'https://' + String(teamDomain).replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  return createJwtHeaderAuth({ header: 'cf-access-jwt-assertion', cookie: 'CF_Authorization', issuer, audience, jwksUri: issuer + '/cdn-cgi/access/certs', algorithms: ['RS256'], ...rest });
}

export function googleIap({ audience, ...rest } = {}) {
  if (!audience) throw new TypeError('googleIap: `audience` (/projects/NUMBER/global/backendServices/ID or /projects/NUMBER/apps/PROJECT) is required.');
  return createJwtHeaderAuth({ header: 'x-goog-iap-jwt-assertion', issuer: 'https://cloud.google.com/iap', audience, jwksUri: 'https://www.gstatic.com/iap/verify/public_key-jwk', algorithms: ['ES256'], ...rest });
}
