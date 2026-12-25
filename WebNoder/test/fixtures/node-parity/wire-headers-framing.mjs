import http from 'node:http';
const srv = http.createServer((req, res) => {
  if (req.url === '/a') { res.setHeader('Content-Type', 'text/plain'); res.end('hello'); }
  else if (req.url === '/b') { res.write('x'); res.end('y'); }
  else if (req.url === '/c') { res.writeHead(204); res.end(); }
  else { res.writeHead(200, { 'X-Up': 'Y' }); res.end(); }
});
await new Promise(r => srv.listen(0, r));
const get = (path, opts = {}) => new Promise(r => http.get({ port: srv.address().port, path, ...opts }, res => { res.resume(); res.on('end', () => r(res)); }));
for (const p of ['/a', '/b', '/c', '/d']) { const res = await get(p); console.log(p, JSON.stringify(res.rawHeaders.filter((_, i) => i % 2 === 0)), res.headers['content-length'], res.headers['transfer-encoding'], res.headers.connection); }
const res = await get('/a', { headers: { Connection: 'close' } }); console.log('close', JSON.stringify(res.rawHeaders.filter((_, i) => i % 2 === 0)), res.headers.connection);
srv.close();
