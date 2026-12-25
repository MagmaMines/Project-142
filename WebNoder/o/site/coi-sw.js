/* @webnoder-boot-screen-start (generated from o/runtime/boot-screen.js by tools/sync-embedded.mjs) */
/* Shared preview-only loading surface. No simulated completion, runtime
 * rename, host-page overlay, or project-code evaluation. */
(function installWebNoderBootScreen(global) {
  "use strict";
  if (global.WebNoderBootScreen) return;
  const css = `:host{all:initial;color-scheme:dark;display:block}*{box-sizing:border-box;margin:0;padding:0}.screen{background:#000;color:#fff;min-height:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;font:15px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;overflow:auto;padding:24px 16px}.wrap{display:flex;flex-direction:column;align-items:center;gap:24px;text-align:center;width:100%}canvas{width:clamp(64px,20vh,160px);height:clamp(64px,20vh,160px);image-rendering:pixelated}.msg{font-weight:500;letter-spacing:.2px}.g{color:#4ade80}.b{color:#60a5fa}.bar{display:flex;gap:4px;padding:4px;border:1px solid #333;width:min(340px,88%)}.seg{flex:1;height:14px;min-width:0;border:1px solid #444;background:#000}.on{background:#e5e5e5}.pct,.stage{font-size:12px;color:#aaa;font-variant-numeric:tabular-nums;overflow-wrap:anywhere;max-width:560px}.stage{min-height:18px}footer{margin-top:28px;text-align:center;font-size:12px;color:#888;letter-spacing:.5px}button{font:inherit;color:#fff;background:#151515;border:1px solid #777;padding:7px 16px;cursor:pointer}button:focus-visible{outline:2px solid #60a5fa;outline-offset:3px}[hidden]{display:none!important}@media(max-height:450px){.wrap{gap:10px}footer{margin-top:10px}canvas{width:64px;height:64px}}`;
  const markup =
    '<div class="screen"><div class="wrap"><canvas width="40" height="40" aria-hidden="true"></canvas><p class="msg"><span class="g">Booting your app in</span> <span class="b">browser</span><span class="g">..</span></p><div class="bar" role="progressbar" aria-label="Runtime startup stages" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">' +
    '<div class="seg"></div>'.repeat(20) +
    '</div><div class="pct">0%</div><p class="stage" role="status" aria-live="polite">Starting container…</p><button type="button" hidden>Dismiss</button></div><footer>Powered by Beyoneer.xyz</footer></div>';
  function draw(canvas) {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const hex = (dx, dy, ap) =>
      Math.abs(dx) <= ap && 0.5 * Math.abs(dx) + 0.866 * Math.abs(dy) <= ap;
    const side = (x, y, a, b) =>
      (x - b[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (y - b[1]);
    const tri = (x, y, t) => {
      const d = [
        side(x, y, t[0], t[1]),
        side(x, y, t[1], t[2]),
        side(x, y, t[2], t[0]),
      ];
      return d.every((v) => v >= 0) || d.every((v) => v <= 0);
    };
    const arrows = [
      [
        [-5.6, -5.6],
        [-2.4, -11.2],
        [6.4, -8.8],
      ],
      [
        [-5.6, 2.4],
        [-2.4, -3.2],
        [6.4, -0.8],
      ],
      [
        [-5.6, 10.4],
        [-2.4, 4.8],
        [6.4, 7.2],
      ],
    ];
    for (let y = 0; y < 40; y++)
      for (let x = 0; x < 40; x++) {
        const dx = x + 0.5 - 20,
          dy = y + 0.5 - 20;
        let col = null;
        if (hex(dx, dy, 16.4)) col = hex(dx, dy, 12.2) ? "#000" : "#fff";
        if (arrows.some((t) => tri(dx, dy, t))) col = "#fff";
        if (col) {
          ctx.fillStyle = col;
          ctx.fillRect(x, y, 1, 1);
        }
      }
  }
  const scriptTag = code => '<script>' + ('(function(){' + code + '})();').replace(/<\/script/gi, '<\\/script') + '<' + '/script>';
  // Run `callback` once the host has laid out and painted at least one frame.
  // requestAnimationFrame is paused in background tabs, so a timer backs it up.
  function afterLayout(view, callback) {
    let done = false;
    const run = () => { if (done) return; done = true; view.clearTimeout(fallback); callback(); };
    const fallback = view.setTimeout(run, 250);
    if (typeof view.requestAnimationFrame === 'function') view.requestAnimationFrame(() => view.requestAnimationFrame(run));
  }
  // Render inside the preview browsing context, never as a host-page overlay.
  function mountFrame(frame, options) {
    const view = frame.ownerDocument.defaultView;
    // Authenticates the frame's messages, so it must be unguessable (NTF-169).
    const token = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
    let ended = false, resolveReady, rejectReady;
    let state = { value: 5, text: options.message || 'Connecting virtual app…' };
    const ready = new Promise((resolve, reject) => { resolveReady = resolve; rejectReady = reject; });
    ready.catch(() => {});
    const send = () => { if (!ended) frame.contentWindow?.postMessage({ type: 'webnoder-preview-loading', token, ...state }, '*'); };
    const receive = event => {
      if (event.source !== frame.contentWindow || event.data?.type !== 'webnoder-preview-loading-ready' || event.data.token !== token) return;
      clearTimeout(timer); send(); resolveReady();
    };
    const timer = setTimeout(() => { rejectReady(new Error('Preview loading document was blocked by iframe/CSP permissions.')); }, 60000);
    view.addEventListener('message', receive);
    const code = '(' + installWebNoderBootScreen.toString() + ')(globalThis);' +
      'const loading=WebNoderBootScreen.mount(document.documentElement,{phase:"preview"});' +
      'const token=' + JSON.stringify(token) + ';' +
      'addEventListener("message",event=>{const m=event.data;if(event.source!==parent||m?.type!=="webnoder-preview-loading"||m.token!==token)return;if(m.destroy)loading.destroy();else if(m.error)loading.fail(m.error);else loading.update(m.value,m.text);});' +
      'addEventListener("load",()=>parent.postMessage({type:"webnoder-preview-loading-ready",token},"*"),{once:true});';
    frame.onload = null;
    // A frame must be laid out at its real size BEFORE it is navigated.
    // Engines that put sandboxed frames in their own process (Chromium 159+
    // does by default) can otherwise keep a 0x0 layout viewport in the frame
    // process — the document renders nothing and never receives input, for
    // this document and every later one. Un-hiding and navigating in the same
    // task loses ~30% of the time locally; un-hide, let two animation frames
    // pass (layout + size propagation), then navigate: 0 failures in 40.
    const wasUnrendered = frame.hidden || !frame.getClientRects().length;
    frame.hidden = false;
    const html = '<!doctype html><html><head><meta charset="utf-8"><title>Loading app</title></head><body style="margin:0;background:#000">' + scriptTag(code) + '</body></html>';
    const navigate = () => { if (ended) return; frame.removeAttribute('src'); frame.srcdoc = html; };
    if (wasUnrendered) afterLayout(view, navigate); else navigate();
    const destroy = () => {
      if (ended) return;
      frame.contentWindow?.postMessage({ type: 'webnoder-preview-loading', token, destroy: true }, '*');
      ended = true; clearTimeout(timer); view.removeEventListener('message', receive);
      rejectReady(new Error('Preview loading was cancelled.'));
    };
    return Object.freeze({
      element: frame, ready, destroy,
      update(value, text) { if (ended || state.error) return; state = { value: Math.max(state.value, Math.min(95, Number(value) || 0)), text: String(text || state.text) }; send(); },
      fail(error) { if (ended) return; state = { ...state, error: String(error?.message || error || 'Preview failed') }; send(); },
      complete() { if (ended || state.error) return; destroy(); view.dispatchEvent(new view.CustomEvent('beyoneer:ready', { detail: { phase: 'preview' } })); },
    });
  }
  // Keep the loader in the actual app document until its load event (including
  // module/style/image loads), not just while the virtual HTTP request runs.
  function decoratePreview(html) {
    const code = '(' + installWebNoderBootScreen.toString() + ')(globalThis);' +
      'const previewLoading=WebNoderBootScreen.mount(document.documentElement,{phase:"preview",message:"Loading app document…"});' +
      'previewLoading.update(75);addEventListener("load",()=>previewLoading.destroy(),{once:true});';
    const script = scriptTag(code);
    if (/<head\b[^>]*>/i.test(html)) return html.replace(/<head\b[^>]*>/i, match => match + script);
    if (/<html\b[^>]*>/i.test(html)) return html.replace(/<html\b[^>]*>/i, match => match + '<head>' + script + '</head>');
    const doctype = /^\s*<!doctype[^>]*>/i.exec(html);
    return (doctype ? doctype[0] : '<!doctype html>') + '<head>' + script + '</head>' + (doctype ? html.slice(doctype[0].length) : html);
  }
  function mount(target, options = {}) {
    if (options.frame) return mountFrame(target, options);
    const doc = target.ownerDocument || target;
    const host = doc.createElement("div");
    host.setAttribute("data-webnoder-boot", "");
    host.style.cssText = options.inline
      ? "display:block;width:100%;height:100%"
      : "position:fixed;inset:0;z-index:2147483000;background:#000";
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = "<style>" + css + "</style>" + markup;
    target.appendChild(host);
    draw(root.querySelector("canvas"));
    const bar = root.querySelector(".bar"),
      pct = root.querySelector(".pct"),
      stage = root.querySelector(".stage");
    let progress = 0,
      ended = false,
      failed = false;
    const view = doc.defaultView;
    const destroy = () => {
      if (ended) return;
      ended = true;
      host.remove();
    };
    const update = (value, text) => {
      if (ended || failed) return;
      progress = Math.max(progress, Math.min(95, Number(value) || 0));
      bar.setAttribute("aria-valuenow", String(progress));
      pct.textContent = progress + "%";
      root
        .querySelectorAll(".seg")
        .forEach((s, i) =>
          s.classList.toggle("on", i < Math.floor(progress / 5)),
        );
      if (text) stage.textContent = String(text);
    };
    update(5, options.message || "Starting container…");
    return Object.freeze({
      element: host,
      update,
      destroy,
      complete() {
        if (ended || failed) return;
        bar.setAttribute("aria-valuenow", "100");
        pct.textContent = "100%";
        destroy();
        view.dispatchEvent(
          new view.CustomEvent("beyoneer:ready", {
            detail: { phase: options.phase || "container" },
          }),
        );
      },
      fail(error) {
        if (ended || failed) return;
        failed = true;
        stage.setAttribute("role", "alert");
        stage.textContent = String(error?.message || error || "Startup failed");
        pct.textContent = "Startup stopped";
        bar.setAttribute("aria-valuetext", "Startup failed");
        const button = root.querySelector("button");
        button.hidden = false;
        button.onclick = destroy;
      },
    });
  }
  // A missing IDE shell is a page-level offline error, not app startup.
  function offlineDocument() {
    return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline</title><body><h1>Offline</h1><p>Offline and no cached workspace is available. Reconnect and reload this page.</p></body></html>';
  }
  global.WebNoderBootScreen = Object.freeze({ mount, decoratePreview, offlineDocument });
})(typeof globalThis !== "undefined" ? globalThis : self);

/* @webnoder-boot-screen-end */
/* WebNoder service worker: cross-origin isolation plus an offline app shell.
 *
 * One worker per scope, so this file does both jobs:
 *   1. injects COOP/COEP/CORP so the page becomes cross-origin isolated on any
 *      static host (unlocking SharedArrayBuffer, Atomics, worker_threads, and parallel tarball extraction);
 *   2. caches the single-file shell so the IDE still boots with no network.
 *
 * It deliberately does not touch the npm registry: package downloads are the
 * installer's business and must never be served from a stale cache.
 *
 * Cache policy. The worker can end up controlling a host application (the
 * framework adapters serve it with `Service-Worker-Allowed: /`), so it caches
 * only what is safe to replay: GET navigations and static subresources
 * (script, style, image, font, manifest, worker) inside its own scope, without
 * an Authorization header, from a `basic` 2xx response that does not say
 * `no-store`. API calls (`fetch()`/XHR), non-GET requests, range requests and
 * everything cross-origin go straight to the network. Navigations are network
 * first; subresources are stale-while-revalidate keyed by their full URL, so
 * `?v=` cache busting still works. The cache is capped at MAX_CACHE_ENTRIES.
 */
const SHELL_CACHE = 'webnoder-shell-v6'; // v6: scoped cache policy; install purges v5 entries cached under the old rules
const STATE_CACHE = 'webnoder-preview-state-v1';
const MAX_CACHE_ENTRIES = 96;
const SCOPE_PATH = (() => {
  try {
    const raw = (self.registration && self.registration.scope) || (self.location.origin + '/');
    const p = new URL(raw, self.location.origin + '/').pathname;
    return p.endsWith('/') ? p : p + '/';
  } catch {
    return '/';
  }
})();
const SHELL_URLS = [SCOPE_PATH, SCOPE_PATH + 'index.html'];
const PREVIEW_PREFIX = SCOPE_PATH + '__webnoder_preview__/';
/* WebKit (Safari, and every browser on iOS) does not implement COEP
 * `credentialless`: it treats it as `unsafe-none`, so a preview document
 * carrying it is refused inside a `require-corp` page ("Refused to display …
 * in a frame because of Cross-Origin-Embedder-Policy", CI, WebKit 27.2).
 * Chromium and Firefox keep `credentialless` (third-party no-cors subresources
 * load without CORP); WebKit gets `require-corp`, which it does implement.
 * Everything this worker serves carries CORP, so its own responses load. */
const WEBKIT_ENGINE = (() => {
  const ua = String((self.navigator && self.navigator.userAgent) || '');
  return /AppleWebKit\//.test(ua) && !/(?:Chrome|Chromium|Edg|OPR)\//.test(ua);
})();
const ISOLATION = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': WEBKIT_ENGINE ? 'require-corp' : 'credentialless',
  'Cross-Origin-Resource-Policy': 'cross-origin',
  'Origin-Agent-Cluster': '?1',
};

const STATIC_DESTINATIONS = new Set(['script', 'style', 'image', 'font', 'manifest', 'worker', 'sharedworker']);
const sameOrigin = url => url.origin === self.location.origin;
const inScope = url => sameOrigin(url) && url.pathname.startsWith(SCOPE_PATH);
const SHELL_PATHS = new Set([SCOPE_PATH, SCOPE_PATH + 'index.html']);
/** A subresource the worker may serve stale-while-revalidate. */
const cacheableAsset = (request, url) =>
  request.method === 'GET' && inScope(url) && STATIC_DESTINATIONS.has(request.destination) &&
  !url.pathname.endsWith('.map') && !request.headers.has('authorization');
/** A response that is safe to store and replay later. */
const storable = (request, response) => Boolean(response) && response.ok && (response.type === 'basic' || response.type === 'default') &&
  request.method === 'GET' && !request.headers.has('authorization') &&
  !/(?:^|,)\s*(?:no-store|private)\s*(?:,|$)/i.test(response.headers.get('cache-control') || '') &&
  /* A Set-Cookie response is authenticated output: it must not be cached and
   * replayed later, offline or not (NTF-143). */
  !response.headers.has('set-cookie');
/** event.waitUntil when the event still accepts it (tests and late calls do not). */
const keepAlive = (event, promise) => { try { if (event && typeof event.waitUntil === 'function') event.waitUntil(promise); } catch { /* event already settled */ } return promise; };
async function trimCache(cache) {
  const keys = await cache.keys();
  if (keys.length <= MAX_CACHE_ENTRIES) return;
  // Oldest first (Cache keys keep insertion order); the shell entries stay.
  const evictable = keys.filter(key => !SHELL_PATHS.has(new URL(key.url).pathname));
  await Promise.all(evictable.slice(0, keys.length - MAX_CACHE_ENTRIES).map(key => cache.delete(key)));
}
function store(event, request, response) {
  if (!storable(request, response)) return;
  const copy = response.clone();
  keepAlive(event, caches.open(SHELL_CACHE).then(async cache => { await cache.put(request, copy); await trimCache(cache); }).catch(() => {}));
}

const isolated = response => {
  if (!response || response.status === 0 || response.type === 'opaque') return response;
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(ISOLATION)) headers.set(name, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
};

/** Network first for documents (so an update lands immediately), cache second. */
async function navigation(event) {
  const request = event.request;
  try {
    const response = await fetch(request);
    if (inScope(new URL(request.url))) store(event, request, response);
    return response;
  } catch (error) {
    // Only this worker's own cache: never another application's caches on a shared origin.
    let cached;
    try {
      const cache = await caches.open(SHELL_CACHE);
      cached = await cache.match(request, { ignoreSearch: true });
      // Cache.match is async: chaining promises with || never tries the next URL.
      for (const key of [SCOPE_PATH + 'index.html', SCOPE_PATH]) {
        if (cached) break;
        cached = await cache.match(key);
      }
    } catch { /* storage unavailable */ }
    if (cached) return cached;
    return new Response(WebNoderBootScreen.offlineDocument(), { status: 503, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
  }
}

/** Stale-while-revalidate for in-scope static assets: instant, then refreshed. */
async function asset(event) {
  const request = event.request;
  const cache = await caches.open(SHELL_CACHE);
  // Exact URL match: `app.js?v=2` must never be answered with a cached `app.js?v=1`.
  const cached = await cache.match(request);
  const network = fetch(request)
    .then(response => { store(event, request, response); return response; })
    .catch(() => null);
  if (cached) { keepAlive(event, network); return cached; }
  const response = await network;
  if (response) return response;
  throw new Error('offline and not cached: ' + request.url);
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    for (const url of SHELL_URLS) {
      try { await cache.add(new Request(new URL(url, self.location.origin).href, { cache: 'reload' })); } catch { /* first install may race the server */ }
    }
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('webnoder-shell-') && key !== SHELL_CACHE).map(key => caches.delete(key)));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('webnoder-shell-') && key !== SHELL_CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

const preferredKernelByPort = new Map();
/* Project namespace per kernel client id (NTF-133), learned from the IDE's
 * `webnoder-sw-open` messages and used to key the cookie jars. */
const kernelNamespaces = new Map();
/* Control messages unregister the worker, swap versions, wipe the shell cache
 * or cookies, or claim a port's routing. Preview windows run untrusted app code
 * on this origin, so only the IDE itself (an in-scope, non-preview client) may
 * send them; anything else is ignored without a reply. */
function trustedControlSource(source) {
  return Boolean(source && typeof source.url === 'string' && clientInScope(source) && !isPreviewWindowClient(source));
}
self.addEventListener('message', event => {
  const data = event.data || {};
  if (!trustedControlSource(event.source)) return;
  const reply = value => { try { event.source?.postMessage(value); } catch { /* client is gone */ } };
  if (data.type === 'webnoder-sw-open') {
    const port = Number(data.port);
    if (event.source && event.source.id && Number.isInteger(port) && port > 0 && port < 65536) {
      if (preferredKernelByPort.size > 64) preferredKernelByPort.clear();
      preferredKernelByPort.set(port, { id: event.source.id, at: Date.now() });
      /* The page announces which preview origin this deployment should route
       * (NTF-142) and which project the previews belong to (NTF-133). They
       * are kept in memory only: every preview tab re-sends them, and a
       * preview page on this origin can never set them. */
      if (typeof data.previewOrigin === 'string' && data.previewOrigin.trim()) configuredPreviewOrigin = data.previewOrigin.trim().slice(0, 300);
      if (typeof data.ns === 'string' && data.ns) kernelNamespaces.set(event.source.id, data.ns.slice(0, 200));
    }
    return;
  }
  if (data.type === 'deregister') { event.waitUntil(self.registration.unregister()); return; }
  if (data.type === 'skip-waiting') { event.waitUntil(self.skipWaiting()); return; }
  if (data.type === 'clear-preview-cookies') {
    event.waitUntil(loadCookieState().then(() => {
      const port = Number(data.port);
      const ns = typeof data.ns === 'string' ? data.ns : null;
      if (Number.isInteger(port) && port > 0 && ns !== null) {
        swCookieJars.delete(jarKey(ns, port));
      } else if (Number.isInteger(port) && port > 0) {
        for (const key of [...swCookieJars.keys()]) if (key.split('|')[1] === String(port)) swCookieJars.delete(key);
      } else if (ns !== null) {
        for (const key of [...swCookieJars.keys()]) if (key.split('|')[0] === ns) swCookieJars.delete(key);
      } else swCookieJars.clear();
      return saveCookieState();
    }).then(() => reply({ type: 'preview-cookies-cleared' })));
    return;
  }
  if (data.type === 'clear-cache') {
    event.waitUntil((async () => {
      await caches.delete(SHELL_CACHE);
      const cache = await caches.open(SHELL_CACHE);
      for (const url of SHELL_URLS) { try { await cache.add(new Request(new URL(url, self.location.origin).href, { cache: 'reload' })); } catch { /* offline already */ } }
      reply({ type: 'shell-cleared' });
    })());
    return;
  }
  if (data.type === 'status') {
    event.waitUntil((async () => {
      const cache = await caches.open(SHELL_CACHE);
      const entries = await cache.keys();
      reply({ type: 'shell-status', cached: entries.length, urls: entries.map(request => new URL(request.url).pathname).slice(0, 20), version: SHELL_CACHE });
    })());
    return;
  }
});

/* Preview routing: /__webnoder_preview__/<port>/<path> on this origin is answered by the IDE
 * tab that owns the virtual servers. The worker forwards the request to that tab over a
 * MessageChannel; the tab routes it through the same kernel path the in-page preview uses.
 *
 * Same-origin preview mode (loopback hosts, developer opt-in in Editor settings): the
 * preview document is served from this origin so ES modules, assets and HMR WebSockets
 * load natively — no srcdoc rewriting. Trade-off vs the srcdoc sandbox: the preview runs
 * with same-origin privileges, so it is off by default (NTF-034) and the IDE tab answers
 * these requests with 403 unless the developer enabled it. This worker serves whatever
 * the IDE answers. */
const PREVIEW_TIMEOUT_MS = 600000;
const swCookieJars = new Map(); // `${ns}|${port}` -> Map of cookie entries
/* Browsers stop an idle worker after about 30 seconds, which would silently log
 * the user out of the app in a preview tab. Persistent, non-HttpOnly cookies
 * are mirrored to Cache Storage and reloaded once per worker start. Session
 * cookies and HttpOnly cookies stay in memory only: they must die with the
 * browser session, and a page script on this origin must never read them from
 * an origin-readable cache (NTF-133). Expired cookies are dropped on load;
 * `clear-preview-cookies` (optionally with a port and a namespace) clears them. */
const COOKIE_STATE_URL = new URL(SCOPE_PATH + '__webnoder_state__/preview-cookies', self.location.origin).href;
let cookieStateLoad = null;
function jarKey(ns, port) { return ns + '|' + Number(port); }
function loadCookieState() {
  if (!cookieStateLoad) cookieStateLoad = (async () => {
    try {
      const hit = await (await caches.open(STATE_CACHE)).match(COOKIE_STATE_URL);
      if (!hit) return;
      const data = await hit.json();
      if (!data || data.version !== 2 || !data.namespaces) return; // v1 and older state is dropped
      const now = Date.now();
      for (const [ns, ports] of Object.entries(data.namespaces || {})) {
        for (const [port, items] of Object.entries(ports || {})) {
          const jar = swPortJar(ns, Number(port));
          for (const item of Array.isArray(items) ? items : []) {
            if (!item || typeof item.name !== 'string' || typeof item.path !== 'string') continue;
            if (item.expiresAt === null || item.expiresAt <= now) continue;
            if (item.httpOnly) continue; // HttpOnly cookies are never restored from storage
            const key = item.name + '\0' + (item.domain || '') + '\0' + item.path;
            if (!jar.has(key)) jar.set(key, item); // a cookie set since this worker started wins
          }
        }
      }
    } catch { /* storage unavailable: cookies stay in memory for this worker's lifetime */ }
  })();
  return cookieStateLoad;
}
async function saveCookieState() {
  const namespaces = {};
  for (const [key, jar] of swCookieJars) {
    const [ns, port] = key.split('|');
    const keeper = [...jar.values()].filter(item => item.expiresAt !== null && !item.httpOnly);
    if (!keeper.length) continue;
    (namespaces[ns] || (namespaces[ns] = {}))[port] = keeper;
  }
  try {
    await (await caches.open(STATE_CACHE)).put(COOKIE_STATE_URL, new Response(JSON.stringify({ version: 2, namespaces }), { headers: { 'content-type': 'application/json' } }));
  } catch { /* storage unavailable */ }
}
function swPortJar(ns, port) {
  const key = jarKey(ns, port);
  let jar = swCookieJars.get(key);
  if (!jar) { jar = new Map(); swCookieJars.set(key, jar); }
  return jar;
}
function swParseCookie(raw, reqPath) {
  const str = String(raw || '');
  const semi = str.indexOf(';');
  const first = (semi < 0 ? str : str.slice(0, semi)).trim();
  const eq = first.indexOf('=');
  if (eq <= 0) return null;
  const name = first.slice(0, eq).trim();
  const value = first.slice(eq + 1).trim();
  let path = '/';
  if (reqPath && reqPath.startsWith('/')) {
    /* The default path is the request path without the query (NTF-144): the
     * SDK and IDE jars both strip `?…`, and so does this one. */
    const clean = reqPath.split('?')[0];
    const slash = clean.lastIndexOf('/');
    path = slash > 0 ? clean.slice(0, slash) : '/';
  }
  let domain = '', maxAge = null, expiresAt = null, httpOnly = false, secure = false, sameSite = 'Lax';
  if (semi >= 0) {
    for (const part of str.slice(semi + 1).split(';')) {
      const p = part.trim();
      if (!p) continue;
      const idx = p.indexOf('=');
      const k = (idx < 0 ? p : p.slice(0, idx)).trim().toLowerCase();
      const v = idx < 0 ? '' : p.slice(idx + 1).trim();
      if (k === 'path' && v.startsWith('/')) path = v;
      else if (k === 'domain' && v) domain = v.replace(/^\./, '').toLowerCase();
      else if (k === 'max-age' && /^-?\d+$/.test(v)) maxAge = Number(v);
      else if (k === 'expires') { const t = Date.parse(v); if (!Number.isNaN(t)) expiresAt = t; }
      else if (k === 'httponly') httpOnly = true;
      else if (k === 'secure') secure = true;
      else if (k === 'samesite' && v) sameSite = v.toLowerCase();
    }
  }
  const exp = maxAge !== null ? (maxAge <= 0 ? 0 : Date.now() + maxAge * 1000) : expiresAt;
  return { name, value, path, domain, expiresAt: exp, httpOnly, secure, sameSite };
}
function swSetCookies(ns, port, setCookieHeader, reqPath) {
  const list = Array.isArray(setCookieHeader) ? setCookieHeader : setCookieHeader ? [String(setCookieHeader)] : [];
  const jar = swPortJar(ns, port);
  for (const raw of list) {
    const parsed = swParseCookie(raw, reqPath);
    if (!parsed) continue;
    const key = parsed.name + '\0' + parsed.domain + '\0' + parsed.path;
    if (parsed.expiresAt !== null && parsed.expiresAt <= Date.now()) jar.delete(key);
    else jar.set(key, parsed);
  }
}
function swGetCookieHeader(ns, port, reqPath) {
  const jar = swCookieJars.get(jarKey(ns, port));
  if (!jar || !jar.size) return '';
  const now = Date.now();
  const p = String(reqPath || '/').split('?')[0] || '/';
  const host = String(self.location.hostname || '').toLowerCase();
  const secure = String(self.location.protocol || '') === 'https:';
  const out = [];
  for (const [key, item] of jar) {
    if (item.expiresAt !== null && item.expiresAt <= now) { jar.delete(key); continue; }
    if (item.secure && !secure) continue;
    if (item.domain && !(host === item.domain || host.endsWith('.' + item.domain))) continue;
    if (item.path === '/' || p === item.path || p.startsWith(item.path.endsWith('/') ? item.path : item.path + '/')) {
      out.push(item.name + '=' + item.value);
    }
  }
  return out.join('; ');
}
/* The subdomain rule below is opt-in: the worker routes a `p<port>`-shaped
 * hostname only after the page configured a preview origin pattern for it
 * (NTF-142). Without a configured pattern, a host application served on a
 * name like `p1.example.com` keeps its own routing. The pattern comes in the
 * `webnoder-sw-open` message and is kept in memory for this worker's lifetime. */
let configuredPreviewOrigin = '';

function swPreviewHostRegex(pattern) {
  const raw = String(pattern || '').trim();
  const parts = raw.split('://');
  if (parts.length !== 2 || !/^https?$/i.test(parts[0])) return null;
  const hostPart = parts[1].split(/[/?#]/)[0].toLowerCase();
  if (!hostPart || hostPart.length > 253) return null;
  const escapeLabel = label => label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let source;
  if (hostPart.includes('{port}') || hostPart.includes('{id}')) {
    /* A template such as `p{port}-{id}.preview.example.com`: the port and id
     * labels become regex segments; literal labels stay literal. */
    source = hostPart.split(/(\{port\}|\{id\})/g).map(segment => {
      if (segment === '{port}') return '[0-9]{1,5}';
      if (segment === '{id}') return '[a-z0-9-]+';
      return segment.split('.').map(escapeLabel).join('\\.');
    }).join('');
  } else {
    /* A wildcard or literal host: a `*` label matches one label. */
    source = hostPart.split('.').map(label => (label === '*' ? '[^.]+' : escapeLabel(label))).join('\\.');
  }
  try { return new RegExp('^' + source + '$', 'i'); } catch { return null; }
}

function swSubdomainPort(hostname) {
  if (!configuredPreviewOrigin) return 0;
  const re = swPreviewHostRegex(configuredPreviewOrigin);
  if (!re) return 0;
  const host = String(hostname || '').toLowerCase();
  if (!re.test(host)) return 0;
  const match = /^p(\d{1,5})(?:-[a-z0-9-]+)?\./i.exec(host);
  if (!match) return 0;
  const port = Number(match[1]);
  return port >= 1 && port <= 65535 ? port : 0;
}
/* After a preview document loads, remember which port its client belongs to so
 * root-relative subresource URLs (/src/main.ts, /@vite/client, ...) also route
 * to the virtual server. Claims are re-established on every preview navigation;
 * a worker restart just means the next refresh re-claims. */
const claimedPreviewClients = new Map();
const CLIENT_CLAIM_TTL = 30 * 60 * 1000;
function claimPreviewClient(clientId, port, kernelId) {
  if (!clientId) return;
  if (claimedPreviewClients.size > 128) claimedPreviewClients.clear();
  const prev = claimedPreviewClients.get(clientId);
  claimedPreviewClients.set(clientId, {
    port,
    kernelId: kernelId || (prev && prev.port === port ? prev.kernelId : null) || null,
    at: Date.now(),
  });
}
function claimedPreviewEntry(clientId) {
  if (!clientId) return null;
  const entry = claimedPreviewClients.get(clientId);
  if (!entry) return null;
  if (Date.now() - entry.at > CLIENT_CLAIM_TTL) { claimedPreviewClients.delete(clientId); return null; }
  return entry;
}
function claimedPreviewPort(clientId) {
  const entry = claimedPreviewEntry(clientId);
  return entry ? entry.port : 0;
}
/* Injected into preview HTML documents. Replaces window.WebSocket with a
 * BroadcastChannel-backed implementation that reaches the IDE tab, which
 * forwards to the same kernel upgrade path the sandboxed preview uses. This is
 * what lets a real Vite HMR client connect from the same-origin preview. */
const PREVIEW_WS_SHIM = `(function () {
  if (window.__webnoderSwWsShim) return;
  window.__webnoderSwWsShim = true;
  var prefix = ${JSON.stringify(PREVIEW_PREFIX)};
  var previewPort = Number(window.__webnoderSwPort) || 0;
  if (!previewPort && window.location.pathname.indexOf(prefix) === 0) {
    var rest = window.location.pathname.slice(prefix.length);
    var slash = rest.indexOf('/');
    previewPort = Number(slash < 0 ? rest : rest.slice(0, slash)) || 0;
  }
  if (!previewPort) {
    var hm = /^p(\d{1,5})(?:-[a-z0-9-]+)?\\./i.exec(window.location.hostname);
    if (hm) previewPort = Number(hm[1]) || 0;
  }
  var NativeWebSocket = window.WebSocket;
  var bc = new BroadcastChannel('webnoder-preview-ws');
  var nextId = 0;
  var active = {};
  function fire(self, type, event) {
    event = event || {};
    event.target = self;
    event.currentTarget = self;
    var listeners = (self._listeners[type] || []).slice();
    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i].call(self, event); } catch (error) { setTimeout(function () { throw error; }, 0); }
    }
    var handler = self['on' + type];
    if (handler) { try { handler.call(self, event); } catch (error) { setTimeout(function () { throw error; }, 0); } }
  }
  function ShimSocket(url, protocols) {
    if (!(this instanceof ShimSocket)) return new ShimSocket(url, protocols);
    var parsed;
    try { parsed = new URL(url, window.location.href); } catch (error) { throw new SyntaxError('Invalid WebSocket URL: ' + url); }
    var host = parsed.hostname;
    if (host !== window.location.hostname && host !== 'localhost' && host !== '127.0.0.1' && host !== '0.0.0.0' && host !== '[::1]') {
      return new NativeWebSocket(url, protocols);
    }
    var self = this;
    this._uid = 'sw-' + (++nextId) + '-' + Date.now().toString(36) + '-' + Array.prototype.map.call(crypto.getRandomValues(new Uint8Array(6)), function (byte) { return (byte < 16 ? '0' : '') + byte.toString(16); }).join('');
    this.url = String(url);
    this.readyState = 0;
    this.protocol = '';
    this.extensions = '';
    this.bufferedAmount = 0;
    this.binaryType = 'blob';
    this.onopen = null;
    this.onclose = null;
    this.onerror = null;
    this.onmessage = null;
    this._listeners = {};
    active[this._uid] = this;
    var list = Array.isArray(protocols) ? protocols.map(String) : protocols ? String(protocols).split(',').map(function (item) { return item.trim(); }).filter(Boolean) : [];
    bc.postMessage({ type: 'ws', op: 'open', id: this._uid, port: Number(parsed.port) || previewPort || 80, url: (parsed.pathname || '/') + (parsed.search || ''), protocols: list });
    this._connectTimer = setTimeout(function () {
      if (self.readyState === 0) {
        self.readyState = 3;
        fire(self, 'error', { message: 'Virtual WebSocket connect timeout' });
        fire(self, 'close', { code: 1006, reason: 'connect timeout', wasClean: false });
        delete active[self._uid];
      }
    }, 60000);
  }
  ShimSocket.prototype.CONNECTING = 0;
  ShimSocket.prototype.OPEN = 1;
  ShimSocket.prototype.CLOSING = 2;
  ShimSocket.prototype.CLOSED = 3;
  ShimSocket.CONNECTING = 0;
  ShimSocket.OPEN = 1;
  ShimSocket.CLOSING = 2;
  ShimSocket.CLOSED = 3;
  ShimSocket.prototype.send = function (data) {
    if (this.readyState === 0) throw new DOMException('Still CONNECTING', 'InvalidStateError');
    if (this.readyState >= 2) return;
    if (typeof data === 'string') { bc.postMessage({ type: 'ws', op: 'send', id: this._uid, data: data, binary: false }); return; }
    if (typeof Blob !== 'undefined' && data instanceof Blob) {
      var uid = this._uid;
      data.arrayBuffer().then(function (buffer) { bc.postMessage({ type: 'ws', op: 'send', id: uid, data: new Uint8Array(buffer), binary: true }); });
      return;
    }
    var bytes = null;
    if (data instanceof ArrayBuffer) bytes = new Uint8Array(data.slice(0));
    else if (ArrayBuffer.isView(data)) bytes = new Uint8Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
    if (bytes) { bc.postMessage({ type: 'ws', op: 'send', id: this._uid, data: bytes, binary: true }); return; }
    bc.postMessage({ type: 'ws', op: 'send', id: this._uid, data: String(data), binary: false });
  };
  ShimSocket.prototype.close = function (code, reason) {
    if (this.readyState >= 2) return;
    this.readyState = 2;
    bc.postMessage({ type: 'ws', op: 'close', id: this._uid, code: code || 1000, reason: reason || '' });
  };
  ShimSocket.prototype.addEventListener = function (type, listener) {
    if (typeof listener !== 'function') return;
    var listeners = this._listeners[type] || (this._listeners[type] = []);
    if (listeners.indexOf(listener) < 0) listeners.push(listener);
  };
  ShimSocket.prototype.removeEventListener = function (type, listener) {
    var listeners = this._listeners[type];
    if (!listeners) return;
    var index = listeners.indexOf(listener);
    if (index >= 0) listeners.splice(index, 1);
  };
  ShimSocket.prototype.dispatchEvent = function (event) { fire(this, event.type, event); return true; };
  bc.onmessage = function (ev) {
    var d = ev.data;
    if (!d || d.type !== 'wsevent') return;
    var self = active[d.id];
    if (!self) return;
    if (d.event === 'open') {
      clearTimeout(self._connectTimer);
      self.readyState = 1;
      self.protocol = d.protocol || '';
      fire(self, 'open', {});
    } else if (d.event === 'message') {
      var data = d.data;
      if (d.binary) {
        if (self.binaryType === 'arraybuffer') {
          if (data instanceof Uint8Array) data = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
        } else {
          data = new Blob([data]);
        }
      }
      fire(self, 'message', { data: data });
    } else if (d.event === 'error') {
      fire(self, 'error', { message: d.message || 'WebSocket error' });
    } else if (d.event === 'close') {
      clearTimeout(self._connectTimer);
      self.readyState = 3;
      fire(self, 'close', { code: d.code || 1006, reason: d.reason || '', wasClean: d.code === 1000 });
      delete active[d.id];
    }
  };
  window.WebSocket = ShimSocket;
  var INS_MAX = 200, insLogs = [], insErrs = [], insNet = [], insRefs = Object.create(null), insRefSeq = 0, insMutVer = 0, insLastMut = Date.now(), insObs = null;
  /* Refs stay in a WeakMap instead of the DOM (NTF-170): listing interactive
   * elements must not dirty the page's mutation count, attributes or
   * snapshots. */
  var insElemToRef = typeof WeakMap === 'function' ? new WeakMap() : null;
  function insRefForElement(el) {
    if (insElemToRef && insElemToRef.has(el)) return insElemToRef.get(el);
    var ref = 'e' + (++insRefSeq);
    insRefs[ref] = el;
    if (insElemToRef) insElemToRef.set(el, ref);
    return ref;
  }
  function insElementFor(ref) {
    return insRefs[String(ref || '')] || null;
  }
  function insPush(arr, item) { if (arr.length >= INS_MAX) arr.shift(); arr.push(item); }
  function insFmt(v) { try { return typeof v === 'string' ? v : v instanceof Error ? (v.stack || v.message) : JSON.stringify(v); } catch (_) { return String(v); } }
  ['log', 'info', 'warn', 'error', 'debug'].forEach(function (lvl) {
    var orig = console[lvl].bind(console);
    console[lvl] = function () {
      var args = Array.prototype.slice.call(arguments, 0, 10);
      insPush(insLogs, { level: lvl, args: args.map(function (v) { return String(insFmt(v)).slice(0, 2000); }), timestamp: Date.now() });
      return orig.apply(console, arguments);
    };
  });
  if (typeof window.fetch === 'function') {
    var origFetch = window.fetch.bind(window);
    window.fetch = function (input, init) {
      var u = typeof input === 'string' ? input : (input && input.url) || '';
      var m = (init && init.method) || (input && input.method) || 'GET';
      return origFetch(input, init).then(function (res) {
        if (res && res.status >= 400) insPush(insNet, { method: m, url: u, status: res.status, timestamp: Date.now() });
        return res;
      }, function (err) {
        insPush(insNet, { method: m, url: u, status: 0, error: String(err && err.message || err), timestamp: Date.now() });
        throw err;
      });
    };
  }
  window.addEventListener('error', function (ev) {
    insPush(insErrs, { type: 'error', message: String(ev.message || (ev.error && ev.error.message) || 'Script error'), stack: ev.error && ev.error.stack ? String(ev.error.stack) : undefined, url: ev.filename || '', line: ev.lineno || 0, column: ev.colno || 0, timestamp: Date.now() });
  });
  window.addEventListener('unhandledrejection', function (ev) {
    insPush(insErrs, { type: 'rejection', message: String(ev.reason && ev.reason.message || ev.reason || 'Unhandled rejection'), stack: ev.reason && ev.reason.stack ? String(ev.reason.stack) : undefined, timestamp: Date.now() });
  });
  function insStartMut() {
    if (insObs || typeof MutationObserver !== 'function') return;
    var t = document.documentElement || document.body;
    if (!t) return;
    insObs = new MutationObserver(function () { insMutVer++; insLastMut = Date.now(); });
    try { insObs.observe(t, { subtree: true, childList: true, attributes: true, characterData: true }); } catch (_) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', insStartMut, { once: true });
  else insStartMut();
  function insRect(el) {
    var r = el.getBoundingClientRect ? el.getBoundingClientRect() : { x: 0, y: 0, width: 0, height: 0, top: 0, right: 0, bottom: 0, left: 0 };
    return { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom), left: Math.round(r.left) };
  }
  function insVis(el) {
    if (!el || !el.isConnected) return false;
    var st = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;
    if (st && (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0')) return false;
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }
  function insLabel(el) { return String(el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('placeholder') || el.innerText || el.textContent || el.value || '').trim().slice(0, 160); }
  function insInteractive(limit) {
    var list = document.querySelectorAll('a[href],button,input,select,textarea,[role="button"],[role="link"],[role="checkbox"],[role="radio"],[role="switch"],[tabindex]');
    return Array.prototype.slice.call(list, 0, Math.max(1, Math.min(200, Number(limit) || 100))).map(function (el) {
      var ref = insRefForElement(el);
      return { ref: ref, tag: el.tagName.toLowerCase(), role: el.getAttribute('role') || (el.tagName === 'A' ? 'link' : el.tagName === 'BUTTON' ? 'button' : el.tagName.toLowerCase()), name: insLabel(el), value: 'value' in el && el.type !== 'password' ? String(el.value || '').slice(0, 400) : undefined, disabled: Boolean(el.disabled), checked: 'checked' in el ? Boolean(el.checked) : undefined, visible: insVis(el), rect: insRect(el) };
    });
  }
  function insWait(cond, timeoutMs) {
    var deadline = Math.max(100, Number(timeoutMs) || 10000);
    if (!cond || cond === 'domcontentloaded') {
      if (document.readyState !== 'loading') return Promise.resolve({ readyState: document.readyState });
      return new Promise(function (resolve, reject) { var tm = setTimeout(function () { reject(new Error('Timed out waiting for domcontentloaded')); }, deadline); document.addEventListener('DOMContentLoaded', function () { clearTimeout(tm); resolve({ readyState: document.readyState }); }, { once: true }); });
    }
    if (cond === 'load') {
      if (document.readyState === 'complete') return Promise.resolve({ readyState: document.readyState });
      return new Promise(function (resolve, reject) { var tm = setTimeout(function () { reject(new Error('Timed out waiting for load')); }, deadline); window.addEventListener('load', function () { clearTimeout(tm); resolve({ readyState: document.readyState }); }, { once: true }); });
    }
    if (cond === 'settled') {
      insStartMut();
      return new Promise(function (resolve) { var s = Date.now(); function ck() { if (Date.now() - insLastMut >= 120 || Date.now() - s >= Math.min(deadline, 1500)) resolve({ mutationVersion: insMutVer, readyState: document.readyState }); else setTimeout(ck, 40); } setTimeout(ck, 60); });
    }
    if (typeof cond === 'object' && cond.selector) {
      var sel = String(cond.selector);
      if (document.querySelector(sel)) return Promise.resolve({ found: true, selector: sel });
      return new Promise(function (resolve, reject) { var s = Date.now(); function pl() { if (document.querySelector(sel)) { resolve({ found: true, selector: sel }); return; } if (Date.now() - s >= deadline) { reject(new Error('Timed out waiting for selector: ' + sel)); return; } setTimeout(pl, 40); } setTimeout(pl, 20); });
    }
    return Promise.resolve({ readyState: document.readyState });
  }
  function insMetrics() {
    var de = document.documentElement, b = document.body;
    var sw = Math.max(de ? de.scrollWidth : 0, b ? b.scrollWidth : 0), sh = Math.max(de ? de.scrollHeight : 0, b ? b.scrollHeight : 0);
    var vw = window.innerWidth || 0, vh = window.innerHeight || 0;
    return { url: location.href, title: document.title || '', viewport: { width: vw, height: vh, scrollX: Math.round(window.scrollX || 0), scrollY: Math.round(window.scrollY || 0) }, documentSize: { width: sw, height: sh }, overflow: { horizontal: sw > vw, vertical: sh > vh }, mutationVersion: insMutVer };
  }
  function insDom(el, d, md, mc) {
    if (!el || d > md) return null;
    var n = { tag: el.tagName ? el.tagName.toLowerCase() : '#node', children: [] };
    if (el.id) n.id = el.id;
    if (typeof el.className === 'string' && el.className.trim()) n.class = el.className.trim().slice(0, 120);
    if (!el.children || !el.children.length) { var txt = String(el.textContent || '').trim(); if (txt) n.text = txt.slice(0, 200); }
    if (d < md && el.children) { for (var i = 0; i < Math.min(el.children.length, mc); i++) { var c = insDom(el.children[i], d + 1, md, mc); if (c) n.children.push(c); } }
    return n;
  }
  function insRun(op, p) {
    p = p || {};
    if (op === 'ping') return Promise.resolve({ ready: true, readyState: document.readyState, url: location.href, title: document.title || '', mutationVersion: insMutVer });
    if (op === 'waitUntil') return insWait(p.waitUntil || p.condition, p.timeout || p.timeoutMs);
    if (op === 'metrics') return Promise.resolve(insMetrics());
    if (op === 'text') { var r = p.selector ? document.querySelector(String(p.selector)) : (document.body || document.documentElement); var raw = r ? String(r.innerText !== undefined ? r.innerText : r.textContent || '') : ''; var ml = Math.max(100, Number(p.maxLength) || 16000); return Promise.resolve({ text: raw.slice(0, ml), length: raw.length, truncated: raw.length > ml }); }
    if (op === 'console') return Promise.resolve(p.clear ? insLogs.splice(0, insLogs.length) : insLogs.slice());
    if (op === 'errors') return Promise.resolve(p.clear ? insErrs.splice(0, insErrs.length) : insErrs.slice());
    if (op === 'networkFailures') return Promise.resolve(p.clear ? insNet.splice(0, insNet.length) : insNet.slice());
    if (op === 'interactive') return Promise.resolve(insInteractive(p.limit));
    if (op === 'dom') { var dr = p.selector ? document.querySelector(String(p.selector)) : (document.body || document.documentElement); return Promise.resolve(insDom(dr, 0, Math.max(1, Math.min(8, Number(p.maxDepth) || 4)), Math.max(1, Math.min(60, Number(p.maxChildren) || 30)))); }
    if (op === 'query') {
      var sel = String(p.selector || '*'), lim = Math.max(1, Math.min(100, Number(p.limit) || 25));
      return Promise.resolve(Array.prototype.slice.call(document.querySelectorAll(sel), 0, lim).map(function (el) {
        return { selector: sel, tag: el.tagName.toLowerCase(), id: el.id || '', className: typeof el.className === 'string' ? el.className : '', text: String(el.innerText !== undefined ? el.innerText : el.textContent || '').trim().slice(0, 500), rect: insRect(el), visible: insVis(el), attributes: {}, computed: {} };
      }));
    }
    if (op === 'act') {
      var el = p.ref ? insElementFor(p.ref) : (p.selector ? document.querySelector(String(p.selector)) : null);
      if (!el || !el.isConnected) return Promise.reject(new Error('Inspect target not found: ' + (p.ref || p.selector || 'missing')));
      if (el.disabled) return Promise.reject(new Error('Inspect target is disabled'));
      if (p.action === 'click') { if (el.focus) el.focus(); el.click(); }
      else if (p.action === 'fill' || p.action === 'select') {
        if (el instanceof HTMLSelectElement) {
          var optionValues = []; for (var i = 0; i < el.options.length; i++) optionValues.push(String(el.options[i].value));
          if (optionValues.indexOf(String(p.value || '')) < 0) return Promise.reject(new Error('Inspect target is a select with no option set to ' + String(p.value || '')));
        }
        if (el.focus) el.focus();
        /* React's value tracker ignores a plain instance assignment, so write
         * through the prototype's native setter (NTF-146). */
        var proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
        var valueDescriptor = Object.getOwnPropertyDescriptor(proto, 'value');
        if (valueDescriptor && typeof valueDescriptor.set === 'function') valueDescriptor.set.call(el, String(p.value || ''));
        else el.value = String(p.value || '');
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }
      else if (p.action === 'press') {
        var key = String(p.key || 'Enter');
        if (el.focus) el.focus();
        /* A user-like key press: keydown, then keypress and beforeinput for
         * character keys, the browser default action for Enter, and finally
         * keyup (NTF-146). Synthetic events perform no default action, so
         * Enter submits the form only because the shim asks it to. */
        el.dispatchEvent(new KeyboardEvent('keydown', { key: key, bubbles: true, cancelable: true }));
        el.dispatchEvent(new KeyboardEvent('keypress', { key: key, bubbles: true, cancelable: true }));
        if (key.length === 1 && typeof InputEvent === 'function') {
          try { el.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertText', data: key })); } catch (_) {}
        }
        if (key === 'Enter' && el.form && !el.disabled) {
          try { if (typeof el.form.requestSubmit === 'function') el.form.requestSubmit(); else el.form.submit(); } catch (_) {}
        }
        el.dispatchEvent(new KeyboardEvent('keyup', { key: key, bubbles: true, cancelable: true }));
      }
      else return Promise.reject(new Error('Unsupported inspect action: ' + p.action));
      return Promise.resolve({ ok: true, action: p.action, ref: p.ref || undefined, mutationVersion: insMutVer });
    }
    if (op === 'snapshot') {
      return Promise.resolve(p.waitUntil ? insWait(p.waitUntil, p.timeout || p.timeoutMs) : null).then(function () {
        var rt = p.selector ? document.querySelector(String(p.selector)) : (document.body || document.documentElement);
        var txt = rt ? String(rt.innerText !== undefined ? rt.innerText : rt.textContent || '').slice(0, 16000) : '';
        var m = insMetrics(); m.text = txt; m.console = insLogs.slice(); m.errors = insErrs.slice(); m.networkFailures = insNet.slice(); m.interactive = insInteractive(p.limit || 80); return m;
      });
    }
    return Promise.reject(new Error('Unsupported inspection operation: ' + op));
  }
  window.addEventListener('message', function (ev) {
    var d = ev.data;
    if (!d || d.type !== 'webnoder-inspect-request' || ev.source !== parent) return;
    var replyPort = ev.ports && ev.ports[0];
    Promise.resolve().then(function () { return insRun(d.op, d.params); }).then(function (data) {
      var res = { type: 'webnoder-inspect-response', id: d.id, ok: true, data: data };
      if (replyPort) replyPort.postMessage(res); else parent.postMessage(res, '*');
    }, function (err) {
      var res = { type: 'webnoder-inspect-response', id: d.id, ok: false, error: { message: String(err && err.message || err) } };
      if (replyPort) replyPort.postMessage(res); else parent.postMessage(res, '*');
    });
  });
})();`;
async function injectPreviewScripts(response, request, port) {
  if (response.status >= 300 && response.status < 400) return response;
  var type = response.headers.get('content-type') || '';
  if (type.toLowerCase().indexOf('text/html') < 0) return response;
  var destination = request.destination || String(request.headers.get('sec-fetch-dest') || '').toLowerCase();
  var isDocument = request.mode === 'navigate' || destination === 'document' || destination === 'iframe' || destination === 'frame';
  if (!isDocument) return response;
  try {
    var body = await response.text();
    var portScript = port ? 'window.__webnoderSwPort=' + Number(port) + ';' : '';
    var shim = '<script>' + portScript + PREVIEW_WS_SHIM + '<\/script>';
    var headOpen = body.indexOf('<head');
    if (headOpen >= 0) {
      var close = body.indexOf('>', headOpen);
      body = close >= 0 ? body.slice(0, close + 1) + shim + body.slice(close + 1) : shim + body;
    } else {
      body = shim + body;
    }
    body = WebNoderBootScreen.decoratePreview(body);
    var headers = new Headers(response.headers);
    headers.delete('content-length');
    return new Response(body, { status: response.status, statusText: response.statusText, headers });
  } catch (error) {
    return response;
  }
}
const textResponse = (message, status) => new Response(message, {
  status,
  headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
});

function previewRoute(url) {
  if (!url.pathname.startsWith(PREVIEW_PREFIX)) return null;
  const rest = url.pathname.slice(PREVIEW_PREFIX.length);
  const match = /^(\d{1,5})(\/[^]*)?$/.exec(rest);
  if (!match) return null;
  const port = Number(match[1]);
  if (port < 1 || port > 65535) return null;
  return { port, path: (match[2] || '/') + url.search };
}

/* A preview window is identified by its address, never by its claim: the claim
 * map records which port a preview document's root-relative subresources belong
 * to, but a claimed client (the IDE tab that hosts an in-page preview iframe)
 * is still the kernel that serves the preview. Treating claims as "this is a
 * preview window" here would exclude the only client able to answer the very
 * request being served and break every service-worker preview, including the
 * ↗ cross-tab button. */
function isPreviewWindowClient(client) {
  try {
    const u = new URL(client.url);
    if (u.pathname.startsWith(PREVIEW_PREFIX) || u.pathname.startsWith('/__webnoder_preview__/') || u.searchParams.get('webnoder-preview') === '1') return true;
  } catch {}
  return false;
}

function clientInScope(client) {
  try { return inScope(new URL(client.url)); } catch { return false; }
}

function probeKernelClient(client, port, timeoutMs = 200) {
  return new Promise(resolve => {
    let settled = false;
    let ch = null;
    const finish = result => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (ch) { try { ch.port1.close(); } catch {} try { ch.port2.close(); } catch {} }
      resolve(result);
    };
    const timer = setTimeout(() => finish({ ok: false, hasPort: false }), timeoutMs);
    try {
      ch = new MessageChannel();
      ch.port1.onmessage = ({ data }) => {
        finish({ ok: Boolean(data && data.ok), hasPort: Boolean(data && data.hasPort) });
      };
      client.postMessage({ type: 'webnoder-sw-probe', port }, [ch.port2]);
    } catch {
      finish({ ok: false, hasPort: false });
    }
  });
}

async function kernelClient(port, preferredKernelId) {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  // includeUncontrolled also returns same-origin windows of other applications;
  // only a window inside this worker's scope can be the IDE/SDK kernel.
  const candidates = windows.filter(client => !isPreviewWindowClient(client) && clientInScope(client));
  if (!candidates.length) return null;
  if (candidates.length === 1) return candidates[0];
  const pref = preferredKernelByPort.get(port);
  const prefId = preferredKernelId || (pref && (Date.now() - pref.at < 30 * 60 * 1000) ? pref.id : null);
  if (typeof MessageChannel === 'function' && candidates.some(c => typeof c.id === 'string')) {
    if (prefId) {
      const prefClient = candidates.find(c => c.id === prefId);
      if (prefClient) {
        const fast = await probeKernelClient(prefClient, port, 120);
        if (fast.ok && fast.hasPort) return prefClient;
      }
    }
    const results = await Promise.all(candidates.map(c => probeKernelClient(c, port, 200)));
    if (prefId) {
      const prefIdx = candidates.findIndex(c => c.id === prefId);
      if (prefIdx >= 0 && results[prefIdx].ok && results[prefIdx].hasPort) return candidates[prefIdx];
    }
    const activeIdx = results.findIndex(r => r.ok && r.hasPort);
    if (activeIdx >= 0) return candidates[activeIdx];
    if (prefId) {
      const prefIdx = candidates.findIndex(c => c.id === prefId);
      if (prefIdx >= 0 && results[prefIdx].ok) return candidates[prefIdx];
    }
    const ideIdx = results.findIndex(r => r.ok);
    if (ideIdx >= 0) return candidates[ideIdx];
  }
  if (prefId) {
    const preferred = candidates.find(c => c.id === prefId);
    if (preferred) return preferred;
  }
  return candidates[0];
}

function rewritePreviewRedirect(locationValue, port) {
  const raw = String(locationValue || '').trim();
  if (!raw) return raw;
  if (raw.startsWith('/') && !raw.startsWith('//')) {
    if (raw.startsWith(PREVIEW_PREFIX)) return raw;
    return PREVIEW_PREFIX + port + raw;
  }
  try {
    const parsed = new URL(raw);
    const localHost = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1' || parsed.hostname === '[::1]';
    const parsedPort = Number(parsed.port || (parsed.protocol === 'https:' ? 443 : 80));
    if (localHost && parsedPort === port) {
      return PREVIEW_PREFIX + port + (parsed.pathname || '/') + (parsed.search || '') + (parsed.hash || '');
    }
  } catch {}
  return raw;
}

async function previewResponse(request, port, path, options = {}) {
  const client = await kernelClient(port, options.preferredKernelId);
  if (!client) return textResponse('Open the WebNoder IDE tab on this site to serve preview port ' + port + '.', 503);
  /* The namespace comes from the tab answering the request, so two projects
   * serving the same port never share a cookie jar (NTF-133). */
  const ns = (client && client.id && kernelNamespaces.get(client.id)) || '';
  if (options.claimId) claimPreviewClient(options.claimId, port, client.id || null);
  const body = ['GET', 'HEAD'].includes(request.method) ? undefined : new Uint8Array(await request.arrayBuffer());
  const reqHeaders = Object.fromEntries(request.headers);
  /* A /__webnoder_preview__/ request is same-origin with the IDE, so the
   * browser attached the IDE origin's real cookies (HttpOnly SSO sessions
   * included). Project code must only ever see its own virtual jar (NTF-140).
   * Subdomain previews are their own origin: their cookies are the app's. */
  if (!options.isSubdomain) delete reqHeaders.cookie;
  await loadCookieState();
  const jarCookies = swGetCookieHeader(ns, port, path);
  if (jarCookies) reqHeaders.cookie = reqHeaders.cookie ? reqHeaders.cookie + '; ' + jarCookies : jarCookies;
  const channel = new MessageChannel();
  const reply = new Promise((resolve, reject) => {
    const timer = setTimeout(() => { channel.port1.close(); reject(new Error('the IDE tab did not answer in time')); }, PREVIEW_TIMEOUT_MS);
    channel.port1.onmessage = ({ data }) => {
      clearTimeout(timer);
      channel.port1.close();
      if (data && data.error) reject(new Error(data.error)); else resolve(data);
    };
  });
  // Mark module requests so the runtime can intercept Vite's generated modules
  // (/node_modules/.vite/deps/*, /@vite/client) and resolve them from the real
  // node_modules instead of forwarding them to the dev server, which 504s with
  // "Outdated Optimize Dep" while it re-optimizes dependencies.
  const isModuleRequest = /\.(?:[cm]?js|jsx|tsx?|vue)$/.test(path) ||
    path.startsWith('/@vite/') || path.startsWith('/node_modules/.vite/deps/');
  client.postMessage({
    type: 'webnoder-sw-http', port, url: path, method: request.method,
    headers: reqHeaders, body, ns, asset: isModuleRequest ? 'module' : undefined,
  }, [channel.port2]);
  const result = await reply;
  const respHeaders = new Headers();
  let cookiesChanged = false;
  if (result.headers && typeof result.headers === 'object') {
    for (const [k, v] of Object.entries(result.headers)) {
      if (k.toLowerCase() === 'set-cookie') {
        swSetCookies(ns, port, v, path);
        cookiesChanged = true;
        continue;
      }
      if (k.toLowerCase() === 'location' && !options.isSubdomain && result.status >= 300 && result.status < 400) {
        if (Array.isArray(v)) for (const item of v) respHeaders.append(k, rewritePreviewRedirect(item, port));
        else if (v !== undefined && v !== null) respHeaders.set(k, rewritePreviewRedirect(v, port));
        continue;
      }
      if (Array.isArray(v)) for (const item of v) respHeaders.append(k, String(item));
      else if (v !== undefined && v !== null) respHeaders.set(k, String(v));
    }
  }
  if (cookiesChanged) await saveCookieState();
  const noBody = [101, 204, 205, 304].includes(result.status) || request.method === 'HEAD';
  return new Response(noBody ? null : result.body, {
    status: result.status, statusText: result.statusMessage || '', headers: respHeaders,
  });
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.cache === 'only-if-cached' && request.mode !== 'same-origin') return;
  const url = new URL(request.url);

  if (url.origin === self.location.origin) {
    if (url.pathname.startsWith(PREVIEW_PREFIX)) {
      const explicit = previewRoute(url);
      if (!explicit) {
        event.respondWith(Promise.resolve(textResponse('Not a preview address.', 404)).then(isolated));
        return;
      }
      /* Only a navigation that lands on this origin may claim a client
       * (NTF-141). A subresource request has no resulting client; claiming
       * `event.clientId` there would route every request of the tab that
       * happened to load the preview to the virtual server for 30 minutes.
       * The claim itself happens in previewResponse, once the answering tab
       * is known. */
      event.respondWith(previewResponse(request, explicit.port, explicit.path, { claimId: event.resultingClientId })
        .then(response => injectPreviewScripts(response, request, explicit.port))
        .catch(error => textResponse('Preview failed: ' + error.message, 502))
        .then(isolated));
      return;
    }
    const subPort = swSubdomainPort(url.hostname);
    if (subPort > 0 && url.pathname !== SCOPE_PATH + 'coi-sw.js' && url.pathname !== '/coi-sw.js') {
      const path = url.pathname + url.search;
      event.respondWith(previewResponse(request, subPort, path, { isSubdomain: true })
        .then(response => injectPreviewScripts(response, request, subPort))
        .catch(error => textResponse('Preview failed: ' + error.message, 502))
        .then(isolated));
      return;
    }
    // Not a preview address: after a preview document claimed this client,
    // its root-relative subresources and link navigations route to the same virtual port.
    const claimed = claimedPreviewEntry(event.clientId);
    if (claimed && claimed.port && url.pathname !== SCOPE_PATH + 'coi-sw.js' && url.pathname !== '/coi-sw.js') {
      // The claim routes subresources and app navigations, never the claiming
      // client's own shell document: the IDE tab hosts the in-page preview iframe
      // and is itself claimed for routing, so its reload must fall through to the
      // normal navigation handler instead of being answered by the preview server.
      const isShellNavigation = request.mode === 'navigate'
        && (url.pathname === SCOPE_PATH || url.pathname === SCOPE_PATH + 'index.html');
      if (!isShellNavigation) {
        if (event.resultingClientId) claimPreviewClient(event.resultingClientId, claimed.port, claimed.kernelId);
        const path = url.pathname + url.search;
        event.respondWith(previewResponse(request, claimed.port, path, { preferredKernelId: claimed.kernelId })
          .then(response => injectPreviewScripts(response, request, claimed.port))
          .catch(error => textResponse('Preview failed: ' + error.message, 502))
          .then(isolated));
        return;
      }
    }
  }

  // Network only, isolation headers added: cross-origin traffic (the npm
  // registry), range requests (the streaming installer), and every same-origin
  // request that is not a cacheable asset (API calls, non-GET, out of scope).
  const network = () => event.respondWith(fetch(request).then(isolated).catch(() => Response.error()));
  if (!sameOrigin(url) || request.headers.get('range')) return network();

  if (request.mode === 'navigate') {
    event.respondWith(navigation(event).then(isolated));
    return;
  }

  if (!cacheableAsset(request, url)) return network();
  event.respondWith(asset(event).then(isolated).catch(() => fetch(request).then(isolated)));
});
