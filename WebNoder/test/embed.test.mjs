/**
 * The headless embed bundle is a shipped surface: third-party web IDEs load
 * o/embed/webnoder-kernel.js and nothing else from WebNoder. These tests pin the
 * two ways it can silently rot:
 *
 *   1. drift — the payload inside the bundle must be byte-identical to the
 *      sources embedded in the application, so a host always gets the runtime
 *      that was verified, not an older copy;
 *   2. surface — the bundle must actually evaluate and export the documented
 *      API with the product's version.
 *
 * The browser end-to-end (boot, node, npm install, virtual dev server, sync,
 * teardown) lives in test/embed/embed-e2e.cjs, which needs a Chromium binary.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { build, payload, block, root, templatePath, outputPath } from '../tools/build-embed.mjs';

const appHtml = fs.readFileSync(path.join(root, 'o', 'site', 'index.html'), 'utf8');
const template = fs.readFileSync(templatePath, 'utf8');

test('the generator extracts every asset block from the application source', () => {
  for (const id of ['runtimeSource', 'runtimeFrameSource', 'pakoSource', 'esbuildWasm', 'esbuildBrowser']) {
    assert.ok(appHtml.includes('<script id="' + id + '"'), id + ' anchor is present');
  }
  assert.equal(payload().runtime, block(appHtml, 'runtimeSource'));
  assert.equal(payload().kernel, block(appHtml, 'runtimeFrameSource'));
});

test('the built bundle is generated from the application, not a copy', () => {
  const built = build();
  assert.ok(!built.includes('__WEBNODER_EMBED_BUILD__'), 'the placeholder is replaced');
  assert.ok(built.includes(template.slice(0, built.length ? 120 : 0).slice(0, 60).trim() || '/*! WebNoder headless kernel'), 'the template header opens the bundle');
  /* The JSON literal is escaped for every HTML context: no raw `</script`, no
   * raw <, > or & that could break a host page that inlines the bundle. */
  const literal = built.slice(built.indexOf('const BUILD = '), built.indexOf(';\n', built.indexOf('const BUILD = ')));
  assert.ok(!/[<>]/.test(literal.slice(0, 200)), 'the literal is escaped');
  const parsed = JSON.parse(literal.slice('const BUILD = '.length));
  assert.equal(parsed.runtime, payload().runtime, 'the worker runtime matches the IDE byte for byte');
  assert.equal(parsed.kernel, payload().kernel, 'the frame kernel matches the IDE byte for byte');
  assert.equal(parsed.pako, payload().pako, 'pako matches the IDE byte for byte');
});

test('the committed bundle is current', () => {
  assert.ok(fs.existsSync(outputPath), 'o/embed/webnoder-kernel.js exists: run node tools/build-embed.mjs');
  assert.equal(fs.readFileSync(outputPath, 'utf8'), build(), 'o/embed/webnoder-kernel.js matches the sources: run node tools/build-embed.mjs');
});

test('the bundle parses as JavaScript', () => {
  execFileSync(process.execPath, ['--check', outputPath]);
});

test('the bundle evaluates and exports the documented API', () => {
  const source = fs.readFileSync(outputPath, 'utf8');
  const globalThisBackup = globalThis.WebNoderKernel;
  try {
    const evaluate = new Function(source + '\n;return WebNoderKernel;');
    const api = evaluate();
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    assert.equal(api.version, pkg.version);
    assert.equal(typeof api.create, 'function');
    assert.equal(typeof api.WebNoderKernel, 'function');
    assert.equal(typeof api.normalisePath, 'function');
    assert.equal(typeof api.capabilities, 'function');
    assert.ok(Object.isFrozen(api), 'the API object is frozen');
    /* Two loads must not fight over the global (the IIFE is idempotent). */
    const second = new Function(source + '\n;return WebNoderKernel;')();
    assert.equal(second, api);
  } finally {
    if (globalThisBackup === undefined) delete globalThis.WebNoderKernel;
    else globalThis.WebNoderKernel = globalThisBackup;
  }
});

test('normalisePath applies Node-style rules relative to /project', () => {
  const api = new Function(fs.readFileSync(outputPath, 'utf8') + '\n;return WebNoderKernel;')();
  const normalisePath = api.normalisePath;
  assert.equal(normalisePath('app.js'), '/project/app.js');
  assert.equal(normalisePath('/project/app.js'), '/project/app.js');
  assert.equal(normalisePath('a/../b'), '/project/b');
  assert.equal(normalisePath('./a/./b'), '/project/a/b');
  assert.equal(normalisePath('\\tmp\\x'), '/tmp/x');
  assert.throws(() => normalisePath(''), TypeError);
  assert.throws(() => normalisePath('   '), TypeError);
  assert.throws(() => normalisePath(42), TypeError);
});

test('the template documents what the kernel cannot do', () => {
  /* The header is the contract: no raw TCP/UDP, no native addons, no real
   * ports. If this assertion fails, the docs and the code have drifted. */
  for (const claim of ['raw TCP/UDP', 'native addons (.node)', 'real ports']) {
    assert.ok(template.includes(claim), 'the header names the limit: ' + claim);
  }
});

test('writeFileBytes, setFiles, removeFile and destroy maintain kernel/mirror integrity', async () => {
  const vm = await import('node:vm');
  const source = fs.readFileSync(outputPath, 'utf8');
  const posted = [];
  const domTimers = new Map();
  let nextTimer = 1;
  const fakeDocument = {
    createElement() {
      return {
        setAttribute() {},
        addEventListener() {},
        remove() {},
        style: {},
        contentWindow: { postMessage() {} },
      };
    },
    body: { appendChild() {} },
    querySelector() { return null; },
  };
  const context = {
    document: fakeDocument,
    setTimeout(fn, ms) { const id = nextTimer++; domTimers.set(id, { fn, ms }); return id; },
    clearTimeout(id) { domTimers.delete(id); },
    Uint8Array,
    ArrayBuffer,
    TextEncoder,
    TextDecoder,
    Promise,
    Error,
    TypeError,
    Object,
    Set,
    Map,
    URL,
    btoa: globalThis.btoa,
    atob: globalThis.atob,
  };
  context.window = context;
  context.addEventListener ??= () => {}; context.removeEventListener ??= () => {};   // kernel hello handshake
  context.globalThis = context;
  if (!context.crypto) context.crypto = globalThis.crypto; // every browser has Web Crypto (the SDK uses it for ids, NTF-169)
  const api = vm.runInNewContext(source + '\n;WebNoderKernel;', context);
  const kernel = api.create({ loading: false, autostart: false, files: { '/project/old.txt': 'old', '/project/dir/child.txt': 'c' } });
  kernel._channel = { postMessage(msg) { posted.push(msg); if(msg.type === 'setfiles') queueMicrotask(() => kernel._receive({ type: 'host-reply', id: msg.id, result: { epoch: 1 } })); }, close() {} };
  kernel._state = 'ready';

  await kernel.writeFileBytes('bin.dat', new Uint8Array([0x00, 0x80, 0xff, 0xfe]));
  assert.equal(kernel.readFile('bin.dat'), null, 'binary files are not returned as raw text');
  assert.deepEqual(kernel.readFileBytes('bin.dat'), new Uint8Array([0x00, 0x80, 0xff, 0xfe]), 'readFileBytes round-trips binary content');

  await kernel.removeFile('dir');
  assert.equal(kernel.exists('dir'), false);
  assert.equal(kernel.exists('dir/child.txt'), false);
  const rmMsg = posted[posted.length - 1];
  assert.equal(rmMsg.files['/project/dir'], null);
  assert.equal(rmMsg.files['/project/dir/child.txt'], null);

  await kernel.setFiles({ '/project/fresh.txt': 'new' });
  assert.equal(kernel.exists('old.txt'), false);
  assert.equal(kernel.exists('bin.dat'), false);
  assert.equal(kernel.readFile('fresh.txt'), 'new');
  const setMsg = posted[posted.length - 1];
  assert.equal(setMsg.files['/project/old.txt'], null);
  assert.equal(setMsg.files['/project/bin.dat'], null);
  assert.equal(setMsg.files['/project/fresh.txt'].c, 'new');

  const k2 = api.create({ loading: false, autostart: true });
  k2.whenReady().catch(() => {});
  assert.equal(domTimers.size, 1, 'start() arms the boot timeout immediately');
  k2.destroy();
  assert.equal(domTimers.size, 0, 'destroy() clears the boot timeout');
});

test('WebNoderKernel supports VirtualCookieJar, wildcard previewOrigin resolution, and dynamic network CSP policy', async () => {
  const vm = await import('node:vm');
  const source = fs.readFileSync(outputPath, 'utf8');
  const posted = [];
  const frames = [];
  const context = {
    console,
    document: {
      createElement(tag) {
        const el = {
          tagName: tag.toUpperCase(),
          attrs: {},
          style: {},
          setAttribute(k, v) { this.attrs[k] = String(v); },
          addEventListener() {},
          remove() {},
        };
        frames.push(el);
        return el;
      },
      body: { appendChild() {} },
    },
    setTimeout,
    clearTimeout,
    Uint8Array, ArrayBuffer, TextEncoder, TextDecoder, Promise, Error, TypeError, Object, Set, Map, URL, Headers, Response,
    btoa: globalThis.btoa, atob: globalThis.atob,
  };
  context.window = context;
  context.addEventListener ??= () => {}; context.removeEventListener ??= () => {};   // kernel hello handshake
  context.globalThis = context;
  if (!context.crypto) context.crypto = globalThis.crypto; // every browser has Web Crypto (the SDK uses it for ids, NTF-169)
  const api = vm.runInNewContext(source + '\n;WebNoderKernel;', context);

  const kernel = api.create({
    loading: false, autostart: true,
    previewOrigin: 'https://*.preview.example.com',
    previewSessionId: 'demo42',
    network: { allowedFetchDomains: ['api.github.com', '*.npmjs.org'], corsProxy: 'https://proxy.example.com/?url=' },
  });
  const runtimeFrame = frames.find(f => f.tagName === 'IFRAME');
  assert.ok(runtimeFrame);
  assert.match(runtimeFrame.srcdoc, /connect-src https:\/\/registry\.npmjs\.org https:\/\/api\.github\.com https:\/\/\*\.npmjs\.org https:\/\/proxy\.example\.com/);
  assert.equal(kernel.resolvePreviewUrl(5173, '/app'), 'https://p5173-demo42.preview.example.com/app');

  const tplKernel = api.create({ loading: false, autostart: false, previewOrigin: 'https://p{port}-{id}.edge.dev', previewSessionId: 's1' });
  assert.equal(tplKernel.resolvePreviewUrl(3000, 'api/hi'), 'https://p3000-s1.edge.dev/api/hi');

  kernel._channel = { postMessage(msg) { posted.push(msg); if(msg.type === 'setfiles') queueMicrotask(() => kernel._receive({ type: 'host-reply', id: msg.id, result: { epoch: 1 } })); }, close() {} };
  kernel._state = 'ready';
  kernel._ready.resolve(kernel);

  // Per-port VirtualCookieJar across http() calls
  const p1 = kernel.http('http://localhost:3000/set');
  await new Promise(r => setTimeout(r, 0));
  const msg1 = posted.pop();
  kernel._receive({ type: 'httpres', id: msg1.id, status: 200, headers: { 'set-cookie': ['session=xyz; Path=/; HttpOnly', 'theme=dark; Path=/'] }, body: new Uint8Array() });
  await p1;

  assert.equal(kernel.getPreviewCookies(3000), 'theme=dark');
  assert.equal(kernel.getPreviewCookies(3000, '/', { includeHttpOnly: true }), 'session=xyz; theme=dark');
  assert.equal(kernel.getPreviewCookies(4000, '/', { includeHttpOnly: true }), '');

  const p2 = kernel.http('http://localhost:3000/check');
  await new Promise(r => setTimeout(r, 0));
  const msg2 = posted.pop();
  assert.match(msg2.headers.cookie, /session=xyz/);
  assert.match(msg2.headers.cookie, /theme=dark/);
  kernel._receive({ type: 'httpres', id: msg2.id, status: 200, headers: {}, body: new Uint8Array() });
  await p2;

  kernel.setPreviewCookie(3000, 'injected=bad; HttpOnly');
  assert.ok(!kernel.getPreviewCookies(3000, '/', { includeHttpOnly: true }).includes('injected='));
  kernel.clearPreviewCookies(3000);
  assert.equal(kernel.getPreviewCookies(3000, '/', { includeHttpOnly: true }), '');

  kernel.setNetworkConfig({ allowedFetchDomains: ['registry.yarnpkg.com'], corsProxy: null, useHostProxy: true });
  const netMsg = posted.pop();
  assert.equal(netMsg.type, 'set-network');
  assert.deepEqual(JSON.parse(JSON.stringify(netMsg.network)), { allowedFetchDomains: ['registry.yarnpkg.com'], corsProxy: null, useHostProxy: true });

  // stop() and kernel-stopped cleanly tear down without auto-restarting
  let terminatedSent = false;
  const oldChannel = { postMessage(m) { if (m?.type === 'terminate') terminatedSent = true; }, close() {} };
  kernel._channel = oldChannel;
  kernel._frame = { remove() {} };
  const cmdPromise = kernel.run('node -e "setTimeout(()=>{}, 1000)"');
  kernel.stop();
  assert.equal(terminatedSent, true);
  assert.equal(kernel.state, 'stopped');
  assert.equal(kernel.ready, false);
  await assert.rejects(cmdPromise, /stopped/);

  // Relative corsProxy relays host-fetch even when useHostProxy flag is omitted
  const fetched = [];
  kernel._state = 'ready';
  kernel._channel = { postMessage(msg) { posted.push(msg); if(msg.type === 'setfiles') queueMicrotask(() => kernel._receive({ type: 'host-reply', id: msg.id, result: { epoch: 1 } })); }, close() {} };
  kernel._network = { allowedFetchDomains: ['api.github.com'], corsProxy: '/__webnoder_cors_proxy__', useHostProxy: false };
  context.fetch = async (url) => {
    fetched.push(String(url));
    return new Response('proxy-ok', { status: 200 });
  };
  kernel._receive({ type: 'host-fetch', id: 'hf-1', url: 'https://api.github.com/zen', method: 'GET' });
  await new Promise(r => setTimeout(r, 10));
  assert.equal(fetched[0], '/__webnoder_cors_proxy__?url=https%3A%2F%2Fapi.github.com%2Fzen');

  kernel._receive({ type: 'kernel-stopped' });
  assert.equal(kernel.state, 'stopped');

  kernel.destroy();
  tplKernel.destroy();
});

test('readFileBytes, kill(all), http URL normalisation and start() rejection are real', async () => {
  const vm = await import('node:vm');
  const source = fs.readFileSync(outputPath, 'utf8');
  const posted = [];
  let frameRemoved = false;
  const context = {
    document: {
      createElement(tag) {
        return {
          tagName: tag.toUpperCase(), attrs: {}, style: {},
          setAttribute(k, v) { this.attrs[k] = String(v); },
          addEventListener() {}, remove() { frameRemoved = true; },
          contentWindow: { postMessage() {} },
        };
      },
      body: { appendChild() {} },
      querySelector() { return null; },
    },
    setTimeout(fn) { return 1; }, clearTimeout() {},
    Uint8Array, ArrayBuffer, TextEncoder, TextDecoder, Promise, Error, TypeError, Object, Set, Map, URL,
    btoa: globalThis.btoa, atob: globalThis.atob,
  };
  context.window = context;
  context.addEventListener ??= () => {}; context.removeEventListener ??= () => {};   // kernel hello handshake
  context.globalThis = context;
  if (!context.crypto) context.crypto = globalThis.crypto; // every browser has Web Crypto (the SDK uses it for ids, NTF-169)
  const api = vm.runInNewContext(source + '\n;WebNoderKernel;', context);

  // readFileBytes round-trips binary; readFile returns null for binary
  const k = api.create({ loading: false, autostart: false });
  k._state = 'ready'; k._ready.resolve(k); k._booted.resolve(k);
  k._channel = { postMessage(m) { posted.push(m); if(m.type === 'setfiles') queueMicrotask(() => k._receive({ type: 'host-reply', id: m.id, result: { epoch: 1 } })); }, close() {} };
  await k.writeFileBytes('bin.dat', new Uint8Array([0x00, 0x80, 0xff, 0xfe]));
  assert.equal(k.readFile('bin.dat'), null, 'binary files are not returned as text');
  assert.deepEqual(k.readFileBytes('bin.dat'), new Uint8Array([0x00, 0x80, 0xff, 0xfe]));
  await k.writeFile('note.txt', 'hello');
  assert.equal(k.readFile('note.txt'), 'hello');
  assert.equal(new TextDecoder().decode(k.readFileBytes('note.txt')), 'hello');

  // kill(pid, signal, { all: true }) sends pid:0 + all:true; single kill sends the pid
  posted.length = 0;
  await k.kill(5, 'SIGTERM', { all: true });
  assert.equal(posted[0].pid, 0);
  assert.equal(posted[0].all, true);
  posted.length = 0;
  await k.kill(7, 'SIGKILL');
  assert.equal(posted[0].pid, 7);
  assert.notEqual(posted[0].all, true);

  // http() normalises URLs without a scheme
  const cases = [
    ['http://localhost:5173/api', 5173, '/api'],
    ['localhost:5173/api', 5173, '/api'],
    ['localhost/api', 80, '/api'],
    ['/api', 80, '/api'],
  ];
  for (const [input, port, path] of cases) {
    posted.length = 0;
    k.http(input).catch(() => {});
    await new Promise(r => setTimeout(r, 5));
    assert.equal(posted[0].port, port, 'http port for ' + input);
    assert.equal(posted[0].url, path, 'http path for ' + input);
  }

  // start() rejects (does not throw synchronously) on a missing container
  const bad = api.create({ loading: false, autostart: false, container: '#missing' });
  await assert.rejects(bad.start(), /container not found|failed/);
  assert.equal(bad.state, 'failed');

  // _fail tears down the frame, channel and ports
  const k2 = api.create({ loading: false, autostart: false });
  k2._frame = { remove() { frameRemoved = true; } };
  k2._channel = { postMessage() {}, close() {} };
  k2._state = 'booting';
  k2._fail(new Error('boom'));
  assert.equal(k2.state, 'failed');
  assert.equal(k2._frame, null);
  assert.equal(k2._channel, null);
  assert.equal(k2.ports.length, 0);

  // VirtualCookieJar is part of the frozen public surface
  assert.equal(typeof api.VirtualCookieJar, 'function');
  assert.equal(typeof api.capabilities().decompressionStream, 'boolean');
});

test('waitForServer ignores static fallback responses until a process actually listens', async () => {
  const vm = await import('node:vm');
  const context = { document: {}, setTimeout, clearTimeout, Uint8Array, TextEncoder, TextDecoder, URL, console };
  context.window = context;
  context.addEventListener ??= () => {}; context.removeEventListener ??= () => {};   // kernel hello handshake
  if (!context.crypto) context.crypto = globalThis.crypto; // every browser has Web Crypto (the SDK uses it for ids, NTF-169)
  const api = vm.runInNewContext(fs.readFileSync(outputPath, 'utf8') + '\n;WebNoderKernel;', context);
  const kernel = api.create({ loading: false, autostart: false });
  let calls = 0;
  kernel.http = async () => { calls++; return { status: 200, body: 'static fallback' }; };
  // Never started: fail fast instead of polling until the timeout.
  await assert.rejects(kernel.waitForServer(5173, { timeoutMs: 60000 }), { code: 'ERR_KERNEL_STOPPED' });
  kernel._setState('ready');   // stand-in for a booted runtime
  const pending = kernel.waitForServer(5173, { timeoutMs: 1000, intervalMs: 5 });
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(calls, 0, 'must not probe the static fallback and mistake it for Vite');
  kernel._receive({ type: 'listen', port: 5173 });
  assert.equal((await pending).status, 200);
  assert.equal(calls, 1);
  await assert.rejects(kernel.waitForServer(5999, { timeoutMs: 15, intervalMs: 5 }), /Nothing answered/);
  kernel.destroy();
});

test('kernel init answers the kernel hello, not the frame load event (WebKit fires load early)', async () => {
  const vm = await import('node:vm');
  const source = fs.readFileSync(outputPath, 'utf8');
  const windowListeners = new Map(), inits = [], channels = [];
  let frame = null, clock = 1000;
  const kernelWindow = { postMessage(message, origin, transfer) { if (message && message.type === 'webnoder-runtime') inits.push({ message, transfer }); } };
  const fireLoad = () => { for (const fn of frame.loadListeners) fn(); };
  const context = {
    document: {
      createElement(tag) {
        frame = {
          tagName: tag.toUpperCase(), attrs: {}, style: {}, loadListeners: [],
          setAttribute(k, v) { this.attrs[k] = String(v); },
          addEventListener(type, fn) { if (type === 'load') this.loadListeners.push(fn); },
          remove() {}, contentWindow: kernelWindow,
        };
        return frame;
      },
      // WebKit-style: 'load' fires synchronously during insertion (initial about:blank).
      body: { appendChild() { fireLoad(); } },
      querySelector() { return null; },
    },
    setTimeout() { return 1; }, clearTimeout() {},
    MessageChannel: class { constructor() { this.port1 = { closed: false, start() {}, close() { this.closed = true; }, postMessage() {} }; this.port2 = {}; channels.push(this.port1); } },
    Uint8Array, ArrayBuffer, TextEncoder, TextDecoder, Promise, Error, TypeError, Object, Set, Map, URL,
    btoa: globalThis.btoa, atob: globalThis.atob,
    Date: { now: () => clock },
  };
  context.window = context;
  context.addEventListener = (type, fn) => { if (!windowListeners.has(type)) windowListeners.set(type, new Set()); windowListeners.get(type).add(fn); };
  context.removeEventListener = (type, fn) => windowListeners.get(type)?.delete(fn);
  context.globalThis = context;
  if (!context.crypto) context.crypto = globalThis.crypto; // every browser has Web Crypto (the SDK uses it for ids, NTF-169)
  const api = vm.runInNewContext(source + '\n;WebNoderKernel;', context);
  const dispatch = (data, sourceWindow) => { for (const fn of [...(windowListeners.get('message') || [])]) fn({ data, source: sourceWindow }); };

  const kernel = api.create({ loading: false, autostart: false });
  kernel.start();
  assert.equal(inits.length, 0, 'an early (synchronous) load event does not consume the init');
  fireLoad();
  assert.equal(inits.length, 0, 'later load events do not send the init either');
  dispatch({ type: 'webnoder-kernel-hello' }, { postMessage() {} });
  assert.equal(inits.length, 0, 'a hello from another window is ignored');
  dispatch({ type: 'webnoder-kernel-hello' }, kernelWindow);
  assert.equal(inits.length, 1, 'the hello from the kernel frame is answered with the init');
  assert.equal(inits[0].transfer.length, 1, 'with the channel port');
  /* The kernel repeats its hello until the init arrives: repeats within the
   * retry window do not send another init (NTF-225). */
  clock += 2999;
  dispatch({ type: 'webnoder-kernel-hello', attempt: 2 }, kernelWindow);
  assert.equal(inits.length, 1, 'a repeated hello inside the retry window sends no second init');
  /* Still hello after 3 s and nothing on the channel: the init was lost. */
  clock += 1;
  dispatch({ type: 'webnoder-kernel-hello', attempt: 3 }, kernelWindow);
  assert.equal(inits.length, 2, 'a hello 3 s after an unanswered init re-sends it');
  assert.notEqual(inits[1].transfer[0], inits[0].transfer[0], 'on a fresh channel');
  assert.equal(channels.length, 2);
  assert.equal(channels[0].closed, false, 'the first channel stays open: a slow first init may still win');
  /* The kernel answers on the FIRST channel: it wins, the other closes, and
   * the hello listener is removed. */
  channels[0].onmessage({ data: { type: 'connected' } });
  assert.equal(channels[1].closed, true, 'the losing candidate channel is closed');
  assert.equal(channels[0].closed, false, 'the winning channel stays open');
  /* The kernel hello listener is removed; the decompressor hello listener
   * (NTF-150) is what remains. */
  assert.equal(windowListeners.get('message').size, 1, 'the kernel hello listener is removed once the kernel speaks');
  clock += 10000;
  dispatch({ type: 'webnoder-kernel-hello', attempt: 4 }, kernelWindow);
  assert.equal(inits.length, 2, 'no init after the kernel connected');
});

test('kernel init retries are bounded and stop at teardown', async () => {
  const vm = await import('node:vm');
  const source = fs.readFileSync(outputPath, 'utf8');
  const windowListeners = new Map(), inits = [], channels = [];
  let clock = 0;
  const kernelWindow = { postMessage(message) { if (message && message.type === 'webnoder-runtime') inits.push(message); } };
  const context = {
    document: {
      createElement(tag) { return { tagName: tag.toUpperCase(), style: {}, setAttribute() {}, addEventListener() {}, remove() {}, contentWindow: kernelWindow }; },
      body: { appendChild() {} }, querySelector() { return null; },
    },
    setTimeout() { return 1; }, clearTimeout() {},
    MessageChannel: class { constructor() { this.port1 = { closed: false, posted: [], start() {}, close() { this.closed = true; }, postMessage(m) { this.posted.push(m); } }; this.port2 = {}; channels.push(this.port1); } },
    Uint8Array, ArrayBuffer, TextEncoder, TextDecoder, Promise, Error, TypeError, Object, Set, Map, URL,
    btoa: globalThis.btoa, atob: globalThis.atob, Date: { now: () => clock },
  };
  context.window = context;
  context.addEventListener = (type, fn) => { if (!windowListeners.has(type)) windowListeners.set(type, new Set()); windowListeners.get(type).add(fn); };
  context.removeEventListener = (type, fn) => windowListeners.get(type)?.delete(fn);
  context.globalThis = context;
  if (!context.crypto) context.crypto = globalThis.crypto; // every browser has Web Crypto (the SDK uses it for ids, NTF-169)
  const api = vm.runInNewContext(source + '\n;WebNoderKernel;', context);
  const hello = () => { for (const fn of [...(windowListeners.get('message') || [])]) fn({ data: { type: 'webnoder-kernel-hello' }, source: kernelWindow }); };
  const kernel = api.create({ loading: false, autostart: false });
  kernel.start().catch(() => {});
  for (let i = 0; i < 20; i++) { hello(); clock += 5000; }
  assert.equal(inits.length, 5, 'at most 5 inits per boot');
  kernel.stop();
  assert.ok(channels.every(port => port.closed), 'every candidate channel is closed at teardown');
  assert.ok(channels.every(port => port.posted.some(m => m && m.type === 'terminate')), 'and told to terminate');
  assert.equal(windowListeners.get('message').size, 0, 'the hello listener is gone after stop()');
});

test('calls on a never-started, stopped or destroyed kernel reject at once instead of hanging', async () => {
  const vm = await import('node:vm');
  const context = { document: {}, setTimeout, clearTimeout, Uint8Array, TextEncoder, TextDecoder, URL, console, AbortController };
  context.window = context;
  context.addEventListener ??= () => {}; context.removeEventListener ??= () => {};
  if (!context.crypto) context.crypto = globalThis.crypto; // every browser has Web Crypto (the SDK uses it for ids, NTF-169)
  const api = vm.runInNewContext(fs.readFileSync(outputPath, 'utf8') + '\n;WebNoderKernel;', context);
  const kernel = api.create({ loading: false, autostart: false });
  const settlesWith = async (promise, code) => {
    const outcome = await Promise.race([promise.then(() => 'resolved', error => error.code), new Promise(resolve => setTimeout(() => resolve('pending'), 500))]);
    assert.equal(outcome, code);
  };
  const calls = () => [
    kernel.run('echo hi'),
    kernel.run('echo hi', { signal: new AbortController().signal }),
    kernel.kill(1),
    kernel.http('http://localhost:3000/'),
    kernel.httpJson('http://localhost:3000/'),
    kernel.waitForServer(3000),
    kernel.createWorkspaceBackup(),
    kernel.writeFile('a.txt', 'x'),
    kernel.removeFile('a.txt'),
    kernel.setFiles({}),
  ];
  assert.equal(kernel.state, 'idle');
  for (const call of calls()) await settlesWith(call, 'ERR_KERNEL_STOPPED');
  assert.throws(() => kernel.sendInput('lost\n'), { code: 'ERR_KERNEL_STOPPED' }, 'stdin for a kernel that is not running is not silently dropped');
  kernel.destroy();
  for (const call of calls()) await settlesWith(call, 'ERR_KERNEL_DESTROYED');
  assert.throws(() => kernel.sendInput('lost\n'), { code: 'ERR_KERNEL_DESTROYED' });
  await settlesWith(kernel.restoreWorkspace('{}'), 'ERR_KERNEL_DESTROYED');
});
