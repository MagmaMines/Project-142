import test from "node:test";
import assert from "node:assert/strict";
import { loadRuntime } from "./helpers/runtime.mjs";

test("events.once returns every argument and removes auxiliary error listeners", async () => {
  const runtime = loadRuntime();
  const { EventEmitter, once } = runtime.CORE.events;
  const emitter = new EventEmitter();
  const promise = once(emitter, "value");
  assert.equal(emitter.listenerCount("error"), 1);
  emitter.emit("value", 42, "नमस्ते");
  assert.deepEqual(Array.from(await promise), [42, "नमस्ते"]);
  assert.equal(emitter.listenerCount("value"), 0);
  assert.equal(emitter.listenerCount("error"), 0);
  const err = new Error("expected");
  const errorPromise = once(emitter, "error");
  emitter.emit("error", err);
  assert.equal((await errorPromise)[0], err);
});

test("events.once rejects on error/abort and never leaves pending listeners", async () => {
  const { EventEmitter, once } = loadRuntime().CORE.events;
  const emitter = new EventEmitter();
  const rejected = once(emitter, "value");
  const err = new Error("expected");
  emitter.emit("error", err);
  await assert.rejects(rejected, (e) => e === err);
  assert.equal(emitter.listenerCount("value"), 0);
  const controller = new AbortController();
  const aborted = once(emitter, "value", { signal: controller.signal });
  controller.abort("cancelled");
  await assert.rejects(aborted, {
    name: "AbortError",
    code: "ABORT_ERR",
    cause: "cancelled",
  });
  assert.equal(emitter.listenerCount("value"), 0);
  assert.equal(emitter.listenerCount("error"), 0);
  await assert.rejects(once(emitter, "value", { signal: controller.signal }), {
    name: "AbortError",
  });
  const target = new EventTarget();
  const eventPromise = once(target, "message");
  const event = new Event("message");
  target.dispatchEvent(event);
  assert.equal((await eventPromise)[0], event);
});

test("EventEmitter.once preserves the emitter receiver", () => {
  const { EventEmitter } = loadRuntime().CORE.events;
  const emitter = new EventEmitter();
  let receiver;
  emitter.once("value", function () {
    receiver = this;
  });
  emitter.emit("value");
  assert.equal(receiver, emitter);
});
