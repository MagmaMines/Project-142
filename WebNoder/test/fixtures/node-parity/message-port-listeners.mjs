import { MessageChannel } from 'node:worker_threads';
for (const method of ['addListener', 'once', 'on']) {
  const { port1, port2 } = new MessageChannel();
  port2[method]('message', m => { console.log(method, m); port2.close(); });
  port1.postMessage(method + '-ok');
}
