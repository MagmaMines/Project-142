import {
  SW_ALLOWED_HEADER,
  createAssetHandler,
  shouldExcludePath,
  applyNodeIsolationHeaders,
  getCrossOriginIsolationHeaders,
  resolveEmbedAssets,
} from './shared.mjs';

export { getCrossOriginIsolationHeaders, resolveEmbedAssets };

/** Applies WebNoder Cross-Origin Isolation headers onto a Node HTTP response. */
export function applyIsolationHeaders(res, options = {}) {
  applyNodeIsolationHeaders(res, getCrossOriginIsolationHeaders(options));
}

/**
 * Express / Connect / Node HTTP middleware enforcing COOP/COEP headers and
 * serving local `/__webnoder__/webnoder-kernel.js` and `/coi-sw.js` assets.
 */
export function createWebNoderMiddleware(options = {}) {
  const handler = createAssetHandler(options);
  return function webnoderMiddleware(req, res, next) {
    let pathname = '/';
    try {
      pathname = new URL(String(req?.url || '/'), 'http://localhost').pathname;
    } catch {
      pathname = '/';
    }
    if (handler.serveNode(req, res)) return;
    if (!shouldExcludePath(pathname, options.exclude)) {
      applyNodeIsolationHeaders(res, handler.isolationHeaders);
    }
    if (typeof next === 'function') next();
  };
}

/**
 * Web-standard Fetch handler helper returning a `Response` when the incoming
 * `Request` targets `/__webnoder__/webnoder-kernel.js` or `/coi-sw.js`, or `null`
 * otherwise. Suitable for Next App Router route handlers, Hono, Remix, and
 * SvelteKit hooks.
 */
/* One handler per distinct option set: Fetch-style hosts call this with a fresh
 * options literal on every request (NTF-158). Bodies are revalidated at most
 * once a second, so a request no longer stats or reads the bundle each time. */
const WEB_ASSET_HANDLERS = new Map();
function webAssetHandler(options) {
  let key;
  try { key = JSON.stringify(options, (name, value) => (typeof value === 'function' || value instanceof RegExp ? String(value) : value)); }
  catch { return createAssetHandler(options); }
  let handler = WEB_ASSET_HANDLERS.get(key);
  if (!handler) {
    if (WEB_ASSET_HANDLERS.size >= 32) WEB_ASSET_HANDLERS.delete(WEB_ASSET_HANDLERS.keys().next().value);
    handler = createAssetHandler(options, { revalidateMs: 1000 });
    WEB_ASSET_HANDLERS.set(key, handler);
  }
  return handler;
}

export function createWebAssetResponse(request, options = {}) {
  const handler = webAssetHandler(options || {});
  const method = String(request?.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') return null;
  const hit = handler.matchAsset(request?.url || '/');
  if (!hit) return null;
  const body = handler.readAssetBytes(hit.filePath);
  const headers = new Headers(handler.isolationHeaders);
  headers.set('Content-Type', 'application/javascript; charset=utf-8');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Content-Length', String(body.byteLength));
  if (hit.kind === 'sw') {
    headers.set('Cache-Control', 'no-cache');
    headers.set(SW_ALLOWED_HEADER, '/');
  } else {
    headers.set('Cache-Control', 'public, max-age=300');
  }
  return new Response(method === 'HEAD' ? null : body, { status: 200, headers });
}

export { createRegistryProxy } from './registry-proxy.mjs';
export { createOidcAuth, createJwtHeaderAuth, createJwtVerifier, createMemorySessionStore, cloudflareAccess, googleIap } from './sso.mjs';
