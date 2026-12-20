// A listen() callback is a 'listening' listener: `this` is the server.
const http = require('http'), net = require('net');
http.createServer().listen(0, function () {
  console.log('http', this instanceof http.Server, typeof this.address().port);
  this.close(() => {
    net.createServer().listen(0, function () {
      console.log('net', this instanceof net.Server);
      this.close();
    });
  });
});
