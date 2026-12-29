(() => {
  'use strict';
  const config = window.__WEBNODER_PREVIEW_CONFIG__;
  if (!config) return;
  window.__WEBNODER_PREVIEW_BUILD__ = '2026-11-28-connected-sql-ipc';
  const virtualOrigin = 'http://localhost:' + config.port;
  const base = new URL(config.path, virtualOrigin);
  let port, sequence = 0;
  const waiting = new Map();
  // Per-preview virtual cookie jar (works inside opaque srcdoc frames where native document.cookie throws).
  const cookieStore = new Map();
  function parseCookiePair(raw) {
    const str = String(raw || '');
    const semi = str.indexOf(';');
    const first = (semi < 0 ? str : str.slice(0, semi)).trim();
    const eq = first.indexOf('=');
    if (eq <= 0) return null;
    const name = first.slice(0, eq).trim();
    const value = first.slice(eq + 1).trim();
    const attrs = semi < 0 ? '' : str.slice(semi + 1);
    let path = '/';
    let maxAge = null;
    let expiresAt = null;
    let httpOnly = false;
    for (const part of attrs.split(';')) {
      const p = part.trim();
      if (!p) continue;
      const idx = p.indexOf('=');
      const k = (idx < 0 ? p : p.slice(0, idx)).trim().toLowerCase();
      const v = idx < 0 ? '' : p.slice(idx + 1).trim();
      if (k === 'path' && v.startsWith('/')) path = v;
      else if (k === 'max-age' && /^-?\d+$/.test(v)) maxAge = Number(v);
      else if (k === 'expires') { const t = Date.parse(v); if (!Number.isNaN(t)) expiresAt = t; }
      else if (k === 'httponly') httpOnly = true;
    }
    const exp = maxAge !== null ? (maxAge <= 0 ? 0 : Date.now() + maxAge * 1000) : expiresAt;
    return { name, value, path, expiresAt: exp, httpOnly };
  }
  function applyVirtualCookie(raw, fromDocument = false) {
    const parsed = parseCookiePair(raw);
    if (!parsed) return;
    if (fromDocument && parsed.httpOnly) return;
    const key = parsed.name + '\0' + parsed.path;
    if (parsed.expiresAt !== null && parsed.expiresAt <= Date.now()) { cookieStore.delete(key); return; }
    cookieStore.set(key, parsed);
  }
  function readVirtualDocumentCookies() {
    const now = Date.now(), reqPath = base.pathname || '/';
    const out = [];
    for (const [key, item] of cookieStore) {
      if (item.expiresAt !== null && item.expiresAt <= now) { cookieStore.delete(key); continue; }
      if (item.httpOnly) continue;
      if (item.path === '/' || reqPath === item.path || reqPath.startsWith(item.path.endsWith('/') ? item.path : item.path + '/')) {
        out.push(item.name + '=' + item.value);
      }
    }
    return out.join('; ');
  }
  if (Array.isArray(config.cookies)) {
    for (const c of config.cookies) applyVirtualCookie(c, false);
  } else if (typeof config.cookies === 'string' && config.cookies) {
    for (const c of config.cookies.split(';')) applyVirtualCookie(c.trim(), true);
  }
  try {
    Object.defineProperty(document, 'cookie', {
      configurable: true,
      enumerable: true,
      get() { return readVirtualDocumentCookies(); },
      set(val) {
        const text = String(val ?? '');
        applyVirtualCookie(text, true);
        send({ type: 'cookie-set', cookie: text, path: location.pathname || config.path || '/' }).catch(() => {});
      },
    });
  } catch { /* host document may disallow cookie override */ }
  const connected = new Promise(resolve => {
    window.addEventListener('message', function connect(event) {
      if (event.source !== parent || event.data?.type !== 'webnoder-preview' || event.data.token !== config.token || !event.ports[0]) return;
      port = event.ports[0]; window.removeEventListener('message', connect);
      port.onmessage = event => {
        if (event.data?.type === 'wsevent') { dispatchWsEvent(event.data); return; }
        if (event.data?.type === 'cookie-sync' && Array.isArray(event.data.cookies)) {
          cookieStore.clear();
          for (const c of event.data.cookies) applyVirtualCookie(c, false);
          return;
        }
        if (event.data?.type === 'webnoder-inspect-request') {
          handleInspectRequest(event.data, res => { try { port.postMessage(res); } catch {} });
          return;
        }
        const message = event.data, request = waiting.get(message?.id);
        if (!request) return;
        waiting.delete(message.id); clearTimeout(request.timer);
        if (request.port === Number(config.port) && Array.isArray(message.setCookies)) {
          for (const c of message.setCookies) applyVirtualCookie(c, false);
        }
        if (message.error) request.reject(new Error(message.error)); else request.resolve(message);
      };
      port.start(); resolve(port);
    });
  });
  async function send(message) {
    let timer;
    const channel = await Promise.race([connected, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Preview bridge did not connect.')), 60000);
    })]).finally(() => clearTimeout(timer));
    channel.postMessage(message);
  }
  // srcdoc has an opaque origin: native Web Storage throws SecurityError.
  // Keep synchronous Storage semantics locally and persist only this preview's
  // namespaced data through its private channel (never expose host storage).
  for (const [property, area] of [['localStorage', 'local'], ['sessionStorage', 'session']]) {
    const entries = new Map(Object.entries(config.storage?.[area] || {}).map(([k, v]) => [k, String(v)]));
    const update = (op, key, value) => {
      const next = new Map(entries);
      if (op === 'set') next.set(key, value);
      else if (op === 'remove') next.delete(key);
      else next.clear();
      if (JSON.stringify([...next]).length > 2 * 1024 * 1024) throw new DOMException('Preview storage quota exceeded.', 'QuotaExceededError');
      entries.clear(); for (const [k, v] of next) entries.set(k, v);
      send({ type: 'storage', area, op, key, value }).catch(error => console.error('Preview storage persistence failed:', error));
    };
    const methods = {
      getItem(key) { return entries.has(String(key)) ? entries.get(String(key)) : null; },
      setItem(key, value) { update('set', String(key), String(value)); },
      removeItem(key) { update('remove', String(key)); },
      clear() { update('clear'); },
      key(index) { return [...entries.keys()][Number(index) >>> 0] ?? null; },
    };
    const storage = new Proxy(methods, {
      get(target, key) { if (key === 'length') return entries.size; if (key in target || typeof key === 'symbol') return target[key]; return entries.get(key); },
      set(target, key, value) { update('set', String(key), String(value)); return true; },
      deleteProperty(target, key) { update('remove', String(key)); return true; },
      ownKeys() { return [...entries.keys()]; },
      has(target, key) { return key === 'length' || key in target || entries.has(key); },
      getOwnPropertyDescriptor(target, key) { if (entries.has(key)) return { configurable: true, enumerable: true, writable: true, value: entries.get(key) }; },
    });
    try { Object.defineProperty(window, property, { configurable: true, value: storage }); }
    catch (error) { console.error('Could not install preview ' + property, error); }
  }
  window.fetch = async function virtualFetch(input, init = {}) {
    const url = new URL(typeof input === 'string' || input instanceof URL ? String(input) : input.url, base);
    // Local backend ports are virtual runtime servers, not external network
    // requests. A preview can only ever reach the port it was mounted on, so
    // the request is refused outright (rather than silently re-routed to the
    // wrong app) when it names a different port (NTF-147).
    if (!['http:', 'https:'].includes(url.protocol) || !['localhost', '127.0.0.1', '0.0.0.0', '[::1]'].includes(url.hostname) || url.username || url.password) {
      throw new TypeError('External preview requests are disabled. Use a local runtime backend.');
    }
    const mountedPort = Number(config.port);
    const requestedPort = Number(url.port) || (url.protocol === 'https:' ? 443 : 80);
    if (requestedPort !== mountedPort) {
      throw new TypeError('Requests to other ports are disabled: this preview runs on port ' + mountedPort + '.');
    }
    const targetPort = mountedPort;
    const request = new Request(url.href, { ...(input instanceof Request ? { method: input.method, headers: input.headers, body: ['GET', 'HEAD'].includes(input.method) ? undefined : await input.clone().arrayBuffer() } : {}), ...init });
    if (request.signal.aborted) throw new DOMException('Request aborted', 'AbortError');
    const reqHeaders = Object.fromEntries(request.headers);
    if (!reqHeaders.cookie && (request.credentials === 'include' || request.credentials === 'same-origin' || !init.credentials)) {
      const jarCookie = readVirtualDocumentCookies();
      if (jarCookie) reqHeaders.cookie = jarCookie;
    }
    const body = ['GET', 'HEAD'].includes(request.method) ? null : await request.arrayBuffer();
    if (body && body.byteLength > 1024 * 1024) throw new Error('Virtual request body exceeds 1 MiB.');
    const id = ++sequence;
    const response = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => { waiting.delete(id); reject(new Error('Virtual request timed out.')); }, 600000);
      waiting.set(id, { resolve, reject, timer, port: targetPort });
      request.signal.addEventListener('abort', () => { const item = waiting.get(id); if (item) { clearTimeout(item.timer); waiting.delete(id); reject(new DOMException('Request aborted', 'AbortError')); } }, { once: true });
      send({ type: 'request', id, port: targetPort, path: url.pathname + url.search, method: request.method, headers: reqHeaders, body, asset: init.asset }).catch(error => { clearTimeout(timer); waiting.delete(id); reject(error); });
    });
    if (response.status >= 400) pushInspectItem(inspectNetworkFailures, { method: request.method, url: url.pathname + url.search, status: response.status, timestamp: Date.now() });
    const noBody = [101, 204, 205, 304].includes(response.status) || request.method === 'HEAD';
    return new Response(noBody ? null : response.body, { status: response.status, headers: response.headers });
  };
  const INSPECT_MAX = 200;
  const inspectLogs = [], inspectErrors = [], inspectNetworkFailures = [];
  const inspectRefs = new Map();
  const inspectElementToRef = typeof WeakMap === 'function' ? new WeakMap() : null;
  let inspectRefSeq = 0, mutationVersion = 0, lastMutationAt = Date.now(), mutationObserver = null;
  function pushInspectItem(list, item) {
    if (list.length >= INSPECT_MAX) list.shift();
    list.push(item);
  }
  function startMutationTracking() {
    if (mutationObserver || typeof MutationObserver !== 'function') return;
    const target = document.documentElement || document.body;
    if (!target) return;
    mutationObserver = new MutationObserver(() => { mutationVersion++; lastMutationAt = Date.now(); });
    try { mutationObserver.observe(target, { subtree: true, childList: true, attributes: true, characterData: true }); } catch {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startMutationTracking, { once: true });
  else startMutationTracking();
  function safeFormat(value) { try { return typeof value === 'string' ? value : value instanceof Error ? value.stack || value.message : JSON.stringify(value); } catch { return String(value); } }
  let logCount = 0;
  for (const name of ['log', 'info', 'warn', 'error', 'debug']) {
    const original = console[name].bind(console);
    console[name] = (...args) => {
      original(...args);
      const formatted = args.slice(0, 10).map(v => String(safeFormat(v)).slice(0, 2000));
      pushInspectItem(inspectLogs, { level: name, args: formatted, timestamp: Date.now() });
      if (++logCount < 2000) send({ type: 'console', level: name, args: formatted }).catch(() => {});
    };
  }
  function roundRect(el) {
    if (!el || typeof el.getBoundingClientRect !== 'function') return { x: 0, y: 0, width: 0, height: 0, top: 0, right: 0, bottom: 0, left: 0 };
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom), left: Math.round(r.left) };
  }
  function isVisibleElement(el) {
    if (!el || !el.isConnected) return false;
    const style = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;
    if (style && (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0')) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }
  function elementLabel(el) {
    return (el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('placeholder') || el.innerText || el.textContent || el.value || '').trim().slice(0, 160);
  }
  function refForElement(el) {
    if (inspectElementToRef && inspectElementToRef.has(el)) return inspectElementToRef.get(el);
    const ref = 'e' + (++inspectRefSeq);
    inspectRefs.set(ref, el);
    if (inspectElementToRef) inspectElementToRef.set(el, ref);
    return ref;
  }
  function inspectMetrics() {
    const de = document.documentElement, body = document.body;
    const sw = Math.max(de ? de.scrollWidth : 0, body ? body.scrollWidth : 0);
    const sh = Math.max(de ? de.scrollHeight : 0, body ? body.scrollHeight : 0);
    const vw = window.innerWidth || 0, vh = window.innerHeight || 0;
    return {
      url: base.href,
      title: document.title || '',
      viewport: { width: vw, height: vh, scrollX: Math.round(window.scrollX || 0), scrollY: Math.round(window.scrollY || 0) },
      documentSize: { width: sw, height: sh },
      overflow: { horizontal: sw > vw, vertical: sh > vh },
      mutationVersion,
    };
  }
  function collectInteractive(limit = 100) {
    const sel = 'a[href],button,input,select,textarea,[role="button"],[role="link"],[role="checkbox"],[role="radio"],[role="switch"],[tabindex]';
    const nodes = Array.from(document.querySelectorAll(sel)).slice(0, Math.max(1, Math.min(200, Number(limit) || 100)));
    return nodes.map(el => ({
      ref: refForElement(el),
      tag: el.tagName.toLowerCase(),
      role: el.getAttribute('role') || (el.tagName === 'A' ? 'link' : el.tagName === 'BUTTON' ? 'button' : el.tagName === 'SELECT' ? 'combobox' : (el.tagName === 'INPUT' ? (el.type || 'textbox') : el.tagName.toLowerCase())),
      name: elementLabel(el),
      value: 'value' in el && el.type !== 'password' ? String(el.value ?? '').slice(0, 400) : undefined,
      disabled: Boolean(el.disabled),
      checked: 'checked' in el ? Boolean(el.checked) : undefined,
      visible: isVisibleElement(el),
      rect: roundRect(el),
    }));
  }
  function buildDomNode(el, depth, maxDepth, maxChildren) {
    if (!el || depth > maxDepth) return null;
    const node = {
      tag: el.tagName ? el.tagName.toLowerCase() : '#node',
      children: [],
    };
    if (el.id) node.id = el.id;
    if (typeof el.className === 'string' && el.className.trim()) node.class = el.className.trim().slice(0, 120);
    const role = el.getAttribute && el.getAttribute('role');
    if (role) node.role = role;
    if (!el.children || el.children.length === 0) {
      const txt = (el.textContent || '').trim();
      if (txt) node.text = txt.slice(0, 200);
    }
    if (depth < maxDepth && el.children) {
      const len = Math.min(el.children.length, maxChildren);
      for (let i = 0; i < len; i++) {
        const child = buildDomNode(el.children[i], depth + 1, maxDepth, maxChildren);
        if (child) node.children.push(child);
      }
    }
    return node;
  }
  function waitForInspectCondition(condition, timeoutMs = 10000) {
    const deadline = Math.max(100, Number(timeoutMs) || 10000);
    if (!condition || condition === 'domcontentloaded') {
      if (document.readyState !== 'loading') return Promise.resolve({ readyState: document.readyState });
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Timed out waiting for domcontentloaded')), deadline);
        document.addEventListener('DOMContentLoaded', () => { clearTimeout(timer); resolve({ readyState: document.readyState }); }, { once: true });
      });
    }
    if (condition === 'load') {
      if (document.readyState === 'complete') return Promise.resolve({ readyState: document.readyState });
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Timed out waiting for load')), deadline);
        window.addEventListener('load', () => { clearTimeout(timer); resolve({ readyState: document.readyState }); }, { once: true });
      });
    }
    if (condition === 'settled') {
      startMutationTracking();
      return new Promise(resolve => {
        const start = Date.now();
        const check = () => {
          if (Date.now() - lastMutationAt >= 120 || Date.now() - start >= Math.min(deadline, 1500)) {
            resolve({ mutationVersion, readyState: document.readyState });
          } else setTimeout(check, 40);
        };
        setTimeout(check, 60);
      });
    }
    if (typeof condition === 'object' && condition.selector) {
      const sel = String(condition.selector);
      if (document.querySelector(sel)) return Promise.resolve({ found: true, selector: sel });
      return new Promise((resolve, reject) => {
        const start = Date.now();
        const poll = () => {
          if (document.querySelector(sel)) { resolve({ found: true, selector: sel }); return; }
          if (Date.now() - start >= deadline) { reject(new Error('Timed out waiting for selector: ' + sel)); return; }
          setTimeout(poll, 40);
        };
        setTimeout(poll, 20);
      });
    }
    return Promise.resolve({ readyState: document.readyState });
  }
  function setNativeValue(el, value) {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, 'value');
    if (desc && typeof desc.set === 'function') desc.set.call(el, value);
    else el.value = value;
  }
  async function runInspectOp(op, params = {}) {
    switch (op) {
      case 'ping':
        return { ready: true, readyState: document.readyState, url: base.href, title: document.title || '', mutationVersion };
      case 'waitUntil':
        return waitForInspectCondition(params.waitUntil || params.condition, params.timeout || params.timeoutMs);
      case 'metrics':
        return inspectMetrics();
      case 'text': {
        const root = params.selector ? document.querySelector(String(params.selector)) : (document.body || document.documentElement);
        if (!root) return { text: '', length: 0, truncated: false };
        const raw = String(root.innerText !== undefined ? root.innerText : root.textContent || '');
        const maxLen = Math.max(100, Number(params.maxLength) || 16000);
        return { text: raw.slice(0, maxLen), length: raw.length, truncated: raw.length > maxLen };
      }
      case 'console':
        return params.clear ? inspectLogs.splice(0, inspectLogs.length) : inspectLogs.slice();
      case 'errors':
        return params.clear ? inspectErrors.splice(0, inspectErrors.length) : inspectErrors.slice();
      case 'networkFailures':
        return params.clear ? inspectNetworkFailures.splice(0, inspectNetworkFailures.length) : inspectNetworkFailures.slice();
      case 'query': {
        const sel = String(params.selector || '*');
        const limit = Math.max(1, Math.min(100, Number(params.limit) || 25));
        const styleKeys = Array.isArray(params.computedStyles) ? params.computedStyles.map(String) : [];
        return Array.from(document.querySelectorAll(sel)).slice(0, limit).map(el => {
          const attrs = {};
          for (const attr of Array.from(el.attributes || [])) attrs[attr.name] = String(attr.value).slice(0, 400);
          const computed = {};
          if (styleKeys.length && typeof getComputedStyle === 'function') {
            const cs = getComputedStyle(el);
            for (const k of styleKeys) computed[k] = cs.getPropertyValue(k) || cs[k] || '';
          }
          return {
            selector: sel,
            tag: el.tagName.toLowerCase(),
            id: el.id || '',
            className: typeof el.className === 'string' ? el.className : '',
            text: String(el.innerText !== undefined ? el.innerText : el.textContent || '').trim().slice(0, 500),
            rect: roundRect(el),
            visible: isVisibleElement(el),
            attributes: attrs,
            computed,
          };
        });
      }
      case 'dom': {
        const root = params.selector ? document.querySelector(String(params.selector)) : (document.body || document.documentElement);
        if (!root) return null;
        return buildDomNode(root, 0, Math.max(1, Math.min(8, Number(params.maxDepth) || 4)), Math.max(1, Math.min(60, Number(params.maxChildren) || 30)));
      }
      case 'interactive':
        return collectInteractive(params.limit);
      case 'act': {
        const action = String(params.action || '');
        const target = params.ref ? inspectRefs.get(String(params.ref)) : (params.selector ? document.querySelector(String(params.selector)) : null);
        if (!target || !target.isConnected) throw new Error('Inspect target not found: ' + (params.ref || params.selector || 'missing'));
        if (target.disabled) throw new Error('Inspect target is disabled: ' + (params.ref || params.selector));
        if (action === 'click') {
          if (typeof target.focus === 'function') target.focus();
          target.click();
        } else if (action === 'fill' || action === 'select') {
          if (action === 'select' && target.tagName === 'SELECT') {
            /* A select can only take a value that exists (NTF-146). */
            const optionValues = Array.from(target.options || []).map(option => String(option.value));
            if (!optionValues.includes(String(params.value ?? ''))) throw new Error('Inspect target is a select with no option set to ' + String(params.value ?? ''));
          }
          if (typeof target.focus === 'function') target.focus();
          setNativeValue(target, String(params.value ?? ''));
          target.dispatchEvent(new Event('input', { bubbles: true }));
          target.dispatchEvent(new Event('change', { bubbles: true }));
        } else if (action === 'press') {
          const key = String(params.key || 'Enter');
          if (typeof target.focus === 'function') target.focus();
          /* A user-like key press (NTF-146): keydown, keypress, beforeinput for
           * character keys, the browser default action for Enter, then keyup. */
          target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
          target.dispatchEvent(new KeyboardEvent('keypress', { key, bubbles: true, cancelable: true }));
          if (key.length === 1 && typeof InputEvent === 'function') {
            try { target.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertText', data: key })); } catch {}
          }
          if (key === 'Enter' && target.form && !target.disabled) {
            try { if (typeof target.form.requestSubmit === 'function') target.form.requestSubmit(); else target.form.submit(); } catch {}
          }
          target.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true, cancelable: true }));
        } else {
          throw new Error('Unsupported inspect action: ' + action);
        }
        return { ok: true, action, ref: params.ref || undefined, mutationVersion };
      }
      case 'snapshot': {
        if (params.waitUntil) await waitForInspectCondition(params.waitUntil, params.timeout || params.timeoutMs);
        const root = params.selector ? document.querySelector(String(params.selector)) : (document.body || document.documentElement);
        const text = root ? String(root.innerText !== undefined ? root.innerText : root.textContent || '').slice(0, 16000) : '';
        return {
          ...inspectMetrics(),
          text,
          console: inspectLogs.slice(),
          errors: inspectErrors.slice(),
          networkFailures: inspectNetworkFailures.slice(),
          interactive: collectInteractive(params.limit || 80),
        };
      }
      default:
        throw new Error('Unsupported inspection operation: ' + op);
    }
  }
  function handleInspectRequest(message, sendReply) {
    Promise.resolve()
      .then(() => runInspectOp(message.op, message.params || {}))
      .then(data => sendReply({ type: 'webnoder-inspect-response', id: message.id, port: config.port, ok: true, data, token: config.token }))
      .catch(error => sendReply({ type: 'webnoder-inspect-response', id: message.id, port: config.port, ok: false, error: { message: String(error?.message || error) }, token: config.token }));
  }
  /* Live reload: the IDE captures the scroll offset and typed form values
   * before a refresh and restores them once the new document is ready, so a
   * save looks like a hot update instead of a restart. */
  function controlKey(node, index) { return node.id || node.name || (node.form && node.form.id ? node.form.id + ':' : '') + index; }
  function controlNodes() { return Array.from(document.querySelectorAll('input,textarea,select')); }
  window.addEventListener('message', event => {
    /* Only the embedding IDE may request inspection or transfer preview state.
     * Checking source (not origin) also works for this intentionally opaque-origin frame. */
    if (event.source !== parent) return;
    const data = event.data;
    if (!data || typeof data !== 'object') return;
    if (data.type === 'webnoder-inspect-request') {
      if (config.token && data.token && data.token !== config.token) return;
      const replyPort = event.ports && event.ports[0];
      handleInspectRequest(data, res => {
        try {
          if (replyPort) replyPort.postMessage(res);
          else parent.postMessage(res, '*');
        } catch { /* detached frame */ }
      });
      return;
    }
    if (data.type === 'webnoder-preview-capture') {
      const state = { scroll: [Math.round(window.scrollX || 0), Math.round(window.scrollY || 0)], fields: [], focus: null };
      controlNodes().forEach((node, index) => {
        /* Never carry hidden fields across a document reload: these commonly hold
         * one-time CSRF/nonces and must be issued again by the new document. */
        if (node.type === 'password' || node.type === 'file' || node.type === 'hidden') return;
        const key = controlKey(node, index);
        if (node instanceof HTMLInputElement && (node.type === 'checkbox' || node.type === 'radio')) state.fields.push({ key, checked: Boolean(node.checked) });
        else state.fields.push({ key, value: String(node.value ?? '').slice(0, 4096) });
        if (node === document.activeElement) state.focus = { key, start: typeof node.selectionStart === 'number' ? node.selectionStart : null, end: typeof node.selectionEnd === 'number' ? node.selectionEnd : null };
      });
      try { parent.postMessage({ type: 'webnoder-preview-state', id: data.id, state }, '*'); } catch { /* detached frame */ }
      return;
    }
    if (data.type === 'webnoder-preview-restore' && data.state) {
      const state = data.state;
      const apply = () => {
        if (Array.isArray(state.scroll)) { try { window.scrollTo(state.scroll[0] || 0, state.scroll[1] || 0); } catch { /* ignore */ } }
        controlNodes().forEach((node, index) => {
          const key = controlKey(node, index);
          const saved = (state.fields || []).find(item => item.key === key);
          if (!saved) return;
          try {
            if ('checked' in saved) node.checked = saved.checked;
            else if (!(node instanceof HTMLInputElement && node.type === 'file')) node.value = saved.value;
          } catch { /* read-only control */ }
        });
        if (state.focus) {
          const target = controlNodes().find((node, index) => controlKey(node, index) === state.focus.key);
          if (target) {
            try {
              target.focus({ preventScroll: true });
              if (state.focus.start !== null && typeof target.setSelectionRange === 'function') target.setSelectionRange(state.focus.start, state.focus.end ?? state.focus.start);
            } catch { /* selection is not always supported */ }
          }
        }
      };
      apply();
      if (document.readyState !== 'complete') window.addEventListener('load', apply, { once: true });
    }
  });
  window.addEventListener('error', event => {
    const msg = event.error?.stack || event.message || 'Script error';
    pushInspectItem(inspectErrors, { type: 'error', message: String(event.message || msg), stack: event.error?.stack ? String(event.error.stack) : undefined, url: event.filename || '', line: event.lineno || 0, column: event.colno || 0, timestamp: Date.now() });
    console.error(msg);
  });
  window.addEventListener('unhandledrejection', event => {
    const msg = event.reason?.stack || event.reason || 'Unhandled rejection';
    pushInspectItem(inspectErrors, { type: 'rejection', message: String(event.reason?.message || event.reason || msg), stack: event.reason?.stack ? String(event.reason.stack) : undefined, timestamp: Date.now() });
    console.error(msg);
  });
  try { parent.postMessage({ type: 'webnoder-inspect-ready', port: config.port, path: base.pathname + base.search }, '*'); } catch {}
  // Run after target/root handlers. An app-owned event must not also cause
  // a host preview navigation (which destroys its pending fetch and form state).
  window.addEventListener('click', event => {
    if (event.defaultPrevented) return;
    const link = event.target.closest?.('a[href]'); if (!link) return;
    if (link.getAttribute('href')?.startsWith('#')) return;
    event.preventDefault();
    try {
      const url = new URL(link.getAttribute('href'), base);
      if (url.origin !== virtualOrigin) return console.warn('External navigation blocked in preview.');
      send({ type: 'navigate', path: url.pathname + url.search }).catch(error => console.error(error));
    } catch (error) { console.error(error); }
  }, false);
  window.addEventListener('submit', event => {
    if (event.defaultPrevented) return;
    const form = event.target; event.preventDefault();
    try {
      const url = new URL(form.getAttribute('action') || base.href, base), method = (form.method || 'GET').toUpperCase();
      if (url.origin !== virtualOrigin) throw new Error('External form submissions are disabled.');
      const data = new URLSearchParams(); for (const [key, value] of new FormData(form)) data.append(key, typeof value === 'string' ? value : value.name);
      if (method === 'GET') url.search = data.toString();
      send({ type: 'navigate', path: url.pathname + url.search, method, body: method === 'GET' ? null : data.toString(), headers: { 'content-type': 'application/x-www-form-urlencoded' } }).catch(error => console.error(error));
    } catch (error) { console.error(error); }
  }, false);
  class VirtualXHR extends EventTarget {
    constructor() { super(); this.readyState = 0; this.status = 0; this.responseType = ''; this.response = null; this.responseText = ''; this.timeout = 0; this.withCredentials = false; this._headers = {}; this._controller = new AbortController(); }
    _event(name) { const event = new Event(name); this.dispatchEvent(event); this['on' + name]?.(event); }
    open(method, path, async = true) { if (!async) throw new Error('Synchronous XMLHttpRequest is unsupported.'); this._method = method; this._path = path; this.readyState = 1; this._event('readystatechange'); }
    setRequestHeader(name, value) { this._headers[name] = value; }
    getResponseHeader(name) { return this._responseHeaders?.get(name) || null; }
    getAllResponseHeaders() { return this._responseHeaders ? [...this._responseHeaders].map(([k, v]) => k + ': ' + v).join('\r\n') : ''; }
    abort() { this._controller.abort(); }
    async send(body = null) {
      let timer;
      try {
        if (this.timeout) timer = setTimeout(() => this._controller.abort(), this.timeout);
        const response = await window.fetch(this._path, { method: this._method, headers: this._headers, body: ['GET', 'HEAD'].includes(this._method.toUpperCase()) ? undefined : body, signal: this._controller.signal });
        this.status = response.status; this._responseHeaders = response.headers; this.readyState = 2; this._event('readystatechange');
        const bytes = await response.arrayBuffer(); this.responseText = new TextDecoder().decode(bytes);
        this.response = this.responseType === 'arraybuffer' ? bytes : this.responseType === 'blob' ? new Blob([bytes], { type: response.headers.get('content-type') || '' }) : this.responseType === 'json' ? JSON.parse(this.responseText) : this.responseText;
        this.readyState = 4; this._event('readystatechange'); this._event('load');
      } catch (error) { this.readyState = 4; this._event(error.name === 'AbortError' ? 'abort' : 'error'); }
      finally { clearTimeout(timer); this._event('loadend'); }
    }
  }
  window.XMLHttpRequest = VirtualXHR;
  // WebSocket to a virtual port (ws://localhost:<port>) goes through the runtime; every other URL
  // keeps the browser's own WebSocket. Vite's HMR client connects this way. Loopback names all
  // point at the same in-process virtual servers, so all of them are virtualized.
  const NativeWebSocket = window.WebSocket;
  const sockets = new Map();
  let socketSequence = 0;
  // Several preview documents can share one kernel; their socket IDs must not
  // collide, including when a document reloads and resets its counter.
  const socketPrefix = 'ws-' + Array.from(crypto.getRandomValues(new Uint8Array(8)), byte => byte.toString(16).padStart(2, '0')).join('') + '-';
  const LOOPBACK_NAMES = new Set(['localhost', '127.0.0.1', '0.0.0.0', '::1', '[::1]']);
  /* The ports this preview may reach through WebSockets: the port it was mounted on,
   * plus any ports the embedder explicitly permitted (mountPreview's allowPorts) for an
   * app that serves its live HMR channel on a sibling port — Vite dev servers in
   * middlewareMode listen on a separate HMR port whose client connects there.
   * Fetch/XHR stay strictly on the mounted port (NTF-147). */
  const allowedWsPorts = new Set([Number(config.port)]);
  if (Array.isArray(config.allowedWsPorts)) {
    for (const candidate of config.allowedWsPorts) {
      const port = Number(candidate);
      if (Number.isInteger(port) && port >= 1 && port <= 65535) allowedWsPorts.add(port);
    }
  }
  function virtualSocketTarget(url) {
    try {
      const target = new URL(String(url), base);
      if (!LOOPBACK_NAMES.has(target.hostname) || (target.protocol !== 'ws:' && target.protocol !== 'wss:')) return null;
      return { port: Number(target.port) || (target.protocol === 'wss:' ? 443 : 80), path: target.pathname + target.search, href: target.href };
    } catch { return null; }
  }
  function dispatchWsEvent(message) {
    const socket = sockets.get(message.id);
    if (!socket) return;
    if (message.event === 'open') { socket.readyState = 1; socket.protocol = message.protocol || ''; socket._fire('open', {}); }
    else if (message.event === 'message') socket._fire('message', { data: message.binary ? (socket.binaryType === 'arraybuffer' ? new Uint8Array(message.data).buffer : new Blob([message.data])) : message.data });
    else if (message.event === 'error') socket._fire('error', { message: message.message || 'WebSocket error' });
    else if (message.event === 'close') { sockets.delete(socket.id); socket.readyState = 3; socket._fire('close', { code: message.code || 1006, reason: message.reason || '', wasClean: message.code === 1000 }); }
  }
  class VirtualWebSocket extends EventTarget {
    constructor(url, protocols) {
      super();
      const target = virtualSocketTarget(url);
      if (!target) throw new TypeError('Invalid WebSocket URL: ' + url);
      /* NTF-147: the preview can only reach ports it was mounted on, or that the
       * embedder explicitly listed via mountPreview's allowPorts (the app's own
       * dev-server HMR port). */
      if (!allowedWsPorts.has(target.port)) throw new TypeError('WebSockets to other ports are disabled: this preview runs on port ' + config.port + '.');
      this.url = target.href; this.readyState = 0; this.protocol = ''; this.extensions = ''; this.binaryType = 'blob'; this.bufferedAmount = 0;
      this.onopen = null; this.onmessage = null; this.onerror = null; this.onclose = null;
      this.id = socketPrefix + (++socketSequence);
      this._sendQueue = Promise.resolve();
      this._queued = 0;
      sockets.set(this.id, this);
      send({ type: 'ws', op: 'open', id: this.id, port: target.port, url: target.path, protocols: protocols ? [].concat(protocols).map(String) : [] })
        .catch(error => dispatchWsEvent({ id: this.id, event: 'error', message: error.message }));
    }
    _enqueue(fn) {
      this._queued++;
      this._sendQueue = this._sendQueue.then(fn, fn).finally(() => {
        this._queued = Math.max(0, this._queued - 1);
      });
    }
    send(data) {
      if (this.readyState !== 1) throw new DOMException('WebSocket is not open yet', 'InvalidStateError');
      if (typeof data === 'string') {
        const dispatch = () => send({ type: 'ws', op: 'send', id: this.id, data, binary: false }).catch(() => {});
        if (this._queued === 0) dispatch();
        else this._enqueue(dispatch);
        return;
      }
      if (typeof Blob !== 'undefined' && data instanceof Blob) {
        this._enqueue(async () => {
          const buffer = await data.arrayBuffer();
          if (this.readyState <= 2) {
            await send({ type: 'ws', op: 'send', id: this.id, data: new Uint8Array(buffer), binary: true }).catch(() => {});
          }
        });
        return;
      }
      let payload, binary = false;
      if (data instanceof ArrayBuffer || (typeof SharedArrayBuffer !== 'undefined' && data instanceof SharedArrayBuffer)) {
        payload = new Uint8Array(data).slice();
        binary = true;
      } else if (ArrayBuffer.isView(data)) {
        payload = new Uint8Array(data.buffer, data.byteOffset, data.byteLength).slice();
        binary = true;
      } else {
        payload = String(data);
      }
      const dispatch = () => send({ type: 'ws', op: 'send', id: this.id, data: payload, binary }).catch(() => {});
      if (this._queued === 0) dispatch();
      else this._enqueue(dispatch);
    }
    close(code, reason) {
      if (this.readyState >= 2) return;
      this.readyState = 2;
      const finishClose = () => send({ type: 'ws', op: 'close', id: this.id, code, reason }).catch(() => {});
      if (this._queued === 0) finishClose();
      else this._enqueue(finishClose);
    }
    _fire(type, init) {
      const event = type === 'message' ? new MessageEvent('message', init) : Object.assign(new Event(type), init);
      const handler = this['on' + type];
      if (typeof handler === 'function') handler.call(this, event);
      this.dispatchEvent(event);
    }
  }
  Object.assign(VirtualWebSocket, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
  window.WebSocket = function WebSocket(url, protocols) {
    if (!virtualSocketTarget(url)) return new NativeWebSocket(url, protocols);
    return new VirtualWebSocket(url, protocols);
  };
  Object.assign(window.WebSocket, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });

  /* ES modules in the preview. `<script type="module">` cannot reach the virtual
   * dev server on its own (the document URL is not the virtual origin), so every
   * module — the initial page and Vite's HMR re-imports — is loaded here:
   * fetch the transformed source through the virtual server, rewrite every
   * static import to an inline data: module, and hand back a namespace.
   * External origins are never fetched; they fail through the normal CSP. */
  const moduleCache = new Map();
  let totalModuleBytes = 0;
  const MODULE_BYTES_LIMIT = 8 * 1024 * 1024;
  const TOTAL_MODULE_BYTES_LIMIT = 48 * 1024 * 1024;
  const DEPTH_LIMIT = 16;
  const toBase64 = text => {
    const bytes = new TextEncoder().encode(text);
    let binary = '';
    const CHUNK = 0x8000;
    for (let offset = 0; offset < bytes.length; offset += CHUNK) binary += String.fromCharCode(...bytes.subarray(offset, offset + CHUNK));
    return btoa(binary);
  };
  const moduleKey = url => url.pathname + url.search;
  // The module path as the app wrote it, for messages: without the dev
  // server's HMR cache-buster (`t=<timestamp>`), which depends on whether a
  // save landed first and means nothing to the reader. Other queries stay.
  const displayModuleKey = key => {
    const [path, query = ''] = String(key).split(/\?(.*)/s, 2);
    const kept = query.split('&').filter(part => part && !/^t=\d+$/.test(part));
    return path + (kept.length ? '?' + kept.join('&') : '');
  };
  function fetchModule(url) {
    return window.fetch(moduleKey(url), { asset: 'module' }).then(response => {
      if (!response.ok) {
        return response.text().then(text => { throw new Error('Module request failed (HTTP ' + response.status + '): ' + moduleKey(url) + (text ? '\n' + String(text).slice(0, 2000) : '')); });
      }
      return response.text();
    });
  }
  function decodeStringLiteral(raw) {
    const inner = raw.slice(1, -1);
    if (inner.indexOf('\\') < 0) return inner;
    let out = '';
    for (let i = 0; i < inner.length; i++) {
      const ch = inner[i];
      if (ch !== '\\') { out += ch; continue; }
      const next = inner[++i];
      if (next === undefined) break;
      if (next === '\n') continue;
      if (next === '\r') { if (inner[i + 1] === '\n') i++; continue; }
      if (next === 'n') out += '\n';
      else if (next === 'r') out += '\r';
      else if (next === 't') out += '\t';
      else if (next === 'b') out += '\b';
      else if (next === 'f') out += '\f';
      else if (next === 'v') out += '\v';
      else if (next === '0' && !/[0-9]/.test(inner[i + 1] || '')) out += '\0';
      else if (next === 'x' && /^[0-9a-fA-F]{2}/.test(inner.slice(i + 1, i + 3))) {
        out += String.fromCharCode(parseInt(inner.slice(i + 1, i + 3), 16));
        i += 2;
      } else if (next === 'u') {
        if (inner[i + 1] === '{') {
          const close = inner.indexOf('}', i + 2);
          if (close > i + 2 && /^[0-9a-fA-F]+$/.test(inner.slice(i + 2, close))) {
            out += String.fromCodePoint(parseInt(inner.slice(i + 2, close), 16));
            i = close;
            continue;
          }
        } else if (/^[0-9a-fA-F]{4}/.test(inner.slice(i + 1, i + 5))) {
          out += String.fromCharCode(parseInt(inner.slice(i + 1, i + 5), 16));
          i += 4;
          continue;
        }
        out += next;
      } else out += next;
    }
    return out;
  }
  const REGEX_BEFORE_KEYWORDS = new Set(['return', 'throw', 'case', 'delete', 'void', 'typeof', 'await', 'yield', 'in', 'instanceof', 'new', 'else', 'do', 'of', 'export', 'default', 'import']);
  const isIdentStart = c => (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 36 || c >= 128;
  const isIdentPart = c => isIdentStart(c) || (c >= 48 && c <= 57);
  const isSpace = c => c === 32 || c === 9 || c === 10 || c === 13 || c === 11 || c === 12 || c === 160 || c === 0xfeff;
  function skipString(code, start) {
    const quote = code.charCodeAt(start);
    let i = start + 1;
    while (i < code.length) {
      const c = code.charCodeAt(i);
      if (c === 92) {
        if (code.charCodeAt(i + 1) === 13 && code.charCodeAt(i + 2) === 10) i += 3;
        else i += 2;
        continue;
      }
      if (c === quote) return i + 1;
      if (c === 10 || c === 13) return i;
      i++;
    }
    return code.length;
  }
  function skipTemplateChunk(code, start) {
    let i = start;
    while (i < code.length) {
      const c = code.charCodeAt(i);
      if (c === 92) { i += 2; continue; }
      if (c === 96) return { kind: 'end', end: i + 1 };
      if (c === 36 && code.charCodeAt(i + 1) === 123) return { kind: 'expr', end: i + 2 };
      i++;
    }
    return { kind: 'end', end: code.length };
  }
  function scanRegexEnd(code, start) {
    let i = start + 1, inClass = false;
    while (i < code.length) {
      const c = code.charCodeAt(i);
      if (c === 92) {
        const next = code.charCodeAt(i + 1);
        if (Number.isNaN(next) || next === 10 || next === 13 || next === 0x2028 || next === 0x2029) return -1;
        i += 2; continue;
      }
      if (c === 10 || c === 13 || c === 0x2028 || c === 0x2029) return -1;
      if (c === 91) { inClass = true; i++; continue; }
      if (c === 93) { inClass = false; i++; continue; }
      if (c === 47 && !inClass) {
        i++;
        while (i < code.length && ((code.charCodeAt(i) >= 65 && code.charCodeAt(i) <= 90) || (code.charCodeAt(i) >= 97 && code.charCodeAt(i) <= 122))) i++;
        return i;
      }
      i++;
    }
    return -1;
  }
  function skipTrivia(code, pos) {
    let i = pos;
    while (i < code.length) {
      const c = code.charCodeAt(i);
      if (isSpace(c)) { i++; continue; }
      if (c === 47 && code.charCodeAt(i + 1) === 47) {
        i += 2;
        while (i < code.length && code.charCodeAt(i) !== 10 && code.charCodeAt(i) !== 13) i++;
        continue;
      }
      if (c === 47 && code.charCodeAt(i + 1) === 42) {
        const close = code.indexOf('*/', i + 2);
        i = close < 0 ? code.length : close + 2;
        continue;
      }
      break;
    }
    return i;
  }
  function isImportMethodDef(code, openParenIndex) {
    let i = openParenIndex + 1, parenDepth = 1;
    const tStack = [];
    while (i < code.length && parenDepth > 0) {
      const c = code.charCodeAt(i);
      if (isSpace(c)) { i++; continue; }
      if (c === 47 && code.charCodeAt(i + 1) === 47) {
        i += 2;
        while (i < code.length && code.charCodeAt(i) !== 10 && code.charCodeAt(i) !== 13) i++;
        continue;
      }
      if (c === 47 && code.charCodeAt(i + 1) === 42) {
        const close = code.indexOf('*/', i + 2);
        i = close < 0 ? code.length : close + 2;
        continue;
      }
      if (c === 34 || c === 39) { i = skipString(code, i); continue; }
      if (c === 96) {
        const chunk = skipTemplateChunk(code, i + 1);
        i = chunk.end;
        if (chunk.kind === 'expr') tStack.push(0);
        continue;
      }
      if (tStack.length) {
        if (c === 123) { tStack[tStack.length - 1]++; i++; continue; }
        if (c === 125) {
          if (--tStack[tStack.length - 1] < 0) {
            tStack.pop();
            const chunk = skipTemplateChunk(code, i + 1);
            i = chunk.end;
            if (chunk.kind === 'expr') tStack.push(0);
            continue;
          }
          i++; continue;
        }
      }
      if (c === 40) parenDepth++;
      else if (c === 41) parenDepth--;
      i++;
    }
    if (parenDepth !== 0) return false;
    const after = skipTrivia(code, i);
    return code.charCodeAt(after) === 123; // `{` follows `(params)` -> method definition, not `import(...)`
  }
  function scanModuleImports(code) {
    const ops = [];
    const templateBraces = [];
    let i = 0, regexAllowed = true, prevDot = false, pending = null;
    while (i < code.length) {
      const c = code.charCodeAt(i);
      if (isSpace(c)) { i++; continue; }
      if (c === 47) {
        const next = code.charCodeAt(i + 1);
        if (next === 47) {
          i += 2;
          while (i < code.length && code.charCodeAt(i) !== 10 && code.charCodeAt(i) !== 13) i++;
          continue;
        }
        if (next === 42) {
          const close = code.indexOf('*/', i + 2);
          i = close < 0 ? code.length : close + 2;
          continue;
        }
        if (regexAllowed) {
          const reEnd = scanRegexEnd(code, i);
          if (reEnd > i) {
            pending = null; prevDot = false; regexAllowed = false;
            i = reEnd; continue;
          }
        }
        pending = null; prevDot = false; regexAllowed = true;
        i += next === 61 ? 2 : 1; continue;
      }
      if (c === 34 || c === 39) {
        const end = skipString(code, i);
        if (pending && (pending.kind === 'from' || pending.kind === 'import')) {
          ops.push({ kind: 'static', start: i, end, spec: decodeStringLiteral(code.slice(i, end)) });
        }
        pending = null; prevDot = false; regexAllowed = false;
        i = end; continue;
      }
      if (c === 96) {
        pending = null; prevDot = false; regexAllowed = false;
        const chunk = skipTemplateChunk(code, i + 1);
        i = chunk.end;
        if (chunk.kind === 'expr') { templateBraces.push(0); regexAllowed = true; }
        continue;
      }
      if (templateBraces.length) {
        if (c === 123) {
          templateBraces[templateBraces.length - 1]++;
          pending = null; prevDot = false; regexAllowed = true;
          i++; continue;
        }
        if (c === 125) {
          if (--templateBraces[templateBraces.length - 1] < 0) {
            templateBraces.pop();
            pending = null; prevDot = false;
            const chunk = skipTemplateChunk(code, i + 1);
            i = chunk.end;
            if (chunk.kind === 'expr') { templateBraces.push(0); regexAllowed = true; }
            else regexAllowed = false;
            continue;
          }
          pending = null; prevDot = false; regexAllowed = true;
          i++; continue;
        }
      }
      if (isIdentStart(c)) {
        const start = i;
        i++;
        while (i < code.length && isIdentPart(code.charCodeAt(i))) i++;
        const word = code.slice(start, i);
        // Modules execute from blob:/data: URLs, but import.meta must describe
        // the virtual HTTP module. Vite derives its HMR hostname/port from
        // import.meta.url; a blob URL otherwise produces the invalid ws://:/.
        if (!prevDot && word === 'import') {
          const dot = skipTrivia(code, i);
          const meta = code.charCodeAt(dot) === 46 ? skipTrivia(code, dot + 1) : -1;
          if (meta >= 0 && code.slice(meta, meta + 4) === 'meta' && !isIdentPart(code.charCodeAt(meta + 4))) {
            i = meta + 4;
            ops.push({ kind: 'meta', start, end: i });
            pending = null; prevDot = false; regexAllowed = false;
            continue;
          }
        }
        pending = !prevDot && (word === 'import' || word === 'from') ? { kind: word, start, end: i } : null;
        prevDot = false;
        regexAllowed = REGEX_BEFORE_KEYWORDS.has(word);
        continue;
      }
      if ((c >= 48 && c <= 57) || (c === 46 && code.charCodeAt(i + 1) >= 48 && code.charCodeAt(i + 1) <= 57)) {
        pending = null; prevDot = false; regexAllowed = false;
        if (c === 48 && (code.charCodeAt(i + 1) === 120 || code.charCodeAt(i + 1) === 88 || code.charCodeAt(i + 1) === 98 || code.charCodeAt(i + 1) === 66 || code.charCodeAt(i + 1) === 111 || code.charCodeAt(i + 1) === 79)) {
          i += 2;
          while (i < code.length && /[0-9a-fA-F_]/.test(code[i])) i++;
        } else {
          while (i < code.length && /[0-9_]/.test(code[i])) i++;
          if (code.charCodeAt(i) === 46) { i++; while (i < code.length && /[0-9_]/.test(code[i])) i++; }
          if (code.charCodeAt(i) === 101 || code.charCodeAt(i) === 69) {
            i++;
            if (code.charCodeAt(i) === 43 || code.charCodeAt(i) === 45) i++;
            while (i < code.length && /[0-9_]/.test(code[i])) i++;
          }
        }
        if (code.charCodeAt(i) === 110) i++;
        continue;
      }
      if (c === 40) {
        if (pending && pending.kind === 'import' && !isImportMethodDef(code, i)) {
          ops.push({ kind: 'dynamic', start: pending.start, end: pending.end });
        }
        pending = null; prevDot = false; regexAllowed = true;
        i++; continue;
      }
      if (c === 46) {
        pending = null;
        if (code.charCodeAt(i + 1) === 46 && code.charCodeAt(i + 2) === 46) { prevDot = false; regexAllowed = true; i += 3; continue; }
        prevDot = true; regexAllowed = false; i++; continue;
      }
      if (c === 63 && code.charCodeAt(i + 1) === 46 && !(code.charCodeAt(i + 2) >= 48 && code.charCodeAt(i + 2) <= 57)) {
        pending = null; prevDot = true; regexAllowed = false; i += 2; continue;
      }
      if ((c === 43 && code.charCodeAt(i + 1) === 43) || (c === 45 && code.charCodeAt(i + 1) === 45)) {
        pending = null; prevDot = false; regexAllowed = false; i += 2; continue;
      }
      pending = null; prevDot = false;
      regexAllowed = !(c === 41 || c === 93);
      i++;
    }
    return ops;
  }
  async function resolveSpecifier(spec, importer, depth, seen) {
    if (/^(data:|blob:)/i.test(spec)) return spec;
    const resolved = new URL(spec, importer);
    if (/^https?:$/i.test(resolved.protocol) && resolved.origin !== virtualOrigin) return spec; // external: leave, CSP will refuse it
    const key = moduleKey(resolved);
    await nativeGraphReady;
    if (seen.has(key) && !useNativeModuleGraph) {
      console.warn('[preview] circular module import stubbed: ' + key);
      return 'data:text/javascript;base64,' + toBase64('export {}');
    }
    return executableModuleUrl(await loadModule(resolved, depth + 1, seen));
  }
  async function rewriteModule(code, importer, depth, seen) {
    if (depth > DEPTH_LIMIT) throw new Error('Module graph nesting limit reached at ' + importer);
    const next = new Set(seen || []);
    next.add(moduleKey(new URL(importer)));
    const ops = scanModuleImports(code);
    const staticOps = ops.filter(op => op.kind === 'static');
    const results = await Promise.all(staticOps.map(op => resolveSpecifier(op.spec, importer, depth, next)));
    let staticIdx = 0;
    const pieces = [];
    let lastIndex = 0;
    for (const op of ops) {
      pieces.push(code.slice(lastIndex, op.start));
      if (op.kind === 'static') pieces.push(JSON.stringify(results[staticIdx++]));
      else if (op.kind === 'meta') pieces.push('globalThis.__webnoderImportMeta(' + JSON.stringify(importer) + ')');
      else pieces.push('((spec, options) => globalThis.__webnoderDynamicImport(spec, ' + JSON.stringify(importer) + ', options))');
      lastIndex = op.end;
    }
    pieces.push(code.slice(lastIndex));
    return pieces.join('');
  }
  function loadModule(url, depth, seen) {
    if (useNativeModuleGraph) return loadNativeModuleGraph(url);
    const key = moduleKey(url);
    let entry = moduleCache.get(key);
    if (!entry) {
      entry = (async () => {
        const code = await fetchModule(url);
        totalModuleBytes += code.length;
        if (code.length > MODULE_BYTES_LIMIT) throw new Error('Module exceeds the 8 MiB budget: ' + key);
        if (totalModuleBytes > TOTAL_MODULE_BYTES_LIMIT) throw new Error('Module graph exceeds the 48 MiB session budget (last: ' + key + ')');
        const rewritten = await rewriteModule(code, url.href, depth, seen || new Set([key]));
        return 'data:text/javascript;base64,' + toBase64(rewritten);
      })();
      moduleCache.set(key, entry);
      entry.catch(() => moduleCache.delete(key));
    }
    return entry;
  }
  // Large bundled modules (react-dom inlined via packages:'bundle') produce multi-MB
  // data: URLs that the browser's dynamic import() mis-parses inside about:srcdoc
  // (SyntaxError: Unexpected token). Convert data: URLs to Blob URLs — the browser
  // handles Blob URLs of any size reliably, and CSP already allows blob: for scripts.
  // Static and dynamic imports of the same virtual module must share one
  // executable URL, or /@vite/client runs twice with separate hot contexts.
  const executableModuleUrls = new Map();
  function executableModuleUrl(url) {
    if (typeof config.importDataUrl === 'function') return url;
    if (executableModuleUrls.has(url)) return executableModuleUrls.get(url);
    if (/^data:text\/javascript;base64,/i.test(url)) {
      // atob() can throw on multi-MB base64 strings (React + react-dom bundles),
      // and fetch() of data: URLs is blocked by CSP in sandboxed iframes.
      // Decode in 4-aligned chunks (base64 maps 4 chars → 3 bytes) so each
      // atob() call gets a complete group, avoiding any size limit. The
      // blob: URL import then handles the full text reliably at any size.
      const b64 = url.slice(url.indexOf(',') + 1);
      const CHUNK = 0x8000; // 32768, a multiple of 4
      // atob returns raw bytes, not Unicode text. Passing that binary string
      // to Blob re-encodes every non-ASCII byte and corrupts source literals.
      const chunks = [];
      for (let i = 0; i < b64.length; i += CHUNK) {
        const binary = atob(b64.slice(i, i + CHUNK));
        chunks.push(Uint8Array.from(binary, ch => ch.charCodeAt(0)));
      }
      const executable = URL.createObjectURL(new Blob(chunks, { type: 'text/javascript' }));
      executableModuleUrls.set(url, executable);
      return executable;
    }
    return url;
  }
  // Stable import-map aliases let the browser instantiate strongly-connected
  // graphs itself. Replacing an ancestor by `export {}` loses exports and live
  // bindings (Nuxt/h3 are cyclic); recursive blob/data URLs cannot encode cycles.
  //
  // Engines differ in how many import maps they accept (measured with
  // tools/engine-probe.cjs): Chromium merges any number, at any time; Firefox
  // accepts exactly one, and only before the document's first module load
  // (an inline <script type=module> counts). So the document's module entries
  // arrive as classic __webnoderQueueModule() calls, every entry's static graph
  // is resolved first, ONE map is inserted, and only then does anything load.
  // Graphs added later (dynamic import, HMR) get their own map where the engine
  // allows it; elsewhere they reference existing modules directly and are
  // emitted leaves-first, so only a cycle made purely of late modules is stubbed.
  let useNativeModuleGraph = typeof config.importDataUrl !== 'function' && typeof HTMLScriptElement !== 'undefined' &&
    typeof HTMLScriptElement.supports === 'function' && HTMLScriptElement.supports('importmap');
  const nativeGraphReady = Promise.resolve();
  const nativeGraphNodes = new Map();
  const nativeGraphPrefix = 'webnoder-module-' + Array.from(crypto.getRandomValues(new Uint8Array(8)), byte => byte.toString(16).padStart(2, '0')).join('') + '-';
  let nativeGraphSequence = 0, nativeGraphTail = Promise.resolve();
  let initialMapPromise = null, initialMapInserted = false, lateMapsSupported = null;
  const pendingMapImports = Object.create(null), pendingMapNodes = [];
  function insertImportMap(imports) {
    const map = document.createElement('script'); map.type = 'importmap';
    map.textContent = JSON.stringify({ imports }); document.head.appendChild(map);
  }
  async function importMapResolves(imports) {
    const alias = nativeGraphPrefix + 'probe-' + (++nativeGraphSequence);
    imports[alias] = URL.createObjectURL(new Blob(['export default true'], { type: 'text/javascript' }));
    insertImportMap(imports);
    try { return (await import(alias)).default === true; } catch { return false; }
  }
  /* Inserts the one initial map. Idempotent; every module load awaits it. */
  function flushInitialImportMap() {
    if (!initialMapPromise) {
      initialMapPromise = nativeGraphTail.then(async () => {
        if (!useNativeModuleGraph) return;
        const ok = await importMapResolves(pendingMapImports);
        initialMapInserted = true;
        if (ok) { for (const node of pendingMapNodes) node.mapped = true; return; }
        // Something loaded a module before the map (or maps are unusable):
        // fall back to the rewriting loader for everything.
        console.warn('[preview] the browser rejected the module import map; cyclic modules fall back to stubs');
        useNativeModuleGraph = false;
        for (const node of nativeGraphNodes.values()) if (node.executable) URL.revokeObjectURL(node.executable);
        nativeGraphNodes.clear();
      });
      nativeGraphTail = initialMapPromise.catch(() => {});
    }
    return initialMapPromise;
  }
  /* The string-literal argument of a dynamic import() op, or null. */
  function literalDynamicSpec(code, op) {
    let i = op.end;
    const skip = () => {
      for (;;) {
        while (i < code.length && /\s/.test(code[i])) i++;
        if (code.startsWith('//', i)) { const n = code.indexOf('\n', i); i = n < 0 ? code.length : n + 1; continue; }
        if (code.startsWith('/*', i)) { const n = code.indexOf('*/', i + 2); i = n < 0 ? code.length : n + 2; continue; }
        return;
      }
    };
    skip(); if (code[i] !== '(') return null; i++; skip();
    const quote = code[i];
    if (quote !== '"' && quote !== "'" && quote !== '`') return null;
    let j = i + 1;
    for (; j < code.length && code[j] !== quote; j++) {
      if (code[j] === '\\') j++;
      else if (code[j] === '\n' && quote !== '`') return null;
      else if (quote === '`' && code[j] === '$' && code[j + 1] === '{') return null;
    }
    if (j >= code.length) return null;
    const raw = code.slice(i, j + 1);
    i = j + 1; skip();
    if (code[i] !== ')' && code[i] !== ',') return null;
    return decodeStringLiteral(quote === '`' ? '"' + raw.slice(1, -1).replace(/"/g, '\\"') + '"' : raw);
  }
  function loadNativeModuleGraph(root) {
    const build = nativeGraphTail.then(async () => {
      if (initialMapInserted && lateMapsSupported === null) lateMapsSupported = await importMapResolves(Object.create(null));
      const useAliases = !initialMapInserted || lateMapsSupported === true;
      const pending = [], created = [];
      // Before the initial map exists, string-literal dynamic import targets are
      // prepared too (not executed), so app graphs entered through import()
      // (Nuxt's entry does this) are covered by the one map single-map engines
      // allow. Such optional nodes may fail without failing the page.
      const prefetch = !initialMapInserted;
      const nodeFor = (url, optional = false) => {
        const key = moduleKey(url);
        let node = nativeGraphNodes.get(key);
        if (!node) {
          if (nativeGraphNodes.size >= 2048) {
            if (optional) return null;
            throw new Error('Preview module graph exceeds 2048 modules.');
          }
          node = { key, url, alias: nativeGraphPrefix + (++nativeGraphSequence), executable: null, mapped: false, optional };
          nativeGraphNodes.set(key, node); pending.push(node); created.push(node);
        } else if (!optional) node.optional = false;
        return node;
      };
      try {
        const entry = nodeFor(root);
        while (pending.length) {
          const batch = pending.splice(0, 8);
          const outcomes = await Promise.allSettled(batch.map(async node => {
            try {
              const code = await fetchModule(node.url);
              if (code.length > MODULE_BYTES_LIMIT || totalModuleBytes + code.length > TOTAL_MODULE_BYTES_LIMIT) throw new Error('Preview module graph exceeds source byte budget: ' + node.key);
              totalModuleBytes += code.length;
              node.code = code;
              node.ops = scanModuleImports(code);
              node.targets = node.ops.filter(op => op.kind === 'static').map(op => {
                if (/^(data:|blob:)/i.test(op.spec)) return op.spec;
                const url = new URL(op.spec, node.url);
                if (url.origin !== virtualOrigin) throw new TypeError('External module imports are disabled in the preview: ' + op.spec);
                return nodeFor(url, node.optional);
              });
              if (prefetch) for (const op of node.ops) {
                if (op.kind !== 'dynamic') continue;
                const spec = literalDynamicSpec(code, op);
                if (!spec || /^(data:|blob:)/i.test(spec)) continue;
                let url; try { url = new URL(spec, node.url); } catch { continue; }
                if (url.origin === virtualOrigin) nodeFor(url, true);
              }
            } catch (failure) {
              node.failed = failure;
              if (!node.optional) throw failure;
            }
          }));
          const failed = outcomes.find(item => item.status === 'rejected');
          if (failed) throw failed.reason;
        }
        // A module statically importing a failed one fails too; a required
        // failure fails the load, optional ones are dropped (and retried, with
        // their real error, if the app ever imports them).
        for (let changed = true; changed;) {
          changed = false;
          for (const node of created) {
            if (node.failed) continue;
            const broken = (node.targets || []).find(target => typeof target !== 'string' && target.failed);
            if (broken) { node.failed = broken.failed; changed = true; }
          }
        }
        const requiredFailure = created.find(node => node.failed && !node.optional);
        if (requiredFailure) throw requiredFailure.failed;
        for (const node of created.filter(node => node.failed)) { nativeGraphNodes.delete(node.key); created.splice(created.indexOf(node), 1); }
        const fresh = new Set(created);
        const emit = (node, specFor) => {
          let last = 0, index = 0; const pieces = [];
          for (const op of node.ops) {
            pieces.push(node.code.slice(last, op.start));
            if (op.kind === 'static') pieces.push(JSON.stringify(specFor(node.targets[index++])));
            else if (op.kind === 'meta') pieces.push('globalThis.__webnoderImportMeta(' + JSON.stringify(node.url.href) + ')');
            else pieces.push('((spec, options) => globalThis.__webnoderDynamicImport(spec, ' + JSON.stringify(node.url.href) + ', options))');
            last = op.end;
          }
          pieces.push(node.code.slice(last));
          node.executable = URL.createObjectURL(new Blob([pieces.join('')], { type: 'text/javascript' }));
          delete node.code; delete node.ops; delete node.targets;
        };
        if (useAliases) {
          const imports = Object.create(null);
          for (const node of created) { emit(node, target => typeof target === 'string' ? target : target.alias); imports[node.alias] = node.executable; }
          if (created.length) {
            if (!initialMapInserted) { Object.assign(pendingMapImports, imports); pendingMapNodes.push(...created); }
            else { insertImportMap(imports); for (const node of created) node.mapped = true; }
          }
        } else {
          // Single-map engine after the first load: existing modules keep their
          // identity through their alias or executable; new modules are emitted
          // leaves-first. A back-edge between two new modules cannot be encoded.
          const done = new Set(), active = new Set();
          const specFor = target => {
            if (typeof target === 'string') return target;
            if (!fresh.has(target)) return target.mapped ? target.alias : target.executable;
            if (done.has(target)) return target.executable;
            // Content-addressed blob/data URLs cannot reference each other in a
            // loop, and this engine forbids the import map that would. Fail with
            // an actionable message rather than a stub that loses the exports
            // (a stub fails at link time with a cryptic missing-export error).
            const message = 'WebNoder preview: circular import of ' + displayModuleKey(target.key) + ' among modules first loaded after page start is not supported in this browser (it allows a single import map). Import the module from the app entry, or with a literal import("...") path, then reload the preview.';
            const error = new Error(message);
            error.code = 'ERR_WEBNODER_LATE_MODULE_CYCLE';
            throw error;
          };
          const visit = node => {
            if (!fresh.has(node) || done.has(node) || active.has(node)) return;
            active.add(node);
            for (const target of node.targets) if (typeof target !== 'string' && fresh.has(target)) visit(target);
            active.delete(node);
            emit(node, specFor); done.add(node);
          };
          for (const node of [entry, ...created]) visit(node);   // existing entries are skipped
        }
        return entry.executable;
      } catch (failure) {
        for (const node of created) { nativeGraphNodes.delete(node.key); if (node.executable) URL.revokeObjectURL(node.executable); }
        throw failure;
      }
    });
    nativeGraphTail = build.catch(() => {});
    return build;
  }
  const loadModuleUrl = typeof config.importDataUrl === 'function' ? config.importDataUrl : async url => { await flushInitialImportMap(); return import(executableModuleUrl(url)); };
  // Serialize document module entries so injected preambles run before app
  // entries. The same token-aware rewriter handles inline and external modules.
  let documentModules = Promise.resolve();
  window.__webnoderRunInlineModule = (code, importer = base.href) => {
    const result = documentModules.then(async () => {
      const rewritten = await rewriteModule(String(code), importer, 0, new Set());
      return loadModuleUrl('data:text/javascript;base64,' + toBase64(rewritten));
    });
    documentModules = result.catch(() => {});
    return result;
  };
  const importMetaCache = new Map();
  window.__webnoderImportMeta = importer => {
    const url = new URL(String(importer), base).href;
    if (!importMetaCache.has(url)) {
      const meta = Object.assign(Object.create(null), {
        url,
        resolve: spec => new URL(String(spec), url).href,
      });
      importMetaCache.set(url, meta);
    }
    return importMetaCache.get(url);
  };
  /* Document module entries, queued by classic scripts in document order.
   * Run after parsing, like module scripts: resolve every graph, insert the
   * single initial import map, then evaluate entries in order. */
  const entryQueue = [];
  let entryRunScheduled = false;
  function reportEntryError(entry, error) {
    console.error(error);
    if (entry.report !== 'page') return;
    const note = document.createElement('pre');
    note.style.cssText = 'margin:0;padding:24px;color:#ffb4b4;background:#2a1414;font:13px/1.7 ui-monospace,monospace;white-space:pre-wrap;overflow-wrap:anywhere';
    note.textContent = 'Failed to load module ' + String(entry.src || 'inline module') + '\n\n' + (error && (error.stack || error.message) || error);
    (document.body || document.documentElement).appendChild(note);
  }
  async function prepareEntry(entry) {
    if (typeof entry.code === 'string') {
      const rewritten = await rewriteModule(entry.code, String(entry.base || base.href), 0, new Set());
      return 'data:text/javascript;base64,' + toBase64(rewritten);
    }
    const url = new URL(String(entry.src), base);
    if (/^https?:$/i.test(url.protocol) && url.origin !== virtualOrigin) throw new TypeError('External module imports are disabled in the preview: ' + entry.src);
    return loadModule(url, 0, new Set([moduleKey(url)]));
  }
  async function runEntryQueue() {
    const batch = entryQueue.splice(0);
    const prepareAll = () => Promise.all(batch.map(entry => prepareEntry(entry).then(url => ({ entry, url }), error => ({ entry, error }))));
    let prepared = await prepareAll();
    const nativeBefore = useNativeModuleGraph;
    await flushInitialImportMap();
    if (nativeBefore && !useNativeModuleGraph) prepared = await prepareAll();
    for (const item of prepared) {
      try {
        if (item.error) throw item.error;
        await documentModules;
        const result = loadModuleUrl(item.url);
        documentModules = result.catch(() => {});
        await result;
      } catch (error) { reportEntryError(item.entry, error); }
    }
    entryRunScheduled = false;
    if (entryQueue.length) scheduleEntryRun();
  }
  function scheduleEntryRun() {
    if (entryRunScheduled) return;
    entryRunScheduled = true;
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { runEntryQueue(); }, { once: true });
    else setTimeout(() => { runEntryQueue(); }, 0);
  }
  window.__webnoderQueueModule = entry => {
    if (!entry || typeof entry !== 'object' || (typeof entry.src !== 'string' && typeof entry.code !== 'string')) throw new TypeError('A module entry needs src or code.');
    entryQueue.push(entry);
    scheduleEntryRun();
  };
  for (const entry of (Array.isArray(window.__webnoderPendingModules) ? window.__webnoderPendingModules.splice(0) : [])) window.__webnoderQueueModule(entry);
  window.__webnoderDynamicImport = async (spec, importer = base.href) => {
    const text = String(spec);
    // Blob URLs are modules this bridge already rewrote (loadModuleUrl converts
    // large data: URLs to blob: URLs). They must be imported natively — fetching
    // them through the virtual server would return the preview document instead.
    if (/^blob:/i.test(text)) { await flushInitialImportMap(); return import(text); }
    if (/^data:/i.test(text)) return loadModuleUrl(text);
    const url = new URL(text, importer);
    if (/^https?:$/i.test(url.protocol) && url.origin !== virtualOrigin) throw new TypeError('External module imports are disabled in the preview: ' + text);
    await nativeGraphReady;
    const dataUrl = await loadModule(url, 0, new Set([moduleKey(url)]));
    return loadModuleUrl(dataUrl);
  };
})();
