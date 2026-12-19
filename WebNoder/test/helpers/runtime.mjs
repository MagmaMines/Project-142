// Boots the embedded worker runtime once in a VM so tests can drive the real
// compatibility layer, filesystem and virtual shell instead of a copy.
import crypto from 'node:crypto';
import vm from 'node:vm';
import { readSite, scriptById } from './embedded.mjs';

let cached = null;

/* Boots the worker runtime. `options.globals` replaces or removes browser
 * globals *before* the runtime source runs, which is how the degraded-browser
 * tests simulate a worker without WebCrypto, CompressionStream, OPFS, caches,
 * localStorage or fetch. `options.keep` drops the instance instead of caching
 * it, so a test can boot several environments in one process. `options.ipc`
 * relays fork() IPC between a parent and one child sharing this realm (see the
 * spawn op); it is off by default because worker pools cannot be isolated. */
export function loadRuntime(options = {}) {
  const custom = options.globals || options.mutate || options.keep || options.ipc;
  if (!custom && cached) return cached;
  const html = readSite();
  let source = scriptById(html, 'runtimeSource');
  /* WEBNODER_SETTLE_DEBUG=1: when `settleEntryWork` waits on shared pending
   * work (leaked timers/jobs/watchers from earlier commands), log which
   * bucket is holding the wait open every ~2s. Diagnosis aid for matrix
   * hangs; off by default, zero impact when unset. */
  if (process.env.WEBNODER_SETTLE_DEBUG) {
    const anchor = `async function settleEntryWork() {
  for (;;) {
    await new Promise(resolve => runtimeNativeSetTimeout(resolve, 0));
    if (processExitRequested || kernelExiting || !entryWorkPending()) break;
  }
  dropSettledEntryTimers();
}`;
    const replacement = `async function settleEntryWork() {
  const __t0 = performance.now();
  let __lastLog = 0;
  const __snap = () => JSON.stringify({
    esbuild: globalThis.__webnoderEsbuildJobs || 0,
    fsJobs,
    kernelPending: kernelPending.size,
    fetches: [...pendingFetches.values()].join(',') || '-',
    timersRef: [...kernelTimers.values()].filter(t => t && t._referenced).length,
    childrenRef: [...kernelChildren].filter(c => c._referenced && !c._closed).length,
    kernelThreads: [...KERNEL_THREADS.values()].filter(t => t && t._referenced && !t._exited).length,
    virtThreads: [...VIRTUAL_THREADS.values()].filter(t => t && t._referenced && !t._exited).length,
    msgPorts: [...ACTIVE_MESSAGE_PORTS].filter(pt => pt && pt._referenced && !pt._closed).length,
    watchers: [...fsWatchers].filter(w => !w.closed && w._webnoderRef !== false).length,
    watcherPaths: [...fsWatchers].map(w => String(w.path || '?') + (w.closed ? '(closed)' : w._webnoderRef === false ? '(unref)' : '(ref)')).join(' | '),
    fsWatchFile: [...fsWatchFile.values()].reduce((n, set) => n + [...set].filter(w => w._webnoderRef !== false).length, 0),
    servers: SERVERS.size,
    hostWork: [...pendingHostWork.values()].join(',') || '-',
    entry: (processObj.argv && processObj.argv[1]) || '',
    entrySeq,
    timerSeqs: [...kernelTimers.values()].filter(t => t && t._referenced).map(t => t.entrySeq).join(','),
    childSeqs: [...kernelChildren].filter(c => c._referenced && !c._closed).map(c => c.entrySeq + ':' + c.pid).join(','),
    deferrals: [...pendingDeferrals.values()].join(','),
  });
  for (;;) {
    await new Promise(resolve => runtimeNativeSetTimeout(resolve, 0));
    if (processExitRequested || kernelExiting || !entryWorkPending()) {
      try { __webnoderHostLog('[settle-done +' + (performance.now() - __t0).toFixed(0) + 'ms]', 'exitReq=' + processExitRequested + ' kernelExiting=' + kernelExiting + ' pending=' + !!entryWorkPending() + ' exitCode=' + processObj.exitCode + ' entrySeq=' + entrySeq + ' depth=' + kernelInternalDepth + ' timers=' + JSON.stringify([...kernelTimers.values()].map(t => [t._referenced, t.entrySeq])) + ' prepares=' + pendingPrepares.size + ' deferrals=' + JSON.stringify([...pendingDeferrals.values()]) + ' hostWork=' + JSON.stringify([...pendingHostWork.values()]), __snap()); } catch {}
      break;
    }
    const now = performance.now();
    if (now - __t0 > 2000 && now - __lastLog > 2000) {
      __lastLog = now;
      try { __webnoderHostLog('[settle-wait +' + Math.round((now - __t0) / 1000) + 's]', __snap()); } catch {}
    }
  }
  dropSettledEntryTimers();
}`;
    const instrumented = source.replace(anchor, () => replacement);
    if (instrumented === source) throw new Error('WEBNODER_SETTLE_DEBUG: settleEntryWork anchor not found');
    source = instrumented;
  }
  const pakoSource = scriptById(html, 'pakoSource');
  const posts = [];
  /* Every post gets a serial number, so a child's output can be told apart
   * from that of terminal lines that started after it (indexes shift when an
   * earlier child takes its piped output out of `posts`). */
  const postSerial = new WeakMap();
  let nextPostSerial = 0;
  const pushPost = message => {
    if (message && typeof message === 'object') postSerial.set(message, nextPostSerial);
    nextPostSerial += 1;
    posts.push(message);
  };
  /* Serial at which each terminal (non-child) line started. */
  const terminalLineStarts = [];
  let startingChildLine = false;
  const listeners = new Map();
  const self = {
    postMessage: message => pushPost(message),
    addEventListener: (type, handler) => { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(handler); },
    removeEventListener() {},
    setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask,
    performance, crypto: crypto.webcrypto, console,
    navigator: { hardwareConcurrency: 4, userAgent: 'webnoder-test' },
    location: { href: 'https://ide.example.test/' },
  };
  self.self = self;
  self.globalThis = self;
  /* No `window`: a Web Worker global is `self`, not `window`. Defining it
   * made environment detection like Next's `typeof window !== 'undefined'`
   * take the browser branch and hit `document`, which a worker does not have. */
  self.fetch = () => Promise.reject(new Error('offline test'));
  const sandbox = {
    /* WEBNODER_SETTLE_DEBUG traces go to the host's stderr, live, not into the captured output. */
    __webnoderHostLog: (...parts) => process.stderr.write(parts.map(part => typeof part === 'string' ? part : JSON.stringify(part)).join(' ') + '\n'),
    ...self,
    self,
    Buffer, TextEncoder, TextDecoder, URL, URLSearchParams, AbortController, Blob,
    // WHATWG networking classes the browser gives every worker.
    Request, Response, Headers, FormData,
    structuredClone, atob, btoa, WeakRef, FinalizationRegistry,
    // Worker globals a browser provides; the runtime may re-export them.
    ReadableStream, WritableStream, TransformStream, ByteLengthQueuingStrategy, CountQueuingStrategy,
    CompressionStream, DecompressionStream, TextEncoderStream, TextDecoderStream,
    MessageChannel, MessagePort, EventTarget, Event, AbortSignal,
    DOMException, BroadcastChannel, CustomEvent: globalThis.CustomEvent, performance, crypto,
    // SharedArrayBuffer and Atomics come from the VM context itself, exactly as
    // a cross-origin-isolated worker exposes them. A degraded scenario removes
    // them through options.globals rather than changing the default surface.
    // Node 22 (and every browser worker) has these; the runtime re-exports them.
    WebSocket, MessageEvent, CloseEvent: globalThis.CloseEvent, Blob: globalThis.Blob,
    fetch: self.fetch,
    crypto: crypto.webcrypto,
    console,
  };
  sandbox.globalThis = sandbox;
  // A worker's `self` *is* the global object, so assignments like
  // `self.console = mkConsole()` must land on the context, not on a copy.
  // The runtime does exactly that to install its terminal-backed console.
  sandbox.self = sandbox;
  sandbox.__hostTextEncoder = new TextEncoder();
  if (options.mutate) options.mutate(sandbox);
  for (const [name, value] of Object.entries(options.globals || {})) {
    if (value === undefined) delete sandbox[name];
    else sandbox[name] = value;
  }
  vm.createContext(sandbox);
  /* Contextifying restores intrinsics such as SharedArrayBuffer that were only
   * deleted from the sandbox object, so a requested removal is applied again
   * inside the context, where `typeof` actually reads it. */
  for (const [name, value] of Object.entries(options.globals || {})) {
    if (value !== undefined) continue;
    vm.runInContext('try { Object.defineProperty(globalThis, ' + JSON.stringify(name) + ', { value: undefined, configurable: true, writable: true }); } catch {}', sandbox);
  }
  // TextEncoder in a browser creates Uint8Arrays of the *same* realm, so code
  // like `new TextEncoder().encode('') instanceof Uint8Array` holds. Passing the
  // host class into the VM broke that invariant and made Vite refuse to boot.
  vm.runInContext(`globalThis.TextEncoder = class TextEncoder {
    constructor(){ this.encoding = 'utf-8'; }
    encode(input = '') { const bytes = __hostTextEncoder.encode(String(input)); const copy = new Uint8Array(bytes.length); copy.set(bytes); return copy; }
    encodeInto(input, destination) { const bytes = this.encode(input); destination.set(bytes.subarray(0, destination.length)); return { read: input.length, written: Math.min(bytes.length, destination.length) }; }
  };`, sandbox);
  vm.runInContext(
    source + '\n;globalThis.__internal={CORE,UTIL,OS,PATH,URLMOD,CRYPTO,ZLIB,STREAM,processObj,FS,getFS:()=>FS,splitArgs,executeLine,executeCommand,runCommand,runNode,SHELL,shellQuote,LIMITS,WORKSPACE_QUOTA,workspaceBudgetFromQuota,applyWorkspaceBudget,applyWorkspaceLimits,refreshWorkspaceBudget,quotaMessage};',
    sandbox,
    { filename: 'runtime-source.js' },
  );
  const internal = sandbox.__internal;
  internal.evaluate = code => vm.runInContext(code, sandbox);
  internal.FS['/.webnoder/runtime/pako.js'] = { c: pakoSource };
  // The host normally sends a project through the init message; tests seed one.
  if (!internal.FS['/project']) internal.FS['/project'] = { d: true, m: Date.now() };
  if (!internal.FS['/project/package.json']) internal.FS['/project/package.json'] = { c: JSON.stringify({ name: 'demo', version: '1.0.0', scripts: {} }, null, 2) + '\n', m: Date.now() };
  internal.evaluate("CWD = '/project'; processObj.env.PWD = '/project';");
  internal.posts = posts;
  internal.listeners = listeners;
  const rawExecuteLine = internal.executeLine;
  internal.executeLine = line => {
    if (!startingChildLine) terminalLineStarts.push(nextPostSerial);
    return rawExecuteLine(line);
  };
  internal.sandbox = sandbox;

  /** Runs a command line the way the terminal does and captures its output. */
  internal.run = async (line) => {
    const from = posts.length;
    const code = await internal.executeLine(String(line));
    const messages = posts.slice(from);
    const stdout = messages.filter(message => message.type === 'stdout').map(message => String(message.data)).join('');
    const stderr = messages.filter(message => message.type === 'stderr').map(message => String(message.data)).join('');
    return { code, stdout, stderr, output: stdout + stderr, messages };
  };

  // A miniature virtual kernel: the worker's `listen()`/`ps`/`kill` go through
  // kernelCall, so answering it here exercises the same production code path a
  // browser would, instead of a test-only shortcut.
  const kernelPorts = new Map();
  let kernelPidCounter = 1000;
  const ipcChildren = new Set();
  const heldIpcExits = new Map(); // pid -> release(signal)
  const earlyIpcEnds = new Map(); // pid -> signal (or null) requested before the hold began
  const killChild = new Map(); // pid -> kill(signal) for a running non-IPC child
  const reply = (id, result, error) => {
    try { sandbox.self.onmessage({ data: { type: 'kernel-reply', id, result, error } }); } catch (failure) { console.error('kernel reply failed', failure); }
  };
  // Ports served by "another virtual process": the kernel relay answers for them.
  const remoteServers = new Map();
  const kernel = message => {
    if (message.type !== 'kernel-call') return false;
    const { id, op, data } = message;
    try {
      if (op === 'bind-net' || op === 'unbind-net') { reply(id, true); return true; }
      if (op === 'connect-net') { reply(id, null, { code: String(data.endpoint).startsWith('/') && !internal.getFS()[data.endpoint] ? 'ENOENT' : 'ECONNREFUSED', message: 'connect refused' }); return true; }
      if (op === 'http') {
        const port = typeof data?.port === 'string' && data.port.startsWith('/') ? data.port : Number(data?.port);
        const handler = remoteServers.get(port);
        if (!handler) { reply(id, null, { code: 'ECONNREFUSED', message: 'connect ECONNREFUSED 127.0.0.1:' + port }); return true; }
        const result = handler({ url: data.url, method: data.method, headers: data.headers || {}, body: data.body ? Buffer.from(data.body) : null }) || {};
        reply(id, { status: result.status || 200, statusMessage: result.statusMessage, headers: result.headers || {}, body: result.body ? Buffer.from(result.body) : new Uint8Array(0) });
        return true;
      }
      if (op === 'bind-http') {
        // Mirror the page kernel: listen(0) asks for an ephemeral port, and
        // silently binding 3000 made `server.address().port` wrong in tests.
        let port = typeof data?.port === 'string' && data.port.startsWith('/') ? data.port : Number(data?.port);
        if (!port) { port = 30000; while (kernelPorts.has(port) && port < 65535) port += 1; }
        if (kernelPorts.has(port)) { reply(id, null, { code: 'EADDRINUSE', message: 'Virtual port already in use: ' + port }); return true; }
        kernelPorts.set(port, id);
        reply(id, { port });
        return true;
      }
      if (op === 'unbind-http') { kernelPorts.delete(typeof data?.port === 'string' && data.port.startsWith('/') ? data.port : Number(data?.port)); reply(id, {}); return true; }
      // The filesystem barrier: the kernel acknowledges that synced files landed.
      if (op === 'barrier') { reply(id, { epoch: 1 }); return true; }
      // A full snapshot of the shared tree, the way the IDE kernel answers it.
      if (op === 'fs-snapshot') {
        const files = {};
        // init replaces the filesystem object, so read the live one, and pack binary
        // contents the way the host does for the wire.
        for (const [path, entry] of Object.entries(internal.getFS())) {
          if (path.startsWith('/.webnoder')) continue;
          if (path === '/project/node_modules' || path.startsWith('/project/node_modules/') || path.startsWith('/project/.webnoder/')) continue;
          const content = entry?.c;
          const packed = typeof content === 'string' || content === undefined ? (content ?? '') : '__WEBNODER_WASM64__:' + Buffer.from(content).toString('base64');
          files[path] = entry && entry.d ? { d: true } : { c: packed };
        }
        reply(id, { files, versions: {}, epoch: 1 });
        return true;
      }
      if (op === 'ps') { reply(id, [{ pid: 1, ppid: 0, state: 'running', command: 'webnoder', ports: [...kernelPorts.keys()] }]); return true; }
      if (op === 'kill') {
        reply(id, {});
        if (data && ipcChildren.has(data.pid) && data.signal !== 0 && data.signal !== '0') {
          const signal = data.signal || 'SIGTERM';
          if (heldIpcExits.has(data.pid)) heldIpcExits.get(data.pid)(signal); else earlyIpcEnds.set(data.pid, signal);
        } else if (data && killChild.has(data.pid) && data.signal !== 0 && data.signal !== '0') {
          killChild.get(data.pid)(data.signal || 'SIGTERM');
        }
        return true;
      }
      if (op === 'spawn') {
        if (process.env.WEBNODER_SETTLE_DEBUG) console.log('[harness-spawn]', JSON.stringify(data && { command: data.command, args: data.args }).slice(0, 300));
        // Emulate a virtual child process in-process: hand back a pid, run the
        // command through the real shell, and stream stdout/stderr/exit back as
        // kernel-child messages. This lets the API's exec/spawn/shell methods run
        // against the same code path a browser worker uses.
        const pid = ++kernelPidCounter;
        reply(id, { pid });
        /* fork()/spawn with an 'ipc' stdio slot: the nested child shares this
         * realm, so give it a process.send that reaches the parent's
         * ChildProcess as a kernel-child 'message' event, and route the
         * parent's child.send (op 'ipc' with this pid) to the child's
         * process 'message' listeners as kernel-ipc — the same messages the
         * real kernel exchanges between two process workers. */
        /* Opt-in (loadRuntime({ ipc: true })): every child shares this realm and
         * its single process emitter, so a framework worker pool that forks
         * several IPC children would see each other's messages. */
        if (data && data.ipc && options.ipc) {
          ipcChildren.add(pid);
          sandbox.__harnessIpcToParent = (message) => {
            setTimeout(() => { try { sandbox.self.onmessage({ data: { type: 'kernel-child', pid, event: 'message', message } }); } catch { /* closed */ } }, 0);
          };
          sandbox.__harnessIpcDisconnect = () => { if (heldIpcExits.has(pid)) heldIpcExits.get(pid)(null); else if (!earlyIpcEnds.has(pid)) earlyIpcEnds.set(pid, null); };
          /* The realm is shared with the parent, so remember what the child's
           * IPC surface replaced and put it back when the child exits. */
          internal.evaluate("__harnessIpcSaved = { connected: processObj.connected, send: processObj.send, disconnect: processObj.disconnect }; processObj.connected = true; processObj.send = (value, callback) => { if (!processObj.connected) { const e = virtualError('ERR_IPC_CHANNEL_CLOSED', 'Virtual IPC channel is closed.'); if (typeof callback === 'function') queueMicrotask(() => callback(e)); else throw e; return false; } __harnessIpcToParent(JSON.parse(JSON.stringify(value))); if (typeof callback === 'function') queueMicrotask(() => callback(null)); return true; }; processObj.disconnect = () => { if (!processObj.connected) return; processObj.connected = false; queueMicrotask(() => { processEvents.emit('disconnect'); __harnessIpcDisconnect(); }); };");
        }
        let childError = null;
        let exitSignal = null;
        const emit = (event, data) => {
          const message = { type: 'kernel-child', pid, event, data };
          if (event === 'exit') { message.code = exitSignal ? null : code; message.signal = exitSignal; if (childError) message.error = childError; }
          try { sandbox.self.onmessage({ data: message }); } catch { /* closed */ }
        };
        let code = 0;
        (async () => {
          /* The browser kernel reports 'spawn' (frame-kernel childEvent 'spawn');
           * execa and others wait for it. Report it one tick later, once the
           * ChildProcess is registered by pid, but start the child itself
           * synchronously: delaying the child's line changes which line the
           * parent's next handles belong to, and a Next build then settles
           * too early. The timer is queued before any output or 'exit'. */
          setTimeout(() => { if (!childError) emit('spawn'); }, 0);
          const fromSerial = nextPostSerial;
          /* A real child worker with piped stdio has non-TTY stdout/stderr (so
           * console.error is not coloured). This child shares the parent's
           * realm, so mirror that for the duration of its run. */
          const piped = Array.isArray(data && data.stdio) ? data.stdio.map(mode => mode === undefined || mode === null ? 'pipe' : mode)
            : typeof (data && data.stdio) === 'string' ? [data.stdio, data.stdio, data.stdio] : ['pipe', 'pipe', 'pipe'];
          /* The parent's own isTTY override (`_isTTY`), not the computed value:
           * isTTY follows the shell stage, and writing the computed value back
           * would pin it for every later command. */
          const savedTTY = internal.evaluate('[processObj.stdout && processObj.stdout._isTTY, processObj.stderr && processObj.stderr._isTTY]');
          /* The child shares this realm: its process.exit()/exitCode must not
           * become the parent's status (a real child is its own process). */
          const savedExit = internal.evaluate('[processObj.exitCode, processExitRequested]');
          /* executeLine starts a new terminal line (entrySeq += 1), and the
           * runtime only counts handles stamped with the current line. In a
           * browser the child is its own worker; here it shares the realm, so
           * the parent's handles (this ChildProcess included) would turn into
           * "background work" and the parent's entry could report finished
           * mid-run (jest's watchman probe ended `jest` before any test ran).
           * Hold the parent's line open while the child runs, then restore it.
           * The child's own line must not be held: a `node file` child settles
           * its line before returning, so a marker on it would deadlock.
           * A child that outlives its parent's line (a worker pool's process
           * the harness cannot kill) finishes later, maybe in the middle of
           * another command: entrySeq is only rewound if the child's own line
           * is still the current one. */
          /* The parent line is the one that owns this ChildProcess — it is in
           * kernelChildren already, still without a pid. Not simply the current
           * line: that may be a sibling child's (two spawns in flight). */
          sandbox.__harnessSpawnCommand = String(data && data.command);
          const parentSeq = internal.evaluate(`(() => {
            const pending = [...kernelChildren].filter(c => c.pid === undefined && !c._closed && !c._harnessClaimed);
            const owner = pending.find(c => basename(String(c.spawnfile)) === __harnessSpawnCommand) || pending[0];
            if (!owner) return entrySeq;
            owner._harnessClaimed = true;
            return owner.entrySeq;
          })()`);
          let childSeq = null;
          const runChildLine = line => {
            startingChildLine = true;
            let pending;
            try { pending = internal.executeLine(line); } finally { startingChildLine = false; }
            childSeq = internal.evaluate('entrySeq');
            return pending;
          };
          internal.evaluate(`pendingHostWork.set('harness-parent-${pid}', ${parentSeq});`);
          /* Give the parent its state back exactly once: when the child's line
           * finishes, or when the parent kills it. Only while the child's line
           * is still the current one (or it never started one: node -e runs
           * synchronously): a child that finishes late, mid-way through some
           * other command, must not write a stale exit status, TTY mode or line
           * number over it — it only drops its hold on the parent's line. A worker pool's child (Next's
           * jest-worker processChild) never finishes on its own; the pool ends
           * it with kill(). The harness cannot stop code running in this realm,
           * so a kill ends the child as far as the parent can tell (hold released,
           * 'exit' with the signal) and whatever it does later is dropped —
           * restoring then would clobber whichever command is running by then. */
          let released = false, killedWith = null;
          const release = () => {
            if (released) return;
            released = true;
            killChild.delete(pid);
            internal.evaluate(`pendingHostWork.delete('harness-parent-${pid}');`);
            if (childSeq !== null && internal.evaluate('entrySeq') !== childSeq) return;
            internal.evaluate(`if (processObj.stdout) processObj.stdout._isTTY = ${savedTTY[0] === undefined ? 'undefined' : JSON.stringify(savedTTY[0])}; if (processObj.stderr) processObj.stderr._isTTY = ${savedTTY[1] === undefined ? 'undefined' : JSON.stringify(savedTTY[1])};`);
            internal.evaluate(`processObj.exitCode = ${savedExit[0] === undefined ? 'undefined' : JSON.stringify(savedExit[0])}; processExitRequested = ${Boolean(savedExit[1])};`);
            if (childSeq !== null) internal.evaluate(`entrySeq = ${parentSeq};`);
          };
          if (!ipcChildren.has(pid)) {
            killChild.set(pid, signal => {
              if (released) return;
              release();
              killedWith = signal;
              setTimeout(() => { exitSignal = signal; emit('exit', null, code); }, 0);
            });
          }
          // A piped child's stdio is not a terminal; inherited stdio keeps following the shell.
          internal.evaluate(`${piped[1] === 'pipe' ? 'if (processObj.stdout) processObj.stdout.isTTY = false;' : ''} ${piped[2] === 'pipe' ? 'if (processObj.stderr) processObj.stderr.isTTY = false;' : ''}`);
          try {
            if (data && data.command === 'sh' && Array.isArray(data.args) && data.args[0] === '-c') {
              code = await runChildLine(data.args[1] || '');
            } else if (data && ['node', 'nodejs'].includes(data.command) && ['-e', '--eval', '-p'].includes(data.args && data.args[0])) {
              /* Evaluate node -e code directly. Going through runNode would call
               * settleEntryWork(), which waits for entry work to settle — but this
               * spawned child is itself referenced, so it would deadlock. */
              internal.evaluate('processObj.exitCode = undefined; processObj.argv = [processObj.execPath || "node", "-e"];');
              try {
                internal.evaluate(String(data.args[1]));
              } catch (exitFailure) {
                // process.exit(n) unwinds by throwing a sentinel; honor its code.
                if (exitFailure && exitFailure.__exit !== undefined) code = Number(exitFailure.__exit) || 0;
                else throw exitFailure;
              }
            } else {
              const line = [String(data && data.command)].concat(((data && data.args) || []).map(a => internal.shellQuote(String(a)))).join(' ');
              code = await runChildLine(line);
            }
          } catch (failure) {
            emit('stderr', String(failure && failure.message || failure) + '\n');
            code = 1;
            /* A command that cannot spawn rejects (like Node's ENOENT), rather
             * than resolving with a non-zero code — mirror spawn semantics. */
            childError = { code: 'ENOENT', message: String(failure && failure.message || failure) };
          } finally {
            release();
          }
          if (killedWith !== null) return; // already reported as killed
          // Let the WorkerChildProcess finish registering in kernelChildrenByPID
          // (it registers on the microtask after the kernelCall reply resolves)
          // before streaming child output, or the kernel-child messages are dropped.
          await new Promise(resolve => setTimeout(resolve, 0));
          /* Piped output belongs to the child's stdout/stderr streams only; it
           * must not also show up as the parent's terminal output (inherited
           * stdio stays in the parent's stream, as in Node). Only output from
           * before the next terminal line is the child's: a worker-pool child
           * that finishes during a later command (Next's jest-worker after
           * `next build`) used to take that command's whole output with it,
           * so `npm start` reported nothing at all. */
          const untilSerial = terminalLineStarts.find(serial => serial > fromSerial) ?? Infinity;
          const claimed = [];
          let write = 0;
          for (let read = 0; read < posts.length; read++) {
            const message = posts[read];
            const serial = message && typeof message === 'object' ? postSerial.get(message) : undefined;
            const mode = message && message.type === 'stdout' ? piped[1] : message && message.type === 'stderr' ? piped[2] : null;
            const ours = serial !== undefined && serial >= fromSerial && serial < untilSerial;
            if (ours && (mode === 'pipe' || mode === 'ignore')) { if (mode === 'pipe') claimed.push(message); continue; }
            posts[write++] = message;
          }
          posts.length = write;
          if (process.env.WEBNODER_HARNESS_CHILD_DEBUG && untilSerial !== Infinity) {
            console.error('[harness] child ' + pid + ' (' + String(data && data.command) + ') finished after a later terminal line; code ' + code + ', claimed ' + claimed.length + ' posts: ' + JSON.stringify(claimed.map(m => String(m.data)).join('').slice(-600)));
          }
          for (const message of claimed) emit(message.type, message.data);
          // Stream.push() delivers 'data' events asynchronously; wait a tick so
          // captureWorker's listeners receive the output before 'close' fires.
          await new Promise(resolve => setTimeout(resolve, 0));
          /* A forked child whose entry finished (its server keeps listening in
           * this shared realm) stays alive while its IPC channel is open, as in
           * Node; disconnect or kill ends it. */
          if (ipcChildren.has(pid) && code === 0 && !childError) {
            exitSignal = earlyIpcEnds.has(pid) ? earlyIpcEnds.get(pid) : await new Promise(resolve => heldIpcExits.set(pid, resolve));
          }
          earlyIpcEnds.delete(pid);
          if (ipcChildren.has(pid)) {
            internal.evaluate("if (typeof __harnessIpcSaved === 'object' && __harnessIpcSaved) { processObj.connected = __harnessIpcSaved.connected; processObj.send = __harnessIpcSaved.send; processObj.disconnect = __harnessIpcSaved.disconnect; __harnessIpcSaved = null; }");
            emit('disconnect');
          }
          ipcChildren.delete(pid); heldIpcExits.delete(pid);
          emit('exit', null, code);
        })();
        return true;
      }
      // Parent child.send() to an IPC child of this harness: deliver it to the
      // (shared-realm) child's process 'message' listeners. Other sends are
      // acknowledged without relaying.
      if (op === 'ipc') {
        reply(id, {});
        /* What the runtime's kernel-ipc handler does, minus its wait for the
         * per-process input-ready flag that only a real child worker sets. */
        if (data && ipcChildren.has(data.pid)) {
          sandbox.__harnessIpcMessage = data.message;
          setTimeout(() => internal.evaluate("(() => { const m = __harnessIpcMessage; try { processEvents.emit('message', m); } catch (e) { kernelUnhandled(e); } kernelMaybeIdle(); })()"), 0);
        }
        return true;
      }
      if (op === 'disconnect') {
        reply(id, {});
        /* From the parent (pid given) or from a child's process.disconnect(). */
        const pids = data && data.pid !== undefined ? [data.pid] : [...heldIpcExits.keys()];
        for (const held of pids) if (heldIpcExits.has(held)) heldIpcExits.get(held)(null); else if (ipcChildren.has(held) && !earlyIpcEnds.has(held)) earlyIpcEnds.set(held, null);
        return true;
      }
      reply(id, null, { code: 'ENOSYS', message: 'Unsupported virtual syscall in tests: ' + op });
      return true;
    } catch (failure) { reply(id, null, { code: 'ERR_KERNEL', message: String(failure?.message || failure) }); return true; }
  };

  internal.kernelPorts = kernelPorts;
  internal.kernel = kernel;
  internal.serveRemote = (port, handler) => { remoteServers.set(Number(port), handler); return { close: () => remoteServers.delete(Number(port)) }; };
  // Route every postMessage through the miniature kernel first.
  sandbox.self.postMessage = message => {
    if (message && typeof message === 'object' && kernel(message)) { pushPost(message); return; }
    pushPost(message);
  };

  const initial = Object.keys(internal.FS);
  internal.restore = () => {
    for (const key of Object.keys(internal.FS)) if (!initial.includes(key)) delete internal.FS[key];
    internal.evaluate("CWD = '/project'; SHELL.history.length = 0; SHELL.lastCode = 0;");
    posts.length = 0;
    terminalLineStarts.length = 0;
  };
  if (!options.keep) cached = internal;
  return internal;
}

/**
 * Boots the toolchain the way the host does: the same `init` message carries the
 * embedded pako, esbuild JS and (decompressed) esbuild WASM, and the worker mounts them
 * under /.webnoder/runtime/ together with the esbuild shim and the Rollup WASM build.
 */
export async function initToolchain(rt, options = {}) {
  const { readSite, scriptById } = await import('./embedded.mjs');
  const zlib = await import('node:zlib');
  const site = readSite();
  await rt.sandbox.self.onmessage({
    data: {
      type: 'init',
      files: {},
      versions: {},
      /* The floor budget matches a worker that never learned its origin quota.
       * Heavy framework rows pass a realistic one here, exactly like a hosted
       * page with a multi-gigabyte storage quota would. */
      limits: options.limits || {},
      embeddedPako: scriptById(site, 'pakoSource'),
      embeddedEsbuildBrowser: Buffer.from(scriptById(site, 'esbuildBrowser').trim(), 'base64').toString('utf8'),
      embeddedEsbuildWasm: new Uint8Array(zlib.gunzipSync(Buffer.from(scriptById(site, 'esbuildWasm').trim(), 'base64')))
    }
  });
  return rt;
}
