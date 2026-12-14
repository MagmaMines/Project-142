import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readSite, scriptById } from './helpers/embedded.mjs';

/* A browser can block the kernel's blob: Worker without firing an error event
 * (measured in WebKit on cross-origin-isolated pages). That used to look like a
 * 600 s boot hang. The frame now prefixes a 'worker-alive' ping and reports a
 * named, actionable failure when even that never arrives. These tests drive the
 * real frame-kernel source with a stub Worker and captured timers, so the
 * 45 s watchdog can be fired instantly. */

const KERNEL_SOURCE = scriptById(readSite(), 'runtimeFrameSource');
const RUNTIME = '/* runtime */ self.onmessage = () => {};';

function createFrame({ workerBehaviour }) {
  const hostMessages = [];
  const timers = [];
  const blobs = [];
  const workers = [];
  let listener = null;
  const host = { onmessage: null, postMessage(data) { hostMessages.push(data); }, close() {}, start() {} };
  class TestBlob { constructor(parts, options) { this.parts = parts; this.type = options && options.type; } }
  class StubWorker {
    constructor(url, options) {
      this.url = url; this.name = options && options.name; this.terminated = false;
      this.onmessage = null; this.onerror = null; this.posted = [];
      workers.push(this);
      queueMicrotask(() => workerBehaviour(this));
    }
    postMessage(data) { this.posted.push(data); }
    terminate() { this.terminated = true; }
    emit(data) { if (!this.terminated && this.onmessage) this.onmessage({ data }); }
  }
  const sandbox = {
    console: { log() {}, warn() {}, error() {}, info() {}, debug() {} },
    setTimeout(fn, ms) { const t = { fn, ms, cleared: false }; timers.push(t); return t; },
    clearTimeout(t) { if (t && typeof t === 'object') t.cleared = true; },
    setInterval() { return 0; }, clearInterval() {},
    queueMicrotask, TextEncoder, TextDecoder, performance, Atomics, SharedArrayBuffer,
    crypto: globalThis.crypto, structuredClone, AbortController,
    Blob: TestBlob,
    Worker: StubWorker,
    navigator: { hardwareConcurrency: 2 },
    window: { addEventListener(type, fn) { if (type === 'message') listener = fn; } },
    parent: { postMessage() {} },
  };
  sandbox.URL = Object.assign(function URL(...args) { return new globalThis.URL(...args); }, globalThis.URL, {
    createObjectURL(blob) { blobs.push(blob); return 'blob:frame-test/' + blobs.length; },
    revokeObjectURL() {},
  });
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;
  vm.runInContext(KERNEL_SOURCE, vm.createContext(sandbox));
  assert.equal(typeof listener, 'function', 'the frame listens for the runtime message');
  listener({ source: sandbox.parent, data: { type: 'webnoder-runtime', source: RUNTIME, limits: {} }, ports: [host] });
  const fire = ms => { for (const t of timers.filter(t => t.ms === ms && !t.cleared)) { t.cleared = true; t.fn(); } };
  const flush = () => new Promise(resolve => setImmediate(resolve));
  return { hostMessages, timers, blobs, workers, fire, flush };
}

test('a runtime worker that never starts fails boot with ERR_WORKER_BLOCKED instead of hanging', async () => {
  const frame = createFrame({ workerBehaviour: () => {} });   // blocked silently: no message, no error event
  await frame.flush();
  const watchdog = frame.timers.find(t => t.ms === 45000);
  assert.ok(watchdog, 'a 45 s watchdog is armed for process 1');
  assert.ok(!frame.hostMessages.some(m => m.type === 'fatal'), 'no failure before the deadline');
  frame.fire(45000);
  const fatal = frame.hostMessages.find(m => m.type === 'fatal');
  assert.ok(fatal, 'the host is told the boot failed');
  assert.match(fatal.message, /did not start the WebNoder runtime worker within 45 s/);
  assert.match(fatal.message, /Cross-Origin-Embedder-Policy/);
  assert.equal(frame.workers[0].terminated, true, 'the blocked worker is cleaned up');
});

test('a healthy worker disarms the watchdog and the ping is never forwarded to the host', async () => {
  const frame = createFrame({ workerBehaviour: worker => worker.emit({ type: 'worker-alive' }) });
  await frame.flush();
  const watchdog = frame.timers.find(t => t.ms === 45000);
  assert.ok(watchdog && watchdog.cleared, 'the first message clears the watchdog');
  frame.fire(45000);
  assert.ok(!frame.hostMessages.some(m => m.type === 'fatal'));
  assert.ok(!frame.hostMessages.some(m => m.type === 'worker-alive'), 'internal ping stays inside the frame');
  assert.equal(frame.workers[0].terminated, false);
});

test('any first message counts as alive, and the ping keeps runtime line numbers intact', async () => {
  const frame = createFrame({ workerBehaviour: worker => worker.emit({ type: 'clear' }) });
  await frame.flush();
  assert.ok(frame.timers.find(t => t.ms === 45000).cleared);
  const parts = frame.blobs[0].parts;
  assert.equal(parts.length, 2);
  assert.equal(parts[1], RUNTIME, 'the runtime source is passed through unchanged');
  assert.ok(!parts[0].includes('\n'), 'the ping adds no line, so stack trace line numbers do not shift');
  assert.match(parts[0], /^typeof postMessage==='function'&&postMessage\(\{type:'worker-alive'\}\);$/);
  /* The ping is valid on its own and harmless where postMessage is missing. */
  assert.doesNotThrow(() => vm.runInNewContext(parts[0]));
  const seen = [];
  vm.runInNewContext(parts[0], { postMessage: m => seen.push(m) });
  assert.equal(JSON.stringify(seen), JSON.stringify([{ type: 'worker-alive' }]));
});
