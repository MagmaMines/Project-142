module.exports = () => {
  const big = {}; for (let i = 0; i < 30; i++) big['key' + i] = i * 3;
  const circ = { a: 1 }; circ.self = circ; circ.list = [circ];
  const c2 = { x: {} }; c2.x.y = c2; c2.z = c2.x;
  class Foo { constructor() { this.x = 1; } }
  class Bar extends Foo { constructor() { super(); this.y = [1, 2]; } }
  class Tagged { get [Symbol.toStringTag]() { return 'Tg'; } }
  const sparse = [1, , 3]; sparse[10] = 5;
  const arrExtra = [1, 2]; arrExtra.foo = 'bar';
  const fnProps = function withProps() {}; fnProps.a = 1;
  const errWithCode = new TypeError('boom'); errWithCode.code = 'ERR_X'; errWithCode.stack = 'TypeError: boom\n    at a (/p/x.js:1:1)\n    at b (/p/y.js:2:2)';
  const errNoStack = new Error('nostack'); errNoStack.stack = '';
  const errCause = new Error('outer', { cause: new Error('inner') }); errCause.stack = 'Error: outer\n    at z (/p/z.js:1:1)'; errCause.cause.stack = 'Error: inner\n    at q (/p/q.js:3:3)';
  const errNamed = new Error('m'); errNamed.name = 'CustomThing'; errNamed.stack = 'CustomThing: m\n    at k (/p/k.js:1:1)';
  class MyErr extends Error {} const myErr = new MyErr('sub'); myErr.stack = 'Error: sub\n    at w (/p/w.js:1:1)';
  const longStr = 'line one is here\nline two is here and it is long enough to need a split across lines\nthree';
  return {
    prim: [1, -0, NaN, Infinity, 1n, true, undefined, null, Symbol('s'), Symbol(), 'plain'],
    strings: ["it's", 'say "hi"', `both ' and "`, 'all \' " `', 'nul\x00byte', 'tab\tnew\nline', '\u001b[31mred', 'back\\slash', 'lone \ud800 surrogate', 'emoji 😀', 'x'.repeat(120)],
    longStr, inObjLongStr: { s: longStr },
    arr10: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    arr30: Array.from({ length: 30 }, (_, i) => i * 37),
    arr120: Array.from({ length: 120 }, (_, i) => i),
    strs: ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'eta', 'theta'],
    mixedArr: [1, 'two', 3, 'four', 5, 'six', 7, { eight: 8 }],
    bigints: [1n, 22n, 333n, 4444n, 55555n, 666666n, 7777777n],
    objarr: [{ id: 1, name: 'one' }, { id: 2, name: 'two' }, { id: 3, name: 'three' }],
    longobj: { name: 'webnoder-runtime', version: '3.0.0-rc.6', description: 'A browser Node runtime', main: 'index.js', license: 'MIT' },
    big,
    nested: { a: { b: { c: { d: 1 } } }, arr: [[1, [2, [3, [4]]]]] },
    deepNested: { l1: { l2: { l3: { l4: { l5: 1 } } } } },
    pkg: { name: 'x', scripts: { build: 'vite build', dev: 'vite', test: 'vitest run --coverage' }, dependencies: { react: '^18.2.0', 'react-dom': '^18.2.0', '@types/node': '^22' } },
    map: new Map([['a', 1], ['b', { c: 2 }]]), emptyMap: new Map(), bigMap: new Map(Array.from({ length: 8 }, (_, i) => ['k' + i, i])),
    set: new Set([1, 'two', [3]]), emptySet: new Set(),
    sparse, arrExtra, holes: new Array(5), emptyArr: [], emptyObj: {},
    symkey: { [Symbol('s')]: 1, 'key-with-dash': 2, '1abc': 3, __proto__x: 4, 'quote\'key': 5 },
    classinst: new Foo(), sub: new Bar(), tagged: new Tagged(),
    nullproto: Object.assign(Object.create(null), { a: 1 }), emptyNull: Object.create(null),
    fns: { f() {}, af: async () => {}, gf: function* gen() {}, agf: async function* ag() {}, cls: class Baz {}, ext: class Q extends Foo {}, anon: (() => () => {})(), fnProps },
    errWithCode, errNoStack, errCause, errNamed, myErr, nestedErr: { e: errWithCode },
    date: new Date(0), badDate: new Date(NaN), re: /ab+c/gi,
    typed: new Uint8Array([1, 2, 3]), f64: new Float64Array([1.5, -0, NaN]), big64: new BigInt64Array([1n, 2n]), emptyTyped: new Int16Array(0),
    ab: new ArrayBuffer(4), dv: new DataView(new ArrayBuffer(2)),
    boxed: [new Number(3), new String('ab'), new Boolean(false), Object(Symbol('bx')), Object(5n)],
    weak: [new WeakMap(), new WeakSet()],
    circ, c2,
    args: (function () { return arguments; })(1, 'a'),
    getters: { get g() { return 1; }, set s(v) {}, get gs() { return 2; }, set gs(v) {} },
    nonEnum: Object.defineProperty({ v: 1 }, 'hidden', { value: 2, enumerable: false }),
    custom: { [Symbol.for('nodejs.util.inspect.custom')](depth, opts) { return 'CUSTOM(' + depth + ')'; } },
    customObj: { inner: { [Symbol.for('nodejs.util.inspect.custom')]() { return { replaced: true }; } } },
    customMultiline: { inner: { [Symbol.for('nodejs.util.inspect.custom')]() { return 'line1\nline2'; } } },
    numericKeys: { 1: 'a', 2: 'b', x: 'c' },
    wideArr: ['日本語', '中文字', '한국어', 'abc', 'def', 'ghi', 'jkl'],
    objInArr: [[1, 2, [3, 4, [5, 6, [7, 8]]]], { a: [{ b: { c: {} } }] }],
    matrix: [[1, 2, 3], [4, 5, 6], [7, 8, 9]],
    longArrOfStr: Array.from({ length: 26 }, (_, i) => String.fromCharCode(97 + i).repeat(i % 5 + 1)),
  };
};
