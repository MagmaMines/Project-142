import { Readable, PassThrough } from 'node:stream';
// undici's BodyReadable writes _readableState.dataEmitted; it must be writable.
const r = new Readable({ read() {} });
r._readableState.dataEmitted = true;
console.log('dataEmitted', r._readableState.dataEmitted);
r.push('a'); r.push(null);
r.on('data', d => console.log('data', String(d)));
r.on('end', () => console.log('end', r._readableState.ended, r._readableState.endEmitted, r.readableEnded));
r.on('close', () => console.log('close', r.destroyed));
const p = new PassThrough({ highWaterMark: 0 });
p.on('data', d => console.log('hwm0', String(d)));
p.end('z');
