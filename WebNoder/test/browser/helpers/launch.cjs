/* Shared launcher: engine selection must never silently fall back to Chromium. */
const playwright = require('playwright-core');
const engines = ['chromium', 'firefox', 'webkit'];
function browserName(env = process.env) {
  const name = env.WEBNODER_BROWSER || 'chromium';
  if (!engines.includes(name)) throw new Error('WEBNODER_BROWSER must be chromium, firefox, or webkit; got ' + name);
  return name;
}
/* WEBNODER_BROWSER_CHANNEL=chrome|msedge (and their -beta/-dev variants) runs
 * the Chromium suites in the installed branded browser instead of Playwright's
 * Chromium build, so CI evidence covers what enterprises deploy (NTF-061). */
function browserChannel(env = process.env, name = browserName(env)) {
  const channel = String(env.WEBNODER_BROWSER_CHANNEL || '').trim();
  if (!channel) return '';
  if (name !== 'chromium') throw new Error('WEBNODER_BROWSER_CHANNEL applies to chromium only; got ' + name);
  if (!/^(?:chrome|msedge)(?:-beta|-dev|-canary)?$/.test(channel)) throw new Error('WEBNODER_BROWSER_CHANNEL must be chrome or msedge (optionally -beta, -dev, -canary); got ' + channel);
  return channel;
}
async function launchBrowser() {
  const name = browserName();
  const channel = browserChannel(process.env, name);
  let executablePath = channel ? '' : process.env['WEBNODER_' + name.toUpperCase()];
  if (name === 'chromium' && !executablePath && !channel) {
    const fs = require('node:fs');
    const installed = playwright.chromium.executablePath();
    if (fs.existsSync(installed)) executablePath = installed;
    else executablePath = await (require('@sparticuz/chromium').default || require('@sparticuz/chromium')).executablePath();
  }
  const options = { headless: true };
  if (channel) options.channel = channel;
  else if (executablePath) options.executablePath = executablePath;
  if (name === 'chromium') options.args = ['--no-sandbox', '--disable-gpu', ...String(process.env.WEBNODER_CHROMIUM_EXTRA_ARGS || '').split(/\s+/).filter(Boolean)];
  const browser = await playwright[name].launch(options);
  console.log('[browser] ' + name + (channel ? ' (' + channel + ')' : '') + ' ' + browser.version());
  if (process.env.WEBNODER_BROWSER_DIAG !== '0') forwardDiagnostics(browser);
  if (process.env.WEBNODER_EMULATE_SINGLE_IMPORT_MAP === '1') emulateSingleImportMap(browser);
  if (process.env.WEBNODER_EMULATE_PERSIST_PROMPT === '1') addInitScriptToAllContexts(browser, PERSIST_PROMPT_RULE);
  if (process.env.WEBNODER_EMULATE_NONISOLATED_FRAME === '1') addInitScriptToAllContexts(browser, NONISOLATED_FRAME_RULE);
  return browser;
}

/* Emulates the import-map rule measured in Firefox (tools/engine-probe.cjs):
 * one map per document, and none after a module script appeared. Later maps
 * are made inert, as Firefox ignores them. Lets Chromium CI exercise the
 * single-map preview loader path. */
const SINGLE_IMPORT_MAP_RULE = `(() => {
  if (typeof HTMLScriptElement === 'undefined' || typeof Node === 'undefined') return;
  let mapSeen = false, moduleSeen = false;
  const check = node => {
    if (!(node instanceof HTMLScriptElement)) return;
    const type = String(node.type || '').trim().toLowerCase();
    if (type === 'module') moduleSeen = true;
    if (type !== 'importmap') return;
    if (mapSeen || moduleSeen) { node.type = 'webnoder-ignored-importmap'; console.warn('[emulated single import map] ' + (mapSeen ? 'Multiple import maps are not allowed.' : 'Import maps are not allowed after a module load has started.')); }
    else mapSeen = true;
  };
  for (const name of ['appendChild', 'insertBefore']) {
    const original = Node.prototype[name];
    Node.prototype[name] = function (node, ...rest) { check(node); return original.call(this, node, ...rest); };
  }
  new MutationObserver(records => { for (const record of records) for (const node of record.addedNodes) if (node instanceof HTMLScriptElement && String(node.type || '').trim().toLowerCase() === 'module') moduleSeen = true; })
    .observe(document, { childList: true, subtree: true });
})();`;
/* Firefox answers navigator.storage.persist() with a permission prompt; the
 * promise stays pending until the user responds (forever when headless). */
const PERSIST_PROMPT_RULE = `(() => {
  if (typeof navigator === 'undefined' || !navigator.storage || !navigator.storage.persist) return;
  Object.defineProperty(Object.getPrototypeOf(navigator.storage), 'persist', { configurable: true, value: () => new Promise(() => {}) });
})();`;
/* WebKit (27.2, CI probe) in an opaque-origin (sandboxed) frame on a COOP+COEP
 * page: SharedArrayBuffer exists but crossOriginIsolated is false, and a
 * Worker message carrying a SharedArrayBuffer is dropped without an exception
 * (the worker receives 'messageerror'). Emulated so Chromium CI gates the
 * kernel's non-isolated path on cross-origin-isolated pages. */
const NONISOLATED_FRAME_RULE = `(() => {
  if (typeof window === 'undefined' || window === window.top || self.origin !== 'null' || self.crossOriginIsolated !== true) return;
  Object.defineProperty(window, 'crossOriginIsolated', { configurable: true, get: () => false });
  const hasShared = (value, depth, seen) => {
    if (!value || typeof value !== 'object' || depth > 6 || seen.has(value)) return false;
    if (value instanceof SharedArrayBuffer || (ArrayBuffer.isView(value) && value.buffer instanceof SharedArrayBuffer)) return true;
    if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer) return false;
    seen.add(value);
    for (const key of Object.keys(value)) if (hasShared(value[key], depth + 1, seen)) return true;
    return false;
  };
  const post = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (message, ...rest) {
    if (hasShared(message, 0, new Set())) { console.warn('[emulated non-isolated frame] dropped a Worker message carrying a SharedArrayBuffer'); return; }
    return post.call(this, message, ...rest);
  };
})();`;
function addInitScriptToAllContexts(browser, source) {
  const attach = async context => { context.__webnoderInit = context.__webnoderInit || new Set(); if (!context.__webnoderInit.has(source)) { context.__webnoderInit.add(source); await context.addInitScript(source); } };
  const newContext = browser.newContext;
  browser.newContext = async (...args) => { const context = await newContext.apply(browser, args); await attach(context); return context; };
  const newPage = browser.newPage;
  browser.newPage = async (...args) => {
    const context = await browser.newContext(args[0] || {});
    const page = await context.newPage();
    page.once('close', () => context.close().catch(() => {}));
    return page;
  };
}
function emulateSingleImportMap(browser) {
  const attach = async context => { if (!context.__webnoderSingleMap) { context.__webnoderSingleMap = true; await context.addInitScript(SINGLE_IMPORT_MAP_RULE); } };
  const newContext = browser.newContext;
  browser.newContext = async (...args) => { const context = await newContext.apply(browser, args); await attach(context); return context; };
  const newPage = browser.newPage;
  browser.newPage = async (...args) => {
    const context = await newContext.apply(browser, [args[0] || {}]);
    await attach(context);
    const page = await context.newPage();
    page.once('close', () => context.close().catch(() => {}));
    return page;
  };
}

/* Every page's console errors/warnings and uncaught errors go to the suite's
 * stderr, so a failure in an engine we cannot run locally (CI only) carries
 * its own explanation. Repeats are collapsed and the volume is capped. */
function forwardDiagnostics(browser) {
  let lines = 0; const seen = new Map(); const LIMIT = 300;
  const emit = text => {
    const key = String(text).slice(0, 400);
    const count = (seen.get(key) || 0) + 1; seen.set(key, count);
    if (count > 3 || lines >= LIMIT) return;
    lines++;
    process.stderr.write('[diag] ' + key + (count === 3 ? ' (further repeats hidden)' : '') + '\n');
    if (lines === LIMIT) process.stderr.write('[diag] diagnostic output limit reached\n');
  };
  const attach = context => {
    if (!context || context.__webnoderDiag) return;
    context.__webnoderDiag = true;
    context.on('console', message => {
      const type = message.type();
      if (type === 'error' || type === 'warning') emit('[console:' + type + '] ' + message.text());
    });
    context.on('weberror', webError => emit('[pageerror] ' + (webError.error()?.message || webError.error())));
  };
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (...args) => { const context = await newContext(...args); attach(context); return context; };
  const newPage = browser.newPage.bind(browser);
  browser.newPage = async (...args) => { const page = await newPage(...args); attach(page.context()); return page; };
}

/* Waits for the reference IDE to report ready; on timeout, prints what the IDE
 * itself shows (runtime label, boot notice, terminal tail) before failing. */
async function waitForIdeReady(page, timeout = 90000) {
  try {
    await page.waitForFunction(() => window.WebNoder?.status().ready, null, { timeout });
  } catch (error) {
    const state = await page.evaluate(async () => {
      const text = selector => document.querySelector(selector)?.textContent?.trim().slice(0, 600) || null;
      let status = null, terminal = null;
      try { const s = window.WebNoder?.status(); status = s && { ready: s.ready, stopped: s.stopped, busy: s.busy, storage: s.storage, generation: s.generation, bootCounter: s.bootCounter }; } catch (e) { status = 'status() threw: ' + e.message; }
      try { terminal = String(await window.WebNoder?.terminalText?.() || '').slice(-1500); } catch {}
      return { hasApi: Boolean(window.WebNoder), status, runtimeLabel: text('#runtimeLabel'), commandStatus: text('#commandStatus'), bootNotice: document.querySelector('#bootNotice')?.hidden === false ? text('#bootNotice') : null, coi: self.crossOriginIsolated === true, terminal };
    }).catch(e => ({ evaluateFailed: e.message }));
    process.stderr.write('[diag] IDE did not become ready: ' + JSON.stringify(state) + '\n');
    throw error;
  }
}
/* Explains why an element is not visible: box and the computed styles that
 * hide things, for the element's ancestor chain and, inside a frame, for the
 * <iframe> element and its ancestors in the parent document. */
const VISIBILITY_REPORT = el => {
  const lines = [];
  const describe = node => {
    const style = getComputedStyle(node), r = node.getBoundingClientRect();
    const id = node.id ? '#' + node.id : '', cls = typeof node.className === 'string' && node.className ? '.' + node.className.trim().split(/\s+/).slice(0, 3).join('.') : '';
    const flags = [];
    if (style.display === 'none') flags.push('DISPLAY:NONE');
    if (style.visibility !== 'visible') flags.push('visibility:' + style.visibility);
    if (style.opacity === '0') flags.push('opacity:0');
    if (style.contentVisibility && style.contentVisibility !== 'visible') flags.push('content-visibility:' + style.contentVisibility);
    if (node.hidden) flags.push('[hidden]');
    if (node.inert) flags.push('[inert]');
    return node.nodeName.toLowerCase() + id + cls + ' ' + Math.round(r.width) + 'x' + Math.round(r.height) + '@' + Math.round(r.left) + ',' + Math.round(r.top) + ' ' + style.display + '/' + style.position + (flags.length ? ' ' + flags.join(' ') : '');
  };
  for (let node = el; node && node.nodeType === 1; node = node.parentElement || (node.getRootNode && node.getRootNode().host) || null) lines.push(describe(node));
  lines.push('document: readyState=' + document.readyState + ' body=' + Boolean(document.body) + ' viewport=' + innerWidth + 'x' + innerHeight + ' visibilityState=' + document.visibilityState);
  if (typeof el.checkVisibility === 'function') lines.push('checkVisibility=' + el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }));
  return lines.join('\n  ');
};
async function visibilityReport(locator, frameSelector, page) {
  const out = [];
  try { out.push('element:\n  ' + await locator.first().evaluate(VISIBILITY_REPORT, null, { timeout: 2000 })); } catch (error) { out.push('element: ' + String(error.message).split('\n')[0]); }
  try {
    out.push('document: ' + await locator.first().evaluate(async () => {
      const raf = await Promise.race([new Promise(resolve => requestAnimationFrame(() => resolve('raf fired'))), new Promise(resolve => setTimeout(() => resolve('RAF DID NOT FIRE IN 1s'), 1000))]);
      const root = document.documentElement, style = getComputedStyle(root);
      return [raf, 'url=' + String(document.URL).slice(0, 80), 'zoom=' + style.zoom, 'transform=' + style.transform, 'writingMode=' + style.writingMode,
        'sheets=' + document.styleSheets.length, 'htmlStyle=' + JSON.stringify(root.getAttribute('style') || ''), 'bodyStyle=' + JSON.stringify(document.body ? document.body.getAttribute('style') || '' : null),
        'scroll=' + scrollX + ',' + scrollY, 'dpr=' + devicePixelRatio].join(' ');
    }, null, { timeout: 4000 }));
  } catch (error) { out.push('document: ' + String(error.message).split('\n')[0]); }
  if (page && frameSelector) {
    try { out.push('frame ' + frameSelector + ':\n  ' + await page.locator(frameSelector).first().evaluate(VISIBILITY_REPORT, null, { timeout: 2000 })); } catch (error) { out.push('frame: ' + String(error.message).split('\n')[0]); }
    try { out.push('frames: ' + page.frames().map(f => (f.isDetached() ? 'DETACHED ' : '') + (f.name() || '-') + ' ' + String(f.url()).slice(0, 50)).join(' | ')); } catch {}
  }
  return out.join('\n');
}
/* locator.waitFor({state:'visible'}) that appends a visibility report on timeout. */
async function visible(locator, { timeout, frame, page } = {}) {
  try { await locator.waitFor(timeout ? { timeout } : undefined); }
  catch (error) {
    // Node prints error.stack, captured when the error was created, so a new
    // error carries the report (amending error.message would not show).
    const report = await visibilityReport(locator, frame, page);
    const wrapped = new Error(String(error.message).split('\n')[0] + '\n[visibility] ' + report + '\n' + String(error.message).split('\n').slice(1, 8).join('\n'));
    wrapped.name = error.name;
    throw wrapped;
  }
  return locator;
}

/* Attached, laid out (non-empty box) and not hidden by CSS (checkVisibility).
 * Used where Playwright's Firefox visibility check disagrees with the page:
 * elements of a document that is still parsing (readyState "loading", no
 * <body> yet) are reported hidden although they have a box and
 * checkVisibility() is true (CI evidence, Firefox 159). */
async function laidOut(locator, { timeout = 30000, frame, page } = {}) {
  const deadline = Date.now() + timeout;
  let last = 'not attached';
  while (Date.now() < deadline) {
    try {
      const state = await locator.first().evaluate(el => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && (typeof el.checkVisibility !== 'function' || el.checkVisibility({ checkVisibilityCSS: true })) ? 'ok' : 'box ' + r.width + 'x' + r.height;
      }, null, { timeout: 1000 });
      if (state === 'ok') return locator;
      last = state;
    } catch (error) { last = String(error.message).split('\n')[0]; }
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  const error = new Error('Element was not laid out within ' + timeout + ' ms (' + last + ')\n[visibility] ' + await visibilityReport(locator, frame, page));
  error.name = 'TimeoutError';
  throw error;
}

/* Click a field inside an iframe and type into it like a user would.
 * With the iframe in its own process (Chromium 159 isolates sandboxed frames)
 * two things are asynchronous that are effectively instant in-process:
 *  - hit testing: a click sent a few ms after the frame first paints can be
 *    routed to the <iframe> element in the host instead of the field inside
 *    (observed: iframe focused in host, field not focused);
 *  - focus routing: keys sent right after a successful click can still go to
 *    whatever had focus before (here: the IDE editor).
 * A person cannot click and type at that speed, so: click, wait until the field
 * is focused inside the frame AND the host reports the iframe as its active
 * element, re-click (max 3 attempts) if the click did not land, then type. */
async function typeInFrame(locator, text, { page, frame, delay = 20, attempts = 3, settleMs = 1500 } = {}) {
  if (!page || !frame) throw new Error('typeInFrame needs { page, frame } (frame = iframe selector in page).');
  const docId = () => locator.evaluate(el => el.ownerDocument.defaultView.performance.timeOrigin).catch(() => null);
  const focused = async () => {
    const inner = await locator.evaluate(el => el === el.ownerDocument.activeElement && el.ownerDocument.hasFocus()).catch(() => false);
    const outer = await page.locator(frame).first().evaluate(el => el === el.ownerDocument.activeElement && el.ownerDocument.hasFocus()).catch(() => false);
    return { ok: inner && outer, state: 'field focused=' + inner + ', iframe active in host=' + outer };
  };
  const before = await docId();
  let last = { ok: false, state: 'not clicked' };
  for (let attempt = 1; attempt <= attempts && !last.ok; attempt++) {
    await locator.click();
    const deadline = Date.now() + settleMs;
    while (!(last = await focused()).ok && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 25));
  }
  if (!last.ok) {
    const now = await docId();
    const active = await locator.evaluate(el => { const a = el.ownerDocument.activeElement; return a ? a.tagName + (a.id ? '#' + a.id : '') : 'none'; }).catch(e => 'ERR ' + e.message.split('\n')[0]);
    throw new Error('Field inside ' + frame + ' never received keyboard focus after ' + attempts + ' clicks (' + last.state + ', frame activeElement=' + active + ', document ' + (before === now ? 'unchanged' : 'REPLACED (' + before + ' -> ' + now + ')') + ').');
  }
  await page.keyboard.type(text, { delay });
}

module.exports = { browserName, browserChannel, launchBrowser, waitForIdeReady, visible, visibilityReport, laidOut, typeInFrame };
