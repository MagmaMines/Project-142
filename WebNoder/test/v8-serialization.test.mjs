// v8.serialize / v8.deserialize inside the runtime must speak V8's wire format
// (structured clone), not JSON: jest's haste-map cache, worker pools and other
// tools store Maps, Sets, Dates and typed arrays with it. A JSON stand-in
// silently turned Maps into {} and broke the second jest run in a workspace.
// The bytes are compared with the host Node.js, which is the reference.
// The other core fixes jest 30 needed (vm context accessors, stream's
// EventEmitter statics for jest-worker) are pinned here too.
import test from 'node:test';
import assert from 'node:assert/strict';
import v8 from 'node:v8';
import { loadRuntime } from './helpers/runtime.mjs';

const rt = loadRuntime({ keep: true });
async function node(code) {
  const from = rt.posts.length;
  const exit = await rt.executeLine('node -e ' + JSON.stringify(code.replace(/\n/g, ' ')));
  const text = rt.posts.slice(from).filter(m => m.type === 'stdout' || m.type === 'stderr').map(m => m.data).join('').replace(/\x1b\[[0-9;]*m/g, '');
  return { exit, text: text.trim() };
}

// Each expression is evaluated both here and in the runtime.
const VALUES = [
  'undefined', 'null', 'true', '42', '-7', '2 ** 31', '-0', 'NaN', '1.5',
  "'hello'", "'h€llo 🌍'", "'x€'", "'é'", '123n', '-(2n ** 70n)',
  "({ 1: 1, a: -1, b: 1.5, nested: { c: [1, 2, { d: null }] } })",
  '[1, , 3]', "Object.assign([1], { x: 2 })",
  'new Date(1700000000123)', '/a+b/gimsuy',
  "new Map([['a', 1], ['b', new Set([1, 'x'])]])", 'new Set([true, 2n])',
  'new Uint8Array([1, 2, 3])', "Buffer.from('hey')", 'new Float64Array([1.25, -2])', 'new Int16Array([-1, 2])', 'new BigInt64Array([-1n])',
  'new Uint8Array(new ArrayBuffer(8), 2, 3)', 'new ArrayBuffer(3)', '[Object(1), Object("s"), Object(true), Object(1n)]',
  '(() => { const o = { v: 1 }; return [o, o, { o }]; })()',
  '(() => { const a = { name: "a" }; a.self = a; return a; })()',
  "new Map([['/p/a.js', ['a', 1, 0, 0, '', null]]])",
];

test('v8.serialize output is byte-identical to Node.js', async () => {
  const program = `const v8 = require('v8'); for (const x of [${VALUES.join(', ')}]) console.log(v8.serialize(x).toString('hex'));`;
  const { exit, text } = await node(program);
  assert.equal(exit, 0, text);
  const lines = text.split('\n');
  const expected = VALUES.map(source => v8.serialize((0, eval)('(' + source + ')')).toString('hex'));
  for (let i = 0; i < VALUES.length; i++) assert.equal(lines[i], expected[i], VALUES[i]);
});

test('v8.deserialize reads Node.js bytes and keeps structure, identity and cycles', async () => {
  const hosted = { files: new Map([['/p/a.js', ['a', 1]]]), when: new Date(5), tags: new Set(['x']), bytes: Buffer.from('ok'), big: 9n, err: new RangeError('bad') };
  hosted.self = hosted;
  const hex = v8.serialize(hosted).toString('hex');
  const { exit, text } = await node(`const v8 = require('v8'); const v = v8.deserialize(Buffer.from('${hex}', 'hex'));
console.log(v.files instanceof Map, v.files.get('/p/a.js')[1], v.when instanceof Date, v.when.getTime(), v.tags.has('x'), Buffer.isBuffer(v.bytes), v.bytes.toString(), v.big === 9n, v.err instanceof RangeError, v.err.message, v.self === v);
const back = v8.deserialize(v8.serialize(v)); console.log(back.files.get('/p/a.js').join('|'), back.self === back);`);
  assert.equal(exit, 0, text);
  assert.equal(text, 'true 1 true 5 true true ok true true bad true\na|1 true');
});

test('v8.serialize rejects values structured clone cannot carry, like Node.js', async () => {
  const { text } = await node(`const v8 = require('v8'); for (const bad of [() => 1, Symbol('s'), Promise.resolve()]) { try { v8.serialize(bad); console.log('no error'); } catch (e) { console.log(e.message); } }
try { v8.deserialize(Buffer.from('x')); } catch (e) { console.log(e.message); }`);
  assert.equal(text, ['() => 1 could not be cloned.', 'Symbol(s) could not be cloned.', '#<Promise> could not be cloned.', 'Unable to deserialize cloned data due to invalid or unsupported version.'].join('\n'));
});

test('a vm context can carry and overwrite copied global accessors (jest-environment-node)', async () => {
  // jest copies the global's property descriptors onto its context, then
  // fake timers read and replace them through the context.
  const { exit, text } = await node(`const vm = require('vm'); const ctx = {};
for (const key of ['performance', 'queueMicrotask', 'setTimeout']) { const d = Object.getOwnPropertyDescriptor(globalThis, key); if (d) Object.defineProperty(ctx, key, d); }
vm.createContext(ctx);
console.log(vm.runInContext('typeof performance.now()', ctx));
vm.runInContext('performance = { now: () => 42 }', ctx);
console.log(vm.runInContext('performance.now()', ctx));
const user = {}; Object.defineProperty(user, 'boom', { get() { throw new TypeError('user getter'); }, configurable: true }); vm.createContext(user);
try { vm.runInContext('boom', user); } catch (e) { console.log(e.message); }`);
  assert.equal(exit, 0, text);
  assert.equal(text, 'number\n42\nuser getter');
});

test("require('stream') inherits EventEmitter's statics, like Node.js (jest-worker)", async () => {
  const { text } = await node(`const s = require('stream'), E = require('events'); class W extends s.EventEmitter {} console.log(s.EventEmitter === E, typeof s.once, typeof s.defaultMaxListeners, new W() instanceof E);`);
  assert.equal(text, 'true function number true');
});
