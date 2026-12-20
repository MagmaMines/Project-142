const c = require('crypto');
const show = (l, f) => { let v; try { v = f(); } catch (e) { v = 'ERR ' + e.code + ' ' + e.message; } console.log(l, '=>', v); };
for (const name of ['modp1', 'modp2', 'modp5', 'modp14', 'modp15']) {
  const a = c.getDiffieHellman(name), b = c.getDiffieHellman(name);
  const pa = a.generateKeys(), pb = b.generateKeys('hex');
  const s1 = a.computeSecret(pb, 'hex'), s2 = b.computeSecret(pa, null, 'base64');
  // Public keys carry no leading zero bytes (as in Node), so their length varies: check the range, not the exact length.
  console.log(name, Buffer.isBuffer(pa), pa.length <= a.getPrime().length && BigInt('0x' + pa.toString('hex')) > 1n && BigInt('0x' + pa.toString('hex')) < BigInt('0x' + a.getPrime('hex')), typeof pb, a.getPrime().length, s1.length, s1.toString('base64') === s2, a.getGenerator('hex'), a.getPrivateKey().length > 0, a.getPublicKey('hex') === pa.toString('hex'), a.verifyError);
}
const g = c.getDiffieHellman('modp14');
console.log('methods', ['setPublicKey', 'setPrivateKey', 'generateKeys', 'computeSecret', 'getPublicKey', 'getPrivateKey', 'getPrime', 'getGenerator'].map(m => m + ':' + typeof g[m]).join(' '));
console.log('ctor', g.constructor.name, g instanceof c.DiffieHellmanGroup, c.createDiffieHellmanGroup('modp14').constructor.name);
show('pub before gen', () => c.getDiffieHellman('modp1').getPublicKey());
show('priv before gen', () => c.getDiffieHellman('modp1').getPrivateKey());
show('secret before gen', () => c.getDiffieHellman('modp1').computeSecret(Buffer.from([5])));
show('unknown group', () => c.getDiffieHellman('modp99'));
const x = c.getDiffieHellman('modp1'); x.generateKeys();
show('secret key 1', () => x.computeSecret(Buffer.from([1])).length);
show('secret key 0', () => x.computeSecret(Buffer.alloc(1)).length);
show('secret key p-1', () => { const p = BigInt('0x' + x.getPrime('hex')); return x.computeSecret(Buffer.from((p - 1n).toString(16), 'hex')).length; });
show('secret key p', () => x.computeSecret(x.getPrime()).length);
show('secret key 2', () => x.computeSecret(Buffer.from([2])).length);
show('gen twice same', () => { const d = c.getDiffieHellman('modp1'); const k1 = d.generateKeys('hex'); return k1 === d.generateKeys('hex'); });
const d1 = c.createDiffieHellman(c.getDiffieHellman('modp2').getPrime(), 2);
show('createDH verifyError', () => d1.verifyError);
show('createDH secret', () => { const d2 = c.createDiffieHellman(d1.getPrime(), d1.getGenerator()); d1.generateKeys(); d2.generateKeys(); return d1.computeSecret(d2.getPublicKey()).equals(d2.computeSecret(d1.getPublicKey())); });
show('dh string key enc', () => { const d2 = c.createDiffieHellman(d1.getPrime('hex'), 'hex', d1.getGenerator('hex'), 'hex'); d2.generateKeys(); return d2.computeSecret(d1.getPublicKey('base64'), 'base64', 'hex') === d1.computeSecret(d2.getPublicKey()).toString('hex'); });
show('setPrivateKey derive', () => { const d = c.createDiffieHellman(d1.getPrime(), 2); d.setPrivateKey(Buffer.from([7])); try { return d.getPublicKey('hex'); } catch (e) { return 'ERR ' + e.code; } });
show('generateKeys keeps set private', () => { const d = c.createDiffieHellman(c.getDiffieHellman('modp1').getPrime(), 2); d.setPrivateKey(Buffer.from([3])); return d.generateKeys('hex').slice(-4) + ' ' + d.getPrivateKey('hex'); });
