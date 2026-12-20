/* Structural Node types: node:http IncomingMessage/ServerResponse, Express and
   Connect objects all satisfy them, and consumers need no @types/node. */
export interface IsolationRequest {
  method?: string;
  url?: string;
}
export interface IsolationResponse {
  statusCode: number;
  setHeader(name: string, value: string | number | readonly string[]): unknown;
  end(chunk?: string | Uint8Array): unknown;
}
import type { WebNoderIntegrationOptions } from './vite.js';

export function getCrossOriginIsolationHeaders(options?: WebNoderIntegrationOptions): Record<string, string>;
export function resolveEmbedAssets(): { embedDir: string; siteDir: string; kernelPath: string; swPath: string };
export function applyIsolationHeaders(res: Pick<IsolationResponse, 'setHeader'>, options?: WebNoderIntegrationOptions): void;
export function createWebNoderMiddleware(options?: WebNoderIntegrationOptions): (req: IsolationRequest, res: IsolationResponse, next?: () => void) => void;
export function createWebAssetResponse(request: Request, options?: WebNoderIntegrationOptions): Response | null;

export { createRegistryProxy } from './registry-proxy.js';
export type { RegistryProxyOptions, RegistryUpstream } from './registry-proxy.js';
export { createOidcAuth, createJwtHeaderAuth, createJwtVerifier, createMemorySessionStore, cloudflareAccess, googleIap } from './sso.js';
export type { OidcAuthOptions, JwtHeaderAuthOptions, SsoUser, SsoSession, SessionStore } from './sso.js';
