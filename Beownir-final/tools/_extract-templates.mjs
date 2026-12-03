// Ad-hoc helper: extract the native-templates IIFE from the app page and print
// a template's file list / package.json. Not part of the shipped toolchain.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';

const page = fs.readFileSync(path.join('/home/user/Project-142/Beownir-final', 'o', 'site', 'index.html'), 'utf8');
const start = page.indexOf('const ');
const nameMatch = /const ([A-Za-z]+NativeTemplates) = \(\(\) => \{/.exec(page);
const name = nameMatch[1];
const start2 = nameMatch.index;
let end = -1;
let i = start2;
while ((i = page.indexOf('})();', i)) !== -1) {
  if (page.slice(i - 60, i).includes('Object.freeze')) { end = i; break; }
  i += 4;
}
const block = page.slice(start2, end + '})();'.length);
const sandbox = { console, JSON, Object, Array, String, Number, Boolean, Math, RegExp, Error, Date, Set, Map, Promise, Symbol, Reflect, encodeURIComponent, decodeURIComponent };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(block + `\nglobalThis[${JSON.stringify(name)}] = ${name};`, sandbox);
const T = sandbox[name];
const ids = process.argv.slice(2);
for (const id of ids) {
  const files = T.create(id).files;
  console.log('=== ' + id);
  for (const [p, e] of Object.entries(files)) {
    if (e.d) console.log('  ' + p + ' (dir)');
    else console.log('  ' + p + ' (' + (e.c ? e.c.length : 0) + 'b)');
  }
  if (files['/project/package.json']) console.log('  package.json:', files['/project/package.json'].c.replace(/\s+/g, ' '));
}
