#!/usr/bin/env node
/* Chromium release acceptance: the same suites, in the same order, as the old
 * `npm run e2e:loading && ...` chain, but every suite runs (one failure no
 * longer hides the rest), and on GitHub Actions each failure is published as a
 * check annotation with its log tail, plus one summary notice. Annotations
 * are readable through the REST API even when logs cannot be downloaded.
 *
 *   node tools/run-acceptance.mjs [--only id,id] [--list]
 */
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
export const acceptanceSuites = [
  { id: 'loading', file: 'loading-e2e.cjs' },
  { id: 'starter', file: 'web-ide-starter-e2e.cjs' },
  { id: 'recovery', file: 'workspace-recovery-e2e.cjs' },
  { id: 'ide-input', file: 'ide-launch-input-e2e.cjs' },
  { id: 'ide-accessibility', file: 'ide-accessibility-e2e.cjs' },
  { id: 'react-api', file: 'react-express-e2e.cjs' },
  { id: 'react-api-ide', file: 'react-express-e2e.cjs', args: ['--ide'] },
  { id: 'sql-example', file: 'connected-example-e2e.cjs' },
  { id: 'sdk-examples', file: 'sdk-examples-e2e.cjs' },
  { id: 'http-socket', file: 'http-socket-e2e.cjs' },
  { id: 'nuxt-dev', file: 'nuxt-dev-e2e.cjs' },
  { id: 'processes', file: 'processes-starter-e2e.cjs' },
  { id: 'sync-process', file: 'sync-process-e2e.cjs' },
  { id: 'next-build-app', file: 'next-build-e2e.cjs', env: { NEXT_E2E_REBUILD: '1' } },
  { id: 'next-build-pages', file: 'next-build-e2e.cjs', env: { NEXT_E2E_TEMPLATE: 'next-pages-native' } },
  { id: 'portability', file: 'host-portability-e2e.cjs' },
  { id: 'sdk-embed', file: '../embed/embed-e2e.cjs' },
  { id: 'sdk-api-contract', file: '../embed/api-contract-e2e.cjs' },
  { id: 'boot-handshake', file: 'boot-handshake-e2e.cjs' },
];

const TAIL_LINES = 60;
const SUITE_DEADLINE_MS = 20 * 60 * 1000;
const annotate = Boolean(process.env.GITHUB_ACTIONS);

function githubAnnotation(level, title, message) {
  const escape = text => String(text).replace(/\x1b\[[0-9;]*m/g, '').replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
  process.stdout.write('\n::' + level + ' title=' + escape(title).replace(/[:,]/g, ' ') + '::' + escape(message).slice(0, 60000) + '\n');
}

function runSuite(suite) {
  console.log('\n[acceptance] ' + suite.id);
  const started = performance.now();
  return new Promise(resolve => {
    const child = spawn(process.execPath, [path.join(root, 'test/browser', suite.file), ...(suite.args || [])], {
      cwd: root,
      env: { ...process.env, ...(suite.env || {}) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const tail = [];
    for (const [stream, sink] of [[child.stdout, process.stdout], [child.stderr, process.stderr]]) {
      let partial = '';
      stream.on('data', chunk => {
        sink.write(chunk);
        const lines = (partial + chunk).split('\n');
        partial = lines.pop();
        for (const line of lines) { tail.push(line); if (tail.length > TAIL_LINES) tail.shift(); }
      });
    }
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, SUITE_DEADLINE_MS);
    const finish = code => {
      clearTimeout(timer);
      const seconds = Math.round((performance.now() - started) / 1000);
      const passed = code === 0 && !timedOut;
      if (timedOut) tail.push('Suite exceeded the ' + SUITE_DEADLINE_MS / 60000 + '-minute safety deadline.');
      resolve({ id: suite.id, passed, code, seconds, tail });
    };
    child.once('error', error => { tail.push(String(error)); finish(null); });
    child.once('exit', code => finish(code));
  });
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv.includes('--list')) { for (const suite of acceptanceSuites) console.log(suite.id); return; }
  const onlyIndex = argv.indexOf('--only');
  const only = onlyIndex >= 0 ? new Set(String(argv[onlyIndex + 1] || '').split(',').filter(Boolean)) : null;
  if (only) for (const id of only) if (!acceptanceSuites.some(s => s.id === id)) throw new Error('Unknown acceptance suite: ' + id);
  const selected = only ? acceptanceSuites.filter(s => only.has(s.id)) : acceptanceSuites;
  const results = [];
  for (const suite of selected) {
    const result = await runSuite(suite);
    results.push(result);
    if (!result.passed && annotate) githubAnnotation('error', 'acceptance / ' + result.id + ' failed (exit ' + result.code + ' ' + result.seconds + 's)', result.tail.join('\n'));
  }
  const failed = results.filter(r => !r.passed);
  const summary = results.map(r => (r.passed ? 'PASS ' : 'FAIL ') + r.id + ' (' + r.seconds + 's)').join('\n');
  console.log('\n[acceptance] summary\n' + summary + '\n' + (results.length - failed.length) + '/' + results.length + ' suites passed');
  if (annotate) githubAnnotation(failed.length ? 'warning' : 'notice', 'acceptance summary ' + (results.length - failed.length) + '/' + results.length + ' passed', summary);
  process.exitCode = failed.length ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(error); process.exitCode = 1; });
}
