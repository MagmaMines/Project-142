import http from 'node:http';
const srv = http.createServer((req, res) => {
  if (req.url === '/1') { res.writeHead(200); res.end('x'); }
  else if (req.url === '/2') { res.writeHead(200, { a: 'b' }); res.end('x'); }
  else if (req.url === '/3') { res.statusCode = 201; res.end('x'); }
  else if (req.url === '/4') { res.flushHeaders(); res.end('x'); }
});
await new Promise(r => srv.listen(0, r));
const get = path => new Promise(r => http.get({ port: srv.address().port, path }, res => { res.resume(); res.on('end', () => r(res)); }));
for (const p of ['/1', '/2', '/3', '/4']) { const res = await get(p); console.log(p, res.headers['content-length'], res.headers['transfer-encoding']); }
srv.close();
