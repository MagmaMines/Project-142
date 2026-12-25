/* Real Next.js production build inside the browser runtime, not native Node.
 * Seeds the shipped next-app-native (or NEXT_E2E_TEMPLATE) template and runs
 * `npm install`, `npm run build` (next build --webpack: SWC through the WASM
 * twin, webpack persistent cache through graceful-fs streams, page data
 * collected by a forked jest-worker child process) and `npm start`.
 *
 * node test/browser/next-build-e2e.cjs
 * Optional WEBNODER_CHROMIUM=/path/to/chromium, NEXT_E2E_TIMEOUT_MS=900000,
 * NEXT_E2E_TEMPLATE=next-pages-native, NEXT_E2E_STREAM=1 (stream kernel output),
 * NEXT_E2E_HEAP=1 (per-target JS heap via CDP), NEXT_E2E_WORKER_THREADS=1,
 * NEXT_E2E_REBUILD=1 (stop the server, run `next build` again over the existing
 * .next/ and webpack pack cache, and serve the new build).
 * A production webpack build peaks around 3.5 GB of renderer memory; on hosts
 * with less RAM the OS kills the renderer ("Target crashed").
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const vm = require('node:vm');
const { launchBrowser } = require('./helpers/launch.cjs');
const timeout = Number(process.env.NEXT_E2E_TIMEOUT_MS || 900000);
const rebuild = !!process.env.NEXT_E2E_REBUILD;
const templateId = process.env.NEXT_E2E_TEMPLATE || 'next-app-native';

/* The template definitions live in the standalone page; evaluate that one
 * IIFE so the test always exercises exactly what users get. */
function loadTemplates() {
  const page = fs.readFileSync(path.resolve(__dirname, '../../webnoder-standalone.html'), 'utf8');
  const name = 'WebNoderNativeTemplates';
  const start = page.indexOf('const ' + name + ' = (() => {');
  assert.ok(start >= 0, name + ' not found in webnoder-standalone.html');
  const end = page.indexOf('})();', start);
  const sandbox = { console, JSON, Object, Array, String, Number, Boolean, Math, RegExp, Error, Date, Set, Map, Promise, Symbol, Reflect, encodeURIComponent, decodeURIComponent };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(page.slice(start, end + 5) + '\nglobalThis.' + name + ' = ' + name + ';', sandbox);
  return sandbox[name];
}

(async () => {
  const templates = loadTemplates();
  const project = templates.create(templateId);
  const files = {};
  for (const [file, entry] of Object.entries(project.files)) {
    if (file.startsWith('/.webnoder') || !entry || entry.d) continue;
    files[file.replace(/^\/project\//, '')] = typeof entry.c === 'string' ? entry.c : Buffer.from(entry.c).toString('utf8');
  }
  /* The Pages Router template ships no API route; seed one so both routers
   * prove server-rendered API handlers after `next start`. */
  if (files['pages/index.js'] && !files['pages/api/info.js']) files['pages/api/info.js'] = "export default function handler(req, res) { res.status(200).json({ ok: true, router: 'pages', method: req.method }); }\n";
  /* NEXT_E2E_WORKER_THREADS=1 runs Next's build workers as worker_threads. */
  if (process.env.NEXT_E2E_WORKER_THREADS && files['next.config.mjs']) files['next.config.mjs'] = files['next.config.mjs'].replace('experimental:{', 'experimental:{workerThreads:true,');
  const port = 3300;
  const bundle = fs.readFileSync(path.resolve(__dirname, '../../o/embed/webnoder-kernel.js'));
  const server = http.createServer((req, res) => {
    /* Cross-origin isolated, exactly as the shipped adapters serve it: real
     * kernel threads, SharedArrayBuffer and per-isolate memory attribution. */
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    if (req.url === '/kernel.js') { res.setHeader('content-type', 'text/javascript'); res.end(bundle); }
    else { res.setHeader('content-type', 'text/html; charset=utf-8'); res.end('<!doctype html><script src="/kernel.js"></script>'); }
  });
  await new Promise(resolve => server.listen(0, '0.0.0.0', resolve));
  const began = Date.now();
  const log = text => console.log('[next-browser]', text);
  let browser;
  let page;
  try {
    browser = await launchBrowser();
    page = await browser.newPage();
    page.setDefaultTimeout(timeout);
    page.on('pageerror', error => console.error('[next pageerror]', error.message));
    await page.exposeFunction('devLog', log);
    await page.goto('http://127.0.0.1:' + server.address().port);
    if (process.env.NEXT_E2E_STREAM) await page.evaluate(() => { window.streamOutput = true; });
    /* NEXT_E2E_HEAP=1: log the JS heap of every page/worker target (CDP) every 5 s. */
    if (process.env.NEXT_E2E_HEAP) {
      const cdp = await browser.newBrowserCDPSession();
      const pending = new Map(); let seq = 0;
      cdp.on('Target.receivedMessageFromTarget', ({ message }) => { const m = JSON.parse(message); const r = pending.get(m.id); if (r) { pending.delete(m.id); r(m.result); } });
      const sessions = new Map();
      const heapTimer = setInterval(async () => {
        try {
          const { targetInfos } = await cdp.send('Target.getTargets');
          const rows = [];
          for (const t of targetInfos) {
            if (!/worker|page|iframe/.test(t.type)) continue;
            let sid = sessions.get(t.targetId);
            if (!sid) { sid = (await cdp.send('Target.attachToTarget', { targetId: t.targetId, flatten: false })).sessionId; sessions.set(t.targetId, sid); }
            const id = ++seq;
            const result = await Promise.race([new Promise(r => { pending.set(id, r); cdp.send('Target.sendMessageToTarget', { sessionId: sid, message: JSON.stringify({ id, method: 'Runtime.getHeapUsage' }) }).catch(() => r(null)); }), new Promise(r => setTimeout(() => r(null), 2000))]);
            rows.push(t.type[0] + ':' + (t.url.split('/').pop() || t.title).slice(0, 18) + '=' + (result ? Math.round(result.usedSize / 1048576) : '?'));
          }
          console.log('[heap MiB]', rows.join(' '));
        } catch (e) { console.log('[heap] ' + e.message); }
      }, 5000);
      heapTimer.unref();
    }
    const result = await page.evaluate(async ({ timeout, files, port, rebuild }) => {
      window.terminal = '';
      const kernel = window.kernel = WebNoderKernel.create({ storageNamespace: 'next-build-e2e', limits: { bytes: 1024 ** 3, perFile: 64 * 1024 ** 2, entries: 80000 } });
      const stream = !!window.streamOutput;
      kernel.on('stdout', e => { window.terminal += e.data; if (stream) devLog('out ' + String(e.data).replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '').slice(0, 400)); });
      kernel.on('stderr', e => { window.terminal += e.data; if (stream) devLog('err ' + String(e.data).replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '').slice(0, 400)); });
      await kernel.whenReady();
      await kernel.setFiles(files);
      await devLog('Installing the template with the runtime npm installer');
      const installed = await kernel.run('npm install', { timeoutMs: timeout });
      if (installed.code) throw new Error('npm install failed: ' + installed.stderr.slice(-2000));
      await devLog('Running npm run build');
      const built = await kernel.run('npm run build', { timeoutMs: timeout });
      const buildOut = (built.stdout + built.stderr).replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '');
      if (built.code) throw new Error('npm run build exited ' + built.code + ':\n' + buildOut.slice(-4000));
      const counted = await kernel.run('find /project/.next -type f | wc -l', { timeoutMs: 60000 });
      const buildId = await kernel.run('cat /project/.next/BUILD_ID', { timeoutMs: 60000 });
      await devLog('Build finished; starting next start');
      const waitListening = async () => {
        const deadline = Date.now() + 300000;
        for (;;) {
          if (window.startFailure) throw new Error(window.startFailure);
          try { await kernel.waitForServer(port, { timeoutMs: 5000 }); return; } catch (error) { if (Date.now() > deadline) throw new Error('next start did not listen: ' + error.message); }
        }
      };
      window.startFailure = null;
      let second = null;
      if (rebuild) {
        /* Background job so it can be stopped like a terminal Ctrl-C/kill. */
        const started = await kernel.run('npm start &', { timeoutMs: 60000 });
        if (started.code) throw new Error('npm start & exited ' + started.code + ': ' + started.stderr.slice(-2000));
        await waitListening();
        const firstHome = await kernel.http('http://localhost:' + port + '/');
        if (firstHome.status !== 200) throw new Error('first next start GET / returned ' + firstHome.status);
        await devLog('Stopping the first server');
        await kernel.kill(0, 'SIGKILL', { all: true });
        for (const stopBy = Date.now() + 60000; ;) {
          /* kernel.http resolves 502 when nothing listens (it does not reject). */
          let up = true;
          try { up = (await kernel.http('http://localhost:' + port + '/')).status !== 502; } catch { up = false; }
          if (!up) break;
          if (Date.now() > stopBy) throw new Error('port ' + port + ' still served after kill');
          await new Promise(r => setTimeout(r, 500));
        }
        await devLog('Running npm run build again over the existing .next/ and pack cache');
        const rebuilt = await kernel.run('npm run build', { timeoutMs: timeout });
        const rebuildOut = (rebuilt.stdout + rebuilt.stderr).replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '');
        if (rebuilt.code) throw new Error('second npm run build exited ' + rebuilt.code + ':\n' + rebuildOut.slice(-4000));
        const secondId = await kernel.run('cat /project/.next/BUILD_ID', { timeoutMs: 60000 });
        const packs = await kernel.run('find /project/.next/cache/webpack -name "*.pack*" | wc -l', { timeoutMs: 60000 });
        second = { out: rebuildOut.slice(-3000), buildId: String(secondId.stdout).trim(), cacheWarnings: (rebuildOut.match(/Caching failed[^\n]*/g) || []).slice(0, 3), packs: Number(String(packs.stdout).trim()) };
      }
      kernel.run('npm start', { timeoutMs: timeout }).then(r => { if (r.code) window.startFailure = 'npm start exited ' + r.code + ': ' + r.stderr.slice(-2000); }, e => { window.startFailure = e.message; });
      await waitListening();
      const home = await kernel.http('http://localhost:' + port + '/');
      const info = await kernel.http('http://localhost:' + port + '/api/info');
      return { second, buildOut: buildOut.slice(-3000), files: Number(String(counted.stdout).trim()), buildId: String(buildId.stdout).trim(), buildIdCode: buildId.code, home: { status: home.status, body: String(home.body).slice(0, 4000) }, info: { status: info.status, body: String(info.body).slice(0, 500) } };
    }, { timeout, files, port, rebuild });
    log('build output tail:\n' + result.buildOut);
    assert.equal(result.buildIdCode, 0, '.next/BUILD_ID must exist after next build');
    assert.match(result.buildId, /^[\w-]{6,}$/, 'BUILD_ID must be a build id');
    assert.ok(result.files >= 50, '.next must contain the production build (got ' + result.files + ' files)');
    assert.equal(result.home.status, 200, 'GET / after next start: ' + result.home.body.slice(0, 800));
    assert.match(result.home.body, /<html/i);
    if (rebuild) {
      log('rebuild output tail:\n' + result.second.out);
      assert.match(result.second.buildId, /^[\w-]{6,}$/, 'BUILD_ID must exist after the second next build');
      assert.notEqual(result.second.buildId, result.buildId, 'the second next build must write a new BUILD_ID');
      assert.deepEqual(result.second.cacheWarnings, [], 'webpack pack cache must persist on a rebuild');
      assert.ok(result.second.packs > 0, 'webpack pack cache files must exist');
    }
    assert.equal(result.info.status, 200, 'GET /api/info after next start: ' + result.info.body);
    log('PASS: ' + templateId + ' next build (BUILD_ID ' + result.buildId + ', ' + result.files + ' files)' + (rebuild ? ', rebuild (BUILD_ID ' + result.second.buildId + ', ' + result.second.packs + ' pack files)' : '') + ' and next start served / and /api/info (' + Math.round((Date.now() - began) / 1000) + 's)');
  } finally {
    if (page) {
      const tail = await page.evaluate(() => window.terminal && window.terminal.slice(-3500)).catch(() => 'browser unavailable');
      if (tail) log('runtime terminal tail:\n' + tail.replace(/\u001b\[[0-9;?]*[A-Za-z]/g, ''));
      await page.evaluate(() => window.kernel && window.kernel.destroy()).catch(() => {});
    }
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
