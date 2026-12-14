import type { IncomingMessage, ServerResponse } from 'node:http';
import type { WebNoderIntegrationOptions } from './vite.js';

export function getCrossOriginIsolationHeaders(options?: WebNoderIntegrationOptions): Record<string, string>;
export function resolveEmbedAssets(): { embedDir: string; siteDir: string; kernelPath: string; swPath: string };
export function applyIsolationHeaders(res: ServerResponse, options?: WebNoderIntegrationOptions): void;
export function createWebNoderMiddleware(options?: WebNoderIntegrationOptions): (req: IncomingMessage, res: ServerResponse, next?: () => void) => void;
export function createWebAssetResponse(request: Request, options?: WebNoderIntegrationOptions): Response | null;

export { createRegistryProxy } from './registry-proxy.js';
export type { RegistryProxyOptions, RegistryUpstream } from './registry-proxy.js';
export { createOidcAuth, createJwtHeaderAuth, createJwtVerifier, createMemorySessionStore, cloudflareAccess, googleIap } from './sso.js';
export type { OidcAuthOptions, JwtHeaderAuthOptions, SsoUser, SsoSession, SessionStore } from './sso.js';
