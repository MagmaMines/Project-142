/* Compile-only acceptance for private registries and SSO. */
import { create } from '../../o/embed/webnoder-kernel.js';
import { createOidcAuth, cloudflareAccess, type SsoSession } from '../../o/embed/sso.js';
import { createRegistryProxy } from '../../o/embed/registry-proxy.js';

export async function exerciseEnterpriseTypes(getToken: () => Promise<string>) {
  const kernel = create({
    autostart: false,
    loading: false,
    registries: {
      default: '/__webnoder__/registry/',
      scopes: { '@acme': 'https://npm.acme.dev/' },
      credentials: async ({ registry, refresh }) => (registry.includes('acme') ? { token: await getToken(), expiresAt: Date.now() + (refresh ? 0 : 60000) } : null),
      lock: true,
    },
  });
  const routing = kernel.setRegistries({ scopes: { '@acme': 'https://npm.acme.dev/' }, credentials: { 'https://npm.acme.dev/': { token: 't' } } });
  if (routing) routing.relay.map(url => url.toUpperCase());
  kernel.clearRegistryCredentials();

  const oidc = createOidcAuth({ issuer: 'https://acme.okta.com', clientId: 'webnoder', protect: true, allowedGroups: ['eng'], keepTokens: true });
  const proxy = createRegistryProxy({
    upstream: { url: 'https://acme.jfrog.io/artifactory/api/npm/npm/', token: 'server-side' },
    scopes: { '@acme': { url: 'https://npm.pkg.github.com/', token: 'ghp' } },
    authenticate: oidc.authenticate,
    authorize: (session: SsoSession, { name }) => session.user.groups.includes('eng') || !name.startsWith('@acme/'),
    credentials: async ({ session }) => ({ token: (await oidc.getAccessToken(session)) || '' }),
  });
  const edge = cloudflareAccess({ teamDomain: 'acme.cloudflareaccess.com', audience: 'aud' });
  const response: Response | null = (await oidc.handle(new Request('https://ide.acme.dev/'))) ?? (await proxy.handle(new Request('https://ide.acme.dev/')));
  return [response, edge, proxy.middleware, oidc.middleware] as const;
}
