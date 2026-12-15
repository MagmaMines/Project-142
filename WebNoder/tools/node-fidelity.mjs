#!/usr/bin/env node
// Node output fidelity: byte-for-byte comparison of what users *see* —
// util.inspect / console.log rendering, node:assert messages and diffs,
// deep-equality outcomes, stack positions and error shapes — between the
// single-file runtime and real Node.
//
// Expected output is pinned in test/fixtures/node-fidelity/golden.json, captured
// from a real Node release (see its "node" field). Pinning keeps CI deterministic
// when a newer Node 22.x patch changes formatting; refresh deliberately with
//   node tools/node-fidelity.mjs --update     (requires Node 22)
// `npm run fidelity` prints the report; test/node-fidelity.test.mjs asserts it.
//
// Not covered here (see the browser suites instead): synchronous child_process
// calls, which need the cross-origin-isolated relay that this VM harness lacks.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const fixtureDir = path.join(root, 'test', 'fixtures', 'node-fidelity');
const goldenFile = path.join(fixtureDir, 'golden.json');

/** Script fixtures run as /project/<name>; supporting files are copied alongside. */
export const scripts = ['inspect.cjs', 'inspect-mixed.cjs', 'console.cjs', 'deep-equal.cjs', 'assert.cjs', 'assert-partial.cjs', 'positions.cjs', 'positions-line1.cjs'];
const supportFiles = ['inspect-corpus-a.cjs', 'inspect-corpus-b.cjs'];

function stageProject() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'webnoder-fidelity-'));
  fs.writeFileSync(path.join(dir, 'package.json'), '{"name":"demo"}');
  for (const name of [...scripts, ...supportFiles]) fs.copyFileSync(path.join(fixtureDir, name), path.join(dir, name));
  return dir;
}

/** Captures golden output from the Node running this file. */
export async function captureGolden() {
  const { cases, errorProbe } = await import(path.join(fixtureDir, 'errors.mjs'));
  const dir = stageProject();
  try {
    const run = file => execFileSync(process.execPath, [file], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 15000 });
    const golden = { node: process.version, scripts: {}, errors: {} };
    for (const name of scripts) golden.scripts[name] = run(name).split(dir).join('/project');
    for (const [name, body] of Object.entries(cases)) {
      for (const sub of ['ne', 'd2', 'x', 'a']) fs.rmSync(path.join(dir, sub), { recursive: true, force: true });
      fs.writeFileSync(path.join(dir, 'probe.cjs'), errorProbe(body.split('/project').join(dir)));
      let line;
      try { line = run('probe.cjs').trim().split('\n').pop(); } catch (error) { line = 'CRASH'; }
      golden.errors[name] = line.split(dir).join('/project');
    }
    return golden;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** Runs every fixture inside the runtime and compares it with the golden output. */
export async function runFidelity({ loadRuntime }) {
  const golden = JSON.parse(fs.readFileSync(goldenFile, 'utf8'));
  const { cases, errorProbe } = await import(path.join(fixtureDir, 'errors.mjs'));
  const rows = [];
  for (const name of scripts) {
    const rt = loadRuntime();
    for (const file of [...scripts, ...supportFiles]) rt.FS['/project/' + file] = { c: fs.readFileSync(path.join(fixtureDir, file), 'utf8'), m: Date.now() };
    // Redirected to a file: the terminal's 128 KiB/s output budget must not truncate the corpus.
    const outFile = '/project/.fidelity-' + name + '.out';
    const result = await rt.run('node ' + name + ' > ' + outFile.slice('/project/'.length));
    const written = rt.FS[outFile] ? rt.FS[outFile].c : '';
    const stdout = typeof written === 'string' ? written : Buffer.from(written).toString('utf8');
    delete rt.FS[outFile];
    const expected = golden.scripts[name].split('\n'), actual = stdout.split('\n');
    const mismatches = [];
    for (let i = 0; i < Math.max(expected.length, actual.length); i++) if (expected[i] !== actual[i]) mismatches.push({ line: i + 1, expected: expected[i], actual: actual[i] });
    rows.push({ kind: 'script', name, lines: expected.length, ok: mismatches.length === 0 && result.code === 0, mismatches, code: result.code, stderr: result.stderr });
  }
  const rt = loadRuntime();
  for (const [name, body] of Object.entries(cases)) {
    for (const key of Object.keys(rt.FS)) if (/^\/project\/(ne|d2|x|a)(\/|$)/.test(key)) delete rt.FS[key];
    rt.FS['/project/probe.cjs'] = { c: errorProbe(body), m: Date.now() };
    const result = await Promise.race([rt.run('node probe.cjs'), new Promise(resolve => setTimeout(() => resolve({ stdout: '', stderr: 'timed out after 8s' }), 8000))]);
    const actual = (result.stdout.trim().split('\n').pop() || 'NO OUTPUT ' + String(result.stderr).slice(0, 200)).trim();
    rows.push({ kind: 'error', name, ok: actual === golden.errors[name], expected: golden.errors[name], actual });
  }
  const scriptRows = rows.filter(row => row.kind === 'script');
  return {
    node: golden.node,
    rows,
    lines: scriptRows.reduce((sum, row) => sum + row.lines, 0),
    lineMismatches: scriptRows.reduce((sum, row) => sum + row.mismatches.length, 0),
    passed: rows.filter(row => row.ok).length,
    total: rows.length,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--update')) {
    if (process.versions.node.split('.')[0] !== '22') { console.error(`node-fidelity: golden output must come from Node 22 (this is ${process.version})`); process.exit(1); }
    const golden = await captureGolden();
    fs.writeFileSync(goldenFile, JSON.stringify(golden, null, 1) + '\n');
    console.log(`node-fidelity: wrote ${path.relative(root, goldenFile)} from Node ${golden.node} (${Object.keys(golden.scripts).length} scripts, ${Object.keys(golden.errors).length} error cases)`);
    process.exit(0);
  }
  const { loadRuntime } = await import(path.join(root, 'test', 'helpers', 'runtime.mjs'));
  const report = await runFidelity({ loadRuntime });
  for (const row of report.rows) {
    if (row.ok) continue;
    console.log(`\nFAIL ${row.kind} ${row.name}`);
    if (row.kind === 'error') console.log(`  node:    ${row.expected}\n  runtime: ${row.actual}`);
    else for (const m of row.mismatches.slice(0, 5)) console.log(`  line ${m.line}\n    node:    ${JSON.stringify(m.expected)}\n    runtime: ${JSON.stringify(m.actual)}`);
  }
  console.log(`\n${report.passed}/${report.total} fidelity checks match Node ${report.node} (${report.lines - report.lineMismatches}/${report.lines} script output lines identical)\n`);
  process.exit(report.passed === report.total ? 0 : 1);
}
