/* Real React buttons -> preview bridge -> separate Express worker -> VFS.
 * npm i; node tools/build-embed.mjs; node test/browser/react-express-e2e.cjs
 * Uses WEBNODER_CHROMIUM or the installed @sparticuz/chromium binary.
 * No service worker, no native localhost backend, no mocked fetch.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { launchBrowser, waitForIdeReady, visibilityReport, visible, typeInFrame } = require('./helpers/launch.cjs');

(async () => {
  const ide = process.argv.includes('--ide');
  const shell = ide ? fs.readFileSync(path.resolve(__dirname, '../../o/site/index.html')) : null;
  const bundle = fs.readFileSync(path.resolve(__dirname, '../../o/embed/webnoder-kernel.js'));
  const server = http.createServer((req, res) => {
    if (req.url === '/coi-sw.js') { res.writeHead(404); res.end('No service worker in this test'); }
    else if (ide && req.url === '/') { res.setHeader('content-type', 'text/html; charset=utf-8'); res.end(shell); }
    else if (req.url === '/kernel.js') { res.setHeader('content-type', 'text/javascript'); res.end(bundle); }
    else { res.setHeader('content-type', 'text/html'); res.end('<!doctype html><script src="/kernel.js"></script><iframe id="preview"></iframe>'); }
  });
  await new Promise(resolve => server.listen(0, '0.0.0.0', resolve));
  let browser;
  try {
    browser = await launchBrowser();
    const page = await browser.newPage();
    const consoleLines = [];
    page.on('console', message => consoleLines.push(message.text()));
    page.on('pageerror', error => console.error('[browser]', error.message));
    page.on('console', message => { if (message.type() === 'error') console.error('[console]', message.text()); });
    await page.addInitScript(() => { try { localStorage.setItem('webnoder-live-reload', '0'); localStorage.setItem('webnoder-welcome-v1', '1'); } catch {} });
    await page.goto('http://127.0.0.1:' + server.address().port);
    if (ide) {
      await waitForIdeReady(page, 90000);
      await page.evaluate(async () => {
        await WebNoder.newProject('script');
        window.WebNoderKernel = { create() { return {
          on() {}, whenReady: async () => {},
          setFiles: async files => { for (const [p, c] of Object.entries(files)) WebNoder.write(p, c); },
          run: async cmd => { const result = await WebNoder.run(cmd.startsWith('node ') ? cmd + ' &' : cmd); return { code: typeof result === 'number' ? result : (result?.code || 0), stderr: await WebNoder.terminalText() }; },
          waitForServer: async port => {
            const deadline = Date.now() + 60000;
            while (!WebNoder.status().ports.includes(port)) {
              if (Date.now() > deadline) throw new Error('Port not listening: ' + port + '\n' + WebNoder.terminalText());
              await new Promise(resolve => setTimeout(resolve, 100));
            }
          },
          mountPreview: async () => { document.querySelector('#port').value = '5173'; document.querySelector('#previewPath').value = '/'; await WebNoder.preview(); return { reload: () => WebNoder.preview() }; },
          writeFile: async (p, c) => WebNoder.write(p, c),
          http: async () => WebNoder.terminalText(), destroy: () => WebNoder.stop(),
        }; } };
      });
    }
    /* A real-npm lockfile pins the transitive tree so upstream publishes cannot
     * break this suite; WEBNODER_E2E_FRESH_DEPS=1 resolves everything fresh. */
    const lockfile = process.env.WEBNODER_E2E_FRESH_DEPS === '1' ? null : fs.readFileSync(path.join(__dirname, '../fixtures/lockfiles/react-express.package-lock.json'), 'utf8');
    await page.evaluate(async lockfile => {
      const kernel = window.kernel = WebNoderKernel.create({ storageNamespace: 'react-api-e2e' });
      kernel.on('stderr', e => console.error(e.data));
      await kernel.whenReady();
      await kernel.setFiles({
        'package.json': JSON.stringify({ name: 'react-api-test', version: '1.0.0', dependencies: { express: '5.1.0', ws: '8.18.0', vite: '6.4.6', '@vitejs/plugin-react': '4.7.0', react: '19.1.0', 'react-dom': '19.1.0' } }),
        'vite.config.mjs': 'import { defineConfig } from "vite"; import react from "@vitejs/plugin-react"; export default defineConfig({ plugins: [react()] });',
        'index.html': '<div id="root"></div><script type="module">import first, { label as a } from "/src/inline-a.js"; import second, { label as b } from "/src/inline-b.js"; window.inlinePreamble = first + second + a + b;</script><script type="module" src="/src.jsx"></script>',
        'src/inline-a.js': 'export default "A"; export const label = "a";',
        'src/inline-b.js': 'export default "B"; export const label = "b";',
        'src/message.js': 'export const message = "HMR_INITIAL";\n',
        'src/lazy.js': 'export const lazy = "NESTED_DYNAMIC_OK";\n',
        'src/dynamic.js': 'export async function load() { return (await import("./lazy.js")).lazy; }',
        'src.jsx': `import React from 'react';
import { createRoot } from 'react-dom/client';
import { message } from './src/message.js';
import { load } from './src/dynamic.js';
if (window.inlinePreamble !== 'ABab') throw new Error('Inline module imports/order failed');
load().then(value => { window.nestedDynamicResult = value; });
if (import.meta.hot) import.meta.hot.accept('./src/message.js', next => { document.querySelector('#hmr').textContent = next.message; });
function App() {
  const [value, setValue] = React.useState('ready');
  const [draft, setDraft] = React.useState('');
  const [stored, setStored] = React.useState(() => localStorage.getItem('note') || 'empty');
  const [error, setError] = React.useState('');
  async function call(method) {
    try {
      const response = await fetch('http://127.0.0.1:5000/api/value', {
        method, headers: { 'content-type': 'application/json' },
        body: method === 'POST' ? JSON.stringify({ value: 'saved नमस्ते 🌍' }) : undefined,
      });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      setValue((await response.json()).value);
    } catch (e) { setError(e.message); }
  }
  return <main><input id="controlledDraft" value={draft} onChange={event => setDraft(event.target.value)}/><output id="controlledValue">{draft}</output><button id="write" onClick={() => call('POST')}>Write</button><button id="read" onClick={() => call('GET')}>Read</button><output id="value">{value}</output><output id="error">{error}</output><output id="hmr">{message}</output><button id="storageWrite" onClick={() => { localStorage.setItem('note', 'local saved नमस्ते 🌍'); sessionStorage.setItem('note', 'session saved'); setStored('written'); }}>Store locally</button><button id="storageRead" onClick={() => setStored(localStorage.getItem('note'))}>Read local storage</button><output id="stored">{stored}</output></main>;
}
createRoot(document.getElementById('root')).render(<App/>);`,
        'api.cjs': `const express = require('express');
const fs = require('fs');
const app = express();
app.use(express.json());
app.get('/api/value', (req, res) => res.json({ value: fs.existsSync('/project/value.txt') ? fs.readFileSync('/project/value.txt', 'utf8') : 'empty' }));
app.post('/api/value', (req, res) => { fs.writeFileSync('/project/value.txt', req.body.value); res.json({ value: req.body.value }); });
const wss = new (require('ws').WebSocketServer)({ server: app.listen(5000) });
wss.on('connection', socket => socket.on('message', data => socket.send('echo:' + data)));`,
      });
      if (lockfile) await kernel.writeFile('package-lock.json', lockfile);
      const installed = await kernel.run('npm install', { timeoutMs: 180000 });
      if (installed.code) throw new Error('npm: ' + installed.stderr);
      window.backend = kernel.run('node api.cjs').catch(e => console.error(e.message));
      await kernel.waitForServer(5000, { path: '/api/value', timeoutMs: 30000 });
      await window.backend;
      window.frontend = kernel.run('npx vite --host 0.0.0.0 --port 5173').catch(e => console.error(e.message));
      await kernel.waitForServer(5173, { timeoutMs: 30000 });
      window.mainMount = await kernel.mountPreview(document.querySelector('#preview'), { port: 5173 });
    }, lockfile);
    assert.equal(await page.evaluate(() => Boolean(navigator.serviceWorker?.controller)), false, 'no service-worker routing in this test');
    const frame = page.frameLocator('#preview');
    try { await frame.locator('#write').click({ timeout: 30000 }); }
    catch (error) {
      console.error('HTML:', await page.evaluate(() => kernel.http('http://localhost:5173/').then(r => r.body || r)));
      const wrapped = new Error(String(error.message).split('\n')[0] + '\n[visibility] ' + await visibilityReport(frame.locator('#write'), '#preview', page));
      wrapped.name = error.name;
      throw wrapped;
    }
    /* NTF-147: a sandboxed preview may not reach another port, so the Write
     * button's call to the Express backend on :5000 is refused. The page
     * surfaces the refusal instead of a misleading success. */
    await frame.locator('#error').filter({ hasText: 'other ports are disabled' }).waitFor({ timeout: 30000 });
    assert.equal(await frame.locator('#value').textContent(), 'ready');
    await frame.locator('#read').click();
    await frame.locator('#error').filter({ hasText: 'other ports are disabled' }).waitFor({ timeout: 30000 });
    await typeInFrame(frame.locator('#controlledDraft'), 'React controlled typing', { page, frame: '#preview' });
    assert.equal(await frame.locator('#controlledDraft').inputValue(), 'React controlled typing');
    assert.equal(await frame.locator('#controlledValue').textContent(), 'React controlled typing');
    console.log('PASS: physical keyboard updates a controlled React input inside iframe');
    /* NTF-147: the preview must not reach the Express backend on :5000, via
     * fetch, XHR or WebSocket, on any loopback alias. External URLs stay
     * refused by the sandbox. */
    const aliases = await frame.locator('body').evaluate(async () => {
      const values = [];
      for (const host of ['localhost', '127.0.0.1', '0.0.0.0', '[::1]']) {
        try {
          await fetch('http://' + host + ':5000/api/value');
          values.push([host, 'reached']);
        } catch (error) {
          values.push([host, String(error && error.message || error)]);
        }
      }
      const xhrOutcome = await new Promise(resolve => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', 'http://localhost:5000/api/value');
        xhr.setRequestHeader('content-type', 'application/json');
        xhr.onload = () => resolve('load ' + xhr.status);
        xhr.onerror = () => resolve('error');
        xhr.ontimeout = () => resolve('timeout');
        try { xhr.send(JSON.stringify({ value: 'x' })); } catch (error) { resolve('threw: ' + String(error && error.message || error)); }
      });
      let wsOutcome = 'ok';
      try {
        const ws = new WebSocket('ws://localhost:5000/echo');
        wsOutcome = 'constructed ' + String(ws.url);
        try { ws.close(); } catch {}
      } catch (error) {
        wsOutcome = 'threw: ' + String(error && error.message || error);
      }
      let externalBlocked = false;
      try { await fetch('https://example.com/api'); } catch { externalBlocked = true; }
      return { values, xhrOutcome, wsOutcome, externalBlocked };
    });
    assert.equal(aliases.externalBlocked, true);
    for (const [host, outcome] of aliases.values) {
      assert.match(outcome, /other ports are disabled/, host + ': ' + outcome);
    }
    assert.match(String(aliases.xhrOutcome), /error|threw|timeout/, aliases.xhrOutcome);
    assert.match(aliases.wsOutcome, /threw: WebSockets to other ports are disabled/, aliases.wsOutcome);
    let secondFrame;
    if (!ide) {
      await page.evaluate(async () => {
        const iframe = document.createElement('iframe'); iframe.id = 'preview2'; document.body.appendChild(iframe);
        window.secondMount = await kernel.mountPreview(iframe, { port: 5173 });
      });
      secondFrame = page.frameLocator('#preview2');
      await secondFrame.locator('#write').waitFor({ timeout: 30000 });
    }
    // This must be the real Vite client updating a mounted React view, not
    // the IDE's full-preview reload fallback (disabled above).
    await frame.locator('body').evaluate(async () => {
      const deadline = Date.now() + 10000;
      while (window.nestedDynamicResult !== 'NESTED_DYNAMIC_OK') {
        if (Date.now() > deadline) throw new Error('Nested dynamic import failed');
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      window.__previewIdentity = 'must-survive-hmr';
    });
    await page.evaluate(() => kernel.writeFile('src/message.js', 'export const message = "HMR_UPDATED";\n'));
    try {
      await frame.locator('#hmr').filter({ hasText: 'HMR_UPDATED' }).waitFor({ timeout: 30000 });
    } catch (error) { console.error('Vite console:', consoleLines.slice(-25)); throw error; }
    if (secondFrame) await secondFrame.locator('#hmr').filter({ hasText: 'HMR_UPDATED' }).waitFor({ timeout: 30000 });
    assert.equal(await frame.locator('body').evaluate(() => window.__previewIdentity), 'must-survive-hmr');
    assert.equal(consoleLines.filter(line => line.includes('[vite] connected.')).length, ide ? 1 : 2, 'one shared Vite client/WebSocket for static and dynamic imports');
    assert.ok(!consoleLines.some(line => line.includes('ws://:/') || line.includes('[vite] failed to connect')), 'no malformed/failing Vite WebSocket');
    if (secondFrame) await page.evaluate(() => { secondMount.destroy(); document.querySelector('#preview2').remove(); });
    await frame.locator('#storageWrite').click();
    await frame.locator('#stored').filter({ hasText: 'written' }).waitFor();
    await frame.locator('#storageRead').click();
    await frame.locator('#stored').filter({ hasText: 'local saved नमस्ते 🌍' }).waitFor();
    await page.waitForFunction(() => Object.keys(localStorage).some(key => key.startsWith('webnoder-preview-storage:') && localStorage.getItem(key).includes('local saved')));
    await page.evaluate(() => mainMount.reload());
    await frame.locator('#stored').filter({ hasText: 'local saved नमस्ते 🌍' }).waitFor({ timeout: 30000 });
    assert.equal(await frame.locator('body').evaluate(() => sessionStorage.getItem('note')), 'session saved');
    await page.evaluate(() => kernel.destroy());
    if (ide) {
      // Import an actual ZIP and use the visible Active file -> Run controls.
      const zip = await page.evaluate(async () => {
        const archive = WebNoderArchive.makeZip({
          '/project/package.json': { c: JSON.stringify({ name: 'zip-express', version: '1.0.0', dependencies: { express: '5.1.0' } }) },
          '/project/server.js': { c: `const express = require('express');
const child = require('child_process').spawn('node', ['-e', 'require("fs").writeFileSync("/project/stdio-ok.txt", "INHERITED_STDIO_OK")'], { stdio: [0, 1, 2] });
const app = express(); app.get('/', (req, res) => res.send('ZIP_EXPRESS_NODE_OK')); app.get('/child', (req,res) => { const fs = require('fs'); res.send(fs.existsSync('/project/stdio-ok.txt') ? fs.readFileSync('/project/stdio-ok.txt', 'utf8') : 'pending'); }); app.listen(5002);` },
        });
        return Array.from(new Uint8Array(await archive.arrayBuffer()));
      });
      await page.locator('#fileInput').setInputFiles({ name: 'express.zip', mimeType: 'application/zip', buffer: Buffer.from(zip) });
      await page.getByRole('button', { name: 'Open project', exact: true }).click();
      await page.locator('.file-open[title="server.js"]').waitFor();
      await page.evaluate(() => WebNoder.run('npm install'));
      await page.locator('.file-open[title="server.js"]').click();
      await page.locator('#runTarget').selectOption('active');
      await page.locator('#run').click();
      try { await page.waitForFunction(() => WebNoder.status().ports.includes(5002), null, { timeout: 30000 }); }
      catch (error) { console.error('ZIP run terminal:', await page.evaluate(() => WebNoder.terminalText())); throw error; }
      await page.evaluate(async () => { document.querySelector('#port').value = '5002'; document.querySelector('#previewPath').value = '/'; await WebNoder.preview(); });
      await visible(page.frameLocator('#preview').locator('body').filter({ hasText: 'ZIP_EXPRESS_NODE_OK' }), { timeout: 30000, frame: '#preview', page });
      const childResult = await page.frameLocator('#preview').locator('body').evaluate(async () => {
        const deadline = Date.now() + 15000;
        while (Date.now() < deadline) {
          const result = await (await fetch('/child')).text();
          if (result === 'INHERITED_STDIO_OK') return result;
          await new Promise(resolve => setTimeout(resolve, 100));
        }
        throw new Error('Child with inherited stdio did not write its marker file');
      });
      assert.equal(childResult, 'INHERITED_STDIO_OK');
      await page.evaluate(() => WebNoder.stop());
      console.log('[IDE] PASS: actual ZIP import -> Active server.js -> Run -> Express on :5002; inherited numeric stdio child executed');
    }
    console.log((ide ? '[IDE] ' : '[embed] ') + 'PASS: real React Write/Read buttons, Express JSON POST, persisted GET, four loopback aliases, nested dynamic imports, Vite HMR, local/session storage across preview reload; external requests blocked');
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
