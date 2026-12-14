import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = fs.readFileSync(path.join(root, 'o/embed/webnoder-kernel.js'), 'utf8');
const api = new Function(source + ';return WebNoderKernel;')();
const types = fs.readFileSync(path.join(root, 'o/embed/webnoder-kernel.d.ts'), 'utf8');
const reference = fs.readFileSync(path.join(root, 'API_REFERENCE.md'), 'utf8');

test('every public SDK class member has declarations and API reference coverage', () => {
  for (const name of ['WebNoderKernel', 'WorkspaceStore', 'PreviewInspector', 'VirtualCookieJar']) {
    const declaration = types.slice(types.indexOf('export class ' + name + ' '));
    const body = declaration.slice(0, declaration.indexOf('\n}'));
    for (const method of Object.getOwnPropertyNames(api[name].prototype)) {
      if (method === 'constructor' || method.startsWith('_')) continue;
      assert.match(body, new RegExp('\\b' + method + '\\b'), name + '.' + method + ' is typed');
      assert.match(reference, new RegExp('\\b' + method + '\\b'), name + '.' + method + ' is documented');
    }
  }
});

test('new integration docs link to real repository documentation', () => {
  for (const file of ['API_REFERENCE.md', 'WEB_IDE_INTEGRATION.md']) {
    const text=fs.readFileSync(path.join(root,file),'utf8');
    for(const match of text.matchAll(/\]\(([^)]+\.md)(?:#[^)]*)?\)/g)) assert.ok(fs.existsSync(path.join(root,match[1])), file+' -> '+match[1]);
    assert.match(text,/inside.*iframe|inside.*port-preview/);
  }
});

test('every host adapter export and integration option is documented', async () => {
  for (const entry of ['vite', 'next', 'server', 'sso', 'registry-proxy']) {
    const mod = await import(path.join(root, 'o/embed', entry + '.mjs'));
    const declared = fs.readFileSync(path.join(root, 'o/embed', entry + '.d.ts'), 'utf8');
    for (const name of Object.keys(mod)) {
      if (name === 'default') continue;
      assert.match(declared, new RegExp('\\b' + name + '\\b'), 'webnoder/' + entry + ' ' + name + ' is typed');
      assert.match(reference, new RegExp('\\b' + name + '\\b'), 'webnoder/' + entry + ' ' + name + ' is documented');
    }
    assert.match(reference, new RegExp('webnoder/' + entry + '\\b'), 'webnoder/' + entry + ' entry point is documented');
  }
  const optionsBlock = fs.readFileSync(path.join(root, 'o/embed/vite.d.ts'), 'utf8').match(/interface WebNoderIntegrationOptions \{([\s\S]*?)\n\}/)[1];
  for (const [, option] of optionsBlock.matchAll(/^\s+(\w+)\?:/gm)) {
    assert.match(reference, new RegExp('`' + option + '`'), 'integration option ' + option + ' is documented');
  }
});
