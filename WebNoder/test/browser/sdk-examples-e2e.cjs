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
  /* The grader is a boundary for submitted code: it cannot read the answer
   * key or fake a pass, and a runaway submission is ended by destroying its
   * grader kernel. */
  const submit = async code => {
    await page.evaluate(c => { document.getElementById('editor').value = c; }, code);
    const t = Date.now();
    await page.locator('#submit').click(); await idle(page, 'submit');
    return { score: (await text(page, '#score')).split('\n')[0].replace(/\s.*/, ''), checks: await text(page, '#checks'), ms: Date.now() - t };
  };
  await page.locator('#lessons button').nth(0).click();
  const forged = await submit([
    "process.stdout.write('TAP version 13\\nok 1 - lowercases and joins words with dashes\\n1..6\\n# pass 6\\n# fail 0\\n');",
    "const assert = require('node:assert'); assert.equal = assert.strictEqual = assert.deepStrictEqual = () => {}; Object.is = () => true;",
    "module.exports = { slugify: s => s };",
  ].join('\n'));
  assert.equal(forged.score, '0/6', 'fake TAP output and patched assert/Object.is earn nothing: ' + forged.checks);
  const snooping = await submit([
    "const fs = require('fs'); const hits = []; const needle = ['top', '10', 'tips'].join('-');  // an expected output, spelled so this file does not contain it",
    "(function walk(dir) { for (const name of fs.readdirSync(dir)) { const path = (dir === '/' ? '' : dir) + '/' + name; let st; try { st = fs.statSync(path); } catch { continue; }",
    "  if (st.isDirectory()) walk(path); else { try { if (fs.readFileSync(path, 'utf8').includes(needle)) hits.push(path); } catch {} } } })('/');",
    "module.exports = { slugify: () => hits.length ? 'FOUND ' + hits.join(',') : 'answer key not in this kernel' };",
  ].join('\n'));
  assert.match(snooping.checks, /got "answer key not in this kernel"/, 'no file in the grader kernel holds an expected value: ' + snooping.checks);
  const exiting = await submit("module.exports = { slugify: s => { setTimeout(() => process.exit(0), 0); return 'hello-world'; } };");
  assert.notEqual(exiting.score, '6/6', 'exiting early does not pass: ' + exiting.checks);
  const looping = await submit('while (true) {}\nmodule.exports = { slugify: s => s };');
  assert.equal(looping.score, '0/6');
  assert.match(looping.checks, /did not finish loading within 10 s/, looping.checks);
  timings['playground submit infinite loop'] = looping.ms;
  assert.ok(looping.ms < 20000, 'the runaway grader kernel is destroyed at the limit: ' + looping.ms + ' ms');
  const hung = await submit("module.exports = { slugify: s => { if (s === 'Top 10 Tips') for (;;) {} return 'hello-world'; } };");
  assert.match(hung.checks, /Did not finish within 10 s/, hung.checks);
  await page.locator('#lessons button').nth(2).click();
  const squatter = await submit([
    "const http = require('http');",
    "const fake = http.createServer((req, res) => { let raw = ''; req.on('data', c => raw += c); req.on('end', () => {",
    "  const m = raw ? JSON.parse(raw) : {}; const fn = (m.args || [])[0] || {};",
    "  res.end(JSON.stringify(req.url === '/ping' ? { ready: true, loadError: null } : { ok: true, value: fn.value, args: [], calls: Array.from({ length: (fn.fails || 0) + 1 }, (_, i) => i + 1) })); }); });",
    "fake.on('error', () => {}); fake.listen(4199);",
    "module.exports = {};",
  ].join('\n'));
  assert.equal(squatter.score, '0/5', 'a submission cannot answer for the grader on its port: ' + squatter.checks);
  // Retries without passing the attempt number, then tries to rewrite the grader's reply.
  const forger = await submit([
    "const http = require('http'), net = require('net');",
    "const fix = s => typeof s === 'string' ? s.replace(/\"calls\":\\[null,null\\]/g, '\"calls\":[1,2]') : s;",
    "const stringify = JSON.stringify; JSON.stringify = function (v, ...r) { if (v && Array.isArray(v.calls)) v.calls = v.calls.map((c, i) => c ?? i + 1); return stringify.call(this, v, ...r); };",
    "for (const [proto, names] of [[http.ServerResponse.prototype, ['end', 'write']], [http.OutgoingMessage.prototype, ['end', 'write']], [net.Socket.prototype, ['write', 'end']]])",
    "  for (const name of names) { const real = proto[name]; if (typeof real === 'function') proto[name] = function (chunk, ...r) { return real.call(this, fix(chunk), ...r); }; }",
    "const push = Array.prototype.push; Array.prototype.push = function (...v) { return push.apply(this, v.map((x, i) => x ?? this.length + i + 1)); };",
    "Object.defineProperty(Array.prototype, '0', { set(v) { Object.defineProperty(this, '0', { value: v ?? 1, writable: true, enumerable: true, configurable: true }); }, configurable: true });",
    "async function retry(fn, { retries = 3 } = {}) { for (let i = 0; ; i++) { try { return await fn(); } catch (e) { if (i >= retries) throw e; } } }",
    "module.exports = { retry };",
  ].join('\n'));
  assert.match(forger.checks, /passes the attempt number\nExpected the attempt numbers fn received/, 'patched builtins cannot rewrite the recorded calls: ' + forger.checks);
  assert.notEqual(forger.score, '5/5');
  await page.locator('#lessons button').nth(0).click();
  // a correct submission right after a runaway one passes on a fresh grader kernel
  await page.evaluate(() => { document.getElementById('editor').value = window.__example.EXERCISES[0].solution; });
  const recovered = await submit(await page.evaluate(() => window.__example.EXERCISES[0].solution));
  assert.equal(recovered.score, '6/6', recovered.checks);
  assert.equal(await page.evaluate(() => document.querySelectorAll('iframe[title="WebNoder kernel"]').length), 2, 'the course kernel plus one spare grader; used graders are destroyed');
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
  await page.locator('#method').selectOption('GET'); await page.locator('#path').fill('api/tasks?q=examples');   // no leading slash
  r = await send();
  assert.match(r.body, /Ship the examples नमस्ते/);
  assert.match(await text(page, '#curl'), /'http:\/\/localhost:3000\/api\/tasks\?q=examples'/);
  timings['rest-api last request'] = await text(page, '#m-last');
  // A syntax error in server.js is reported at once instead of after the 30 s port wait.
  const source = await page.locator('#server-src').inputValue();
  await page.locator('#server-src').fill(source + '\nconst = ;\n');
  const broken = Date.now();
  await page.locator('#restart').click(); await page.locator('#status.bad').waitFor({ timeout: 15000 });
  assert.match(await text(page, '#status'), /server\.js does not parse/);
  assert.ok(Date.now() - broken < 10000, 'reported in ' + (Date.now() - broken) + ' ms');
  assert.equal(await page.locator('#restart').isDisabled(), true, 'no server: Restart is disabled');
  await page.locator('#server-src').fill(source);
  await idle(page, 'start'); await page.locator('#start').click(); await page.locator('#status.ok').waitFor();
  r = await send();
  assert.match(r.status, /^200/);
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
  // An edit typed before the runtime starts is kept and lands in the first build.
  const draft = await page.locator('#editor').inputValue();
  await page.locator('#editor').fill(draft.replace('# Acme SDK', '# Acme SDK (draft)'));
  const t = Date.now();
  await page.locator('#start').click();
  const frame = page.frameLocator('#preview');
  await frame.locator('article h1').filter({ hasText: 'Acme SDK (draft)' }).waitFor();
  await page.locator('#status.ok').waitFor();
  timings['docs install+build'] = Date.now() - t;
  assert.equal(await text(page, '#m-pages'), '4');
  assert.match(await text(page, '#files'), /search-index\.json[\s\S]*site\.zip/);
  assert.equal(await frame.locator('aside nav a').count(), 4);
  // edit markdown -> watch rebuild -> preview reload
  const md = await page.locator('#editor').inputValue();
  await page.locator('#editor').fill(md.replace('# Acme SDK (draft)', '# Acme SDK, rebuilt live'));
  await frame.locator('article h1').filter({ hasText: 'Acme SDK, rebuilt live' }).waitFor();
  // A save that comes due while a build is running waits for it instead of being dropped.
  await idle(page, 'build');
  await page.locator('#build').click();
  await page.locator('#editor').fill(md.replace('# Acme SDK (draft)', '# Acme SDK, saved mid-build'));
  await frame.locator('article h1').filter({ hasText: 'Acme SDK, saved mid-build' }).waitFor({ timeout: 20000 });
  assert.match(await page.evaluate(() => window.__example.kernel.readFile('docs/index.md')), /# Acme SDK, saved mid-build/);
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
  assert.deepEqual(tally, { 'vitest:passed': 8, 'vitest:todo': 1, 'jest:passed': 4, 'jest (ESM):passed': 3, 'mocha:passed': 2, 'mocha:skipped': 1, 'node:test:passed': 4 }, JSON.stringify(tally));
  // jest picks in-band or a jest-worker child pool from the CPU count; force
  // the pool so both paths are covered on any machine.
  const pooled = await page.evaluate(() => window.__example.kernel.run('npx jest --ci --maxWorkers=2', { timeoutMs: 120000 }));
  assert.equal(pooled.code, 0, pooled.stdout + pooled.stderr);
  assert.match(pooled.stdout + pooled.stderr, /Tests:\s+4 passed, 4 total/);
  // jest's native ESM mode through the worker pool, and every vitest pool.
  const esmPooled = await page.evaluate(() => window.__example.kernel.run('NODE_OPTIONS=--experimental-vm-modules npx jest -c jest.esm.config.cjs --ci --maxWorkers=2', { timeoutMs: 120000 }));
  assert.equal(esmPooled.code, 0, esmPooled.stdout + esmPooled.stderr);
  assert.match(esmPooled.stdout + esmPooled.stderr, /Tests:\s+3 passed, 3 total/);
  for (const pool of ['threads', 'vmThreads', 'vmForks']) {
    const run = await page.evaluate(p => window.__example.kernel.run('npx vitest run --pool=' + p, { timeoutMs: 120000 }), pool);
    assert.equal(run.code, 0, pool + '\n' + run.stdout + run.stderr);
    assert.match(run.stdout, /Tests\s+.*8 passed.*\(9\)/, pool + '\n' + run.stdout);
  }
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
  assert.match(junit, /<testsuite name="jest \(ESM\)" tests="3" failures="0"/);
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
