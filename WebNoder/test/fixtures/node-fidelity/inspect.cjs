// util.inspect over two value corpora and 14 option sets; one JSON line per result.
const util = require('util');
const optionSets = [undefined, { depth: 0 }, { depth: null }, { compact: false }, { compact: true }, { breakLength: Infinity }, { sorted: true }, { showHidden: true }, { getters: true }, { colors: true }, { maxArrayLength: 3 }, { maxStringLength: 5 }, { numericSeparator: true }, { compact: 1, breakLength: 40 }];
// Values whose output legitimately differs from Node in a browser runtime:
// - weak: Node previews WeakMap/WeakSet entries through a V8-internal API under showHidden.
// - nullErr: its stack is a real call stack (frames differ by host).
const hostSpecific = new Set(['weak', 'nullErr']);
for (const corpus of [require('./inspect-corpus-a.cjs')(), require('./inspect-corpus-b.cjs')()]) {
  for (const opts of optionSets) {
    for (const [key, value] of Object.entries(corpus)) {
      if (hostSpecific.has(key)) continue;
      let text;
      try { text = util.inspect(value, opts); } catch (error) { text = 'THROW ' + error.message; }
      console.log(JSON.stringify([key, opts === undefined ? null : opts, text]));
    }
  }
}
