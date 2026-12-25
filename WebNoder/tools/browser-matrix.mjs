#!/usr/bin/env node
/** Serial, real-engine acceptance. Missing binaries are blocked, never passed. */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { launchBrowser, browserChannel } = require('../test/browser/helpers/launch.cjs');
export const root = fileURLToPath(new URL('../', import.meta.url));
export const suites = [
  { id: 'loading', group: 'loading-lifecycle', file: 'loading-e2e.cjs', args: [] },
  { id: 'starter', group: 'sdk-files-commands', file: 'web-ide-starter-e2e.cjs', args: [] },
  { id: 'sync-process', group: 'sdk-files-commands', file: 'sync-process-e2e.cjs', args: [] },
  { id: 'recovery', group: 'persistence-sql', file: 'workspace-recovery-e2e.cjs', args: [] },
  { id: 'ide-input', group: 'http-preview-input', file: 'ide-launch-input-e2e.cjs', args: [] },
  { id: 'react-api', group: 'frameworks', file: 'react-express-e2e.cjs', args: [] },
  { id: 'react-api-ide', group: 'frameworks', file: 'react-express-e2e.cjs', args: ['--ide'] },
  { id: 'sql-example', group: 'persistence-sql', file: 'connected-example-e2e.cjs', args: [] },
  { id: 'http-socket', group: 'http-preview-input', file: 'http-socket-e2e.cjs', args: [] },
  { id: 'nuxt', group: 'frameworks', file: 'nuxt-dev-e2e.cjs', args: [] },
  { id: 'host-portability', group: 'host-portability', file: 'host-portability-e2e.cjs', args: [] },
  { id: 'ide-accessibility', group: 'ide-accessibility', file: 'ide-accessibility-e2e.cjs', args: [] },
  /* The SDK on a plain third-party page: end-to-end scenarios, then a call of
   * every public method/getter/event and documented error code. */
  { id: 'sdk-embed', group: 'sdk-api', file: '../embed/embed-e2e.cjs', args: [] },
  { id: 'sdk-api-contract', group: 'sdk-api', file: '../embed/api-contract-e2e.cjs', args: [] },
  /* Boot handshake under a lost init, a lost hello and a stalled
   * DecompressionStream (NTF-225). */
  { id: 'boot-handshake', group: 'sdk-api', file: 'boot-handshake-e2e.cjs', args: [] },
];
const engines = ['chromium', 'firefox', 'webkit'];
export function parseArgs(args) {
  let browsers = engines, report = path.join(root, '.cache/browser-matrix.json');
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--browser') {
      const name = args[++i];
      if (name === 'all') browsers = engines;
      else if (engines.includes(name)) browsers = [name];
      else throw new Error('--browser must be all, chromium, firefox, or webkit');
    } else if (args[i] === '--report' && args[i + 1] && !args[i + 1].startsWith('--')) report = path.resolve(args[++i]);
    else throw new Error('Unknown or incomplete argument: ' + args[i]);
  }
  return { browsers, report };
}
export function verifiedGroups(tests) {
  return [...new Set(suites.map(s => s.group))].filter(group => suites.filter(s => s.group === group).every(s => tests.some(t => t.id === s.id && t.status === 'passed')));
}
const sha = value => crypto.createHash('sha256').update(value).digest('hex');
const ANNOTATION_LINES = 100;
/* GitHub workflow command; %, CR and LF must be escaped in the message. */
function githubAnnotation(level, title, message) {
  const escape = text => String(text).replace(/\x1b\[[0-9;]*m/g, '').replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
  process.stdout.write('\n::' + level + ' title=' + escape(title).replace(/[:,]/g, ' ') + '::' + escape(message).slice(0, 60000) + '\n');
}
async function runSuite(suite, browser) {
  console.log('\n[matrix] ' + browser + ' / ' + suite.id);
  const start = performance.now();
  return new Promise(resolve => {
    /* In GitHub Actions the suite output is also kept (last lines) so each
     * result can be published as a check annotation: annotations are readable
     * through the REST API even where log and artifact downloads are not. */
    const annotate = Boolean(process.env.GITHUB_ACTIONS);
    const child = spawn(process.execPath, [path.join(root, 'test/browser', suite.file), ...suite.args], { cwd: root, env: { ...process.env, WEBNODER_BROWSER: browser }, stdio: annotate ? ['ignore', 'pipe', 'pipe'] : 'inherit' });
    const tail = [];
    /* Startup-watchdog restarts (NTF-225) are recovered, so the suite can pass;
     * they are still reported, also on a passing suite. */
    const watchdog = [];
    if (annotate) for (const [stream, sink] of [[child.stdout, process.stdout], [child.stderr, process.stderr]]) {
      let partial = '';
      stream.on('data', chunk => {
        sink.write(chunk);
        const lines = (partial + chunk).split('\n');
        partial = lines.pop();
        for (const line of lines) {
          tail.push(line); if (tail.length > ANNOTATION_LINES) tail.shift();
          if (/worker watchdog|failed while the runtime started/.test(line) && watchdog.length < 20) watchdog.push(line);
        }
      });
    }
    let timedOut = false;
    const timeout = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, 15 * 60 * 1000);
    const finish = (code, error) => {
      clearTimeout(timeout);
      const outcome = { id: suite.id, group: suite.group, status: code === 0 && !timedOut && !error ? 'passed' : 'failed', exitCode: code, elapsedMs: Math.round(performance.now() - start), ...(timedOut ? { reason: 'Suite exceeded 15-minute safety deadline.' } : {}) };
      if (annotate) githubAnnotation(outcome.status === 'passed' ? 'notice' : 'error', browser + ' / ' + suite.id + ': ' + outcome.status + ' (exit ' + code + ', ' + Math.round(outcome.elapsedMs / 1000) + 's)', outcome.status === 'passed' ? 'passed' + (watchdog.length ? '\n' + watchdog.join('\n') : '') : tail.join('\n'));
      if (watchdog.length) outcome.watchdogRestarts = watchdog.length;
      resolve(outcome);
    };
    child.once('error', () => finish(null, true));
    child.once('exit', code => finish(code, false));
  });
}
export async function runMatrix({ browsers, report }) {
  const sourceFiles = ['tools/browser-matrix.mjs', 'test/browser/helpers/launch.cjs', ...new Set(suites.map(s => 'test/browser/' + s.file))];
  const result = {
    format: 'webnoder-browser-matrix/1',
    environment: { platform: process.platform, arch: process.arch, node: process.version, playwright: require('playwright-core/package.json').version },
    sdkSha256: sha(fs.readFileSync(path.join(root, 'o/embed/webnoder-kernel.js'))),
    suiteSha256: sha(sourceFiles.map(file => file + '\n' + fs.readFileSync(path.join(root, file), 'utf8')).join('\n')),
    browsers: [],
  };
  const save = () => { fs.mkdirSync(path.dirname(report), { recursive: true }); fs.writeFileSync(report, JSON.stringify(result, null, 2) + '\n'); };
  for (const name of browsers) {
    const channel = name === 'chromium' ? browserChannel(process.env, name) : '';
    const entry = { name, ...(channel ? { channel } : {}), version: null, status: 'blocked', verifiedGroups: [], tests: [] };
    result.browsers.push(entry);
    const previous = process.env.WEBNODER_BROWSER;
    try {
      process.env.WEBNODER_BROWSER = name;
      const browser = await launchBrowser();
      try { entry.version = browser.version(); } finally { await browser.close(); }
    } catch (error) {
      console.error('[matrix] ' + name + ' launch blocked: ' + error.message);
      entry.reason = 'Browser could not launch in this environment; no runtime support result. Install its Playwright browser and system dependencies.';
      save(); continue;
    } finally {
      if (previous === undefined) delete process.env.WEBNODER_BROWSER;
      else process.env.WEBNODER_BROWSER = previous;
    }
    for (const suite of suites) { entry.tests.push(await runSuite(suite, name)); save(); }
    entry.verifiedGroups = verifiedGroups(entry.tests);
    entry.status = entry.tests.length === suites.length && entry.tests.every(t => t.status === 'passed') ? 'passed' : 'failed';
    save();
  }
  save();
  const groupCount = new Set(suites.map(suite => suite.group)).size;
  console.log('\nBrowser matrix report: ' + report);
  for (const browser of result.browsers) console.log(browser.name + ': ' + browser.status + ' (' + browser.verifiedGroups.length + '/' + groupCount + ' verified groups)');
  return result.browsers.every(browser => browser.status === 'passed') ? 0 : 1;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try { process.exitCode = await runMatrix(parseArgs(process.argv.slice(2))); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
