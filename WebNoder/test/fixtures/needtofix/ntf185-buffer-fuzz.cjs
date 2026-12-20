let seed = 12345; const rnd = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
const pick = s => s[rnd(s.length)];
const out = [];
const safe = f => { try { const v = f(); return Buffer.isBuffer(v) ? v.toString('hex') : JSON.stringify(v); } catch (e) { return 'E:' + (e.code || e.name); } };
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/-_=  *!\n.';
for (let i = 0; i < 600; i++) { let s = ''; const n = rnd(14); for (let j = 0; j < n; j++) s += pick(B64); out.push('b64 ' + JSON.stringify(s) + ' ' + safe(() => Buffer.from(s, 'base64')) + ' ' + safe(() => Buffer.from(s, 'base64url')) + ' ' + Buffer.byteLength(s, 'base64')); }
const HEX = '0123456789abcdefABCDEFxyz -';
for (let i = 0; i < 300; i++) { let s = ''; const n = rnd(9); for (let j = 0; j < n; j++) s += pick(HEX); out.push('hex ' + JSON.stringify(s) + ' ' + safe(() => Buffer.from(s, 'hex')) + ' ' + safe(() => { const b = Buffer.alloc(3); return [b.write(s, 'hex'), b.toString('hex')]; })); }
const hay = Buffer.from('abcabcaab');
const needles = ['a', 'ab', 'ca', 'bca', '', 'z', 'abcabcaabx', 98, 97, 353, -1, Buffer.from('ab'), Buffer.alloc(0), new Uint8Array([99, 97])];
const offsets = [undefined, 0, 1, 2, 5, 8, 9, 10, 100, -1, -2, -3, -9, -10, -100, NaN, null, '1', 'hex', 1.7, -1.5, [], {}];
for (const nd of needles) for (const off of offsets) out.push('idx ' + safe(() => [String(nd), String(off)]) + ' ' + safe(() => hay.indexOf(nd, off)) + ' ' + safe(() => hay.lastIndexOf(nd, off)) + ' ' + safe(() => hay.includes(nd, off)));
out.push('empty ' + safe(() => [Buffer.alloc(0).indexOf(''), Buffer.alloc(0).indexOf('a'), Buffer.alloc(0).lastIndexOf(''), Buffer.alloc(0).indexOf(97)]));
const A = Buffer.from('abcdef'), Bf = Buffer.from('bcdx');
const args = [undefined, 0, 1, 2, 3, 4, 6, 7];
for (let i = 0; i < 400; i++) { const a = [pick(args), pick(args), pick(args), pick(args)]; out.push('cmp ' + JSON.stringify(a) + ' ' + safe(() => A.compare(Bf, ...a))); }
const strs = ['', 'a', 'héllo', '€uro', '😀x', 'abc\ud800', 'ÿþ'];
const encs = [undefined, 'utf8', 'latin1', 'ascii', 'utf16le', 'hex', 'base64'];
for (const s of strs) for (const e of encs) for (const [o, l] of [[undefined, undefined], [0, 1], [0, 2], [1, 3], [2, undefined], [0, 5], [5, 1], [6, 0]]) out.push('write ' + JSON.stringify([s, e, o, l]) + ' ' + safe(() => { const b = Buffer.alloc(6); const n = e === undefined ? (o === undefined ? b.write(s) : b.write(s, o, l)) : b.write(s, o === undefined ? 0 : o, l === undefined ? undefined : l, e); return [n, b.toString('hex')]; }) + ' ' + safe(() => Buffer.byteLength(s, e)) + ' ' + safe(() => Buffer.from(s, e)) + ' ' + safe(() => Buffer.from(s, e).toString(e)));
for (const f of [1, 255, 256, -1, true, false, null, 'a', 'ab', '', 'zz', Buffer.from([1, 2]), new Uint8Array(0), { }, 2.7, NaN])
  for (const e of [undefined, 'hex', 'latin1', 'foo']) out.push('alloc ' + safe(() => [String(f), e]) + ' ' + safe(() => Buffer.alloc(5, f, e)) + ' ' + safe(() => Buffer.alloc(5).fill(f, 1, 4, e)));
console.log(out.join('\n'));
