/* Quick diagnostic: is crypto.subtle available inside the runtime worker? */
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

  const diag = await page.evaluate(async () => {
    await window.__k.setFiles({
      '/project/diag.js': `const c = globalThis.crypto; console.log(JSON.stringify({coi: typeof crossOriginIsolated!=='undefined'?crossOriginIsolated:null, ctor: c&&c.constructor&&c.constructor.name, keys: c?Object.getOwnPropertyNames(c).slice(0,20):null, subtle: typeof (c&&c.subtle), genKey: typeof (c&&c.subtle&&c.subtle.generateKey), grv: typeof (c&&c.getRandomValues), reqSubtle: typeof (require('crypto').subtle), reqGenKey: typeof (require('crypto').subtle&&require('crypto').subtle.generateKey)}));`,
    });
    const r = await window.__k.run('node /project/diag.js', { timeoutMs: 10000 });
    return { stdout: r.stdout, stderr: r.stderr, code: r.code };
  });
  console.log('diagnostic:', JSON.stringify(diag));

  await browser.close();
  server.close();
}

main().catch(e => { console.error(e); process.exit(1); });
