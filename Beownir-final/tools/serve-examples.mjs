#!/usr/bin/env node
// Only serves the example and built SDK; never exposes repository metadata.
import http from 'node:http';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = fileURLToPath(new URL('../', import.meta.url));
const routes = new Map([
  ['/', ['examples/index.html', 'text/html; charset=utf-8']],
  ['/examples/', ['examples/index.html', 'text/html; charset=utf-8']],
  ['/beownir-final/examples/', ['examples/index.html', 'text/html; charset=utf-8']],
  ['/beownir-final/o/embed/beownir-kernel.js', ['o/embed/beownir-kernel.js', 'text/javascript; charset=utf-8']],
  ['/examples/index.html', ['examples/index.html', 'text/html; charset=utf-8']],
  ['/o/embed/beownir-kernel.js', ['o/embed/beownir-kernel.js', 'text/javascript; charset=utf-8']],
]);
export function createExampleServer() {
  return http.createServer((req, res) => {
    let pathname;
    try { pathname = new URL(req.url, 'http://example.invalid').pathname; }
    catch { res.writeHead(400); res.end('Invalid URL'); return; }
    const route = routes.get(pathname);
    const headers = { 'cache-control': 'no-store', 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp', 'x-content-type-options': 'nosniff' };
    if (!route || !['GET', 'HEAD'].includes(req.method)) { res.writeHead(404, headers); res.end('Not found'); return; }
    const data = fs.readFileSync(path.join(root, route[0]));
    res.writeHead(200, { ...headers, 'content-type': route[1] }); res.end(req.method === 'HEAD' ? undefined : data);
  });
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || process.argv[2] || 8090);
  createExampleServer().listen(port, '0.0.0.0', () => console.log('Runtime SDK example on port ' + port + ' /examples/index.html'));
}
