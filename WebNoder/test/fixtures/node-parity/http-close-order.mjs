import http from 'node:http';
const srv = http.createServer((q, r) => { r.end('ok'); });
await new Promise(r => srv.listen(0, r));
const req = http.get(`http://127.0.0.1:${srv.address().port}/`, res => {
  res.on('data', () => console.log('res data'));
  res.on('end', () => console.log('res end', res.destroyed));
  res.on('close', () => console.log('res close', res.destroyed, res.complete));
});
req.on('finish', () => console.log('req finish'));
req.on('close', () => { console.log('req close', req.destroyed); srv.close(); });
