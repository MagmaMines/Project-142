import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createInstallerSandbox, installerSource, loadInstaller } from './helpers/installer-harness.mjs';
import { loadRuntime } from './helpers/runtime.mjs';

const tarAvailable = (() => {
  try { execFileSync('tar', ['--version'], { stdio: 'ignore' }); return true; } catch { return false; }
})();

function makeTarball(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'webnoder-reg-'));
  const packageDir = path.join(root, 'package');
  fs.mkdirSync(packageDir, { recursive: true });
  for (const [name, value] of Object.entries(files)) {
    const target = path.join(packageDir, name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, value);
  }
  const output = path.join(root, 'package.tgz');
  execFileSync('tar', ['-czf', output, '-C', root, 'package']);
  const bytes = fs.readFileSync(output);
  fs.rmSync(root, { recursive: true, force: true });
  return bytes;
}

function integrityOf(bytes) {
  return 'sha512-' + crypto.createHash('sha512').update(bytes).digest('base64');
}

/** A tiny npm registry that serves the given packages from memory. */
function createRegistry(packages) {
  const tarballs = new Map();
  const versions = new Map();
  const ranges = [];
  for (const [name, definition] of Object.entries(packages)) {
    const { version, files, dependencies = {}, corrupt = false } = definition;
    const bytes = makeTarball(files);
    const integrity = integrityOf(bytes);
    versions.set(name, {
      name,
      version,
      dependencies,
      integrity: corrupt ? 'sha512-' + Buffer.alloc(64, 7).toString('base64') : integrity,
      tarball: `/tarballs/${name.replace('/', '__')}-${version}.tgz`
    });
    tarballs.set(`/tarballs/${name.replace('/', '__')}-${version}.tgz`, bytes);
  }
  const server = http.createServer((request, response) => {
    const url = decodeURIComponent(request.url.split('?')[0]);
    const tarball = tarballs.get(url);
    if (tarball) {
      // Stream in chunks so the installer has to assemble packets.
      const stream = (body, status, extra = {}) => {
        response.writeHead(status, { 'content-type': 'application/octet-stream', 'content-length': body.length, 'accept-ranges': 'bytes', ...extra });
        let offset = 0;
        const pump = () => {
          if (offset >= body.length) { response.end(); return; }
          const next = body.subarray(offset, offset + 16 * 1024);
          offset += next.length;
          if (response.write(next)) setImmediate(pump); else response.once('drain', pump);
        };
        pump();
      };
      const header = request.headers.range;
      if (header) {
        const match = /^bytes=(\d+)-(\d*)$/.exec(header);
        if (!match) { response.writeHead(400).end(); return; }
        const start = Number(match[1]);
        let end = match[2] ? Number(match[2]) : tarball.length - 1;
        if (end >= tarball.length) end = tarball.length - 1;
        if (start > end) { response.writeHead(416, { 'content-range': 'bytes */' + tarball.length }).end(); return; }
        ranges.push({ path: url, start, end });
        stream(tarball.subarray(start, end + 1), 206, { 'content-range': `bytes ${start}-${end}/${tarball.length}` });
        return;
      }
      ranges.push({ path: url, start: 0, end: tarball.length - 1 });
      stream(tarball, 200);
      return;
    }
    const name = url.replace(/^\//, '');
    const document = versions.get(name);
    if (!document) { response.writeHead(404).end('{}'); return; }
    const origin = 'http://' + request.headers.host;
    const body = Buffer.from(JSON.stringify({
      name: document.name,
      'dist-tags': { latest: document.version },
      versions: {
        [document.version]: {
          name: document.name,
          version: document.version,
          dependencies: document.dependencies,
          dist: { tarball: origin + document.tarball, integrity: document.integrity }
        }
      }
    }));
    response.writeHead(200, { 'content-type': 'application/json', 'content-length': body.length });
    response.end(body);
  });
  return new Promise(resolve => {
    server.listen(0, '127.0.0.1', () => resolve({ server, ranges, origin: 'http://127.0.0.1:' + server.address().port }));
  });
}

function bootstrap(html, vfs) {
  vfs.mkdirp('/project');
  vfs.writeFileSync('/project/package.json', JSON.stringify({ name: 'app', version: '1.0.0', dependencies: {} }, null, 2) + '\n');
}

test('npm install streams packages, writes a lockfile and keeps node_modules out of source sync', { skip: !tarAvailable }, async () => {
  const packages = {
    'tiny-dep': { version: '1.2.3', files: { 'package.json': JSON.stringify({ name: 'tiny-dep', version: '1.2.3' }), 'index.js': 'module.exports = 1;\n' } },
    'app-lib': {
      version: '2.0.0',
      dependencies: { 'tiny-dep': '^1.0.0' },
      files: {
        'package.json': JSON.stringify({ name: 'app-lib', version: '2.0.0', dependencies: { 'tiny-dep': '^1.0.0' } }),
        'lib/main.js': 'module.exports = require("tiny-dep");\n',
        'lib/styles.css': 'body{color:red}\n'
      }
    }
  };
  const { server, origin, ranges } = await createRegistry(packages);
  try {
    const { source } = installerSource({ registry: origin });
    const { sandbox, vfs, output, posts } = createInstallerSandbox();
    bootstrap(null, vfs);
    const installer = loadInstaller(sandbox, source);
    sandbox.globalThis = sandbox;

    await installer.npmInstall(['app-lib']);
    const manifest = JSON.parse(vfs.readFileSync('/project/package.json', 'utf8'));
    assert.equal(manifest.dependencies['app-lib'], '^2.0.0');
    assert.ok(vfs.existsSync('/project/node_modules/app-lib/lib/main.js'));
    assert.ok(vfs.existsSync('/project/node_modules/tiny-dep/index.js'));
    assert.equal(vfs.readFileSync('/project/node_modules/tiny-dep/index.js', 'utf8'), 'module.exports = 1;\n');
    const lock = JSON.parse(vfs.readFileSync('/project/package-lock.json', 'utf8'));
    assert.equal(lock.lockfileVersion, 3);
    assert.ok(lock.packages['node_modules/app-lib'].integrity.startsWith('sha512-'));
    assert.equal(lock.packages['node_modules/tiny-dep'].version, '1.2.3');
    assert.ok(posts.some(message => message.type === 'pkgdone'));
    assert.ok(output.join('').includes('package(s)'));
    assert.ok(ranges.length >= 2, 'each tarball is fetched with a byte-range probe');
    assert.ok(ranges.every(entry => entry.path.startsWith('/tarballs/')), 'only tarballs use ranges');

    // npm ci restores the same tree from the lockfile alone.
    vfs.rmrf('/project/node_modules');
    await installer.npmCi();
    assert.ok(vfs.existsSync('/project/node_modules/app-lib/package.json'));
    assert.ok(vfs.existsSync('/project/node_modules/tiny-dep/package.json'));
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('packages larger than the previous 10 MiB limit install fine', { skip: !tarAvailable, timeout: 120000 }, async () => {
  const big = crypto.randomBytes(12 * 1024 * 1024);
  const packages = {
    'big-package': {
      version: '3.0.0',
      files: { 'package.json': JSON.stringify({ name: 'big-package', version: '3.0.0' }), 'assets/blob.bin': big, 'index.js': 'module.exports = "big";\n' }
    }
  };
  const { server, origin, ranges } = await createRegistry(packages);
  try {
    const { source } = installerSource({ registry: origin });
    const { sandbox, vfs } = createInstallerSandbox();
    bootstrap(null, vfs);
    const installer = loadInstaller(sandbox, source);
    await installer.npmInstall(['big-package']);
    const segments = new Set(ranges.filter(entry => entry.end > 0).map(entry => entry.start));
    assert.ok(segments.size >= 3, 'a >8 MiB tarball is split into several byte ranges: ' + [...segments]);
    const written = vfs.readFileSync('/project/node_modules/big-package/assets/blob.bin');
    assert.equal(written.length, big.length);
    assert.equal(crypto.createHash('sha256').update(written).digest('hex'), crypto.createHash('sha256').update(big).digest('hex'));
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('a failed integrity check rolls the whole transaction back', { skip: !tarAvailable }, async () => {
  const packages = {
    'evil-package': { version: '1.0.0', corrupt: true, files: { 'package.json': JSON.stringify({ name: 'evil-package', version: '1.0.0' }), 'index.js': 'x' } }
  };
  const { server, origin } = await createRegistry(packages);
  try {
    const { source } = installerSource({ registry: origin });
    const { sandbox, vfs } = createInstallerSandbox();
    bootstrap(null, vfs);
    vfs.writeFileSync('/project/keep.txt', 'keep me');
    vfs.writeFileSync('/project/package.json', JSON.stringify({ name: 'app', version: '1.0.0', dependencies: { 'evil-package': '^1.0.0' } }));
    const installer = loadInstaller(sandbox, source);
    await assert.rejects(() => installer.npmInstall([]), /Integrity verification failed/);
    assert.equal(vfs.readFileSync('/project/keep.txt', 'utf8'), 'keep me');
    assert.equal(vfs.existsSync('/project/node_modules/evil-package'), false);
    const manifest = JSON.parse(vfs.readFileSync('/project/package.json', 'utf8'));
    assert.deepEqual(manifest.dependencies, { 'evil-package': '^1.0.0' });
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('install limits are configurable and reported clearly', { skip: !tarAvailable }, async () => {
  const { source } = installerSource();
  const { sandbox, vfs } = createInstallerSandbox();
  bootstrap(null, vfs);
  const installer = loadInstaller(sandbox, source);
  assert.ok(installer.INSTALL_BUDGET.tarballBytes >= 64 * 1024 * 1024);
  assert.ok(installer.INSTALL_BUDGET.packageBytes >= 256 * 1024 * 1024);
  assert.ok(installer.INSTALL_BUDGET.packagesPerInstall >= 1024);
  assert.equal(installer.INSTALL_BUDGET.attempts, 3);
});

test('dependency checkpoints round-trip node_modules outside the source workspace', { skip: !tarAvailable }, async () => {
  const packages = {
    'checkpoint-dep': {
      version: '1.0.0',
      files: { 'package.json': JSON.stringify({ name: 'checkpoint-dep', version: '1.0.0' }), 'index.js': 'module.exports = "checkpoint";\n', 'data.bin': Buffer.from([0, 1, 2, 250]) }
    }
  };
  const { server, origin } = await createRegistry(packages);
  try {
    const { source } = installerSource({ registry: origin });
    const { sandbox, vfs, posts, self } = createInstallerSandbox();
    bootstrap(null, vfs);
    const factory = new Function('__sandbox__', 'with (__sandbox__) {\n' + source + '\n;return { npmInstall, saveDependencyCheckpoint, restoreDependencyCheckpoint, DEPS_MAGIC };}');
    const installer = factory(sandbox);
    await installer.npmInstall(['checkpoint-dep']);

    // node_modules never reaches the source sync stream.
    const syncMessages = posts.filter(message => message.type === 'fssync');
    for (const message of syncMessages) {
      for (const path of Object.keys(message.files || {})) assert.ok(!path.startsWith('/project/node_modules'), 'node_modules leaked into fssync: ' + path);
    }

    await installer.saveDependencyCheckpoint();
    const checkpoint = posts.filter(message => message.type === 'deps-checkpoint').at(-1);
    assert.ok(checkpoint, 'checkpoint message missing');
    const packaged = new Uint8Array(checkpoint.bytes);
    assert.ok(packaged.length > 0);

    // A fresh boot restores the tree from the checkpoint bytes alone.
    const second = createInstallerSandbox();
    const restoreFactory = new Function('__sandbox__', 'with (__sandbox__) {\n' + source + '\n;return { restoreDependencyCheckpoint };}');
    second.vfs.mkdirp('/project');
    const restore = restoreFactory(second.sandbox);
    const result = await restore.restoreDependencyCheckpoint(packaged);
    assert.equal(result.files, 4); // package.json, index.js, data.bin and the install receipt
    assert.equal(second.vfs.readFileSync('/project/node_modules/checkpoint-dep/index.js', 'utf8'), 'module.exports = "checkpoint";\n');
    assert.deepEqual([...second.vfs.readFileSync('/project/node_modules/checkpoint-dep/data.bin')], [0, 1, 2, 250]);
    assert.ok(second.posts.some(message => message.type === 'deps-restored'));

    // Full worker init with `deps` must restore dependencies before posting `ready`
    const { loadRuntime } = await import('./helpers/runtime.mjs');
    const { readSite, scriptById } = await import('./helpers/embedded.mjs');
    const zlibMod = await import('node:zlib');
    const booted = loadRuntime({ keep: true });
    const site = readSite();
    await booted.sandbox.self.onmessage({
      data: {
        type: 'init',
        files: { '/project/package.json': { c: JSON.stringify({ name: 'app', version: '1.0.0' }) } },
        versions: {},
        deps: packaged,
        embeddedPako: scriptById(site, 'pakoSource'),
        embeddedEsbuildBrowser: Buffer.from(scriptById(site, 'esbuildBrowser').trim(), 'base64').toString('utf8'),
        embeddedEsbuildWasm: new Uint8Array(zlibMod.gunzipSync(Buffer.from(scriptById(site, 'esbuildWasm').trim(), 'base64')))
      }
    });
    const restoredIdx = booted.posts.findIndex(m => m.type === 'deps-restored');
    const readyIdx = booted.posts.findIndex(m => m.type === 'ready');
    assert.ok(restoredIdx !== -1 && readyIdx !== -1 && restoredIdx < readyIdx, `expected deps-restored (${restoredIdx}) before ready (${readyIdx})`);
    const runRes = await booted.run("node -e \"console.log(require('checkpoint-dep'))\"");
    assert.equal(runRes.stdout.trim(), 'checkpoint');
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('streamPackage resets hash, tar parser and partial files cleanly when a tarball download retries', { skip: !tarAvailable }, async () => {
  const { server, origin } = await createRegistry({});
  // Build a valid package tarball directly using the registry builder via npm-like request on a custom server:
  await new Promise(resolve => server.close(resolve));

  const cryptoMod = await import('node:crypto');
  const http = await import('node:http');
  const os = await import('node:os');
  const pathMod = await import('node:path');
  const { execFileSync } = await import('node:child_process');
  const stage = fs.mkdtempSync(pathMod.join(os.tmpdir(), 'webnoder-retry-'));
  try {
    fs.mkdirSync(pathMod.join(stage, 'package'));
    fs.writeFileSync(pathMod.join(stage, 'package', 'package.json'), JSON.stringify({ name: 'retry-pkg', version: '1.0.0' }));
    fs.writeFileSync(pathMod.join(stage, 'package', 'good.txt'), 'clean-after-reset\n');
    const tgzPath = pathMod.join(stage, 'retry-pkg-1.0.0.tgz');
    execFileSync('tar', ['-czf', tgzPath, '-C', stage, 'package']);
    const tgz = fs.readFileSync(tgzPath);
    const sha512 = 'sha512-' + cryptoMod.createHash('sha512').update(tgz).digest('base64');

    let tarCalls = 0;
    const retryServer = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1');
      if (u.pathname === '/retry-pkg') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({
          name: 'retry-pkg',
          'dist-tags': { latest: '1.0.0' },
          versions: { '1.0.0': { name: 'retry-pkg', version: '1.0.0', dist: { tarball: retryOrigin + '/retry-pkg/-/retry-pkg-1.0.0.tgz', integrity: sha512 } } }
        }));
        return;
      }
      if (u.pathname === '/retry-pkg/-/retry-pkg-1.0.0.tgz') {
        tarCalls++;
        if (tarCalls === 1) {
          // Stream the first half of the real gzip tarball, then abruptly drop the socket so downloadToConsumer triggers onReset + retry.
          res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': String(tgz.length) });
          res.write(tgz.subarray(0, Math.max(32, Math.floor(tgz.length / 2))));
          setTimeout(() => req.socket.destroy(), 15);
          return;
        }
        res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': String(tgz.length) });
        res.end(tgz);
        return;
      }
      res.writeHead(404); res.end();
    });
    await new Promise(resolve => retryServer.listen(0, '127.0.0.1', resolve));
    const retryOrigin = 'http://127.0.0.1:' + retryServer.address().port;
    try {
      const { source } = installerSource({ registry: retryOrigin });
      const { sandbox, vfs } = createInstallerSandbox();
      bootstrap(null, vfs);
      const installer = loadInstaller(sandbox, source);
      await installer.npmInstall(['retry-pkg']);
      assert.ok(tarCalls >= 2, 'tarball download retried after mid-stream drop');
      assert.equal(vfs.readFileSync('/project/node_modules/retry-pkg/good.txt', 'utf8'), 'clean-after-reset\n');
    } finally {
      await new Promise(resolve => retryServer.close(resolve));
    }
  } finally {
    fs.rmSync(stage, { recursive: true, force: true });
  }
});

test('npm uninstall accepts flags such as -D without rejecting them as invalid package names', async () => {
  const rt = loadRuntime();
  rt.CORE.fs.writeFileSync('/project/package.json', JSON.stringify({ name: 'u', version: '1.0.0', devDependencies: { ms: '^2.1.3' } }));
  await rt.run('npm uninstall -D ms');
  const updated = JSON.parse(rt.CORE.fs.readFileSync('/project/package.json', 'utf8'));
  assert.deepEqual(updated.devDependencies, {});
});

test('parallel installer hoists root dependencies, nests conflicts, skips unchanged packages incrementally, and supports overrides/npm: aliases', { skip: !tarAvailable }, async () => {
  const http = await import('node:http');
  const buildPack = (name, version, deps = {}, extraFiles = {}) => {
    const tgz = makeTarball({
      'package.json': JSON.stringify({ name, version, dependencies: deps }),
      'index.js': `module.exports = ${JSON.stringify(name + '@' + version)};\n`,
      ...extraFiles,
    });
    return { version, dependencies: deps, tarball: `/tar/${name}/${version}.tgz`, bytes: tgz, integrity: integrityOf(tgz) };
  };
  const shared1 = buildPack('shared', '1.0.0');
  const shared2 = buildPack('shared', '2.0.0');
  const parentA = buildPack('parent-a', '1.0.0', { shared: '^1.0.0' }, { 'index.js': "module.exports = require('shared');\n" });
  const parentB = buildPack('parent-b', '1.0.0', { shared: '^2.0.0' }, { 'index.js': "module.exports = require('shared');\n" });
  // A bin under an npm: alias must link to the alias directory, not the
  // package's manifest name (that link dangled: `rollup: Unknown command`).
  const extraTgz = makeTarball({
    'package.json': JSON.stringify({ name: 'extra-pkg', version: '1.0.0', bin: { 'extra-cli': 'cli.js' } }),
    'index.js': 'module.exports = "extra-pkg@1.0.0";\n',
    'cli.js': '#!/usr/bin/env node\nconsole.log("extra-cli");\n',
  });
  const extraPkg = { version: '1.0.0', dependencies: {}, bin: { 'extra-cli': 'cli.js' }, tarball: '/tar/extra-pkg/1.0.0.tgz', bytes: extraTgz, integrity: integrityOf(extraTgz) };

  const packuments = new Map([
    ['shared', { name: 'shared', 'dist-tags': { latest: '2.0.0' }, versions: { '1.0.0': shared1, '2.0.0': shared2 } }],
    ['parent-a', { name: 'parent-a', 'dist-tags': { latest: '1.0.0' }, versions: { '1.0.0': parentA } }],
    ['parent-b', { name: 'parent-b', 'dist-tags': { latest: '1.0.0' }, versions: { '1.0.0': parentB } }],
    ['extra-pkg', { name: 'extra-pkg', 'dist-tags': { latest: '1.0.0' }, versions: { '1.0.0': extraPkg } }],
  ]);
  const tarballHits = new Map();
  const srv = http.createServer((req, res) => {
    const p = decodeURIComponent(req.url.split('?')[0]);
    for (const pack of packuments.values()) {
      for (const ver of Object.values(pack.versions)) {
        if (ver.tarball === p) {
          tarballHits.set(p, (tarballHits.get(p) || 0) + 1);
          res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': String(ver.bytes.length) });
          res.end(ver.bytes);
          return;
        }
      }
    }
    const meta = packuments.get(p.replace(/^\//, ''));
    if (!meta) { res.writeHead(404).end('{}'); return; }
    const origin = 'http://' + req.headers.host;
    const versions = {};
    for (const [v, info] of Object.entries(meta.versions)) {
      versions[v] = { name: meta.name, version: v, dependencies: info.dependencies, ...(info.bin ? { bin: info.bin } : {}), dist: { tarball: origin + info.tarball, integrity: info.integrity } };
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ name: meta.name, 'dist-tags': meta['dist-tags'], versions }));
  });
  await new Promise(resolve => srv.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + srv.address().port;
  try {
    const { source } = installerSource({ registry: origin });
    const { sandbox, vfs } = createInstallerSandbox();
    vfs.mkdirp('/project');
    vfs.writeFileSync('/project/package.json', JSON.stringify({
      name: 'hoist-test', version: '1.0.0',
      dependencies: { 'parent-a': '^1.0.0', 'parent-b': '^1.0.0', 'aliased-extra': 'npm:extra-pkg@^1.0.0' },
    }, null, 2));
    const installer = loadInstaller(sandbox, source);
    await installer.npmInstall([]);

    // shared@1.0.0 and shared@2.0.0 cannot both occupy top-level: one is hoisted and the other is nested!
    const rootShared = JSON.parse(vfs.readFileSync('/project/node_modules/shared/package.json', 'utf8')).version;
    const nestedVersion = rootShared === '1.0.0'
      ? JSON.parse(vfs.readFileSync('/project/node_modules/parent-b/node_modules/shared/package.json', 'utf8')).version
      : JSON.parse(vfs.readFileSync('/project/node_modules/parent-a/node_modules/shared/package.json', 'utf8')).version;
    assert.deepEqual([rootShared, nestedVersion].sort(), ['1.0.0', '2.0.0']);
    assert.equal(JSON.parse(vfs.readFileSync('/project/node_modules/aliased-extra/package.json', 'utf8')).version, '1.0.0');
    const binEntry = vfs.lstatSync ? (() => { try { return vfs.readlinkSync('/project/node_modules/.bin/extra-cli'); } catch { return vfs.readFileSync('/project/node_modules/.bin/extra-cli', 'utf8'); } })() : vfs.readFileSync('/project/node_modules/.bin/extra-cli', 'utf8');
    assert.match(String(binEntry), /aliased-extra\/cli\.js/, 'alias bin points into node_modules/aliased-extra');
    assert.doesNotMatch(String(binEntry), /extra-pkg\/cli\.js/);

    // Incremental re-install skips already-matching tarballs (0 new HTTP hits!)
    const hitsAfterFirst = [...tarballHits.values()].reduce((a, b) => a + b, 0);
    assert.ok(hitsAfterFirst >= 5);
    await installer.npmInstall([]);
    const hitsAfterSecond = [...tarballHits.values()].reduce((a, b) => a + b, 0);
    assert.equal(hitsAfterSecond, hitsAfterFirst, 'unchanged node_modules skips duplicate downloads');

    // overrides forces both parent-a and parent-b onto shared@2.0.0 with zero nested duplicate
    vfs.writeFileSync('/project/package.json', JSON.stringify({
      name: 'hoist-test', version: '1.0.0',
      dependencies: { 'parent-a': '^1.0.0', 'parent-b': '^1.0.0' },
      overrides: { shared: '2.0.0' }
    }, null, 2));
    await installer.npmInstall([]);
    assert.equal(JSON.parse(vfs.readFileSync('/project/node_modules/shared/package.json', 'utf8')).version, '2.0.0');
    assert.equal(vfs.existsSync('/project/node_modules/parent-a/node_modules/shared'), false);
    assert.equal(vfs.existsSync('/project/node_modules/aliased-extra'), false, 'pruned orphaned alias cleanly');
  } finally {
    await new Promise(resolve => srv.close(resolve));
  }
});

test('local .bin wrappers resolve through which, direct CLI invocation, npx, and npm scripts', async () => {
  const rt = loadRuntime();
  rt.CORE.fs.mkdirSync('/project/node_modules/demo-tool/bin', { recursive: true });
  rt.CORE.fs.writeFileSync('/project/node_modules/demo-tool/package.json', JSON.stringify({
    name: 'demo-tool', version: '1.0.0', bin: { 'demo-cli': './bin/cli.js' }
  }));
  rt.CORE.fs.writeFileSync('/project/node_modules/demo-tool/bin/cli.js', 'console.log("DEMO_CLI:" + process.argv.slice(2).join(","));\n');
  rt.CORE.fs.mkdirSync('/project/node_modules/.bin', { recursive: true });
  rt.CORE.fs.writeFileSync('/project/node_modules/.bin/demo-cli', '#!/bin/sh\nexec node "/project/node_modules/demo-tool/bin/cli.js" "$@"\n', { mode: 0o755 });
  rt.CORE.fs.writeFileSync('/project/package.json', JSON.stringify({
    name: 'bin-test', version: '1.0.0', scripts: { checkbin: 'demo-cli via-script --ok' }
  }));

  const whichRes = await rt.run('which demo-cli');
  assert.equal(whichRes.code, 0);
  assert.match(whichRes.stdout, /\/project\/node_modules\/\.bin\/demo-cli/);

  const directRes = await rt.run('demo-cli hello world');
  assert.equal(directRes.code, 0);
  assert.match(directRes.stdout, /DEMO_CLI:hello,world/);

  const npxRes = await rt.run('npx demo-cli via-npx');
  assert.equal(npxRes.code, 0);
  assert.match(npxRes.stdout, /DEMO_CLI:via-npx/);

  const scriptRes = await rt.run('npm run checkbin');
  assert.equal(scriptRes.code, 0);
  assert.match(scriptRes.stdout, /DEMO_CLI:via-script,--ok/);
});

test('writeBnpkToVfs decodes packed BNPK archives into the virtual filesystem', () => {
  const { source } = installerSource();
  const { sandbox, vfs } = createInstallerSandbox();
  const installer = loadInstaller(sandbox, source);
  assert.equal(typeof installer.writeBnpkToVfs, 'function');
  const enc = new TextEncoder();
  const p1 = enc.encode('package.json');
  const c1 = enc.encode('{"name":"bnpk-demo","version":"1.2.3"}');
  const p2 = enc.encode('bin/run.js');
  const c2 = enc.encode('#!/usr/bin/env node\nconsole.log(42);\n');
  const total = 8 + (4 + 4 + 1 + p1.length + c1.length) + (4 + 4 + 1 + p2.length + c2.length);
  const buf = new ArrayBuffer(total);
  const u8 = new Uint8Array(buf);
  const dv = new DataView(buf);
  u8.set([0x42, 0x4e, 0x50, 0x4b], 0); // "BNPK"
  dv.setUint32(4, 2, true);
  let pos = 8;
  for (const [pb, cb] of [[p1, c1], [p2, c2]]) {
    dv.setUint32(pos, pb.length, true); pos += 4;
    u8[pos++] = 1;
    dv.setUint32(pos, cb.length, true); pos += 4;
    u8.set(pb, pos); pos += pb.length;
    u8.set(cb, pos); pos += cb.length;
  }
  const unpacked = installer.writeBnpkToVfs('/project/node_modules/bnpk-demo', buf);
  assert.equal(unpacked, c1.length + c2.length);
  assert.equal(vfs.readFileSync('/project/node_modules/bnpk-demo/package.json', 'utf8'), '{"name":"bnpk-demo","version":"1.2.3"}');
  assert.equal(vfs.readFileSync('/project/node_modules/bnpk-demo/bin/run.js', 'utf8'), '#!/usr/bin/env node\nconsole.log(42);\n');
});

test('dependency checkpoints keep symlinks (.bin links, linked dirs, dangling) and modes for child processes', async () => {
  // A background job, fork or worker restores node_modules from this archive.
  // It used to store a symlink as a plain copy, so `npm start &` ran
  // node_modules/.bin/next as a file under .bin/ and next's relative
  // require('../server/require-hook') failed.
  const { loadRuntime } = await import('./helpers/runtime.mjs');
  const source = loadRuntime({ keep: true });
  const fs = source.CORE.fs;
  fs.mkdirSync('/project/node_modules/tool/bin', { recursive: true });
  fs.mkdirSync('/project/node_modules/tool/lib', { recursive: true });
  fs.mkdirSync('/project/node_modules/.bin', { recursive: true });
  fs.writeFileSync('/project/node_modules/tool/lib/x.js', 'module.exports = "lib-ok";');
  fs.writeFileSync('/project/node_modules/tool/bin/cli.js', 'console.log("tool:", require("../lib/x.js"), __filename);');
  fs.chmodSync('/project/node_modules/tool/bin/cli.js', 0o755);
  fs.symlinkSync('../tool/bin/cli.js', '/project/node_modules/.bin/tool');
  fs.mkdirSync('/project/packages/shared', { recursive: true });
  fs.writeFileSync('/project/packages/shared/index.js', 'module.exports = 1;');
  fs.symlinkSync('../packages/shared', '/project/node_modules/shared');
  fs.symlinkSync('../nowhere.js', '/project/node_modules/.bin/broken');
  const bytes = new Uint8Array(source.evaluate('new Uint8Array(packDependencies())'));

  const child = loadRuntime({ keep: true });
  child.sandbox.__checkpointBytes = bytes;
  await child.evaluate('restoreDependencyCheckpoint(__checkpointBytes)');
  const restored = child.CORE.fs;
  assert.equal(restored.readlinkSync('/project/node_modules/.bin/tool'), '../tool/bin/cli.js');
  assert.equal(restored.lstatSync('/project/node_modules/.bin/tool').isSymbolicLink(), true);
  assert.equal(restored.readlinkSync('/project/node_modules/shared'), '../packages/shared');
  assert.equal(restored.lstatSync('/project/node_modules/shared').isSymbolicLink(), true);
  assert.equal(restored.readFileSync('/project/node_modules/shared/index.js', 'utf8'), 'module.exports = 1;');
  assert.equal(restored.readlinkSync('/project/node_modules/.bin/broken'), '../nowhere.js');
  assert.equal(restored.existsSync('/project/node_modules/.bin/broken'), false);
  assert.equal(restored.statSync('/project/node_modules/tool/bin/cli.js').mode & 0o777, 0o755);
  const ran = await child.run('tool');
  assert.equal(ran.code, 0);
  assert.equal(ran.stdout.trim(), 'tool: lib-ok /project/node_modules/tool/bin/cli.js');
});

test('npm install keeps versions pinned by an existing package-lock.json, like npm; update, --no-package-lock and named packages resolve fresh', { skip: !tarAvailable }, async () => {
  const http = await import('node:http');
  const pack = (name, version, deps = {}) => {
    const tgz = makeTarball({ 'package.json': JSON.stringify({ name, version, dependencies: deps }), 'index.js': 'module.exports = 1;\n' });
    return { version, dependencies: deps, tarball: `/tar/${name}/${version}.tgz`, bytes: tgz, integrity: integrityOf(tgz) };
  };
  const packuments = new Map([
    ['lib', { name: 'lib', 'dist-tags': { latest: '1.1.0' }, versions: { '1.0.0': pack('lib', '1.0.0', { dep: '^1.0.0' }), '1.1.0': pack('lib', '1.1.0', { dep: '^1.2.0' }) } }],
    ['dep', { name: 'dep', 'dist-tags': { latest: '1.2.0' }, versions: { '1.0.0': pack('dep', '1.0.0'), '1.2.0': pack('dep', '1.2.0') } }],
  ]);
  const srv = http.createServer((req, res) => {
    const p = decodeURIComponent(req.url.split('?')[0]);
    for (const meta of packuments.values()) for (const info of Object.values(meta.versions)) if (info.tarball === p) { res.writeHead(200, { 'content-type': 'application/octet-stream' }); res.end(info.bytes); return; }
    const meta = packuments.get(p.replace(/^\//, ''));
    if (!meta) { res.writeHead(404).end('{}'); return; }
    const origin = 'http://' + req.headers.host;
    const versions = Object.fromEntries(Object.entries(meta.versions).map(([v, info]) => [v, { name: meta.name, version: v, dependencies: info.dependencies, dist: { tarball: origin + info.tarball, integrity: info.integrity } }]));
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ name: meta.name, 'dist-tags': meta['dist-tags'], versions }));
  });
  await new Promise(resolve => srv.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + srv.address().port;
  try {
    const { source } = installerSource({ registry: origin });
    const { sandbox, vfs } = createInstallerSandbox();
    vfs.mkdirp('/project');
    const manifest = { name: 'lock-test', version: '1.0.0', dependencies: { lib: '^1.0.0' } };
    const entry = (name, version) => { const info = packuments.get(name).versions[version]; return { version, resolved: origin + info.tarball, integrity: info.integrity, dependencies: info.dependencies }; };
    const oldLock = JSON.stringify({ name: 'lock-test', version: '1.0.0', lockfileVersion: 3, requires: true, packages: { '': { name: 'lock-test', version: '1.0.0', dependencies: { lib: '^1.0.0' } }, 'node_modules/lib': entry('lib', '1.0.0'), 'node_modules/dep': entry('dep', '1.0.0') } }, null, 2);
    const reset = (lock = oldLock, pkg = manifest) => { vfs.writeFileSync('/project/package.json', JSON.stringify(pkg, null, 2)); vfs.writeFileSync('/project/package-lock.json', lock); };
    const versions = () => ['lib', 'dep'].map(n => n + '@' + JSON.parse(vfs.readFileSync('/project/node_modules/' + n + '/package.json', 'utf8')).version).join(' ');
    const installer = loadInstaller(sandbox, source);

    reset(); await installer.npmInstall([]);
    assert.equal(versions(), 'lib@1.0.0 dep@1.0.0', 'locked versions are kept even though newer ones match');
    assert.match(vfs.readFileSync('/project/package-lock.json', 'utf8'), /"version": "1\.0\.0"/);

    reset(); await installer.npmInstall([], { update: true });
    assert.equal(versions(), 'lib@1.1.0 dep@1.2.0', 'npm update resolves fresh');

    reset(); await installer.npmInstall(['--no-package-lock']);
    assert.equal(versions(), 'lib@1.1.0 dep@1.2.0', '--no-package-lock resolves fresh');

    reset(); await installer.npmInstall(['lib']);
    assert.equal(versions(), 'lib@1.1.0 dep@1.2.0', 'a named package updates, and its new range moves dep past the lock');

    reset(oldLock, { ...manifest, dependencies: { lib: '1.1.0' } }); await installer.npmInstall([]);
    assert.equal(versions(), 'lib@1.1.0 dep@1.2.0', 'a lock entry that no longer satisfies package.json is ignored');

    reset('{ not json'); await installer.npmInstall([]);
    assert.equal(versions(), 'lib@1.1.0 dep@1.2.0', 'an unreadable lockfile falls back to a fresh resolve');
  } finally {
    await new Promise(resolve => srv.close(resolve));
  }
});
