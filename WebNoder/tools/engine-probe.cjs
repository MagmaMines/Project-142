#!/usr/bin/env node
/* Engine capability probe: diagnostic only, it never gates a build.
 *
 * Isolates each link of the kernel boot chain on a plain page and on a
 * cross-origin-isolated page (COOP same-origin + COEP require-corp), so a
 * browser that hangs during boot can be explained by measurement instead of
 * guesswork:
 *   sandboxed srcdoc frame runs -> blob: worker inside it starts -> the real
 *   SDK boots and runs a command.
 * Alternatives (data: workers, a non-sandboxed frame, a top-level blob worker)
 * show which workaround would hold. Results are printed and, on GitHub
 * Actions, published as check annotations.
 *
 *   node tools/engine-probe.cjs [--browser chromium|firefox|webkit] [--json out.json]
 */
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const argv = process.argv.slice(2);
const flag = name => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
if (flag('--browser')) process.env.WEBNODER_BROWSER = flag('--browser');
const { launchBrowser, browserName } = require(path.join(root, 'test/browser/helpers/launch.cjs'));

const KERNEL = fs.readFileSync(path.join(root, 'o/embed/webnoder-kernel.js'));
const PAGE = '<!doctype html><meta charset="utf-8"><title>probe</title><body><script src="k.js"></script></body>';

function server() {
  return http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    const coi = url.pathname.startsWith('/coi/');
    const headers = { 'cache-control': 'no-store', 'cross-origin-resource-policy': 'same-origin' };
    if (coi) { headers['cross-origin-opener-policy'] = 'same-origin'; headers['cross-origin-embedder-policy'] = 'require-corp'; }
    if (url.pathname.endsWith('/slow.js')) {
      return setTimeout(() => { res.writeHead(200, { ...headers, 'cross-origin-resource-policy': 'cross-origin', 'content-type': 'text/javascript' }); res.end('window.slowLoaded = true;'); }, 4000);
    }
    if (url.pathname.endsWith('/k.js')) { res.writeHead(200, { ...headers, 'content-type': 'text/javascript' }); return res.end(KERNEL); }
    if (url.pathname.endsWith('/')) { res.writeHead(200, { ...headers, 'content-type': 'text/html; charset=utf-8' }); return res.end(PAGE); }
    res.writeHead(404, headers); res.end();
  });
}

/* Runs inside the page. Every probe resolves; nothing throws out of here. */
async function pageProbes() {
  const WAIT = 8000;
  const withTimeout = (promise, ms = WAIT) => Promise.race([promise, new Promise(resolve => setTimeout(() => resolve('timeout (no message, no error event)'), ms))]);
  const workerScript = "postMessage({ ok: true, coi: self.crossOriginIsolated === true, sab: typeof SharedArrayBuffer === 'function' })";
  /* Runs inside a frame: report, then try worker variants and report each. */
  const frameScript = kind => `
    const send = (key, value) => parent.postMessage({ probe: ${JSON.stringify(kind)}, key, value }, '*');
    send('frame', { ok: true, origin: String(self.origin), coi: self.crossOriginIsolated === true, sab: typeof SharedArrayBuffer === 'function', secure: self.isSecureContext });
    const tryWorker = (key, make) => {
      let w;
      try { w = make(); } catch (e) { return send(key, 'constructor threw: ' + (e && e.name) + ': ' + (e && e.message)); }
      const t = setTimeout(() => send(key, 'timeout (no message, no error event)'), ${WAIT - 1000});
      w.onmessage = e => { clearTimeout(t); send(key, e.data); w.terminate(); };
      w.onerror = e => { clearTimeout(t); send(key, 'error event: ' + (e.message || '(no message)')); e.preventDefault && e.preventDefault(); };
    };
    const src = ${JSON.stringify(workerScript)};
    tryWorker('blobWorker', () => new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' }))));
    tryWorker('dataWorker', () => new Worker('data:text/javascript,' + encodeURIComponent(src)));
  `;
  const frameRun = (kind, sandbox, extraAllow) => new Promise(resolve => {
    const results = {}; const keys = ['frame', 'blobWorker', 'dataWorker'];
    const done = () => { removeEventListener('message', onMessage); frame.remove(); resolve(results); };
    const onMessage = event => {
      if (!event.data || event.data.probe !== kind) return;
      results[event.data.key] = event.data.value;
      if (keys.every(k => k in results)) { clearTimeout(timer); done(); }
    };
    addEventListener('message', onMessage);
    const frame = document.createElement('iframe');
    if (sandbox != null) frame.setAttribute('sandbox', sandbox);
    if (extraAllow) frame.setAttribute('allow', extraAllow);
    frame.srcdoc = '<!doctype html><meta charset="utf-8"><script>' + frameScript(kind) + '<\/script>';
    frame.addEventListener('load', () => { results.loadEvent = true; }, { once: true });
    const timer = setTimeout(() => { for (const k of keys) if (!(k in results)) results[k] = 'timeout (no message)'; done(); }, WAIT + 1500);
    document.body.appendChild(frame);
  });

  const out = { page: { coi: self.crossOriginIsolated === true, sab: typeof SharedArrayBuffer === 'function', secure: self.isSecureContext } };
  out.topBlobWorker = await withTimeout(new Promise(resolve => {
    try {
      const w = new Worker(URL.createObjectURL(new Blob([workerScript], { type: 'text/javascript' })));
      w.onmessage = e => { resolve(e.data); w.terminate(); };
      w.onerror = e => resolve('error event: ' + (e.message || '(no message)'));
    } catch (e) { resolve('constructor threw: ' + e.name + ': ' + e.message); }
  }));
  out.sandboxedFrame = await frameRun('sandboxed', 'allow-scripts', 'cross-origin-isolated');
  out.sandboxedFrameNoAllow = await frameRun('sandboxed-no-allow', 'allow-scripts', null);
  /* Frames shaped like the SDK kernel frame, one difference at a time, to find
   * what stops it on cross-origin-isolated pages in some engines (WebKit: the
   * kernel script never runs there, while a minimal sandboxed frame works). */
  const KERNEL_CSP = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob:; worker-src blob:; connect-src https://registry.npmjs.org; img-src data: blob:; style-src 'unsafe-inline'; base-uri 'none'; object-src 'none'; form-action 'none'";
  const kernelFrameRun = (kind, { csp = false, bigBytes = 0, hidden = false } = {}) => new Promise(resolve => {
    const frame = document.createElement('iframe');
    const started = performance.now();
    const result = { loadEvent: false };
    const finish = value => { clearTimeout(timer); removeEventListener('message', onMessage); frame.remove(); resolve(Object.assign(result, { script: value, ms: Math.round(performance.now() - started) })); };
    const onMessage = event => { if (event.source === frame.contentWindow && event.data && event.data.probe === kind) finish(event.data.value); };
    addEventListener('message', onMessage);
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.setAttribute('allow', 'cross-origin-isolated');
    frame.setAttribute('referrerpolicy', 'no-referrer');
    if (hidden) frame.style.cssText = 'position:absolute;width:0;height:0;border:0;visibility:hidden';
    const body = "parent.postMessage({probe:" + JSON.stringify(kind) + ",value:{ran:true,coi:self.crossOriginIsolated===true}},'*');";
    const padding = bigBytes ? '/*' + 'x'.repeat(bigBytes) + '*/' : '';
    frame.srcdoc = '<!doctype html><meta charset="utf-8">' + (csp ? '<meta http-equiv="Content-Security-Policy" content="' + KERNEL_CSP + '">' : '') + '<script>' + body + padding + '<\/script>';
    frame.addEventListener('load', () => { result.loadEvent = true; }, { once: true });
    const timer = setTimeout(() => finish('timeout (script did not run)'), WAIT + 4000);
    document.body.appendChild(frame);
  });
  out.kernelFrame = {
    csp: await kernelFrameRun('k-csp', { csp: true }),
    big: await kernelFrameRun('k-big', { bigBytes: 7 * 1024 * 1024 }),
    hidden: await kernelFrameRun('k-hidden', { hidden: true }),
    cspBig: await kernelFrameRun('k-csp-big', { csp: true, bigBytes: 7 * 1024 * 1024 }),
    all: await kernelFrameRun('k-all', { csp: true, bigBytes: 7 * 1024 * 1024, hidden: true }),
  };
  /* Can workers share memory WITHOUT the frame carrying it? WebKit's kernel
   * frame on a COOP+COEP page is not isolated and drops SAB messages, but its
   * blob workers are isolated. Variants, all inside a kernel-shaped frame:
   *  direct: worker A sends a SAB to worker B over a MessageChannel the frame
   *          created and transferred; B writes + notifies; A blocks in
   *          Atomics.wait.
   *  nested: worker A creates its own sub-worker and shares a SAB with it.
   *  toFrame: a worker posts a SAB to the frame (expected: dropped). */
  out.workerShare = await new Promise(resolve => {
    const frame = document.createElement('iframe');
    const results = {}; const keys = ['frameCoi', 'direct', 'nested', 'toFrame'];
    const finish = () => { clearTimeout(timer); removeEventListener('message', onMessage); frame.remove(); resolve(results); };
    const onMessage = event => {
      if (event.source !== frame.contentWindow || !event.data || event.data.probe !== 'share') return;
      results[event.data.key] = event.data.value;
      if (keys.every(k => k in results)) finish();
    };
    addEventListener('message', onMessage);
    const A = `
      const report = (key, value) => postMessage({ key, value });
      const blockOn = (i32, label) => { const t0 = Date.now(); let r; try { r = Atomics.wait(i32, 0, 0, 3000); } catch (e) { r = 'wait threw: ' + e.name; } return { wait: r, value: i32[1], ms: Date.now() - t0 }; };
      onmessage = e => {
        if (e.data && e.data.port) {
          const port = e.data.port;
          let sab; try { sab = new SharedArrayBuffer(8); } catch (err) { return report('direct', 'SAB threw: ' + err.name); }
          const i32 = new Int32Array(sab);
          try { port.postMessage({ sab }); } catch (err) { return report('direct', 'post threw: ' + err.name + ': ' + err.message); }
          report('direct', blockOn(i32));
        }
        if (e.data && e.data.nested) {
          const child = 'onmessage=e=>{const a=new Int32Array(e.data.sab);Atomics.store(a,1,7);Atomics.store(a,0,1);Atomics.notify(a,0)};onmessageerror=()=>postMessage("child messageerror")';
          let w; try { w = new Worker(URL.createObjectURL(new Blob([child], { type: 'text/javascript' }))); } catch (err) { return report('nested', 'nested Worker threw: ' + err.name + ': ' + err.message); }
          w.onmessage = m => report('nestedNote', m.data);
          const sab = new SharedArrayBuffer(8), i32 = new Int32Array(sab);
          try { w.postMessage({ sab }); } catch (err) { return report('nested', 'post threw: ' + err.name); }
          setTimeout(() => report('nested', blockOn(i32)), 300);
        }
        if (e.data && e.data.toFrame) { try { postMessage({ key: 'toFrameSab', sab: new SharedArrayBuffer(8) }); } catch (err) { report('toFrame', 'post threw: ' + err.name); } }
      };`;
    const B = `onmessage = e => { const port = e.data.port; port.onmessage = m => { const a = new Int32Array(m.data.sab); Atomics.store(a, 1, 42); Atomics.store(a, 0, 1); Atomics.notify(a, 0); postMessage('B wrote'); }; port.onmessageerror = () => postMessage('B port messageerror'); port.start(); };`;
    const frameCode = `
      const send = (key, value) => parent.postMessage({ probe: 'share', key, value }, '*');
      send('frameCoi', { coi: self.crossOriginIsolated === true, sab: typeof SharedArrayBuffer === 'function' });
      const mk = src => new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
      try {
        const a = mk(${JSON.stringify(A)}), b = mk(${JSON.stringify(B)}), a2 = mk(${JSON.stringify(A)}), a3 = mk(${JSON.stringify(A)});
        const ch = new MessageChannel();
        b.onmessage = e => send('directB', e.data);
        a.onmessage = e => send(e.data.key, e.data.value);
        a2.onmessage = e => send(e.data.key, e.data.value);
        a3.onmessage = e => { if (e.data && e.data.key === 'toFrameSab') send('toFrame', 'received: ' + Object.prototype.toString.call(e.data.sab)); else send(e.data.key, e.data.value); };
        a3.onmessageerror = () => send('toFrame', 'messageerror (dropped)');
        b.postMessage({ port: ch.port2 }, [ch.port2]);
        a.postMessage({ port: ch.port1 }, [ch.port1]);
        a2.postMessage({ nested: true });
        a3.postMessage({ toFrame: true });
      } catch (e) { send('direct', 'frame threw: ' + e.name + ': ' + e.message); }`;
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.setAttribute('allow', 'cross-origin-isolated');
    frame.style.cssText = 'position:absolute;width:0;height:0;border:0;visibility:hidden';
    frame.srcdoc = '<!doctype html><meta charset="utf-8"><script>' + frameCode + '<\/script>';
    const timer = setTimeout(() => { for (const k of keys) if (!(k in results)) results[k] = 'timeout'; finish(); }, 9000);
    document.body.appendChild(frame);
  });
  out.plainFrame = await frameRun('plain', null, null);
  /* Does an element mounted from a <head> script get a layout box while the
   * parser is blocked on a later head script? (The preview loader does this.) */
  out.headBlockedLayout = await new Promise(resolve => {
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts');
    const slow = location.href.replace(/[^/]*$/, '') + 'slow.js?' + Math.random();
    const probe = "const d=document.createElement('div');d.style.cssText='position:fixed;inset:0;background:#000';d.textContent='loader';document.documentElement.appendChild(d);" +
      "setTimeout(()=>{const r=d.getBoundingClientRect();parent.postMessage({probe:'head-layout',value:{width:r.width,height:r.height,body:!!document.body,offsetHeight:d.offsetHeight}},'*')},1500);";
    const onMessage = event => { if (event.data && event.data.probe === 'head-layout') { clearTimeout(timer); removeEventListener('message', onMessage); frame.remove(); resolve(event.data.value); } };
    addEventListener('message', onMessage);
    const timer = setTimeout(() => { removeEventListener('message', onMessage); frame.remove(); resolve('timeout'); }, 3500);
    frame.srcdoc = '<!doctype html><html><head><script>' + probe + '<\/script><script src="' + slow + '"><\/script></head><body><h1>app</h1></body></html>';
    document.body.appendChild(frame);
  });
  /* Import-map capabilities under the preview's real CSP. Each scenario gets a
   * fresh document: import-map state is per document and one-way. */
  const PREVIEW_CSP = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob: data:; style-src 'unsafe-inline'";
  const mapScenario = (name, body) => new Promise(resolve => {
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts');
    const helpers = "const send=v=>parent.postMessage({probe:'map-" + name + "',value:v},'*');" +
      "const mod=src=>URL.createObjectURL(new Blob([src],{type:'text/javascript'}));" +
      "const addMap=imports=>{const s=document.createElement('script');s.type='importmap';let err=null;s.onerror=e=>{err='error event'};s.textContent=JSON.stringify({imports});document.head.appendChild(s);return ()=>err;};" +
      "const tryImport=async spec=>{try{const m=await import(spec);return m.default===true?'ok':'wrong module'}catch(e){return 'failed: '+(e&&e.name)+': '+String(e&&e.message).slice(0,160)}};";
    const onMessage = event => { if (event.data && event.data.probe === 'map-' + name) { clearTimeout(timer); removeEventListener('message', onMessage); frame.remove(); resolve(event.data.value); } };
    addEventListener('message', onMessage);
    const timer = setTimeout(() => { removeEventListener('message', onMessage); frame.remove(); resolve('timeout'); }, 6000);
    frame.srcdoc = '<!doctype html><meta http-equiv="Content-Security-Policy" content="' + PREVIEW_CSP + '"><script>' + helpers + '(async()=>{try{' + body + '}catch(e){send("threw: "+e)}})()<\/script>';
    document.body.appendChild(frame);
  });
  out.importMaps = {
    supports: typeof HTMLScriptElement !== 'undefined' && typeof HTMLScriptElement.supports === 'function' && HTMLScriptElement.supports('importmap'),
    single: await mapScenario('single', "addMap({x:mod('export default true')});send(await tryImport('x'));"),
    twoBeforeLoad: await mapScenario('two', "addMap({a:mod('export default true')});addMap({b:mod('export default true')});send({first:await tryImport('a'),second:await tryImport('b')});"),
    afterLoad: await mapScenario('after', "await import(mod('export default 1'));addMap({late:mod('export default true')});send(await tryImport('late'));"),
    dataTarget: await mapScenario('data', "addMap({d:'data:text/javascript,export default true'});send(await tryImport('d'));"),
    cycleViaMap: await mapScenario('cycle', "const A=mod('import {read} from \"cb\"; export let value=1; export function bump(){value++} export {read};'),B=mod('import {value} from \"ca\"; export function read(){return value}');addMap({ca:A,cb:B});try{const m=await import('ca');const b=m.read();m.bump();send(b===1&&m.read()===2?'ok':'wrong '+b+','+m.read())}catch(e){send('failed: '+e)}"),
  };
  /* The real SDK, with a short boot deadline so a hang is reported quickly. */
  out.sdk = await (async () => {
    const started = performance.now();
    let kernel;
    try {
      kernel = WebNoderKernel.create({ bootTimeoutMs: 45000, loading: false });
      await kernel.whenReady();
      const res = await kernel.run('node -e "console.log(40 + 2)"');
      return { ok: /42/.test(res.stdout || ''), stdout: String(res.stdout || '').trim().slice(0, 200), ms: Math.round(performance.now() - started) };
    } catch (e) {
      return { ok: false, error: String(e && e.message || e).slice(0, 300), ms: Math.round(performance.now() - started) };
    } finally { try { kernel && kernel.destroy(); } catch {} }
  })();
  return out;
}

function annotate(level, title, body) {
  if (!process.env.GITHUB_ACTIONS) return;
  const esc = s => String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
  process.stdout.write('::' + level + ' title=' + esc(title).replace(/:/g, '%3A').replace(/,/g, '%2C') + '::' + esc(body) + '\n');
}

(async () => {
  const srv = server();
  await new Promise(resolve => srv.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + srv.address().port;
  const report = { browser: browserName(), version: null, pages: {} };
  let browser;
  try {
    browser = await launchBrowser();
    report.version = browser.version();
    for (const mode of ['plain', 'coi']) {
      const context = await browser.newContext();
      const page = await context.newPage();
      const consoleLines = [];
      page.on('console', msg => { if (consoleLines.length < 40) consoleLines.push('[' + msg.type() + '] ' + msg.text().slice(0, 300)); });
      page.on('pageerror', err => { if (consoleLines.length < 40) consoleLines.push('[pageerror] ' + String(err.message).slice(0, 300)); });
      await page.goto(base + '/' + mode + '/');
      const result = await page.evaluate(pageProbes);
      result.console = consoleLines;
      report.pages[mode] = result;
      await context.close();
    }
  } catch (error) {
    report.error = String(error && error.stack || error);
  } finally {
    if (browser) await browser.close().catch(() => {});
    srv.close();
  }
  const text = JSON.stringify(report, null, 2);
  console.log(text);
  if (flag('--json')) { fs.mkdirSync(path.dirname(path.resolve(flag('--json'))), { recursive: true }); fs.writeFileSync(flag('--json'), text + '\n'); }
  const title = report.browser + ' ' + (report.version || '?') + ' engine probe';
  annotate('notice', title + ' (plain page)', JSON.stringify(report.pages.plain || report.error || {}, null, 1).slice(0, 3800));
  annotate('notice', title + ' (COOP+COEP page)', JSON.stringify(report.pages.coi || report.error || {}, null, 1).slice(0, 3800));
  annotate('notice', title + ' workerShare', JSON.stringify({ plain: report.pages.plain && report.pages.plain.workerShare, coi: report.pages.coi && report.pages.coi.workerShare }).slice(0, 3800));
})();
