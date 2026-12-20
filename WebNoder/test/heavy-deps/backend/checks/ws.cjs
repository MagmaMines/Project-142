const assert = require('assert');
const http = require('http');
const { WebSocketServer, WebSocket } = require('ws');
const server = http.createServer();
const wss = new WebSocketServer({ server });
wss.on('connection', socket => socket.on('message', (data, binary) => socket.send(binary ? data : 'echo:' + data)));
server.listen(0, () => {
  const port = server.address().port;
  const client = new WebSocket('ws://127.0.0.1:' + port);
  const got = [];
  client.on('open', () => { client.send('hi'); client.send(Buffer.from([1, 2, 3])); });
  client.on('message', (data, binary) => {
    got.push(binary ? [...data] : String(data));
    if (got.length === 2) {
      assert.deepEqual(got, ['echo:hi', [1, 2, 3]]);
      client.close(); wss.close(); server.close(() => console.log('PASS ws'));
    }
  });
  client.on('error', e => { console.error(e); process.exit(1); });
});
