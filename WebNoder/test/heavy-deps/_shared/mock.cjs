'use strict';
/* A tiny HTTP server for SDK checks: the SDK under test talks to it over the
 * runtime's virtual network exactly as it would talk to the real service. */
const http = require('http');

function startMock(handler) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = Buffer.concat(chunks).toString('utf8');
      try { await handler(req, res, body); } catch (error) { res.statusCode = 500; res.end(String(error && error.stack || error)); }
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      resolve({ port, url: 'http://127.0.0.1:' + port, close: () => new Promise(done => server.close(() => done())) });
    });
  });
}

function json(res, status, value, headers = {}) {
  res.writeHead(status, { 'content-type': 'application/json', ...headers });
  res.end(JSON.stringify(value));
}

module.exports = { startMock, json };
