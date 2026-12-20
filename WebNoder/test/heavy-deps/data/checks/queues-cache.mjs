import assert from 'node:assert';
import { LRUCache } from 'lru-cache';
import PQueue from 'p-queue';
import { Queue } from 'bullmq';
const cache = new LRUCache({ max: 2, ttl: 1000 });
cache.set('a', 1); cache.set('b', 2); cache.get('a'); cache.set('c', 3);
assert.deepEqual([...cache.keys()].sort(), ['a', 'c']);
const queue = new PQueue({ concurrency: 2 });
let running = 0, peak = 0; const order = [];
await Promise.all([60, 10, 25, 5].map((ms, i) => queue.add(async () => { running++; peak = Math.max(peak, running); await new Promise(r => setTimeout(r, ms)); order.push(i); running--; })));
// Two slots: 1 (10ms) frees a slot for 2, which frees one for 3; 0 (60ms) finishes last.
assert.equal(peak, 2); assert.deepEqual(order, [1, 2, 3, 0]);
await queue.onIdle();
// BullMQ needs Redis over TCP: constructing the queue works, using it must fail cleanly.
const q = new Queue('jobs', { connection: { host: 'redis.example.com', port: 6379, maxRetriesPerRequest: null, retryStrategy: () => null, lazyConnect: true } });
q.on('error', () => {});
const outcome = await Promise.race([q.add('email', { to: 'x' }).then(() => 'added', e => 'error: ' + e.message), new Promise(r => setTimeout(() => r('hung'), 8000))]);
assert.notEqual(outcome, 'hung'); assert.match(outcome, /^error/);
await q.close().catch(() => {});
console.log('PASS queues-cache');
