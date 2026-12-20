import { Readable } from 'node:stream';
const show = async (label, s) => { const out = []; for await (const c of s) out.push(typeof c === 'object' ? (Buffer.isBuffer(c) ? 'buf:' + c : JSON.stringify(c)) : typeof c + ':' + c); console.log(label, s.readableObjectMode, JSON.stringify(out)); };
await show('buffer', Readable.from(Buffer.from('abc')));
await show('string', Readable.from('xyz'));
await show('u8', Readable.from(new Uint8Array([1, 2])));
await show('array', Readable.from(['a', 'b']));
await show('objfalse', Readable.from(['a', 'b'], { objectMode: false }));
await show('gen', Readable.from((function* () { yield 1; yield 2; })()));
let n = 0; const inf = Readable.from((function* () { try { while (true) yield n++; } finally { console.log('gen closed'); } })());
for await (const v of inf) { if (v >= 3) break; }
console.log('inf stopped at', n < 10);
const pr = Readable.from([Promise.resolve('p1'), 'p2']); console.log('promises', JSON.stringify(await pr.toArray()));
try { Readable.from(5); } catch (e) { console.log(e.code); }
const errS = Readable.from((async function* () { yield 1; throw new Error('boom'); })()); try { for await (const x of errS); } catch (e) { console.log('err', e.message); }
const piped = []; await new Promise(r => Readable.from(['x', 'y']).on('data', d => piped.push(d)).on('end', r)); console.log('piped', piped);
