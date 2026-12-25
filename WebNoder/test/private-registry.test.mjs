/* Private npm registries in the real installer: .npmrc scopes and tokens,
 * host-managed registries, lock mode, and that credentials never leak into
 * the workspace (lockfile, node_modules metadata, output). */
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createInstallerSandbox, installerSource, loadInstaller } from './helpers/installer-harness.mjs';

const tarAvailable = (() => { try { execFileSync('tar', ['--version'], { stdio: 'ignore' }); return true; } catch { return false; } })();
const TOKEN = 'npm_SECRET_private_token_0123456789';

function makeTarball(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'webnoder-priv-'));
  fs.mkdirSync(path.join(root, 'package'), { recursive: true });
  for (const [name, value] of Object.entries(files)) {
    const target = path.join(root, 'package', name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, value);
  }
  execFileSync('tar', ['-czf', path.join(root, 'p.tgz'), '-C', root, 'package']);
  const bytes = fs.readFileSync(path.join(root, 'p.tgz'));
  fs.rmSync(root, { recursive: true, force: true });
  return bytes;
}

/** An npm registry that serves `packages`, optionally demanding a bearer token. */
function createRegistry(packages, { token = null, tarballOrigin = null } = {}) {
  const tarballs = new Map(), docs = new Map(), seen = [];
  for (const [name, def] of Object.entries(packages)) {
    const bytes = makeTarball({ 'package.json': JSON.stringify({ name, version: def.version, dependencies: def.dependencies || {} }), 'index.js': def.code || 'module.exports = ' + JSON.stringify(name) + ';\n' });
    const file = '/' + name.replace('/', '__') + '/-/' + name.split('/').pop() + '-' + def.version + '.tgz';
    tarballs.set(file, bytes);
    docs.set(name, { def, file, integrity: 'sha512-' + crypto.createHash('sha512').update(bytes).digest('base64') });
  }
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.split('?')[0]);
    seen.push({ url, authorization: req.headers.authorization || null });
    if (token && req.headers.authorization !== 'Bearer ' + token) { res.writeHead(401, { 'www-authenticate': 'Bearer' }).end('{"error":"unauthorized"}'); return; }
    if (url === '/-/whoami') { res.writeHead(200, { 'content-type': 'application/json' }).end('{"username":"dev@acme.test"}'); return; }
    if (tarballs.has(url)) { const body = tarballs.get(url); res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': body.length }).end(body); return; }
    const entry = docs.get(url.slice(1));
    if (!entry) { res.writeHead(404).end('{}'); return; }
    const origin = tarballOrigin || 'http://' + req.headers.host;
    const body = JSON.stringify({ name: url.slice(1), 'dist-tags': { latest: entry.def.version }, versions: { [entry.def.version]: { name: url.slice(1), version: entry.def.version, dependencies: entry.def.dependencies || {}, dist: { tarball: origin + entry.file, integrity: entry.integrity } } } });
    res.writeHead(200, { 'content-type': 'application/json' }).end(body);
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({ server, seen, origin: 'http://127.0.0.1:' + server.address().port })));
}

function setup(publicOrigin, { env = {}, network = null } = {}) {
  const { source } = installerSource({ registry: publicOrigin });
  const { sandbox, vfs, output } = createInstallerSandbox();
  sandbox.processObj = { env: { HOME: '/home/dev', ...env } };
  if (network) sandbox.networkPolicy = network;
  vfs.mkdirp('/project');
  vfs.writeFileSync('/project/package.json', JSON.stringify({ name: 'app', version: '1.0.0', dependencies: {} }, null, 2) + '\n');
  const installer = loadInstaller(sandbox, source);
  return { sandbox, vfs, output, installer };
}

function workspaceText(vfs) {
  let text = '';
  for (const [file, entry] of Object.entries(vfs.state.FS)) {
    if (entry.d || file.endsWith('.npmrc')) continue;
    text += file + '\n' + (typeof entry.c === 'string' ? entry.c : Buffer.from(entry.c).toString('latin1')) + '\n';
  }
  return text;
}

test('.npmrc parsing: scopes, nerf-dart tokens, ${ENV} expansion, comments and bad URLs', async () => {
  const { installer } = setup('https://registry.npmjs.org');
  const parsed = installer.parseNpmrc([
    '# comment', '; another',
    'registry=https://mirror.example.com/npm',
    '@Acme:registry = "https://npm.acme.dev/private/"',
    '//npm.acme.dev/private/:_authToken=${NPM_TOKEN}',
    '//basic.example.com/:_auth=dXNlcjpwYXNz',
    '//pw.example.com/:username=me',
    '//pw.example.com/:_password=c2VjcmV0',
    '@evil:registry=http://evil.example.com/',
    'registry-with-creds=x',
    'strict-ssl=false',
  ].join('\n'), { NPM_TOKEN: 'abc' });
  assert.equal(parsed.registry, 'https://mirror.example.com/npm/');
  assert.equal(parsed.scopes['@acme'], 'https://npm.acme.dev/private/');
  assert.equal(parsed.auth['//npm.acme.dev/private/'].token, 'abc');
  assert.equal(parsed.auth['//basic.example.com/'].basic, 'dXNlcjpwYXNz');
  assert.equal(parsed.scopes['@evil'], undefined, 'plain http registries are rejected');
  assert.ok(parsed.warnings.some(w => w.includes('@evil:registry')));
  const missing = installer.parseNpmrc('//x.example.com/:_authToken=${UNSET_TOKEN}\n', {});
  assert.ok(missing.warnings.some(w => w.includes('UNSET_TOKEN')));
  assert.equal(installer.nerfDart('https://npm.acme.dev/private/pkg/-/pkg-1.0.0.tgz'), '//npm.acme.dev/private/pkg/-/');
  assert.throws(() => installer.normalizeRegistryBase('https://user:pw@npm.acme.dev/'), /must not embed credentials/);
});

test('scoped packages install from a private registry with an .npmrc token that never leaks', { skip: !tarAvailable }, async () => {
  const pub = await createRegistry({ 'left-pad': { version: '1.3.0' } });
  const priv = await createRegistry({ '@acme/ui': { version: '2.1.0', dependencies: { 'left-pad': '^1.0.0' } } }, { token: TOKEN });
  try {
    const { vfs, output, installer } = setup(pub.origin, { env: { NPM_TOKEN: TOKEN } });
    vfs.writeFileSync('/project/.npmrc', '@acme:registry=' + priv.origin + '/\n' + priv.origin.replace('http:', '') + '/:_authToken=${NPM_TOKEN}\n');
    await installer.npmInstall(['@acme/ui']);
    assert.equal(vfs.readFileSync('/project/node_modules/@acme/ui/index.js', 'utf8'), 'module.exports = "@acme/ui";\n');
    assert.ok(vfs.existsSync('/project/node_modules/left-pad/index.js'), 'unscoped dependency still comes from the public registry');
    assert.ok(priv.seen.every(r => r.authorization === 'Bearer ' + TOKEN), 'every private request was authenticated');
    assert.ok(pub.seen.every(r => r.authorization === null), 'the token is never sent to another registry');
    const lock = JSON.parse(vfs.readFileSync('/project/package-lock.json', 'utf8'));
    assert.ok(lock.packages['node_modules/@acme/ui'].resolved.startsWith(priv.origin + '/'));
    assert.ok(!workspaceText(vfs).includes(TOKEN), 'no token in lockfile, package.json or node_modules');
    assert.ok(!output.join('').includes(TOKEN), 'no token in output');

    /* npm ci replays the lockfile against the same private registry. */
    vfs.rmrf('/project/node_modules');
    await installer.npmCi();
    assert.ok(vfs.existsSync('/project/node_modules/@acme/ui/package.json'));
  } finally {
    await new Promise(r => pub.server.close(r));
    await new Promise(r => priv.server.close(r));
  }
});

test('a missing token fails with an actionable message instead of falling back to the public registry', { skip: !tarAvailable }, async () => {
  const pub = await createRegistry({ '@acme/ui': { version: '9.9.9', code: 'module.exports = "typosquat";\n' } });
  const priv = await createRegistry({ '@acme/ui': { version: '2.1.0' } }, { token: TOKEN });
  try {
    const { vfs, installer } = setup(pub.origin);
    vfs.writeFileSync('/project/.npmrc', '@acme:registry=' + priv.origin + '/\n');
    await assert.rejects(installer.npmInstall(['@acme/ui']), error => /HTTP 401/.test(error.message) && /npm config set \/\/127\.0\.0\.1:\d+\/:_authToken/.test(error.message));
    assert.equal(pub.seen.length, 0, 'the public registry is never asked for a scoped private package');
    assert.ok(!vfs.existsSync('/project/node_modules/@acme/ui'));
  } finally {
    await new Promise(r => pub.server.close(r));
    await new Promise(r => priv.server.close(r));
  }
});

test('tarballs on foreign origins and registries outside the domain allowlist are refused', { skip: !tarAvailable }, async () => {
  const pub = await createRegistry({});
  const priv = await createRegistry({ '@acme/ui': { version: '2.1.0' } }, { tarballOrigin: 'https://attacker.example.net' });
  try {
    const first = setup(pub.origin);
    first.vfs.writeFileSync('/project/.npmrc', '@acme:registry=' + priv.origin + '/\n');
    await assert.rejects(first.installer.npmInstall(['@acme/ui']), /Refusing to download from attacker\.example\.net/);

    /* With a host network policy present, a registry chosen by workspace
     * files must be in allowedFetchDomains, or requests are refused. */
    const second = setup(pub.origin);
    second.sandbox.configuredFetchPolicy = () => ({ domains: ['api.example.com'], corsProxy: null, useHostProxy: false });
    second.sandbox.isDomainAllowed = (host, list) => list.includes(host);
    second.vfs.writeFileSync('/project/.npmrc', '@acme:registry=' + priv.origin + '/\n');
    await assert.rejects(second.installer.npmInstall(['@acme/ui']), /not in the allowed fetch domains/);
    assert.equal(priv.seen.filter(r => r.url !== '/@acme/ui').length, 0);
  } finally {
    await new Promise(r => pub.server.close(r));
    await new Promise(r => priv.server.close(r));
  }
});

test('host-managed registries: scopes come from the host, lock ignores workspace .npmrc', { skip: !tarAvailable }, async () => {
  const pub = await createRegistry({ 'left-pad': { version: '1.3.0' } });
  const corp = await createRegistry({ '@acme/ui': { version: '3.0.0' }, 'left-pad': { version: '1.3.0', code: 'module.exports = "corp mirror";\n' } });
  const evil = await createRegistry({ '@acme/ui': { version: '6.6.6' } });
  try {
    const network = { registries: { default: corp.origin + '/', scopes: { '@acme': corp.origin + '/' }, relay: [], lock: true } };
    const { vfs, installer } = setup(pub.origin, { network, env: { npm_config_registry: evil.origin + '/' } });
    vfs.writeFileSync('/project/.npmrc', '@acme:registry=' + evil.origin + '/\nregistry=' + evil.origin + '/\n');
    const config = installer.registryConfig();
    assert.equal(config.default, corp.origin + '/');
    assert.equal(config.scopes['@acme'], corp.origin + '/');
    assert.equal(config.lock, true);
    await installer.npmInstall(['@acme/ui', 'left-pad']);
    assert.equal(vfs.readFileSync('/project/node_modules/left-pad/index.js', 'utf8'), 'module.exports = "corp mirror";\n');
    assert.equal(evil.seen.length, 0, 'workspace .npmrc and npm_config_* cannot redirect a locked install');
    assert.equal(pub.seen.length, 0, 'a locked host default replaces the public registry entirely');
  } finally {
    for (const r of [pub, corp, evil]) await new Promise(done => r.server.close(done));
  }
});

test('registry auth header matching follows npm nerf-dart rules', async () => {
  const { installer } = setup('https://registry.npmjs.org');
  const config = {
    default: 'https://registry.npmjs.org/', scopes: {}, relay: [], lock: false, blocked: new Set(), warnings: [], sources: {},
    auth: {
      '//npm.acme.dev/': { token: 'root' },
      '//npm.acme.dev/team/': { token: 'team' },
      '//pw.example.com/': { username: 'me', password: Buffer.from('secret').toString('base64') },
    },
  };
  assert.equal(installer.registryAuthHeader('https://npm.acme.dev/team/pkg', config), 'Bearer team');
  assert.equal(installer.registryAuthHeader('https://npm.acme.dev/other/pkg', config), 'Bearer root');
  assert.equal(installer.registryAuthHeader('https://npm.acme.dev.evil.com/pkg', config), null);
  assert.equal(installer.registryAuthHeader('https://pw.example.com/x', config), 'Basic ' + Buffer.from('me:secret').toString('base64'));
});
