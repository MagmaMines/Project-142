/* Host portability acceptance: the runtime library must work inside ordinary
 * third-party host pages — custom containers (selector AND element), several
 * kernel instances at once, unique frame ids that never collide with the
 * host's own DOM, and clean teardown. A strict host CSP (`script-src 'self'`
 * without `'unsafe-inline'`) is a measured limitation: the srcdoc bootstrap
 * inherits it, so the kernel must fail fast with a clear, CSP-aware error
 * instead of hanging for the600 s default. */
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { launchBrowser } = require('./helpers/launch.cjs');

const root = path.resolve(__dirname, '..', '..');
const bundle = path.join(root, 'o', 'embed', 'webnoder-kernel.js');

const page = strict => `<!doctype html><html lang="en"><head><meta charset="utf-8">
${strict ? '<meta http-equiv="Content-Security-Policy" content="script-src \'self\'">' : ''}
<title>third-party host</title></head><body>
<div id="webnoder-kernel-host">HOST-OWN-ELEMENT</div>
<div id="c1"></div>
<div id="c2"></div>
<script src="/kernel.js"></script>
<script src="/host.js"></script>
</body></html>`;

const hostJs = `
window.__result = { done: false, checks: [] };
const check = (name, ok, detail) => window.__result.checks.push({ name, ok: !!ok, detail: String(detail || '') });
const STRICT = location.pathname === '/strict';
(async () => {
  try {
    if (STRICT) {
      const started = Date.now();
      const kernel = WebNoderKernel.create({ bootTimeoutMs: 4000 });
      let error = null;
      try { await kernel.whenReady(); } catch (caught) { error = caught; }
      const elapsed = Date.now() - started;
      check('strict-csp-fails-fast', Boolean(error) && /did not report back/.test(error.message), error && error.message);
      check('strict-csp-error-names-csp', Boolean(error) && /Content-Security-Policy/.test(error.message), error && error.message);
      check('strict-csp-under-15s', elapsed < 15000, elapsed + ' ms');
      check('strict-csp-state-failed', kernel.state === 'failed', kernel.state);
      check('strict-csp-no-frame-left', document.querySelectorAll('iframe[title="WebNoder kernel"]').length === 0);
      check('strict-csp-decoy-untouched', document.getElementById('webnoder-kernel-host').textContent === 'HOST-OWN-ELEMENT');
      kernel.destroy();
    } else {
      const caps = WebNoderKernel.capabilities();
      check('capabilities-probe', ['worker', 'iframe', 'webassembly', 'indexedDB', 'crossOriginIsolated'].every(key => key in caps), JSON.stringify(caps));
      const a = WebNoderKernel.create({ files: { '/project/a.js': 'console.log(1)' }, container: '#c1' });
      const b = WebNoderKernel.create({ files: { '/project/b.js': 'console.log(2)' }, container: document.getElementById('c2'), autostart: false });
      await a.whenReady();
      await b.start();
      await b.whenReady();
      const ra = await a.run('node -e "process.stdout.write(String.fromCharCode(65,45,79,75))"');
      const rb = await b.run('node -e "process.stdout.write(String.fromCharCode(66,45,79,75))"');
      check('two-kernels-run', /A-OK/.test(ra.stdout) && /B-OK/.test(rb.stdout), ra.stdout + ' | ' + rb.stdout);
      const frames = [...document.querySelectorAll('iframe[title="WebNoder kernel"]')];
      check('two-frames', frames.length === 2, String(frames.length));
      check('frame-ids-unique', new Set(frames.map(frame => frame.id)).size === 2 && frames.every(frame => /^webnoder-kernel-host-\\d+$/.test(frame.id)), frames.map(frame => frame.id).join(','));
      check('host-own-element-untouched', document.getElementById('webnoder-kernel-host').textContent === 'HOST-OWN-ELEMENT');
      check('frames-inside-their-containers', Boolean(document.querySelector('#c1 iframe[title="WebNoder kernel"]')) && Boolean(document.querySelector('#c2 iframe[title="WebNoder kernel"]')));
      let typeError = false;
      try { await a.mountPreview(null); } catch (caught) { typeError = caught instanceof TypeError; }
      check('mount-rejects-non-iframe', typeError);
      a.destroy();
      b.destroy();
      check('destroy-removes-frames', document.querySelectorAll('iframe[title="WebNoder kernel"]').length === 0);
      check('destroy-states', a.state === 'destroyed' && b.state === 'destroyed', a.state + ',' + b.state);
      check('host-element-survives-destroy', document.getElementById('webnoder-kernel-host').textContent === 'HOST-OWN-ELEMENT');
    }
  } catch (error) {
    check('fatal', false, (error && error.stack) || error);
  }
  window.__result.done = true;
})();
`;

(async () => {
  assert.ok(fs.existsSync(bundle), 'missing o/embed/webnoder-kernel.js — run node tools/build-embed.mjs');
  const server = http.createServer((request, response) => {
    const url = request.url.split('?')[0];
    if (url === '/kernel.js') {
      response.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' });
      response.end(fs.readFileSync(bundle));
      return;
    }
    if (url === '/host.js') {
      response.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' });
      response.end(hostJs);
      return;
    }
    const strict = url === '/strict';
    if (url !== '/' && !strict) { response.writeHead(404); response.end('not found'); return; }
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end(page(strict));
  });
  await new Promise(resolve => server.listen(0, '0.0.0.0', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await launchBrowser();
  let failed = false;
  try {
    for (const route of ['/', '/strict']) {
      const tab = await browser.newPage();
      tab.on('pageerror', error => console.error('[portability] pageerror:', String(error).slice(0, 300)));
      await tab.goto(origin + route, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await tab.waitForFunction(() => window.__result && window.__result.done, null, { timeout: 60000 });
      const result = await tab.evaluate(() => window.__result);
      for (const item of result.checks) {
        console.log((item.ok ? 'PASS' : 'FAIL') + ': ' + item.name + (item.detail ? ' — ' + item.detail : ''));
        if (!item.ok) failed = true;
      }
      await tab.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
  if (failed) { console.error('FAIL: host portability acceptance'); process.exit(1); }
  console.log('PASS: host portability — multi-instance, unique ids, custom containers, strict-CSP fail-fast, clean teardown');
})().catch(error => { console.error(error); process.exit(1); });
