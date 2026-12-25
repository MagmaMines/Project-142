import { EventEmitterAsyncResource } from 'node:events';
import { AsyncResource } from 'node:async_hooks';
class Pool extends EventEmitterAsyncResource { constructor() { super({ name: 'Pool' }); } }
const p = new Pool();
console.log(typeof p.asyncResource.asyncId(), typeof p.asyncId, p.asyncResource instanceof AsyncResource, p.asyncResource.eventEmitter === p, p.name);
p.on('x', v => console.log('got', v)); p.emit('x', 1); p.emitDestroy(); console.log('ok');
