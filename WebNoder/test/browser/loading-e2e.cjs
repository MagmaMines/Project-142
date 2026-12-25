/* The loading screen belongs to the port iframe, never the IDE/SDK host. */
const assert = require('node:assert/strict');
const { launchBrowser, browserName, visible, laidOut } = require('./helpers/launch.cjs');
(async () => {
  const { createExampleServer } = await import('../../tools/serve-examples.mjs');
  const { createServer } = await import('../../tools/serve-static.mjs');
  const server = createExampleServer(), ideServer = createServer();
  await new Promise(resolve => server.listen(0, '0.0.0.0', resolve));
  await new Promise(resolve => ideServer.listen(0, '0.0.0.0', resolve));
  let browser;
  try {
    browser = await launchBrowser();
    const page = await browser.newPage(); page.setDefaultTimeout(30000);
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    const base = 'http://127.0.0.1:' + server.address().port;
    await page.goto(base + '/webnoder/examples/');
    await page.evaluate(async () => {
      window.readyEvents = [];
      addEventListener('beyoneer:ready', event => readyEvents.push(event.detail.phase));
      window.k = WebNoderKernel.create();
      if (document.querySelector('[data-webnoder-boot]')) throw new Error('SDK boot covers the host');
      await k.whenReady();
      const button = document.createElement('button'); button.id = 'host-action'; button.textContent = 'Host action';
      button.onclick = () => window.hostClicks = (window.hostClicks || 0) + 1;
      document.body.prepend(button);
    });
    assert.equal(await page.locator('[data-webnoder-boot]').count(), 0);
    assert.deepEqual(await page.evaluate(() => readyEvents), []);
    console.log('PASS: default SDK boot leaves its host page visible and emits no container loading event');

    let releaseScript;
    const scriptGate = new Promise(resolve => releaseScript = resolve);
    let scriptRequested = false;
    await page.route('**/slow-app.js', async route => {
      scriptRequested = true; await scriptGate;
      await route.fulfill({ status: 200, headers: { 'content-type': 'text/javascript', 'cross-origin-resource-policy': 'cross-origin' }, body: 'window.appLoaded=true;' });
    });
    await page.evaluate(base => {
      window.releaseBuild = null;
      const gate = new Promise(resolve => releaseBuild = resolve);
      k._buildPreviewSrcdoc = async () => { await gate; return '<!doctype html><html><head><script src="' + base + '/slow-app.js"></script></head><body><h1>App ready</h1></body></html>'; };
      window.mountDone = false;
      window.mountPromise = k.mountPreview(document.getElementById('preview'), { port: 3000, inspector: false }).then(m => { window.mounted = m; mountDone = true; });
    }, base);
    const preview = page.frameLocator('#preview'), boot = preview.locator('[data-webnoder-boot]');
    await visible(boot.getByText('Powered by Beyoneer.xyz'), { frame: '#preview', page });
    assert.equal(await boot.locator('canvas').getAttribute('width'), '40');
    assert.equal(await page.locator('[data-webnoder-boot]').count(), 0, 'no loader in parent DOM');
    await page.locator('#host-action').click();
    assert.equal(await page.evaluate(() => hostClicks), 1);
    const before = await boot.locator('.pct').textContent();
    await page.waitForTimeout(300);
    assert.equal(await boot.locator('.pct').textContent(), before);
    assert.equal(await page.evaluate(() => mountDone), false);
    await page.evaluate(() => releaseBuild());
    await assert.doesNotReject(async () => { for (let i = 0; i < 100 && !scriptRequested; i++) await page.waitForTimeout(30); assert.equal(scriptRequested, true); });
    // The app document is still parsing here (a head script blocks it). Firefox's
    // Playwright visibility check calls such elements hidden although they are
    // laid out, so Firefox asserts box + checkVisibility() directly.
    if (browserName() === 'firefox') await laidOut(boot.getByText('Powered by Beyoneer.xyz'), { frame: '#preview', page });
    else await visible(boot.getByText('Powered by Beyoneer.xyz'), { frame: '#preview', page });
    assert.equal(await page.evaluate(() => mountDone), false, 'actual app resources are still loading');
    await page.locator('#host-action').click();
    releaseScript();
    await page.evaluate(() => mountPromise);
    await preview.getByRole('heading', { name: 'App ready' }).waitFor();
    assert.equal(await boot.count(), 0);
    assert.deepEqual(await page.evaluate(() => readyEvents), ['preview']);
    console.log('PASS: port loading is inside the iframe during backend wait AND app script loading; host remains interactive; real load removes it');

    await page.evaluate(() => {
      mounted.destroy(); k._buildPreviewSrcdoc = async () => { throw new Error('Blocked app <unsafe>'); };
      window.failed = k.mountPreview(document.getElementById('preview'), { inspector: false }).catch(error => error.message);
    });
    await boot.getByRole('alert').filter({ hasText: 'Blocked app <unsafe>' }).waitFor();
    assert.equal(await page.locator('[data-webnoder-boot]').count(), 0);
    await page.locator('#preview').scrollIntoViewIfNeeded();
    await boot.getByRole('button', { name: 'Dismiss' }).click();
    assert.equal(await boot.count(), 0);
    await page.evaluate(async () => {
      k.destroy();
      window.headless = WebNoderKernel.create({ loading: false }); await headless.whenReady();
      headless._buildPreviewSrcdoc = async () => '<h1>Custom loader host</h1>';
      window.headlessMount = await headless.mountPreview(document.getElementById('preview'), { inspector: false });
    });
    assert.equal(await boot.count(), 0);
    await page.evaluate(() => { headlessMount.destroy(); headless.destroy(); });
    console.log('PASS: preview errors/dismissal and loading opt-out remain iframe-scoped');

    const ide = await browser.newPage();
    await ide.goto('http://127.0.0.1:' + ideServer.address().port + '/', { waitUntil: 'domcontentloaded' });
    assert.equal(await ide.locator('[data-webnoder-boot]').count(), 0, 'IDE page has no fullscreen startup screen');
    // Wait for the automation API AND the runtime, not just the status text (CI 49302906235: Firefox
    // evaluated before boot had defined window.WebNoder while the static markup already said "Ready").
    await ide.waitForFunction(() => typeof window.WebNoder === 'object' && document.getElementById('commandStatus').textContent.includes('Ready'));
    assert.equal(await ide.locator('[data-webnoder-boot]').count(), 0);
    console.log('PASS: IDE page startup never mounts the app loading screen');
    await ide.evaluate(async () => {
      await WebNoder.newProject('script');
      WebNoder.write('loading-server.cjs', "require('http').createServer((req,res)=>{res.setHeader('content-type','text/html');setTimeout(()=>res.end('<h1>IDE port loaded</h1>'),6000);}).listen(3138);");
      await WebNoder.run('node loading-server.cjs &');
      document.getElementById('port').value = '3138';
      document.getElementById('previewPath').value = '/';
      window.previewWait = WebNoder.preview();
    });
    // The in-VM server holds its reply for 6 s so the loader stays up long
    // enough to observe (a 1.2 s hold was missed once on webkit-macos, run
    // 50482455646); visible() adds a visibility report if it is not seen.
    await visible(ide.frameLocator('#preview').locator('[data-webnoder-boot]').getByText('Powered by Beyoneer.xyz'), { frame: '#preview', page: ide });
    assert.equal(await ide.locator('[data-webnoder-boot]').count(), 0);
    await ide.frameLocator('#preview').getByRole('heading', { name: 'IDE port loaded' }).waitFor();
    assert.equal(await ide.frameLocator('#preview').locator('[data-webnoder-boot]').count(), 0);
    console.log('PASS: IDE port startup also displays loading exclusively inside its preview iframe');
    await ide.close();
    const offline = await browser.newPage();
    await offline.setContent(await page.evaluate(() => WebNoderBootScreen.offlineDocument()));
    assert.equal(await offline.locator('[data-webnoder-boot]').count(), 0);
    await offline.getByText('Offline and no cached workspace is available.', { exact: false }).waitFor();
    assert.deepEqual(errors, []);
    console.log('PASS: missing offline IDE shell is a plain error, not a branded loading page');
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
    await new Promise(resolve => ideServer.close(resolve));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
