import test from 'node:test';
import assert from 'node:assert/strict';
import { loadRuntime } from './helpers/runtime.mjs';

/* npm config / login / logout / whoami / --registry in the virtual shell.
 * Secrets go to ~/.npmrc (never /project unless asked) and are never printed. */

const rt = loadRuntime({ keep: true });
const run = line => rt.run(line);
const read = path => { const entry = rt.getFS()[path]; return entry && !entry.d ? String(entry.c) : null; };
const SECRET = 'npm_TOP_SECRET_123';

test('npm config set/get/list/delete manage ~/.npmrc and redact secrets', async () => {
  rt.restore();
  rt.evaluate("processObj.env.HOME = '/home/dev';");
  let r = await run('npm config set @acme:registry https://npm.acme.dev/private');
  assert.equal(r.code, 0, r.stderr);
  r = await run('npm config set //npm.acme.dev/private/:_authToken ' + SECRET);
  assert.equal(r.code, 0, r.stderr);
  assert.match(read('/home/dev/.npmrc'), /^@acme:registry=https:\/\/npm\.acme\.dev\/private\n\/\/npm\.acme\.dev\/private\/:_authToken=npm_TOP_SECRET_123\n$/);
  assert.equal(read('/project/.npmrc'), null, 'credentials stay out of the project by default');

  r = await run('npm config get @acme:registry');
  assert.equal(r.stdout, 'https://npm.acme.dev/private/\n');
  r = await run('npm config get //npm.acme.dev/private/:_authToken');
  assert.equal(r.stdout, '(protected)\n');
  r = await run('npm config list');
  assert.equal(r.code, 0);
  assert.ok(r.stdout.includes('@acme:registry = https://npm.acme.dev/private/'), r.stdout);
  assert.ok(r.stdout.includes('//npm.acme.dev/private/:_authToken = (protected)'), r.stdout);
  assert.ok(!r.stdout.includes(SECRET), 'secrets are never printed');
  r = await run('npm config get registry');
  assert.equal(r.stdout, 'https://registry.npmjs.org/\n');

  await assert.rejects(run('npm config set registry http://insecure.example.com/'), /must use https/, 'plain-http registries are refused');
  r = await run('npm config set registry https://mirror.example.com/npm/ --location=project');
  assert.equal(r.code, 0, r.stderr);
  assert.equal(read('/project/.npmrc'), 'registry=https://mirror.example.com/npm/\n');
  r = await run('npm config get registry');
  assert.equal(r.stdout, 'https://mirror.example.com/npm/\n', 'project .npmrc overrides the user file');
  r = await run('npm config delete registry --location=project');
  assert.equal(r.code, 0);
  r = await run('npm config get registry');
  assert.equal(r.stdout, 'https://registry.npmjs.org/\n');
});

test('npm login stores a token for a scope, npm logout removes it; interactive login explains the alternative', async () => {
  rt.restore();
  rt.evaluate("processObj.env.HOME = '/home/dev';");
  await assert.rejects(run('npm login --registry=https://npm.acme.dev/'), error => /--auth-token=<token>/.test(error.message) && /npm config set \/\/npm\.acme\.dev\/:_authToken '\$\{NPM_TOKEN\}'/.test(error.message));

  let r = await run('npm login --registry=https://npm.acme.dev/ --scope=@acme --auth-token=' + SECRET);
  assert.equal(r.code, 0, r.stderr);
  assert.ok(!r.stdout.includes(SECRET));
  assert.equal(read('/home/dev/.npmrc'), '//npm.acme.dev/:_authToken=' + SECRET + '\n@acme:registry=https://npm.acme.dev/\n');

  r = await run('npm logout --scope=@acme');
  assert.equal(r.code, 0, r.stderr);
  assert.equal(read('/home/dev/.npmrc'), '@acme:registry=https://npm.acme.dev/\n');
  await assert.rejects(run('npm logout --scope=@acme'), /Not logged in/, 'logging out twice reports it');
});

test('a host lock disables workspace registry overrides', async () => {
  rt.restore();
  rt.evaluate("setNetworkConfig({ registries: { default: 'https://npm.corp.example/', scopes: {}, relay: ['https://npm.corp.example/'], lock: true } });");
  try {
    let r = await run('npm config get registry');
    assert.equal(r.stdout, 'https://npm.corp.example/\n');
    await assert.rejects(run('npm install left-pad --registry=https://evil.example.com/'), /--registry is disabled/);
    await assert.rejects(run('npm login --auth-token=x'), /managed by the host/);
    r = await run('npm config list');
    assert.match(r.stdout, /registries are locked by the host/);
  } finally {
    rt.evaluate('setNetworkConfig({ registries: null });');
  }
});

test('npm whoami and ping report registry reachability', async () => {
  rt.restore();
  /* A registry chosen inside the workspace gets no more reach than workspace code. */
  await assert.rejects(run('npm ping --registry=https://npm.acme.dev/'), /not in the allowed fetch domains/);
  rt.evaluate("setNetworkConfig({ allowedFetchDomains: ['npm.acme.dev'] });");
  try {
    await assert.rejects(run('npm ping --registry=https://npm.acme.dev/'), /Could not reach the registry npm\.acme\.dev/, 'allowed, but the offline test runtime cannot reach it');
    await assert.rejects(run('npm whoami --registry=https://npm.acme.dev/'), /Could not reach the registry/);
  } finally { rt.evaluate('setNetworkConfig({ allowedFetchDomains: [] });'); }
  assert.match((await run('npm help')).stdout, /npm config get\|set\|delete\|list/);
});
