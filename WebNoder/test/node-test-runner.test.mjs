// node:test inside the runtime: tests run on their own after the entry
// evaluates, report like Node 22 (spec / tap / dot), and a failure exits 1.
// `node --test` discovers files. A silent exit 0 here would hide real failures
// from every CI-style workflow built on the SDK, so these are hard gates.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadRuntime } from './helpers/runtime.mjs';

const rt = loadRuntime({ keep: true });
const write = (file, text) => rt.evaluate(`CORE.fs.mkdirSync(require('path').dirname(${JSON.stringify(file)}), { recursive: true }); CORE.fs.writeFileSync(${JSON.stringify(file)}, ${JSON.stringify(text)}); 1`);
async function run(line) {
  const from = rt.posts.length;
  const code = await rt.executeLine(line);
  const text = rt.posts.slice(from).filter(m => m.type === 'stdout' || m.type === 'stderr').map(m => m.data).join('').replace(/\x1b\[[0-9;]*m/g, '');
  return { code, text };
}

test.before(async () => {
  await write('/project/nt/math.test.js', `const test = require('node:test'); const assert = require('node:assert');
test('adds', () => assert.equal(1 + 1, 2));
test('compares objects', () => assert.deepStrictEqual({ a: 1 }, { a: 2 }));
test.describe('suite', () => {
  let calls = 0;
  test.beforeEach(() => { calls++; });
  test.it('async with timer', async () => { await new Promise(r => setTimeout(r, 5)); assert.equal(calls, 1); });
  test.it.skip('skipped');
  test.it('parent', async t => { await t.test('child', () => {}); });
});`);
  await write('/project/nt/pass.test.js', `require('node:test')('fine', () => {});`);
  await write('/project/nt/test/esm.test.mjs', `import { describe, it } from 'node:test'; import assert from 'node:assert/strict';
describe('esm', () => { it('works', () => assert.ok(true)); it('later', { todo: 'not yet' }, () => { throw new Error('todo failure is not fatal'); }); });`);
  await write('/project/nt/broken.test.js', `this is not javascript`);
});

test('a failing test file exits 1 and prints a Node-style spec report', async () => {
  const { code, text } = await run('cd /project/nt && node math.test.js');
  assert.equal(code, 1, text);
  assert.match(text, /✔ adds \(/);
  assert.match(text, /✖ compares objects \(/);
  assert.match(text, /AssertionError \[ERR_ASSERTION\]: Expected values to be strictly deep-equal/);
  assert.match(text, /▶ suite\n {2}✔ async with timer/);
  assert.match(text, /﹣ skipped \([\d.]+ms\) # SKIP/);
  assert.match(text, / {4}✔ child/);
  assert.match(text, /ℹ tests 6\nℹ suites 1\nℹ pass 4\nℹ fail 1\nℹ cancelled 0\nℹ skipped 1\nℹ todo 0/);
  assert.match(text, /✖ failing tests:/);
  assert.doesNotMatch(text, /runtime-source|worker-runtime|testRunTest/, 'internal frames are hidden');
});

test('a passing file exits 0', async () => {
  const { code, text } = await run('cd /project/nt && node pass.test.js');
  assert.equal(code, 0, text);
  assert.match(text, /ℹ pass 1\nℹ fail 0/);
});

test('node --test discovers files, runs them in order, and a load error becomes a failing test', async () => {
  const { code, text } = await run('cd /project/nt && node --test');
  assert.equal(code, 1, text);
  assert.match(text, /✖ \/project\/nt\/broken\.test\.js/);
  assert.match(text, /✔ fine/);
  assert.match(text, /▶ esm/);
  assert.match(text, /✖ later \([\d.]+ms\) # TODO not yet/);
  assert.match(text, /ℹ todo 1/);
});

test('node --test --test-reporter=tap emits TAP 13 with nested plans and YAML diagnostics', async () => {
  const { code, text } = await run('cd /project/nt && node --test --test-reporter=tap pass.test.js test/');
  assert.equal(code, 0, text);
  assert.match(text, /^TAP version 13\n# Subtest: fine\nok 1 - fine\n {2}---\n {2}duration_ms: [\d.]+\n {2}type: 'test'\n {2}\.\.\.\n/);
  assert.match(text, / {4}not ok 2 - later # TODO not yet\n/);
  assert.match(text, / {4}1\.\.2\nok 2 - esm\n {2}---\n {2}duration_ms: [\d.]+\n {2}type: 'suite'\n/);
  assert.match(text, /\n1\.\.2\n# tests 3\n# suites 1\n# pass 2\n# fail 0\n/);
});

test('node --test supports globs, --test-name-pattern and the dot reporter', async () => {
  const pattern = await run('cd /project/nt && node --test --test-name-pattern=adds math.test.js');
  assert.equal(pattern.code, 0, pattern.text);
  assert.match(pattern.text, /ℹ tests 1\n/);
  const dots = await run('cd /project/nt && node --test "**/*.mjs" --test-reporter=dot');
  assert.equal(dots.code, 0, dots.text);
  assert.match(dots.text, /^\.\.\n/);
});

test('node --test reports a missing path and an unknown reporter as errors', async () => {
  assert.equal((await run('cd /project/nt && node --test missing/')).code, 1);
  const reporter = await run('cd /project/nt && node --test --test-reporter=junit');
  assert.equal(reporter.code, 1);
  assert.match(reporter.text, /spec, tap and dot/);
});

test('node --test with no matching files prints an empty summary and exits 0', async () => {
  await write('/project/empty/readme.txt', 'no tests');
  const { code, text } = await run('cd /project/empty && node --test');
  assert.equal(code, 0, text);
  assert.match(text, /ℹ tests 0\n/);
});

test('a MessagePort inside an IPC payload serializes to {} like Node (tinypool/vitest forks)', async () => {
  const out = await rt.evaluate(`(() => { const { MessageChannel } = require('worker_threads'); const ch = new MessageChannel(); const json = JSON.stringify({ port: ch.port1, n: 1 }); ch.port1.close(); return json; })()`);
  assert.equal(out, '{"port":{},"n":1}');
});

test('node --check parses without executing (CommonJS, ESM with imports, top-level await)', async () => {
  await write('/project/chk/side-effect.cjs', `require('fs').writeFileSync('/project/chk/ran.txt', 'yes'); module.exports = 1;`);
  await write('/project/chk/imports.mjs', `import missing from 'package-that-is-not-installed';\nconst data = await Promise.resolve(missing);\nexport default data;`);
  await write('/project/chk/broken.js', `function oops( {\n  return 1;\n}`);
  let r = await run('cd /project/chk && node --check side-effect.cjs && node -c imports.mjs && echo checked');
  assert.equal(r.code, 0, r.text);
  assert.match(r.text, /checked/);
  r = await run('cd /project/chk && ls');
  assert.doesNotMatch(r.text, /ran\.txt/, '--check must not run the program');
  r = await run('cd /project/chk && node --check broken.js');
  assert.equal(r.code, 1, r.text);
  assert.match(r.text, /\/project\/chk\/broken\.js[\s\S]*SyntaxError/);
  r = await run('cd /project/chk && node --check nope.js');
  assert.equal(r.code, 1);
  assert.match(r.text, /Cannot find module '\/project\/chk\/nope\.js'/);
  // flags after the entry belong to the program, so `-c` there is not --check
  await write('/project/chk/args.js', `console.log(process.argv.slice(2).join(','));`);
  r = await run('cd /project/chk && node args.js -c x');
  assert.match(r.text, /-c,x/);
});
