const vm = require('vm');
const ctx = vm.createContext({ describe: (n, f) => { console.log('describe', n); f(); } });
const fn = vm.compileFunction('describe("s", () => out(typeof require, typeof x, extra)); globalThis.marker = 1; return typeof describe;', ['require'], { parsingContext: ctx, contextExtensions: [{ extra: 'ext', out: (...a) => console.log(...a) }], filename: '/t.js' });
console.log(fn(require), ctx.marker, typeof globalThis.marker, fn.length, fn.name);
const plain = vm.compileFunction('return a + b', ['a', 'b']);
console.log(plain(2, 3));
try { vm.compileFunction('x', 'a'); } catch (e) { console.log(e.code); }
