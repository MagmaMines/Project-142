/* Synchronous child processes in a real browser, on a COOP+COEP page:
 * execSync, spawnSync with stdin input, execFileSync failure status/stderr, and
 * a file a sync child writes being visible to the parent right after it returns.
 *
 * Chromium and Firefox run this through the kernel's shared memory. WebKit's
 * kernel frame is not cross-origin isolated (it cannot carry a SAB), so the same
 * calls go through the sync relay worker; `runtime doctor --json` reports which
 * path is live and this test asserts the expected one per engine.
 *
 * node test/browser/sync-process-e2e.cjs
 * WEBNODER_BROWSER=chromium|firefox|webkit; WEBNODER_EMULATE_NONISOLATED_FRAME=1
 * reproduces the WebKit frame rule in Chromium (relay path).
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { launchBrowser, browserName } = require('./helpers/launch.cjs');
const timeout = Number(process.env.SYNC_PROCESS_E2E_TIMEOUT_MS || 120000);

const SCRIPT = String.raw`
const cp = require('child_process');
const fs = require('fs');
const t0 = Date.now();
const product = cp.execSync('node -e "process.stdout.write(String(6 * 7))"').toString();
const upper = cp.spawnSync('node', ['-e', 'let s = ""; process.stdin.on("data", d => s += d).on("end", () => process.stdout.write(s.toUpperCase()))'], { input: 'relay ok' });
let failure = null;
try { cp.execFileSync('node', ['-e', 'process.stderr.write("bad"); process.exit(3)'], { stdio: 'pipe' }); }
catch (error) { failure = { status: error.status, stderr: String(error.stderr) }; }
cp.execSync('node -e "require(\'fs\').writeFileSync(\'/project/from-child.txt\', \'written by a sync child\')"');
const fromChild = fs.readFileSync('/project/from-child.txt', 'utf8');
console.log('SYNC-RESULT ' + JSON.stringify({ product, upper: { status: upper.status, stdout: String(upper.stdout) }, failure, fromChild, ms: Date.now() - t0 }));
`;

(async () => {
  const engine = browserName();
  const emulated = process.env.WEBNODER_EMULATE_NONISOLATED_FRAME === '1';
  const expectedMode = engine === 'webkit' || emulated ? 'relay' : 'kernel-shared-memory';
  const bundle = fs.readFileSync(path.resolve(__dirname, '../../o/embed/webnoder-kernel.js'));
  const server = http.createServer((req, res) => {
    if (!req.url.startsWith('/plain')) {
      res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
      res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
    }
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    if (req.url.endsWith('/kernel.js')) { res.setHeader('content-type', 'text/javascript'); res.end(bundle); }
    else { res.setHeader('content-type', 'text/html; charset=utf-8'); res.end('<!doctype html><script src="/kernel.js"></script>'); }
  });
  await new Promise(resolve => server.listen(0, '0.0.0.0', resolve));
  let browser;
  let page;
  try {
    browser = await launchBrowser();
    page = await browser.newPage();
    await page.goto('http://127.0.0.1:' + server.address().port);
    const result = await page.evaluate(async ({ timeout, script }) => {
      const kernel = window.kernel = WebNoderKernel.create({ storageNamespace: 'sync-process-e2e' });
      await kernel.whenReady();
      const doctor = await kernel.run('runtime doctor --json', { timeoutMs: timeout });
      await kernel.setFiles({ 'sync.cjs': script });
      const run = await kernel.run('node sync.cjs', { timeoutMs: timeout });
      return { pageIsolated: self.crossOriginIsolated === true, doctor, run };
    }, { timeout, script: SCRIPT });
    assert.ok(result.pageIsolated, 'the test page must be cross-origin isolated');
    assert.equal(result.doctor.code, 0, 'runtime doctor failed: ' + result.doctor.stderr);
    const support = JSON.parse(result.doctor.stdout.slice(result.doctor.stdout.indexOf('{')));
    console.log('[sync-process] ' + engine + (emulated ? ' (emulated non-isolated frame)' : '') + ': syncChildProcess=' + support.syncChildProcess + ', sharedMemory=' + support.sharedMemory);
    assert.equal(support.syncChildProcess, expectedMode, 'sync child process path on ' + engine);
    assert.equal(result.run.code, 0, 'node sync.cjs failed:\n' + result.run.stdout + result.run.stderr);
    const line = result.run.stdout.split('\n').find(l => l.startsWith('SYNC-RESULT '));
    assert.ok(line, 'no SYNC-RESULT line in:\n' + result.run.stdout + result.run.stderr);
    const out = JSON.parse(line.slice('SYNC-RESULT '.length));
    assert.equal(out.product, '42', 'execSync stdout');
    assert.deepEqual(out.upper, { status: 0, stdout: 'RELAY OK' }, 'spawnSync with input');
    assert.deepEqual(out.failure, { status: 3, stderr: 'bad' }, 'execFileSync failure status and stderr');
    assert.equal(out.fromChild, 'written by a sync child', 'file written by a sync child is visible to the parent');
    console.log('PASS: execSync, spawnSync+input, execFileSync failure and child file writes via ' + support.syncChildProcess + ' (' + out.ms + ' ms)');

    /* Without COOP/COEP there is no shared memory anywhere: the doctor says so
     * and execSync fails fast with ERR_NOT_SUPPORTED instead of hanging. */
    await page.evaluate(() => window.kernel && window.kernel.destroy()).catch(() => {});
    await page.goto('http://127.0.0.1:' + server.address().port + '/plain/');
    const plain = await page.evaluate(async ({ timeout }) => {
      const kernel = window.kernel = WebNoderKernel.create({ storageNamespace: 'sync-process-e2e-plain' });
      await kernel.whenReady();
      const doctor = await kernel.run('runtime doctor --json', { timeoutMs: timeout });
      await kernel.setFiles({ 'plain.cjs': "try { require('child_process').execSync('node -e 1'); console.log('PLAIN unexpected success'); } catch (e) { console.log('PLAIN ' + e.code); }" });
      const t0 = Date.now();
      const run = await kernel.run('node plain.cjs', { timeoutMs: timeout });
      return { pageIsolated: self.crossOriginIsolated === true, doctor, run, ms: Date.now() - t0 };
    }, { timeout });
    assert.equal(plain.pageIsolated, false);
    assert.equal(JSON.parse(plain.doctor.stdout.slice(plain.doctor.stdout.indexOf('{'))).syncChildProcess, 'unavailable');
    assert.match(plain.run.stdout, /PLAIN ERR_NOT_SUPPORTED/);
    assert.ok(plain.ms < 15000, 'execSync must fail fast without isolation (' + plain.ms + ' ms)');
    console.log('PASS: without COOP/COEP, sync child processes report unavailable and fail fast with ERR_NOT_SUPPORTED (' + plain.ms + ' ms)');
  } finally {
    if (page) await page.evaluate(() => window.kernel && window.kernel.destroy()).catch(() => {});
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
