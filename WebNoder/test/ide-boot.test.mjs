import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const ide = fs.readFileSync(new URL('../o/site/index.html', import.meta.url), 'utf8');
const body = name => {
  const start = ide.indexOf('  async function ' + name + '(');
  assert.ok(start > 0, name + ' exists');
  return ide.slice(start, ide.indexOf('\n  }\n', start));
};

test('IDE boot never waits on navigator.storage.persist()', () => {
  // Firefox answers persist() with a permission prompt that stays pending until
  // the user responds (forever when headless), which held the IDE at
  // "Opening your workspace…". Only explicit user actions may await it.
  for (const name of ['boot', 'openStorage', 'resolveWorkspaceBudget', 'acquireStorageLock']) {
    assert.doesNotMatch(body(name), /await\s+navigator\.storage\??\.persist/, name + ' must not await persist()');
  }
  assert.match(body('requestPersistentStorage'), /await navigator\.storage\?\.persist\?\.\(\)/, 'the explicit storage-panel action still asks');
});

test('preview builders queue module entries instead of emitting inline module scripts', () => {
  const kernelTemplate = fs.readFileSync(new URL('../o/embed/webnoder-kernel-api.template.js', import.meta.url), 'utf8');
  for (const [label, source] of [['IDE', ide], ['SDK', kernelTemplate]]) {
    assert.match(source, /__webnoderQueueModule\|\|function\(e\)\{\(globalThis\.__webnoderPendingModules/, label + ' queues entries from a classic script');
    assert.doesNotMatch(source, /'await globalThis\.__webnoderDynamicImport\('/, label + ' no inline module wrapper (ends the import-map window in Firefox)');
    assert.doesNotMatch(source, /'await globalThis\.__webnoderRunInlineModule\('/, label + ' no inline module wrapper for inline scripts');
  }
});
