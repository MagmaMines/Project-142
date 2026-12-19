// Node behaviours that real test runners and CLIs depend on, pinned against
// the host Node.js where it can answer:
// - vm.Module / SourceTextModule / SyntheticModule (--experimental-vm-modules),
//   which jest's native ESM mode and vitest's vm pools drive;
// - the SharedArrayBuffer stand-in for pages that are not cross-origin
//   isolated (tinypool, behind vitest's default forks pool, constructs one);
// - `node` option parsing: process.argv/execArgv, -r/--import preloads,
//   --input-type=module, value-taking options;
// - import.meta.resolve (builtins, parent argument, import conditions);
// - process.stdout.isTTY following pipes, redirects and $(...);
// - ES module line numbers and the uncaught-error report.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadRuntime } from './helpers/runtime.mjs';

const rt = loadRuntime({ keep: true });
const fs = rt.evaluate('CORE.fs');
const strip = text => text.replace(/\x1b\[[0-9;]*m/g, '');
async function sh(line) {
  const from = rt.posts.length;
  const exit = await rt.executeLine(line);
  const pick = type => strip(rt.posts.slice(from).filter(m => m.type === type).map(m => m.data).join(''));
  return { exit, stdout: pick('stdout'), stderr: pick('stderr') };
}
function hostNode(args, files, cwd) {
  const dir = cwd || mkdtempSync(join(tmpdir(), 'wn-cli-'));
  for (const [name, text] of Object.entries(files || {})) { mkdirSync(join(dir, name, '..'), { recursive: true }); writeFileSync(join(dir, name), text); }
  const result = spawnSync(process.execPath, args, { cwd: dir, encoding: 'utf8', env: { ...process.env, NODE_OPTIONS: '' } });
  return { dir, exit: result.status, stdout: result.stdout, stderr: result.stderr.split('\n').filter(l => !/ExperimentalWarning|--trace-warnings/.test(l)).join('\n') };
}

const VM_MODULES = `const vm = require('vm');
(async () => {
  const log = (...a) => console.log(...a);
  const ctx = vm.createContext({ log, value: 40 });
  const dep = new vm.SourceTextModule("export let count = 1; export function inc() { count++; } export default 'dflt'; log('dep runs');", { context: ctx, identifier: 'dep.mjs' });
  const syn = new vm.SyntheticModule(['x', 'y'], function () { this.setExport('x', ctx.value + 2); }, { context: ctx, identifier: 'syn' });
  const main = new vm.SourceTextModule(\`
    import d, { count, inc } from './dep.mjs';
    import * as s from 'syn';
    export { count as c } from './dep.mjs';
    log('main', d, count, s.x, s.y, typeof require);
    inc();
    log('live', count);
    log('meta', import.meta.url);
    const later = await Promise.resolve(7);
    export const answer = later * 6;
    const m = await import('dyn');
    log('dynamic', m.default);
  \`, { context: ctx, identifier: 'file:///main.mjs',
       initializeImportMeta(meta, mod) { meta.url = mod.identifier; },
       importModuleDynamically: async (spec, ref) => { const m = new vm.SyntheticModule(['default'], function () { this.setExport('default', spec + ' from ' + ref.identifier); }, { context: ctx }); await m.link(() => {}); await m.evaluate(); return m; } });
  log(main.status, main.dependencySpecifiers);
  try { main.namespace; } catch (e) { log(e.code); }
  try { await main.evaluate(); } catch (e) { log(e.code); }
  const seen = [];
  await main.link(spec => { seen.push(spec); return spec === 'syn' ? syn : dep; });
  log(main.status, dep.status, syn.status, seen);
  try { await main.link(() => {}); } catch (e) { log(e.code, e.message); }
  await main.evaluate();
  log(main.status, dep.status, Object.keys(main.namespace), main.namespace.answer, main.namespace.c, String(main.namespace[Symbol.toStringTag]));
  try { syn.setExport('z', 1); } catch (e) { log(e.name, e.code, e.message); }
  const bad = new vm.SourceTextModule('throw new Error("boom")', { context: ctx });
  await bad.link(() => {});
  try { await bad.evaluate(); } catch (e) { log('err', e.message, bad.status, bad.error.message); }
  try { await bad.evaluate(); } catch (e) { log('again', e.message); }
  try { new vm.SourceTextModule('export const = 1'); } catch (e) { log(e.name); }
  try { new vm.Module(); } catch (e) { log(e.name); }
  const nodyn = new vm.SourceTextModule('export default await import("x").catch(e => e.code)');
  await nodyn.link(() => {}); await nodyn.evaluate(); log(nodyn.namespace.default);
  const a = new vm.SourceTextModule("import { b } from 'b'; export const a = 'A'; export const fromB = () => b;", { identifier: 'a' });
  const b = new vm.SourceTextModule("import { a } from 'a'; export const b = 'B'; export const fromA = () => a;", { identifier: 'b' });
  await a.link(s => s === 'b' ? b : a);
  await a.evaluate();
  log('cycle', a.namespace.fromB(), b.namespace.fromA(), b.status);
  log(typeof vm.Module, vm.SourceTextModule.name, Object.getPrototypeOf(vm.SourceTextModule) === vm.Module);
})();
`;

test('vm.SourceTextModule / SyntheticModule behave like Node 22 under --experimental-vm-modules', async () => {
  fs.writeFileSync('/project/vm-modules.js', VM_MODULES);
  const ours = await sh('node --experimental-vm-modules vm-modules.js');
  assert.equal(ours.exit, 0, ours.stderr);
  const host = hostNode(['--experimental-vm-modules', 'vm-modules.js'], { 'vm-modules.js': VM_MODULES });
  assert.equal(host.exit, 0, host.stderr);
  assert.equal(ours.stdout, host.stdout);
});

test('the vm module classes exist only with --experimental-vm-modules, as in Node', async () => {
  const off = await sh(`node -e "const vm = require('vm'); console.log(typeof vm.SourceTextModule, typeof vm.SyntheticModule, typeof vm.Module)"`);
  assert.equal(off.stdout.trim(), 'undefined undefined undefined');
  const env = await sh(`NODE_OPTIONS=--experimental-vm-modules node -e "console.log(typeof require('vm').SyntheticModule)"`);
  assert.equal(env.stdout.trim(), 'function');
  // a forked child inherits the option through execArgv
  fs.writeFileSync('/project/vm-child.js', "console.log('child', typeof require('vm').SourceTextModule, JSON.stringify(process.execArgv));");
  fs.writeFileSync('/project/vm-parent.js', "require('child_process').fork(__dirname + '/vm-child.js', [], { execArgv: ['--experimental-vm-modules'] });");
  const forked = await sh('node vm-parent.js');
  assert.match(forked.stdout, /child function \["--experimental-vm-modules"\]/);
});

test('node option parsing gives Node\'s argv and execArgv, runs -r/--import preloads, and detects ESM -e input', async () => {
  const files = {
    'argv.js': 'console.log(JSON.stringify(process.argv.slice(1)), JSON.stringify(process.execArgv));',
    'pre.cjs': "console.log('pre');",
    'pre.mjs': "console.log('mjs-pre');",
  };
  for (const [name, text] of Object.entries(files)) fs.writeFileSync('/project/' + name, text);
  const host = hostNode(['-e', '0'], files);
  const cases = [
    ['-e', 'console.log(JSON.stringify(process.argv.slice(1)), JSON.stringify(process.execArgv))', 'a', 'b'],
    ['-p', 'process.argv.length', 'x'],
    ['-r', './pre.cjs', 'argv.js', '--flag', 'z'],
    ['--title=x', 'argv.js', '--', 'q'],
    ['--', 'argv.js', 'k'],
    ['--require', './pre.cjs', '--import', './pre.mjs', 'argv.js'],
    ['--input-type=module', '-e', "import { sep } from 'node:path'; const v = await Promise.resolve(sep); console.log('esm', v, typeof require)"],
    ['-e', "import os from 'node:os'; console.log(typeof os.cpus)"],
    // Node's syntax detection: import() alone stays CommonJS; import.meta and top-level await make it a module.
    ['-e', "import('node:os').then(m => console.log('dyn', typeof m.cpus, typeof require))"],
    ['-e', "console.log('meta', typeof import.meta.url, typeof require)"],
    ['-e', "const s = 'import x from \"y\"'; console.log('str', typeof require)"],
    ['-e', "await 1; console.log('tla', typeof require)"],
  ];
  for (const args of cases) {
    const expected = hostNode(args, null, host.dir).stdout.split(host.dir).join('/project');
    const actual = await sh('node ' + args.map(a => "'" + a.replace(/'/g, "'\\''") + "'").join(' '));
    assert.equal(actual.stdout, expected, 'node ' + args.join(' '));
  }
  const missing = await sh('node -e');
  assert.equal(missing.exit, 9);
  assert.match(missing.stderr, /-e requires an argument/);
});

test('import.meta.resolve answers like Node: builtins, URLs, parent argument, missing files, import conditions', async () => {
  fs.mkdirSync('/project/node_modules/cond-pkg', { recursive: true });
  fs.writeFileSync('/project/node_modules/cond-pkg/package.json', JSON.stringify({ name: 'cond-pkg', exports: { import: './e.mjs', require: './c.cjs' } }));
  fs.writeFileSync('/project/node_modules/cond-pkg/e.mjs', '');
  fs.writeFileSync('/project/node_modules/cond-pkg/c.cjs', '');
  fs.mkdirSync('/project/sub', { recursive: true });
  fs.writeFileSync('/project/sub/x.js', '');
  fs.writeFileSync('/project/resolve.mjs', `const r = (...a) => { try { return import.meta.resolve(...a); } catch (e) { return e.code; } };
console.log([r('fs'), r('node:fs'), r('node:nope'), r('./nope.js'), r('data:text/javascript,1'), r('file:///a/b.js'), r('cond-pkg'), r('./x.js', 'file:///project/sub/y.js'), r('missing-pkg')].join(' '));`);
  const { stdout } = await sh('node resolve.mjs');
  assert.equal(stdout.trim(), 'node:fs node:fs node:nope file:///project/nope.js data:text/javascript,1 file:///a/b.js file:///project/node_modules/cond-pkg/e.mjs file:///project/sub/x.js ERR_MODULE_NOT_FOUND');
  // require() keeps the require condition
  const cjs = await sh(`node -e "console.log(require.resolve('cond-pkg'))"`);
  assert.equal(cjs.stdout.trim(), '/project/node_modules/cond-pkg/c.cjs');
});

test('process.stdout.isTTY is undefined when stdout goes to a pipe, file or $(...), as under a real shell', async () => {
  fs.writeFileSync('/project/tty.js', "console.log('out', process.stdout.isTTY, 'err', process.stderr.isTTY);");
  const run = async line => (await sh(line)).stdout.trim();
  assert.equal(await run('node tty.js | cat'), 'out undefined err true');
  assert.equal(await run('node tty.js > tty.txt; cat tty.txt'), 'out undefined err true');
  assert.equal(await run('echo "$(node tty.js)"'), 'out undefined err true');
  assert.equal(await run('node tty.js 2>/dev/null'), 'out true err undefined');
  assert.equal(await run('node tty.js 2>&1'), 'out true err true');
  assert.equal(await run(`node -e "process.stdout.isTTY = false; console.log(process.stdout.isTTY)"`), 'false');
});

test('ES module stack lines match the file, and the uncaught report has no runtime frames', async () => {
  fs.writeFileSync('/project/lines.mjs', 'export const a = 1;\nexport let b = 2\nexport class C {}\nexport default { a };\nnull.z;\n');
  const lines = await sh('node lines.mjs');
  assert.equal(lines.exit, 1);
  assert.match(lines.stderr, /^\/project\/lines\.mjs:5\nnull\.z;\n/);
  assert.match(lines.stderr, /at .*\/project\/lines\.mjs:5:/);
  const missing = await sh('node does-not-exist.js');
  assert.equal(missing.exit, 1);
  assert.match(missing.stderr, /Error: Cannot find module '\/project\/does-not-exist\.js' \{\n {2}code: 'MODULE_NOT_FOUND',\n {2}requireStack: \[\]\n\}/);
  assert.doesNotMatch(missing.stderr, /blob:|runNodeEntry|executeCommand/);
  fs.writeFileSync('/project/caret.js', 'function f() { null.x; }\nf();\n');
  const caret = await sh('node caret.js');
  assert.match(caret.stderr, /^\/project\/caret\.js:1\nfunction f\(\) \{ null\.x; \}\n {20}\^\n/);
});

test('without cross-origin isolation SharedArrayBuffer is an unshared stand-in that Atomics accept', async () => {
  const degraded = loadRuntime({ keep: true, globals: { SharedArrayBuffer: undefined } });
  const result = await degraded.evaluate(`(() => {
    const util = require('util');
    const s = new SharedArrayBuffer(8, { maxByteLength: 16 });
    const i = new Int32Array(s);
    Atomics.add(i, 0, 5);
    const out = { brand: Object.prototype.toString.call(s), shared: util.types.isSharedArrayBuffer(s), plain: util.types.isArrayBuffer(s),
      value: Atomics.load(i, 0), growable: s.growable, resize: typeof s.resize, inspect: util.inspect(new SharedArrayBuffer(2)) };
    s.grow(16); out.length = s.byteLength;
    out.timed = Atomics.wait(i, 0, 5, 1);
    out.notEqual = Atomics.wait(i, 0, 4);
    try { Atomics.wait(i, 0, 5); out.untimed = 'returned'; } catch (e) { out.untimed = e.code; }
    // Own prototype accessors, as in Node (devalue reads the byteLength getter at import time).
    const proto = SharedArrayBuffer.prototype;
    out.own = ['byteLength', 'maxByteLength', 'growable'].map(k => typeof Object.getOwnPropertyDescriptor(proto, k).get);
    out.getter = Object.getOwnPropertyDescriptor(proto, 'byteLength').get.call(s);
    try { Object.getOwnPropertyDescriptor(proto, 'byteLength').get.call(new ArrayBuffer(1)); out.foreign = 'accepted'; } catch (e) { out.foreign = e.constructor.name + ': ' + e.message; }
    const part = new SharedArrayBuffer(8).slice(2);
    out.slice = [Object.prototype.toString.call(part), part.byteLength, new SharedArrayBuffer(4).maxByteLength];
    return JSON.stringify(out);
  })()`);
  assert.deepEqual(JSON.parse(result), {
    brand: '[object SharedArrayBuffer]', shared: true, plain: false, value: 5, growable: true, resize: 'undefined',
    inspect: 'SharedArrayBuffer { [Uint8Contents]: <00 00>, [byteLength]: 2 }', length: 16,
    timed: 'timed-out', notEqual: 'not-equal', untimed: 'ERR_WEBNODER_ATOMICS_WAIT',
    own: ['function', 'function', 'function'], getter: 16,
    foreign: 'TypeError: Method get SharedArrayBuffer.prototype.byteLength called on incompatible receiver #<ArrayBuffer>',
    slice: ['[object SharedArrayBuffer]', 6, 4],
  });
});

test('child_process argument forms match Node: null/undefined args keep the options, bad slots throw ERR_INVALID_ARG_TYPE', async () => {
  // tinypool (vitest's forks pools) calls fork(file, undefined, { execArgv, env, stdio }).
  const probe = `const cp = require('child_process');
const out = [];
for (const [label, fn] of [
  ['spawnSync string', () => cp.spawnSync('node', 'x')],
  ['fork number', () => cp.fork('c.cjs', 5)],
  ['execFile callback', () => cp.execFile('node', ['c.cjs'], {}, 'nope')],
  ['execFile options', () => cp.execFile('node', ['c.cjs'], 5)],
  ['execFile args', () => cp.execFile('node', 5)],
]) { try { fn(); out.push(label + ' ok'); } catch (e) { out.push(label + ' ' + e.name + ' ' + e.code + ' ' + e.message); } }
out.push('lengths ' + [cp.execFile.length, cp.fork.length, cp.spawn.length].join(','));
console.log(out.join('\\n'));`;
  fs.writeFileSync('/project/cpargs.js', probe);
  const ours = await sh('node cpargs.js');
  const node = hostNode(['cpargs.js'], { 'cpargs.js': probe });
  assert.equal(ours.stdout.trim(), node.stdout.trim(), ours.stderr);
  // fork(file, undefined, options) keeping its options needs real child kernels: test/browser/processes-starter-e2e.cjs
});

test('stack frames of evaluated project code read like Node (no V8 `eval` labels), and -e errors get a code frame', async () => {
  const files = {
    'frames.js': "function f() { return new Error('x').stack.split('\\n').slice(1, 3).join('\\n'); }\nconsole.log(f());\nconsole.log([1].map(() => new Error('y').stack.split('\\n')[1])[0]);",
    'frames.mjs': "console.log([1].map(() => new Error('y').stack.split('\\n')[1])[0]);\nconsole.log(new Error('top').stack.split('\\n')[1]);",
  };
  for (const [name, text] of Object.entries(files)) fs.writeFileSync('/project/' + name, text);
  const node = hostNode(['frames.js'], files);
  const ours = await sh('node frames.js');
  assert.equal(ours.stdout.replaceAll('/project/', '<dir>/'), node.stdout.replaceAll(node.dir + '/', '<dir>/'));
  const esm = await sh('node frames.mjs');
  assert.equal(esm.stdout, '    at /project/frames.mjs:1:27\n    at /project/frames.mjs:2:13\n');
  const evalFrames = await sh(`node -e "console.log([1].map(() => new Error('e').stack.split('\\\\n')[1])[0])"`);
  assert.equal(evalFrames.stdout, '    at [eval]:1:27\n');
  const thrown = await sh(`node -e "let a = 1;\nnull.x"`);
  assert.equal(thrown.exit, 1);
  assert.match(thrown.stderr, /^\[eval\]:2\nnull\.x\n {5}\^\n\nTypeError: /, 'Node\'s exact report text, no marker or colour on a pipe');
  assert.match(thrown.stderr, /\n\nNode\.js v\d+\.\d+\.\d+\n$/);
  assert.match(thrown.stderr, /TypeError: Cannot read properties of null \(reading 'x'\)\n {4}at \[eval\]:2:6\n/);
  assert.doesNotMatch(thrown.stderr, /blob:|eval \(<anonymous>\)/);
});

test('vm.compileFunction routes import() through importModuleDynamically exactly like Node', async () => {
  // jest's native ESM mode compiles CommonJS files this way and serves their import() from its registry.
  const probe = `const vm = require('vm');
(async () => {
  const f1 = vm.compileFunction('return import("node:path")', [], { filename: __dirname + '/x.js' });
  await f1().then(m => console.log('no cb', typeof m.join), e => console.log('no cb', e.code, e.message));
  const f2 = vm.compileFunction('return import("virtual-thing", { with: { type: "json" } })', [], { filename: __dirname + '/y.js', importModuleDynamically(spec, script, attrs) { console.log('cb', spec, typeof script, script === f2, JSON.stringify(attrs)); return { hello: spec }; } });
  await f2().then(m => console.log('cb result', JSON.stringify(m)), e => console.log('cb err', e.code, e.message));
  const f3 = vm.compileFunction('return import("node:os")', [], { importModuleDynamically: vm.constants.USE_MAIN_CONTEXT_DEFAULT_LOADER });
  await f3().then(m => console.log('main ok', typeof m.cpus), e => console.log('main err', e.code));
  if (vm.SyntheticModule) {
    const f4 = vm.compileFunction('return import("synthetic")', [], { importModuleDynamically: async () => { const m = new vm.SyntheticModule(['v'], function () { this.setExport('v', 42); }); await m.link(() => {}); await m.evaluate(); return m; } });
    console.log('synthetic', (await f4()).v);
  }
})();`;
  fs.writeFileSync('/project/cf.cjs', probe);
  for (const flags of [[], ['--experimental-vm-modules']]) {
    const node = hostNode([...flags, 'cf.cjs'], { 'cf.cjs': probe });
    const ours = await sh(['node', ...flags, 'cf.cjs'].join(' '));
    assert.equal(ours.stdout, node.stdout, flags.join(' ') + '\n' + ours.stderr);
  }
});
