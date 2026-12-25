import assert from 'node:assert';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { S3Client, PutObjectCommand, GetObjectCommand, ListObjectsV2Command, GetObjectCommand as G } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand, GetCommand } from '@aws-sdk/lib-dynamodb';
import { SQSClient, SendMessageCommand } from '@aws-sdk/client-sqs';
const { startMock, json } = createRequire(import.meta.url)('../_shared/mock.cjs');
const objects = new Map(); const seen = [];
const mock = await startMock((req, res, body) => {
  seen.push({ method: req.method, url: req.url, auth: req.headers.authorization || '', target: req.headers['x-amz-target'] || '' });
  const url = new URL(req.url, 'http://x');
  if (req.headers['x-amz-target']?.startsWith('DynamoDB_20120810.')) {
    const op = req.headers['x-amz-target'].split('.')[1]; const input = JSON.parse(body);
    if (op === 'PutItem') { objects.set('ddb:' + input.Item.pk.S, input.Item); return json(res, 200, {}, { 'content-type': 'application/x-amz-json-1.0' }); }
    if (op === 'GetItem') return json(res, 200, { Item: objects.get('ddb:' + input.Key.pk.S) }, { 'content-type': 'application/x-amz-json-1.0' });
  }
  // The SQS client verifies the MD5 of the body the service reports.
  if (req.headers['x-amz-target'] === 'AmazonSQS.SendMessage') return json(res, 200, { MessageId: 'm-1', MD5OfMessageBody: createHash('md5').update(JSON.parse(body).MessageBody).digest('hex') }, { 'content-type': 'application/x-amz-json-1.0' });
  const [, bucket, ...rest] = url.pathname.split('/'); const key = decodeURIComponent(rest.join('/'));
  if (req.method === 'PUT') { objects.set(bucket + '/' + key, { body, type: req.headers['content-type'] }); res.writeHead(200, { etag: '"abc"' }); return res.end(); }
  if (req.method === 'GET' && url.searchParams.get('list-type') === '2') {
    const keys = [...objects.keys()].filter(k => k.startsWith(bucket + '/')).map(k => k.slice(bucket.length + 1));
    res.writeHead(200, { 'content-type': 'application/xml' });
    return res.end(`<?xml version="1.0" encoding="UTF-8"?><ListBucketResult><Name>${bucket}</Name><KeyCount>${keys.length}</KeyCount><IsTruncated>false</IsTruncated>${keys.map(k => `<Contents><Key>${k}</Key><Size>1</Size></Contents>`).join('')}</ListBucketResult>`);
  }
  if (req.method === 'GET') { const o = objects.get(bucket + '/' + key); if (!o) { res.writeHead(404, { 'content-type': 'application/xml' }); return res.end('<Error><Code>NoSuchKey</Code><Message>missing</Message></Error>'); } res.writeHead(200, { 'content-type': o.type, 'content-length': Buffer.byteLength(o.body) }); return res.end(o.body); }
  res.writeHead(400); res.end();
});
const common = { endpoint: mock.url, region: 'us-east-1', credentials: { accessKeyId: 'AKIDEXAMPLE', secretAccessKey: 'secret' } };
const s3 = new S3Client({ ...common, forcePathStyle: true });
await s3.send(new PutObjectCommand({ Bucket: 'docs', Key: 'reports/q1 final.json', Body: JSON.stringify({ revenue: 42 }), ContentType: 'application/json' }));
const got = await s3.send(new GetObjectCommand({ Bucket: 'docs', Key: 'reports/q1 final.json' }));
assert.deepEqual(JSON.parse(await got.Body.transformToString()), { revenue: 42 });
const listed = await s3.send(new ListObjectsV2Command({ Bucket: 'docs' }));
assert.deepEqual(listed.Contents.map(c => c.Key), ['reports/q1 final.json']);
await assert.rejects(s3.send(new G({ Bucket: 'docs', Key: 'missing' })), e => e.name === 'NoSuchKey');
assert.match(seen[0].auth, /^AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE\/\d{8}\/us-east-1\/s3\/aws4_request, SignedHeaders=[^,]+, Signature=[0-9a-f]{64}$/);
const signed = await getSignedUrl(s3, new GetObjectCommand({ Bucket: 'docs', Key: 'reports/q1 final.json' }), { expiresIn: 300 });
assert.match(signed, /X-Amz-Signature=[0-9a-f]{64}/);
assert.deepEqual(await (await fetch(signed)).json(), { revenue: 42 });
const ddb = DynamoDBDocumentClient.from(new DynamoDBClient(common));
await ddb.send(new PutCommand({ TableName: 't', Item: { pk: 'u1', tags: new Set(['a']), n: 5 } }));
const item = await ddb.send(new GetCommand({ TableName: 't', Key: { pk: 'u1' } }));
assert.equal(item.Item.n, 5); assert.ok(item.Item.tags.has('a'));
const sqs = new SQSClient(common);
assert.equal((await sqs.send(new SendMessageCommand({ QueueUrl: mock.url + '/123/q', MessageBody: 'hi' }))).MessageId, 'm-1');
await mock.close();
console.log('PASS aws');
