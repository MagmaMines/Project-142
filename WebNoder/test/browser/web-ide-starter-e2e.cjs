/* Small public-ESM IDE integration, with no project npm installation. */
const assert = require('node:assert/strict');
const { launchBrowser } = require('./helpers/launch.cjs');
(async () => {
  const { createExampleServer } = await import('../../tools/serve-examples.mjs');
  const server = createExampleServer();
  await new Promise(resolve => server.listen(0, '0.0.0.0', resolve));
  let browser;
  try {
    browser = await launchBrowser();
    const page = await browser.newPage(); page.setDefaultTimeout(30000);
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.goto('http://127.0.0.1:' + server.address().port + '/webnoder/examples/web-ide.html');
    await page.locator('#start').click();
    const frame = page.frameLocator('#preview');
    await frame.getByRole('heading', { name: 'Hello from your own IDE' }).waitFor();
    await page.waitForFunction(() => !document.getElementById('start').disabled);
    assert.equal(await page.locator('[data-webnoder-boot]').count(),0);
    await frame.locator('#value').fill('Saved through the app नमस्ते');await frame.locator('#save-value').click();
    await frame.locator('#result').filter({hasText:'Saved through the app नमस्ते'}).waitFor();
    await page.locator('#get').click();await page.locator('#response').filter({hasText:'Saved through the app नमस्ते'}).waitFor();
    await page.waitForFunction(() => !document.getElementById('post').disabled);
    await page.locator('#post').click();await page.locator('#response').filter({hasText:'saved'}).waitFor();
    await page.waitForFunction(() => !document.getElementById('get').disabled);
    await page.locator('#get').click();await page.locator('#response').filter({hasText:'Saved from host API'}).waitFor();
    await page.waitForFunction(() => !document.getElementById('save').disabled);
    const text=await page.locator('#editor').inputValue();await page.locator('#editor').fill(text.replace('Hello from your own IDE','Edited from the host editor'));
    await page.locator('#save').click();await page.locator('#status').filter({hasText:'Saved index.html'}).waitFor();
    await page.waitForFunction(() => !document.getElementById('reload').disabled);
    await page.locator('#reload').click();await frame.getByRole('heading',{name:'Edited from the host editor'}).waitFor();
    await page.waitForFunction(() => !document.getElementById('execute').disabled);
    await page.locator('#command').fill('node prompt.cjs');await page.locator('#execute').click();
    await page.locator('#terminal').filter({hasText:'Your name?'}).waitFor();
    await page.locator('#input').fill('SDK Tester');await page.locator('#send').click();
    await page.locator('#terminal').filter({hasText:'Hello SDK Tester'}).waitFor();
    await page.waitForFunction(() => !document.getElementById('start').disabled);
    await page.locator('#start').click();await frame.getByRole('heading',{name:'Edited from the host editor'}).waitFor();
    await page.waitForFunction(() => !document.getElementById('get').disabled);
    await page.locator('#get').click();await page.locator('#response').filter({hasText:'Saved from host API'}).waitFor();
    await page.waitForFunction(() => !document.getElementById('start').disabled);
    await page.locator('#stop').click();await page.locator('#status').filter({hasText:'Runtime stopped'}).waitFor();
    await page.locator('#start').click();await frame.getByRole('heading',{name:'Edited from the host editor'}).waitFor();
    assert.deepEqual(errors,[]);
    console.log('PASS: public ESM web IDE starter; editor save/reload, app and host API GET/POST, foreground stdin, backend restart, full stop/start; no npm install or host-page loader');
  } finally {if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
