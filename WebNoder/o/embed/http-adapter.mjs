/* Bridges web-standard `Request -> Response` handlers to Node / Express /
 * Connect middleware. Used by the SSO and registry-proxy helpers so each is
 * written once and works in both worlds.
 *
 * Internal module: it ships because webnoder/sso and webnoder/registry-proxy
 * import it, but it is not a package entry point and may change in any release.
 * The FetchHandler and NodeMiddleware types are re-exported from those entry points. */

const HOP_BY_HOP = new Set(['connection', 'keep-alive', 'proxy-connection', 'transfer-encoding', 'upgrade', 'te', 'trailer']);

/** Builds a Fetch `Request` from a Node `IncomingMessage` (body is not read: these handlers only need GET/HEAD/POST without a body). */
export function nodeRequestToFetch(req, { trustProxy = false } = {}) {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers || {})) {
    if (value === undefined || HOP_BY_HOP.has(key)) continue;
    if (Array.isArray(value)) for (const item of value) headers.append(key, item);
    else headers.set(key, String(value));
  }
  const forwardedProto = trustProxy ? String(req.headers?.['x-forwarded-proto'] || '').split(',')[0].trim() : '';
  const forwardedHost = trustProxy ? String(req.headers?.['x-forwarded-host'] || '').split(',')[0].trim() : '';
  const encrypted = Boolean(req.socket && req.socket.encrypted);
  const proto = forwardedProto === 'https' || forwardedProto === 'http' ? forwardedProto : encrypted ? 'https' : 'http';
  const host = forwardedHost || req.headers?.host || 'localhost';
  const url = new URL(String(req.originalUrl || req.url || '/'), proto + '://' + host);
  return new Request(url, { method: req.method || 'GET', headers });
}

/** Writes a Fetch `Response` onto a Node `ServerResponse`, streaming the body. */
export async function writeFetchResponse(res, response) {
  const cookies = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
  response.headers.forEach((value, key) => {
    if (key.toLowerCase() === 'set-cookie' || HOP_BY_HOP.has(key.toLowerCase())) return;
    res.setHeader(key, value);
  });
  if (cookies.length) res.setHeader('Set-Cookie', cookies);
  res.statusCode = response.status;
  if (response.statusText) res.statusMessage = response.statusText;
  if (!response.body) { res.end(); return; }
  const reader = response.body.getReader();
  let aborted = Boolean(res.destroyed);
  let wake = null;
  /* A client that disconnects while the socket is full never sends 'drain', so
   * the wait also ends on 'close' or 'error' (NTF-151); otherwise every
   * cancelled download left this promise, and its stream, pending forever. */
  const onClose = () => { aborted = true; reader.cancel().catch(() => {}); if (wake) wake(); };
  res.once('close', onClose);
  res.once('error', onClose);
  try {
    while (!aborted) {
      const { value, done } = await reader.read();
      if (done || aborted) break;
      if (!res.write(value) && !aborted) {
        await new Promise(resolve => {
          wake = resolve;
          res.once('drain', resolve);
        });
        res.off('drain', wake);
        wake = null;
      }
    }
  } finally {
    res.off('close', onClose);
    res.off('error', onClose);
    if (aborted) reader.cancel().catch(() => {});
    if (!res.writableEnded && !res.destroyed) res.end();
  }
}

/**
 * Turns `handle(request) => Promise<Response|null>` into Express/Connect
 * middleware: a `null` result calls `next()`.
 */
export function toNodeMiddleware(handle, options = {}) {
  return function webnoderHandler(req, res, next) {
    let request;
    try { request = nodeRequestToFetch(req, options); }
    catch (error) { if (typeof next === 'function') return next(error); res.statusCode = 400; res.end(); return undefined; }
    Promise.resolve(handle(request, { req })).then(response => {
      if (!response) { if (typeof next === 'function') next(); else { res.statusCode = 404; res.end(); } return undefined; }
      return writeFetchResponse(res, response);
    }).catch(error => {
      if (typeof next === 'function' && !res.headersSent) next(error);
      else if (!res.headersSent) { res.statusCode = 500; res.end('Internal error'); }
      else res.destroy(error);
    });
    return undefined;
  };
}

export function jsonResponse(status, body, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers },
  });
}
