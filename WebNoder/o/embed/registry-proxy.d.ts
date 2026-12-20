import type { FetchHandler, NodeMiddleware } from './http-adapter.js';
export type { FetchHandler, NodeMiddleware } from './http-adapter.js';
import type { SsoSession } from './sso.js';

export interface RegistryUpstream {
  url: string;
  token?: string;
  basic?: string;
  username?: string;
  password?: string;
  headers?: Record<string, string>;
  /** Other origins this registry serves tarballs from (no credentials are sent there). */
  tarballOrigins?: string[];
}

export interface RegistryProxyOptions {
  /** Default "/__webnoder__/registry". */
  basePath?: string;
  /** Registry for unscoped packages. Default https://registry.npmjs.org/ */
  upstream?: string | RegistryUpstream;
  scopes?: Record<string, string | RegistryUpstream>;
  /** Per-request credentials (per-user tokens, vault lookups, IdP access tokens). */
  credentials?: (context: { upstream: string; scope: string | null; session: SsoSession | any; request: Request }) => Promise<Omit<RegistryUpstream, 'url' | 'tarballOrigins'> | null> | Omit<RegistryUpstream, 'url' | 'tarballOrigins'> | null;
  /** Who may use the proxy, e.g. oidc.authenticate. Required unless allowAnonymous. */
  authenticate?: (request: Request) => Promise<SsoSession | any | null> | SsoSession | any | null;
  allowAnonymous?: boolean;
  /** Shared key (at least 32 characters) for signing tarball ids. Set it when several proxy instances serve one site; otherwise each instance uses a random key. */
  tarballSecret?: string;
  /** Per-package access control. */
  authorize?: (session: SsoSession | any, target: { name: string; scope: string | null; upstream: string }) => boolean | Promise<boolean>;
  /** The site's public origin (http/https), used in rewritten tarball URLs. Required when `trustProxy` is set. */
  publicOrigin?: string;
  /** Read X-Forwarded-Proto/-Host; only behind a proxy that sets them. Requires `publicOrigin`. */
  trustProxy?: boolean;
  maxPackumentBytes?: number;
  timeoutMs?: number;
  fetch?: typeof fetch;
  onError?: (error: Error) => void;
}

export interface RegistryProxy {
  handle: FetchHandler;
  middleware: NodeMiddleware;
  basePath: string;
}

export function createRegistryProxy(options: RegistryProxyOptions): RegistryProxy;
