// NTF-196: an error thrown or rejected by an HTTP request handler goes to the
// program's 'uncaughtException' / 'unhandledRejection' listeners as in Node;
// the client never sees the error text, and an unanswered request is reset.
const http = require('http');
const log = [];
process.on('unhandledRejection', (error, promise) => log.push('unhandledRejection ' + error.message + ' ' + (promise instanceof Promise)));
process.on('uncaughtException', (error, origin) => log.push('uncaughtException ' + error.message + ' ' + origin));
const server = http.createServer(async (req, res) => {
  if (req.url === '/sync') { res.writeHead(200); throw new Error('ignored'); }
  if (req.url === '/ok') { res.end('fine'); return; }
  throw new Error('secret-internal-detail');
});
// A sync throw from a plain (non-async) handler is an uncaught exception.
const plain = http.createServer((req, res) => { if (req.url === '/boom') throw new Error('sync-detail'); res.end('ok'); });
function get(port, path) {
  return new Promise(resolve => {
    const request = http.get('http://127.0.0.1:' + port + path, res => {
      let body = ''; res.on('data', d => body += d); res.on('end', () => resolve(path + ' ' + res.statusCode + ' ' + body.includes('secret')));
    });
    request.on('error', error => resolve(path + ' error ' + error.code + ' ' + error.message));
    setTimeout(() => request.destroy(), 150);
  });
}
server.listen(0, () => plain.listen(0, async () => {
  const a = server.address().port, b = plain.address().port;
  log.push(await get(a, '/async'));
  log.push(await get(b, '/boom'));
  log.push(await get(b, '/fine'));
  log.push(await get(a, '/ok'));
  // Destroying a request that has no response yet resets it, as in Node.
  const pending = http.get('http://127.0.0.1:' + a + '/async');
  const events = [];
  pending.on('error', error => events.push('error ' + error.code + ' ' + error.message));
  pending.on('close', () => {
    events.push('close');
    log.push(events.join(', '));
    server.close(); plain.close();
    console.log(log.join('\n'));
  });
  setTimeout(() => pending.destroy(), 50);
}));
