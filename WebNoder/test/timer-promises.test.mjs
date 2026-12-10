import test from 'node:test';
import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { loadRuntime } from './helpers/runtime.mjs';
const rt = loadRuntime();
const timers = rt.CORE['timers/promises'];

test('promise timers preserve values and remove abort listeners on success', async () => {
  const controller = new AbortController();
  assert.equal(await timers.setTimeout(1, 'value', { signal: controller.signal }), 'value');
  assert.equal(await timers.setImmediate('immediate', { signal: controller.signal }), 'immediate');
  assert.equal(await timers.scheduler.wait(1, { signal: controller.signal }), undefined);
  assert.equal(getEventListeners(controller.signal, 'abort').length, 0);
  assert.equal(rt.CORE.timers.promises, timers);
});

test('promise timeout/immediate/scheduler support pre-abort and in-flight cancellation', async () => {
  const calls = [options => timers.setTimeout(1000, 'unused', options), options => timers.setImmediate('unused', options), options => timers.scheduler.wait(1000, options)];
  for (const invoke of calls) {
    const controller = new AbortController();
    const promise = invoke({ signal: controller.signal });
    controller.abort('reason');
    await assert.rejects(promise, error => error.code === 'ABORT_ERR' && error.name === 'AbortError' && error.cause === 'reason');
    assert.equal(getEventListeners(controller.signal, 'abort').length, 0);
    await assert.rejects(invoke({ signal: controller.signal }), { code: 'ABORT_ERR' });
  }
});

test('promise timer invalid options reject and interval cancels/cleans up', async () => {
  for (const options of [null, [], { signal: null }, { signal: {} }, { ref: 'no' }]) {
    await assert.rejects(timers.setTimeout(1, null, options), { code: 'ERR_INVALID_ARG_TYPE' });
    await assert.rejects(timers.setImmediate(null, options), { code: 'ERR_INVALID_ARG_TYPE' });
    await assert.rejects(timers.setInterval(1, null, options).next(), { code: 'ERR_INVALID_ARG_TYPE' });
  }
  await assert.rejects(timers.setTimeout('1'), { code: 'ERR_INVALID_ARG_TYPE' });
  const controller = new AbortController();
  const interval = timers.setInterval(1000, 'tick', { signal: controller.signal });
  const pending = interval.next(); controller.abort();
  await assert.rejects(pending, { code: 'ABORT_ERR' });
  assert.equal(getEventListeners(controller.signal, 'abort').length, 0);
  const other = new AbortController();
  for await (const tick of timers.setInterval(1, 'tick', { signal: other.signal, ref: false })) { assert.equal(tick, 'tick'); break; }
  assert.equal(getEventListeners(other.signal, 'abort').length, 0);
});
