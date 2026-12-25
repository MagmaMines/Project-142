import test from 'node:test';
import assert from 'node:assert/strict';
import { loadRuntime } from './helpers/runtime.mjs';

const rt = loadRuntime();

test('installed TypeScript takes precedence over the lightweight fallback for require and import', async () => {
  const root = '/project/node_modules/typescript';
  const files = {
    '/project/node_modules': { d: true },
    [root]: { d: true },
    [root + '/package.json']: { c: '{"name":"typescript","main":"index.js"}' },
    [root + '/index.js']: { c: 'module.exports = { version: "installed-compiler", ModuleKind: { CommonJS: 1 }, sys: {} };' },
    '/project/ts-consumer.mjs': { c: 'import ts from "typescript"; export const version = ts.version;' },
  };
  for (const [path, entry] of Object.entries(files)) rt.FS[path] = entry;
  try {
    assert.equal(rt.evaluate(`require('typescript').version`), 'installed-compiler');
    assert.equal(rt.evaluate(`require('typescript').ModuleKind.CommonJS`), 1);
    assert.equal(rt.evaluate(`require.resolve('typescript')`), root + '/index.js');
    assert.equal(rt.evaluate(`require('/project/ts-consumer.mjs').version`), 'installed-compiler');
  } finally {
    for (const path of Object.keys(files)) delete rt.FS[path];
  }
});

test('without an installed TypeScript package the transpile fallback remains available', () => {
  assert.equal(rt.evaluate(`require('typescript') === CORE.typescript`), true);
  assert.equal(rt.evaluate(`require('typescript').transpile('const n: number = 1;')`).includes(': number'), false);
});
