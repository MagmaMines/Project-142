import fs from 'node:fs';
fs.writeFileSync('rs.bin', Buffer.from('0123456789abcdefghij'));
const read = opts => new Promise(r => { const c = []; fs.createReadStream('rs.bin', opts).on('data', d => c.push(d)).on('end', () => r(Buffer.concat(c).toString())).on('error', e => r('ERR ' + e.code)); });
for (const o of [{ start: 5, end: 9 }, { start: 15 }, { end: 3 }, { start: 0, end: 0 }, { start: 18, end: 100 }, { start: 25 }, { highWaterMark: 4, start: 2, end: 11 }]) console.log(JSON.stringify(o), JSON.stringify(await read(o)));
const fd = fs.openSync('rs.bin', 'r'); const b = Buffer.alloc(5); console.log('readSync', fs.readSync(fd, b, 0, 5, 10), b.toString());
fs.read(fd, Buffer.alloc(4), 0, 4, 16, (e, n, buf) => console.log('read', e, n, buf.toString()));
const st = fs.createReadStream(null, { fd: fs.openSync('rs.bin', 'r'), start: 4, end: 6 }); st.on('data', d => console.log('fdstream', d.toString()));
