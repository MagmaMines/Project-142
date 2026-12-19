const assert = require('assert');
const http = require('http');
const zlib = require('zlib');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const compression = require('compression');
const cookieParser = require('cookie-parser');
const { rateLimit } = require('express-rate-limit');
const multer = require('multer');
const app = express();
app.use(helmet()); app.use(cors({ origin: 'https://app.example' })); app.use(compression({ threshold: 0 })); app.use(cookieParser('s3cret'));
app.use(rateLimit({ windowMs: 60000, limit: 2, standardHeaders: 'draft-7', legacyHeaders: false }));
const upload = multer({ storage: multer.memoryStorage() });
app.get('/big', (req, res) => res.json({ cookie: req.cookies.a, data: 'x'.repeat(5000) }));
app.post('/upload', upload.single('file'), (req, res) => res.json({ name: req.file.originalname, size: req.file.size, text: req.file.buffer.toString(), field: req.body.title }));
function request(port, options, body) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, ...options }, res => {
      const chunks = []; res.on('data', c => chunks.push(c)); res.on('end', () => resolve({ res, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject); if (body) req.write(body); req.end();
  });
}
const server = app.listen(0, async () => {
  try {
    const port = server.address().port;
    const big = await request(port, { path: '/big', headers: { 'accept-encoding': 'gzip', origin: 'https://app.example', cookie: 'a=1' } });
    assert.equal(big.res.headers['content-encoding'], 'gzip');
    assert.equal(big.res.headers['access-control-allow-origin'], 'https://app.example');
    assert.ok(big.res.headers['content-security-policy'], 'helmet CSP header');
    assert.equal(big.res.headers['x-content-type-options'], 'nosniff');
    assert.match(String(big.res.headers['ratelimit-policy'] || big.res.headers['ratelimit']), /2/);
    const parsed = JSON.parse(zlib.gunzipSync(big.body));
    assert.equal(parsed.cookie, '1'); assert.equal(parsed.data.length, 5000);
    const boundary = '----webnoder' + Date.now();
    const multipart = Buffer.from([
      '--' + boundary, 'Content-Disposition: form-data; name="title"', '', 'Report',
      '--' + boundary, 'Content-Disposition: form-data; name="file"; filename="a.txt"', 'Content-Type: text/plain', '', 'hello upload',
      '--' + boundary + '--', '',
    ].join('\r\n'));
    const up = await request(port, { method: 'POST', path: '/upload', headers: { 'content-type': 'multipart/form-data; boundary=' + boundary, 'content-length': multipart.length } }, multipart);
    assert.deepEqual(JSON.parse(up.body), { name: 'a.txt', size: 12, text: 'hello upload', field: 'Report' });
    const limited = await request(port, { path: '/big' });
    assert.equal(limited.res.statusCode, 429);
    server.close(() => console.log('PASS express-stack'));
  } catch (e) { console.error(e); process.exit(1); }
});
