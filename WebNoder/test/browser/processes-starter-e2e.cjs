/* The "processes" starter in a real browser: child_process.fork() starts a
 * second virtual process (its own Worker, globals and event loop), the two
 * exchange IPC messages both ways, the child commits a file the parent reads,
 * and the parent reaches the child's HTTP server over virtual loopback.
 *
 * The Node unit harness cannot cover this: its fork() runs the child in the
 * same runtime with IPC acknowledged but not relayed.
 *
 * node test/browser/processes-starter-e2e.cjs
 * Optional WEBNODER_CHROMIUM=/path/to/chromium, PROCESSES_E2E_TIMEOUT_MS=120000.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const vm = require('node:vm');
const { launchBrowser } = require('./helpers/launch.cjs');
const timeout = Number(process.env.PROCESSES_E2E_TIMEOUT_MS || 120000);

/* Starter definitions live in the standalone page; evaluate that one IIFE so
 * the test exercises exactly what users get. */
function loadStarters() {
  const page = fs.readFileSync(path.resolve(__dirname, '../../webnoder-standalone.html'), 'utf8');
  const name = 'WebNoderTemplates';
  const start = page.indexOf('const ' + name + ' = (() => {');
  assert.ok(start >= 0, name + ' not found in webnoder-standalone.html');
  const end = page.indexOf('})();', start);
  const sandbox = { console, JSON, Object, Array, String, Number, Boolean, Math, RegExp, Error, Date, Set, Map, Promise, Symbol, Reflect, encodeURIComponent, decodeURIComponent };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(page.slice(start, end + 5) + '\nglobalThis.' + name + ' = ' + name + ';', sandbox);
  return sandbox[name];
}

(async () => {
  const project = loadStarters().create('processes');
  const files = {};
  for (const [file, entry] of Object.entries(project.files)) {
    if (file.startsWith('/.webnoder') || !entry || entry.d) continue;
    files[file.replace(/^\/project\//, '')] = typeof entry.c === 'string' ? entry.c : Buffer.from(entry.c).toString('utf8');
  }
  assert.ok(files['index.js'] && files['worker.cjs'], 'processes starter must ship index.js and worker.cjs');
  const bundle = fs.readFileSync(path.resolve(__dirname, '../../o/embed/webnoder-kernel.js'));
  const server = http.createServer((req, res) => {
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    if (req.url === '/kernel.js') { res.setHeader('content-type', 'text/javascript'); res.end(bundle); }
    else { res.setHeader('content-type', 'text/html; charset=utf-8'); res.end('<!doctype html><script src="/kernel.js"></script>'); }
  });
  await new Promise(resolve => server.listen(0, '0.0.0.0', resolve));
  const began = Date.now();
  const log = text => console.log('[processes-browser]', text);
  let browser;
  let page;
  try {
    browser = await launchBrowser();
    page = await browser.newPage();
    await page.goto('http://127.0.0.1:' + server.address().port);
    const result = await page.evaluate(async ({ timeout, files }) => {
      window.terminal = '';
      const kernel = window.kernel = WebNoderKernel.create({ storageNamespace: 'processes-starter-e2e' });
      kernel.on('stdout', e => { window.terminal += e.data; });
      kernel.on('stderr', e => { window.terminal += e.data; });
      await kernel.whenReady();
      await kernel.setFiles(files);
      let failure = null;
      /* The parent keeps running (it owns the child), so `npm start` is not awaited. */
      kernel.run('npm start', { timeoutMs: timeout }).then(r => { if (r.code) failure = 'npm start exited ' + r.code + ': ' + (r.stdout + r.stderr).slice(-2000); }, e => { failure = e.message; });
      const plain = () => window.terminal.replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '');
      for (const deadline = Date.now() + timeout; !/Cross-process HTTP:[\s\S]*Open Processes/.test(plain()); ) {
        if (failure) throw new Error(failure);
        if (/TypeError|Error:/.test(plain())) throw new Error('starter failed:\n' + plain().slice(-2000));
        if (Date.now() > deadline) throw new Error('starter did not finish:\n' + plain().slice(-2000));
        await new Promise(r => setTimeout(r, 250));
      }
      const state = await kernel.http('http://localhost:3000/api/state');
      /* readFile reads the host mirror; worker writes sync back asynchronously. */
      let shared = null;
      for (const until = Date.now() + 10000; !(shared = kernel.readFile('/project/result.json')) && Date.now() < until; ) await new Promise(r => setTimeout(r, 200));
      return { out: plain(), stateStatus: state.status, state: String(state.body), shared };
    }, { timeout, files });
    const out = result.out;
    log('terminal:\n' + out.slice(-1500));
    const pids = /Shell PID (\d+) → child PID (\d+)/.exec(out);
    assert.ok(pids, 'child must report ready over IPC with its pid');
    assert.notEqual(pids[1], pids[2], 'parent and child must be different processes');
    assert.match(out, /Shell still responsive ✓/, 'parent event loop must keep running while the child computes');
    assert.match(out, /Read the committed shared file:/, 'parent must read the file the child committed');
    const committed = JSON.parse(result.shared);
    assert.equal(String(committed.pid), pids[2], 'result.json must be written by the child');
    assert.equal(String(committed.ppid), pids[1], 'child ppid must be the parent pid');
    assert.ok(committed.iterations > 0 && committed.milliseconds >= 900);
    assert.equal(result.stateStatus, 200);
    const state = JSON.parse(result.state);
    assert.equal(state.state, 'complete');
    assert.equal(String(state.pid), pids[2]);
    assert.doesNotMatch(out, /Child exited/, 'the child must stay alive serving HTTP');
    log('PASS: fork + two-way IPC + shared file + cross-process HTTP (parent ' + pids[1] + ', child ' + pids[2] + ', ' + Math.round((Date.now() - began) / 1000) + 's)');
    /* A message sent right after fork(), before the child has run a line, must
     * reach the child's process.on('message') (vitest's forks pool and
     * jest-worker handshake this way), also when the parent was started with
     * node -e and passes execArgv on, and with serialization: 'advanced'. */
    const early = await page.evaluate(async () => {
      // `npm start` above keeps serving; use a fresh kernel.
      window.kernel.destroy();
      const kernel = window.kernel = WebNoderKernel.create({ storageNamespace: 'processes-early-ipc-e2e' });
      await kernel.whenReady();
      await kernel.setFiles({
        'early-child.cjs': "process.on('message', m => { process.send({ echo: m, argv: process.argv.slice(2), execArgv: process.execArgv }); process.exit(0); });",
        'early-parent.cjs': "const c = require('child_process').fork('early-child.cjs', ['x'], { serialization: 'advanced', execArgv: ['--no-warnings'] }); c.on('message', m => console.log('EARLY ' + JSON.stringify(m))); c.on('exit', code => console.log('EXIT ' + code)); c.send({ hi: 1 });",
      });
      const viaFile = await kernel.run('node early-parent.cjs', { timeoutMs: 20000 });
      const viaEval = await kernel.run(`node --no-deprecation -e "const c=require('child_process').fork('early-child.cjs');c.on('message',m=>console.log('EARLY '+JSON.stringify(m)));c.send(2)"`, { timeoutMs: 20000 });
      // tinypool's call shape: no args array, options in the third slot
      const undefinedArgs = await kernel.run(`node -e "const c=require('child_process').fork('early-child.cjs',undefined,{execArgv:['--trace-warnings'],stdio:'pipe'});c.on('message',m=>console.log('EARLY '+JSON.stringify(m)+' piped='+!!c.stdout));c.send(3)"`, { timeoutMs: 20000 });
      return { viaFile: viaFile.code + ' ' + viaFile.stdout + viaFile.stderr, viaEval: viaEval.code + ' ' + viaEval.stdout + viaEval.stderr, undefinedArgs: undefinedArgs.code + ' ' + undefinedArgs.stdout + undefinedArgs.stderr };
    });
    assert.match(early.viaFile, /^0 [\s\S]*EARLY \{"echo":\{"hi":1\},"argv":\["x"\],"execArgv":\["--no-warnings"\]\}[\s\S]*EXIT 0/, early.viaFile);
    // the child inherits the parent's options, minus -e and its code (Node does the same)
    assert.match(early.viaEval, /^0 [\s\S]*EARLY \{"echo":2,"argv":\[\],"execArgv":\["--no-deprecation"\]\}/, early.viaEval);
    assert.match(early.undefinedArgs, /^0 [\s\S]*EARLY \{"echo":3,"argv":\[\],"execArgv":\["--trace-warnings"\]\} piped=true/, early.undefinedArgs);
    log('PASS: early IPC message after fork(), execArgv forwarded and inherited, fork(file, undefined, options)');
  } finally {
    if (page) await page.evaluate(() => window.kernel && window.kernel.destroy()).catch(() => {});
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
