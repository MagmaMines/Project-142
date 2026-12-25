import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL as hostPathToFileURL, fileURLToPath as hostFileURLToPath } from 'node:url';
import { loadRuntime } from './helpers/runtime.mjs';

/* Regression rows for every root cause that kept `next build` (webpack, SWC
 * through the WASM twin, jest-worker page-data/static workers) from finishing
 * inside the runtime. The full pipeline is proven in a real browser by
 * test/browser/next-build-e2e.cjs; these rows pin each fix in the Node VM. */

const rt = loadRuntime();
const fs = rt.CORE.fs;
const strip = text => String(text).replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '');
const write = (path, body) => { fs.mkdirSync(path.slice(0, path.lastIndexOf('/')), { recursive: true }); fs.writeFileSync(path, body); };
const run = async line => { const result = await rt.run(line); return { ...result, out: strip(result.stdout).trim() }; };

/* ---------- SWC native-signature adapter ---------- */

const makeAdapter = () => rt.evaluate(`(() => {
  const calls = []; let active = 0, peak = 0;
  const wasm = {
    transform: (src, opts) => { active++; peak = Math.max(peak, active); calls.push({ src, opts }); return new Promise(r => setTimeout(() => { active--; r({ code: 'T:' + src, opts }); }, 2)); },
    transformSync: (src, opts) => ({ code: 'S:' + src, opts }),
    parse: (src, opts) => Promise.resolve(JSON.stringify({ type: 'Module', src, opts })),
  };
  return { adapter: nextSwcNativeAdapter(wasm), calls, peak: () => peak };
})()`);

test('swc adapter: transform(undefined, {filename}) reads the file like native swc (next-swc-loader pitch)', async () => {
  write('/project/swc-pitch/page.js', 'export default function Page() { return 1 }\n');
  const { adapter } = makeAdapter();
  const opts = Buffer.from(JSON.stringify({ filename: '/project/swc-pitch/page.js', jsc: {} }));
  const out = await adapter.transform(undefined, false, opts);
  assert.equal(out.code, 'T:export default function Page() { return 1 }\n');
  assert.equal(out.opts.filename, '/project/swc-pitch/page.js');
  /* Relative filenames resolve against the cwd, and a source-less call without
   * a filename rejects instead of compiling the literal text "undefined". */
  const relative = await adapter.transform(undefined, false, Buffer.from(JSON.stringify({ filename: 'swc-pitch/page.js' })));
  assert.match(relative.code, /^T:export default function Page/);
  await assert.rejects(adapter.transform(undefined, false, Buffer.from('{}')), /no source and no options\.filename/);
  assert.equal(adapter.transformSync(undefined, false, opts).code, 'S:export default function Page() { return 1 }\n');
});

test('swc adapter: string, Buffer and AST sources keep the native call shapes', async () => {
  const { adapter } = makeAdapter();
  assert.equal((await adapter.transform('a', false, Buffer.from('{"x":1}'))).code, 'T:a');
  assert.equal((await adapter.transform(Buffer.from('b'), false, { x: 2 })).code, 'T:b');
  const ast = { type: 'Module', body: [] };
  const viaAst = await adapter.transform(JSON.stringify(ast), true, Buffer.from('{}'));
  assert.deepEqual(viaAst.code, 'T:' + ast);
  assert.equal((await adapter.minify(Buffer.from('let  a = 1'))).code, 'let  a = 1');
});

test('swc adapter: async transforms are capped so wasm linear memory does not balloon', async () => {
  const { adapter, peak } = makeAdapter();
  const results = await Promise.all(Array.from({ length: 12 }, (_, i) => adapter.transform('m' + i, false, Buffer.from('{}'))));
  assert.deepEqual(results.map(r => r.code), Array.from({ length: 12 }, (_, i) => 'T:m' + i));
  assert.ok(peak() <= 2, 'at most two transforms in flight, saw ' + peak());
});

/* ---------- vm contexts (Next's evalManifest + deepFreeze) ---------- */

test('vm.runInNewContext does not plant a globalThis self-reference on the context', async () => {
  write('/project/vm-ctx/main.js', `
const vm = require('vm');
const ctx = { process: { env: { A: '1' } } };
vm.runInNewContext('globalThis.__RSC_MANIFEST = (globalThis.__RSC_MANIFEST || {}); globalThis.__RSC_MANIFEST["/page"] = { a: process.env.A }; var top = 5;', ctx);
console.log(JSON.stringify(Object.keys(ctx)), JSON.stringify(ctx.__RSC_MANIFEST), ctx.top);
const freeze = o => { if (Object.isFrozen(o)) return o; for (const v of Object.values(o)) if (v && typeof v === 'object') freeze(v); return Object.freeze(o); };
freeze(ctx); console.log('frozen', Object.isFrozen(ctx));
const c2 = vm.createContext({ n: 1 }); vm.runInContext('n++; this.m = 2; globalThis.k = 3;', c2); console.log(c2.n, c2.m, c2.k);
console.log(vm.runInNewContext('this === globalThis', {}), typeof globalThis.__RSC_MANIFEST);
`);
  const { code, out } = await run('node vm-ctx/main.js');
  assert.equal(code, 0, out);
  assert.deepEqual(out.split('\n'), [
    '["process","__RSC_MANIFEST","top"] {"/page":{"a":"1"}} 5',
    'frozen true',
    '2 2 3',
    'true undefined',
  ]);
});

test('vm.createContext(DONT_CONTEXTIFY) returns a global that owns its JS built-ins (jsdom >= 31.3)', async () => {
  write('/project/vm-ctx/dont-contextify.js', `
const vm = require('vm');
const g = vm.createContext(vm.constants.DONT_CONTEXTIFY);
const own = n => Object.prototype.hasOwnProperty.call(g, n);
console.log(['Object', 'Array', 'Promise', 'JSON', 'Math', 'eval', 'console'].every(own), Object.keys(g).length, g.globalThis === g);
const d = Object.getOwnPropertyDescriptor(g, 'Object'), i = Object.getOwnPropertyDescriptor(g, 'Infinity');
console.log(d.writable, d.enumerable, d.configurable, i.writable, i.configurable);
console.log(typeof g.Object.prototype, vm.runInContext('this', g) === g, vm.runInContext('typeof Array.prototype.map', g));
g.answer = 42; console.log(vm.runInContext('answer + 1', g));
`);
  const { code, out } = await run('node vm-ctx/dont-contextify.js');
  assert.equal(code, 0, out);
  /* Expected lines are real Node 22's output for the same script. */
  assert.deepEqual(out.split('\n'), ['true 0 true', 'true false true false false', 'object true function', '43']);
});

/* ---------- process environment ---------- */

test('NODE_ENV starts unset like real Node (next build must pick the production runtime)', () => {
  const fresh = loadRuntime({ keep: true });
  assert.equal(fresh.evaluate('processObj.env.NODE_ENV'), undefined);
  assert.equal(fresh.evaluate("'NODE_ENV' in processObj.env"), false);
  assert.equal(fresh.evaluate('processObj.env.HOME'), '/');
});

/* ---------- module preparation ---------- */

test('CommonJS bundles with ESM-looking strings are not sent through esbuild', () => {
  const needs = (file, source) => rt.evaluate(`needsTransform(${JSON.stringify(file)}, ${JSON.stringify(source)})`);
  const cjsWithStrings = '"use strict";\nconst tpl = `\nimport { x } from "y";\nexport default x;\n`;\nmodule.exports = { tpl };\n';
  assert.equal(needs('/project/node_modules/big/bundle.js', cjsWithStrings), false);
  assert.equal(needs('/project/node_modules/big/bin.js', '#!/usr/bin/env node\nconst s = ";export default 1";\nrequire("./x");\n'), false);
  assert.equal(needs('/project/node_modules/big/dyn.js', 'module.exports = () => import("./lazy.js");\n'), false);
  assert.equal(needs('/project/src/esm.js', 'import fs from "fs";\nexport const a = 1;\n'), true);
  assert.equal(needs('/project/src/meta.js', 'const u = import.meta.url;\nmodule.exports = u;\n'), true);
  assert.equal(needs('/project/src/jsx.js', 'import React from "react";\nconst el = <div/>;\n'), true);
  assert.equal(needs('/project/src/types.ts', 'const a: number = 1;\n'), true);
});

test('children inherit only real transforms, not every untransformed CommonJS file', () => {
  const list = rt.evaluate(`(() => {
    const before = new Map(preparedModules);
    preparedModules.clear();
    preparedModules.set('/project/a.js', { source: 'module.exports = 1', code: 'module.exports = 1' });
    preparedModules.set('/project/b.ts', { source: 'export const b: number = 1', code: 'exports.b = 1' });
    const out = transferablePreparedModules().map(([path]) => path);
    preparedModules.clear(); for (const [k, v] of before) preparedModules.set(k, v);
    return out;
  })()`);
  assert.deepEqual(JSON.parse(JSON.stringify(list)), ['/project/b.ts']);
});

/* ---------- stdio ---------- */

test('child stdio write after end reports asynchronously instead of throwing on every tick', async () => {
  const result = await rt.evaluate(`(async () => {
    const stream = kernelStdio('stdout');
    stream.writable = false; stream.writableEnded = true;
    let threw = null, ret;
    try { ret = stream.write('late spinner frame'); } catch (error) { threw = error.code; }
    const viaCallback = await new Promise(resolve => stream.write('x', error => resolve(error && error.code)));
    const viaEvent = await new Promise(resolve => { stream.once('error', error => resolve(error.code)); stream.write('y'); });
    return { threw, ret, viaCallback, viaEvent };
  })()`);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), { threw: null, ret: false, viaCallback: 'ERR_STREAM_WRITE_AFTER_END', viaEvent: 'ERR_STREAM_WRITE_AFTER_END' });
});

/* ---------- streams used by webpack's graceful-fs ---------- */

test('stream classes are callable like Node (graceful-fs: Writable.call(this))', async () => {
  write('/project/gfs-call/main.js', `
const { Writable } = require('stream'); const util = require('util');
function W(o) { Writable.call(this, o); this.mine = 1; } util.inherits(W, Writable);
const got = []; W.prototype._write = function (c, e, cb) { got.push(String(c)); cb(); };
const w = new W(); w.write('hi'); w.end(() => console.log('end', w.mine, got.join(','), w instanceof Writable));
`);
  const { code, out } = await run('node gfs-call/main.js');
  assert.equal(code, 0, out);
  assert.equal(out, 'end 1 hi true');
});

test('fs.WriteStream finishes large callback-batched writes, then rename sees the file', async () => {
  write('/project/ws-batch/main.js', `
const fs = require('fs');
const chunks = [Buffer.alloc(1000, 1), Buffer.alloc(3 * 1024 * 1024, 7), Buffer.alloc(5000, 2), Buffer.alloc(300, 3)];
const opened = [];
const s = fs.createWriteStream('/project/ws-batch/out.bin_');
s.on('open', fd => opened.push(typeof fd));
s.on('error', e => { console.log('error', e.message); process.exitCode = 1; });
s.on('finish', () => {
  console.log('finished', fs.statSync('/project/ws-batch/out.bin_').size, opened.join(','));
  fs.rename('/project/ws-batch/out.bin_', '/project/ws-batch/out.bin', err => console.log('renamed', !err && fs.existsSync('/project/ws-batch/out.bin')));
});
let i = 0;
const batch = err => { if (err) return; if (i === chunks.length) { s.end(); return; } s.write(chunks[i++], batch); };
batch();
`);
  const { code, out } = await run('node ws-batch/main.js');
  assert.equal(code, 0, out);
  assert.deepEqual(out.split('\n'), ['finished ' + (1000 + 3 * 1024 * 1024 + 5000 + 300) + ' number', 'renamed true']);
});

test('fs.WriteStream end(chunk, cb) and ReadStream start/end ranges', async () => {
  write('/project/ws-range/main.js', `
const fs = require('fs');
const s = fs.createWriteStream('/project/ws-range/o.txt');
s.write('hello ');
s.end('world', () => {
  console.log('end', fs.readFileSync('/project/ws-range/o.txt', 'utf8'));
  const parts = []; fs.createReadStream('/project/ws-range/o.txt', { start: 6, end: 10 }).on('data', c => parts.push(String(c))).on('end', () => console.log('range', parts.join('')));
});
`);
  const { code, out } = await run('node ws-range/main.js');
  assert.equal(code, 0, out);
  assert.deepEqual(out.split('\n'), ['end hello world', 'range world']);
});

/* ---------- url.pathToFileURL ---------- */

test('pathToFileURL / fileURLToPath match Node, resolving relative paths against cwd', async () => {
  const cases = ['/a/b c/d', 'rel/x.js', '@next/swc-wasm-nodejs', '/x/@scope/p?q#h', '/p/100%/ü', 'dir/', './a/../b'];
  write('/project/ptf/main.js', `const { pathToFileURL, fileURLToPath } = require('url');
console.log(JSON.stringify(${JSON.stringify(cases)}.map(c => { const u = pathToFileURL(c).href; return [u.replace('file:///project', 'file://CWD'), fileURLToPath(u).replace(/^\\/project/, 'CWD')]; })));`);
  const { code, out } = await run('node ptf/main.js');
  assert.equal(code, 0, out);
  const cwd = process.cwd();
  const cwdHref = hostPathToFileURL(cwd).href;
  const expected = cases.map(c => { const u = hostPathToFileURL(c).href; return [u.replace(cwdHref, 'file://CWD'), hostFileURLToPath(u).replace(cwd, 'CWD')]; });
  assert.deepEqual(JSON.parse(out), expected);
});
