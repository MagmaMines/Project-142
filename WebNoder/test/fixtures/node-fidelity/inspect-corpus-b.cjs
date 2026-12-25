module.exports = () => {
  class MyMap extends Map {} class MyArr extends Array {} class MySet extends Set {}
  const throwing = { get bad() { throw new Error('nope'); }, ok: 1 };
  const e1 = new Error('msg'); Object.defineProperty(e1, 'message', { get() { throw new Error('x'); } }); e1.stack = 'Error: msg\n    at a (/a.js:1:1)';
  const e2 = new Error('weird'); e2.name = 42; e2.stack = '42: weird\n    at a (/a.js:1:1)';
  const e3 = new RangeError('r'); e3.stack = 'RangeError: r\n    at b (/b.js:1:1)'; e3.extra = { deep: [1, 2] };
  const agg = new AggregateError([new Error('a1')], 'agg'); agg.stack = 'AggregateError: agg\n    at c (/c.js:1:1)'; agg.errors[0].stack = 'Error: a1\n    at d (/d.js:1:1)';
  const nullErr = Object.setPrototypeOf(new Error('np'), null);
  const ownTag = { [Symbol.toStringTag]: 'Own', a: 1 };
  class WithTag { constructor() { this.v = 1; } get [Symbol.toStringTag]() { return 'Special'; } }
  const objNoCtor = Object.create({ inherited: 1 }); objNoCtor.own = 2;
  const protoChain = Object.create(Object.create(null)); protoChain.x = 1;
  return {
    myMap: new MyMap([[1, 2]]), myArr: MyArr.from([1, 2, 3]), mySet: new MySet(['s']),
    throwing, e1, e2, e3, agg, nullErr, ownTag, withTag: new WithTag(), objNoCtor, protoChain,
    errArr: [e3, 'x'], deepArr: [[[[[1]]]]], deepMap: new Map([[{ k: { j: { i: 1 } } }, new Set([[1, [2, [3]]]])]]),
    longKeys: { aVeryLongPropertyNameNumberOne: 'value one is long', aVeryLongPropertyNameNumberTwo: 'value two is long too' },
    nums: [1.5, -2.25, 1e21, 1e-7, 0.1, 123456789, -0, 7, 8],
    negArr: [-1, -22, -333, 4444, -55555, 6, 7],
    manyObjs: Array.from({ length: 7 }, (_, i) => ({ i })),
    strWithNl: ['a\nb', 'c'], unicodeKeys: { 'ключ': 1, 'clé': 2, $dollar: 3, _u: 4 },
    date: Object.assign(new Date(0), { extra: 1 }), re: Object.assign(/x/, { extra: 1 }),
    fnWithManyProps: Object.assign(function f() {}, { a: 1, b: 'two', c: [3] }),
    symbolDesc: [Symbol('with\nnewline'), Symbol.iterator],
    nestedEmpty: { a: {}, b: [], c: new Map(), d: new Set(), e: Object.create(null) },
  };
};
