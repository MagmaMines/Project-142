// NTF-187: runtime internals (dws, test_module, the typescript fallback) are not
// Node builtins, and bare `test` is not builtin either (only node:test).
const m = require('module');
const listed = name => m.builtinModules.includes(name);
console.log(['dws', 'test_module', 'test', 'node:test', 'typescript', 'crypto/webcrypto'].map(listed).join(' '));
console.log(['test', 'node:test', 'dws', 'test_module', 'typescript', 'fs', 'node:fs', 'fs/promises', 'node:dws', 'node:typescript'].map(name => m.isBuiltin(name)).join(' '));
for (const name of ['dws', 'test_module', 'test', 'node:dws', 'node:typescript', 'node:nonexistent']) {
  try { require(name); console.log(name, 'loaded'); } catch (error) { console.log(name, error.code); }
}
console.log(typeof require('node:test').test, process.getBuiltinModule('test'), typeof process.getBuiltinModule('node:test'), typeof process.getBuiltinModule('node:fs'), process.getBuiltinModule('dws'));
console.log(require('repl').builtinModules.includes('dws'), require('repl').builtinModules.includes('test'));
