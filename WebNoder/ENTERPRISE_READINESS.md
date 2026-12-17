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

## Additional API, shell and developer-experience hardening

- SDK filesystem mutations acknowledge canonical VFS acceptance; quota rejection
  does not falsely update the host mirror. The returned `files` entries are detached.
- Versioned/checksummed workspace exports, IndexedDB atomic head/previous updates,
  revision CAS across tabs, explicit recovery, and deletion tombstones are available.
  They do not establish crash-safe multiwriter SQL or physical power-loss durability.
- Command capture is bounded, and submitted-command timeout/AbortSignal stops
  the kernel to prevent orphan execution. This is whole-kernel cancellation,
  not independent per-command OS signals or hard per-project CPU/heap limits.
- npm lifecycle scripts use the nearest manifest/package cwd, local-bin PATH and
  lifecycle environment with restoration after hooks. The installer remains rooted
  at /project; full npm-workspaces and native lifecycle behavior are not claimed.
- `events.once` now supports Node-style argument arrays, error rejection,
  AbortSignal/EventTarget, and listener cleanup.
- Structured runtime/host diagnostics, developer/recovery guides, deterministic
  build commands and actual Git-root verification/browser CI were added. Remote
  CI execution must still be confirmed after pushing.

## Deployment and startup hardening

- The SDK example uses a relative asset URL, including under repository URL
  prefixes. Netlify stages an explicit public-file allowlist: IDE, SDK, example,
  isolation worker, headers and legacy-link redirects. Missing SDK URLs are not
  hidden behind an HTML SPA fallback. See `DEPLOYMENT.md`.
- The shared pixel-logo loading component displays only inside port-preview
  iframes, including app documents served by the service worker. It never covers
  the IDE or SDK host page. Stage percentages never advance themselves to
  success; document load/bridge attachment completes preview loading, not
  arbitrary application hydration. Failure, dismissal and SDK opt-out have
  browser acceptance. The uncached offline IDE response is a plain error.
- Host IDE integration now includes a public-ESM starter with no project npm
  install, typed events and cookie helpers, API/integration guides, and a
  checksummed private SDK candidate with ESM/types/adapters/docs/examples.
  This is not a public release or an authenticated remote execution API.
- The offline cache fallback awaits each candidate instead of treating the
  first `Cache.match()` promise as a successful result. An uncached offline
  navigation returns an explicit 503 error screen, not false readiness.

These are scoped reliability/UX improvements, not an enterprise assurance claim.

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

The SDK now has opt-in versioned IndexedDB checkpoints; see `WORKSPACE_RECOVERY.md`. The example’s Stop & save checkpoint button quiesces writers and can restore SQLite and source after a full host reload. Unsaved writes still have no host-close durability guarantee.

The demo uses a single database writer. Its VFS export survives process
restarts; explicit IndexedDB checkpoints can additionally restore a saved
workspace after host reload. Changes after the last checkpoint are not saved
automatically. Browser storage can still be evicted/cleared; download/export
backups. This does not provide durable fsync, crash-consistent SQL transactions,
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
| Supply chain | Legal review of the generated third-party notices and an update/rollback policy. Done: notices for every embedded component are generated and audited in CI; builds are reproducible with SHA-256 manifests; every release candidate ships a CycloneDX 1.5 SBOM (`webnoder.cdx.json`) and Sigstore-signed SLSA build-provenance and SBOM attestations, checked with `gh attestation verify` ([DEPLOYMENT.md](DEPLOYMENT.md#verifying-a-release-candidate)); and `npm install` honours `package-lock.json` so a project's dependency tree can be pinned. |
| Reliability | Soak, concurrency, memory-pressure, network-loss, cancellation, worker-crash and cold-start/recovery campaigns on supported browsers/devices. |
| Persistence | Explicit durable storage model, quota handling, crash recovery, migration, backup/restore, corruption tests and multiwriter policy. Explicit SDK IndexedDB checkpoints add transactional snapshot storage, revision conflicts, integrity checks and one previous generation. They are not automatic SQL durability or a durable remote database service. |
| Compatibility | Versioned supported-package/browser matrix with full app acceptance, not just package import or VM smoke. Keep unsupported capabilities explicit. |
| Operations | Authentication/authorization and isolation appropriate to each customer's deployment, a privacy policy and an incident-response runbook. Done: support severities, response targets and supported versions are defined in [SUPPORT_AND_SLA.md](SUPPORT_AND_SLA.md); the runtime sends no telemetry. The demo is not an authenticated production backend. |

Reproducible commands are in [DEPLOYMENT.md](DEPLOYMENT.md#building-from-source); browser results and run history are in [BROWSER_SUPPORT.md](BROWSER_SUPPORT.md).

## Browser support evidence

See [BROWSER_SUPPORT.md](BROWSER_SUPPORT.md) and `BROWSER_TEST_RESULTS.json`.
Support claims are evidence-based: README stars require complete recorded
acceptance runs — never a skipped suite or a user-agent guess.

## Licensing and terms

WebNoder is **proprietary**: © Beyoneer XYZ team, all rights reserved. Every
use needs a signed license agreement ([LICENSE](LICENSE),
[LICENSING.md](LICENSING.md)); support plans and SLAs are in
[SUPPORT_AND_SLA.md](SUPPORT_AND_SLA.md). Hosted pages are covered by the
[Terms of Service](TERMS_OF_SERVICE.md). Bundled third-party components keep
their own permissive licenses; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)
(generated and audited in CI by `tools/third-party-notices.mjs --check`).
Trademarks, copyright and takedown notices: [LEGAL.md](LEGAL.md).
