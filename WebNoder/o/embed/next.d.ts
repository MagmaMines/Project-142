import type { WebNoderIntegrationOptions } from './vite.js';

export interface WebNoderNextOptions extends WebNoderIntegrationOptions {
  source?: string;
}

export interface NextHeaderRule {
  source: string;
  headers: Array<{ key: string; value: string }>;
}

export function getCrossOriginIsolationHeaders(options?: WebNoderIntegrationOptions): Record<string, string>;
export function getWebNoderHeaders(options?: WebNoderNextOptions): NextHeaderRule[];
export function resolveEmbedAssets(): { embedDir: string; siteDir: string; kernelPath: string; swPath: string };
export function withWebNoder<T extends { headers?: () => Promise<NextHeaderRule[]> }>(nextConfig?: T, options?: WebNoderNextOptions): T & { headers: () => Promise<NextHeaderRule[]> };
export default withWebNoder;
