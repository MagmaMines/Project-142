import zlib from 'node:zlib'; import { pipeline } from 'node:stream/promises'; import { Readable, Writable } from 'node:stream';
import crypto from 'node:crypto';
const log = (...a) => console.log(...a);
// 1. subclass that overrides _transform and push (crc32-stream style)
class Counting extends zlib.DeflateRaw { constructor(o) { super(o); this.raw = 0; this.comp = 0; } push(c, e) { if (c) this.comp += c.length; return super.push(c, e); } _transform(c, e, cb) { this.raw += c.length; super._transform(c, e, cb); } }
const cs = new Counting(); const outc = []; cs.on('data', d => outc.push(d));
await new Promise(r => { cs.on('end', r); cs.write(Buffer.from('a'.repeat(5000))); cs.end(Buffer.from('b'.repeat(3000))); });
log('subclass', cs.raw, cs.comp === Buffer.concat(outc).length, zlib.inflateRawSync(Buffer.concat(outc)).length, cs instanceof zlib.DeflateRaw, cs.bytesWritten);
// 2. flush mid-stream yields decodable output before end
const g = zlib.createGzip(); const got = [];
g.on('data', d => got.push(d));
g.write('hello ');
await new Promise(r => g.flush(r));
const partial = Buffer.concat(got); log('flush-partial', partial.length > 10, zlib.gunzipSync(partial, { finishFlush: zlib.constants.Z_SYNC_FLUSH }).toString());
g.end('world'); await new Promise(r => g.on('end', r)); log('flush-final', zlib.gunzipSync(Buffer.concat(got)).toString());
// 3. progressive inflate across many small chunks
const big = crypto.randomBytes(100000).toString('hex'); const comp = zlib.deflateSync(big);
const inf = zlib.createInflate(); let pieces = 0, total = 0; inf.on('data', d => { pieces++; total += d.length; });
const done = new Promise(r => inf.on('end', r)); for (let i = 0; i < comp.length; i += 1000) inf.write(comp.subarray(i, i + 1000)); inf.end(); await done; log('progressive', total, pieces > 1);
// 4. multi-member gunzip split across chunk boundary
const m = Buffer.concat([zlib.gzipSync('one-'), zlib.gzipSync('two')]); const gu = zlib.createGunzip(); const mo = [];
gu.on('data', d => mo.push(d)); const md = new Promise(r => gu.on('end', r)); const cut = zlib.gzipSync('one-').length; gu.write(m.subarray(0, cut)); gu.end(m.subarray(cut)); await md; log('multi', Buffer.concat(mo).toString());
const big2 = 1;
// 5. truncated stream / bad data errors
const t = zlib.createInflate(); t.on('data', () => {}); log('trunc', await new Promise(r => { t.on('error', e => r(e.code + ' ' + e.errno + ' ' + e.message)); t.on('end', () => r('end')); t.end(comp.subarray(0, 100)); }));
const b = zlib.createGunzip(); log('bad', await new Promise(r => { b.on('error', e => r(e.code + ' ' + e.errno + ' ' + e.message)); b.on('end', () => r('end')); b.resume(); b.end(Buffer.from('not gzip at all')); }));
// 6. pipeline roundtrip big, brotli untouched
const src = Buffer.from(big); const chunks = [];
await pipeline(Readable.from([src.subarray(0, 70000), src.subarray(70000)]), zlib.createGzip({ level: 6 }), zlib.createGunzip(), new Writable({ write(c, e, cb) { chunks.push(c); cb(); } }));
log('pipeline', Buffer.concat(chunks).equals(src));
// 7. unzip auto detect stream, params, reset, close
const u = zlib.createUnzip(); const uo = []; u.on('data', d => uo.push(d)); await new Promise(r => { u.on('end', r); u.end(zlib.gzipSync('auto')); }); log('unzip', Buffer.concat(uo).toString());
const d = zlib.createDeflate(); log('params', typeof d.params, typeof d.reset, typeof d.close, d._handle ? 'handle' : 'nohandle');
await new Promise(r => d.close(r)); log('closed', d.destroyed);
// 8. errors on invalid options
try { zlib.createDeflate({ level: 42 }); log('lvl', 'no throw'); } catch (e) { log('lvl', e.code); }
// 9. string input + encoding on readable
const s = zlib.createInflate(); s.setEncoding('utf8'); let str = ''; s.on('data', x => str += x); await new Promise(r => { s.on('end', r); s.end(zlib.deflateSync('ünïcode')); }); log('enc', str);
// 10. sync with info + crc32
log('crc', zlib.crc32('abc'));
