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

test('a command waiting for a boot that a restart supersedes waits for the newer boot', async () => {
  const start = ide.indexOf('  async function ensureRuntimeReady(');
  const fn = ide.slice(start, ide.indexOf('  async function execute(', start));
  assert.ok(start > 0 && fn.length > 100, 'ensureRuntimeReady exists');
  const vm = await import('node:vm');
  // Minimal model of the IDE boot state: resetRuntime rejects the in-flight
  // boot with "Runtime restarted." and starts a new one, as the IDE does.
  const harness = `
    let ready = false, channel = null, booting = null, bootReject = null, runtimeStopped = false, resets = 0;
    function startBoot(ms) {
      if (bootReject) { bootReject(new Error('Runtime restarted.')); }
      let resolveBoot;
      booting = new Promise((resolve, reject) => { resolveBoot = resolve; bootReject = reject; });
      booting.catch(() => {});
      const mine = booting;
      setTimeout(() => { if (booting === mine) { ready = true; channel = {}; bootReject = null; booting = null; resolveBoot(); } }, ms);
      return mine;
    }
    async function resetRuntime() { resets++; ready = false; channel = null; return startBoot(30); }
    ${fn}
    globalThis.scenario = async () => {
      startBoot(40);                                   // a boot is in flight
      const waiting = ensureRuntimeReady();            // a command waits for it
      setTimeout(() => resetRuntime(), 10);            // an import restarts mid-boot
      await waiting;
      return { ready, hasChannel: Boolean(channel), resets };
    };
    globalThis.ownRestartSuperseded = async () => {
      ready = false; channel = null; booting = null; bootReject = null; resets = 0;
      const waiting = ensureRuntimeReady();            // nothing booting: the command restarts
      setTimeout(() => resetRuntime(), 10);            // an import restarts again mid-boot
      await waiting;                                   // the old code threw "Runtime restarted."
      return { ready, resets };
    };`;
  const context = vm.createContext({ setTimeout, Promise, Error, String });
  vm.runInContext(harness, context);
  const result = await context.scenario();
  assert.equal(result.ready, true, 'resolves once the newer boot is ready');
  assert.equal(result.hasChannel, true);
  assert.equal(result.resets, 1, 'does not start an extra restart of its own');
  const second = await context.ownRestartSuperseded();
  assert.equal(second.ready, true, "the command's own restart being superseded is not an error");
  assert.equal(second.resets, 2);
});
