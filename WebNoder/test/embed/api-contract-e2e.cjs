/* SDK API contract walk: every public WebNoderKernel method, getter, event and
 * documented error code, called the way an integrator would, on a blank
 * third-party page that loads only o/embed/webnoder-kernel.js.
 *
 *   LD_LIBRARY_PATH=/tmp/chromium-libs/lib node test/embed/api-contract-e2e.cjs
 *
 * Complements embed-e2e.cjs (the 19 end-to-end scenarios). Each step is
 * reported separately; the process exits 1 if any step fails.
 */
const fs = require('fs');
const http = require('http');
const path = require('path');
const { launchBrowser } = require('../browser/helpers/launch.cjs');

const root = path.resolve(__dirname, '..', '..');
const bundle = fs.readFileSync(path.join(root, 'o', 'embed', 'webnoder-kernel.js'));
const PAGE = '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Third-party host</title></head><body><main id="host"></main><script src="/webnoder-kernel.js"></script></body></html>';

(async () => {
  const server = http.createServer((req, res) => {
    if (req.url.startsWith('/webnoder-kernel.js')) { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(bundle); return; }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(PAGE);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await launchBrowser();
  const page = await browser.newPage();
  page.setDefaultTimeout(180000);
  page.on('pageerror', error => console.error('[page error]', String(error).slice(0, 300)));
  await page.goto('http://127.0.0.1:' + server.address().port + '/');
  await page.waitForFunction(() => window.WebNoderKernel);

  const results = [];
  async function step(name, fn, arg) {
    const started = Date.now();
    try {
      const limit = Number(process.env.API_CONTRACT_STEP_TIMEOUT_MS || 240000);
      let timer;
      const detail = await Promise.race([
        page.evaluate(fn, arg),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('step timed out after ' + limit + ' ms (call never settled)')), limit); }),
      ]).finally(() => clearTimeout(timer));
      results.push({ name, ok: true, detail, ms: Date.now() - started });
      console.log('PASS  ' + name + (detail ? ' — ' + String(detail).slice(0, 150) : ''));
    } catch (error) {
      results.push({ name, ok: false, detail: error.message });
      console.log('FAIL  ' + name + ' — ' + String(error.message).split('\n')[0].slice(0, 300));
    }
  }
  // Helpers installed in the page.
  await page.evaluate(() => {
    window.must = (cond, message) => { if (!cond) throw new Error(message); };
    window.rejectsWith = async (promise, code, label) => {
      try { await promise; } catch (error) { if (error && (error.code === code || error.name === code)) return code; throw new Error(label + ': expected ' + code + ', got ' + (error && (error.code || error.name)) + ' ' + (error && error.message)); }
      throw new Error(label + ': expected ' + code + ', but it resolved');
    };
    window.throwsWith = (fn, code, label) => {
      try { fn(); } catch (error) { if (error && (error.code === code || error.name === code)) return code; throw new Error(label + ': expected ' + code + ', got ' + (error && (error.code || error.name))); }
      throw new Error(label + ': expected ' + code + ', but it returned');
    };
  });

  // ---- Exports ---------------------------------------------------------------
  await step('exports: version, constructors, helpers, error classes', () => {
    const W = WebNoderKernel;
    for (const name of ['version', 'create', 'WebNoderKernel', 'WorkspaceStore', 'createBackup', 'validateBackup', 'VirtualCookieJar', 'PreviewInspector', 'PreviewNotAttachedError', 'PreviewInspectionTimeoutError', 'PreviewAgentUnavailableError', 'normalisePath', 'capabilities']) must(name in W, 'missing export ' + name);
    must(Object.isFrozen(W), 'API object is frozen');
    return 'v' + W.version;
  });
  await step('capabilities() and normalisePath()', () => {
    const caps = WebNoderKernel.capabilities();
    for (const key of ['worker', 'blob', 'iframe', 'webassembly', 'indexedDB', 'webCrypto', 'serviceWorker', 'crossOriginIsolated', 'decompressionStream']) must(typeof caps[key] === 'boolean', 'capability ' + key);
    must(WebNoderKernel.normalisePath('src/../lib/a.js') === '/project/lib/a.js', 'relative path: ' + WebNoderKernel.normalisePath('src/../lib/a.js'));
    must(WebNoderKernel.normalisePath('x.js', { relativeTo: '/project/src' }) === '/project/src/x.js', 'relativeTo: ' + WebNoderKernel.normalisePath('x.js', { relativeTo: '/project/src' }));
    return JSON.stringify(caps);
  });
  await step('constructor: missing container selector -> ERR_CONTAINER_NOT_FOUND', async () => {
    const k = WebNoderKernel.create({ container: '#does-not-exist', autostart: false });
    const code = await rejectsWith(k.start(), 'ERR_CONTAINER_NOT_FOUND', 'start');
    k.destroy(); return code;
  });

  // ---- Lifecycle, events --------------------------------------------------------
  await step('autostart:false stays idle; calls before start fail with ERR_KERNEL_STOPPED', async () => {
    window.K = WebNoderKernel.create({ files: { 'secret.js': "const TOKEN='S3CRET-VALUE';", 'index.js': "console.log('hello ' + (1 + 1))" }, autostart: false, profiler: true, container: '#host' });
    window.events = { state: [], stdout: '', server: [], exit: [], files: 0, processes: 0 };
    K.on('state', e => events.state.push(e.state));
    K.on('stdout', e => { events.stdout += e.data; });
    K.on('server', e => events.server.push(e));
    K.on('exit', e => events.exit.push(e));
    K.on('files', () => { events.files++; });
    K.on('kernel-processes', () => { events.processes++; });
    must(K.ready === false, 'ready false before start');
    const codes = [await rejectsWith(K.run('echo hi'), 'ERR_KERNEL_STOPPED', 'run before start'), await rejectsWith(K.kill(1), 'ERR_KERNEL_STOPPED', 'kill before start')];
    return 'state=' + K.state + ' ' + codes.join(',');
  });
  await step('start() / whenReady() / state / ready / ports', async () => {
    const same = await K.start();
    must(same === K, 'start resolves the kernel');
    must((await K.whenReady()) === K, 'whenReady resolves the kernel');
    must(K.ready === true && K.state === 'ready', 'state ' + K.state);
    const ports = K.ports; ports.push(9999); must(!K.ports.includes(9999), 'ports is a copy');
    return 'states ' + events.state.join('>');
  });
  await step('diagnostics() reports state without file bodies or secrets', () => {
    const d = K.diagnostics();
    const text = JSON.stringify(d);
    must(d.version === WebNoderKernel.version && d.state === 'ready', 'version/state');
    must(!text.includes('S3CRET-VALUE'), 'diagnostics leaked a file body');
    return Object.keys(d).join(',');
  });
  await step('on() returns an unsubscribe function; off() removes a handler and returns the kernel', async () => {
    let viaOn = 0, viaOff = 0;
    const handlerOff = () => { viaOff++; };
    const unsubscribe = K.on('stdout', () => { viaOn++; });
    K.on('stdout', handlerOff);
    await K.run('echo one');
    must(viaOn > 0 && viaOff > 0, 'handlers fired');
    unsubscribe();
    must(K.off('stdout', handlerOff) === K, 'off returns this');
    const before = [viaOn, viaOff];
    await K.run('echo two');
    must(viaOn === before[0] && viaOff === before[1], 'handlers still fired after unsubscribe/off');
    return 'ok';
  });

  // ---- Filesystem --------------------------------------------------------------
  await step('writeFile / readFile / exists / files (detached copy)', async () => {
    const r = await K.writeFile('src/deep/a.txt', 'Grüße ✓');
    must(r.path === '/project/src/deep/a.txt', 'path ' + r.path);
    must(K.readFile('src/deep/a.txt') === 'Grüße ✓', 'readFile');
    must(K.exists('/project/src/deep') && !K.exists('nope.txt'), 'exists');
    const copy = K.files; copy['/project/src/deep/a.txt'] = 'mutated';
    must(K.readFile('src/deep/a.txt') === 'Grüße ✓', 'files getter is not live');
    must(K.readFile('missing.txt') === null, 'missing -> null');
    return 'ok';
  });
  await step('writeFileBytes / readFileBytes preserve every byte', async () => {
    const bytes = new Uint8Array(256).map((_, i) => i);
    await K.writeFileBytes('bin/all.bin', bytes);
    const back = K.readFileBytes('bin/all.bin');
    must(back instanceof Uint8Array && back.length === 256 && back.every((b, i) => b === i), 'bytes differ');
    must(K.readFile('bin/all.bin') === null, 'binary readFile -> null');
    const r = await K.run('node -e "const b=require(\'fs\').readFileSync(\'/project/bin/all.bin\');console.log(b.length,b[0],b[255])"');
    must(r.stdout.trim() === '256 0 255', 'runtime sees bytes: ' + r.stdout);
    return 'ok';
  });
  await step('removeFile (directory) and setFiles (replace)', async () => {
    await K.removeFile('src');
    must(!K.exists('src/deep/a.txt') && !K.exists('src'), 'directory removed');
    await K.setFiles({ 'index.js': "console.log('replaced')", 'lib/x.js': 'module.exports=7' });
    must(!K.exists('bin/all.bin') && !K.exists('secret.js'), 'setFiles removed omitted files');
    must(K.readFile('lib/x.js') === 'module.exports=7', 'setFiles wrote');
    return 'ok';
  });
  await step('EPERM outside /project and /tmp; TypeError for wrong argument types', async () => {
    const a = await rejectsWith(K.writeFile('/etc/passwd', 'x'), 'EPERM', 'write /etc');
    const b = await rejectsWith(K.removeFile('/project'), 'EPERM', 'remove root');
    let typeError = false; try { await K.writeFile(123, 'x'); } catch (error) { typeError = error instanceof TypeError; }
    must(typeError, 'writeFile(123) should be a TypeError');
    return [a, b, 'TypeError'].join(',');
  });

  // ---- Commands ----------------------------------------------------------------
  await step('run(): stdout, exit code, stderr, nonzero exit resolves, exit event', async () => {
    const ok = await K.run('node index.js');
    must(ok.code === 0 && ok.stdout.includes('replaced'), 'stdout ' + JSON.stringify(ok));
    const bad = await K.run('node -e "console.error(\'boom\');process.exit(3)"');
    must(bad.code === 3 && bad.stderr.includes('boom'), 'nonzero ' + JSON.stringify(bad));
    must(events.exit.length > 0 && 'code' in events.exit.at(-1), 'exit event');
    return 'code 0 and 3';
  });
  await step('run(): POSIX shell pipeline, $?, here-doc, onData streaming, maxOutputChars', async () => {
    const pipe = await K.run("printf 'b\\na\\n' | sort | tr a-z A-Z; false; echo \"rc=$?\"");
    must(pipe.stdout.includes('A\nB') && pipe.stdout.includes('rc=1'), 'shell ' + JSON.stringify(pipe.stdout));
    const chunks = [];
    await K.run('node -e "for(let i=0;i<3;i++)console.log(i)"', { onData: ({ stream, data }) => chunks.push(stream + ':' + data) });
    must(chunks.join('').includes('stdout:'), 'onData');
    const big = await K.run('node -e "process.stdout.write(\'x\'.repeat(5000))"', { maxOutputChars: 1000 });
    must(big.outputTruncated === true && big.stdout.length <= 1000, 'truncation ' + big.stdout.length);
    return 'ok';
  });
  await step('sendInput(): a prompt waits for a late answer; raw bytes; piped stdin reaches EOF', async () => {
    await K.writeFile('ask.cjs', "const rl=require('readline').createInterface({input:process.stdin,output:process.stdout});rl.question('name? ',a=>{console.log('HI '+a);rl.close();});");
    const asked = new Promise(resolve => { const off = K.on('question', () => { off(); resolve(); }); });
    let settled = false;
    const running = K.run('node ask.cjs').finally(() => { settled = true; });
    await asked;
    // Like Node, the program stays alive while it waits for input: answer late,
    // as a person (or a slow CI machine) would.
    await new Promise(resolve => setTimeout(resolve, 1500));
    must(!settled, 'command finished while its prompt was still waiting');
    K.sendInput('Ada\n');
    const r = await running;
    must(r.stdout === 'name? HI Ada\n', 'prompt stdout ' + JSON.stringify(r.stdout));
    // sendInput is raw: partial chunks arrive exactly, with no injected newline.
    const chunks = K.run(`node -e "let b='';process.stdin.on('data',d=>{b+=d;if(b.includes('!')){console.log(JSON.stringify(b));process.exit(0)}})"`);
    await new Promise(resolve => setTimeout(resolve, 300));
    K.sendInput('ab'); K.sendInput('c!');
    const raw = await chunks;
    must(raw.stdout.trim() === '"abc!"', 'raw input ' + JSON.stringify(raw.stdout));
    // Piped stdin is finite: the reader sees EOF and the command ends.
    const piped = await K.run(`printf 'a\\nb\\n' | node -e "require('readline').createInterface({input:process.stdin}).on('line',l=>console.log('L',l)).on('close',()=>console.log('EOF'))"`);
    must(piped.stdout === 'L a\nL b\nEOF\n', 'piped ' + JSON.stringify(piped.stdout));
    // The next command is not affected by the earlier readers.
    const next = await K.run('echo next');
    must(next.stdout === 'next\n', 'next ' + JSON.stringify(next.stdout));
    return 'late answer, raw chunks, piped EOF';
  });
  await step('npm install of a real package, then require it', async () => {
    const r = await K.run('npm install ms@2.1.3');
    must(r.code === 0, 'npm install ' + r.stderr.slice(0, 200));
    const use = await K.run('node -e "console.log(require(\'ms\')(\'1h\'))"');
    must(use.stdout.trim() === '3600000', 'ms ' + use.stdout);
    return 'ok';
  });

  // ---- Virtual HTTP ------------------------------------------------------------
  await step('background server, server event, waitForServer, ports, kernel-processes', async () => {
    await K.writeFile('server.cjs', `require('http').createServer((req,res)=>{
      let body='';req.on('data',c=>body+=c);req.on('end',()=>{
        if(req.url==='/json'){res.setHeader('content-type','application/json');res.end(JSON.stringify({ok:true,method:req.method,body}));return;}
        if(req.url==='/bad-json'){res.setHeader('content-type','application/json');res.end('{nope');return;}
        if(req.url==='/login'){res.setHeader('set-cookie','sid=abc; Path=/');res.end('in');return;}
        if(req.url==='/cookie'){res.end(req.headers.cookie||'');return;}
        if(req.url==='/missing'){res.statusCode=404;res.end('no');return;}
        res.setHeader('content-type','text/html');res.end('<!doctype html><html><head><title>App</title></head><body><h1 id="t">Hello preview</h1><button id="b" onclick="this.textContent=\\'clicked\\'">go</button></body></html>');});
    }).listen(3000,()=>console.log('LISTENING'));`);
    await K.run('node server.cjs &');
    await K.waitForServer(3000, { path: '/', timeoutMs: 30000 });
    must(K.ports.includes(3000), 'ports ' + K.ports);
    must(events.server.some(e => e.port === 3000 && e.listening), 'server event');
    return 'ports ' + K.ports.join(',') + ', process events ' + events.processes;
  });
  await step('http(): status/headers/body, POST body, 404 resolves; non-loopback -> ERR_HTTP_ORIGIN', async () => {
    const home = await K.http('http://localhost:3000/');
    must(home.status === 200 && home.body.includes('Hello preview') && home.bytes instanceof Uint8Array, 'GET /');
    const post = await K.http('http://localhost:3000/json', { method: 'POST', body: 'payload', headers: { 'content-type': 'text/plain' } });
    must(JSON.parse(post.body).body === 'payload', 'POST body ' + post.body);
    const missing = await K.http('http://localhost:3000/missing');
    must(missing.status === 404, '404 resolves');
    const code = await rejectsWith(K.http('https://example.com/'), 'ERR_HTTP_ORIGIN', 'external URL');
    return code;
  });
  await step('httpJson(): parses; 404 -> ERR_HTTP_STATUS with status; bad JSON -> ERR_INVALID_JSON', async () => {
    const data = await K.httpJson('http://localhost:3000/json');
    must(data.ok === true && data.method === 'GET', 'json ' + JSON.stringify(data));
    let status = null;
    try { await K.httpJson('http://localhost:3000/missing'); } catch (error) { must(error.code === 'ERR_HTTP_STATUS', 'code ' + error.code); status = error.status; }
    must(status === 404, 'error.status ' + status);
    return await rejectsWith(K.httpJson('http://localhost:3000/bad-json'), 'ERR_INVALID_JSON', 'bad json');
  });
  await step('preview cookies: Set-Cookie captured, setPreviewCookie, getPreviewCookies, clearPreviewCookies', async () => {
    await K.http('http://localhost:3000/login');
    must(K.getPreviewCookies(3000).includes('sid=abc'), 'captured ' + K.getPreviewCookies(3000));
    K.setPreviewCookie(3000, 'theme=dark');
    const sent = await K.http('http://localhost:3000/cookie');
    must(sent.body.includes('sid=abc') && sent.body.includes('theme=dark'), 'sent ' + sent.body);
    K.clearPreviewCookies(3000);
    must(K.getPreviewCookies(3000) === '', 'cleared');
    return 'ok';
  });
  await step('resolvePreviewUrl(): default route, configured template, path escape -> ERR_PREVIEW_PATH', async () => {
    must(K.resolvePreviewUrl(3000, '/a?b=1') === '/__webnoder_preview__/3000/a?b=1', K.resolvePreviewUrl(3000, '/a?b=1'));
    const t = WebNoderKernel.create({ autostart: false, previewOrigin: 'https://p{port}-{id}.preview.example.com', previewSessionId: 'Team-1' });
    const url = t.resolvePreviewUrl(5173, '/x');
    must(url === 'https://p5173-team-1.preview.example.com/x', url);
    const code = throwsWith(() => t.resolvePreviewUrl(5173, '//evil.example/x'), 'ERR_PREVIEW_PATH', 'escape');
    const bad = WebNoderKernel.create({ autostart: false, previewOrigin: 'https://user:pw@preview.example.com' });
    const code2 = throwsWith(() => bad.resolvePreviewUrl(1, '/'), 'ERR_PREVIEW_ORIGIN', 'credentials');
    t.destroy(); bad.destroy();
    return url + ' ' + code + ' ' + code2;
  });
  await step('mountPreview(): renders app; inspector text/query/act; reload(); destroy() -> ERR_PREVIEW_DESTROYED', async () => {
    const frame = document.createElement('iframe'); frame.style.cssText = 'width:600px;height:300px'; document.body.append(frame);
    const handle = await K.mountPreview(frame, { port: 3000, path: '/' });
    must(handle.inspector, 'default inspector attached');
    await handle.inspector.waitUntil(3000, { selector: '#t' });
    const text = await handle.inspector.text(3000, { selector: '#t' });
    must(text.text.includes('Hello preview'), 'inspector text ' + JSON.stringify(text));
    await handle.inspector.act(3000, { selector: '#b', action: 'click' });
    const after = await handle.inspector.query(3000, '#b');
    must(JSON.stringify(after[0]).includes('clicked'), 'act click ' + JSON.stringify(after[0]));
    await handle.reload('/');
    await handle.inspector.waitUntil(3000, 'load');
    const again = await handle.inspector.text(3000, { selector: '#b' });
    must(again.text.includes('go'), 'reload gave a fresh document');
    handle.destroy();
    const code = await rejectsWith(handle.reload('/'), 'ERR_PREVIEW_DESTROYED', 'reload after destroy');
    frame.remove();
    return code;
  });
  await step('createInspector(): owned inspector, PREVIEW_NOT_ATTACHED before attach, destroy -> ERR_INSPECTOR_DESTROYED', async () => {
    const inspector = K.createInspector();
    must(inspector instanceof WebNoderKernel.PreviewInspector, 'PreviewInspector instance');
    const notAttached = await rejectsWith(inspector.ping(3000), 'PREVIEW_NOT_ATTACHED', 'ping unattached');
    const wrongArg = await rejectsWith(inspector.text({ selector: 'h1' }), 'ERR_INVALID_ARG_VALUE', 'options passed as port');
    const frame = document.createElement('iframe'); document.body.append(frame);
    const handle = await K.mountPreview(frame, { port: 3000, inspector });
    must(handle.inspector === inspector && inspector.isAttached(3000), 'owned inspector attached');
    const pong = await inspector.ping(3000);
    handle.destroy(); inspector.destroy(); frame.remove();
    const destroyed = await rejectsWith(inspector.ping(3000), 'ERR_INSPECTOR_DESTROYED', 'after destroy');
    return [notAttached, wrongArg, 'ping ok:' + Boolean(pong), destroyed].join(', ');
  });
  await step('profiler: startProfile / getProfile / stopProfile', async () => {
    const started = await K.startProfile({ maxSpans: 500 });
    must(started.enabled === true, 'enabled');
    await K.run('node -e "1+1"');
    const report = await K.getProfile();
    must(Array.isArray(report.spans) && report.spans.length > 0, 'spans ' + JSON.stringify(report).slice(0, 200));
    const stopped = await K.stopProfile();
    return report.spans.length + ' spans; stopped=' + JSON.stringify(stopped).slice(0, 60);
  });

  // ---- Network and registries ------------------------------------------------------
  await step('setNetworkConfig(): blocked domain is refused inside the runtime', async () => {
    const cfg = K.setNetworkConfig({ allowedFetchDomains: ['registry.npmjs.org'] });
    must(cfg && Array.isArray(cfg.allowedFetchDomains), 'returns config ' + JSON.stringify(cfg));
    const r = await K.run('node -e "fetch(\'https://example.org/\').then(()=>console.log(\'ALLOWED\'),e=>console.log(\'BLOCKED\',e.code||e.cause&&e.cause.code||e.message))"');
    must(r.stdout.includes('BLOCKED') && !r.stdout.includes('ALLOWED'), 'runtime fetch ' + r.stdout);
    return r.stdout.trim().slice(0, 100);
  });
  await step('setRegistries() / setRegistries(null) / clearRegistryCredentials()', async () => {
    const routing = await K.setRegistries({ default: 'https://registry.npmjs.org/', scopes: { '@acme': 'https://npm.acme.example/' } });
    must(routing && typeof routing === 'object' && JSON.stringify(routing).includes('acme'), 'routing ' + JSON.stringify(routing));
    const reset = await K.setRegistries(null);
    must(!JSON.stringify(reset).includes('acme'), 'null restores public: ' + JSON.stringify(reset));
    const cleared = K.clearRegistryCredentials();
    return 'routing keys ' + Object.keys(routing).join(',') + '; clear -> ' + typeof cleared;
  });

  // ---- Processes, stop, restart --------------------------------------------------
  await step('kill(0, SIGKILL, { all: true }) closes the server port', async () => {
    const acknowledged = await K.kill(0, 'SIGKILL', { all: true });
    must(acknowledged === true, 'kill resolves true');
    const deadline = Date.now() + 15000;
    while (K.ports.includes(3000) && Date.now() < deadline) await new Promise(r => setTimeout(r, 100));
    must(!K.ports.includes(3000), 'port still open ' + K.ports);
    return 'port 3000 closed';
  });
  await step('run() timeoutMs -> ETIMEDOUT and stops the kernel; start() restarts it', async () => {
    const code = await rejectsWith(K.run('node -e "while(true){}"', { timeoutMs: 1500 }), 'ETIMEDOUT', 'timeout');
    must(K.state !== 'ready', 'kernel stopped after timeout, state ' + K.state);
    await K.start();
    const r = await K.run('node -e "console.log(\'BACK\')"');
    must(r.stdout.includes('BACK'), 'restarted');
    must(K.readFile('lib/x.js') === 'module.exports=7', 'files survive a restart');
    return code + ', restarted';
  });
  await step('run() AbortSignal -> ABORT_ERR (AbortError) and stops the kernel', async () => {
    const controller = new AbortController();
    const pending = K.run('node -e "setTimeout(()=>{},60000)"', { signal: controller.signal });
    setTimeout(() => controller.abort(), 500);
    let name = null, code = null;
    try { await pending; } catch (error) { name = error.name; code = error.code; }
    must(name === 'AbortError' && code === 'ABORT_ERR', 'got ' + name + '/' + code);
    await K.start();
    return name + '/' + code + ', restarted';
  });

  // ---- Checkpoints -----------------------------------------------------------------
  await step('createWorkspaceBackup / validateBackup / WorkspaceStore CAS / restoreWorkspace into a fresh kernel', async () => {
    const backup = await K.createWorkspaceBackup();
    must(WebNoderKernel.validateBackup(backup), 'validateBackup');
    must(!JSON.stringify(backup).includes('node_modules/ms/'), 'dependencies excluded by default');
    const busy = await rejectsWith(K.restoreWorkspace(backup), 'ERR_WORKSPACE_BUSY', 'restore while running');
    const store = new WebNoderKernel.WorkspaceStore({ name: 'api-contract-' + Date.now() });
    const saved = await store.save('proj', backup, { expectedRevision: 0 });
    const conflict = await rejectsWith(store.save('proj', backup, { expectedRevision: 0 }), 'ERR_WORKSPACE_CONFLICT', 'stale revision');
    const loaded = await store.load('proj');
    must(loaded && loaded.revision === saved.revision, 'load revision');
    const fresh = WebNoderKernel.create({ autostart: false });
    const restored = await fresh.restoreWorkspace(loaded.backup || loaded);
    await fresh.start();
    must(fresh.readFile('lib/x.js') === 'module.exports=7', 'restored file');
    const out = await fresh.run('node -e "console.log(require(\'/project/lib/x.js\'))"');
    must(out.stdout.trim() === '7', 'restored workspace runs');
    fresh.destroy();
    const listed = await store.list();
    await store.remove('proj', { expectedRevision: saved.revision });
    return [busy, conflict, 'restored ' + restored.files + ' files', 'list ' + listed.length].join(', ');
  });

  // ---- Teardown --------------------------------------------------------------------
  await step('stop() then calls (incl. sendInput) -> ERR_KERNEL_STOPPED; destroy() then start -> ERR_KERNEL_DESTROYED', async () => {
    K.stop();
    must(K.ready === false, 'not ready after stop');
    const stopped = await rejectsWith(K.run('echo hi'), 'ERR_KERNEL_STOPPED', 'run after stop');
    let inputCode = 'none';
    try { K.sendInput('lost\n'); } catch (error) { inputCode = error.code; }
    must(inputCode === 'ERR_KERNEL_STOPPED', 'sendInput after stop throws ERR_KERNEL_STOPPED, got ' + inputCode);
    K.destroy();
    const destroyed = await rejectsWith(K.start(), 'ERR_KERNEL_DESTROYED', 'start after destroy');
    must(!document.querySelector('#host iframe'), 'runtime frame removed');
    return stopped + ', ' + destroyed;
  });

  await browser.close();
  server.close();
  const failed = results.filter(r => !r.ok);
  console.log('\n[api-contract] ' + (results.length - failed.length) + '/' + results.length + ' steps passed');
  process.exit(failed.length ? 1 : 0);
})().catch(error => { console.error(error); process.exit(1); });
