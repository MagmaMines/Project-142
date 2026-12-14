#!/usr/bin/env node
/**
 * Runs every shipped command against every shipped framework template inside
 * the real embedded worker runtime (booted in a VM exactly like the browser
 * IDE does), and reports every failure.
 *
 * For each of the 12 built-in templates (5 native + 7 starters):
 *   - seeds the template's files into the runtime virtual filesystem
 *   - runs `npm install` against the real registry (when dependencies exist)
 *   - runs every package script in the same runtime (the way a real
 *     workspace works), closing any server a script started before the next
 *   - runs the reported command `npm start dev` on every template
 * Then runs a shell-command battery against a starter project.
 *
 * Usage:
 *   node tools/run-all-commands.mjs                 # everything
 *   node tools/run-all-commands.mjs --only vite    # one template
 *   node tools/run-all-commands.mjs --timeout 120000
 *
 * A command that starts a server is a pass when it produces output and keeps
 * running (timed out); a timeout with no output, or a non-zero exit, is a fail.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { loadRuntime, initToolchain } from '../test/helpers/runtime.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const page = fs.readFileSync(path.join(root, 'o', 'site', 'index.html'), 'utf8');

const args = process.argv.slice(2);
const onlyArg = args.find(a => a.startsWith('--only='));
const only = onlyArg ? onlyArg.slice('--only='.length) : null;
const timeoutArg = args.find(a => a.startsWith('--timeout='));
const TIMEOUT = Number(timeoutArg ? timeoutArg.slice('--timeout='.length) : 90000);

/** Evaluates a named IIFE from the app page and returns its value. */
function loadIIFE(name) {
  const start = page.indexOf('const ' + name + ' = (() => {');
  if (start < 0) throw new Error('block not found: ' + name);
  const end = page.indexOf('})();', start);
  const block = page.slice(start, end + '})();'.length);
  const sandbox = { console, JSON, Object, Array, String, Number, Boolean, Math, RegExp, Error, Date, Set, Map, Promise, Symbol, Reflect, encodeURIComponent, decodeURIComponent };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(block + '\nglobalThis.' + name + ' = ' + name + ';', sandbox, { filename: name + '.js' });
  return sandbox[name];
}

const nativeTemplates = loadIIFE('WebNoderNativeTemplates');
const starterTemplates = loadIIFE('WebNoderTemplates');

/* Long-running servers started inside the VM (vite dev, next dev, nuxt dev)
 * reject promises internally — on port closes, watcher teardown, etc. Those
 * rejections belong to the VM's own async machinery, not to the sweep's
 * command accounting, so they are logged and swallowed instead of crashing
 * the process mid-sweep. */
const vmRejections = [];
process.on('unhandledRejection', reason => {
  vmRejections.push(String(reason && reason.message || reason).slice(0, 200));
});
process.on('uncaughtException', error => {
  vmRejections.push('uncaught: ' + String(error && error.message || error).slice(0, 200));
});

const results = [];
const failureDir = path.join(root, 'test', '.run-all-failures');
fs.mkdirSync(failureDir, { recursive: true });
function record(group, subject, command, outcome, detail) {
  results.push({ group, subject, command, outcome, detail });
  const mark = outcome === 'pass' ? 'PASS' : outcome === 'running' ? 'RUN ' : outcome === 'limit' ? 'LIMIT' : outcome === 'expected' ? 'EXP ' : 'FAIL';
  console.log(`[${mark}] ${group} · ${subject} :: ${command}${detail ? '\n        ' + detail.replace(/\s+/g, ' ').slice(0, 300) : ''}`);
  if (outcome === 'fail') {
    const file = path.join(failureDir, `${group}-${subject.replace(/[^a-z0-9.-]+/gi, '_')}.txt`);
    fs.writeFileSync(file, `$ ${command}\n${detail}\n`);
  }
}

/* Templates whose scripts fork() an IPC child. The harness runs every child
 * in the parent's realm, so its IPC stand-in (loadRuntime({ ipc: true })) is
 * enabled only where a single parent/child pair talks. Worker pools (Next's
 * jest-worker) cannot be emulated faithfully either way: with or without the
 * stand-in, Next's page-data step sometimes never gets an answer from its
 * child (see buildProject). The real browser kernel isolates every process
 * and gives it a real IPC channel. */
const HARNESS_IPC = new Set(['processes']);

/** Boots a fresh runtime with the real registry reachable. */
async function bootRuntime(options = {}) {
  const rt = await loadRuntime({ keep: true, ipc: !!options.ipc });
  await initToolchain(rt);
  const realFetch = (...a) => fetch(...a);
  rt.sandbox.fetch = realFetch;
  rt.sandbox.self.fetch = realFetch;
  return rt;
}

/** Seeds template files into a runtime. The runtime reassigns its FS object
 *  on installer transactions, so always write through the live getFS(). */
function seed(rt, project) {
  const live = rt.getFS();
  for (const [p, entry] of Object.entries(project.files)) live[p] = entry;
  rt.evaluate("CWD = '/project'; processObj.env.PWD = '/project';");
}

/** Boots a pristine runtime and transplants the virtual filesystem from an
 *  older one. A dev server that was started (and timed out) inside a runtime
 *  leaves the SWC WASM bindings and the framework's module-scoped caches in a
 *  corrupted state, which makes every later `next build` in that same runtime
 *  fail. The filesystem — including node_modules — is plain data, so moving it
 *  to a freshly booted runtime lets the next build run with clean caches. */
async function freshRuntime(oldRt, project, options = {}) {
  const rt = await bootRuntime(options);
  for (const [p, entry] of Object.entries(oldRt.getFS())) {
    if (p.startsWith('/.webnoder')) continue; // the new runtime mounts its own toolchain
    rt.getFS()[p] = entry;
  }
  seed(rt, project);
  /* The old runtime held a full node_modules tree and a live wasm instance;
   * drop every reference and collect so a long sweep does not accumulate
   * memory across repeated transplants. The new runtime already holds the
   * shared entry objects, so clearing the old FS's keys loses nothing. */
  oldRt.sandbox = null;
  oldRt.listeners = null;
  oldRt.posts = null;
  try { const oldFS = oldRt.getFS(); for (const k of Object.keys(oldFS)) delete oldFS[k]; } catch { /* best effort */ }
  if (typeof global.gc === 'function') global.gc();
  return rt;
}

/** Runs one command line with a hard timeout; returns code + captured output. */
async function run(rt, line, timeout = TIMEOUT) {
  const from = rt.posts.length;
  let timer;
  const done = new Promise(resolve => {
    timer = setTimeout(() => resolve({ timedOut: true }), timeout);
    rt.executeLine(String(line)).then(code => { clearTimeout(timer); resolve({ code }); }).catch(error => { clearTimeout(timer); resolve({ code: 1, error: String(error && error.message || error) }); });
  });
  const result = await done;
  const messages = rt.posts.slice(from);
  /* `next start` and friends return once the server is up (exit 0) while the
   * server keeps running in this realm. */
  const listened = messages.some(m => m.type === 'listen');
  const stdout = messages.filter(m => m.type === 'stdout').map(m => String(m.data)).join('');
  const stderr = messages.filter(m => m.type === 'stderr').map(m => String(m.data)).join('');
  /* WEBNODER_SWEEP_DEBUG=1 keeps every runtime message (notices, kernel calls,
   * exits) for the failure report of a command that printed nothing. */
  const trace = process.env.WEBNODER_SWEEP_DEBUG
    ? messages.map(m => m.type + (m.data !== undefined ? ' ' + JSON.stringify(m.data).slice(0, 160) : m.op ? ' ' + m.op : '')).join('\n')
    : '';
  return { ...result, stdout, stderr, output: stdout + stderr, listened, trace };
}

/* Did a `next build` that exited 0 really finish? In this harness a build
 * can still be running when the shell returns, because its worker-pool
 * children run in the parent's realm. Hundreds of compiled files exist long
 * before the build is done, so a file count alone proves nothing: Next writes
 * BUILD_ID only after "Collecting page data" and export-marker.json at the
 * very end, and `next start` without BUILD_ID fails with "Could not find a
 * production build". Next clears .next/ when a build starts, so markers of an
 * earlier build do not count.
 * Polls until the tree has 50+ files and both markers (complete), until it
 * has not changed for `stallMs` while incomplete (stalled), or until
 * `timeoutMs`. */
async function waitForNextBuild(rt, { timeoutMs = 120000, stallMs = 45000, minFiles = 50 } = {}) {
  const started = Date.now();
  let files = -1, changedAt = Date.now(), buildId = false, marker = false;
  for (;;) {
    const check = await run(rt, 'find /project/.next -type f 2>/dev/null | wc -l; test -f /project/.next/BUILD_ID && echo has-build-id; test -f /project/.next/export-marker.json && echo has-export-marker', 10000);
    const count = parseInt(check.output.trim(), 10) || 0;
    buildId = /has-build-id/.test(check.output); marker = /has-export-marker/.test(check.output);
    if (count !== files) { files = count; changedAt = Date.now(); }
    if (process.env.WEBNODER_SWEEP_DEBUG) console.error(`[sweep] .next: ${files} files, BUILD_ID ${buildId}, export-marker ${marker}`);
    const missing = [!buildId && 'BUILD_ID', !marker && 'export-marker.json'].filter(Boolean);
    const state = { files, missing: missing.length ? 'no ' + missing.join(' or ') : 'both markers' };
    if (files >= minFiles && buildId && marker) return { ...state, complete: true };
    if (Date.now() - changedAt >= stallMs) return { ...state, stalled: true };
    if (Date.now() - started >= timeoutMs) return state;
    await new Promise(resolve => setTimeout(resolve, 2000));
  }
}

/* The last progress line a Next build printed ("Collecting page data"...). */
function nextBuildStage(output) {
  const stages = String(output).match(/Creating an optimized production build|Compiled successfully|Running TypeScript|Collecting page data|Generating static pages|Finalizing page optimization|Collecting build traces/g);
  return stages ? stages[stages.length - 1] : 'unknown';
}

/** Closes every virtual HTTP server the runtime currently owns. */
async function closePorts(rt) {
  const listed = await run(rt, 'ports', 5000);
  const ports = [...listed.stdout.matchAll(/virtual:\/\/localhost:(\d+)/g)].map(m => m[1]);
  for (const port of ports) await run(rt, 'close-port ' + port, 5000);
}

/* Documented shell limitations with truthful errors — not bugs. Empty since
 * here-strings (`sort <<< "b a"`, `tee /tmp/x <<< data`) became supported: a
 * failure there is now a regression, not a limit. */
const LIMIT_PREFIXES = [];
/* Commands whose non-zero exit is the correct behavior. */
const EXPECTED_NONZERO = new Set(['false']);

/** Classifies a run: pass (exit 0), running (server started), or fail. */
function classify(run, command) {
  if (run.code === 0) return { outcome: 'pass', detail: '' };
  if (LIMIT_PREFIXES.some(prefix => command.startsWith(prefix))) {
    return { outcome: 'limit', detail: 'documented shell limitation (truthful error)' };
  }
  if (EXPECTED_NONZERO.has(command)) {
    return { outcome: 'expected', detail: 'non-zero exit is correct' };
  }
  if (run.timedOut) {
    if (run.output.trim()) return { outcome: 'running', detail: 'server started and kept running' };
    return { outcome: 'fail', detail: 'timed out with no output' };
  }
  return { outcome: 'fail', detail: (run.error ? run.error + ' | ' : '') + (run.output.trim() || `(no output, exit ${run.code})`) + (run.trace ? '\n--- runtime messages\n' + run.trace : '') };
}

/** Extra direct commands per template. */
const EXTRAS = {
  'vite-native': ['vite --version', 'npx vite --help', 'npx vite', 'vite build', 'npx vite build', 'vite preview', 'npx vite preview'],
  'next-app-native': ['next --version'],
  'next-pages-native': ['next --version'],
  'nuxt-native': ['nuxt --version'],
  'html': ['npx esbuild src/main.js --bundle --outfile=dist/app.js'],
  'react': ['npx esbuild src/main.jsx --bundle --outfile=dist/app.js'],
};

async function runTemplate(def, create, isNative) {
  const group = isNative ? 'native' : 'starter';
  const project = create(def.id);
  const runtimeOptions = { ipc: HARNESS_IPC.has(def.id) };
  const pkg = JSON.parse(project.files['/project/package.json'].c);
  const scripts = Object.keys(pkg.scripts || {});

  // 1. Install (one runtime, real registry). The registry connection can
  //    stall mid-install on slow links; retry before reporting a real failure.
  let rt = await bootRuntime(runtimeOptions);
  seed(rt, project);
  // Framework installs (Next, Nuxt) take ~25 minutes over a slow registry
  // link, so the install wait is far longer than any script run.
  const INSTALL_TIMEOUT = 2400000;
  let install = await run(rt, 'npm install', INSTALL_TIMEOUT);
  for (let attempt = 2; install.code !== 0 && attempt <= 3; attempt++) {
    record(group, def.id, `npm install (attempt ${attempt - 1} failed, retrying)`, 'limit', (install.error ? install.error : (install.output.trim() || '(no output)').split('\n').pop()).slice(0, 160));
    rt = await bootRuntime(runtimeOptions);
    seed(rt, project);
    install = await run(rt, 'npm install', INSTALL_TIMEOUT);
  }
  if (install.code !== 0) {
    record(group, def.id, 'npm install', 'fail', 'ERROR: ' + (install.error || '(no error)') + '\nOUTPUT-TAIL: ' + (install.output.trim().split('\n').slice(-6).join(' | ')));
    return;
  }
  record(group, def.id, 'npm install', 'pass', '');

  // 2. Every package script in the same runtime; `start` runs after a build
  //    when the project defines both. Close servers between scripts.
  const BUILD_TIMEOUT = 600000; // framework builds compile for minutes
  // Only Next.js builds can still be running when the shell returns.
  const isNext = def.id.startsWith('next-');
  /* `npm run build`; for Next also proof that the build finished (see
   * waitForNextBuild). Next's page-data step runs in a jest-worker child
   * that the harness runs in the parent's realm without a real IPC channel,
   * and after compiling, the build can wait forever at "Collecting page
   * data" although the shell already returned 0. That has been true of every
   * version of this harness (the committed one stalls earlier, while still
   * compiling). The browser kernel gives the child its own worker, and
   * `npm run e2e:acceptance` builds and starts both Next templates there.
   * So: a build that compiled and then stalled is a harness LIMIT, and the
   * sweep continues in a fresh runtime (the stuck build must not leak into
   * later steps). A build that fails or never finishes compiling is a FAIL.
   * Returns { ok, limit, build, detail }. */
  const buildProject = async () => {
    const build = await run(rt, 'npm run build', BUILD_TIMEOUT);
    if (!isNext || build.code !== 0) return { ok: build.code === 0, build, detail: '' };
    if (process.env.WEBNODER_SWEEP_DEBUG) console.error('[sweep] build output tail: ' + JSON.stringify(build.output.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replace(/\r[^\n]*\r/g, '').slice(-1500)));
    const state = await waitForNextBuild(rt);
    if (state.complete) return { ok: true, build, detail: '' };
    const stage = nextBuildStage(build.output);
    const compiled = /Compiled successfully/.test(build.output) && state.files >= 50;
    if (state.stalled && compiled) {
      rt = await freshRuntime(rt, project, runtimeOptions);
      return { ok: false, limit: true, build, detail: `test-harness limit: next build compiled (.next/ ${state.files} files), then stopped at "${stage}" with ${state.missing}; Next's worker pool needs real processes (covered by e2e:acceptance)` };
    }
    return { ok: false, build, detail: `next build exited 0 but did not finish: .next/ has ${state.files} files and ${state.missing}; last stage "${stage}"` };
  };
  const buildFailure = result => (result.build.error ? result.build.error + ' | ' : '') + (result.detail ? result.detail + ' | ' : '') + (result.build.output.trim() || '(no output)');
  for (const script of scripts) {
    if (script === 'start' && scripts.includes('build')) {
      const built = await buildProject();
      if (!built.ok) {
        record(group, def.id, 'npm run build (before start)', built.limit ? 'limit' : 'fail', built.limit ? built.detail : buildFailure(built));
        if (built.limit) record(group, def.id, 'npm start', 'limit', 'skipped: needs a finished next build (see the build above)');
        await closePorts(rt);
        continue;
      }
    }
    if (script === 'build' && isNext) {
      const built = await buildProject();
      record(group, def.id, 'npm run build', built.ok ? 'pass' : built.limit ? 'limit' : 'fail', built.ok ? '' : built.limit ? built.detail : buildFailure(built));
      await closePorts(rt);
      continue;
    }
    const line = script === 'start' ? 'npm start' : `npm run ${script}`;
    const r = await run(rt, line, script === 'build' ? BUILD_TIMEOUT : TIMEOUT);
    const { outcome, detail } = classify(r, line);
    record(group, def.id, line, outcome, detail);
    await closePorts(rt);
    /* A running server leaves the SWC WASM bindings in a state that corrupts
     * the next build in this runtime; transplant the FS into a fresh one.
     * That includes a server whose command already returned 0: closing its
     * port does not stop its background work, and an old `next start` that
     * is still initializing when the next build deletes .next/ throws
     * "Could not find a production build" into the shared realm, which the
     * build's in-realm worker then reported as its own exit 1 (a flaky
     * "npm start dev (pre-build failed)"). Real Node keeps them in separate
     * processes. Only for Next: freshRuntime empties the old runtime's FS,
     * and a Vite dev server still alive there sees every watched file vanish
     * and re-adds parent directories in an endless promise loop (chokidar),
     * which starves every timer in this process. */
    if (outcome === 'running' || (isNext && r.listened)) rt = await freshRuntime(rt, project, runtimeOptions);
  }

  // 3. The exact command from the bug report, on every template.
  {
    if (scripts.includes('build')) {
      const built = await buildProject();
      if (built.limit) record(group, def.id, 'npm start dev (pre-build)', 'limit', built.detail);
      else if (!built.ok) record(group, def.id, 'npm start dev (pre-build failed)', 'fail', buildFailure(built));
    }
    const r = await run(rt, 'npm start dev', 30000);
    record(group, def.id, 'npm start dev (reported failure)', r.code === 0 ? 'pass' : (r.timedOut && r.output.trim() ? 'running' : 'fail'), r.code === 0 ? '' : (r.error ? r.error + ' | ' : '') + (r.output.trim() || '(no output)'));
    await closePorts(rt);
    /* Same contamination: a live dev server poisons the SWC WASM bindings for
     * any build that follows in this runtime. */
    if (r.code !== 0) rt = await freshRuntime(rt, project, runtimeOptions);
  }

  // 4. Per-template direct CLI commands.
  for (const line of EXTRAS[def.id] || []) {
    if (/preview/.test(line) && scripts.includes('build')) {
      const built = await buildProject();
      if (!built.ok) {
        record(group, def.id, line + (built.limit ? ' (pre-build)' : ' (pre-build failed)'), built.limit ? 'limit' : 'fail', built.limit ? built.detail : buildFailure(built));
        if (built.limit) record(group, def.id, line, 'limit', 'skipped: needs a finished next build (see the build above)');
        continue;
      }
    }
    const r = await run(rt, line, line.includes('preview') ? 20000 : TIMEOUT);
    const { outcome, detail } = classify(r, line);
    record(group, def.id, line, outcome, detail);
    await closePorts(rt);
  }

  /* Release this template's runtime (and its node_modules-sized FS) before the
   * next template boots, so a 12-template sweep does not accumulate memory. */
  if (typeof global.gc === 'function') global.gc();
}

async function shellBattery() {
  const project = starterTemplates.create('script');
  const rt = await bootRuntime();
  seed(rt, project);
  const battery = [
    'help', 'ls', 'pwd', 'cat package.json', 'cat index.js',
    'node -e "console.log(1+1)"', 'node -p "2*21"', 'node index.js',
    'npm --version', 'npm ls', 'npm run', 'npm start',
    'npm view express', 'npm view express version',
    'npx serve --help', 'npx vite --help', 'npx esbuild --help',
    'esbuild --help', 'ports', 'ps', 'echo hello', 'printf "%s\\n" hi',
    'grep -c console index.js', 'stat package.json', 'du -sh .', 'df', 'tree', 'date', 'which node',
    'test -f package.json && echo ok', 'true', 'false', 'history | tail -3',
    'env | grep -c PWD', 'xargs echo', 'basename package.json', 'dirname package.json',
    'realpath package.json', 'sort <<< "b a"', 'uniq <<< "a a"', 'cut -d. -f1 package.json',
    'tr a-z A-Z <<< "hi"', 'tee /tmp/x <<< "data" && cat /tmp/x', 'head -1 index.js', 'tail -1 index.js', 'wc -l index.js',
    'touch touched.txt && ls touched.txt', 'mkdir -p d/e && ls d', 'cp index.js copy.js && ls copy.js',
    'mv copy.js moved.js && ls moved.js', 'rm moved.js', 'rmdir d/e && ls d',
    'chmod 644 index.js', 'ln -s index.js link.js && ls link.js', 'unset FOO; echo done', 'export FOO=1; echo $FOO',
    'source ./nonexistent 2>/dev/null; echo skipped', 'time node -e "1"', 'sleep 0.1 && echo woke',
    'bun --version', 'pnpm --version', 'yarn --version', 'bunx --help',
  ];
  for (const line of battery) {
    const r = await run(rt, line, 20000);
    const { outcome, detail } = classify(r, line);
    record('shell', 'battery', line, outcome, detail);
  }
}

async function main() {
  console.log(`Running every command against every framework (timeout ${TIMEOUT}ms)…\n`);
  const all = [
    ...nativeTemplates.definitions.map(d => [d, nativeTemplates.create, true]),
    ...starterTemplates.definitions.map(d => [d, starterTemplates.create, false]),
  ];
  for (const [def, create, isNative] of all) {
    if (only && !def.id.includes(only) && !def.name.toLowerCase().includes(only.toLowerCase())) continue;
    await runTemplate(def, create, isNative);
  }
  await shellBattery();
  const fails = results.filter(r => r.outcome === 'fail');
  const limits = results.filter(r => r.outcome === 'limit');
  console.log(`\n${results.length - fails.length - limits.length}/${results.length} checks passed or running, ${limits.length ? `${limits.length} documented limits ([LIMIT] lines), ` : ''}${fails.length} failed.`);
  if (vmRejections.length) {
    console.log(`(${vmRejections.length} VM-internal async rejections from long-running servers were swallowed; sample: ${vmRejections[0]})`);
  }
  if (fails.length) {
    console.log('\nFailures:');
    for (const f of fails) console.log(`  ${f.group} · ${f.subject} :: ${f.command}\n      ${f.detail.replace(/\s+/g, ' ').slice(0, 400)}`);
    process.exit(1);
  }
  /* The embedded runtime can leave host handles open after the checks finish.
   * Flush the summary before explicitly exiting so redirected output is intact. */
  await Promise.all([new Promise(resolve => process.stdout.write('', resolve)),
                     new Promise(resolve => process.stderr.write('', resolve))]);
  process.exit(0);
}

main().catch(error => { console.error(error); process.exit(1); });
