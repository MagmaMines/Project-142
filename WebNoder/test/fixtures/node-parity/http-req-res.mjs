// ClientRequest exposes req.res before 'response', and a request that closes
// after its body was consumed still has it (got reads a 'close' without
// req.res as "The server aborted pending request").
import http from 'node:http';
const server = http.createServer((req, res) => res.end('body'));
await new Promise(resolve => server.listen(0, resolve));
const req = http.get({ port: server.address().port, path: '/' }, res => {
  console.log('response req.res === res', req.res === res);
  let text = '';
  res.on('data', chunk => { text += chunk; });
  res.on('end', () => console.log('end', text));
});
req.on('close', () => { console.log('close has res', Boolean(req.res), 'complete', req.res && req.res.complete); server.close(); });
