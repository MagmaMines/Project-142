import test from 'node:test';
import assert from 'node:assert/strict';
import { loadRuntime } from './helpers/runtime.mjs';
const rt = loadRuntime();
const modes = expression => JSON.parse(rt.evaluate(`JSON.stringify(normalizeVirtualStdio(${expression}))`));
test('virtual stdio accepts inherited numeric descriptors, standard streams, null defaults and IPC', () => {
  assert.deepEqual(modes('[0, 1, 2]'), { modes: ['inherit', 'inherit', 'inherit'], ipc: false });
  assert.deepEqual(modes('[processObj.stdin, processObj.stdout, processObj.stderr, "ipc"]'), { modes: ['inherit', 'inherit', 'inherit'], ipc: true });
  assert.deepEqual(modes('[null, "overlapped", "ignore"]'), { modes: ['pipe', 'pipe', 'ignore'], ipc: false });
  assert.deepEqual(modes('"inherit"'), { modes: ['inherit', 'inherit', 'inherit'], ipc: false });
  assert.throws(() => modes('[9, 1, 2]'), /Virtual stdio/);
});
