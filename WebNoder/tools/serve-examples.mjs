#!/usr/bin/env node
// Only serves the example and built SDK; never exposes repository metadata.
import http from 'node:http';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { integrationDocs, browserEvidenceFiles, exampleFiles } from './sdk-files.mjs';
const root = fileURLToPath(new URL('../', import.meta.url));
const routes = new Map([
  ['/', ['examples/index.html', 'text/html; charset=utf-8']],
  ['/examples/', ['examples/index.html', 'text/html; charset=utf-8']],
  ['/webnoder/examples/', ['examples/index.html', 'text/html; charset=utf-8']],
  ['/webnoder/o/embed/webnoder-kernel.js', ['o/embed/webnoder-kernel.js', 'text/javascript; charset=utf-8']],
  ['/examples/index.html', ['examples/index.html', 'text/html; charset=utf-8']],
  ['/o/embed/webnoder-kernel.js', ['o/embed/webnoder-kernel.js', 'text/javascript; charset=utf-8']],
]);
const exampleType = file => file.endsWith('.html') ? 'text/html; charset=utf-8' : file.endsWith('.mjs') ? 'text/javascript; charset=utf-8' : file.endsWith('.css') ? 'text/css; charset=utf-8' : 'text/plain; charset=utf-8';
for (const prefix of ['', '/webnoder', '/WebNoder']) {
  for (const file of exampleFiles) routes.set(prefix + '/' + file, [file, exampleType(file)]);
  for (const name of ['kernel.mjs', 'webnoder-kernel.js']) routes.set(prefix + '/o/embed/' + name, ['o/embed/' + name, 'text/javascript; charset=utf-8']);
  for (const name of [...integrationDocs, ...browserEvidenceFiles]) routes.set(prefix + '/docs/' + name, [name, name.endsWith('.json') ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8']);
}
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
  createExampleServer().listen(port, '0.0.0.0', () => console.log('Runtime SDK examples on port ' + port + ' /examples/gallery.html'));
}
