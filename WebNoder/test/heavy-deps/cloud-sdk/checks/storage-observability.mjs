import assert from 'node:assert';
import { createRequire } from 'node:module';
import { BlobServiceClient, StorageSharedKeyCredential } from '@azure/storage-blob';
import { Storage } from '@google-cloud/storage';
import { OAuth2Client } from 'google-auth-library';
import * as Sentry from '@sentry/node';
import { trace, context, SpanStatusCode } from '@opentelemetry/api';
import { BasicTracerProvider, InMemorySpanExporter, SimpleSpanProcessor } from '@opentelemetry/sdk-trace-base';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import * as jose from 'jose';
const { startMock, json } = createRequire(import.meta.url)('../_shared/mock.cjs');
const blobs = new Map(); const reqs = [];
const mock = await startMock((req, res, body) => {
  reqs.push(req.method + ' ' + req.url.split('?')[0]);
  const url = new URL(req.url, 'http://x');
  if (url.pathname.startsWith('/devaccount/')) {
    if (req.method === 'PUT' && url.searchParams.get('restype') === 'container') { res.writeHead(201); return res.end(); }
    if (req.method === 'PUT') { blobs.set(url.pathname, body); res.writeHead(201, { etag: '"e"', 'last-modified': new Date().toUTCString(), 'content-md5': '' }); return res.end(); }
    if (req.method === 'HEAD') { const b = blobs.get(url.pathname) || ''; res.writeHead(200, { 'content-length': Buffer.byteLength(b), 'content-type': 'text/plain', 'x-ms-blob-type': 'BlockBlob', etag: '"e"' }); return res.end(); }
    if (req.method === 'GET') { const b = blobs.get(url.pathname); res.writeHead(200, { 'content-length': Buffer.byteLength(b), 'content-type': 'text/plain', 'x-ms-blob-type': 'BlockBlob', etag: '"e"' }); return res.end(b); }
  }
  if (url.pathname.includes('/storage/v1/')) assert.equal(req.headers.authorization, 'Bearer ya29.test-token');
  if (url.pathname.startsWith('/upload/storage/v1/b/bkt/o')) {
    // uploadType=multipart: a JSON metadata part, then the media part.
    const boundary = /boundary=("?)([^";]+)\1/.exec(req.headers['content-type'])?.[2];
    const parts = boundary ? body.split('--' + boundary).slice(1, -1).map(p => p.replace(/^\r\n/, '').replace(/\r\n$/, '')) : [body];
    const media = parts[parts.length - 1].split('\r\n\r\n').slice(boundary ? 1 : 0).join('\r\n\r\n');
    const meta = boundary ? JSON.parse(parts[0].split('\r\n\r\n')[1] || '{}') : {};
    const name = url.searchParams.get('name') || meta.name; blobs.set('gcs:' + name, media); body = media; return json(res, 200, { name, bucket: 'bkt', size: String(body.length) }); }
  if (url.pathname.startsWith('/storage/v1/b/bkt/o/')) { const name = decodeURIComponent(url.pathname.split('/o/')[1]); if (url.searchParams.get('alt') === 'media') { res.writeHead(200); return res.end(blobs.get('gcs:' + name)); } return json(res, 200, { name, bucket: 'bkt', size: String((blobs.get('gcs:' + name) || '').length) }); }
  if (url.pathname.startsWith('/api/1/envelope/')) { blobs.set('sentry', body); return json(res, 200, { id: 'x' }); }
  console.error('unmocked request', req.method, req.url);
  json(res, 404, { error: req.url });
});
// Azure Blob: shared-key signed requests against a local endpoint.
const cred = new StorageSharedKeyCredential('devaccount', Buffer.from('k'.repeat(32)).toString('base64'));
const service = new BlobServiceClient(mock.url + '/devaccount', cred);
const container = service.getContainerClient('files');
await container.create();
const blob = container.getBlockBlobClient('hello.txt');
await blob.upload('hi azure', 8);
assert.equal((await blob.downloadToBuffer()).toString(), 'hi azure');
// Google Cloud Storage with an API endpoint override (no credentials needed for the mock).
const authClient = new OAuth2Client();
authClient.setCredentials({ access_token: 'ya29.test-token', expiry_date: Date.now() + 3600e3 });
const gcs = new Storage({ apiEndpoint: mock.url, projectId: 'p', authClient, useAuthWithCustomEndpoint: true });
const file = gcs.bucket('bkt').file('notes/a.txt');
await file.save('gcs body', { resumable: false, validation: false });
const [contents] = await file.download({ validation: false });
assert.equal(contents.toString(), 'gcs body');
// Sentry: an exception is captured and delivered to the DSN's envelope endpoint.
Sentry.init({ dsn: `http://public@127.0.0.1:${mock.port}/1`, defaultIntegrations: false, tracesSampleRate: 0 });
Sentry.captureException(new Error('kaboom'));
assert.equal(await Sentry.flush(5000), true);
assert.match(blobs.get('sentry'), /kaboom/);
// OpenTelemetry tracing with nested spans and context propagation.
const exporter = new InMemorySpanExporter();
const provider = new BasicTracerProvider({ spanProcessors: [new SimpleSpanProcessor(exporter)] });
// Parent/child links across awaits ride on AsyncLocalStorage.
context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
trace.setGlobalTracerProvider(provider);
const tracer = trace.getTracer('heavy');
await tracer.startActiveSpan('parent', async parent => {
  await tracer.startActiveSpan('child', async child => { child.setAttribute('k', 1); child.setStatus({ code: SpanStatusCode.OK }); child.end(); });
  parent.end();
});
const spans = exporter.getFinishedSpans();
assert.deepEqual(spans.map(s => s.name), ['child', 'parent']);
assert.equal(spans[0].parentSpanContext?.spanId ?? spans[0].parentSpanId, spans[1].spanContext().spanId);
// jose: JWT sign/verify with ES256 and an encrypted JWE.
const { publicKey, privateKey } = await jose.generateKeyPair('ES256');
const jwt = await new jose.SignJWT({ role: 'admin' }).setProtectedHeader({ alg: 'ES256' }).setIssuer('me').setExpirationTime('2h').sign(privateKey);
assert.equal((await jose.jwtVerify(jwt, publicKey, { issuer: 'me' })).payload.role, 'admin');
const secret = new TextEncoder().encode('0123456789abcdef0123456789abcdef');
const jwe = await new jose.EncryptJWT({ s: 1 }).setProtectedHeader({ alg: 'dir', enc: 'A256GCM' }).encrypt(secret);
assert.equal((await jose.jwtDecrypt(jwe, secret)).payload.s, 1);
await mock.close();
console.log('PASS storage-observability');
