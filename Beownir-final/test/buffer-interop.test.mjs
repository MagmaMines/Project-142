import test from 'node:test';
import assert from 'node:assert/strict';
import { loadRuntime } from './helpers/runtime.mjs';

const rt = loadRuntime();

test('Buffer public methods have Node-compatible enumerable descriptors', () => {
  for (const [runtime, native] of [[rt.CORE.buffer.Buffer, Buffer], [rt.CORE.buffer.Buffer.prototype, Buffer.prototype]]) {
    for (const key of Object.getOwnPropertyNames(runtime)) {
      const actual = Object.getOwnPropertyDescriptor(runtime, key);
      const expected = Object.getOwnPropertyDescriptor(native, key);
      if (expected && typeof actual.value === 'function' && key !== 'constructor') {
        assert.equal(actual.enumerable, expected.enumerable, key);
        assert.equal(actual.writable, expected.writable, key);
        assert.equal(actual.configurable, expected.configurable, key);
      }
    }
  }
});

test('safer-buffer style API copying preserves the streaming decoder methods', () => {
  // Use the real module loader: a dependency copies own enumerable statics,
  // excluding unsafe allocators, before a separate consumer calls isBuffer.
  rt.FS['/project/safer-copy.cjs'] = { c: `
    const Native = require('buffer').Buffer;
    const Safe = {};
    for (const key in Native) {
      if (Object.prototype.hasOwnProperty.call(Native, key) && key !== 'allocUnsafe' && key !== 'allocUnsafeSlow') Safe[key] = Native[key];
    }
    Safe.prototype = Native.prototype;
    module.exports = { Buffer: Safe };
  ` };
  rt.FS['/project/stream-decoder.cjs'] = { c: `
    const Buffer = require('./safer-copy.cjs').Buffer;
    const decoder = new (require('string_decoder').StringDecoder)('utf8');
    const source = Buffer.from('नमस्ते 🌍');
    if (!Buffer.isBuffer(source) || Buffer.isBuffer(new Uint8Array(1))) throw new Error('incorrect buffer recognition');
    if (Buffer.alloc(2, 'x').toString() !== 'xx') throw new Error('allocation failed');
    const parts = [source.subarray(0, 2), source.subarray(2, source.length - 1), source.subarray(source.length - 1)];
    module.exports = parts.map(part => decoder.write(Buffer.isBuffer(part) ? part : Buffer.from(part))).join('') + decoder.end();
  ` };
  try {
    assert.equal(rt.evaluate(`require('/project/stream-decoder.cjs')`), 'नमस्ते 🌍');
    assert.equal(rt.evaluate(`typeof require('/project/safer-copy.cjs').Buffer.allocUnsafe`), 'undefined');
  } finally {
    delete rt.FS['/project/safer-copy.cjs'];
    delete rt.FS['/project/stream-decoder.cjs'];
  }
});
