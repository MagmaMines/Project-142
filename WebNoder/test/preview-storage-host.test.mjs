import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const sdk = fs.readFileSync(new URL('../o/embed/webnoder-kernel-api.template.js', import.meta.url), 'utf8');
const ide = fs.readFileSync(new URL('../o/site/index.html', import.meta.url), 'utf8');
const extract = text => text.slice(text.indexOf('  function previewStorageState('), text.indexOf('\n  }', text.indexOf('  function previewStorageState(')) + 4);

test('IDE and SDK storage handlers persist scoped data without exposing host keys', () => {
  assert.equal(extract(sdk), extract(ide));
  const disk = new Map([['host-secret', 'not-for-preview']]);
  const context = { localStorage: { getItem: k => disk.get(k) || null, setItem: (k, v) => disk.set(k, v) }, console };
  const load = () => vm.runInNewContext(extract(sdk) + '\npreviewStorageState;', context);
  const store = load();
  store('project-a', 5173, { area: 'local', op: 'set', key: 'note', value: 'saved' });
  store('project-a', 5173, { area: 'session', op: 'set', key: 'session-note', value: 'temporary' });
  assert.equal(store('project-a', 5173).local.note, 'saved');
  assert.equal(store('project-b', 5173).local.note, undefined);
  assert.equal(store('project-a', 5000).local.note, undefined);
  assert.equal(store('project-a', 5173).local['host-secret'], undefined);
  const restarted = load();
  assert.equal(restarted('project-a', 5173).local.note, 'saved');
  assert.equal(restarted('project-a', 5173).session['session-note'], undefined);
  assert.equal(disk.get('host-secret'), 'not-for-preview');
});

test('Active file runs server/ordinary JavaScript in Node, not the component bundler', () => {
  const start = ide.indexOf('  function activeFileIsComponent(');
  const end = ide.indexOf('  async function runProject(', start);
  const classify = vm.runInNewContext(ide.slice(start, end) + '\nactiveFileIsComponent;');
  assert.equal(classify('/project/server.js', "const express = require('express'); const app = express(); app.listen(5000);"), false);
  assert.equal(classify('/project/server.mjs', "import express from 'express';"), false);
  assert.equal(classify('/project/task.js', "require('fs').writeFileSync('file.txt', 'saved');"), false);
  assert.equal(classify('/project/App.jsx', 'export default function App() { return <button/>; }'), true);
  assert.equal(classify('/project/App.js', "import React from 'react'; export default function App() {}"), true);
});
