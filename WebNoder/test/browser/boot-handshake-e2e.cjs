/* Kernel boot handshake under message loss and a stalled decompressor
 * (NTF-225). Each case boots a real kernel in a fresh browser context whose
 * init script breaks one step of the handshake:
 *
 *   lost-init    the sandboxed kernel frame never sees the first init
 *                message, so the host must re-send it on a new channel;
 *   lost-hello   the host page never sees the kernel's first hello, so the
 *                kernel must repeat it;
 *   stalled-gunzip  the page's DecompressionStream never settles, so the
 *                host must fall back to the bundled pako;
 *   timeout      every init is dropped: the boot fails with
 *                ERR_KERNEL_BOOT_TIMEOUT naming the last step reached;
 *   stalled-runtime  the first runtime worker stops for good in the middle of
 *                evaluating (as WebKit workers did on CI): the kernel's startup
 *                watchdog replaces it and the kernel boots;
 *   lost-child-init  a child process never receives its init while its parent
 *                already writes to its stdin: the watchdog restarts the child
 *                and replays the input.
 *
 * node test/browser/boot-handshake-e2e.cjs
 * WEBNODER_BROWSER=chromium|firefox|webkit
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { launchBrowser, browserName } = require('./helpers/launch.cjs');

/* Puts a script into the kernel frame itself, deterministically: the host
 * page's srcdoc setter adds it as the frame's first inline script, ahead of
 * the kernel (the frame CSP allows inline scripts). Playwright init scripts
 * are not reliably injected into sandboxed srcdoc frames. */
const inKernelFrame = frameScript => `(() => {
  if (window !== window.top) return;
  const desc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'srcdoc');
  Object.defineProperty(HTMLIFrameElement.prototype, 'srcdoc', {
    configurable: true, enumerable: desc.enumerable,
    get() { return desc.get.call(this); },
    set(value) { desc.set.call(this, String(value).replace('<script>', '<script>' + ${JSON.stringify(frameScript)} + '<\\/script><script>')); },
  });
})();`;
/* Kernel frame: message listeners never see the first `limit` init messages. */
const dropInits = limit => inKernelFrame(`(() => {
  let dropped = 0;
  const add = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (type, listener, options) {
    if (this === window && type === 'message' && typeof listener === 'function') {
      const wrapped = function (event) {
        if (event && event.data && event.data.type === 'webnoder-runtime' && dropped < ${limit}) { dropped++; return; }
        return listener.call(this, event);
      };
      return add.call(this, type, wrapped, options);
    }
    return add.call(this, type, listener, options);
  };
})();`);
const DROP_FIRST_INIT = dropInits(1);
const DROP_ALL_INITS = dropInits('Infinity');

/* Kernel frame: the first runtime worker of process 1 runs a copy of the
 * runtime that loops forever right after its third evaluation checkpoint. */
const STALL_FIRST_RUNTIME = inKernelFrame(`(() => {
  const NativeBlob = Blob, NativeWorker = Worker; let runtimeParts = null, stalled = false;
  window.Blob = function Blob(parts, options) {
    if (Array.isArray(parts) && parts.some(part => typeof part === 'string' && part.includes("phase: 'evaluated'"))) runtimeParts = parts;
    return new NativeBlob(parts, options);
  };
  window.Blob.prototype = NativeBlob.prototype;
  window.Worker = function Worker(url, options) {
    if (!stalled && runtimeParts && options && options.name === 'WebNoder process 1') {
      stalled = true;
      const marker = "phase: 'eval-3' }); } catch {}";
      const parts = runtimeParts.map(part => typeof part === 'string' ? part.replace(marker, marker + ' for (;;) {}') : part);
      return new NativeWorker(URL.createObjectURL(new NativeBlob(parts, { type: 'text/javascript' })), options);
    }
    return new NativeWorker(url, options);
  };
  window.Worker.prototype = NativeWorker.prototype;
})();`);
/* Kernel frame: the first child process's init message is never delivered. */
const DROP_FIRST_CHILD_INIT = inKernelFrame(`(() => {
  const post = Worker.prototype.postMessage; let dropped = false;
  Worker.prototype.postMessage = function (message) {
    if (!dropped && message && message.type === 'init' && message.kernel && message.kernel.pid !== 1) { dropped = true; return; }
    return post.apply(this, arguments);
  };
})();`);
const CHILD_STDIN_COMMAND = 'node -e "const c = require(\'child_process\').spawn(\'node\', [\'-e\', \'process.stdin.pipe(process.stdout)\']); c.stdout.on(\'data\', d => process.stdout.write(d)); c.stdin.end(\'replayed\')"';

/* Runs in the host page: its message listeners never see the first hello. */
const DROP_FIRST_HELLO = `(() => {
  if (window !== window.top) return;
  let dropped = false;
  const add = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (type, listener, options) {
    if (this === window && type === 'message' && typeof listener === 'function') {
      const wrapped = function (event) {
        if (event && event.data && event.data.type === 'webnoder-kernel-hello' && event.data.attempt === 1) { dropped = true; return; }
        return listener.call(this, event);
      };
      return add.call(this, type, wrapped, options);
    }
    return add.call(this, type, listener, options);
  };
})();`;

/* Runs in the host page: a DecompressionStream whose output never ends. */
const STALL_GUNZIP = `(() => {
  if (window !== window.top) return;
  window.DecompressionStream = class { constructor() { const ts = new TransformStream({ transform() {}, flush() { return new Promise(() => {}); } }); this.readable = ts.readable; this.writable = ts.writable; } };
})();`;

(async () => {
  const engine = browserName();
  const bundle = fs.readFileSync(path.resolve(__dirname, '../../o/embed/webnoder-kernel.js'));
  const server = http.createServer((req, res) => {
    if (req.url.endsWith('/kernel.js')) { res.setHeader('content-type', 'text/javascript'); res.end(bundle); }
    else { res.setHeader('content-type', 'text/html; charset=utf-8'); res.end('<!doctype html><script src="/kernel.js"></script>'); }
  });
  await new Promise(resolve => server.listen(0, '0.0.0.0', resolve));
  const url = 'http://127.0.0.1:' + server.address().port + '/';
  let browser;
  const boot = async (script, { bootTimeoutMs = 60000, run = true, command = 'node -e "console.log(6 * 7)"' } = {}) => {
    const context = await browser.newContext();
    try {
      if (script) await context.addInitScript(script);
      const page = await context.newPage();
      await page.goto(url);
      return await page.evaluate(async ({ bootTimeoutMs, run, command }) => {
        const kernel = WebNoderKernel.create({ bootTimeoutMs });
        const started = performance.now();
        try {
          await kernel.whenReady();
          const result = run ? await kernel.run(command, { timeoutMs: 60000 }) : null;
          const phases = kernel.diagnostics().bootPhases.map(step => step.phase);
          kernel.destroy();
          return { ok: true, ms: Math.round(performance.now() - started), phases, stdout: result && result.stdout.trim() };
        } catch (error) {
          return { ok: false, ms: Math.round(performance.now() - started), code: error.code, message: error.message, phases: (error.bootPhases || []).map(step => step.phase) };
        }
      }, { bootTimeoutMs, run, command });
    } finally { await context.close().catch(() => {}); }
  };
  try {
    browser = await launchBrowser();

    const normal = await boot(null);
    assert.ok(normal.ok, 'normal boot: ' + JSON.stringify(normal));
    assert.equal(normal.stdout, '42');
    for (const phase of ['frame-created', 'kernel-hello', 'kernel-connected', 'assets-decompressed', 'init-sent', 'runtime-worker-created', 'runtime-init-received', 'ready']) {
      assert.ok(normal.phases.includes(phase), 'normal boot reports phase ' + phase + ': ' + normal.phases.join(', '));
    }
    assert.ok(!normal.phases.includes('init-resent'), 'a normal boot sends one init: ' + normal.phases.join(', '));
    console.log('PASS: normal boot reports its steps (' + normal.ms + ' ms): ' + normal.phases.join(' > '));

    const lostInit = await boot(DROP_FIRST_INIT);
    assert.ok(lostInit.ok, 'boot after a lost init: ' + JSON.stringify(lostInit));
    assert.equal(lostInit.stdout, '42');
    assert.ok(lostInit.phases.includes('init-resent'), 'the init was re-sent: ' + lostInit.phases.join(', '));
    console.log('PASS: a lost init is re-sent on a new channel and the kernel boots (' + lostInit.ms + ' ms)');

    const lostHello = await boot(DROP_FIRST_HELLO);
    assert.ok(lostHello.ok, 'boot after a lost hello: ' + JSON.stringify(lostHello));
    assert.equal(lostHello.stdout, '42');
    console.log('PASS: a lost hello is repeated by the kernel and the kernel boots (' + lostHello.ms + ' ms)');

    const stalled = await boot(STALL_GUNZIP);
    assert.ok(stalled.ok, 'boot with a stalled DecompressionStream: ' + JSON.stringify(stalled));
    assert.equal(stalled.stdout, '42');
    assert.ok(stalled.phases.includes('gunzip-stream-timeout'), 'the stalled stream was abandoned: ' + stalled.phases.join(', '));
    console.log('PASS: a DecompressionStream that never settles falls back to pako and the kernel boots (' + stalled.ms + ' ms)');

    const timeout = await boot(DROP_ALL_INITS, { bootTimeoutMs: 8000, run: false });
    assert.equal(timeout.ok, false, 'boot must fail when no init ever arrives');
    assert.equal(timeout.code, 'ERR_KERNEL_BOOT_TIMEOUT');
    assert.match(timeout.message, /Last boot step reached: init-resent at \d+ ms/);
    assert.ok(timeout.phases.includes('frame-created') && timeout.phases.includes('kernel-hello'), 'error.bootPhases: ' + timeout.phases.join(', '));
    console.log('PASS: a boot that never connects fails with ERR_KERNEL_BOOT_TIMEOUT naming the last step (' + timeout.ms + ' ms)');

    const stalledRuntime = await boot(STALL_FIRST_RUNTIME);
    assert.ok(stalledRuntime.ok, 'boot after a stalled runtime worker: ' + JSON.stringify(stalledRuntime));
    assert.equal(stalledRuntime.stdout, '42');
    assert.ok(stalledRuntime.phases.includes('runtime-restarted@eval-3'), 'the watchdog replaced the stalled worker: ' + stalledRuntime.phases.join(', '));
    console.log('PASS: a runtime worker that stops while it evaluates is replaced and the kernel boots (' + stalledRuntime.ms + ' ms)');

    const lostChildInit = await boot(DROP_FIRST_CHILD_INIT, { command: CHILD_STDIN_COMMAND });
    assert.ok(lostChildInit.ok, 'child after a lost init: ' + JSON.stringify(lostChildInit));
    assert.equal(lostChildInit.stdout, 'replayed', 'the restarted child received the stdin written while it started');
    console.log('PASS: a child whose init is lost is restarted and receives the input written meanwhile (' + lostChildInit.ms + ' ms)');
    console.log('[boot-handshake] ' + engine + ' ' + browser.version() + ': all cases passed');
  } finally {
    await browser?.close().catch(() => {});
    server.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
