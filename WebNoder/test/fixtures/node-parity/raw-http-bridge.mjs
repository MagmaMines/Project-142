import http from 'node:http'; import net from 'node:net';
const srv = http.createServer((q, r) => { let b = ''; q.on('data', d => b += d); q.on('end', () => { r.setHeader('x-n', 1); r.end(JSON.stringify({ m: q.method, u: q.url, b, te: q.headers['transfer-encoding'] || null })); }); });
await new Promise(r => srv.listen(0, r));
const s = net.connect(srv.address().port, '127.0.0.1');
let got = '';
s.on('data', d => { got += d; });
s.on('connect', () => {
  s.write('GET /a HTTP/1.1\r\nHost: x\r\n\r\n');
  s.write('POST /b HTTP/1.1\r\nHost: x\r\nTransfer-Encoding: chunked\r\n\r\n3\r\nabc\r\n2\r\nde\r\n0\r\n\r\n');
  s.write('PUT /c HTTP/1.1\r\nHost: x\r\nContent-Length: 2\r\nConnection: close\r\n\r\nzz');
});
setTimeout(() => { console.log('T', got.replace(/Date: .*\r\n/g, '').replace(/\r\n/g, '|')); }, 500);
s.on('close', () => { console.log(got.replace(/Date: .*\r\n/g, '').replace(/\r\n/g, '|')); srv.close(); });
