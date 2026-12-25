import http from 'node:http';
const srv = http.createServer((q, r) => { r.writeHead(200); r.end('{"a":1}'); });
await new Promise(r => srv.listen(0, r));
http.get(`http://127.0.0.1:${srv.address().port}/`, res => {
  const oe = res.emit; res.emit = function (n, ...a) { if (n !== 'newListener') console.log('res emit', n, 'len', this.readableLength, 'ended', this.readableEnded); return oe.call(this, n, ...a); };
  res.on('end', () => console.log('END handler'));
  res.on('readable', () => console.log('readable handler'));
  setTimeout(() => { console.log('reading', String(res.read())); console.log('again', res.read()); }, 20);
  setTimeout(() => srv.close(), 60);
});
