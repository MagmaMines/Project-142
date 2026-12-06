# Runtime readiness: engineering evidence, not certification

This browser JS/WASM runtime is **not certified or proven enterprise-grade**.
Selected applications and regression tests do not establish universal Node.js,
npm, compiler, database, browser, security or operational compatibility. The
changes below harden concrete integration paths; they do not remove that limit.

## Changes verified in the connected application

- Shell `&` starts an isolated worker process rather than treating `&` as a Node
  argument or sharing PID 1's mutable module/process context. A background JS
  heartbeat continues while other terminal commands execute.
- Raw virtual loopback/Unix socket connections route across real browser workers
  through transferred MessagePorts. The kernel limits brokered connections to
  256; writes/chunks have an 8 MiB bound. Worker termination releases listener
  ownership and disconnects peers. This is not external/native OS networking,
  nor a complete TCP backpressure or OS Unix-socket permission implementation.
- HTTP Unix-domain endpoint routing, duplicate-bind checks, worker cleanup,
  close/rebind and Unicode POST bodies have separate browser acceptance.
- Preview cyclic module graphs use stable import-map aliases and native ESM live
  bindings where the browser supports merging import maps. That feature is
  probed rather than inferred from single-map support. Source budgets and a
  2048-module graph limit remain. Older-browser fallback still cannot faithfully
  instantiate arbitrary cyclic graphs. Other browser engines need acceptance.
- Preview sandbox permits JavaScript form-submit events. It remains opaque
  (no allow-same-origin), and CSP `form-action 'none'` blocks native form
  navigation; this is not a native form-post or framework server-actions promise.
- A real React/Vite → Express → sql.js WASM application exercises parameterized
  SQL, Unicode, input validation, process restarts, shared files, live edits,
  terminal commands and SDK HTTP/preview APIs.

## SQL support means sql.js, not every SQL driver

`examples/index.html` installs **sql.js 1.17.0** from npm and passes the installed
`sql-wasm.wasm` bytes to its initializer. This is actual SQLite compiled to WASM,
not a SQL parser mock and not a replacement shim for every database API.

```js
const fs = require('node:fs');
const initSqlJs = require('sql.js');
const SQL = await initSqlJs({
  wasmBinary: fs.readFileSync(require.resolve('sql.js/dist/sql-wasm.wasm')),
});
const db = new SQL.Database();
db.run('CREATE TABLE notes(text TEXT)');
db.run('INSERT INTO notes VALUES (?)', ['parameterized value']);
fs.writeFileSync('/project/data.sqlite', Buffer.from(db.export()));
```

The demo uses a single database writer. Its exported SQLite file survives
**process** restarts in the current runtime VFS. The example does not save the
workspace across closing/reloading the host page: download/export the database
first. It does not provide durable fsync, crash-consistent storage transactions,
WAL/multiwriter guarantees, encrypted backups, replication, RBAC, or remote
PostgreSQL/MySQL protocols. `node:sqlite`, `better-sqlite3` and native addons do
not become supported merely because sql.js works. Do not silently substitute
sql.js for APIs with different synchronous/lifecycle/transaction contracts.

## Nuxt integration boundary

The passing browser fixture uses Nuxt 4.4.8 with `pages: true`, a normal
`<NuxtPage />` root, and `app/router.options.ts`:

```ts
import { createMemoryHistory } from 'vue-router';
export default { history: (base: string) => createMemoryHistory(base) };
```

This is deliberate: opaque srcdoc previews cannot own the host tab's browser
URL/history. A default no-pages Nuxt router using `window.location.href` still
encounters the opaque preview's `about:srcdoc` URL. No service-worker routing,
native browser-history emulation, arbitrary Nuxt project compatibility, or newer
Nuxt/rolldown version support is implied. The fixture asserts actual hydration
before clicking the server-rendered button, so a click before hydration is not
mistaken for an event-handler failure.

## Compilation and polyfill limits

Selected real esbuild/Rollup/Vite JS/WASM paths are tested. Export census and
stub availability are not evidence of complete behavioral compatibility.
Native binaries/addons, arbitrary Vite/Nuxt/compiler plugin versions, remote raw
sockets, native ABI expectations, filesystem permissions, process scheduling,
resource exhaustion and all Node core semantics are not universally supported.
The SDK is intended here for trusted development projects, not as a hardened
multi-tenant execution boundary.

## Release gates still required

| Area | Required before an enterprise claim |
| --- | --- |
| Security | Threat model, independent review/penetration test, archive/parser fuzzing, dependency vulnerability review and hostile-project/resource-exhaustion tests. Browser workers alone do not provide enforceable per-project CPU/heap caps. |
| Supply chain | Reviewed licenses/SBOM, supported dependency lock strategy, signed reproducible artifacts and update/rollback policy. Root version pins do not freeze every transitive dependency. |
| Reliability | Soak, concurrency, memory-pressure, network-loss, cancellation, worker-crash and cold-start/recovery campaigns on supported browsers/devices. |
| Persistence | Explicit durable storage model, quota handling, crash recovery, migration, backup/restore, corruption tests and multiwriter policy. A SQLite export is not a durable database service. |
| Compatibility | Versioned supported-package/browser matrix with full app acceptance, not just package import or VM smoke. Keep unsupported capabilities explicit. |
| Operations | Authentication/authorization and isolation appropriate to the deployment; telemetry/privacy policy, incident response, support ownership and measurable SLOs. The demo is not an authenticated production backend. |

Reproducible commands and exact observed results are in [DEV_WORKFLOWS.md](DEV_WORKFLOWS.md).
