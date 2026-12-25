import http2 from 'node:http2'; import net from 'node:net';
const srv = http2.createServer();
srv.on('stream', (stream, headers) => {
  console.log('srv stream', headers[':path'], headers['content-type'], headers.te);
  const chunks = []; stream.on('data', d => chunks.push(d));
  stream.on('end', () => {
    console.log('srv body', Buffer.concat(chunks).length);
    stream.respond({ ':status': 200, 'content-type': 'application/grpc' }, { waitForTrailers: true });
    stream.on('wantTrailers', () => { console.log('srv wantTrailers'); stream.sendTrailers({ 'grpc-status': '0', 'grpc-message': 'OK' }); });
    stream.write(Buffer.from([0, 0, 0, 0, 2, 10, 0])); stream.end();
  });
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const port = srv.address().port;
const sock = net.connect(port, '127.0.0.1', () => {
  const session = http2.connect(`http://127.0.0.1:${port}`, { createConnection: () => sock });
  session.on('connect', () => console.log('session connect'));
  session.on('error', e => console.log('session error', e.message));
  const req = session.request({ ':method': 'POST', ':path': '/demo.Greeter/Hello', 'content-type': 'application/grpc', te: 'trailers' });
  req.on('response', h => console.log('cli response', h[':status'], h['content-type']));
  req.on('data', d => console.log('cli data', d.length));
  req.on('trailers', t => console.log('cli trailers', t['grpc-status']));
  req.on('end', () => console.log('cli end'));
  req.on('close', () => { console.log('cli close', req.rstCode); session.close(); srv.close(); });
  req.write(Buffer.from([0, 0, 0, 0, 3, 10, 1, 120])); req.end();
});
setTimeout(() => console.log("T"), 400);
