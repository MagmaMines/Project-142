const util = require('util');
console.log(Promise.resolve(1).constructor === Promise, Promise.name, Promise.length, typeof Promise, Object.prototype.toString.call(Promise.resolve()));
console.log(Promise.resolve(2) instanceof Promise, (async () => {})() instanceof Promise, util.types.isPromise(Promise.resolve()));
class MyP extends Promise {}
const m = MyP.resolve(5);
console.log(m instanceof MyP, m instanceof Promise, m.then(x => x) instanceof MyP, m.constructor === MyP);
console.log(util.inspect(m), util.inspect(new Promise(r => r({ deep: { er: [1, 2] } }))));
console.log(util.inspect(Promise.all([1, 2])), util.inspect(Promise.resolve(Promise.resolve(9))));
const followed = new Promise(r => r(Promise.resolve(3)));
setTimeout(() => console.log('later', util.inspect(followed), util.inspect(Promise.resolve(1).then(() => 2))), 60); // well after 'chain', even on a loaded machine
Promise.resolve(1).then(v => v + 1).then(v => setTimeout(() => console.log('chain', util.inspect(prom2)), 1));
const prom2 = Promise.resolve(10).then(v => v * 2);
const r = Promise.reject(new Error('boom')); r.catch(() => {});
console.log(util.inspect(r).split('\n')[0]);
console.log(Object.getOwnPropertyNames(Promise).sort().join(','));
try { new Promise(); } catch (e) { console.log(e.constructor.name, e.message); }
try { Promise(); } catch (e) { console.log(e.constructor.name); }
console.log(util.inspect(Promise.withResolvers ? 'wr' : 'no'));
const { promise, resolve } = Promise.withResolvers(); resolve('w'); console.log(util.inspect(promise));
console.log(util.inspect(Promise.allSettled([Promise.resolve(1)])));
setTimeout(() => console.log('done'), 120);
