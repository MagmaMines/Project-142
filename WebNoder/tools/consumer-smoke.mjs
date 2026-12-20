#!/usr/bin/env node
/**
 * Consumer smoke: install the package exactly as a customer would and use it.
 *
 *  1. `npm pack` the package; the tarball's file list must equal the release
 *     allowlist in tools/sdk-files.mjs (plus package.json and README.md).
 *  2. Unpack it into node_modules/webnoder of a fresh temporary project
 *     (offline: no registry access, no dependencies needed).
 *  3. Import every `exports` entry from Node; deep imports must be refused.
 *  4. Type-check a consumer file with `tsc --strict` under NodeNext and Bundler
 *     resolution, without @types/node installed.
 *
 *   node tools/consumer-smoke.mjs [--keep] [--json]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { sdkFiles, integrationDocs } from './sdk-files.mjs';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const CONSUMER_TS = `import { create, version, type WebNoderError, type WebNoderErrorCode } from 'webnoder';
import webnoderVite from 'webnoder/vite';
import * as next from 'webnoder/next';
import { createWebNoderMiddleware, type IsolationRequest, type IsolationResponse } from 'webnoder/server';
import { createOidcAuth, type NodeMiddleware } from 'webnoder/sso';
import { createRegistryProxy, type FetchHandler } from 'webnoder/registry-proxy';

export async function boot(container: HTMLElement): Promise<number | undefined> {
  const kernel = await create({ container });
  try {
    await kernel.run('node -v', { timeoutMs: 5000 });
  } catch (caught) {
    const error = caught as WebNoderError;
    const code: WebNoderErrorCode = error.code;
    if (code === 'ETIMEDOUT' || code === 'ERR_KERNEL_STOPPED') return error.status;
  }
  return version.length;
}
const middleware: (req: IsolationRequest, res: IsolationResponse, next?: () => void) => void = createWebNoderMiddleware();
export const surface = [webnoderVite, next, middleware, createOidcAuth, createRegistryProxy];
export type Adapters = [NodeMiddleware, FetchHandler];
`;

export function expectedPackFiles() {
  return [...new Set([...sdkFiles, ...integrationDocs, 'package.json', 'README.md'])].sort();
}

function run(cmd, args, cwd) {
  return execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

export async function consumerSmoke({ keep = false } = {}) {
  const report = { packFiles: 0, tarballBytes: 0, entries: {}, deepImport: null, typecheck: {}, problems: [] };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'webnoder-consumer-'));
  try {
    const packed = JSON.parse(run('npm', ['pack', '--json', '--pack-destination', tmp], root))[0];
    const files = packed.files.map(f => f.path).sort();
    report.packFiles = files.length;
    report.tarballBytes = packed.size;
    const expected = expectedPackFiles();
    const missing = expected.filter(f => !files.includes(f));
    const extra = files.filter(f => !expected.includes(f));
    if (missing.length) report.problems.push('tarball is missing: ' + missing.join(', '));
    if (extra.length) report.problems.push('tarball has files outside the release allowlist: ' + extra.join(', '));

    const pkgDir = path.join(tmp, 'node_modules', 'webnoder');
    fs.mkdirSync(pkgDir, { recursive: true });
    run('tar', ['-xzf', path.join(tmp, packed.filename), '-C', pkgDir, '--strip-components=1'], tmp);
    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({ name: 'webnoder-consumer', private: true, type: 'module' }));

    const pkg = JSON.parse(fs.readFileSync(path.join(pkgDir, 'package.json'), 'utf8'));
    const probe = path.join(tmp, 'probe.mjs');
    const specifiers = Object.keys(pkg.exports).filter(k => k !== './package.json').map(k => k === '.' ? 'webnoder' : 'webnoder/' + k.slice(2));
    fs.writeFileSync(probe, `const out = {};
for (const s of ${JSON.stringify(specifiers)}) { try { out[s] = Object.keys(await import(s)).length; } catch (e) { out[s] = 'ERROR ' + e.message; } }
/* The kernel entries must expose the named API, not just a default (NTF-138). */
for (const s of ['webnoder', 'webnoder/kernel']) { try { const m = await import(s); if (typeof m.create !== 'function') out[s] = 'ERROR no named export create'; } catch (e) { out[s] = 'ERROR ' + e.message; } }
try { const { createRequire } = await import('node:module'); const required = createRequire(import.meta.url)('webnoder/kernel'); if (typeof required.create !== 'function') out['require(webnoder/kernel)'] = 'ERROR no create'; else out['require(webnoder/kernel)'] = Object.keys(required).length; } catch (e) { out['require(webnoder/kernel)'] = 'ERROR ' + e.message; }
let deep = 'allowed';
try { await import('webnoder/o/embed/http-adapter.mjs'); } catch (e) { deep = e.code; }
console.log(JSON.stringify({ out, deep }));`);
    const { out, deep } = JSON.parse(run(process.execPath, [probe], tmp));
    report.entries = out;
    report.deepImport = deep;
    for (const [s, n] of Object.entries(out)) if (typeof n !== 'number' || n < 1) report.problems.push(`import('${s}') failed: ${n}`);
    if (deep !== 'ERR_PACKAGE_PATH_NOT_EXPORTED') report.problems.push('deep import into the package is not refused: ' + deep);

    fs.writeFileSync(path.join(tmp, 'consumer.ts'), CONSUMER_TS);
    const tsc = path.join(root, 'node_modules', 'typescript', 'bin', 'tsc');
    if (!fs.existsSync(tsc)) report.problems.push('typescript is not installed; run npm ci');
    else {
      for (const [resolution, module] of [['NodeNext', 'NodeNext'], ['Bundler', 'ESNext']]) {
        try {
          // "types": [] proves the declarations need no @types/node.
          const config = `tsconfig.${resolution}.json`;
          fs.writeFileSync(path.join(tmp, config), JSON.stringify({ compilerOptions: { noEmit: true, strict: true, target: 'ES2022', module, moduleResolution: resolution, lib: ['ES2022', 'DOM'], types: [] }, files: ['consumer.ts'] }));
          run(process.execPath, [tsc, '-p', config], tmp);
          report.typecheck[resolution] = 'ok';
        } catch (error) {
          report.typecheck[resolution] = 'failed';
          report.problems.push(`tsc (${resolution}) failed:\n` + String(error.stdout || error.message).trim());
        }
      }
    }
  } finally {
    if (keep) report.dir = tmp;
    else fs.rmSync(tmp, { recursive: true, force: true });
  }
  return report;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const report = await consumerSmoke({ keep: process.argv.includes('--keep') });
  if (process.argv.includes('--json')) console.log(JSON.stringify(report, null, 2));
  else {
    for (const p of report.problems) console.error('consumer: ' + p);
    console.log(`consumer: ${report.packFiles} files (${(report.tarballBytes / 1e6).toFixed(1)} MB packed); ` +
      `${Object.keys(report.entries).length} entry points import; deep import ${report.deepImport}; ` +
      `tsc NodeNext ${report.typecheck.NodeNext || '-'}, Bundler ${report.typecheck.Bundler || '-'}` + (report.dir ? '; kept ' + report.dir : ''));
  }
  if (report.problems.length) process.exitCode = 1;
}
