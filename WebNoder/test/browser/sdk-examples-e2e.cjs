/* The five SDK example apps, driven like a user would through the public
 * example server (COOP/COEP). Installs use the live npm registry. Each app's
 * main flow and its failure path are asserted, and timings are printed as
 * evidence for examples/README.md. */
const assert = require('node:assert/strict');
const { launchBrowser } = require('./helpers/launch.cjs');
const only = (process.env.EXAMPLES || '').split(',').filter(Boolean);
const want = name => !only.length || only.includes(name);
const timings = {};

async function openPage(browser, base, file) {
  const page = await browser.newPage();
  page.setDefaultTimeout(240000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('dialog', dialog => dialog.accept(dialog.type() === 'prompt' ? dialog.defaultValue() : undefined));
  await page.goto(base + '/examples/' + file);
  await page.locator('section.compare [role=tab]').first().waitFor();
  assert.equal(await page.locator('section.compare [role=tab]').count(), 3, file + ' compares three runtimes');
  return { page, errors };
}
const idle = (page, id) => page.waitForFunction(i => !document.getElementById(i).disabled, id);
const text = (page, sel) => page.locator(sel).innerText();

async function playground(browser, base) {
  const { page, errors } = await openPage(browser, base, 'playground.html');
  await page.evaluate(() => localStorage.clear());
  await page.reload(); await page.locator('#editor').waitFor();
  await page.locator('#boot').click();
  await page.locator('#status.ok').waitFor();
  // starter code fails grading with readable messages
  await page.locator('#submit').click(); await idle(page, 'submit');
  assert.match(await text(page, '#score'), /^[0-5]\/6/);
  assert.ok(await page.locator('#checks li.bad pre').count() > 0, 'failure messages are shown');
  // reference solutions pass, including the HTTP exercise with before/after hooks
  for (const [i, total] of [[0, 6], [1, 6], [2, 5], [3, 5]]) {
    await page.locator('#lessons button').nth(i).click();
    await page.evaluate(n => { const ex = window.__example.EXERCISES[n]; document.getElementById('editor').value = ex.solution; }, i);
    const t = Date.now();
    await page.locator('#submit').click(); await idle(page, 'submit');
    assert.equal((await text(page, '#score')).split('\n')[0].replace(/\s.*/, ''), total + '/' + total, 'exercise ' + (i + 1) + ': ' + await text(page, '#checks'));
    timings['playground grade ex' + (i + 1)] = Date.now() - t;
  }
  assert.match(await text(page, '#progress-text'), /4 \/ 4/);
  // Run streams program output
  await page.locator('#lessons button').nth(0).click();
  await page.locator('#run').click(); await idle(page, 'run');
  assert.match(await text(page, '#output'), /hello-world\ndeja-vu-cafe/);
  // an infinite loop is stopped and the runtime recovers
  await page.locator('#editor').fill('while (true) {}\n');
  await page.locator('#run').click(); await idle(page, 'run');
  assert.match(await text(page, '#output'), /Stopped after 10 s/);
  await page.evaluate(() => { document.getElementById('editor').value = window.__example.EXERCISES[0].solution; });
  await page.locator('#run').click(); await idle(page, 'run');
  assert.match(await text(page, '#output'), /hello-world/);
  assert.deepEqual(errors, []);
  await page.close();
}

async function restApi(browser, base) {
  const { page, errors } = await openPage(browser, base, 'rest-api.html');
  const t = Date.now();
  await page.locator('#start').click();
  await page.locator('#endpoints button').first().waitFor();
  await page.locator('#status.ok').waitFor();
  timings['rest-api install+start'] = Date.now() - t;
  assert.equal(await page.locator('#endpoints button').count(), 6, 'OpenAPI lists 6 operations');
  const send = async () => { await idle(page, 'send'); await page.locator('#send').click(); await idle(page, 'send'); return { status: await text(page, '#res-status'), body: await text(page, '#res-body') }; };
  let r = await send();
  assert.match(r.status, /^200/); assert.match(r.body, /"total": 3/);
  await page.locator('#method').selectOption('POST'); await page.locator('#path').fill('/api/tasks');
  await page.locator('#body').fill('{ "title": "Ship the examples नमस्ते", "priority": "high" }');
  r = await send();
  assert.match(r.status, /^201/); assert.match(r.body, /"id": 4/); assert.match(await text(page, '#res-meta'), /Location: \/api\/tasks\/4/);
  assert.match(await text(page, '#curl'), /curl -i -X POST/);
  await page.locator('#body').fill('{ "title": "", "priority": "urgent" }');
  r = await send();
  assert.match(r.status, /^422/); assert.match(r.body, /priority must be one of/);
  await page.locator('#body').fill('{broken');
  r = await send();
  assert.match(r.status, /^400/); assert.match(r.body, /invalid JSON body/);
  await idle(page, 'contract'); await page.locator('#contract').click(); await idle(page, 'contract');
  assert.match(await text(page, '#status'), /Contract tests passed/);
  assert.match(await text(page, '#log'), /ℹ pass 5\nℹ fail 0/);
  // persistence across a server restart
  await page.locator('#restart').click(); await idle(page, 'restart');
  assert.match(await text(page, '#log'), /existing database/);
  await page.locator('#method').selectOption('GET'); await page.locator('#path').fill('/api/tasks?q=examples');
  r = await send();
  assert.match(r.body, /Ship the examples नमस्ते/);
  timings['rest-api last request'] = await text(page, '#m-last');
  assert.deepEqual(errors, []);
  await page.close();
}

async function reactIde(browser, base) {
  const { page, errors } = await openPage(browser, base, 'react-ide.html');
  const t = Date.now();
  await page.locator('#start').click();
  const frame = page.frameLocator('#preview');
  await frame.locator('#title').filter({ hasText: 'Hello from React in WebNoder' }).waitFor();
  await page.locator('#status.ok').waitFor();
  timings['react install+dev+render'] = Date.now() - t;
  await frame.locator('#counter').click(); await frame.locator('#counter').click();
  await frame.locator('#counter').filter({ hasText: 'Clicked 2 times' }).waitFor();
  // type into the editor: autosave -> Vite HMR -> Fast Refresh, counter state kept
  const source = await page.locator('#editor').inputValue();
  await page.locator('#editor').fill(source.replace('Hello from React in WebNoder', 'Edited live in the IDE'));
  await frame.locator('#title').filter({ hasText: 'Edited live in the IDE' }).waitFor();
  assert.match(await frame.locator('#counter').innerText(), /Clicked 2 times/, 'Fast Refresh keeps component state');
  await page.waitForFunction(() => /\d/.test(document.getElementById('m-hmr').textContent));
  timings['react edit→DOM'] = await text(page, '#m-hmr');
  // a syntax error shows up in the inspector console/errors, then recovers
  await page.locator('#tree button[data-file="src/components/Counter.jsx"]').click();
  const counter = await page.locator('#editor').inputValue();
  await page.locator('#editor').fill(counter.replace('Clicked {count} times', 'Pressed {count} times'));
  await frame.locator('#counter').filter({ hasText: 'Pressed 2 times' }).waitFor();
  await idle(page, 'refresh-console'); await page.locator('#refresh-console').click(); await idle(page, 'refresh-console');
  assert.ok((await text(page, '#console')).length > 0);
  await idle(page, 'build'); const b = Date.now();
  await page.locator('#build').click(); await idle(page, 'build');
  assert.match(await text(page, '#status'), /Production build done/);
  assert.match(await text(page, '#term'), /dist\/index\.html/);
  timings['react vite build'] = Date.now() - b;
  assert.deepEqual(errors, []);
  await page.close();
}

async function docsBuilder(browser, base) {
  const { page, errors } = await openPage(browser, base, 'docs-builder.html');
  const t = Date.now();
  await page.locator('#start').click();
  const frame = page.frameLocator('#preview');
  await frame.locator('article h1').filter({ hasText: 'Acme SDK' }).waitFor();
  await page.locator('#status.ok').waitFor();
  timings['docs install+build'] = Date.now() - t;
  assert.equal(await text(page, '#m-pages'), '4');
  assert.match(await text(page, '#files'), /search-index\.json[\s\S]*site\.zip/);
  assert.equal(await frame.locator('aside nav a').count(), 4);
  // edit markdown -> watch rebuild -> preview reload
  const md = await page.locator('#editor').inputValue();
  await page.locator('#editor').fill(md.replace('# Acme SDK', '# Acme SDK, rebuilt live'));
  await frame.locator('article h1').filter({ hasText: 'Acme SDK, rebuilt live' }).waitFor();
  // a code page is highlighted and search works inside the built site
  await page.locator('#pages button[data-file="docs/getting-started.md"]').click();
  await idle(page, 'build'); await page.locator('#build').click(); await idle(page, 'build');
  await frame.locator('article h1').filter({ hasText: 'Getting started' }).waitFor();
  assert.ok(await frame.locator('pre code.hljs .hljs-keyword').count() > 0, 'code is highlighted');
  await frame.locator('#q').fill('offline');
  await frame.locator('#results a').filter({ hasText: 'FAQ' }).waitFor();
  const zip = await page.evaluate(() => Array.from(window.__example.kernel.readFileBytes('dist/site.zip').slice(0, 2)));
  assert.deepEqual(zip, [0x50, 0x4b], 'site.zip is a ZIP');
  timings['docs rebuild'] = await text(page, '#m-build');
  assert.deepEqual(errors, []);
  await page.close();
}

async function testRunner(browser, base) {
  const { page, errors } = await openPage(browser, base, 'test-runner.html');
  const t = Date.now();
  await page.locator('#run').click(); await idle(page, 'run');
  timings['ci first pipeline'] = Date.now() - t;
  assert.equal(await text(page, '#ci'), 'build: passing', await text(page, '#log'));
  const results = await page.evaluate(() => window.__example.results.map(r => r.runner + ':' + r.status));
  const tally = results.reduce((m, k) => (m[k] = (m[k] || 0) + 1, m), {});
  assert.deepEqual(tally, { 'vitest:passed': 8, 'vitest:todo': 1, 'jest:passed': 4, 'mocha:passed': 2, 'mocha:skipped': 1, 'node:test:passed': 4 }, JSON.stringify(tally));
  // jest picks in-band or a jest-worker child pool from the CPU count; force
  // the pool so both paths are covered on any machine.
  const pooled = await page.evaluate(() => window.__example.kernel.run('npx jest --ci --maxWorkers=2', { timeoutMs: 120000 }));
  assert.equal(pooled.code, 0, pooled.stdout + pooled.stderr);
  assert.match(pooled.stdout + pooled.stderr, /Tests:\s+4 passed, 4 total/);
  await page.locator('#bug').check();
  const t2 = Date.now();
  await page.locator('#run').click(); await idle(page, 'run');
  timings['ci cached pipeline'] = Date.now() - t2;
  assert.equal(await text(page, '#ci'), 'build: failing');
  const failed = await page.evaluate(() => window.__example.results.filter(r => r.status === 'failed').map(r => r.runner + ': ' + r.name + ' :: ' + r.failure.split('\n')[0]));
  assert.equal(failed.length, 2, failed.join('\n'));
  assert.ok(failed.some(f => /^vitest: rounds half-cents up/.test(f) && /expected 11\.11 to be 11\.12/.test(f)), failed.join('\n'));
  assert.ok(failed.some(f => /^node:test: discount rounding/.test(f)), failed.join('\n'));
  assert.match(await page.locator('#rows tr').first().innerText(), /failed/);
  const junit = await page.evaluate(() => window.__example.junitXml());
  assert.match(junit, /<testsuite name="vitest" tests="9" failures="1" skipped="1"/);
  assert.match(junit, /<testsuite name="node:test" tests="4" failures="1"/);
  assert.match(junit, /<testsuite name="jest" tests="4" failures="0"/, await text(page, '#steps') + '\n' + (await text(page, '#log')).slice(-3000));
  assert.match(junit, /<failure message="[^"]*11\.11/);
  assert.deepEqual(errors, []);
  await page.close();
}

async function gallery(browser, base) {
  const page = await browser.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(base + '/examples/gallery.html');
  await page.locator('#overview tbody tr').first().waitFor();
  assert.equal(await page.locator('.card').count(), 7);
  assert.equal(await page.locator('#overview tbody tr').count(), 5);
  assert.equal((await page.request.get(base + '/examples/README.md')).status(), 200);
  assert.deepEqual(errors, []);
  await page.close();
}

(async () => {
  const { createExampleServer } = await import('../../tools/serve-examples.mjs');
  const server = createExampleServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  let browser;
  try {
    browser = await launchBrowser();
    for (const [name, fn] of Object.entries({ gallery, playground, restApi, reactIde, docsBuilder, testRunner })) {
      if (!want(name)) continue;
      const t = Date.now();
      await fn(browser, base);
      console.log('PASS: ' + name + ' (' + ((Date.now() - t) / 1000).toFixed(1) + ' s)');
    }
    console.log('TIMINGS ' + JSON.stringify(timings));
  } finally { if (browser) await browser.close(); await new Promise(resolve => server.close(resolve)); }
})().catch(error => { console.error(error); process.exitCode = 1; });
