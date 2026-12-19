import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeEvidence } from '../tools/merge-browser-evidence.mjs';

const FORMAT = 'webnoder-browser-matrix/1';
const base = () => ({ format: FORMAT, environment: { platform: 'linux' }, sdkSha256: 'a'.repeat(64), suiteSha256: 'b'.repeat(64), browsers: [{ name: 'chromium', version: '158', status: 'passed', tests: [] }] });
const report = (over = {}, browser = { name: 'firefox', version: '159.0', status: 'passed', tests: [] }) => ({ format: FORMAT, environment: { platform: 'linux', ci: true }, sdkSha256: 'a'.repeat(64), suiteSha256: 'b'.repeat(64), browsers: [browser], ...over });

test('browser evidence merges only reports for the same SDK bundle and suite list', () => {
  const { evidence, merged } = mergeEvidence(base(), [{ label: 'browser-firefox.json', report: report() }], { currentSdkSha256: 'a'.repeat(64), source: 'GitHub Actions run 1' });
  assert.deepEqual(evidence.browsers.map(row => row.name), ['chromium', 'firefox']);
  assert.equal(evidence.browsers[1].recordedBy, 'GitHub Actions run 1');
  assert.deepEqual(evidence.browsers[1].environment, { platform: 'linux', ci: true });
  assert.deepEqual(merged, ['firefox 159.0 passed']);

  // A newer result for the same engine replaces the older entry.
  const again = mergeEvidence(evidence, [{ label: 'r2', report: report({}, { name: 'firefox', version: '160.0', status: 'failed', tests: [] }) }]);
  assert.equal(again.evidence.browsers.length, 2);
  assert.equal(again.evidence.browsers[1].version, '160.0');

  assert.throws(() => mergeEvidence(base(), [{ label: 'old.json', report: report({ sdkSha256: 'c'.repeat(64) }) }]), /old\.json: recorded for SDK cccc/);
  assert.throws(() => mergeEvidence(base(), [{ label: 'x', report: report({ suiteSha256: 'd'.repeat(64) }) }]), /different suite list/);
  assert.throws(() => mergeEvidence(base(), [{ label: 'x', report: { format: 'other' } }]), /not a browser-matrix report/);
  assert.throws(() => mergeEvidence(base(), [{ label: 'x', report: report() }], { currentSdkSha256: 'e'.repeat(64) }), /different SDK bundle/);
});
