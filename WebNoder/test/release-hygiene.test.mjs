import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITES, check, scan, setVersion, titleVersion } from '../tools/version.mjs';
import { checkDocs, slug } from '../tools/check-docs.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('every observable version string matches package.json', () => {
  const { expected, problems } = check();
  assert.deepEqual(problems, [], 'run: node tools/version.mjs --set ' + expected);
  for (const site of scan()) assert.equal(site.found.length, 1, site.what);
});

test('version --set bumps package.json and every site, including the title spelling', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'webnoder-version-'));
  try {
    for (const file of new Set(['package.json', ...SITES.map(s => s.file)])) {
      fs.mkdirSync(path.dirname(path.join(tmp, file)), { recursive: true });
      fs.copyFileSync(path.join(root, file), path.join(tmp, file));
    }
    setVersion('3.0.0-rc.7', tmp);
    assert.deepEqual(check(tmp).problems, []);
    assert.equal(JSON.parse(fs.readFileSync(path.join(tmp, 'package.json'), 'utf8')).version, '3.0.0-rc.7');
    assert.match(fs.readFileSync(path.join(tmp, 'o/site/index.html'), 'utf8'), /<title>WebNoder 3\.0 RC\.7 — /);
    setVersion('3.0.0', tmp);
    assert.deepEqual(check(tmp).problems, []);
    assert.throws(() => setVersion('three', tmp), /not a semver/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  assert.equal(titleVersion('3.0.0-rc.6'), '3.0 RC.6');
  assert.equal(titleVersion('3.1.0'), '3.1.0');
});

test('every relative Markdown link and #anchor in the repository resolves', () => {
  const { files, links, problems } = checkDocs();
  assert.ok(files >= 20 && links >= 50, `scanned ${files} files / ${links} links`);
  assert.deepEqual(problems, []);
  assert.equal(slug('Host server adapters (`webnoder/vite`, `webnoder/next`)'), 'host-server-adapters-webnodervite-webnodernext');
});

test('every SDK error code is typed and documented, and nothing throws without a code', () => {
  const sources = ['o/embed/webnoder-kernel-api.template.js', 'o/embed/workspace-store.js'].map(read).join('\n');
  const used = new Set([...sources.matchAll(/'((?:ERR|PREVIEW)_[A-Z_]+|ABORT_ERR|E(?:PERM|FBIG|INVAL|NOTCAPABLE|NETUNREACH|TIMEDOUT))'/g)].map(m => m[1]));
  const types = read('o/embed/webnoder-kernel.d.ts');
  const union = types.match(/export type WebNoderErrorCode =([\s\S]*?);/)[1];
  const reference = read('API_REFERENCE.md');
  const table = reference.slice(reference.indexOf('## Error codes'), reference.indexOf('## Error handling checklist'));
  for (const code of used) {
    assert.ok(union.includes(`'${code}'`), code + ' is in WebNoderErrorCode');
    assert.ok(table.includes('`' + code + '`'), code + ' is in API_REFERENCE.md "Error codes"');
  }
  const template = read('o/embed/webnoder-kernel-api.template.js');
  const bare = [...template.matchAll(/(?:throw|reject\(|_fail\()\s*new (?:Type|Range)?Error\(/g)];
  assert.deepEqual(bare.map(m => template.slice(0, m.index).split('\n').length), [], 'template lines that throw an Error without a code');
});

test('no committed scratch output or workflows GitHub would never run', () => {
  assert.ok(!fs.existsSync(path.join(root, 'test/.run-all-failures')) || read('.gitignore').includes('test/.run-all-failures/'));
  const nested = path.join(root, '.github/workflows');
  const stray = fs.existsSync(nested) ? fs.readdirSync(nested) : [];
  assert.deepEqual(stray, [], 'workflows under WebNoder/.github never run; the live workflow is the Git-root .github/workflows/runtime-verify.yml');
});
