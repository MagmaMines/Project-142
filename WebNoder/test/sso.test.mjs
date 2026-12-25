/* SSO helpers against a mock OpenID provider that signs real RS256/ES256
 * tokens: the full PKCE flow, session handling, and every way a token can be
 * forged, replayed or misdirected. */
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import { createOidcAuth, createJwtHeaderAuth, createJwtVerifier, cloudflareAccess } from '../o/embed/sso.mjs';
import { toNodeMiddleware } from '../o/embed/http-adapter.mjs';

const b64u = buf => Buffer.from(buf).toString('base64url');
const rsa = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const ec = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
const rogue = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const rsaJwk = { ...rsa.publicKey.export({ format: 'jwk' }), kid: 'rsa-1', alg: 'RS256', use: 'sig' };
const ecJwk = { ...ec.publicKey.export({ format: 'jwk' }), kid: 'ec-1', alg: 'ES256', use: 'sig' };

function sign(payload, { alg = 'RS256', kid = 'rsa-1', key = rsa.privateKey, header = {} } = {}) {
  const head = b64u(JSON.stringify({ alg, kid, typ: 'JWT', ...header }));
  const body = b64u(JSON.stringify(payload));
  const input = head + '.' + body;
  let sig;
  if (alg === 'none') sig = '';
  else if (alg === 'HS256') sig = b64u(crypto.createHmac('sha256', 'secret').update(input).digest());
  else if (alg === 'ES256') sig = b64u(crypto.sign('sha256', Buffer.from(input), { key, dsaEncoding: 'ieee-p1363' }));
  else sig = b64u(crypto.sign('sha256', Buffer.from(input), key));
  return input + '.' + sig;
}

/** Mock OpenID provider: discovery, JWKS, token endpoint (checks PKCE). */
function createIdp() {
  const codes = new Map();
  const state = { issuer: '', tokenRequests: [], idTokenOverride: null, refreshCount: 0 };
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, state.issuer);
    if (url.pathname === '/.well-known/openid-configuration') {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
        issuer: state.issuer, authorization_endpoint: state.issuer + '/authorize', token_endpoint: state.issuer + '/token',
        jwks_uri: state.issuer + '/jwks', end_session_endpoint: state.issuer + '/logout', code_challenge_methods_supported: ['S256'],
      }));
      return;
    }
    if (url.pathname === '/jwks') { res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ keys: [rsaJwk, ecJwk] })); return; }
    if (url.pathname === '/token' && req.method === 'POST') {
      let raw = ''; for await (const chunk of req) raw += chunk;
      const form = new URLSearchParams(raw);
      state.tokenRequests.push({ form: Object.fromEntries(form), authorization: req.headers.authorization || null });
      if (form.get('grant_type') === 'refresh_token') {
        state.refreshCount++;
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ access_token: 'access-' + state.refreshCount, refresh_token: 'refresh-' + state.refreshCount, expires_in: 3600, token_type: 'Bearer' }));
        return;
      }
      const grant = codes.get(form.get('code'));
      codes.delete(form.get('code'));
      const challenge = grant && b64u(crypto.createHash('sha256').update(form.get('code_verifier') || '').digest());
      if (!grant || challenge !== grant.challenge || form.get('redirect_uri') !== grant.redirectUri) { res.writeHead(400, { 'content-type': 'application/json' }).end('{"error":"invalid_grant"}'); return; }
      const now = Math.floor(Date.now() / 1000);
      const claims = { iss: state.issuer, aud: 'webnoder-client', sub: 'user-123', email: 'ada@acme.test', email_verified: true, name: 'Ada', groups: ['engineering'], nonce: grant.nonce, iat: now, exp: now + 300, ...grant.claims };
      const idToken = state.idTokenOverride ? state.idTokenOverride(claims) : sign(claims);
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ id_token: idToken, access_token: 'access-0', refresh_token: 'refresh-0', expires_in: 1, token_type: 'Bearer' }));
      return;
    }
    res.writeHead(404).end();
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => {
    state.issuer = 'http://127.0.0.1:' + server.address().port;
    /* Simulates the user signing in at the IdP and being sent back with a code. */
    state.authorize = (location, claims = {}) => {
      const u = new URL(location);
      const code = crypto.randomBytes(12).toString('hex');
      codes.set(code, { challenge: u.searchParams.get('code_challenge'), nonce: u.searchParams.get('nonce'), redirectUri: u.searchParams.get('redirect_uri'), claims });
      return { code, state: u.searchParams.get('state'), redirectUri: u.searchParams.get('redirect_uri') };
    };
    resolve({ server, state });
  }));
}

const APP = 'https://ide.acme.test';
const cookieOf = (response, name) => {
  const cookies = response.headers.getSetCookie();
  const hit = cookies.find(c => c.startsWith(name + '='));
  return hit ? hit.split(';')[0].slice(name.length + 1) : undefined;
};

async function signIn(auth, idp, { claims, returnTo = '/workspace?x=1' } = {}) {
  const start = await auth.handle(new Request(APP + '/__webnoder__/auth/login?returnTo=' + encodeURIComponent(returnTo)));
  assert.equal(start.status, 302);
  const txPair = start.headers.getSetCookie().find(c => c.startsWith('__Host-webnoder-session-tx-')).split(';')[0];
  const grant = idp.state.authorize(start.headers.get('location'), claims);
  assert.equal(txPair, '__Host-webnoder-session-tx-' + grant.state.slice(0, 16) + '=' + grant.state, 'the state cookie is named after its sign-in');
  const back = await auth.handle(new Request(grant.redirectUri + '?code=' + grant.code + '&state=' + grant.state, { headers: { cookie: txPair } }));
  return { start, back, session: cookieOf(back, '__Host-webnoder-session') };
}

test('OIDC: authorization code + PKCE sign-in, session, protection and logout', async () => {
  const idp = await createIdp();
  try {
    const auth = createOidcAuth({ issuer: idp.state.issuer, clientId: 'webnoder-client', clientSecret: 's3cret', protect: true, keepTokens: true, scopes: ['profile', 'email', 'offline_access'] });

    const anonymous = await auth.handle(new Request(APP + '/workspace', { headers: { 'sec-fetch-mode': 'navigate' } }));
    assert.equal(anonymous.status, 302);
    assert.equal(anonymous.headers.get('location'), '/__webnoder__/auth/login?returnTo=%2Fworkspace');
    const api = await auth.handle(new Request(APP + '/api/thing'));
    assert.equal(api.status, 401);

    const { start, back, session } = await signIn(auth, idp);
    const location = new URL(start.headers.get('location'));
    assert.equal(location.searchParams.get('code_challenge_method'), 'S256');
    assert.equal(location.searchParams.get('scope'), 'openid profile email offline_access');
    assert.equal(location.searchParams.get('redirect_uri'), APP + '/__webnoder__/auth/callback');
    assert.ok(start.headers.getSetCookie()[0].includes('HttpOnly') && start.headers.getSetCookie()[0].includes('Secure'));
    assert.equal(back.status, 302);
    assert.equal(back.headers.get('location'), '/workspace?x=1');
    assert.match(session, /^[A-Za-z0-9_-]{43}$/);
    const tokenCall = idp.state.tokenRequests.at(-1);
    assert.equal(tokenCall.authorization, 'Basic ' + Buffer.from('webnoder-client:s3cret').toString('base64'), 'confidential client authenticates with client_secret_basic');

    const cookie = { cookie: '__Host-webnoder-session=' + session };
    const info = await (await auth.handle(new Request(APP + '/__webnoder__/auth/session', { headers: cookie }))).json();
    assert.equal(info.authenticated, true);
    assert.deepEqual(info.user.groups, ['engineering']);
    assert.equal(JSON.stringify(info).includes('access-0'), false, 'tokens never reach the browser');
    assert.equal(await auth.handle(new Request(APP + '/workspace', { headers: cookie })), null, 'signed-in requests pass through');

    /* The access token expired (expires_in: 1): getAccessToken refreshes once, even under concurrency. */
    const request = new Request(APP + '/x', { headers: cookie });
    const [a, b] = await Promise.all([auth.getAccessToken(request), auth.getAccessToken(request)]);
    assert.equal(a, 'access-1');
    assert.equal(b, 'access-1');
    assert.equal(idp.state.refreshCount, 1);
    assert.equal(await auth.getAccessToken(request), 'access-1', 'refreshed token is stored');

    const logout = await auth.handle(new Request(APP + '/__webnoder__/auth/logout', { headers: cookie }));
    assert.equal(logout.status, 302);
    const end = new URL(logout.headers.get('location'));
    assert.equal(end.origin + end.pathname, idp.state.issuer + '/logout');
    assert.ok(end.searchParams.get('id_token_hint'));
    assert.match(logout.headers.getSetCookie()[0], /Max-Age=0/);
    const after = await (await auth.handle(new Request(APP + '/__webnoder__/auth/session', { headers: cookie }))).json();
    assert.equal(after.authenticated, false, 'the server-side session is gone');

    const crossSite = await auth.handle(new Request(APP + '/__webnoder__/auth/logout', { method: 'POST', headers: { ...cookie, origin: 'https://evil.test' } }));
    assert.equal(crossSite.status, 403);
  } finally { await new Promise(r => idp.server.close(r)); }
});

test('OIDC: login CSRF, replayed codes, forged and misdirected ID tokens are rejected', async () => {
  const idp = await createIdp();
  try {
    const auth = createOidcAuth({ issuer: idp.state.issuer, clientId: 'webnoder-client' });
    /* State not bound to this browser (no or wrong tx cookie). */
    const start = await auth.handle(new Request(APP + '/__webnoder__/auth/login'));
    const grant = idp.state.authorize(start.headers.get('location'));
    const noCookie = await auth.handle(new Request(grant.redirectUri + '?code=' + grant.code + '&state=' + grant.state));
    assert.equal(noCookie.status, 400);
    assert.equal(cookieOf(noCookie, '__Host-webnoder-session'), undefined);

    /* Public client: PKCE with client_id, no secret. */
    const ok = await signIn(auth, idp);
    assert.ok(ok.session);
    assert.equal(idp.state.tokenRequests.at(-1).form.client_id, 'webnoder-client');
    assert.equal(idp.state.tokenRequests.at(-1).authorization, null);

    const forged = [
      ['wrong signing key', claims => sign(claims, { key: rogue.privateKey })],
      ['alg none', claims => sign(claims, { alg: 'none' })],
      ['HMAC confusion', claims => sign(claims, { alg: 'HS256' })],
      ['wrong audience', claims => sign({ ...claims, aud: 'another-app' })],
      ['wrong issuer', claims => sign({ ...claims, iss: 'https://evil.test' })],
      ['expired', claims => sign({ ...claims, exp: Math.floor(Date.now() / 1000) - 3600 })],
      ['nonce replay', claims => sign({ ...claims, nonce: 'old-nonce' })],
      ['multi-audience without azp', claims => sign({ ...claims, aud: ['webnoder-client', 'other'] })],
      ['unknown kid', claims => sign(claims, { kid: 'nope' })],
      ['tampered payload', claims => { const t = sign(claims).split('.'); t[1] = b64u(JSON.stringify({ ...claims, sub: 'admin' })); return t.join('.'); }],
    ];
    for (const [label, make] of forged) {
      idp.state.idTokenOverride = make;
      const { back, session } = await signIn(auth, idp);
      assert.equal(back.status, 401, label + ' must be rejected');
      assert.equal(session, undefined, label + ' must not create a session');
    }
    idp.state.idTokenOverride = claims => sign(claims, { alg: 'ES256', kid: 'ec-1', key: ec.privateKey });
    assert.ok((await signIn(auth, idp)).session, 'ES256 ID tokens are accepted');
    idp.state.idTokenOverride = null;

    /* Open redirect: returnTo must stay on this origin. */
    for (const evil of ['https://evil.test/', '//evil.test/', '/\\evil.test']) {
      const { back } = await signIn(auth, idp, { returnTo: evil });
      assert.equal(back.headers.get('location'), '/', evil + ' falls back to /');
    }
  } finally { await new Promise(r => idp.server.close(r)); }
});

test('OIDC: email-domain and group rules deny with 403', async () => {
  const idp = await createIdp();
  try {
    const auth = createOidcAuth({ issuer: idp.state.issuer, clientId: 'webnoder-client', allowedEmailDomains: ['acme.test'], allowedGroups: ['engineering', 'sre'] });
    assert.ok((await signIn(auth, idp)).session);
    assert.equal((await signIn(auth, idp, { claims: { email: 'mallory@evil.test' } })).back.status, 403);
    assert.equal((await signIn(auth, idp, { claims: { email_verified: false } })).back.status, 403, 'unverified email cannot satisfy a domain rule');
    assert.equal((await signIn(auth, idp, { claims: { groups: ['sales'] } })).back.status, 403);
  } finally { await new Promise(r => idp.server.close(r)); }
});

test('OIDC: the Node middleware adapter serves the same routes', async () => {
  const idp = await createIdp();
  const auth = createOidcAuth({ issuer: idp.state.issuer, clientId: 'webnoder-client', protect: pathname => pathname.startsWith('/private') });
  const app = http.createServer((req, res) => auth.middleware(req, res, () => res.end('app:' + req.url)));
  await new Promise(r => app.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + app.address().port;
  try {
    assert.equal(await (await fetch(base + '/public')).text(), 'app:/public');
    const navigate = await new Promise((resolve, reject) => http.get(base + '/private/x', { headers: { accept: 'text/html', 'sec-fetch-mode': 'navigate' } }, res => { res.resume(); resolve(res); }).on('error', reject));
    assert.equal(navigate.statusCode, 302, 'page navigations are sent to sign-in');
    const denied = await fetch(base + '/private/x');
    assert.equal(denied.status, 401, 'API calls get 401');
    const login = await fetch(base + '/__webnoder__/auth/login', { redirect: 'manual' });
    assert.equal(login.status, 302);
    assert.ok(login.headers.get('location').startsWith(idp.state.issuer + '/authorize?'));
    assert.match(login.headers.getSetCookie()[0], /^webnoder-session-tx-[A-Za-z0-9_-]{16}=[^;]+; Path=\/; HttpOnly; SameSite=Lax; Max-Age=600$/, 'no Secure/__Host- prefix on plain http');
  } finally {
    await new Promise(r => app.close(r));
    await new Promise(r => idp.server.close(r));
  }
});

test('edge-proxy JWT auth (SAML via Cloudflare Access / IAP) verifies the forwarded assertion', async () => {
  const jwks = http.createServer((req, res) => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ keys: [rsaJwk] })));
  await new Promise(r => jwks.listen(0, '127.0.0.1', r));
  const jwksUri = 'http://127.0.0.1:' + jwks.address().port + '/certs';
  try {
    const auth = createJwtHeaderAuth({ header: 'cf-access-jwt-assertion', issuer: 'https://acme.cloudflareaccess.com', audience: 'aud-tag', jwksUri, allowedGroups: ['eng'] });
    const now = Math.floor(Date.now() / 1000);
    const good = sign({ iss: 'https://acme.cloudflareaccess.com', aud: ['aud-tag'], sub: 'u1', email: 'ada@acme.test', groups: ['eng'], iat: now, exp: now + 60 });
    const session = await auth.authenticate(new Request(APP + '/', { headers: { 'cf-access-jwt-assertion': good } }));
    assert.equal(session.user.email, 'ada@acme.test');
    assert.equal(await auth.authenticate(new Request(APP + '/', { headers: { 'cf-access-jwt-assertion': sign({ iss: 'https://acme.cloudflareaccess.com', aud: 'other', sub: 'u1', iat: now, exp: now + 60 }) } })), null);
    assert.equal(await auth.authenticate(new Request(APP + '/', { headers: { 'cf-access-jwt-assertion': good.slice(0, -4) + 'AAAA' } })), null);
    assert.equal(await auth.authenticate(new Request(APP + '/', { headers: { 'cf-access-jwt-assertion': sign({ iss: 'https://acme.cloudflareaccess.com', aud: 'aud-tag', sub: 'u1', groups: ['sales'], iat: now, exp: now + 60 }) } })), null);
    const blocked = await auth.handle(new Request(APP + '/'));
    assert.equal(blocked.status, 401, 'protected by default');
    const preset = cloudflareAccess({ teamDomain: 'acme.cloudflareaccess.com', audience: 'aud-tag' });
    assert.equal(typeof preset.authenticate, 'function');
  } finally { await new Promise(r => jwks.close(r)); }
});

test('JWKS rotation: an unknown kid triggers one refresh, then keys are cached', async () => {
  let keys = [rsaJwk], hits = 0;
  const jwks = http.createServer((req, res) => { hits++; res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ keys })); });
  await new Promise(r => jwks.listen(0, '127.0.0.1', r));
  let clock = Date.now();
  try {
    const verifier = createJwtVerifier({ jwksUri: 'http://127.0.0.1:' + jwks.address().port + '/', issuer: 'https://iss', audience: 'a', now: () => clock });
    const t = Math.floor(clock / 1000);
    await verifier.verify(sign({ iss: 'https://iss', aud: 'a', iat: t, exp: t + 600 }));
    await verifier.verify(sign({ iss: 'https://iss', aud: 'a', iat: t, exp: t + 600 }));
    assert.equal(hits, 1);
    keys = [rsaJwk, ecJwk];
    clock += 61000;
    await verifier.verify(sign({ iss: 'https://iss', aud: 'a', iat: t, exp: t + 600 }, { alg: 'ES256', kid: 'ec-1', key: ec.privateKey }));
    assert.equal(hits, 2, 'rotated key fetched once');
    await assert.rejects(verifier.verify(sign({ iss: 'https://iss', aud: 'a', iat: t, exp: t + 600 }, { kid: 'missing' })), /No signing key/);
    assert.equal(hits, 2, 'refreshes are rate limited');
  } finally { await new Promise(r => jwks.close(r)); }
});

test('http adapter passes through when a handler returns null', async () => {
  const mw = toNodeMiddleware(async () => null);
  const app = http.createServer((req, res) => mw(req, res, () => res.end('next')));
  await new Promise(r => app.listen(0, '127.0.0.1', r));
  try { assert.equal(await (await fetch('http://127.0.0.1:' + app.address().port + '/')).text(), 'next'); }
  finally { await new Promise(r => app.close(r)); }
});

test('NTF-164: a token without kid verifies against any matching key in the JWKS (key rotation)', async () => {
  const oldKey = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const newKey = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = key => ({ ...key.publicKey.export({ format: 'jwk' }), alg: 'RS256', use: 'sig' }); // no kid, as some edge proxies send
  const keys = [jwk(oldKey), { kty: 'RSA', n: '!!', e: 'AQAB' }, jwk(newKey)];
  const verifier = createJwtVerifier({ jwksUri: 'https://idp.test/jwks', fetch: async () => new Response(JSON.stringify({ keys }), { headers: { 'content-type': 'application/json' } }) });
  const now = Math.floor(Date.now() / 1000);
  const claims = { sub: 'u1', iat: now, exp: now + 300 };
  const noKid = key => sign(claims, { key: key.privateKey, header: { kid: undefined } }); // JSON drops the kid
  assert.equal((await verifier.verify(noKid(newKey))).sub, 'u1', 'signed by the second key of the set');
  assert.equal((await verifier.verify(noKid(oldKey))).sub, 'u1', 'signed by the first key of the set');
  await assert.rejects(verifier.verify(noKid(rogue)), { code: 'ERR_JWT_SIGNATURE' }, 'a key outside the set is still refused');
});

test('NTF-165: sign-in started in two tabs completes in both', async () => {
  const idp = await createIdp();
  try {
    const auth = createOidcAuth({ issuer: idp.state.issuer, clientId: 'webnoder-client' });
    const begin = async () => {
      const start = await auth.handle(new Request(APP + '/__webnoder__/auth/login'));
      const pair = start.headers.getSetCookie().find(c => c.startsWith('__Host-webnoder-session-tx-')).split(';')[0];
      return { pair, grant: idp.state.authorize(start.headers.get('location')) };
    };
    const first = await begin();
    const second = await begin();
    assert.notEqual(first.pair.split('=')[0], second.pair.split('=')[0], 'each sign-in has its own state cookie');
    const jar = first.pair + '; ' + second.pair; // the browser now holds both
    const finish = ({ grant }) => auth.handle(new Request(grant.redirectUri + '?code=' + grant.code + '&state=' + grant.state, { headers: { cookie: jar } }));
    const one = await finish(first);
    assert.equal(one.status, 302, 'the first tab signs in although a second sign-in started later');
    assert.ok(cookieOf(one, '__Host-webnoder-session'));
    assert.ok(one.headers.getSetCookie().some(c => c.startsWith(first.pair.split('=')[0] + '=;') && /Max-Age=0/.test(c)), 'only its own state cookie is cleared');
    const two = await finish(second);
    assert.equal(two.status, 302);
    /* Without the cookie the message no longer blames another browser. */
    const third = await begin();
    const lost = await auth.handle(new Request(third.grant.redirectUri + '?code=' + third.grant.code + '&state=' + third.grant.state));
    assert.equal(lost.status, 400);
    const text = await lost.text();
    assert.doesNotMatch(text, /another browser/);
    assert.match(text, /expired or did not start in this browser/);
  } finally { await new Promise(r => idp.server.close(r)); }
});

test('NTF-166: a cross-site GET cannot log the user out; it gets a confirmation page', async () => {
  const idp = await createIdp();
  try {
    const auth = createOidcAuth({ issuer: idp.state.issuer, clientId: 'webnoder-client' });
    const { session } = await signIn(auth, idp);
    const cookie = '__Host-webnoder-session=' + session;
    const signedIn = async () => (await (await auth.handle(new Request(APP + '/__webnoder__/auth/session', { headers: { cookie } }))).json()).authenticated;
    for (const headers of [{ 'sec-fetch-site': 'cross-site' }, { 'sec-fetch-site': 'same-site' }, { referer: 'https://evil.test/page' }]) {
      const page = await auth.handle(new Request(APP + '/__webnoder__/auth/logout', { headers: { cookie, ...headers } }));
      assert.equal(page.status, 200, JSON.stringify(headers));
      assert.match(page.headers.get('content-type'), /^text\/html/);
      assert.equal(page.headers.getSetCookie().length, 0, 'the session cookie is kept');
      const html = await page.text();
      assert.match(html, /<form method="post" action="\/__webnoder__\/auth\/logout">/);
      assert.match(page.headers.get('content-security-policy'), /form-action 'self'/);
      assert.equal(await signedIn(), true, 'still signed in after ' + JSON.stringify(headers));
    }
    const post = await auth.handle(new Request(APP + '/__webnoder__/auth/logout', { method: 'POST', headers: { cookie, 'sec-fetch-site': 'cross-site' } }));
    assert.equal(post.status, 403, 'a cross-site POST without Origin is refused too');
    assert.equal(await signedIn(), true);
    /* The confirmation form posts from the same origin and logs out. */
    const confirmed = await auth.handle(new Request(APP + '/__webnoder__/auth/logout', { method: 'POST', headers: { cookie, origin: APP, 'sec-fetch-site': 'same-origin', accept: 'text/html' } }));
    assert.equal(confirmed.status, 302);
    assert.equal(await signedIn(), false);
    /* A same-origin link or a typed URL (Sec-Fetch-Site none) still logs out by GET. */
    const again = await signIn(auth, idp);
    for (const site of ['same-origin', 'none']) {
      const fresh = site === 'none' ? (await signIn(auth, idp)).session : again.session;
      const out = await auth.handle(new Request(APP + '/__webnoder__/auth/logout', { headers: { cookie: '__Host-webnoder-session=' + fresh, 'sec-fetch-site': site } }));
      assert.equal(out.status, 302, site);
      assert.match(out.headers.getSetCookie()[0], /Max-Age=0/);
    }
  } finally { await new Promise(r => idp.server.close(r)); }
});
