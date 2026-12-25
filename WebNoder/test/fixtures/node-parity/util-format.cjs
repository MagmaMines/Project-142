const util = require('util');
class P { toString() { return 'P!'; } }
const cases = [['%s', 'str'], ['%s', 42], ['%s', -0], ['%s', 5n], ['%s', Symbol('q')], ['%s', { a: { b: { c: 1 } } }], ['%s', [1, [2, [3]]]], ['%s', new P()], ['%s', new Error('boom').message], ['%s', null], ['%s', undefined],
  ['%d', '42'], ['%d', 5n], ['%d', -0], ['%d', {}], ['%i', '42.9px'], ['%i', 7n], ['%f', '1.5e3x'], ['%j', { a: [1] }], ['%O', { a: { b: { c: { d: {} } } } }], ['%o', [1]], ['%c%s', 'color:red', 'x'],
  ['%%s %s', 'a'], ['%s %s', 'only'], ['100%'], ['%x %s', 'y'], ['a', 'b', 3, { c: 1 }], [{ z: 1 }, 'tail', 2n], ['%s:%s', 'a', 'b', 'c', -0], ['%', 'x'], ['%%', 'x'], ['%%']];
for (const c of cases) console.log(JSON.stringify(util.format(...c)));
const circ = {}; circ.self = circ; console.log(util.format('%j', circ));
console.log(util.formatWithOptions({ colors: false, depth: 0 }, '%O', { a: { b: 1 } }));
