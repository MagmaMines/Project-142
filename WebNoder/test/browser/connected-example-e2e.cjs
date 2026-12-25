/* Real connected example acceptance: React -> Vite -> Express -> SQLite WASM,
 * independent background JS, terminal commands, HMR and process restart. */
const assert = require('node:assert/strict');
const { launchBrowser, browserName } = require('./helpers/launch.cjs');
(async () => {
 const { createExampleServer } = await import('../../tools/serve-examples.mjs');
 const server = createExampleServer();
 await new Promise(resolve => server.listen(0, '0.0.0.0', resolve));
 let browser;
 try {
  browser = await launchBrowser();
  const page = await browser.newPage(); page.setDefaultTimeout(90000);
  page.on('pageerror', e=>console.error('[example page]',e.message));
  page.on('console', m=>{if(m.type()==='error')console.error('[example console]',m.text().slice(0,1500));});
  await page.goto('http://127.0.0.1:'+server.address().port+'/examples/index.html');
  await page.locator('#start').click();
  await page.waitForFunction(()=>!document.querySelector('#launch').disabled,null,{timeout:180000});
  console.log('PASS example: installed genuine dependencies');
  await page.locator('#launch').click();
  await page.waitForFunction(()=>document.querySelector('#notice').textContent.startsWith('Connected:'),null,{timeout:120000}).catch(async e=>{throw new Error(e.message+'\n'+await page.locator('#notice').textContent()+'\n'+(await page.locator('#terminal').textContent()).slice(-6000));});
  const frame = page.frameLocator('#preview');
  await frame.locator('#app-title').waitFor();
  const note = "SQLite नमस्ते 🌍 '); DROP TABLE notes; --";
  await frame.locator('#note').fill(note); await frame.locator('#add-note').click();
  await frame.locator('#notes').filter({hasText:note}).waitFor();
  const first = await page.evaluate(()=>kernel.httpJson('http://localhost:3000/api/notes'));
  assert.equal(first.notes[0].text,note);
  const sqlite = await page.evaluate(()=>Array.from(kernel.readFileBytes('data.sqlite') || []));
  assert.equal(Buffer.from(sqlite).subarray(0,16).toString(),'SQLite format 3\0');
  console.log('PASS example: React -> Vite proxy -> Express -> parameterized SQLite WASM insert, Unicode, database export');
  await page.locator('#command').fill('node -e "console.log(6*7)"'); await page.locator('#execute').click();
  await page.waitForFunction(()=>!document.querySelector('#execute').disabled);
  assert.ok((await page.locator('#terminal').textContent()).includes('42'));
  await page.waitForFunction(async firstTick=>(await kernel.httpJson('http://localhost:3000/api/notes')).tick>firstTick,first.tick,{timeout:15000});
  console.log('PASS example: background JavaScript survives subsequent terminal commands');
  await page.locator('#command').fill('node prompt.cjs'); await page.locator('#execute').click();
  await page.waitForFunction(()=>document.querySelector('#terminal').textContent.includes('Your name?'));
  await page.locator('#command').fill('Runtime user'); await page.locator('#input').click();
  await page.waitForFunction(()=>document.querySelector('#terminal').textContent.includes('INPUT_OK Runtime user'));
  await page.waitForFunction(()=>!document.querySelector('#execute').disabled);
  console.log('PASS example: interactive stdin/readline through SDK terminal');
  const invalid = await page.evaluate(()=>kernel.http('http://localhost:3000/api/notes',{method:'POST',headers:{'content-type':'application/json'},body:'{"text":""}'}));
  assert.equal(invalid.status,400);
  await page.locator('#editor').fill((await page.locator('#editor').inputValue()).replace('Your connected workspace','LIVE_EDIT_OK'));
  await page.locator('#save').click(); await frame.locator('#app-title').filter({hasText:'LIVE_EDIT_OK'}).waitFor();
  console.log('PASS example: editor Save triggers React HMR');
  await page.evaluate(async()=>{
    await kernel.writeFile('src/cycle-a.js', 'import {read} from "./cycle-b.js"; export let value=1; export function bump(){ value++; } export {read};');
    await kernel.writeFile('src/cycle-b.js', 'import {value} from "./cycle-a.js"; export function read(){ return value; }');
  });
  // A cycle among modules first imported after page start needs a late import
  // map. Engines that allow only one map per document (Firefox; emulated with
  // WEBNODER_EMULATE_SINGLE_IMPORT_MAP=1) report it as a documented gap instead.
  const cycle = await frame.locator('body').evaluate(async()=>{try{const a=await window.__webnoderDynamicImport('/src/cycle-a.js');const before=a.read();a.bump();return [before,a.read()];}catch(error){return String(error&&error.message||error);}});
  const singleMapEngine = browserName() === 'firefox' || process.env.WEBNODER_EMULATE_SINGLE_IMPORT_MAP === '1';
  if (Array.isArray(cycle) || !singleMapEngine) assert.deepEqual(cycle,[1,2]);
  else assert.match(cycle, /circular import of \/src\/cycle-(a|b)\.js among modules first loaded after page start is not supported in this browser/, 'cycle result: ' + cycle);
  console.log(Array.isArray(cycle) ? 'PASS example: cyclic preview module exports and live bindings' : 'PASS example: late module cycle reported as the documented single-import-map gap');
  await page.locator('#restart').click();
  await page.waitForFunction(()=>!document.querySelector('#restart').disabled,null,{timeout:120000});
  await frame.locator('#notes').filter({hasText:note}).waitFor();
  console.log('PASS example: SQLite data survives process stop/restart');
  await page.locator('#request').click(); await page.locator('#response').filter({hasText:'SQLite WASM'}).waitFor();
  await page.locator('#stop').click(); await page.waitForFunction(()=>kernel.ports.length===0);
  console.log('PASS example: SDK HTTP client and process-tree stop');
  await page.waitForFunction(()=>!document.querySelector('#checkpoint').disabled);
  await page.locator('#checkpoint').click();
  await page.locator('#checkpointStatus').filter({hasText:'Saved revision 1'}).waitFor();
  await page.reload();
  await page.locator('#start').click();
  await page.waitForFunction(()=>!document.querySelector('#launch').disabled,null,{timeout:180000});
  await page.locator('#launch').click();
  await frame.locator('#notes').filter({hasText:note}).waitFor({timeout:120000});
  assert.equal((await page.evaluate(()=>kernel.httpJson('http://localhost:3000/api/notes'))).notes[0].text,note);
  console.log('PASS example: explicit quiesced IndexedDB checkpoint restores actual SQLite rows and source after full host reload/reinstall');

 } finally { if(browser)await browser.close(); await new Promise(resolve=>server.close(resolve)); }
})().catch(e=>{console.error(e);process.exitCode=1;});
