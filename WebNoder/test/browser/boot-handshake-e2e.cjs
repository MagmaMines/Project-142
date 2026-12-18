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
 *                ERR_KERNEL_BOOT_TIMEOUT naming the last step reached.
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
  const boot = async (script, { bootTimeoutMs = 60000, run = true } = {}) => {
    const context = await browser.newContext();
    try {
      if (script) await context.addInitScript(script);
      const page = await context.newPage();
      await page.goto(url);
      return await page.evaluate(async ({ bootTimeoutMs, run }) => {
        const kernel = WebNoderKernel.create({ bootTimeoutMs });
        const started = performance.now();
        try {
          await kernel.whenReady();
          const result = run ? await kernel.run('node -e "console.log(6 * 7)"', { timeoutMs: 60000 }) : null;
          const phases = kernel.diagnostics().bootPhases.map(step => step.phase);
          kernel.destroy();
          return { ok: true, ms: Math.round(performance.now() - started), phases, stdout: result && result.stdout.trim() };
        } catch (error) {
          return { ok: false, ms: Math.round(performance.now() - started), code: error.code, message: error.message, phases: (error.bootPhases || []).map(step => step.phase) };
        }
      }, { bootTimeoutMs, run });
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
    console.log('[boot-handshake] ' + engine + ' ' + browser.version() + ': all cases passed');
  } finally {
    await browser?.close().catch(() => {});
    server.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
