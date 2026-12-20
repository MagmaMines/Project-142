# Private npm registries and single sign-on

WebNoder installs packages from private npm registries (Artifactory, Nexus,
GitHub Packages, GitLab, Azure Artifacts, AWS CodeArtifact, Verdaccio,
Cloudsmith, ...). It signs users in through your identity provider with
OpenID Connect, or through SAML by way of an SSO edge proxy. No third-party
dependencies are involved. Everything below is covered by automated tests
(`test/private-registry.test.mjs`, `test/registry-proxy.test.mjs`,
`test/sso.test.mjs`, `test/npm-registry-cli.test.mjs`).

- [Choose a deployment pattern](#choose-a-deployment-pattern)
- [Pattern A: server registry proxy + SSO (recommended)](#pattern-a-server-registry-proxy--sso-recommended)
- [Pattern B: host page supplies tokens](#pattern-b-host-page-supplies-tokens)
- [Pattern C: .npmrc inside the workspace](#pattern-c-npmrc-inside-the-workspace)
- [Identity providers](#identity-providers)
- [SAML](#saml)
- [Registry recipes](#registry-recipes)
- [Security guarantees](#security-guarantees)
- [Limits](#limits)

## Choose a deployment pattern

| | A. Server proxy + SSO | B. Host page tokens | C. Workspace `.npmrc` |
| --- | --- | --- | --- |
| Where the registry token lives | Your server only | The host page's JS memory | The workspace VFS (`~/.npmrc`) |
| Who can read it | Nobody in the browser | Your page's code, never workspace code | Any code running in the workspace |
| Access control | SSO session, groups, per-package `authorize` | Whatever issues the token | Whoever has the token |
| Registry needs CORS | No | Only if the page's origin isn't allowed | Yes, for the sandbox origin |
| Best for | Production, enterprises | SPAs that already have an SSO client (MSAL, Auth0, Okta) | Personal tokens, prototypes |

## Pattern A: server registry proxy + SSO (recommended)

The browser asks your server for packages at `/__webnoder__/registry/`. That
is the page's own origin, and the request carries the HttpOnly SSO session
cookie. The server checks the session, adds the registry credentials and
streams the response back. Tarball URLs inside packuments are rewritten so
they also go through the proxy.

```js
// server.mjs (Express; the same objects expose handle(request) for Next, Hono, Remix, Workers)
import express from 'express';
import { createWebNoderMiddleware, createOidcAuth, createRegistryProxy } from 'webnoder/server';

const oidc = createOidcAuth({
  issuer: 'https://login.microsoftonline.com/<tenant-id>/v2.0',
  clientId: process.env.OIDC_CLIENT_ID,
  clientSecret: process.env.OIDC_CLIENT_SECRET,   // omit for a public client (PKCE only)
  protect: true,                                   // every page needs a session
  allowedGroups: ['<engineering-group-object-id>'],
  store: redisSessionStore,                        // { get, set, delete }; the default is in-memory
  trustProxy: true,                                // behind a TLS-terminating load balancer
});

const registry = createRegistryProxy({
  upstream: { url: 'https://acme.jfrog.io/artifactory/api/npm/npm-virtual/', token: process.env.ARTIFACTORY_TOKEN },
  scopes: { '@acme': { url: 'https://npm.pkg.github.com/', token: process.env.GITHUB_PACKAGES_TOKEN } },
  authenticate: oidc.authenticate,
  authorize: (session, { scope }) => scope !== '@acme-secret' || session.user.groups.includes('<secret-team-id>'),
  publicOrigin: 'https://ide.example.com',         // tarball links in packuments point here
  trustProxy: true,                                // requires publicOrigin
});

const app = express();
app.use(oidc.middleware);
app.use(registry.middleware);
app.use(createWebNoderMiddleware());
app.use(express.static('public'));
app.listen(8080);
```

```js
// browser
const kernel = WebNoderKernel.create({
  registries: { default: '/__webnoder__/registry/', lock: true },
});
await kernel.run('npm install @acme/design-system react');
```

`lock: true` stops workspace files from pointing installs anywhere else, which
also closes the dependency-confusion route of an `.npmrc` that names a lookalike
registry.

The proxy rewrites each tarball URL in a packument to point back at itself.
It takes the origin from `publicOrigin` when you set it, and otherwise from the
request (its `Host` header). Behind a load balancer or CDN, set `publicOrigin`:
`createRegistryProxy` refuses `trustProxy: true` without it, because the origin
would then come from `X-Forwarded-Host`, which nothing checks.

Per-user or short-lived registry tokens come from `credentials`. For example,
if the registry accepts your IdP's access tokens:

```js
const oidc = createOidcAuth({ /* ... */ keepTokens: true, scopes: ['profile', 'email', 'offline_access'] });
const registry = createRegistryProxy({
  upstream: 'https://acme.jfrog.io/artifactory/api/npm/npm-virtual/',
  authenticate: oidc.authenticate,
  credentials: async ({ session }) => ({ token: await oidc.getAccessToken(session) }), // refreshed automatically
});
```

## Pattern B: host page supplies tokens

When the host application already signs users in with a browser SSO SDK,
hand WebNoder a credentials callback. It runs in your page (never in the
workspace), and the kernel receives only the registry URLs.

```js
const kernel = WebNoderKernel.create({
  registries: {
    scopes: { '@acme': 'https://pkgs.dev.azure.com/acme/_packaging/feed/npm/registry/' },
    credentials: async ({ registry, refresh }) => {
      const result = await msal.acquireTokenSilent({ scopes: ['499b84ac-1321-427f-aa17-267ca6975798/.default'], forceRefresh: refresh });
      return { token: result.accessToken, expiresAt: result.expiresOn.getTime() };
    },
    lock: true,
  },
});
// After sign-out: kernel.clearRegistryCredentials();  after a tenant switch: kernel.setRegistries({ ... })
```

Requests are made by your page, so the registry must allow your page's
origin through CORS, unless the registry URL is on your own origin (Pattern A).
On a 401 or 403 the callback is asked once more with `refresh: true`.

## Pattern C: .npmrc inside the workspace

npm in the workspace reads the same files real npm does: `~/.npmrc` (or
`npm_config_userconfig`), then `/project/.npmrc`, then `npm_config_*`
variables, then `--registry`.

```sh
npm config set @acme:registry https://npm.acme.dev/
npm config set //npm.acme.dev/:_authToken '${NPM_TOKEN}'    # expanded from the environment at install time
npm login --registry=https://npm.acme.dev/ --scope=@acme --auth-token=<token>
npm whoami --registry=https://npm.acme.dev/
npm config list                                             # tokens show as (protected)
npm logout --scope=@acme
```

Supported keys: `registry`, `@scope:registry`, `//host/path/:_authToken`,
`:_auth`, `:username` + `:_password`. Tokens follow npm's prefix ("nerf
dart") rules and are sent only to URLs under the registry they belong to.
Interactive `npm login` (web or password prompts) is not available in the
browser. Use an access token as shown above.

A registry chosen by workspace files gets no more network reach than
workspace code: its domain must be in the host's `allowedFetchDomains`
(`network` option or the IDE network settings). Otherwise installs stop with
an explanation. They never fall back to the public registry.

## Identity providers

`createOidcAuth` works with any OpenID Connect provider that supports the
authorization code flow with PKCE (S256). Register the redirect URI
`https://<your-host>/__webnoder__/auth/callback` (or set `redirectUri`).

| Provider | `issuer` | Notes |
| --- | --- | --- |
| Microsoft Entra ID | `https://login.microsoftonline.com/<tenant-id>/v2.0` | Enable the `groups` claim to use `allowedGroups` (values are group object ids) |
| Okta | `https://<org>.okta.com` or `https://<org>.okta.com/oauth2/default` | Add a `groups` claim to the ID token |
| Google Workspace | `https://accounts.google.com` | Use `allowedEmailDomains: ['acme.com']`; Google has no groups claim |
| Auth0 | `https://<tenant>.auth0.com/` | Groups via a namespaced claim: `groupsClaim: 'https://acme.com/groups'` |
| Keycloak | `https://<host>/realms/<realm>` | Add a group-membership mapper named `groups` |
| Ping / OneLogin / JumpCloud | Discovery issuer URL | Standard OIDC |

What it does: discovery with an issuer check, `state` bound to the browser
by a short-lived cookie per sign-in (login CSRF; sign-ins started in several
tabs each complete), a `nonce`, PKCE S256, and ID token signature verification
against the provider JWKS (RS/PS/ES 256-512 and EdDSA, with key rotation, also
for tokens without a `kid`; `none` and HMAC are refused). It also checks issuer,
audience, `azp`, expiry and not-before. Sessions are server-side with an
opaque `__Host-` HttpOnly cookie and a new id on every sign-in. It enforces
email-domain and group rules (a verified email is required for domain rules),
supports RP-initiated logout at the IdP, and refreshes access tokens with
`keepTokens`. `GET /__webnoder__/auth/session` tells the page who is signed in
without exposing any token.

Logout is `POST /__webnoder__/auth/logout` (a cross-site `Origin` or
`Sec-Fetch-Site` is refused). A `GET` logs out only when it comes from your own
site or a typed URL; a link or redirect from another site gets a confirmation
page whose button posts the logout, so no other site can sign your users out.

## SAML

SAML assertions are XML signatures, and hand-written XML signature
verification is a well-known source of authentication bypasses. WebNoder
therefore does not parse SAML itself. Choose one of these:

1. **SSO edge proxy (recommended).** Cloudflare Access, Google IAP or a
   similar proxy terminates SAML against your IdP and forwards a signed JWT.
   WebNoder verifies it:

   ```js
   import { cloudflareAccess, googleIap, createJwtHeaderAuth } from 'webnoder/server';
   const auth = cloudflareAccess({ teamDomain: 'acme.cloudflareaccess.com', audience: '<application AUD tag>', allowedGroups: ['eng'] });
   // or googleIap({ audience: '/projects/123/global/backendServices/456' })
   // or createJwtHeaderAuth({ header: 'x-auth-assertion', issuer, audience, jwksUri })
   app.use(auth.middleware);
   const registry = createRegistryProxy({ upstream, authenticate: auth.authenticate });
   ```

2. **Your existing SAML stack.** If your server already has SAML sessions
   (passport-saml, a commercial SSO gateway), pass any `authenticate(request)`
   that returns the user, or `null` when nobody is signed in, to
   `createRegistryProxy`.

3. **The IdP's OIDC interface.** Entra ID, Okta, Ping and OneLogin expose
   the same users over OpenID Connect, so `createOidcAuth` applies directly.

## Registry recipes

| Registry | URL | Credentials |
| --- | --- | --- |
| JFrog Artifactory | `https://<org>.jfrog.io/artifactory/api/npm/<repo>/` | Access token as `token` (or OIDC token exchange via `credentials`) |
| Sonatype Nexus | `https://nexus.acme.com/repository/<npm-group>/` | `token` (npm Bearer realm) or `username` + `password` |
| GitHub Packages | `https://npm.pkg.github.com/` | Token with `read:packages`; has no CORS, so use Pattern A |
| GitLab | `https://gitlab.acme.com/api/v4/projects/<id>/packages/npm/` | Deploy or personal token as `token` |
| Azure Artifacts | `https://pkgs.dev.azure.com/<org>/_packaging/<feed>/npm/registry/` | Entra access token (Pattern B) or PAT via `basic` |
| AWS CodeArtifact | `https://<domain>-<account>.d.codeartifact.<region>.amazonaws.com/npm/<repo>/` | `credentials` calling `GetAuthorizationToken` server-side (12-hour tokens) |
| Verdaccio | `https://verdaccio.acme.com/` (http allowed for localhost) | `token` |

Registries that redirect tarballs to a CDN work with Patterns A and B: the
token is dropped whenever a redirect leaves the registry's origin. With
Pattern C, an authenticated request never follows a redirect (the browser
could replay the token), so use Pattern A for such registries. Use
`tarballOrigins` on the proxy when a registry serves tarballs from a second
origin you trust.

## Security guarantees

- Registry tokens never enter the workspace VFS, the lockfile
  (`resolved` holds only URLs), `.webnoder-package.json`, command output or
  error messages. The tests search the whole workspace and output for the token string.
- With Pattern A, tokens never reach the browser at all; with Pattern B they
  stay in the host page, which the opaque-origin kernel cannot read.
- Credentials are only sent to their own registry (prefix match on host and
  path). Never across a cross-origin redirect, never over plain http except
  to localhost, never inside URLs (URLs with embedded credentials are refused).
- Workspace files cannot redirect locked installs. Without `lock`, a registry
  named by workspace files must be in `allowedFetchDomains`, and a scoped
  package configured for a private registry is never looked up on the public
  registry (no dependency confusion through fallback).
- Integrity (SHA-512 SRI from the packument) is verified for every tarball
  from every registry, as for the public registry.
- Private packuments are never written to the browser's Cache Storage.
- The registry proxy is read-only (publish, unpublish and dist-tag return
  405), fetches only its configured upstream origins (a forged tarball id
  returns 404, so it is not an open proxy or SSRF gadget), never forwards
  browser cookies upstream, and returns upstream 401/403 as an opaque 502
  without upstream details.

## Limits

- No in-browser SAML parsing (by design, see [SAML](#saml)).
- No interactive `npm login`; use tokens or SSO.
- Publishing to a registry from inside the workspace is not supported.
- The default session store is in-memory; use a shared store for several
  server instances.
- The kernel's Content-Security-Policy is fixed at boot: a registry the kernel
  must reach directly (not relayed) has to be configured before `start()`.
- WebNoder has no third-party security certification. Review the code and
  your IdP configuration with your security team.
