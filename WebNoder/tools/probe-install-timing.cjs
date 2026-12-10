/* Quick probe: install just `next` and time each phase to find the bottleneck. */
const fs = require('fs');
const http = require('http');
const path = require('path');

const root = path.resolve(__dirname, '..');
const embedPath = path.join(root, 'o', 'embed', 'webnoder-kernel.js');

const testPage = `<!doctype html><meta charset="utf-8"><script src="/webnoder-kernel.js"></script><script>
window.__bootKernel = async () => {
  const k = WebNoderKernel.create({ autostart: false });
  await k.start();
  await k.whenReady();
  window.__k = k;
  return { coi: window.crossOriginIsolated };
};
</script>`;

function startServer() {
  return new Promise(resolve => {
    const embedBundle = fs.readFileSync(embedPath);
    const server = http.createServer((req, res) => {
      const headers = { 'cache-control': 'no-store', 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp', 'cross-origin-resource-policy': 'same-origin', 'permissions-policy': 'cross-origin-isolated=*' };
      if (req.url === '/webnoder-kernel.js') { res.writeHead(200, { ...headers, 'content-type': 'text/javascript; charset=utf-8' }); res.end(embedBundle); }
      else { res.writeHead(200, { ...headers, 'content-type': 'text/html; charset=utf-8' }); res.end(testPage); }
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

async function main() {
  const { chromium } = require('playwright-core');
  const chromiumPath = process.env.WEBNODER_CHROMIUM || '/tmp/chromium-bin/chromium';
  const server = await startServer();
  const port = server.address().port;

  const browser = await chromium.launch({
    executablePath: chromiumPath, headless: true,
    args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--js-flags=--max-old-space-size=8192'],
  });
  const page = await (await browser.newContext({ bypassCSP: false })).newPage();

  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  const boot = await page.evaluate(() => window.__bootKernel());
  console.log('boot:', JSON.stringify(boot));

  // Diagnostic: is crypto.subtle available inside the runtime?
  const diag = await page.evaluate(async () => {
    const r = await window.__k.run('node -e "console.log(JSON.stringify({coi:crossOriginIsolated, cryptoType:typeof crypto, subtleType:typeof crypto?.subtle, genKey:typeof crypto?.subtle?.generateKey}))"', { timeoutMs: 10000 });
    return r.stdout;
  });
  console.log('diagnostic:', diag);

  // Set up a minimal project with just `next`
  await page.evaluate(async () => {
    await window.__k.setFiles({
      '/project/package.json': JSON.stringify({ name: 'test', version: '1.0.0', dependencies: { next: '16.4.3' } }),
    });
  });

  // Time the install
  console.log('\n=== Timing npm install (just next) ===');
  const t0 = Date.now();
  const result = await page.evaluate(async () => {
    try {
      const r = await window.__k.run('npm install', { timeoutMs: 7200000 });
      return JSON.stringify({ code: r.code, stdout: r.stdout.slice(-500), stderr: r.stderr.slice(-500) });
    } catch (e) { return JSON.stringify({ error: e.message }); }
  });
  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`Install took ${elapsed}s`);
  console.log('Result:', result);

  // Count VFS files
  const fileCount = await page.evaluate(async () => {
    const r = await window.__k.run('find /project/node_modules -type f 2>/dev/null | wc -l', { timeoutMs: 5000 });
    return r.stdout;
  });
  console.log('VFS files:', fileCount);

  await browser.close();
  server.close();
}

main().catch(e => { console.error(e); process.exit(1); });
