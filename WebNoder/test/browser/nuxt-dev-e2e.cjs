/* Real Nuxt development app inside the browser runtime, not native Node Nuxt.
 * node test/browser/nuxt-dev-e2e.cjs
 * Optional WEBNODER_CHROMIUM=/path/to/chromium, NUXT_E2E_TIMEOUT_MS=600000.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { launchBrowser } = require('./helpers/launch.cjs');
const timeout = Number(process.env.NUXT_E2E_TIMEOUT_MS || 600000);

(async () => {
  const bundle = fs.readFileSync(path.resolve(__dirname, '../../o/embed/webnoder-kernel.js'));
  const server = http.createServer((req, res) => {
    if (req.url === '/kernel.js') { res.setHeader('content-type', 'text/javascript'); res.end(bundle); }
    else { res.setHeader('content-type', 'text/html; charset=utf-8'); res.end('<!doctype html><script src="/kernel.js"></script><iframe id="preview"></iframe>'); }
  });
  await new Promise(resolve => server.listen(0, '0.0.0.0', resolve));
  let browser;
  const began = Date.now();
  let page;
  const log = text => console.log('[nuxt-browser]', text);
  try {
    browser = await launchBrowser();
    page = await browser.newPage();
    page.setDefaultTimeout(timeout);
    page.on('pageerror', error => console.error('[nuxt pageerror]', error.message));
    page.on('console', message => { if (message.type() === 'error') console.error('[nuxt console]', message.text().slice(0, 1200)); });
    await page.exposeFunction('devLog', log);
    await page.goto('http://127.0.0.1:' + server.address().port);
    /* A real-npm lockfile pins Nuxt's ~750-package tree so upstream publishes
     * cannot break this suite; WEBNODER_E2E_FRESH_DEPS=1 resolves fresh. */
    const lockfile = process.env.WEBNODER_E2E_FRESH_DEPS === '1' ? null : fs.readFileSync(path.join(__dirname, '../fixtures/lockfiles/nuxt.package-lock.json'), 'utf8');
    await page.evaluate(async ({ timeout, lockfile }) => {
      window.terminal = '';
      const kernel = window.kernel = WebNoderKernel.create({ storageNamespace: 'nuxt-dev-e2e', limits: { bytes: 1024 ** 3, perFile: 64 * 1024 ** 2, entries: 60000 } });
      kernel.on('stdout', e => { window.terminal += e.data; if (window.devStarted) devLog(e.data); });
      window.nuxtListening = false;
      kernel.on('server', e => { devLog('server event ' + JSON.stringify(e)); if (e.port === 3000 && e.listening) window.nuxtListening = true; });
      kernel.on('stderr', e => { window.terminal += e.data; console.error(e.data); });
      await kernel.whenReady();
      await kernel.setFiles({
        'package.json': JSON.stringify({ name: 'nuxt-real-dev', private: true, type: 'module', scripts: { dev: 'node dev.cjs' }, dependencies: { nuxt: '4.4.8' } }),
        'nuxt.config.js': `export default { pages: true, devtools: { enabled: false }, telemetry: false, compatibilityDate: '2026-11-01' };`,
        // Opaque srcdoc previews cannot own the host browser URL/history.
        'app/router.options.ts': `import { createMemoryHistory } from 'vue-router'; export default { history: base => createMemoryHistory(base) };`,
        'app/app.vue': `<template><NuxtPage /></template>`,
        'app/pages/index.vue': `<script setup>
const count = ref(0)
const stored = ref('empty')
onMounted(() => { stored.value = localStorage.getItem('nuxt-note') || 'empty'; document.documentElement.dataset.runtimeHydrated = 'true' })
function save() { localStorage.setItem('nuxt-note', 'NUXT_LOCAL_SAVED'); stored.value = localStorage.getItem('nuxt-note') }
</script>
<template><main><h1 id="title">NUXT_REAL_DEV</h1><button id="count" @click="count++">Count {{ count }}</button><button id="save" @click="save">Save local</button><output id="stored">{{ stored }}</output></main></template>`,
        'server/api/value.get.ts': `import { existsSync, readFileSync } from 'node:fs'; export default defineEventHandler(() => ({ value: existsSync('/project/nuxt-value.txt') ? readFileSync('/project/nuxt-value.txt', 'utf8') : 'empty' }));`,
        'server/api/value.post.ts': `import { writeFileSync } from 'node:fs'; export default defineEventHandler(async event => { const body = await readBody(event); writeFileSync('/project/nuxt-value.txt', body.value); return { value: body.value }; });`,
        'dev.cjs': `const { loadNuxt, build } = require('nuxt');
(async () => {
 console.log('NUXT_LOADING');
 /* nuxt's own loadNuxt reads dev from overrides (nuxi passes it the same way);
  * NODE_ENV is unset by default, exactly as in Node. */
 const nuxt = await loadNuxt({ cwd: '/project', dev: true, overrides: { dev: true } });
 console.log('NUXT_LOADED');
 nuxt.hook('build:done', () => console.log('NUXT_BUILD_DONE_HOOK'));
 await build(nuxt);
 console.log('NUXT_BUILD_RETURNED');
 const { toNodeListener } = require('h3');
 require('http').createServer(toNodeListener(nuxt.server.app)).listen(3000);
})().catch(error => { console.error(error.stack || error); process.exitCode = 1; });`,
      });
      await devLog('Installing Nuxt 4.4.8 with the runtime npm installer');
      if (lockfile) await kernel.writeFile('package-lock.json', lockfile);
      const installed = await kernel.run('npm install', { timeoutMs: timeout });
      if (installed.code) throw new Error('Nuxt install failed: ' + installed.stderr);
      await devLog('Installed; starting Nuxt dev builder and Nitro in the runtime');
      window.devStarted = true;
      window.devFailure = null;
      window.devCommand = kernel.run('npm run dev', { timeoutMs: timeout }).then(result => { devLog('dev command returned ' + result.code); if (result.code) window.devFailure = result.stderr; }, error => { window.devFailure = error.message; });
      const deadline = Date.now() + timeout;
      while (!window.nuxtListening) {
        if (window.devFailure) throw new Error(window.devFailure);
        if (Date.now() > deadline) throw new Error('Nuxt did not listen');
        await new Promise(resolve => setTimeout(resolve, 250));
      }
      // Nitro may listen before its renderer worker is ready (transient 503).
      await kernel.waitForServer(3000, { timeoutMs: timeout });
      const html = await kernel.http('http://localhost:3000/');
      if (html.status !== 200 || !html.body.includes('NUXT_REAL_DEV')) throw new Error('Nuxt SSR failed: ' + html.status + ' ' + html.body.slice(0, 500));
      await devLog('Real Nuxt SSR returned HTTP 200; mounting and checking hydration');
      /* The Nuxt dev server listens on a separate HMR port in addition to the
       * app port (middlewareMode); the preview's HMR client connects there, so
       * permit it as an extra WebSocket port. Fetch/XHR stay on 3000. */
      window.mount = await kernel.mountPreview(document.querySelector('#preview'), { port: 3000, allowPorts: kernel.ports.filter(p => p !== 3000) });
    }, { timeout, lockfile });
    const frame = page.frameLocator('#preview');
    await frame.locator('html[data-runtime-hydrated="true"]').waitFor({ timeout: 60000 });
    await frame.locator('#count').click();
    await frame.locator('#count').filter({ hasText: 'Count 1' }).waitFor({ timeout: 60000 });
    await frame.locator('#save').click();
    await frame.locator('#stored').filter({ hasText: 'NUXT_LOCAL_SAVED' }).waitFor({ timeout: 30000 });
    const api = await frame.locator('body').evaluate(async () => {
      const post = await fetch('/api/value', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ value: 'NUXT_API_SAVED नमस्ते 🌍' }) });
      if (!post.ok) throw new Error('Nuxt POST ' + post.status + ': ' + await post.text());
      return (await (await fetch('/api/value')).json()).value;
    });
    assert.equal(api, 'NUXT_API_SAVED नमस्ते 🌍');
    await page.evaluate(async () => {
      const source = kernel.readFile('app/pages/index.vue');
      await kernel.writeFile('app/pages/index.vue', source.replace('NUXT_REAL_DEV', 'NUXT_LIVE_EDIT'));
    });
    await frame.locator('#title').filter({ hasText: 'NUXT_LIVE_EDIT' }).waitFor({ timeout: 60000 });
    assert.equal(await frame.locator('#count').textContent(), 'Count 1', 'Nuxt HMR should preserve counter state');
    log('PASS: Nuxt SSR with configured memory history, hydrated counter click, localStorage save, Nitro POST/GET file persistence, Vue HMR with preserved counter state (' + Math.round((Date.now() - began) / 1000) + 's)');
  } finally {
    if (page) {
      const tail = await page.evaluate(() => window.terminal?.slice(-3500)).catch(() => 'browser unavailable');
      if (tail) log('runtime terminal tail:\n' + tail);
      await page.evaluate(() => kernel?.destroy()).catch(() => {});
    }
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
