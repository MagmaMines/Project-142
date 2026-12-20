#!/usr/bin/env node
/**
 * Heavy-dependency stress test: installs real, widely used npm packages from
 * the public registry into the embedded worker runtime (booted in a VM the way
 * the browser IDE boots it) and runs a behavioural check per package — real
 * HTTP round trips over the virtual network, real crypto, real worker threads
 * and child processes, real builds — not just `require()`.
 *
 * Each group under test/heavy-deps/<group>/ is one project:
 *   package.json   the dependencies (latest releases, so the run tracks what
 *                  users actually install today)
 *   checks/*.cjs|.mjs  one script per area; passes when it exits 0 and prints
 *                  `PASS <name>` (name = file name without extension)
 *   commands.json  optional [{ id, cmd, expect, timeoutMs }] shell commands
 *                  (test runners, bundlers) whose output must match `expect`
 *   files/         optional extra project files, copied to /project/
 * test/heavy-deps/_shared/ is copied to /project/_shared/.
 *
 * Usage:
 *   node tools/heavy-deps.mjs --group=backend [--only=axios,ws] [--json=out.json]
 *   node tools/heavy-deps.mjs --list
 * Run one group per process: a group's node_modules can be hundreds of MB.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadRuntime, initToolchain } from '../test/helpers/runtime.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const suiteDir = path.join(root, 'test', 'heavy-deps');
const args = process.argv.slice(2);
const arg = name => { const hit = args.find(a => a.startsWith('--' + name + '=')); return hit ? hit.slice(name.length + 3) : null; };
const groups = fs.readdirSync(suiteDir).filter(name => !name.startsWith('_') && fs.existsSync(path.join(suiteDir, name, 'package.json'))).sort();

if (args.includes('--list')) { console.log(groups.join('\n')); process.exit(0); }
const group = arg('group');
if (!group || !groups.includes(group)) { console.error('usage: node tools/heavy-deps.mjs --group=<' + groups.join('|') + '>'); process.exit(2); }
const only = arg('only') ? new Set(arg('only').split(',')) : null;
const CHECK_TIMEOUT = Number(arg('timeout') || 240000);
const INSTALL_TIMEOUT = 2400000;

/* Rejections from servers and workers still running inside the VM belong to
 * the VM; record them instead of crashing the run. */
const vmRejections = [];
/* In the browser an exception thrown from a microtask/timer inside the
 * runtime reaches the worker's self.onerror (and a rejection its
 * onunhandledrejection), which reports it and fails the process the way Node
 * does. In this VM they surface on the host process instead: forward them to
 * the runtime that is running, so a swallowed crash cannot turn into a hang. */
let activeRuntime = null;
process.on('unhandledRejection', reason => {
  vmRejections.push(String(reason && reason.stack || reason).slice(0, 400));
  try { activeRuntime?.sandbox?.self?.onunhandledrejection?.({ reason, preventDefault() {} }); } catch {}
});
process.on('uncaughtException', error => {
  vmRejections.push('uncaught: ' + String(error && error.stack || error).slice(0, 400));
  try { activeRuntime?.sandbox?.self?.onerror?.(String(error && error.message || error), '', 0, 0, error); } catch {}
});

function readTree(dir, prefix, into) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name), target = prefix + '/' + entry.name;
    if (entry.isDirectory()) { into[target] = { d: true, m: Date.now() }; readTree(full, target, into); }
    else into[target] = { c: fs.readFileSync(full, 'utf8'), m: Date.now() };
  }
  return into;
}

async function boot() {
  /* The host fetch becomes the runtime's *native* fetch (registry access),
   * while the runtime keeps its own fetch wrapper, which routes localhost
   * URLs to virtual servers exactly as in the browser. */
  const rt = loadRuntime({ keep: true, ipc: false, globals: { fetch: (...a) => fetch(...a) } });
  await initToolchain(rt);
  return rt;
}

async function run(rt, line, timeout) {
  const from = rt.posts.length;
  let timer;
  const timedOut = new Promise(resolve => { timer = setTimeout(() => resolve({ timedOut: true }), timeout); });
  const result = await Promise.race([rt.run(line).then(r => r, e => ({ code: 1, error: String(e && e.stack || e) })), timedOut]);
  clearTimeout(timer);
  const text = rt.posts.slice(from).filter(m => m.type === 'stdout' || m.type === 'stderr').map(m => String(m.data)).join('');
  return { ...result, output: text };
}

const strip = s => s.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replace(/\r/g, '');

const groupDir = path.join(suiteDir, group);
const results = [];
const started = Date.now();
const rt = await boot();
activeRuntime = rt;
const live = rt.getFS();
const files = {};
files['/project/package.json'] = { c: fs.readFileSync(path.join(groupDir, 'package.json'), 'utf8'), m: Date.now() };
readTree(path.join(suiteDir, '_shared'), '/project/_shared', files);
files['/project/_shared'] = { d: true, m: Date.now() };
files['/project/checks'] = { d: true, m: Date.now() };
readTree(path.join(groupDir, 'checks'), '/project/checks', files);
if (fs.existsSync(path.join(groupDir, 'files'))) readTree(path.join(groupDir, 'files'), '/project', files);
for (const [p, entry] of Object.entries(files)) live[p] = entry;
rt.evaluate("CWD = '/project'; processObj.env.PWD = '/project';");

console.log(`[heavy-deps] group ${group}: npm install…`);
let install = await run(rt, 'npm install', INSTALL_TIMEOUT);
for (let attempt = 2; install.code !== 0 && attempt <= 3; attempt++) {
  console.log(`[heavy-deps] install attempt ${attempt - 1} failed (${strip(install.error || install.output).trim().split('\n').pop()}); retrying`);
  install = await run(rt, 'npm install', INSTALL_TIMEOUT);
}
const installSeconds = Math.round((Date.now() - started) / 1000);
if (install.code !== 0) {
  console.log(`[FAIL] ${group} :: npm install\n${strip(install.error || '')}\n${strip(install.output).slice(-3000)}`);
  process.exit(1);
}
const deps = Object.keys(JSON.parse(files['/project/package.json'].c).dependencies || {});
const versions = {};
for (const name of deps) {
  const entry = rt.getFS()['/project/node_modules/' + name + '/package.json'];
  try { versions[name] = JSON.parse(typeof entry.c === 'string' ? entry.c : Buffer.from(entry.c).toString()).version; } catch { versions[name] = '?'; }
}
const moduleCount = Object.keys(rt.getFS()).filter(p => p.startsWith('/project/node_modules/') && p.endsWith('/package.json')).length;
console.log(`[heavy-deps] installed ${deps.length} direct deps (${moduleCount} package.json files) in ${installSeconds}s`);

const checks = fs.readdirSync(path.join(groupDir, 'checks')).filter(f => /\.(c|m)?js$/.test(f)).sort()
  .map(file => ({ id: file.replace(/\.(c|m)?js$/, ''), cmd: 'node checks/' + file, expect: null, timeoutMs: CHECK_TIMEOUT }));
const commandsFile = path.join(groupDir, 'commands.json');
if (fs.existsSync(commandsFile)) for (const c of JSON.parse(fs.readFileSync(commandsFile, 'utf8'))) checks.push({ timeoutMs: CHECK_TIMEOUT, ...c });

/* Every check runs in a freshly booted runtime with the installed filesystem
 * transplanted in (it is plain data). A check that leaves work behind — or
 * exits early while work is still running — then cannot leak output or
 * failures into the next check's result. */
const installedFS = { ...rt.getFS() };
async function checkRuntime() {
  const fresh = await boot();
  activeRuntime = fresh;
  const target = fresh.getFS();
  for (const [p, entry] of Object.entries(installedFS)) if (!p.startsWith('/.webnoder')) target[p] = entry;
  fresh.evaluate("CWD = '/project'; processObj.env.PWD = '/project';");
  return fresh;
}

for (const check of checks) {
  if (only && !only.has(check.id)) continue;
  const t0 = Date.now();
  const checkRt = await checkRuntime();
  const r = await run(checkRt, check.cmd, check.timeoutMs);
  /* Late output (after the command settled) is a bug in itself: in Node the
   * process would still be alive. Give it a moment and report it. */
  await new Promise(resolve => setTimeout(resolve, 1500));
  const late = strip(checkRt.posts.filter(m => m.type === 'stdout' || m.type === 'stderr').map(m => String(m.data)).join('')).slice(strip(r.output).length).trim();
  const output = strip(r.output);
  const expect = check.expect ? new RegExp(check.expect) : new RegExp('PASS ' + check.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b');
  const ok = !r.timedOut && (r.code ?? 0) === 0 && expect.test(output) && !late;
  const seconds = ((Date.now() - t0) / 1000).toFixed(1);
  const detail = (output + (r.error ? '\n' + r.error : '') + (late ? '\n--- output after the command settled ---\n' + late : '')).trim();
  results.push({ id: check.id, cmd: check.cmd, ok, seconds: Number(seconds), timedOut: !!r.timedOut, code: r.code ?? null, late: !!late, tail: ok ? undefined : detail.slice(-4000) });
  console.log(`[${ok ? 'PASS' : 'FAIL'}] ${group} :: ${check.id} (${seconds}s)${ok ? '' : r.timedOut ? ' — timed out' : late ? ' — output after settle' : ' — exit ' + r.code}`);
  if (!ok) console.log('        ' + detail.split('\n').slice(-30).join('\n        '));
}

const passed = results.filter(r => r.ok).length;
const summary = { group, passed, total: results.length, installSeconds, totalSeconds: Math.round((Date.now() - started) / 1000), modules: moduleCount, versions, results, vmRejections: vmRejections.slice(0, 20) };
const jsonOut = arg('json');
if (jsonOut) { fs.mkdirSync(path.dirname(path.resolve(jsonOut)), { recursive: true }); fs.writeFileSync(jsonOut, JSON.stringify(summary, null, 2) + '\n'); }
console.log(`\n[heavy-deps] ${group}: ${passed}/${results.length} checks passed (install ${installSeconds}s, total ${summary.totalSeconds}s)`);
await new Promise(resolve => process.stdout.write('', resolve));
process.exit(passed === results.length ? 0 : 1);
