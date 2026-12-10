# Browser runtime developer workflows

## Open the connected example

```sh
npm run serve:examples
# Open the displayed port, path /examples/index.html (default port 8090).
```

`examples/index.html` uses the SDK directly, not an embedded IDE/terminal HTML.
Click **Start container & install demo**, then **Run stack**. Its panels connect:

- a file selector/editor and Save → real Vite HMR;
- a command terminal, stdout/stderr and stdin;
- process/port events and process-tree Stop/Restart;
- a selectable-port sandboxed app preview;
- a GET/POST virtual HTTP client using `kernel.http()`;
- React → Vite dev proxy → Express → actual sql.js SQLite WASM;
- a background JS heartbeat writing a shared VFS file;
- SQLite database export/download.

The SQLite file survives process stop/restart in the current workspace, **not a
host-page reload or closing the tab**. Download it before closing. This is a
single-writer example, not a durable or authenticated database service.

## Observed browser results — 2026-11-28

Applications run inside browser workers. Host Node serves static SDK/example
files and drives Chromium; it does not run Express, Vite, Nuxt or SQL for the app.
VM smoke and native-host execution are not substituted for browser acceptance.

| Workflow | Versions | Result |
| --- | --- | --- |
| Connected example | Express 5.1.0, sql.js 1.17.0 WASM, Vite 6.4.6, React/React DOM 19.1.0, plugin-react 4.7.0 | PASS: UI writes parameterized SQL with Unicode and SQL-looking text, reads rows back, exports a real SQLite-header file, rejects invalid input with 400, runs a background JS task across subsequent commands, editor HMR, cyclic module live bindings, retains DB across process restart, SDK HTTP and process stop. |
| SDK and IDE full-stack regression | Vite 6.4.6, React 19.1.0, Express 5.1.0, ws 8.18.0 | PASS: Write/Read UI, Unicode VFS persistence, loopback aliases, XHR, WebSocket echo, nested dynamic imports, HMR, storage across preview reload. |
| IDE Run + embedded input | Express 5.1.0 | PASS: visible Run executes customized `npm run dev` and `predev` instead of a stale template entry; real keyboard input/textarea with live reload on, JS-owned form POST/Enter and links without document replacement, unhandled native form virtual navigation, preview reload, arrow-opened preview keyboard input. |
| IDE ZIP project | Express 5.1.0 | PASS: ZIP import → npm install → select server.js/Active file → Run → HTTP 5002; inherited-fd child writes a file read through Express. |
| Prior IDE dev workflow | Vite 7.3.7, React 19.2.4, plugin-react 5.1.0 | PASS: multi-file component/CSS rendering; separate Node and filesystem probes. |
| Private raw/HTTP sockets | Built-in net/http/worker_threads | PASS: real cross-worker raw Unix RPC and pre-connect writes, peer disconnect on termination; HTTP POST/Unicode, address collision, cleanup and close/rebind, without publishing socket names as preview ports. |
| Nuxt browser development fixture | Nuxt 4.4.8, pages enabled and explicit memory history | PASS: Vite/Nitro build, SSR HTTP 200, hydration before counter click, localStorage save, Nitro POST/GET Unicode file persistence, Vue template HMR preserving counter state. See the required configuration below. |

Unit/integration suite: **448/448 pass**. Differential snippets: **123/123 match
Node 22.22.3**. These are selected assertions, not all Node semantics or all apps.

The previous Nuxt failure was real. HTTP path binding and raw cross-worker
Unix IPC were missing; preview cycles were replaced by empty-export stubs.
Those paths are now implemented and tested. The earlier failed Nuxt runs remain
historical evidence, not passes. Native ESM graph aliases require a browser with
merging import-map support; the bridge probes it. Old-browser fallback retains
cyclic-graph limits.

### Nuxt's opaque-preview configuration

The passing app uses `pages: true`, `<NuxtPage />` in app/app.vue, a normal
app/pages/index.vue, and this app/router.options.ts:

```ts
import { createMemoryHistory } from 'vue-router';
export default { history: (base: string) => createMemoryHistory(base) };
```

This does **not** claim arbitrary Nuxt routing. The opaque preview cannot own the
host tab's URL/history; the default no-pages router's use of `about:srcdoc` is
not compatible. No new service-worker routing was added. Newer Nuxt/rolldown
versions and other browser engines remain separate acceptance work.

## Reproduce

Install repository dev dependencies. Provide `WEBNODER_CHROMIUM` or use installed
`@sparticuz/chromium`. Linux sandboxes may need Chromium's libraries in
`LD_LIBRARY_PATH` (this sandbox uses `/tmp/chromium-libs/lib`).

```sh
npm run e2e:example
npm run e2e:http-socket
npm run e2e:react-api
npm run e2e:react-api:ide
npm run e2e:ide-input
npm run e2e:nuxt-dev
node --test --test-concurrency=2 'test/*.mjs'
node tools/node-differential.mjs
```

Run heavy checks separately on memory-constrained machines. The Nuxt harness
waits through transient startup 503 responses and explicitly waits for hydration
before clicking SSR controls. Every assertion must pass for exit code zero.

For the full IDE:

```sh
node tools/serve-static.mjs 8087
```

Import a ZIP, then run `npm install` and `npm run dev` **in the IDE terminal**.
For plain Express, `node server.js` works. Use `node task.cjs &` for an isolated
background job. A successful background launch only acknowledges spawning;
check the server's listening/readiness and errors before treating it as ready.
Frontend relative `/api` requests can use the Vite proxy to a virtual backend
port, or the preview bridge can address an explicit loopback port.

Build marker: `2026-11-28-connected-sql-ipc` via `WebNoder.status().build`.

## Readiness limits

sql.js is a genuine SQLite WASM engine, not an implementation of every SQL driver
or `node:sqlite`. Real package/compiler integration does not make all polyfills
complete or enterprise-certified. See [ENTERPRISE_READINESS.md](ENTERPRISE_READINESS.md)
for data durability, browser, compilation, security and release gates that remain.

### IDE Run and form handling regression

The Express template launcher now runs the project’s `npm run dev` rather than hard-coding `node server.cjs`. Opaque preview renders and resets consistently grant `allow-forms`; CSP still blocks direct form navigation. The private bridge handles only unclaimed submit/link events after application handlers, preserving `preventDefault()` and in-flight form fetches. No new service-worker routing is required.

## Checkpoint/recovery and shell/API regressions

`npm run e2e:recovery` verifies actual Chromium IndexedDB, canonical worker
filesystem capture, binary/Unicode restore after host reload, independent-tab
revision conflicts, transaction abort rollback, explicit integrity failure and
previous-generation recovery, deletion tombstones, filesystem quota ACKs,
bounded output, and timeout/abort kernel shutdown. `e2e:example` now additionally
checks real SQLite rows after explicit checkpoint and full host reload/reinstall.
These are not physical-power-loss or multibrowser durability tests.

Unit tests also cover nearest-package npm lifecycle cwd/env/restoration and
`events.once` argument/error/abort cleanup. See `DEVELOPER_GUIDE.md` for build,
doctor, commands and cancellation semantics; `WORKSPACE_RECOVERY.md` for API
contracts, recovery and storage limits.
