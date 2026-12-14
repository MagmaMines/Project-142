/* Visible IDE Run target + embedded-preview interaction, with live reload ON.
 * Covers customized Express template scripts, not SDK-only launch.
 * LD_LIBRARY_PATH=/tmp/chromium-libs/lib npm run e2e:ide-input
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { launchBrowser, waitForIdeReady, visible, typeInFrame } = require('./helpers/launch.cjs');
(async () => {
  const shell = fs.readFileSync(path.resolve(__dirname, '../../o/site/index.html'));
  const server = http.createServer((req, res) => {
    res.setHeader('content-type', req.url === '/coi-sw.js' ? 'text/javascript' : 'text/html');
    res.statusCode = req.url === '/coi-sw.js' ? 404 : 200;
    res.end(req.url === '/coi-sw.js' ? 'No service worker' : shell);
  });
  await new Promise(resolve => server.listen(0, '0.0.0.0', resolve));
  let browser;
  try {
    browser = await launchBrowser();
    const page = await browser.newPage();
    page.setDefaultTimeout(30000);
    page.on('pageerror', e => console.error('[IDE page]', e.message));
    await page.addInitScript(() => { try { localStorage.setItem('webnoder-welcome-v1', '1'); localStorage.removeItem('webnoder-live-reload'); } catch {} });
    await page.goto('http://127.0.0.1:' + server.address().port);
    await waitForIdeReady(page, 30000);
    await page.evaluate(async () => {
      await WebNoder.newProject('express-native');
      WebNoder.write('package.json', JSON.stringify({ name: 'custom-express', private: true, scripts: { predev: 'node predev.js', dev: 'node server.js' }, dependencies: { express: '5.1.0' } }));
      // Keeping an old template entry must not silently launch that file.
      WebNoder.write('server.cjs', "throw new Error('STALE_TEMPLATE_ENTRY_MUST_NOT_RUN');");
      WebNoder.write('predev.js', "require('node:fs').writeFileSync('/project/predev.txt','PREDEV_OK');");
      const html = `<!doctype html><html><body>
<input id="draft" aria-label="Draft"><textarea id="memo" aria-label="Memo"></textarea>
<form id="form"><input id="name" aria-label="Name" required><button id="send">Save</button></form><output id="saved"></output>
<form id="native" action="/native" method="post"><input name="note" value="nativepost"><button id="nativeSend">Native submit</button></form>
<a id="ownedLink" href="/missing">App link</a><output id="linkStatus"></output>
<script>
window.documentId = Math.random();
document.querySelector('#form').onsubmit = async event => {
 event.preventDefault();
 const value = document.querySelector('#name').value;
 const response = await fetch('/api/value', {method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({value})});
 document.querySelector('#saved').textContent = (await response.json()).value;
};
document.querySelector('#ownedLink').onclick = event => {event.preventDefault();document.querySelector('#linkStatus').textContent='LINK_HANDLED';};
</script></body></html>`;
      WebNoder.write('server.js', `const express=require('express'),fs=require('node:fs');
if(fs.readFileSync('/project/predev.txt','utf8')!=='PREDEV_OK')throw new Error('predev did not run');
const app=express();app.use(express.json());app.use(express.urlencoded({extended:false}));
app.get('/',(req,res)=>res.send(${JSON.stringify(html)}));
app.post('/api/value',(req,res)=>{fs.writeFileSync('/project/value.txt',req.body.value);res.json({value:req.body.value});});
app.post('/native',(req,res)=>res.status(req.body.note==='nativepost'?200:400).send('<p id="nativeResult">NATIVE_FORM_OK</p>'));
app.listen(3100);setInterval(()=>fs.writeFileSync('/project/heartbeat.txt',String(Date.now())),850);`);
      document.querySelector('#runTarget').value = 'npm run dev';
      document.querySelector('#runTarget').dispatchEvent(new Event('change'));
    });
    await page.locator('#run').click();
    await page.waitForFunction(() => WebNoder.status().ports.includes(3100), null, { timeout: 90000 }).catch(async error => { throw new Error(error.message + '\n' + await page.evaluate(() => WebNoder.terminalText())); });
    assert.ok((await page.evaluate(() => WebNoder.terminalText())).includes('npm run dev'), 'UI Run executes the selected script');
    const frame = page.frameLocator('#preview');
    await visible(frame.locator('#draft'), { frame: '#preview', page });
    assert.equal(await page.locator('#liveReload').getAttribute('aria-pressed'), 'true', 'test uses live reload ON');
    await typeInFrame(frame.locator('#draft'), 'Typed inside the embedded iframe', { page, frame: '#preview', delay: 40 });
    assert.equal(await frame.locator('#draft').inputValue(), 'Typed inside the embedded iframe');
    await typeInFrame(frame.locator('#memo'), 'Textarea keyboard input', { page, frame: '#preview' });
    assert.equal(await frame.locator('#memo').inputValue(), 'Textarea keyboard input');
    const documentId = await frame.locator('body').evaluate(() => window.documentId);
    await frame.locator('#name').fill('Saved from iframe नमस्ते');
    await frame.locator('#send').click();
    await frame.locator('#saved').filter({ hasText: 'Saved from iframe नमस्ते' }).waitFor();
    await frame.locator('#ownedLink').click();
    assert.equal(await frame.locator('#linkStatus').textContent(), 'LINK_HANDLED');
    assert.equal(await frame.locator('body').evaluate(() => window.documentId), documentId, 'app-owned form/link events must not replace the document');
    console.log('PASS: visible UI npm run dev honors customized entry + predev; iframe keyboard/textarea, JS form POST and app-owned link');

    await frame.locator('#nativeSend').click();
    await frame.locator('#nativeResult').filter({ hasText: 'NATIVE_FORM_OK' }).waitFor();
    await page.evaluate(() => { document.querySelector('#previewPath').value = '/'; return WebNoder.preview(); });
    await frame.locator('#name').fill('After preview reload'); await frame.locator('#name').press('Enter');
    await frame.locator('#saved').filter({ hasText: 'After preview reload' }).waitFor();
    console.log('PASS: unhandled native form uses virtual navigation; manual preview reload preserves JS form support and Enter submission');

    const popupPromise = page.waitForEvent('popup');
    await page.locator('#nativeOpenPreview').click();
    const popup = await popupPromise;
    const popFrame = popup.frameLocator('#f');
    await typeInFrame(popFrame.locator('#draft'), 'Arrow preview also accepts typing', { page: popup, frame: '#f', delay: 10 });
    assert.equal(await popFrame.locator('#draft').inputValue(), 'Arrow preview also accepts typing');
    await popup.close();
    console.log('PASS: embedded and arrow-opened previews both accept real keyboard input');
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
