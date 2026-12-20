import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../o/runtime/preview-bridge.js', import.meta.url), 'utf8');
const lexer = source.slice(source.indexOf('  function decodeStringLiteral'), source.indexOf('  async function resolveSpecifier'));
const rewrite = source.slice(source.indexOf('  async function rewriteModule'), source.indexOf('  function loadModule('));
const metadata = source.slice(source.indexOf('  const importMetaCache'), source.indexOf('  window.__webnoderDynamicImport ='));
const scope = { URL, base: new URL('http://localhost:5173/nested/index.html'), window: null,
  DEPTH_LIMIT: 16, moduleKey: url => url.pathname + url.search, resolveSpecifier: async spec => spec };
scope.window = scope;
vm.createContext(scope);
vm.runInContext(lexer + rewrite + metadata + '\nglobalThis.rewrite = rewriteModule; globalThis.scan = scanModuleImports;', scope);

const importer = 'http://localhost:5173/nested/main.js?version=1';

test('preview import.meta uses the original HTTP module URL, not its blob URL', async () => {
  const transformed = await scope.rewrite(`(() => {
    const meta = import /* comment */ . meta;
    return [meta.url, new URL(meta.url).hostname, new URL(meta.url).port,
      meta === import.meta, import.meta.resolve('./child.js'), Object.getPrototypeOf(meta) === null];
  })()`, importer, 0, new Set());
  const values = vm.runInContext(transformed, scope);
  assert.deepEqual([...values], [importer, 'localhost', '5173', true, 'http://localhost:5173/nested/child.js', true]);
});

test('preview lexer leaves strings, comments, regexes and property names alone', async () => {
  const unchanged = `const literal = 'import.meta.url';
    const re = /import.meta/;
    // import.meta
    /* import.meta */
    const obj = { import: { meta: 'property' } };
    obj.import.meta;
    const template = \`import.meta.url\`;`;
  assert.equal(await scope.rewrite(unchanged, importer, 0, new Set()), unchanged);
  const embedded = await scope.rewrite('`URL=${import.meta.url}`', importer, 0, new Set());
  assert.equal(vm.runInContext(embedded, scope), 'URL=' + importer);
});

test('dynamic imports carry their importing module URL instead of resolving at the preview root', async () => {
  scope.__webnoderDynamicImport = async (spec, from) => new URL(spec, from).href;
  const transformed = await scope.rewrite(`import('./lazy.js')`, importer, 0, new Set());
  assert.equal(await vm.runInContext(transformed, scope), 'http://localhost:5173/nested/lazy.js');
  const methods = `const obj = { import(value) { return value; } }; obj.import('literal');`;
  assert.equal(await scope.rewrite(methods, importer, 0, new Set()), methods);
});

test('literal dynamic import() targets are found for the single-import-map prefetch', () => {
  const helper = source.slice(source.indexOf('  function literalDynamicSpec'), source.indexOf('  function loadNativeModuleGraph'));
  assert.ok(helper.length > 100, 'literalDynamicSpec is present');
  vm.runInContext(helper + '\nglobalThis.literal = literalDynamicSpec;', scope);
  const code = [
    'import("./a.js");',
    "import( /* c */ './b.js' , { with: {} });",
    'import(`./c.js`);',
    'import(`./${name}.js`);',          // template with substitution: not literal
    'import("./d" + ext);',             // expression: not literal
    'import(\n  // pick\n  "./e.js"\n);',
    'import(name);',
  ].join('\n');
  const specs = [...scope.scan(code)].filter(op => op.kind === 'dynamic').map(op => scope.literal(code, op));
  assert.deepEqual(specs, ['./a.js', './b.js', './c.js', null, null, './e.js', null]);
});

test('late-cycle messages name the module without the HMR cache-buster', () => {
  const helper = source.slice(source.indexOf('  const displayModuleKey'), source.indexOf('  function fetchModule('));
  const display = vm.runInNewContext(helper + '\ndisplayModuleKey;', {});
  // Firefox CI (run 50484311474) reported /src/cycle-a.js?t=1797681506026 when an HMR save came first.
  assert.equal(display('/src/cycle-a.js?t=1797681506026'), '/src/cycle-a.js');
  assert.equal(display('/src/cycle-a.js'), '/src/cycle-a.js');
  assert.equal(display('/src/icon.svg?raw&t=17'), '/src/icon.svg?raw');
  assert.equal(display('/src/a.js?t=17&v=2'), '/src/a.js?v=2');
  assert.equal(display('/src/a.js?import'), '/src/a.js?import');
  assert.equal(display('/src/a.js?text=1'), '/src/a.js?text=1');
  assert.match(source, /circular import of ' \+ displayModuleKey\(target\.key\)/);
});
