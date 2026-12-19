import { once, EventEmitter } from 'node:events';
// tinypool's ThreadWorker: on/once/emit only, no removeListener.
const inner = new EventEmitter();
const duck = { on: (e, f) => inner.on(e, f), once: (e, f) => inner.once(e, f), emit: (e, ...a) => inner.emit(e, ...a) };
setTimeout(() => duck.emit('exit', 0, 'x'), 1);
console.log('once', await once(duck, 'exit'));
console.log('listeners left', inner.listenerCount('exit'), inner.listenerCount('error'));
try { await once({ on() {} }, 'x'); } catch (e) { console.log('on-only', e.name); }
try { await once({}, 'x'); } catch (e) { console.log(e.code); }
