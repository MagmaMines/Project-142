/* Licensing, trademark and documentation hygiene for launch. These are the
 * statements customers, procurement and the OpenJS Foundation trademark policy
 * care about; this test keeps them from drifting. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { integrationDocs } from '../tools/sdk-files.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
/* Prose is wrapped at any column, so phrase checks run on collapsed whitespace. */
const flat = rel => read(rel).replace(/\s+/g, ' ');
const CONTACT = 'https://beyoneer.xyz';
const NODE_NOTICE = /Node\.js® is a registered trademark of the OpenJS Foundation/;

test('the repository-root LICENSE is an exact copy of WebNoder/LICENSE', () => {
  const outer = path.join(root, '..', 'LICENSE');
  if (!fs.existsSync(path.join(root, '..', '.git'))) return; // packaged copy: no repository root
  assert.equal(fs.readFileSync(outer, 'utf8'), read('LICENSE'));
});

test('the license grants no use without a signed agreement and names the only contact', () => {
  const license = flat('LICENSE');
  assert.match(license, /requires a written license agreement signed by Beyoneer XYZ/);
  assert.match(license, /Node\.js\(R\) is a registered trademark of the OpenJS Foundation/);
  assert.doesNotMatch(license, /production applications that you operate/, 'the old free-production grant is gone');
  for (const file of ['LICENSE', 'LICENSING.md', 'SUPPORT_AND_SLA.md', 'LEGAL.md', 'SECURITY.md', 'TERMS_OF_SERVICE.md', 'docs/legal/LICENSE_CERTIFICATE_TEMPLATE.md']) {
    assert.ok(read(file).includes(CONTACT), file + ' names the Beyoneer XYZ contact');
  }
  assert.equal(JSON.parse(read('package.json')).license, 'UNLICENSED');
});

test('customer-facing documents carry the Node.js trademark notice and never brand the product as Node.js', () => {
  for (const file of ['README.md', 'GUIDE.md', 'LEGAL.md', 'LICENSING.md', 'WEB_IDE_INTEGRATION.md', 'API_REFERENCE.md', 'EMBEDDING.md', 'TERMS_OF_SERVICE.md', 'docs/legal/LICENSE_CERTIFICATE_TEMPLATE.md']) {
    assert.match(flat(file), NODE_NOTICE, file + ' has the trademark notice');
  }
  const ui = flat('o/site/index.html');
  assert.match(ui, /Node\.js® is a registered trademark of the OpenJS Foundation\. WebNoder is an independent Node\.js-compatible runtime/, 'Help → Licenses shows the notice');
  const branded = /Browser Node\.js|WebNoder Node\.js|Node\.js in the browser|whole Node\.js|full Node\.js runtime|certified Node\.js|official Node\.js/i;
  for (const file of [...integrationDocs.filter(f => f.endsWith('.md')), 'README.md', 'o/site/index.html', 'o/runtime/worker-runtime.js']) {
    assert.doesNotMatch(flat(file), branded, file + ' must describe compatibility, not claim to be Node.js');
  }
});

test('every shipped document exists, is in package.json files, and links no deleted internal document', () => {
  const files = new Set(JSON.parse(read('package.json')).files);
  const removed = /(CODEBASE_AUDIT|BATTLE_TEST_REPORT|DEV_WORKFLOWS|WASIX_PRODUCT_ROADMAP|COMPARISON|INSTALL|DEVELOPER_GUIDE|MIGRATION|SINGLEFILE_BUILD_REPORT)\.md/;
  for (const doc of integrationDocs) {
    assert.ok(fs.existsSync(path.join(root, doc)), doc + ' exists');
    if (doc !== 'LICENSE') assert.ok(files.has(doc), doc + ' is published with the package');
    assert.doesNotMatch(read(doc), removed, doc + ' links a removed document');
  }
  assert.doesNotMatch(read('README.md'), removed);
});

test('terms show an effective date and defer to a signed agreement', () => {
  const terms = flat('TERMS_OF_SERVICE.md');
  assert.match(terms, /\*\*Effective date:\*\* \d{4}-\d{2}-\d{2}/);
  assert.match(terms, /These Terms do \*\*not\*\* give you a license to the Software/);
  assert.match(terms, /that agreement controls/);
});
