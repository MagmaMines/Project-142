import test from 'node:test';
import assert from 'node:assert/strict';
import { runFidelity } from '../tools/node-fidelity.mjs';
import { loadRuntime } from './helpers/runtime.mjs';

/* What users see must match Node byte for byte: util.inspect/console.log
 * rendering, node:assert messages and diffs, deep-equality outcomes, stack
 * positions and error shapes. Expected output is pinned from a real Node 22
 * release in test/fixtures/node-fidelity/golden.json. */

const report = await runFidelity({ loadRuntime });

for (const row of report.rows.filter(row => row.kind === 'script')) {
  test(`${row.name}: all ${row.lines} output lines match Node ${report.node}`, () => {
    const detail = row.mismatches.slice(0, 5).map(m => `line ${m.line}\n  node:    ${JSON.stringify(m.expected)}\n  runtime: ${JSON.stringify(m.actual)}`).join('\n');
    assert.equal(row.code, 0, `exit code ${row.code}: ${row.stderr}`);
    assert.equal(row.mismatches.length, 0, detail);
  });
}

test(`error shapes: ${report.rows.filter(row => row.kind === 'error').length} cases match Node ${report.node}`, () => {
  const mismatches = report.rows.filter(row => row.kind === 'error' && !row.ok).map(row => `${row.name}\n  node:    ${row.expected}\n  runtime: ${row.actual}`);
  assert.deepEqual(mismatches, [], mismatches.join('\n'));
});
