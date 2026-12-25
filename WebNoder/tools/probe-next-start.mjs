#!/usr/bin/env node
/**
 * Probe: run `npm start` (next start) inside the VM runtime and capture
 * the full stdout/stderr to see why it exits non-zero after "Ready".
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const page = fs.readFileSync(path.join(root, 'o', 'site', 'index.html'), 'utf8');

function loadIIFE(name) {
  const start = page.indexOf('const ' + name + ' = (() => {');
  const end = page.indexOf('})();', start);
  const block = page.slice(start, end + '})();'.length);
  const sandbox = { console, JSON, Object, Array, String, Number, Boolean, Math, RegExp, Error, Date, Set, Map, Promise, Symbol, Reflect, encodeURIComponent, decodeURIComponent };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(block + '\nglobalThis.' + name + ' = ' + name + ';', sandbox, { filename: name + '.js' });
  return sandbox[name];
}

process.on('unhandledRejection', (reason) => {
  console.log('\n=== UNHANDLED REJECTION ===');
  console.log('Reason:', reason);
  if (reason && reason.stack) console.log(reason.stack);
});

const nativeTemplates = loadIIFE('WebNoderNativeTemplates');
const { loadRuntime, initToolchain } = await import('../test/helpers/runtime.mjs');

const rt = loadRuntime();
// Override the offline test fetch with real network
const realFetch = (...a) => fetch(...a);
rt.sandbox.fetch = realFetch;
rt.sandbox.self.fetch = realFetch;
await initToolchain(rt);

const def = nativeTemplates.definitions.find(d => d.id === 'next-app-native');
const project = nativeTemplates.create(def.id);

// Seed project files
for (const [p, entry] of Object.entries(project.files)) {
  if (p.startsWith('/.webnoder')) continue;
  rt.getFS()[p] = entry;
}

// Check process.hrtime availability
const fromH = rt.posts.length;
await rt.executeLine('node -e "console.log(typeof process.hrtime, typeof process.hrtime.bigint); try { console.log(process.hrtime.bigint()); } catch(e) { console.log(\'ERR:\', e.message); }"');
const hrMsgs = rt.posts.slice(fromH);
console.log('\n=== process.hrtime check ===');
console.log(hrMsgs.filter(m => m.type === 'stdout').map(m => String(m.data)).join(''));
console.log(hrMsgs.filter(m => m.type === 'stderr').map(m => String(m.data)).join(''));

// Write trace test file directly to VFS
const traceTestCode = `try {
  const t = require("next/dist/trace").trace;
  const s = t("test-span", undefined, {});
  console.log("trace OK, type:", typeof s, "traceChild:", typeof s.traceChild);
  const child = s.traceChild("child");
  console.log("child OK:", typeof child);
} catch(e) {
  console.log("trace ERR:", e.message);
  console.log(e.stack?.slice(0, 500));
}
`;
rt.getFS()['/project/_trace_test.js'] = { c: traceTestCode, m: Date.now() };

// Write ctx test file directly to VFS
const ctxTestCode = `try {
  const bc = require("next/dist/build/build-context");
  console.log("ctx keys:", Object.keys(bc.NextBuildContext));
  console.log("nextBuildSpan:", bc.NextBuildContext.nextBuildSpan);
} catch(e) {
  console.log("ctx ERR:", e.message);
}
`;
rt.getFS()['/project/_ctx_test.js'] = { c: ctxTestCode, m: Date.now() };

// Run trace test
const fromT = rt.posts.length;
await rt.executeLine('node /project/_trace_test.js');
const traceMsgs = rt.posts.slice(fromT);
console.log('\n=== Next.js trace() check ===');
console.log(traceMsgs.filter(m => m.type === 'stdout').map(m => String(m.data)).join(''));
console.log(traceMsgs.filter(m => m.type === 'stderr').map(m => String(m.data)).join(''));

// Run ctx test
const fromC = rt.posts.length;
await rt.executeLine('node /project/_ctx_test.js');
const ctxMsgs = rt.posts.slice(fromC);
console.log('\n=== NextBuildContext check ===');
console.log(ctxMsgs.filter(m => m.type === 'stdout').map(m => String(m.data)).join(''));
console.log(ctxMsgs.filter(m => m.type === 'stderr').map(m => String(m.data)).join(''));

// Try reading Next.js build source from VFS
const fromS = rt.posts.length;
await rt.executeLine('node -e "const fs=require(\'fs\'); try { const s=fs.readFileSync(\'/project/node_modules/next/dist/build/index.js\',\'utf8\'); const m=s.match(/nextBuildSpan[^\\n]*/g); console.log(m? m.join(\'\\n\') : \'no match\'); } catch(e) { console.log(\'ERR:\', e.message); }"');
const findMsgs = rt.posts.slice(fromS);
console.log('\n=== nextBuildSpan in build source ===');
console.log(findMsgs.filter(m => m.type === 'stdout').map(m => String(m.data)).join(''));
console.log(findMsgs.filter(m => m.type === 'stderr').map(m => String(m.data)).join(''));

const fromS2 = rt.posts.length;
await rt.executeLine('node -e "const fs=require(\'fs\'); try { const s=fs.readFileSync(\'/project/node_modules/next/dist/lib/worker.js\',\'utf8\'); console.log(s.slice(0,3000)); } catch(e) { console.log(\'ERR:\', e.message); }"');
const findMsgs2 = rt.posts.slice(fromS2);
console.log('\n=== worker.js (first 3000 chars) ===');
console.log(findMsgs2.filter(m => m.type === 'stdout').map(m => String(m.data)).join(''));
console.log(findMsgs2.filter(m => m.type === 'stderr').map(m => String(m.data)).join(''));

// Install
const install = await rt.executeLine('npm install');
console.log('INSTALL exit:', install);

// Find the actual NextBuildContext declaration in build-context.js
const fromFind = rt.posts.length;
await rt.executeLine('node -e "const fs=require(\'fs\'); const s=fs.readFileSync(\'/project/node_modules/next/dist/build/build-context.js\',\'utf8\'); const m=s.match(/NextBuildContext[^;]*;/g); console.log(JSON.stringify(m));"');
const findDeclMsgs = rt.posts.slice(fromFind);
console.log('\n=== NextBuildContext declarations ===');
console.log(findDeclMsgs.filter(m => m.type === 'stdout').map(m => String(m.data)).join(''));
console.log(findDeclMsgs.filter(m => m.type === 'stderr').map(m => String(m.data)).join(''));

// Patch build-context.js: make NextBuildContext a global singleton
// This fixes module-realm isolation where each file gets its own NextBuildContext
const fromPatch = rt.posts.length;
await rt.executeLine('node -e "const fs=require(\'fs\'); try { const p=\'/project/node_modules/next/dist/build/build-context.js\'; let s=fs.readFileSync(p,\'utf8\'); if(s.includes(\'NextBuildContext = {};\')) { s=s.replace(\'NextBuildContext = {};\', \'NextBuildContext = globalThis.__NextBuildContext || (globalThis.__NextBuildContext = {});\'); fs.writeFileSync(p,s); console.log(\'PATCHED build-context\'); } else { console.log(\'PATTERN NOT FOUND\'); } } catch(e) { console.log(\'PATCH ERR:\', e.message); }"');
const patchMsgs = rt.posts.slice(fromPatch);
console.log('\n=== Patch build-context.js ===');
console.log(patchMsgs.filter(m => m.type === 'stdout').map(m => String(m.data)).join(''));
console.log(patchMsgs.filter(m => m.type === 'stderr').map(m => String(m.data)).join(''));

// Also patch webpack-build/impl.js for the span fallback + diagnostic logging
// Write patch script to VFS and run it
const patchScript = [
  "const fs = require('fs');",
  "try {",
  "  const p = '/project/node_modules/next/dist/build/webpack-build/impl.js';",
  "  let s = fs.readFileSync(p, 'utf8');",
  "  if (s.includes('const nextBuildSpan = _buildcontext.NextBuildContext.nextBuildSpan;')) {",
  "    const oldLine = 'const nextBuildSpan = _buildcontext.NextBuildContext.nextBuildSpan;';",
  "    const newLine = 'const nextBuildSpan = _buildcontext.NextBuildContext.nextBuildSpan || require(\"next/dist/trace\").trace(\"next-build\", undefined, {});';",
  "    s = s.replace(oldLine, newLine);",
  "    // Add diagnostics at each step",
  "    s = s.replace(/const entrypoints = await nextBuildSpan\\.traceChild\\('create-entrypoints'\\)/, 'console.error(\"[WEBNODER-DIAG] before create-entrypoints\"); const entrypoints = await nextBuildSpan.traceChild(\"create-entrypoints\")');",
  "    s = s.replace(/const configs = await runWebpackSpan\\.traceChild\\('generate-webpack-config'\\)/, 'console.error(\"[WEBNODER-DIAG] before generate-webpack-config\"); const configs = await runWebpackSpan.traceChild(\"generate-webpack-config\")');",
  "    s = s.replace(/const clientConfig = configs\\[0\\];/, 'console.error(\"[WEBNODER-DIAG] webpack configs generated:\", configs.length); const clientConfig = configs[0];');",
  "    s = s.replace(/webpackBuildStart = process\\.hrtime\\(\\);/, 'console.error(\"[WEBNODER-DIAG] about to start compilers\"); webpackBuildStart = process.hrtime();');",
  "    // Wrap runCompiler server call in try/catch",
  "    s = s.replace(/\\[serverResult, inputFileSystem\\] = await \\(0, _compiler\\.runCompiler\\)\\(serverConfig, \\{\\s*runWebpackSpan,\\s*inputFileSystem\\s*\\}\\);/, 'try { [serverResult, inputFileSystem] = await (0, _compiler.runCompiler)(serverConfig, { runWebpackSpan, inputFileSystem }); console.error(\"[WEBNODER-DIAG] server compile resolved\"); } catch(e) { console.error(\"[WEBNODER-DIAG] runCompiler server ERROR:\", e.message, e.stack); throw e; }');",
  "    fs.writeFileSync(p, s);",
  "    console.log('PATCHED impl');",
  "  } else {",
  "    console.log('PATTERN NOT FOUND in impl');",
  "  }",
  "} catch(e) { console.log('IMPL PATCH ERR:', e.message); }",
  "// Patch compiler.js to add diagnostics around compiler.run()",
  "try {",
  "  const cp = '/project/node_modules/next/dist/build/compiler.js';",
  "  let cs = fs.readFileSync(cp, 'utf8');",
  "  if (cs.includes('compiler.run((err, stats)=>')) {",
  "    cs = cs.replace(/compiler\\.run\\(\\(err, stats\\)=>\\{/, 'console.error(\"[WEBNODER-DIAG] compiler.run() called\"); compiler.run((err, stats)=>{ console.error(\"[WEBNODER-DIAG] compiler.run callback fired, err:\", err, \"stats:\", stats);');",
  "    fs.writeFileSync(cp, cs);",
  "    console.log('PATCHED compiler.js');",
  "  } else {",
  "    console.log('PATTERN NOT FOUND in compiler.js');",
  "  }",
  "} catch(e) { console.log('COMPILER PATCH ERR:', e.message); }",
  ""
].join('\n');
rt.getFS()['/project/_patch_impl.js'] = { c: patchScript, m: Date.now() };

// Verify the patch script was written
const fromCheck = rt.posts.length;
await rt.executeLine('node -e "const fs=require(\'fs\'); try { const s=fs.readFileSync(\'/project/_patch_impl.js\',\'utf8\'); console.log(\'patch file length:\', s.length); console.log(s.slice(0, 200)); } catch(e) { console.log(\'ERR:\', e.message); }"');
const checkMsgs = rt.posts.slice(fromCheck);
console.log('\n=== Verify patch script file ===');
console.log(checkMsgs.filter(m => m.type === 'stdout').map(m => String(m.data)).join(''));
console.log(checkMsgs.filter(m => m.type === 'stderr').map(m => String(m.data)).join(''));

const fromPatch2 = rt.posts.length;
const patchResult = await rt.executeLine('node /project/_patch_impl.js 2>&1');
const patchMsgs2 = rt.posts.slice(fromPatch2);
console.log('\n=== Patch webpack-build/impl.js ===');
console.log('exit:', patchResult);
console.log(patchMsgs2.filter(m => m.type === 'stdout').map(m => String(m.data)).join(''));
console.log(patchMsgs2.filter(m => m.type === 'stderr').map(m => String(m.data)).join(''));

// Verify both patches
const fromVerify = rt.posts.length;
await rt.executeLine('node -e "const fs=require(\'fs\'); try { new Function(fs.readFileSync(\'/project/node_modules/next/dist/build/webpack-build/impl.js\',\'utf8\')); console.log(\'impl.js syntax OK\'); } catch(e) { console.log(\'impl.js syntax ERR:\', e.message); }"');
const verifyMsgs = rt.posts.slice(fromVerify);
console.log('\n=== Verify impl.js syntax ===');
console.log(verifyMsgs.filter(m => m.type === 'stdout').map(m => String(m.data)).join(''));
console.log(verifyMsgs.filter(m => m.type === 'stderr').map(m => String(m.data)).join(''));

const fromVerify2 = rt.posts.length;
await rt.executeLine('node -e "const fs=require(\'fs\'); try { new Function(fs.readFileSync(\'/project/node_modules/next/dist/build/compiler.js\',\'utf8\')); console.log(\'compiler.js syntax OK\'); } catch(e) { console.log(\'compiler.js syntax ERR:\', e.message); }"');
const verifyMsgs2 = rt.posts.slice(fromVerify2);
console.log('\n=== Verify compiler.js syntax ===');
console.log(verifyMsgs2.filter(m => m.type === 'stdout').map(m => String(m.data)).join(''));
console.log(verifyMsgs2.filter(m => m.type === 'stderr').map(m => String(m.data)).join(''));

// Read webpack-build/index.js source
const fromWBI = rt.posts.length;
await rt.executeLine('node -e "const fs=require(\'fs\'); try { const s=fs.readFileSync(\'/project/node_modules/next/dist/build/webpack-build/index.js\',\'utf8\'); const lines=s.split(\'\\n\'); for(let i=0;i<200;i++) console.log(i+1+\': \'+lines[i]); } catch(e) { console.log(\'ERR:\', e.message); }"');
const wbiMsgs = rt.posts.slice(fromWBI);
console.log('\n=== webpack-build/index.js (first 200 lines) ===');
console.log(wbiMsgs.filter(m => m.type === 'stdout').map(m => String(m.data)).join(''));
console.log(wbiMsgs.filter(m => m.type === 'stderr').map(m => String(m.data)).join(''));

// Read the compiler.js source
const fromRC = rt.posts.length;
await rt.executeLine('node -e "const fs=require(\'fs\'); try { const s=fs.readFileSync(\'/project/node_modules/next/dist/build/compiler.js\',\'utf8\'); const lines=s.split(\'\\n\'); for(let i=0;i<120;i++) console.log(i+1+\': \'+lines[i]); } catch(e) { console.log(\'ERR:\', e.message); }"');
const rcMsgs = rt.posts.slice(fromRC);
console.log('\n=== build/compiler.js (first 120 lines) ===');
console.log(rcMsgs.filter(m => m.type === 'stdout').map(m => String(m.data)).join(''));
console.log(rcMsgs.filter(m => m.type === 'stderr').map(m => String(m.data)).join(''));
const fromRead = rt.posts.length;
await rt.executeLine('node -e "const fs=require(\'fs\'); try { const s=fs.readFileSync(\'/project/node_modules/next/dist/build/webpack-build/impl.js\',\'utf8\'); const lines=s.split(\'\\n\'); for(let i=195;i<300;i++) console.log(i+1+\': \'+lines[i]); } catch(e) { console.log(\'ERR:\', e.message); }"');
const readMsgs = rt.posts.slice(fromRead);
console.log('\n=== webpack-build/impl.js lines 101-200 ===');
console.log(readMsgs.filter(m => m.type === 'stdout').map(m => String(m.data)).join(''));
console.log(readMsgs.filter(m => m.type === 'stderr').map(m => String(m.data)).join(''));

// Check build-context.js
const fromBC = rt.posts.length;
await rt.executeLine('node -e "const fs=require(\'fs\'); try { const s=fs.readFileSync(\'/project/node_modules/next/dist/build/build-context.js\',\'utf8\'); console.log(s.slice(0,2000)); } catch(e) { console.log(\'ERR:\', e.message); }"');
const bcMsgs = rt.posts.slice(fromBC);
console.log('\n=== build-context.js (first 2000 chars) ===');
console.log(bcMsgs.filter(m => m.type === 'stdout').map(m => String(m.data)).join(''));
console.log(bcMsgs.filter(m => m.type === 'stderr').map(m => String(m.data)).join(''));

// Check how webpackBuildImpl is called - find the build entry point
const fromWC = rt.posts.length;
await rt.executeLine('node -e "const fs=require(\'fs\'); try { const pkg=JSON.parse(fs.readFileSync(\'/project/node_modules/next/package.json\',\'utf8\')); console.log(\'main:\', pkg.main, \'bin:\', JSON.stringify(pkg.bin)); } catch(e) { console.log(\'ERR:\', e.message); }"');
const wcMsgs = rt.posts.slice(fromWC);
console.log('\n=== next package.json ===');
console.log(wcMsgs.filter(m => m.type === 'stdout').map(m => String(m.data)).join(''));
console.log(wcMsgs.filter(m => m.type === 'stderr').map(m => String(m.data)).join(''));

// Find the actual build entry
const fromWC2 = rt.posts.length;
await rt.executeLine('node -e "const fs=require(\'fs\'); try { const s=fs.readFileSync(\'/project/node_modules/next/dist/build/index.js\',\'utf8\'); console.log(\'FOUND, length:\', s.length); const lines=s.split(\'\\n\'); for(let i=0;i<lines.length;i++) { if(lines[i].includes(\'webpackBuild\')||lines[i].includes(\'nextBuildSpan =\')) console.log(i+1+\': \'+lines[i].trim().slice(0,120)); } } catch(e) { console.log(\'ERR:\', e.message); }"');
const wcMsgs2 = rt.posts.slice(fromWC2);
console.log('\n=== build/index.js webpackBuild/nextBuildSpan ===');
console.log(wcMsgs2.filter(m => m.type === 'stdout').map(m => String(m.data)).join(''));
console.log(wcMsgs2.filter(m => m.type === 'stderr').map(m => String(m.data)).join(''));

// Build with Turbopack (no --webpack flag) - Next.js 16 defaults to Turbopack
const buildStart = Date.now();
const fromB = rt.posts.length;
const build = await rt.executeLine('next build 2>&1');
const buildDuration = Date.now() - buildStart;
const buildMsgs = rt.posts.slice(fromB);
const buildOut = buildMsgs.filter(m => m.type === 'stdout').map(m => String(m.data)).join('');
const buildErr = buildMsgs.filter(m => m.type === 'stderr').map(m => String(m.data)).join('');
console.log('BUILD exit:', build, 'duration:', buildDuration + 'ms');
console.log('\n=== BUILD STDOUT (last 3000 chars) ===');
console.log(buildOut.slice(-3000));
console.log('\n=== BUILD STDERR (last 3000 chars) ===');
console.log(buildErr.slice(-3000));

// Check .next directory contents with find
const fromN = rt.posts.length;
await rt.executeLine('find /project/.next -type f 2>&1 | head -20; echo "---"; ls /project/.next/ 2>&1');
const nextMsgs = rt.posts.slice(fromN);
console.log('\n=== .next directory ===');
console.log(nextMsgs.filter(m => m.type === 'stdout').map(m => String(m.data)).join(''));
console.log(nextMsgs.filter(m => m.type === 'stderr').map(m => String(m.data)).join(''));

// Now run npm start with a short timeout to capture the crash
const from = rt.posts.length;
const result = await new Promise(resolve => {
  const timer = setTimeout(() => resolve({ timedOut: true }), 15000);
  rt.executeLine('npm start').then(code => { clearTimeout(timer); resolve({ code }); }).catch(err => { clearTimeout(timer); resolve({ code: 1, error: String(err && err.message || err) }); });
});

const messages = rt.posts.slice(from);
const stdout = messages.filter(m => m.type === 'stdout').map(m => String(m.data)).join('');
const stderr = messages.filter(m => m.type === 'stderr').map(m => String(m.data)).join('');

console.log('\n=== RESULT ===');
console.log('timedOut:', result.timedOut, 'code:', result.code, 'error:', result.error || '');
console.log('\n=== STDOUT ===');
console.log(stdout);
console.log('\n=== STDERR ===');
console.log(stderr);
