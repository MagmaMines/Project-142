import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const COOP_HEADER = 'Cross-Origin-Opener-Policy';
export const COEP_HEADER = 'Cross-Origin-Embedder-Policy';
export const CORP_HEADER = 'Cross-Origin-Resource-Policy';
export const ORIGIN_AGENT_HEADER = 'Origin-Agent-Cluster';
export const SW_ALLOWED_HEADER = 'Service-Worker-Allowed';
export const DEFAULT_BASE_PATH = '/__webnoder__';

const EMBED_DIR = path.dirname(fileURLToPath(import.meta.url));
const SITE_DIR = path.resolve(EMBED_DIR, '..', 'site');

export function resolveEmbedAssets() {
  return {
    embedDir: EMBED_DIR,
    siteDir: SITE_DIR,
    kernelPath: path.join(EMBED_DIR, 'webnoder-kernel.js'),
    swPath: path.join(SITE_DIR, 'coi-sw.js'),
  };
}

export function normalizeBasePath(basePath = DEFAULT_BASE_PATH) {
  const raw = String(basePath || DEFAULT_BASE_PATH).trim();
  if (!raw || raw === '/') return '';
  const withLead = raw.startsWith('/') ? raw : '/' + raw;
  return withLead.replace(/\/+$/, '');
}

/* The accepted isolation policies; the first value is the default. A value
 * outside the list is a configuration error and throws (NTF-126): a typo such
 * as `coep: 'credentialles'` used to fall back to the default without a word,
 * so an operator could ship a different policy from the one they wrote. */
export const ISOLATION_OPTION_VALUES = Object.freeze({
  coop: Object.freeze(['same-origin', 'same-origin-allow-popups']),
  coep: Object.freeze(['require-corp', 'credentialless']),
  corp: Object.freeze(['same-origin', 'same-site', 'cross-origin']),
});

function isolationOption(options, key) {
  const allowed = ISOLATION_OPTION_VALUES[key];
  const value = options[key];
  if (value === undefined || value === null) return allowed[0];
  if (typeof value === 'string' && allowed.includes(value)) return value;
  const error = new TypeError(`WebNoder: invalid "${key}" option ${JSON.stringify(value)}; expected ${allowed.map(item => `'${item}'`).join(', ')} (or leave it unset for '${allowed[0]}')`);
  error.code = 'ERR_WEBNODER_INVALID_OPTION';
  throw error;
}

export function getCrossOriginIsolationHeaders(options = {}) {
  options = options || {};
  const coep = isolationOption(options, 'coep');
  const corp = isolationOption(options, 'corp');
  const coop = isolationOption(options, 'coop');
  const headers = {
    [COOP_HEADER]: coop,
    [COEP_HEADER]: coep,
    [CORP_HEADER]: corp,
    [ORIGIN_AGENT_HEADER]: '?1',
  };
  if (options.extraHeaders && typeof options.extraHeaders === 'object') {
    for (const [k, v] of Object.entries(options.extraHeaders)) {
      if (v !== undefined && v !== null) headers[k] = String(v);
    }
  }
  return headers;
}

export function shouldExcludePath(pathname, exclude) {
  if (!exclude) return false;
  if (typeof exclude === 'function') return Boolean(exclude(pathname));
  if (exclude instanceof RegExp) { const index = exclude.lastIndex; try { exclude.lastIndex = 0; return exclude.test(pathname); } finally { exclude.lastIndex = index; } }
  if (Array.isArray(exclude)) return exclude.some(item => shouldExcludePath(pathname, item));
  if (typeof exclude === 'string') return pathname.startsWith(exclude);
  return false;
}

export function applyNodeIsolationHeaders(res, headersMap) {
  if (!res || typeof res.setHeader !== 'function') return;
  for (const [key, value] of Object.entries(headersMap)) {
    res.setHeader(key, value);
  }
}

/* Asset bodies are shared by every handler (NTF-158): createWebAssetResponse()
 * builds a handler per call, and a per-handler cache meant a fresh 7.7 MB
 * readFileSync on every request. A file is re-read only when its size, mtime
 * or ctime changes; `revalidateMs` lets a caller skip even the stat for a while. */
const ASSET_BODIES = new Map();

export function createAssetHandler(options = {}, { revalidateMs = 0 } = {}) {
  const assets = resolveEmbedAssets();
  const basePath = normalizeBasePath(options.basePath);
  const kernelFile = options.kernelPath ? path.resolve(options.kernelPath) : assets.kernelPath;
  const swFile = options.swPath ? path.resolve(options.swPath) : assets.swPath;
  const isoHeaders = getCrossOriginIsolationHeaders(options);

  const kernelRoute = basePath + '/webnoder-kernel.js';
  const baseSwRoute = basePath + '/coi-sw.js';
  const rootSwRoute = '/coi-sw.js';
  function readCached(filePath) {
    let entry = ASSET_BODIES.get(filePath);
    const now = Date.now();
    if (entry && revalidateMs > 0 && now - entry.checkedAt < revalidateMs) return entry.body;
    const stat = fs.statSync(filePath);
    if (!entry || entry.size !== stat.size || entry.mtimeMs !== stat.mtimeMs || entry.ctimeMs !== stat.ctimeMs) {
      const body = fs.readFileSync(filePath);
      entry = { body, size: stat.size, mtimeMs: stat.mtimeMs, ctimeMs: stat.ctimeMs, checkedAt: now };
      ASSET_BODIES.set(filePath, entry);
    } else entry.checkedAt = now;
    return entry.body;
  }

  function matchAsset(rawUrl) {
    let pathname = '/';
    try {
      pathname = decodeURIComponent(new URL(String(rawUrl || '/'), 'http://localhost').pathname);
    } catch {
      return null;
    }
    if (pathname === kernelRoute || (options.serveRootKernel && pathname === '/webnoder-kernel.js')) {
      return { kind: 'kernel', filePath: kernelFile, pathname };
    }
    if (pathname === rootSwRoute || pathname === baseSwRoute) {
      return { kind: 'sw', filePath: swFile, pathname };
    }
    return null;
  }

  return {
    basePath,
    kernelRoute,
    swRoute: rootSwRoute,
    isolationHeaders: isoHeaders,
    matchAsset,
    readAssetBytes(filePath) {
      return readCached(filePath);
    },
    serveNode(req, res) {
      const method = String(req?.method || 'GET').toUpperCase();
      if (method !== 'GET' && method !== 'HEAD') return false;
      const hit = matchAsset(req?.url || '/');
      if (!hit) return false;
      const body = readCached(hit.filePath);
      applyNodeIsolationHeaders(res, isoHeaders);
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Length', String(body.byteLength));
      if (hit.kind === 'sw') {
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader(SW_ALLOWED_HEADER, '/');
      } else {
        res.setHeader('Cache-Control', 'public, max-age=300');
      }
      res.statusCode = 200;
      if (method === 'HEAD') res.end();
      else res.end(body);
      return true;
    },
  };
}
