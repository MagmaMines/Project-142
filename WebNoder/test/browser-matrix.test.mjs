import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { suites, parseArgs, verifiedGroups } from '../tools/browser-matrix.mjs';
import { renderBrowserSupport } from '../tools/browser-support.mjs';
const require = createRequire(import.meta.url);
const { browserName } = require('./browser/helpers/launch.cjs');
const tests = () => suites.map(s => ({ id: s.id, group: s.group, status: 'passed' }));
const report = () => ({ format: 'webnoder-browser-matrix/1', browsers: [
  { name: 'chromium', version: 'test-version', status: 'passed', tests: tests() },
  { name: 'firefox', version: null, status: 'blocked', tests: [] },
  { name: 'webkit', version: null, status: 'blocked', tests: [] },
] });

test('browser selection validates engines without silently falling back', () => {
  assert.equal(browserName({}), 'chromium');
  assert.equal(browserName({WEBNODER_BROWSER:'firefox'}), 'firefox');
  assert.equal(browserName({WEBNODER_BROWSER:'webkit'}), 'webkit');
  assert.throws(() => browserName({WEBNODER_BROWSER:'safari'}));
  assert.deepEqual(parseArgs(['--browser','firefox']).browsers, ['firefox']);
  assert.throws(() => parseArgs(['--browser','safari']));
  assert.throws(() => parseArgs(['--browser']));
  assert.throws(() => parseArgs(['--report']));
});

test('stars require every suite in a group, and blocked browsers receive none', () => {
  const groupCount = new Set(suites.map(suite => suite.group)).size;
  assert.ok(groupCount >= 5);
  assert.equal(verifiedGroups(tests()).length, groupCount);
  const incomplete = tests().filter(t => t.id !== 'nuxt');
  assert.equal(verifiedGroups(incomplete).includes('frameworks'), false);
  const block = renderBrowserSupport(report());
  assert.equal((block.match(/★/g) || []).length, groupCount);
  assert.match(block, new RegExp('\\d+/\\d+ acceptance suites passed'));
  assert.ok(block.includes(suites.length + '/' + suites.length + ' acceptance suites passed'));
  assert.match(block, /Supported on your Browsers/);
  assert.doesNotMatch(block, /Firefox/);
  assert.doesNotMatch(block, /WebKit/);
  const none = report(); none.browsers[0].status = 'blocked';
  assert.throws(() => renderBrowserSupport(none), /refusing to render an empty support claim/);
  const fake = report(); fake.browsers[1].status = 'passed';
  assert.throws(() => renderBrowserSupport(fake), /Incomplete evidence/);
  const duplicate = report(); duplicate.browsers.push(duplicate.browsers[0]);
  assert.throws(() => renderBrowserSupport(duplicate), /at most one/);
  const chromiumOnly = report(); chromiumOnly.browsers = chromiumOnly.browsers.slice(0, 1);
  const onlyBlock = renderBrowserSupport(chromiumOnly);
  assert.match(onlyBlock, /Chromium/);
  assert.doesNotMatch(onlyBlock, /Firefox|WebKit/);
  assert.equal((onlyBlock.match(/★/g) || []).length, groupCount);
});

test('README support snapshot and local logo assets stay consistent with evidence', async () => {
  const { updateReadme } = await import('../tools/browser-support.mjs');
  const fs = await import('node:fs');
  updateReadme({ check: true });
  for (const name of ['chromium', 'firefox', 'webkit']) {
    const bytes=fs.readFileSync(new URL('../docs/browser-logos/'+name+'.png',import.meta.url));
    assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
    assert.equal(bytes.readUInt32BE(16),64);assert.equal(bytes.readUInt32BE(20),64);
  }
  assert.match(fs.readFileSync(new URL('../docs/browser-logos/LICENSE.txt',import.meta.url),'utf8'), /Permission is hereby granted/);
});
