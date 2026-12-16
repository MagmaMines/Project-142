// Comparison data for the SDK example apps. Read the states as follows:
//   yes / no / partial  measured by us, with the same files and commands
//                       (WebNoder in headless Chromium, NodePod in its headless mode).
//   docs                claimed or demonstrated in the vendor's public docs and
//                       not measured by us. WebContainers needs StackBlitz-hosted
//                       assets and a commercial key, so it was not run here.
//   na                  not applicable, or a licensing or policy fact.
// The measurement scripts and raw results are described in examples/README.md.

export const MEASUREMENT_NOTE = 'States marked "Works", "Fails" or "Partial" were measured with the same files and commands: WebNoder 3.0.0-rc.6 in headless Chromium 158 and NodePod 1.11.2 in its headless mode, on Linux with 2 CPUs, in December 2026. "Documented" means the vendor\'s public docs or demos claim it and we did not run it. WebContainers was not run because it loads from StackBlitz and needs a commercial API key for production use.';

export const RUNTIMES = [
  { id: 'webnoder', name: 'WebNoder', version: '3.0.0-rc.6 · this SDK', sources: [] },
  { id: 'webcontainers', name: 'WebContainers', version: '@webcontainer/api · public docs', sources: ['WebContainers: webcontainers.io/api, /guides/browser-support (updated Oct 2026), /enterprise'] },
  { id: 'nodepod', name: 'NodePod', version: '@r1ck404/nodepod 1.11.2', sources: ['NodePod: github.com/R1ck404/Nodepod README and dist/sdk/*.d.ts of 1.11.2'] },
];

export const COMMON_ROWS = [
  { feature: 'Host page calls the virtual server directly',
    webnoder: { state: 'yes', note: 'kernel.http() / httpJson()' },
    webcontainers: { state: 'partial', note: 'No host request API in the docs; use the server-ready URL in an iframe' },
    nodepod: { state: 'yes', note: 'nodepod.request(port, …)' } },
  { feature: 'Hosting',
    webnoder: { state: 'na', note: 'Static files on your own origin; no vendor service at runtime' },
    webcontainers: { state: 'na', note: 'Assets load from StackBlitz; self-hosting is an Enterprise option' },
    nodepod: { state: 'na', note: 'npm package on your origin' } },
  { feature: 'Licence for commercial use',
    webnoder: { state: 'na', note: 'Proprietary; signed licence from the Beyoneer XYZ Team (beyoneer.xyz)' },
    webcontainers: { state: 'na', note: 'Commercial licence needed for for-profit production use' },
    nodepod: { state: 'na', note: 'MIT + Commons Clause (source-available; selling it as a product is restricted)' } },
  { feature: 'Browser coverage',
    webnoder: { state: 'partial', note: 'Headless Chromium, Firefox and WebKit pass 14/14 suites on Linux CI; no real-device Safari sign-off yet' },
    webcontainers: { state: 'docs', note: 'Full support on desktop Chromium; Firefox and Safari are beta' },
    nodepod: { state: 'docs', note: 'Evergreen browsers; full features need cross-origin isolation' } },
  { feature: 'WebNoder Node differential suite (137 checks)',
    webnoder: { state: 'yes', note: '137/137' },
    webcontainers: { state: 'na', note: 'Not measured' },
    nodepod: { state: 'partial', note: '91/137' } },
];

export const EXAMPLES = {
  playground: {
    title: 'Course playground with graded exercises',
    summary: 'Students edit a file and press Submit. The checks and expected answers stay in the page. Each submission is loaded into a fresh, disposable kernel in a sandboxed iframe with an opaque origin, the page calls the exported functions over kernel.http(), and it compares the results itself. Nothing is installed from npm and no grading server is involved.',
    rows: [
      { feature: 'Run student code (node file.js)', webnoder: 'yes', webcontainers: 'docs', nodepod: 'yes' },
      { feature: 'The page calls code inside the runtime, so answers never enter it', webnoder: { state: 'yes', note: 'kernel.http() to a virtual port' }, webcontainers: { state: 'docs', note: 'servers are reached through a preview URL (server-ready)' }, nodepod: { state: 'docs', note: 'virtual servers are reached through request()' } },
      { feature: 'A fresh runtime per submission, next to the course one', webnoder: { state: 'yes', note: 'create() per Submit, destroy() after; opaque-origin iframe' }, webcontainers: { state: 'partial', note: 'one instance per page: teardown(), then boot() again' }, nodepod: { state: 'docs', note: 'boot() / teardown(); its README says "not a hardened sandbox"' } },
      { feature: 'Recover from an infinite loop', webnoder: { state: 'yes', note: 'destroy() at the 10 s limit, measured 10.2 s' }, webcontainers: { state: 'docs', note: 'process.kill() / teardown()' }, nodepod: { state: 'docs', note: 'process.kill() / teardown()' } },
    ],
    code: {
      webnoder: `import { create } from 'webnoder';
// The checks and expected values stay in page JS. Each Submit gets a fresh
// kernel in an opaque-origin sandboxed iframe, destroyed afterwards.
const grader = create({ files: { '.grader/driver.cjs': DRIVER } });
try {
  await grader.whenReady();
  await grader.writeFile('exercise.js', editor.value);
  grader.run('node .grader/driver.cjs exercise.js');   // loads the file, serves /call
  await grader.waitForServer(4199, { path: '/ping', timeoutMs: 10000 });
  const res = await grader.http('http://localhost:4199/call', { method: 'POST',
    body: JSON.stringify({ name: 'slugify', args: ['Hello World'] }), timeoutMs: 10000 });
  const passed = JSON.parse(res.body).value === 'hello-world';   // compared in the page
} finally { grader.destroy(); }                         // also ends infinite loops`,
      webcontainers: `import { WebContainer } from '@webcontainer/api';
// One WebContainer per page: a separate grading instance means tearing the
// course instance down and booting again.
const wc = await WebContainer.boot();
await wc.mount({ 'exercise.js': { file: { contents: editor.value } },
                 'driver.cjs': { file: { contents: DRIVER } } });
const p = await wc.spawn('node', ['driver.cjs', 'exercise.js']);
wc.on('server-ready', (port, url) => { /* servers are reached through this preview URL */ });
// ... call the driver, compare in the page ...
wc.teardown();`,
      nodepod: `import { Nodepod } from '@r1ck404/nodepod';
const pod = await Nodepod.boot({ serviceWorker: false, workdir: '/project',
  files: { '/project/exercise.js': editor.value, '/project/driver.cjs': DRIVER } });
const p = await pod.spawn('node', ['driver.cjs', 'exercise.js']);
// Virtual servers are reached through request(). Its README: "Nodepod is not a
// hardened sandbox" (you define the trust boundary yourself).
await pod.teardown();`,
    },
  },
  restApi: {
    title: 'Express + SQLite REST API with a live API tester',
    summary: 'Express 5 serves a CRUD API backed by sql.js (SQLite compiled to WebAssembly), saved to a file in the virtual filesystem. The host page tests it with kernel.http(), with no service worker or iframe involved.',
    rows: [
      { feature: 'npm install express sql.js', webnoder: 'yes', webcontainers: 'docs', nodepod: 'yes' },
      { feature: 'Express 5 JSON body (POST → 201)', webnoder: { state: 'yes', note: '201 Created, 422 on invalid input' }, webcontainers: 'docs', nodepod: { state: 'no', note: 'express.json() sees no body: 422 (plain node:http body is fine)' } },
      { feature: 'SQLite via sql.js WebAssembly', webnoder: 'yes', webcontainers: { state: 'docs', note: 'Native sqlite3/better-sqlite3 not supported; WASM is' }, nodepod: { state: 'yes', note: 'GET returns rows' } },
      { feature: '20 sequential GETs, host → server', webnoder: { state: 'yes', note: '31 ms' }, webcontainers: { state: 'na', note: 'No host request API' }, nodepod: { state: 'yes', note: '15 ms (headless)' } },
    ],
    code: {
      webnoder: `const kernel = create({ files: project });
await kernel.whenReady();
await kernel.run('npm install', { timeoutMs: 180000 });
await kernel.run('node server.js &');
await kernel.waitForServer(3000, { path: '/api/health' });
const res = await kernel.http('http://localhost:3000/api/tasks', {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ title: 'Ship it' }),
});
console.log(res.status, res.headers, res.body);   // 201 …`,
      webcontainers: `const wc = await WebContainer.boot();
await wc.mount(projectTree);
await (await wc.spawn('npm', ['install'])).exit;
await wc.spawn('node', ['server.js']);
wc.on('server-ready', (port, url) => {
  // No host-side request API: load the URL in an iframe, or have the
  // app inside the iframe call its own API and postMessage the result.
  iframe.src = url + '/api/tasks';
});`,
      nodepod: `const pod = await Nodepod.boot({ files: project, workdir: '/project' });
await (await pod.spawn('npm', ['install'])).completion;
await pod.spawn('node', ['server.js']);
const res = await pod.request(3000, {
  method: 'POST', path: '/api/tasks',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ title: 'Ship it' }),
});
// Measured on 1.11.2: 422; Express's JSON parser saw no body.`,
    },
  },
  reactIde: {
    title: 'React + Vite mini IDE with hot reload',
    summary: 'A file tree, editor, terminal and live preview. Vite 7 runs with @vitejs/plugin-react, and saving a file applies React Fast Refresh in the preview while component state is kept.',
    rows: [
      { feature: 'npm install react vite @vitejs/plugin-react', webnoder: { state: 'yes', note: '≈3 s, warm registry' }, webcontainers: 'docs', nodepod: 'yes' },
      { feature: 'Vite dev server with the React plugin', webnoder: { state: 'yes', note: 'Ready ≈2 s after start' }, webcontainers: 'docs', nodepod: { state: 'partial', note: 'Not verified headless: esbuild-wasm init tried an https: import' } },
      { feature: 'Fast Refresh keeps state after an edit', webnoder: { state: 'yes', note: 'Edit → DOM 60–200 ms; counter kept' }, webcontainers: 'docs', nodepod: { state: 'na', note: 'Needs a browser preview; not measured' } },
      { feature: 'Inspect preview DOM, console and errors from the host', webnoder: { state: 'yes', note: 'PreviewInspector' }, webcontainers: { state: 'partial', note: 'forwardPreviewErrors + preview-message' }, nodepod: { state: 'docs', note: 'pod.inspect (PreviewInspector)' } },
    ],
    code: {
      webnoder: `const kernel = create({ files: viteReactProject });
await kernel.whenReady();
await kernel.run('npm install');
await kernel.run('npm run dev &');            // vite --port 5173
await kernel.waitForServer(5173);
const preview = await kernel.mountPreview(iframe, { port: 5173 });
editor.oninput = debounce(() =>
  kernel.writeFile('src/App.jsx', editor.value), 250);   // HMR
const errors = await preview.inspector.errors(5173);`,
      webcontainers: `const wc = await WebContainer.boot({ forwardPreviewErrors: true });
await wc.mount(viteReactTree);
await (await wc.spawn('npm', ['install'])).exit;
await wc.spawn('npm', ['run', 'dev']);
wc.on('server-ready', (port, url) => { iframe.src = url; });
wc.on('preview-message', msg => showError(msg));
editor.oninput = debounce(() =>
  wc.fs.writeFile('src/App.jsx', editor.value), 250);`,
      nodepod: `const pod = await Nodepod.boot({ files: viteReactProject, workdir: '/project' });
await (await pod.spawn('npm', ['install'])).completion;
await pod.spawn('npm', ['run', 'dev']);
iframe.src = pod.port(5173);                  // service-worker preview URL
editor.oninput = debounce(() =>
  pod.fs.writeFile('/project/src/App.jsx', editor.value), 250);`,
    },
  },
  docsBuilder: {
    title: 'Markdown docs → static site builder',
    summary: 'A docs site generator built on real npm packages (marked, gray-matter, highlight.js, fflate). It writes HTML pages, a search index and a ZIP that the user downloads. The built site is served by a node:http static server in a preview.',
    rows: [
      { feature: 'npm packages: marked, gray-matter, highlight.js, fflate', webnoder: 'yes', webcontainers: 'docs', nodepod: 'yes' },
      { feature: 'Build: pages + search index + ZIP', webnoder: 'yes', webcontainers: 'docs', nodepod: 'yes' },
      { feature: 'Download build output to the host', webnoder: { state: 'yes', note: 'kernel.readFileBytes()' }, webcontainers: { state: 'docs', note: 'wc.fs.readFile() / export()' }, nodepod: { state: 'docs', note: 'pod.fs.readFile()' } },
    ],
    code: {
      webnoder: `const kernel = create({ files: { ...docs, 'build.mjs': builder, 'package.json': pkg } });
await kernel.whenReady();
await kernel.run('npm install');
const { code, stderr } = await kernel.run('node build.mjs');
await kernel.run('node serve.mjs &');
await kernel.waitForServer(4000);
await kernel.mountPreview(iframe, { port: 4000 });
download('site.zip', kernel.readFileBytes('dist/site.zip'));`,
      webcontainers: `const wc = await WebContainer.boot();
await wc.mount(docsTree);
await (await wc.spawn('npm', ['install'])).exit;
await (await wc.spawn('node', ['build.mjs'])).exit;
await wc.spawn('node', ['serve.mjs']);
wc.on('server-ready', (port, url) => { iframe.src = url; });
download('site.zip', await wc.fs.readFile('dist/site.zip'));`,
      nodepod: `const pod = await Nodepod.boot({ files: docs, workdir: '/project' });
await (await pod.spawn('npm', ['install'])).completion;
await (await pod.spawn('node', ['build.mjs'])).completion;
await pod.spawn('node', ['serve.mjs']);
iframe.src = pod.port(4000);
download('site.zip', await pod.fs.readFile('/project/dist/site.zip'));`,
    },
  },
  testRunner: {
    title: 'CI-style test runner',
    summary: 'A pipeline (install → syntax check → tests) that runs vitest, jest, mocha and node:test in the browser. Their JSON or TAP output becomes a report with failures and diffs.',
    rows: [
      { feature: 'vitest run (JSON reporter)', webnoder: { state: 'yes', note: 'All 4 pools, default forks; no COI needed' }, webcontainers: { state: 'docs', note: 'StackBlitz runs vitest (vitest.new)' }, nodepod: { state: 'no', note: 'tinypool startup error' } },
      { feature: 'mocha --reporter json', webnoder: 'yes', webcontainers: 'docs', nodepod: 'yes' },
      { feature: 'node --test --test-reporter=tap', webnoder: 'yes', webcontainers: 'docs', nodepod: { state: 'no', note: 'node:test missing' } },
      { feature: 'jest 30 --json (mocks, fake timers)', webnoder: 'yes', webcontainers: { state: 'docs', note: 'StackBlitz documents jest support' }, nodepod: { state: 'no', note: 'require.resolve.paths is not a function' } },
      { feature: 'jest native ESM (--experimental-vm-modules)', webnoder: { state: 'yes', note: 'vm.SourceTextModule, dynamic import()' }, webcontainers: { state: 'na', note: 'Not measured' }, nodepod: { state: 'na', note: 'Not measured (jest does not start)' } },
      { feature: 'node --check (syntax only, no execution)', webnoder: 'yes', webcontainers: 'docs', nodepod: { state: 'na', note: 'Not measured' } },
    ],
    code: {
      webnoder: `const kernel = create({ files: repo });
await kernel.whenReady();
for (const step of ['npm install', 'node --check src/*.js',
                    'npx vitest run --reporter=json --outputFile=report.json']) {
  const t = performance.now();
  const { code } = await kernel.run(step, { timeoutMs: 180000, onData: log });
  timeline.push({ step, code, ms: performance.now() - t });
  if (code !== 0) break;
}
const report = JSON.parse(kernel.readFile('report.json'));`,
      webcontainers: `const wc = await WebContainer.boot();
await wc.mount(repoTree);
for (const [cmd, ...args] of [['npm', 'install'],
     ['npx', 'vitest', 'run', '--reporter=json', '--outputFile=report.json']]) {
  const p = await wc.spawn(cmd, args);
  p.output.pipeTo(new WritableStream({ write: log }));
  if (await p.exit) break;
}
const report = JSON.parse(await wc.fs.readFile('report.json', 'utf-8'));`,
      nodepod: `const pod = await Nodepod.boot({ files: repo, workdir: '/project' });
for (const cmd of ['npm install', 'npx vitest run --reporter=json --outputFile=report.json']) {
  const p = await pod.spawn('sh', ['-c', cmd]);
  p.on('output', log);
  if ((await p.completion).exitCode) break;
}
// Measured on 1.11.2: vitest (tinypool) and jest (require.resolve.paths)
// fail at startup; mocha works.`,
    },
  },
};
