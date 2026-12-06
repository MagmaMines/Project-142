/* Private Unix-domain HTTP routing between real browser workers (no OS sockets).
 * LD_LIBRARY_PATH=/tmp/chromium-libs/lib node test/browser/http-socket-e2e.cjs
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require('playwright-core');

(async () => {
  const bundle = fs.readFileSync(path.resolve(__dirname, '../../o/embed/beownir-kernel.js'));
  const server = http.createServer((req, res) => {
    res.setHeader('content-type', req.url === '/kernel.js' ? 'text/javascript' : 'text/html');
    res.end(req.url === '/kernel.js' ? bundle : '<!doctype html><script src="/kernel.js"></script>');
  });
  await new Promise(resolve => server.listen(0, '0.0.0.0', resolve));
  let browser;
  try {
    const executablePath = process.env.BEOWNIR_CHROMIUM || await (require('@sparticuz/chromium').default || require('@sparticuz/chromium')).executablePath();
    browser = await chromium.launch({ executablePath, args: ['--no-sandbox', '--disable-gpu'] });
    const page = await browser.newPage();
    page.on('console', m => console.log('[socket]', m.text()));
    await page.goto('http://127.0.0.1:' + server.address().port);
    const result = await page.evaluate(async () => {
      const kernel = BeownirKernel.create();
      const ports = []; let output = '';
      const marker = async text => { const deadline = Date.now() + 10000; while(!output.includes(text)) { if(Date.now()>deadline) throw new Error('Missing '+text+'\n'+output); await new Promise(resolve=>setTimeout(resolve,20)); } };
      kernel.on('server', e => ports.push(e.port));
      kernel.on('stdout', e => { output += e.data; console.log(e.data); }); kernel.on('stderr', e => console.error(e.data));
      await kernel.whenReady();
      try {
        await kernel.setFiles({ 'probe.cjs': `
const { Worker } = require('node:worker_threads');
const http = require('node:http');
const once = (emitter, event) => new Promise(resolve => emitter.once(event, resolve));
(async () => {
 const worker = new Worker(\`const { parentPort } = require('node:worker_threads'); const server = require('node:http').createServer((req, res) => { let body = ''; req.on('data', x => body += x); req.on('end', () => res.end(req.method + ' ' + req.url + ' ' + body)); }); server.listen('/tmp/private-http.sock', () => parentPort.postMessage(server.address()));\`, { eval: true });
 console.log('SOCKET_WORKER_STARTED');
 const address = await once(worker, 'message');
 if (address !== '/tmp/private-http.sock') throw new Error('Wrong socket address: ' + address);
 const request = () => new Promise((resolve, reject) => { const req = http.request({ socketPath: address, path: '/items?q=1', method: 'POST' }, res => { let body = ''; res.on('data', x => body += x); res.on('end', () => resolve(body)); }); req.on('error', reject); req.end('नमस्ते 🌍'); });
 console.log('SOCKET_READY', address);
 const body = await request();
 console.log('SOCKET_RESPONSE', body);
 if (body !== 'POST /items?q=1 नमस्ते 🌍') throw new Error('Bad worker response: ' + body);
 const duplicate = http.createServer(); const collision = once(duplicate, 'error'); duplicate.listen(address);
 if ((await collision).code !== 'EADDRINUSE') throw new Error('Missing address collision');
 console.log('SOCKET_COLLISION_OK');
 await worker.terminate();
 console.log('SOCKET_TERMINATED');
 const replacement = http.createServer((req, res) => res.end('rebound'));
 replacement.listen(address); await once(replacement, 'listening');
 if (await request() !== 'rebound') throw new Error('Socket was not released on worker termination');
 const closed = once(replacement, 'close'); replacement.close(); await closed;
 try { await request(); throw new Error('Closed socket returned a response'); } catch (e) { if (e.code !== 'ECONNREFUSED') throw e; }
 console.log('HTTP_SOCKET_WORKER_OK');
})().catch(e => { console.error(e.stack || e); process.exitCode = 1; });
` });
        const execution = await kernel.run('node probe.cjs', { timeoutMs: 30000 });
        await marker('HTTP_SOCKET_WORKER_OK');
        await kernel.writeFile('raw.cjs', `
const { Worker } = require('node:worker_threads'), net = require('node:net');
const once = (emitter, event) => new Promise(resolve => emitter.once(event, resolve));
(async () => {
 const worker = new Worker(\`const { parentPort } = require('node:worker_threads'); const server = require('node:net').createServer(socket => socket.on('data', data => socket.write(data))); server.listen('/tmp/raw-rpc.sock', () => parentPort.postMessage('ready'));\`, { eval: true });
 await once(worker,'message');
 const socket = net.createConnection('/tmp/raw-rpc.sock');
 const error = new Promise((_, reject) => socket.on('error',reject));
 const response = once(socket,'data'); socket.write('RAW_IPC नमस्ते 🌍');
 await Promise.race([once(socket,'connect'),error]);
 if (String(await Promise.race([response,error])) !== 'RAW_IPC नमस्ते 🌍') throw new Error('Raw IPC data corrupted');
 const closed = once(socket,'close'); await worker.terminate(); await closed;
 if (!socket.destroyed) throw new Error('Worker termination left socket open');
 console.log('RAW_SOCKET_WORKER_OK');
})().catch(e => { console.error(e.stack || e); process.exitCode = 1; });
`);
        const raw = await kernel.run('node raw.cjs', { timeoutMs: 30000 });
        await marker('RAW_SOCKET_WORKER_OK');
        if (raw.code) throw new Error(JSON.stringify(raw));
        return { ...execution, stdout: output, ports };
      } finally { await kernel.destroy(); }
    });
    assert.equal(result.code, 0, result.stderr);
    assert.ok(result.stdout.includes('HTTP_SOCKET_WORKER_OK'), JSON.stringify(result));
    assert.deepEqual(result.ports, [], 'private socket names must not become preview ports');
    console.log('PASS: cross-worker raw Unix RPC, worker-exit disconnect; cross-worker HTTP socket POST, Unicode body, address collision, worker termination cleanup, close/rebind; no socket published as preview port');
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
