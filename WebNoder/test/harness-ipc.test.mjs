import test from 'node:test';
import assert from 'node:assert/strict';
import { loadRuntime } from './helpers/runtime.mjs';

/* The vm harness runs a spawned child in the same realm as its parent, so it
 * has to stand in for the kernel's IPC relay itself. Without it, fork() with
 * an IPC channel either fails outright or the child finishes its entry, is
 * reported as exited, and never sees the parent's messages (the `processes`
 * template sweep failed 65/66 because of this). */

test('harness IPC is opt-in: the default runtime leaves fork() IPC unrelayed', async () => {
  const rt = loadRuntime({ keep: true });
  const live = rt.getFS();
  live['/project/quiet.cjs'] = { c: "process.send && process.send({ type: 'leak' }); console.log('CHILD_SEND ' + typeof process.send);", m: Date.now() };
  live['/project/host.cjs'] = { c: "const child = require('child_process').fork('./quiet.cjs'); child.on('message', m => console.log('LEAKED ' + JSON.stringify(m))); child.on('exit', code => console.log('EXIT ' + code));", m: Date.now() };
  rt.evaluate("CWD = '/project'; processObj.env.PWD = '/project';");
  await rt.run('node host.cjs');
  await new Promise(resolve => setTimeout(resolve, 300));
  const text = output(rt);
  assert.match(text, /EXIT 0/);
  assert.doesNotMatch(text, /LEAKED/);
});

function output(rt) {
  return rt.posts.filter(m => m.type === 'stdout' || m.type === 'stderr').map(m => String(m.data)).join('');
}

function seed(rt, files) {
  const live = rt.getFS();
  for (const [path, content] of Object.entries(files)) live[path] = { c: content, m: Date.now() };
  rt.evaluate("CWD = '/project'; processObj.env.PWD = '/project';");
}

test('forked child stays alive on its IPC channel and answers messages both ways', async () => {
  const rt = loadRuntime({ keep: true, ipc: true });
  seed(rt, {
    '/project/child.cjs': [
      "process.on('message', message => {",
      "  if (message.type === 'ping') process.send({ type: 'pong', value: message.value * 2 });",
      "  if (message.type === 'bye') process.disconnect();",
      '});',
      "process.send({ type: 'ready' });",
    ].join('\n'),
    '/project/parent.cjs': [
      "const { fork } = require('child_process');",
      "const child = fork('./child.cjs');",
      "child.on('message', message => {",
      "  console.log('PARENT_GOT ' + JSON.stringify(message));",
      "  if (message.type === 'ready') child.send({ type: 'ping', value: 21 });",
      "  if (message.type === 'pong') child.send({ type: 'bye' });",
      '});',
      "child.on('exit', (code, signal) => console.log('CHILD_EXIT ' + code + ' ' + signal));",
    ].join('\n'),
  });
  const result = await rt.run('node parent.cjs');
  await new Promise(resolve => setTimeout(resolve, 300));
  const text = output(rt);
  assert.equal(result.code ?? 0, 0, text);
  assert.match(text, /PARENT_GOT \{"type":"ready"\}/);
  assert.match(text, /PARENT_GOT \{"type":"pong","value":42\}/);
  // The child ends only once the channel is closed, with a clean exit code.
  assert.match(text, /CHILD_EXIT 0 null/);
  assert.ok(text.indexOf('"pong"') < text.indexOf('CHILD_EXIT'), text);
  // The child shares the parent's realm; its IPC surface must not outlive it.
  assert.equal(rt.evaluate('typeof processObj.send'), 'undefined');
  assert.equal(rt.evaluate('processObj.connected'), false);
});

test('killing a held IPC child reports the signal like Node', async () => {
  const rt = loadRuntime({ keep: true, ipc: true });
  seed(rt, {
    '/project/idle.cjs': "process.on('message', () => {}); process.send({ type: 'up' });",
    '/project/killer.cjs': [
      "const { fork } = require('child_process');",
      "const child = fork('./idle.cjs');",
      "child.on('message', () => child.kill('SIGTERM'));",
      "child.on('exit', (code, signal) => console.log('KILLED ' + code + ' ' + signal));",
    ].join('\n'),
  });
  await rt.run('node killer.cjs');
  await new Promise(resolve => setTimeout(resolve, 300));
  assert.match(output(rt), /KILLED null SIGTERM/);
});
