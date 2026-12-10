/* E2E: boot the embed kernel in Chromium, install Next.js, build, run.
 * Uses the same pattern as test/browser/worker-threads-e2e.cjs. */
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
  return { coi: window.crossOriginIsolated, sab: typeof SharedArrayBuffer };
};
</script>`;

function startServer() {
  return new Promise(resolve => {
    const embedBundle = fs.readFileSync(embedPath);
    const server = http.createServer((req, res) => {
      const headers = {
        'cache-control': 'no-store',
        'cross-origin-opener-policy': 'same-origin',
        'cross-origin-embedder-policy': 'require-corp',
        'cross-origin-resource-policy': 'same-origin',
        'permissions-policy': 'cross-origin-isolated=*',
      };
      if (req.url === '/webnoder-kernel.js') {
        res.writeHead(200, { ...headers, 'content-type': 'text/javascript; charset=utf-8' });
        res.end(embedBundle);
      } else {
        res.writeHead(200, { ...headers, 'content-type': 'text/html; charset=utf-8' });
        res.end(testPage);
      }
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

async function main() {
  const { chromium } = require('playwright-core');
  const chromiumPath = process.env.WEBNODER_CHROMIUM || '/tmp/chromium-bin/chromium';
  const server = await startServer();
  const port = server.address().port;
  console.log('server on port', port);

  const browser = await chromium.launch({
    executablePath: chromiumPath,
    headless: true,
    args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--js-flags=--max-old-space-size=8192'],
  });
  const ctx = await browser.newContext({ bypassCSP: false });
  const page = await ctx.newPage();

  const errors = [];
  page.on('pageerror', err => errors.push('pageerror: ' + err.message.slice(0, 300)));
  page.on('console', msg => { if (msg.type() === 'error') errors.push('console: ' + msg.text().slice(0, 300)); });

  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  const boot = await page.evaluate(() => window.__bootKernel());
  console.log('boot:', JSON.stringify(boot));
  if (!boot.coi) { console.error('COI did not activate'); process.exit(1); }

  // Create next-app-native template files
  console.log('\n=== Setting up next-app-native ===');
  await page.evaluate(async () => {
    await window.__k.setFiles({
      '/project/package.json': JSON.stringify({
        name: 'next-app-native',
        scripts: { dev: 'next dev --webpack', build: 'next build --webpack', start: 'next start' },
        dependencies: { next: '16.4.3', react: '19.2.4', 'react-dom': '19.2.4', '@next/swc-wasm-nodejs': '16.4.3' },
      }),
      '/project/next.config.js': 'module.exports = {};',
      '/project/app/page.js': `export default function Page() { return <div>Hello Next</div>; }`,
      '/project/app/layout.js': `export default function RootLayout({ children }) { return <html><body>{children}</body></html>; }`,
    });
  });
  console.log('template files set');

  // npm install
  console.log('\n=== npm install ===');
  const installResult = await page.evaluate(async () => {
    try {
      const r = await window.__k.run('npm install', { timeoutMs: 7200000 });
      return JSON.stringify({ code: r.code, stdout: r.stdout ? r.stdout.slice(-800) : '', stderr: r.stderr ? r.stderr.slice(-800) : '' });
    } catch (e) { return JSON.stringify({ error: e.message }); }
  });
  console.log('Install:', installResult);
  const installParsed = JSON.parse(installResult);
  if (installParsed.error) { console.error('INSTALL ERROR:', installParsed.error); }
  else if (installParsed.code !== 0) { console.error('INSTALL FAILED code', installParsed.code); console.error(installParsed.stderr); }
  else { console.log('INSTALL: PASS'); }

  // npm run build
  console.log('\n=== npm run build ===');
  const buildResult = await page.evaluate(async () => {
    try {
      const r = await window.__k.run('npm run build', { timeoutMs: 1800000 });
      return JSON.stringify({ code: r.code, stdout: r.stdout ? r.stdout.slice(-2000) : '', stderr: r.stderr ? r.stderr.slice(-2000) : '' });
    } catch (e) { return JSON.stringify({ error: e.message }); }
  });
  console.log('Build:', buildResult);
  const buildParsed = JSON.parse(buildResult);

  if (buildParsed.code === 0) {
    console.log('BUILD: PASS');

    // Check BUILD_ID
    console.log('\n=== Checking BUILD_ID ===');
    const bidResult = await page.evaluate(async () => {
      const r = await window.__k.run('cat .next/BUILD_ID', { timeoutMs: 5000 });
      return JSON.stringify({ code: r.code, stdout: r.stdout, stderr: r.stderr });
    });
    console.log('BUILD_ID:', bidResult);
    const bidParsed = JSON.parse(bidResult);
    if (bidParsed.code === 0 && bidParsed.stdout.trim().length > 0) {
      console.log('BUILD_ID: PASS —', bidParsed.stdout.trim());
    } else {
      console.error('BUILD_ID: FAIL');
    }

    // npm start
    console.log('\n=== npm start ===');
    const startResult = await page.evaluate(async () => {
      try {
        const r = await window.__k.run('npm start', { timeoutMs: 20000 });
        return JSON.stringify({ code: r.code, stdout: r.stdout ? r.stdout.slice(-800) : '', stderr: r.stderr ? r.stderr.slice(-800) : '' });
      } catch (e) { return JSON.stringify({ error: e.message }); }
    });
    console.log('Start:', startResult);
    const startParsed = JSON.parse(startResult);
    if (startParsed.error) { console.error('START ERROR:', startParsed.error); }
    else if (startParsed.code === 0 || (startParsed.stdout || '').includes('Ready') || (startParsed.stdout || '').includes('started') || (startParsed.stdout || '').includes('Local:')) {
      console.log('npm start: PASS');
    } else {
      console.error('npm start: FAIL — code', startParsed.code);
      console.error(startParsed.stderr);
    }
  } else {
    console.error('BUILD FAILED code', buildParsed.code);
    console.error(buildParsed.stderr);
  }

  console.log('\n=== Page errors ===');
  console.log(errors.length ? errors.join('\n') : '(none)');

  await browser.close();
  server.close();
}

main().catch(e => { console.error(e); process.exit(1); });
