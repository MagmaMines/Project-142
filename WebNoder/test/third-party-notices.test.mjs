import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { root, run, loadInventory, audit, renderLicenseText, readLicenseText } from '../tools/third-party-notices.mjs';
import { integrationDocs } from '../tools/sdk-files.mjs';

test('third-party notices are current and every shipped component is attributed', () => {
  const { problems, components, facts } = run({ check: true });
  assert.deepEqual(problems, []);
  assert.ok(components >= 12);
  for (const [id, owners] of Object.entries(facts.blocks)) assert.ok(owners, 'unowned IDE block ' + id);
  for (const [id, owners] of Object.entries(facts.regions)) assert.ok(owners, 'unowned runtime region ' + id);
  assert.ok(facts.binaries.length >= 3 && facts.binaries.every(b => b.ok));
});

test('notices name every component, version and license, and ship in the SDK package', () => {
  const notices = fs.readFileSync(path.join(root, 'THIRD_PARTY_NOTICES.md'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'o/site/index.html'), 'utf8');
  const ideText = readLicenseText(html);
  for (const c of loadInventory().components) {
    assert.ok(notices.includes(`${c.name} ${c.version}`), c.id + ' heading in THIRD_PARTY_NOTICES.md');
    assert.ok(ideText.includes(`${c.name} ${c.version} (${c.license})`), c.id + ' heading in the IDE licenseText');
    for (const { text } of c.texts) assert.ok(notices.includes(text.trim().split('\n')[0]), c.id + ' license text');
  }
  assert.ok(integrationDocs.includes('THIRD_PARTY_NOTICES.md'));
  assert.match(fs.readFileSync(path.join(root, 'o/embed/webnoder-kernel.js'), 'utf8').slice(0, 4000), /THIRD_PARTY_NOTICES\.md/);
});

test('the IDE licenseText cannot break out of its script block', () => {
  const text = renderLicenseText(loadInventory(), '0.0.0');
  assert.doesNotMatch(text, /<\/script|<!--/i);
});

function sandbox() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'webnoder-notices-'));
  const copy = rel => {
    fs.mkdirSync(path.dirname(path.join(base, rel)), { recursive: true });
    fs.cpSync(path.join(root, rel), path.join(base, rel), { recursive: true });
  };
  for (const rel of ['third_party', 'package.json', 'THIRD_PARTY_NOTICES.md', 'o/site/index.html', 'o/embed/webnoder-kernel.js',
    'o/runtime/worker-runtime.js', 'o/compat/brotli/brotli_wasm_bg.wasm', 'o/compat/rollup-wasm/wasm-node/bindings_wasm_bg.wasm']) copy(rel);
  return base;
}

test('the audit catches unattributed code, unowned blocks and changed binaries', () => {
  const base = sandbox();
  try {
    assert.deepEqual(audit(loadInventory(base), base).problems, []);
    const sdk = path.join(base, 'o/embed/webnoder-kernel.js');
    fs.appendFileSync(sdk, '\n/*! left-pad 1.3.0 | Copyright (c) 2018 Someone | @license WTFPL */\n');
    const ide = path.join(base, 'o/site/index.html');
    const page = fs.readFileSync(ide, 'utf8'); const at = page.lastIndexOf('</body>');
    fs.writeFileSync(ide, page.slice(0, at) + '<script id="mysteryVendor" type="text/plain">x</script>' + page.slice(at));
    const wasm = path.join(base, 'o/compat/brotli/brotli_wasm_bg.wasm');
    const bytes = fs.readFileSync(wasm); bytes[bytes.length - 1] ^= 1; fs.writeFileSync(wasm, bytes);
    const problems = audit(loadInventory(base), base).problems.join('\n');
    assert.match(problems, /unattributed license banner in o\/embed\/webnoder-kernel\.js/);
    assert.match(problems, /IDE script block "mysteryVendor" is not attributed/);
    assert.match(problems, /brotli-wasm: o\/compat\/brotli\/brotli_wasm_bg\.wasm sha256 .* differs from the pinned upstream/);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});
