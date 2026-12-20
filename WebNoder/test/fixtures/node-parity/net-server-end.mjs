import net from 'node:net';
const srv = net.createServer(c => { c.on('data', d => { c.end('bye ' + d); }); });
await new Promise(r => srv.listen(0, r));
const s = net.connect(srv.address().port, '127.0.0.1', () => s.write('hi'));
s.on('data', d => console.log('data', String(d))); s.on('end', () => console.log('end')); s.on('close', h => { console.log('close', h); srv.close(); });
setTimeout(() => console.log('T'), 300);
