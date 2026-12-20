import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createServer } from '../tools/serve-static.mjs';
import { shouldExcludePath, createAssetHandler } from '../o/embed/shared.mjs';
import { withWebNoder } from '../o/embed/next.mjs';
import { build } from '../tools/build-embed.mjs';

const api = new Function(build() + '\n;return WebNoderKernel;')();
function kernel(t) {
  const k = api.create({ loading: false, autostart: false, previewOrigin: 'https://p{port}.example.test' });
  k._state = 'ready'; k._ready.resolve(k);
  const messages = [];
  k._channel = { postMessage(msg) { messages.push(msg); }, close() {} };
  t.after(() => k.destroy());
  return { k, messages };
}

test('static server survives malformed paths, confines symlinks, and safely redirects directories', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'webnoder-audit-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const site = path.join(dir, 'public'); fs.mkdirSync(site);
  fs.writeFileSync(path.join(site, 'index.html'), 'healthy');
  fs.writeFileSync(path.join(dir, 'secret.txt'), 'secret');
  fs.symlinkSync(path.join(dir, 'secret.txt'), path.join(site, 'escape'));
  fs.mkdirSync(path.join(site, 'hash#dir'));
  fs.writeFileSync(path.join(site, 'hash#dir/index.html'), 'nested');
  const server = createServer({ site });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const request = (url, method = 'GET') => new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: server.address().port, path: url, method }, res => {
      let body = ''; res.on('data', chunk => body += chunk); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    }); req.on('error', reject); req.end();
  });
  for (const url of ['/%', '/%E0%A4%A', '/%00', '/%5csecret']) assert.equal((await request(url)).status, 400, url);
  assert.equal((await request('/escape')).status, 404);
  assert.equal((await request('/', 'POST')).status, 405);
  const redirect = await request('/hash%23dir?q=1');
  assert.equal(redirect.status, 302); assert.equal(redirect.headers.location, '/hash%23dir/?q=1');
  assert.equal((await request('/hash%23dir/')).body, 'nested');
  assert.equal((await request('/')).body, 'healthy');
  assert.equal((await request('/', 'HEAD')).body, '');
});

test('adapters preserve regex state, refresh replaced assets, and retain Next header receiver', async t => {
  const regex = /^\/api/g; regex.lastIndex = 2;
  assert.equal(shouldExcludePath('/api/a', regex), true);
  assert.equal(shouldExcludePath('/api/a', regex), true); assert.equal(regex.lastIndex, 2);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'webnoder-assets-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'kernel.js'); fs.writeFileSync(file, 'old');
  const handler = createAssetHandler({ kernelPath: file });
  assert.equal(handler.readAssetBytes(file).toString(), 'old');
  fs.writeFileSync(file, 'new-version'); assert.equal(handler.readAssetBytes(file).toString(), 'new-version');
  const config = { marker: 'yes', async headers() { assert.equal(this, config); return [{ source: '/test', headers: [{ key: 'X-Test', value: this.marker }] }]; } };
  assert.equal((await withWebNoder(config).headers())[0].headers[0].value, 'yes');
});

test('preview URLs reject origin escape paths and invalid ports', t => {
  const { k } = kernel(t);
  for (const input of ['//evil.test', '\\evil.test', '/\\evil.test', 'https://evil.test', '/\n/evil.test']) assert.throws(() => k.resolvePreviewUrl(3000, input), { code: 'ERR_PREVIEW_PATH' });
  for (const port of [0, -1, 65536, 1.5, NaN]) assert.throws(() => k.resolvePreviewUrl(port), { code: 'ERR_INVALID_PORT' });
  assert.equal(k.resolvePreviewUrl(3000, 'hello?q=1'), 'https://p3000.example.test/hello?q=1');
});

test('HTTP deadlines, aborts, body limits, and errors clear pending requests without stopping kernel', async t => {
  const { k, messages } = kernel(t);
  await assert.rejects(k.http('http://localhost:3000/hang', { timeoutMs: 15 }), { code: 'ETIMEDOUT' });
  assert.equal(k._pendingHttp.size, 0); assert.equal(messages.at(-1).type, 'http-cancel');
  const abort = new AbortController();
  const pending = k.http('/hang', { signal: abort.signal });
  await new Promise(resolve => setTimeout(resolve, 5)); abort.abort();
  await assert.rejects(pending, { code: 'ABORT_ERR' }); assert.equal(k._pendingHttp.size, 0);
  assert.equal(k.state, 'ready');
  const before = messages.length;
  await assert.rejects(k.http('/huge', { method: 'POST', body: new Uint8Array(1024 * 1024 + 1) }), { code: 'EFBIG' });
  await assert.rejects(k.http('https://evil.test/'), { code: 'ERR_HTTP_ORIGIN' });
  await assert.rejects(k.http('/no', { timeoutMs: Infinity }), TypeError);
  assert.equal(messages.length, before);
  k._channel.postMessage = msg => { messages.push(msg); if (msg.type === 'http') queueMicrotask(() => k._receive({ type: 'httpres', id: msg.id, status: 200, body: new TextEncoder().encode('ok'), headers: {} })); };
  assert.equal((await k.http('/ok')).body, 'ok');
  k._channel.postMessage = msg => { if (msg.type === 'http') queueMicrotask(() => k._receive({ type: 'httpres', id: msg.id, error: { code: 'EPIPE', message: 'closed' } })); };
  await assert.rejects(k.http('/broken'), { code: 'EPIPE' }); assert.equal(k._pendingHttp.size, 0);
});

test('HTTP abort covers boot and body reads; waitForServer respects its total deadline', async t => {
  const { k } = kernel(t);
  const a = new AbortController(); a.abort();
  await assert.rejects(k.http('/abort', { signal: a.signal }), { code: 'ABORT_ERR' });
  k._ports.add(3000);
  const start = Date.now();
  await assert.rejects(k.waitForServer(3000, { timeoutMs: 30, intervalMs: 5 }), { code: 'ETIMEDOUT' });
  assert.ok(Date.now() - start < 1000); assert.equal(k._pendingHttp.size, 0);
  let cancelled = false;
  const stream = new ReadableStream({ pull() { return new Promise(() => {}); }, cancel() { cancelled = true; } });
  await assert.rejects(k.http('/stream', { method: 'POST', body: stream, timeoutMs: 15 }), { code: 'ETIMEDOUT' });
  assert.equal(cancelled, true);
  k._ready = k._deferred();
  await assert.rejects(k.http('/boot', { timeoutMs: 15 }), { code: 'ETIMEDOUT' });
});
