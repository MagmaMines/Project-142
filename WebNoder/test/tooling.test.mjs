import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const siteDir = path.join(root, 'o', 'site');
const appPath = path.join(siteDir, 'index.html');

const run = (args, options = {}) => spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8', ...options });

test('the embedded host and install kit match their source files', () => {
  const result = run(['tools/sync-embedded.mjs', '--check']);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /up to date/);
});

test('static checks pass on the single-file app', { timeout: 120000 }, () => {
  const result = run(['tools/check.mjs', '--skip-assets']);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /all checks passed/);
  assert.match(result.stdout, /script blocks parse/);
  assert.match(result.stdout, /element lookups resolve/);
});

test('package metadata advertises a supported Node range and the documented scripts', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.ok(pkg.private, 'the app is not published to npm');
  assert.match(pkg.engines.node, />=\s*18/);
  for (const script of ['test', 'check', 'sync', 'verify', 'serve:static']) assert.ok(pkg.scripts[script], 'missing script ' + script);
  assert.match(pkg.scripts.test, /node --test/);
});

test('release candidate packaging includes integrity and explicit commercial blockers', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'webnoder-candidate-'));
  try {
    const out = path.join(temp, 'bundle');
    const result = run(['tools/package-release.mjs', out]);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    const status = fs.readFileSync(path.join(out, 'CANDIDATE-STATUS.txt'), 'utf8');
    assert.match(status, /NOT CLEARED FOR COMMERCIAL DISTRIBUTION/);
    assert.match(status, /real-device browser sign-off/);
    assert.match(status, /legal review of THIRD_PARTY_NOTICES\.md/);
    assert.ok(fs.existsSync(path.join(out, 'THIRD_PARTY_NOTICES.md')), 'candidate ships third-party notices at its root');
    assert.ok(fs.existsSync(path.join(out, 'sdk', 'THIRD_PARTY_NOTICES.md')), 'SDK package ships third-party notices');
    const artifact = fs.readFileSync(path.join(out, 'webnoder-standalone.html'));
    const expected = fs.readFileSync(path.join(root, 'webnoder-standalone.html'));
    assert.deepEqual(artifact, expected);
    /* The embed client ships in the same candidate: a host page needs the one
     * file, and the bundle proves it is the verified build. */
    const embed = fs.readFileSync(path.join(out, 'webnoder-kernel.js'));
    const expectedEmbed = fs.readFileSync(path.join(root, 'o', 'embed', 'webnoder-kernel.js'));
    assert.deepEqual(embed, expectedEmbed);
    const checksum = fs.readFileSync(path.join(out, 'SHA256SUMS'), 'utf8');
    const entries = checksum.trim().split('\n').map(line => line.split('  '));
    assert.ok(entries.length > 20, 'SDK files and documentation are checksummed');
    for (const [hash, file] of entries) {
      assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(out, file))).digest('hex'), hash, file);
    }
    /* NTF-016: a CycloneDX SBOM ships in every candidate, is checksummed, and
     * binds the SHA-256 of every other checksummed file. */
    const sbom = JSON.parse(fs.readFileSync(path.join(out, 'webnoder.cdx.json'), 'utf8'));
    assert.equal(sbom.bomFormat, 'CycloneDX');
    assert.equal(sbom.specVersion, '1.5');
    assert.ok(entries.some(([, file]) => file === 'webnoder.cdx.json'), 'SBOM is in SHA256SUMS');
    const boundFiles = new Map(sbom.components.filter(c => c.type === 'file').map(c => [c.name, c.hashes[0].content]));
    for (const [hash, file] of entries) if (file !== 'webnoder.cdx.json') assert.equal(boundFiles.get(file), hash, 'SBOM binds ' + file);
    assert.match(status, /webnoder\.cdx\.json \(CycloneDX 1\.5/);
    assert.match(status, /gh attestation verify/);
    const sdk = path.join(out, 'sdk');
    const manifest = JSON.parse(fs.readFileSync(path.join(sdk, 'package.json')));
    assert.equal(manifest.private, true);
    assert.equal(manifest.license, 'UNLICENSED');
    assert.equal(manifest.dependencies, undefined);
    for (const target of Object.values(manifest.exports)) for (const file of typeof target === 'string' ? [target] : Object.values(target)) assert.ok(fs.existsSync(path.join(sdk,file)), file);
    const esm = pathToFileURL(path.join(sdk, 'o/embed/kernel.mjs')).href;
    const adapter = pathToFileURL(path.join(sdk, 'o/embed/server.mjs')).href;
    const imported = run(['--input-type=module','-e', `const api=await import(${JSON.stringify(esm)});if(typeof api.create!=='function')throw new Error('missing create');const server=await import(${JSON.stringify(adapter)});const response=server.createWebAssetResponse(new Request('https://example.test/coi-sw.js'));if(response.status!==200||!(await response.text()).includes('webnoder-shell-'))throw new Error('missing adapter asset');`]);
    assert.equal(imported.status, 0, imported.stdout + imported.stderr);
    // Exercise declarations through real package exports, not source-path imports.
    const consumer = path.join(temp, 'consumer'); fs.mkdirSync(path.join(consumer, 'node_modules'), {recursive:true});
    fs.symlinkSync(sdk,path.join(consumer,'node_modules/webnoder'),'dir');
    const usage = path.join(consumer, 'client.mts');
    fs.writeFileSync(usage, `import {create,type WebNoderHttpResponse} from 'webnoder';import {webnoder} from 'webnoder/vite';const k=create({autostart:false});k.on('stdout',({data})=>data.toUpperCase());k.on('server',({port})=>port.toFixed());async function query(){const r:WebNoderHttpResponse=await k.http('/health',{timeoutMs:100,signal:new AbortController().signal});return r.body;}webnoder();`);
    const compiled = run(['node_modules/typescript/bin/tsc','--noEmit','--strict','--target','ES2020','--module','NodeNext','--moduleResolution','NodeNext','--lib','ES2020,DOM',usage]);
    assert.equal(compiled.status,0,compiled.stdout+compiled.stderr);
  } finally { fs.rmSync(temp, {recursive:true, force:true}); }
});

test('deployment configuration points at files that exist', () => {
  const toml = fs.readFileSync(path.join(root, 'o', 'netlify.toml'), 'utf8');
  const publish = /publish\s*=\s*"([^"]+)"/.exec(toml)?.[1];
  assert.ok(publish, 'netlify.toml declares a publish directory');
  assert.ok(fs.existsSync(path.join(root, 'o', publish)), 'publish directory exists: ' + publish);
  const redirectTargets = [...toml.matchAll(/to\s*=\s*"([^"]+)"/g)].map(match => match[1]);
  for (const target of redirectTargets) {
    assert.ok(fs.existsSync(path.join(root, 'o', publish, target.replace(/^\//, ''))), 'redirect target exists: ' + target);
  }
  assert.ok(toml.includes('Cross-Origin-Opener-Policy'), 'COOP header is configured');
  assert.ok(toml.includes('Cross-Origin-Embedder-Policy'), 'COEP header is configured');
});

test('the checked-in single-file deployment artifact has no stale origin placeholders', () => {
  const html = fs.readFileSync(appPath, 'utf8');
  const toml = fs.readFileSync(path.join(root, 'o', 'netlify.toml'), 'utf8');
  assert.ok(!/-ORIGIN-HERE/.test(toml), 'no placeholder in netlify.toml headers');
  assert.ok(!html.includes('webnoder-native-assets'), 'no WASIX asset pack remains');
  assert.ok(!html.includes('webnoderHostSource'), 'no Node host script remains');
  assert.ok(html.length > 6 * 1024 * 1024, 'the single file is complete: ' + html.length);
});
