/* E2E: boot the single-file IDE in real Chromium and test framework
 * compatibility in order of simplicity:
 *   1. simple compatibility (boot, node -e, fs, status)
 *   2. Vite + React project (npm install, npm run dev, preview renders)
 *   3. Express project (npm install, node server.cjs, API responds)
 *
 * Not part of `npm test`: needs a Chromium binary + playwright-core.
 *
 *   WEBNODER_CHROMIUM=/path/to/chrome node test/browser/framework-e2e.cjs [origin]
 *
 * origin defaults to http://127.0.0.1:8085 (serve-static with COOP/COEP).
 */
const { chromium } = require(process.env.WEBNODER_PLAYWRIGHT || 'playwright-core');

const origin = process.argv[2] || 'http://127.0.0.1:8085';
const executablePath = process.env.WEBNODER_CHROMIUM || undefined;

const log = (...a) => console.log('[e2e]', ...a);
const fail = (...a) => { console.error('[e2e] FAIL:', ...a); };

(async () => {
  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--js-flags=--max-old-space-size=8192'],
  });
  const context = await browser.newContext({ bypassCSP: false });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(String(error).slice(0, 400)));
  const consoleLines = [];
  page.on('console', msg => { if (msg.type() === 'error' || msg.type() === 'warning') consoleLines.push('[' + msg.type() + '] ' + msg.text().slice(0, 300)); });

  const results = {};
  const step = (name, fn) => fn().then(
    v => { results[name] = { pass: true, detail: v }; log('PASS', name, v ?? ''); return v; },
    e => { results[name] = { pass: false, detail: String(e && e.message || e).slice(0, 500) }; fail(name, e && e.message || e); throw e; }
  );

  // ---------- 1. Simple compatibility ----------
  log('opening', origin);
  await page.goto(origin + '/', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await step('boot', async () => {
    await page.waitForFunction(() => window.WebNoder && window.WebNoder.status && window.WebNoder.status().ready === true, null, { timeout: 90000 });
    const st = await page.evaluate(() => window.WebNoder.status());
    const coi = await page.evaluate(() => typeof window.crossOriginIsolated);
    const sab = await page.evaluate(() => typeof SharedArrayBuffer);
    return JSON.stringify({ engine: st.engine, coi, sab });
  });

  await step('node-compat', async () => {
    await page.evaluate(() => window.WebNoder.write('probe.js', 'console.log(process.version + " " + (1+2));\n'));
    const r = await page.evaluate(() => window.WebNoder.run('node probe.js'));
    await page.waitForTimeout(500);
    const term = await page.evaluate(() => window.WebNoder.terminalText());
    const text = String(r && r.code) + '\n' + term;
    log('node probe output:', JSON.stringify(text.split('\n').slice(-4).join(' | ')));
    if (!text.includes(' 3')) throw new Error('node did not compute: ' + text);
    return text.trim();
  });

  await step('fs-compat', async () => {
    await page.evaluate(() => window.WebNoder.write('hello.txt', 'hello-fs'));
    await page.evaluate(() => window.WebNoder.write('fs-probe.js', "const fs=require('fs');console.log(fs.readFileSync('hello.txt','utf8'));\n"));
    const r = await page.evaluate(() => window.WebNoder.run('node fs-probe.js'));
    await page.waitForTimeout(500);
    const term = await page.evaluate(() => window.WebNoder.terminalText());
    const text = String(r && r.code) + '\n' + term;
    if (!text.includes('hello-fs')) throw new Error('fs read failed: ' + text);
    return text.trim();
  });

  // ---------- 2. Vite + React ----------
  await step('vite-react-setup', async () => {
    await page.evaluate(() => window.WebNoder.newProject('script'));
    const files = {
      'package.json': JSON.stringify({
        name: 'vite-react-e2e', private: true, version: '1.0.0', type: 'module',
        scripts: { dev: 'vite --host 0.0.0.0 --port 5173 --strictPort' },
        dependencies: { vite: '7.3.7', react: '19.2.4', 'react-dom': '19.2.4', '@vitejs/plugin-react': '5.1.0' },
      }, null, 2) + '\n',
      'index.html': `<!doctype html><html><head><meta charset="utf-8"><title>Vite React E2E</title></head><body><div id="root"></div><script type="module" src="/src/main.jsx"><\/script></body></html>`,
      'vite.config.js': `import { defineConfig } from 'vite';\nimport react from '@vitejs/plugin-react';\nexport default defineConfig({ server: { host: '0.0.0.0', strictPort: true, allowedHosts: true, watch: { usePolling: true, interval: 250 } }, plugins: [react()] });\n`,
      'src/main.jsx': `import React from 'react';\nimport { createRoot } from 'react-dom/client';\nimport App from './App.jsx';\nimport './styles.css';\ncreateRoot(document.getElementById('root')).render(<App />);\n`,
      'src/App.jsx': `import React, { useState } from 'react';\nimport Counter from './components/Counter.jsx';\nexport default function App() {\n  const [msg] = useState('VITE_REACT_INITIAL');\n  return <main><h1 id="app">{msg}</h1><Counter /></main>;\n}\n`,
      'src/components/Counter.jsx': `import React, { useState } from 'react';\nexport default function Counter() {\n  const [n, setN] = useState(0);\n  return <button id="counter" onClick={() => setN(n + 1)}>Count {n}</button>;\n}\n`,
      'src/styles.css': `body { margin: 0; font-family: system-ui; } h1 { color: rgb(10, 20, 30); } button { padding: 8px 16px; }\n`,
    };
    for (const [p, c] of Object.entries(files)) {
      await page.evaluate(([path, content]) => window.WebNoder.write(path, content), [p, c]);
    }
    return 'files written';
  });

  await step('vite-react-install', async () => {
    log('npm install (vite 7 + react 19) — this can take a few minutes');
    const r = await page.evaluate(() => window.WebNoder.run('npm install', { timeoutMs: 1200000 }));
    await page.waitForTimeout(500);
    const term = await page.evaluate(() => window.WebNoder.terminalText());
    const tail = term.split('\n').slice(-15).join('\n');
    log('install terminal tail:\n' + tail);
    if (r && r.code !== 0) throw new Error('npm install failed code ' + r.code + '\n' + tail);
    return 'install ok';
  });

  await step('vite-react-dev', async () => {
    const runP = page.evaluate(() => window.WebNoder.run('npm run dev').then(() => 'ok', e => 'rejected: ' + (e && e.message || e)));
    await page.waitForFunction(() => window.WebNoder.status().ports.includes(5173), null, { timeout: 120000 });
    log('vite listening on virtual port 5173');
    const settled = await Promise.race([runP, page.waitForTimeout(10000).then(() => 'still-running')]);
    log('vite run settled:', settled);
    const term = await page.evaluate(() => window.WebNoder.terminalText());
    log('terminal tail:\n' + term.split('\n').slice(-12).join('\n'));
    return 'vite up';
  });

  await step('vite-react-preview', async () => {
    // The IDE auto-opens the preview on listen; find the preview frame.
    await page.waitForTimeout(6000);
    let frame = null;
    for (let attempt = 0; attempt < 20 && !frame; attempt++) {
      for (const candidate of page.frames()) {
        if (candidate === page.mainFrame()) continue;
        const hasApp = await candidate.evaluate(() => !!document.querySelector('#app')).catch(() => false);
        if (hasApp) { frame = candidate; break; }
      }
      if (!frame) await page.waitForTimeout(3000);
    }
    if (!frame) throw new Error('preview iframe with #app not found. frames: ' + JSON.stringify(page.frames().map(f => f.url())));
    log('frame url:', frame.url());
    await frame.waitForSelector('#app', { timeout: 60000 });
    const text = await frame.locator('#app').textContent();
    log('preview #app text:', JSON.stringify(text));
    if (text !== 'VITE_REACT_INITIAL') throw new Error('preview did not render React app, got: ' + text);
    // Multi-file project: sub-component and CSS must also load.
    const counterText = await frame.locator('#counter').textContent().catch(() => null);
    log('preview #counter text:', JSON.stringify(counterText));
    if (counterText === null) throw new Error('sub-component Counter did not render');
    const color = await frame.evaluate(() => getComputedStyle(document.querySelector('#app')).color).catch(() => null);
    log('preview #app color:', color);
    if (color !== 'rgb(10, 20, 30)') throw new Error('CSS did not apply, got color: ' + color);
    return 'preview rendered React (multi-file, sub-component + CSS)';
  });

  // ---------- 3. Express ----------
  await step('express-setup', async () => {
    await page.evaluate(() => window.WebNoder.newProject('script'));
    const files = {
      'package.json': JSON.stringify({
        name: 'express-e2e', private: true, version: '1.0.0',
        scripts: { dev: 'node server.cjs' },
        dependencies: { express: '5.3.0' },
      }, null, 2) + '\n',
      'server.cjs': `const express = require('express');\nconst app = express();\napp.get('/api/message', (_req, res) => res.json({ message: 'EXPRESS_E2E_OK' }));\napp.use(express.static('public'));\napp.listen(3100, '0.0.0.0', () => console.log('Express listening on 3100'));\n`,
      'public/index.html': `<!doctype html><html><body><div id="app">EXPRESS_LOADING</div><script>fetch('/api/message').then(r=>r.json()).then(x=>{document.querySelector('#app').textContent=x.message}).catch(e=>{document.querySelector('#app').textContent='EXPRESS_ERR:'+e.message})<\/script></body></html>`,
    };
    for (const [p, c] of Object.entries(files)) {
      await page.evaluate(([path, content]) => window.WebNoder.write(path, content), [p, c]);
    }
    return 'files written';
  });

  await step('express-install', async () => {
    const r = await page.evaluate(() => window.WebNoder.run('npm install', { timeoutMs: 600000 }));
    await page.waitForTimeout(500);
    const term = await page.evaluate(() => window.WebNoder.terminalText());
    const tail = term.split('\n').slice(-15).join('\n');
    if (r && r.code !== 0) throw new Error('npm install failed code ' + r.code + '\n' + tail);
    return 'install ok';
  });

  await step('express-run', async () => {
    const runP = page.evaluate(() => window.WebNoder.run('npm run dev').then(() => 'ok', e => 'rejected: ' + (e && e.message || e)));
    await page.waitForFunction(() => window.WebNoder.status().ports.includes(3100), null, { timeout: 90000 });
    log('express listening on virtual port 3100');
    await Promise.race([runP, page.waitForTimeout(5000).then(() => 'still-running')]);
    const term = await page.evaluate(() => window.WebNoder.terminalText());
    log('terminal tail:\n' + term.split('\n').slice(-8).join('\n'));
    return 'express up';
  });

  await step('express-api', async () => {
    // Fetch the API through the runtime's virtual HTTP route.
    await page.evaluate(() => window.WebNoder.write('api-check.cjs', `fetch('http://localhost:3100/api/message').then(r=>r.json()).then(j=>console.log(JSON.stringify(j))).catch(e=>console.log('ERR:',e.message))\n`));
    const r = await page.evaluate(() => window.WebNoder.run('node api-check.cjs'));
    await page.waitForTimeout(500);
    const term = await page.evaluate(() => window.WebNoder.terminalText());
    const text = String(r && r.code) + '\n' + term;
    log('API response:', JSON.stringify(text.split('\n').slice(-4).join(' | ')));
    if (!text.includes('EXPRESS_E2E_OK')) throw new Error('express API did not respond: ' + text);
    return 'API ok';
  });

  await step('express-preview', async () => {
    await page.waitForTimeout(5000);
    let frame = null;
    for (let attempt = 0; attempt < 20 && !frame; attempt++) {
      for (const candidate of page.frames()) {
        if (candidate === page.mainFrame()) continue;
        const hasApp = await candidate.evaluate(() => !!document.querySelector('#app')).catch(() => false);
        if (hasApp) { frame = candidate; break; }
      }
      if (!frame) await page.waitForTimeout(3000);
    }
    if (!frame) throw new Error('express preview iframe not found');
    await frame.waitForFunction(() => {
      const t = document.querySelector('#app');
      return t && t.textContent && t.textContent.includes('EXPRESS_E2E_OK');
    }, null, { timeout: 30000 });
    const text = await frame.locator('#app').textContent();
    log('express preview #app text:', JSON.stringify(text));
    return 'preview rendered express page';
  });

  // ---------- Summary ----------
  log('\n=== SUMMARY ===');
  for (const [name, r] of Object.entries(results)) {
    log((r.pass ? 'PASS' : 'FAIL') + '  ' + name + (r.detail ? '  — ' + r.detail : ''));
  }
  if (pageErrors.length) { log('\npage errors:'); pageErrors.forEach(e => log('  ' + e)); }
  if (consoleLines.length) { log('\nconsole errors/warnings (last 20):'); consoleLines.slice(-20).forEach(e => log('  ' + e)); }
  const failed = Object.entries(results).filter(([, r]) => !r.pass);
  await browser.close();
  if (failed.length) { fail(failed.length + ' step(s) failed'); process.exit(1); }
  log('ALL FRAMEWORK E2E STEPS PASSED');
  process.exit(0);
})().catch(error => {
  fail(error);
  process.exit(1);
});
