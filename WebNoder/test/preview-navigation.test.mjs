import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const bridge = fs.readFileSync(new URL('../o/runtime/preview-bridge.js', import.meta.url), 'utf8');
function setup() {
  const listeners = {}, messages = [];
  const scope = {
    window: { addEventListener(type, fn, capture) { listeners[type] = { fn, capture }; } },
    URL, URLSearchParams,
    FormData: class { *[Symbol.iterator]() { yield ['note', 'native नमस्ते']; } },
    base: new URL('http://localhost:3100/'), virtualOrigin: 'http://localhost:3100',
    send(message) { messages.push(message); return Promise.resolve(); },
    console: { warn() {}, error() {} },
  };
  const start = bridge.indexOf('  // Run after target/root handlers.');
  vm.runInNewContext(bridge.slice(start, bridge.indexOf('  class VirtualXHR', start)), scope);
  return { listeners, messages };
}

test('preview lets application submit/link handlers prevent host navigation', () => {
  const { listeners, messages } = setup();
  for (const type of ['click', 'submit']) {
    assert.equal(listeners[type].capture, false, 'navigation fallback must run after app handlers');
    listeners[type].fn({ defaultPrevented: true, get target() { throw new Error('app already owns this event'); } });
  }
  assert.equal(messages.length, 0);
});

test('unhandled forms and links retain private virtual navigation fallback', () => {
  const { listeners, messages } = setup();
  const event = { defaultPrevented: false, target: { method: 'post', getAttribute: () => '/save' }, preventDefault() { this.defaultPrevented = true; } };
  listeners.submit.fn(event);
  assert.equal(event.defaultPrevented, true, 'native browser form navigation stays prevented');
  assert.equal(messages[0].method, 'POST');
  assert.equal(messages[0].path, '/save');
  assert.equal(new URLSearchParams(messages[0].body).get('note'), 'native नमस्ते');
  const click = { defaultPrevented: false, target: { closest: () => ({ getAttribute: () => '/other?q=1' }) }, preventDefault() { this.defaultPrevented = true; } };
  listeners.click.fn(click);
  assert.equal(messages[1].path, '/other?q=1');
  assert.equal(click.defaultPrevented, true);
  event.defaultPrevented = false; event.target.getAttribute = () => 'https://example.com/';
  listeners.submit.fn(event);
  assert.equal(messages.length, 2, 'external form targets stay blocked');
});

test('IDE Express Run honors the package dev script and resets preview form permissions', () => {
  const ide = fs.readFileSync(new URL('../o/site/index.html', import.meta.url), 'utf8');
  const startup = ide.slice(ide.indexOf('  async function startTemplatePreview('), ide.indexOf('  function setupStartupUI('));
  assert.match(startup, /template\.id==='express-native'\?\{cmd:'npm run dev'/);
  assert.doesNotMatch(startup, /cmd:'node server\.cjs'/);
  const reset = ide.slice(ide.indexOf('  function clearPreview()'), ide.indexOf('  /* Dialogs use fresh elements'));
  assert.match(reset, /allow-scripts allow-forms/);
  const render = ide.slice(ide.indexOf('  async function loadPreview('), ide.indexOf('  function clearPreview()'));
  assert.match(render, /frame\.setAttribute\('sandbox', 'allow-scripts allow-forms'\)/);
  assert.match(ide, /form-action 'none'/, 'form navigation CSP remains restrictive');
});
