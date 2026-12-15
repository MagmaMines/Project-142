# Runtime developer guide

For host IDE integrations, start with [WEB_IDE_INTEGRATION.md](WEB_IDE_INTEGRATION.md)
and the [API reference](API_REFERENCE.md). The dependency-free project starter
is `/examples/web-ide.html`; the full SQL example is `/examples/index.html`.

This is a browser JS/WASM runtime with a tested compatibility subset, **not a
native Node replacement or a certified enterprise platform**. The IDE and SDK
share their worker/kernel sources. Do not patch generated bundles directly.

## Working on the runtime

Use Node 22 for the verification baseline. From `WebNoder/`:

```sh
npm ci
npm run doctor                  # read-only artifact diagnostics
npm run doctor -- --json         # structured, offline report; nonzero on failure
npm run typecheck               # public SDK declaration usage, pinned TypeScript
npm run check                   # source synchronization, syntax, DOM/static checks
npm test
npm run differential            # selected behavior compared against real Node
```

After source changes:

```sh
npm run build:runtime           # sync sources, build SDK, build HTML, sync artifact
npm run verify                  # generated sources, compatibility floor, tests
npm run deploy:stage            # public IDE + SDK + example deployment
npm run serve:static            # 0.0.0.0:8080; visit /examples/
```

[Browser support and evidence](BROWSER_SUPPORT.md) records what acceptance
runs have passed and how to reproduce them. Use `npm run e2e:browser-matrix`
to run the matrix; a missing browser fails rather than silently passing.

`npm run e2e:acceptance` runs the 13 browser suites **serially**: loading, ESM web-IDE
starter, workspace recovery, IDE launch/forms, SDK/IDE React + Express, SQLite
example, virtual sockets, configured Nuxt, processes, both Next.js build
templates and host portability. `--list` prints the ids and `--only id,id`
selects a subset. Set `WEBNODER_CHROMIUM` to an installed Chromium
executable when necessary.

Browser-test diagnostics (in `test/browser/helpers/launch.cjs`):

- console errors, warnings and page errors are forwarded to stderr as `[diag]`
  lines (`WEBNODER_BROWSER_DIAG=0` turns this off);
- IDE boot timeouts print a status dump, and visibility timeouts print the
  element's and the host iframe's ancestor chain with the computed styles that
  hide it;
- `WEBNODER_EMULATE_SINGLE_IMPORT_MAP=1` applies Firefox's import-map rule
  (one map per document, none after the first module load) in Chromium. On a development machine one option is:

```sh
npx playwright-core install --with-deps chromium
export WEBNODER_CHROMIUM="$(node -e 'console.log(require("playwright-core").chromium.executablePath())')"
npm run e2e:acceptance
```

Workflows live at the Git root, the only place GitHub runs them:

- `.github/workflows/runtime-verify.yml` (every push and pull request):
  typecheck, `npm run verify`, differential suite, staged-site header smoke,
  Chromium acceptance, and the Firefox/WebKit browser matrix.
- `.github/workflows/release-candidate.yml` (manual dispatch): verify,
  differential, framework matrix, standalone smoke, then uploads the
  integrity-checked internal candidate as an artifact. It publishes nothing.

Netlify deploys from the committed root `netlify.toml` (see
[DEPLOYMENT.md](DEPLOYMENT.md)); there is no second, CLI-driven deploy path.
CI configuration is not proof of a completed remote run; inspect the checks for
the pushed commit.

## Terminal workflow

Inside the browser runtime, not your host shell:

```sh
runtime doctor
runtime capabilities --json
npm install
npm run dev
npm run --if-present build
node server.js
node task.cjs &
ps
ports
which node
which ls
storage df
```

- Scripts locate the nearest `package.json`, run from that package directory,
  and expose `INIT_CWD`, `npm_package_json`, name/version,
  `npm_lifecycle_event`, `npm_lifecycle_script`, `npm_node_execpath`, and local
  bin directories on `PATH`. Caller environment/cwd are restored afterwards.
- Pre/main/post hooks run in order; a failed hook stops the lifecycle. Extra
  arguments go only to the main script. `--if-present` skips missing scripts.
- The package installer remains rooted at `/project`; nested script support
  does not claim complete npm workspaces installation or lifecycle fidelity.
- `&` uses isolated worker execution for supported commands. This shell is a
  POSIX-style subset, not bash; host binaries, native modules, arbitrary job
  control, and external OS sockets are unavailable.
- Diagnostics deliberately omit environment values and file contents. Inspect
  reports before sharing: ports and runtime state are still operational data.

## SDK: acknowledged filesystem operations

`writeFile`, `writeFileBytes`, `removeFile`, and `setFiles` now wait for the
canonical kernel filesystem to accept the mutation. Quota/path failures reject
with a code (for example `EFBIG`, `ENOSPC`, `EPERM`) without advancing the host
mirror. This acknowledges the VFS transaction, **not a durable disk commit**.
Do not mix an updated SDK with an old separately hosted kernel.

```js
const kernel = WebNoderKernel.create({ loading: false });
await kernel.whenReady();
try {
  await kernel.writeFile('config.json', JSON.stringify({ enabled: true }));
} catch (error) {
  console.error(error.code, error.message);
}
console.log(kernel.diagnostics());
```

`kernel.files` returns detached entry records; modifying a returned object is
not a filesystem mutation. Use the write APIs.

## SDK: bounded output and cancellation

```js
const controller = new AbortController();
const result = await kernel.run('node app.js', {
  signal: controller.signal,
  timeoutMs: 30_000,
  maxOutputChars: 1024 * 1024,
  onData: chunk => appendToTerminal(chunk.stream, chunk.data),
});
if (result.outputTruncated) console.warn('Captured output was truncated');
```

The output cap defaults to **1 Mi characters per stream**, retaining the tail;
0 disables capture. Streaming `onData` still receives live chunks. This bounds
SDK capture, not the host application's own terminal/history allocations.
The maximum configured cap is 16 Mi characters per stream.

**Submitted-command timeout or abort stops the entire kernel**, including other
processes and queued commands. Arbitrary PID-1 JavaScript cannot be safely
interrupted in place. Errors use `ETIMEDOUT` or `ABORT_ERR`; explicitly call
`start()` again when ready. Aborting while merely waiting for initial readiness
does not stop another caller's kernel. A timeout is no longer just a rejected
promise leaving orphan computation running.

## Workspace durability and recovery

See [WORKSPACE_RECOVERY.md](WORKSPACE_RECOVERY.md) for checkpoint APIs, revision
conflicts, previous-generation recovery, export/import, schema and limits.
The connected example includes **Stop & save checkpoint**, **Export workspace
backup**, and **Diagnostics** buttons. Checkpoints are explicit; an unsaved
SQLite insert is not promised to survive page closure.

## Framework and network boundaries

- JS/WASM esbuild/Rollup/Vite and selected React/Express paths have browser
  acceptance. There is no universal plugin, native addon, or package guarantee.
- The Nuxt acceptance fixture enables pages and `createMemoryHistory` because
  opaque srcdoc cannot own the host browser URL. Follow `DEV_WORKFLOWS.md`;
  arbitrary Nuxt defaults/history are not silently rewritten.
- Virtual HTTP, WebSockets and raw loopback/Unix-style IPC are supported subsets.
  These are not external native TCP/UDP or full OS backpressure/permissions.
- `events.once()` now returns the Node-style argument array, rejects on an
  emitter error, supports AbortSignal/EventTarget, and cleans up listeners.

## Release decision

A release gate should include unit/differential/browser results, supported
browser/device sign-off, threat modeling, independent security review,
supply-chain/license checks, soak/failure-injection campaigns, and a defined
persistence/SLO/support policy. See `ENTERPRISE_READINESS.md`. Do not use a
compatibility export count or this guide as an enterprise certification.

### Virtual HTTP deadlines and cancellation

`kernel.http(url, { timeoutMs: 5000, signal })` and `httpJson` accept normal
`RequestInit` fields plus `timeoutMs` (default 30,000 ms). The deadline includes
boot readiness and streamed body preparation; abort/deadline cleanup releases
host and frame routing entries without stopping the kernel. `timeoutMs: 0`
disables the host deadline, but the frame still applies its 10-minute safety
limit. Requests are limited to credential-free loopback URLs and 1 MiB bodies;
GET/HEAD bodies are rejected. Content types for string/FormData/URLSearchParams
bodies are inferred unless explicitly supplied. Cancellation stops waiting and
routing; it does not roll back server-side work already performed.

`waitForServer(port, { path, timeoutMs, intervalMs, signal })` uses one total
deadline, including each health request. Preview paths must be local paths, not
absolute/protocol-relative URLs; ports must be integers from 1 to 65535.
