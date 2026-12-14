import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { acceptanceSuites } from '../tools/run-acceptance.mjs';
import { suites as matrixSuites, root } from '../tools/browser-matrix.mjs';

test('the acceptance runner covers every browser-matrix suite with real files and unique ids', () => {
  const ids = acceptanceSuites.map(s => s.id);
  assert.equal(new Set(ids).size, ids.length, 'suite ids are unique');
  for (const suite of acceptanceSuites) assert.ok(fs.existsSync(path.join(root, 'test/browser', suite.file)), suite.file + ' exists');
  const key = s => s.file + ' ' + (s.args || []).join(' ');
  const covered = new Set(acceptanceSuites.map(key));
  for (const suite of matrixSuites) assert.ok(covered.has(key(suite)), 'acceptance runs matrix suite ' + suite.id);
  for (const id of ['next-build-app', 'next-build-pages', 'processes', 'nuxt-dev']) assert.ok(ids.includes(id), 'acceptance keeps ' + id);
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts['e2e:acceptance'], 'node tools/run-acceptance.mjs');
});
