import test from 'node:test';
import assert from 'node:assert/strict';
import { loadRuntime } from './helpers/runtime.mjs';

/* Regressions found by the battle-test round:
 *  - pid 1 timers must not hold a long-running server's shell line open, or
 *    `npm run dev` never settles and the IDE never opens the preview;
 *  - pid 1 setTimeout must forward its extra arguments like Node does;
 *  - console.error/warn must write plain bytes when stderr is not a TTY
 *    (piped child stdio), exactly as Node does. */
const rt = loadRuntime();

function withDeadline(promise, ms, label) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(label + ' did not settle within ' + ms + ' ms')), ms); }),
  ]).finally(() => clearTimeout(timer));
}

test('a pid 1 server with a heartbeat interval still settles its shell line', async () => {
  const line = `node -e "require('http').createServer((q,s)=>s.end('ok')).listen(3971);globalThis.__battleHeartbeat=setInterval(()=>{},850);console.log('LISTENING')"`;
  const result = await withDeadline(rt.run(line), 10000, 'server line');
  assert.equal(result.code, 0, result.output);
  assert.match(result.stdout, /LISTENING/);
  // Clean up so the test process can exit: the interval is a pid 1 timer
  // (deliberately untracked), so clear it explicitly, then close the server.
  const cleared = await rt.run(`node -e "clearInterval(globalThis.__battleHeartbeat);console.log(typeof globalThis.__battleHeartbeat)"`);
  assert.notEqual(cleared.stdout.trim(), 'undefined', 'heartbeat handle is reachable for cleanup');
  await rt.run('reset');
});

test('pid 1 setTimeout forwards extra arguments to the callback', async () => {
  const result = await withDeadline(rt.run(`node -e "setTimeout((a,b)=>console.log(a+b),1,'ar','gs')"`), 10000, 'timer line');
  assert.equal(result.code, 0, result.output);
  assert.equal(result.stdout.trim(), 'args');
});

test('console.error and console.warn write plain bytes to a non-TTY stderr', async () => {
  const result = await rt.run(`node -e "const t=process.stderr.isTTY;process.stderr.isTTY=false;console.error('PLAIN_ERR');console.warn('PLAIN_WARN');process.stderr.isTTY=t"`);
  assert.equal(result.code, 0, result.output);
  assert.ok(result.stderr.includes('PLAIN_ERR\n') && result.stderr.includes('PLAIN_WARN\n'), JSON.stringify(result.stderr));
  assert.ok(!result.stderr.includes('\u001b['), 'no ANSI escapes on a piped stderr: ' + JSON.stringify(result.stderr));
});
