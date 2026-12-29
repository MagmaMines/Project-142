# Browser runtime API reference

Use this SDK to connect your own web IDE or host application to the WebNoder
browser runtime. This is a client-side JS/WASM runtime, **not a remote
execution REST service** and not full native Node. The public surface is
`WebNoderKernel` / `create()` from `webnoder` (types in
`o/embed/webnoder-kernel.d.ts`); it is proprietary, © Beyoneer XYZ team —
see [LICENSE](LICENSE) and [Terms of Service](TERMS_OF_SERVICE.md).

- [Web IDE integration walkthrough](WEB_IDE_INTEGRATION.md)
- [Embedding and adapters](EMBEDDING.md)
- [Recovery and checkpoint contract](WORKSPACE_RECOVERY.md)
- Authoritative types: `o/embed/webnoder-kernel.d.ts` (adapters:
  `o/embed/vite.d.ts`, `next.d.ts`, `server.d.ts`)
- [Host server adapters](#host-server-adapters-webnodervite-webnodernext-webnoderserver)
  for Vite, Next.js and Node servers

## Import and create

Self-host the two files in the same directory for browser ESM:

```js
import { create, capabilities, WorkspaceStore } from '/runtime/kernel.mjs';
// /runtime/webnoder-kernel.js must sit next to kernel.mjs.
const kernel = create({ autostart: false, storageNamespace: 'project-123' });
await kernel.start();
```

For the internal local SDK package use `import { create } from 'webnoder'` in
client-side code. For a classic script load `webnoder-kernel.js`, then use
`WebNoderKernel.create()`. Do not mix SDK versions in the same page: the browser
global registration is idempotent and the first loaded copy wins.

`create(options)` / `new WebNoderKernel(options)` accepts:

| Option | Contract |
| --- | --- |
| `files` | Initial file map; relative paths resolve under `/project`; text or `{ c, d }`/`{ content, directory }` entries; null deletes |
| `autostart` | Default true; false lets you restore an offline workspace before boot |
| `bootTimeoutMs` | Boot handshake deadline in ms, default 120000 (two minutes); lower it to fail fast when a strict host CSP (`script-src` without `'unsafe-inline'`) blocks the kernel's srcdoc bootstrap |
| `container` | HTMLElement or selector for the hidden runtime iframe, not the app preview |
| `limits` | `{ bytes, perFile, entries }` workspace budgets; not hard CPU/heap isolation |
| `network` | `{ allowedFetchDomains, corsProxy, useHostProxy }`; see EMBEDDING network policy |
| `hostFetch` | Optional host fetch implementation for allowed external requests; never expose privileged credentials to untrusted project code |
| `storageNamespace` | Stable, project-specific preview storage namespace; not a durable workspace checkpoint |
| `loading` | Default true; show the shared loading screen **inside mounted port-preview iframes only**. Never covers the host page. False opts out of SDK preview loading |
| `previewOrigin`, `previewSessionId` | Optional configured HTTP(S) preview origin/template; URL generation does not provision DNS, TLS, hosting, or a proxy |
| `profiler` | Boolean or `{ enabled, maxSpans }` |

`version` is the SDK version. `capabilities()` reports browser capabilities;
use `kernel.diagnostics()` for runtime support and warnings. A true browser
capability does not prove complete Node or framework support.

## Lifecycle and events

| API | Returns / behavior |
| --- | --- |
| `start()` | Promise of this kernel when booted; can restart a stopped instance, not a destroyed one |
| `whenReady()` | Promise of this kernel after readiness; handle rejection |
| `stop()` | Stops the whole runtime; synchronous, not a checkpoint operation |
| `destroy()` | Permanently tears down the instance; also destroy preview/inspector handles you own |
| `state`, `ready`, `ports` | Current state, ready boolean, copied array of listening virtual ports |
| `on(type, handler)` | Unsubscribe function; attach before boot to capture startup output |
| `off(type, handler)` | Remove handler and return this kernel |
| `diagnostics()` | Version/state/ports/boot steps (`bootPhases`)/pending counts/capabilities/support/warnings; no source file bodies or environment values |

Calls made while the kernel is `booting` wait for readiness. Calls that need a
running kernel (`run`, `kill`, `http`, `httpJson`, `waitForServer`, file writes,
`createWorkspaceBackup`) reject at once with `ERR_KERNEL_STOPPED` when the
kernel was never started (`autostart: false`) or was `stop()`ped, and with
`ERR_KERNEL_DESTROYED` after `destroy()`. They never wait for a `start()` that
may not come. `mountPreview` is the exception: before the first `start()` it
shows its loading screen and attaches once the kernel boots, so you can mount
the preview first. After `stop()`, `mountPreview()` and `handle.reload()`
reject with `ERR_KERNEL_STOPPED` (and `ERR_KERNEL_DESTROYED` after
`destroy()`) instead of showing the loading screen indefinitely.

Known events have typed payloads (`WebNoderEventMap`):

| Event | Payload |
| --- | --- |
| `state` | `{ state }` |
| `stdout`, `stderr` | `{ data }` strings; terminal output can include ANSI escapes |
| `question` | `{ data, pid? }`; an interactive input prompt |
| `questionend` | Empty object |
| `server` | `{ port, listening }`; fires for both open and close |
| `error` | `{ error }`; display safely, not with innerHTML |
| `exit` | `{ id, code, stdout, stderr }` for a completed submitted command |
| `files` | `{ files, versions? }` patches; null means deleted |
| `kernel-processes` | `{ processes }` with pid/ppid/state/command/cwd/ports |
| `preview-console` | `{ port, level, args }` |

Other protocol events may be forwarded with unknown payloads for forward
compatibility. Do not use private `_channel`, `_receive`, or `_files` fields as
an integration API. `beyoneer:ready` is a **window UI event** for completed
preview loads (`detail.phase: 'preview'`), not runtime boot readiness.

## Filesystem

| API | Contract |
| --- | --- |
| `writeFile(path, text)` | Promise `{ path }`; acknowledged canonical VFS write |
| `writeFileBytes(path, bytes)` | Promise `{ path }`; Uint8Array/ArrayBuffer/view or supported binary-wire string |
| `setFiles(map)` | Promise `{ files }`; **replaces** the workspace selection, not a patch. Missing host files are removed; do not call on every keystroke |
| `removeFile(path)` | Promise `{ path }`; recursively remove directory entries |
| `readFile(path)` | Text from host mirror, or null for missing/binary files. Text that happens to begin with the binary-wire marker `__WEBNODER_WASM64__:` is stored as bytes and read back unchanged |
| `readFileBytes(path)` | Uint8Array from host mirror, or null |
| `exists(path)` | Boolean from the host mirror |
| `files` | Detached copy of the host mirror, not a mutable live VFS |
| `normalisePath(input, { relativeTo? })` | Exported path normalizer |

Await mutations before running a dependent command. Acknowledgment is not a
durable disk commit. Worker-written files sync back asynchronously; mirror
reads are not an atomic checkpoint. Use `createWorkspaceBackup()` for a
canonical snapshot after quiescing writers. `/project/node_modules` and runtime
scratch space are dependency-owned; a project restore is not a dependency
installation restore.

## Commands, input, and stopping

```js
const unsubscribe = kernel.on('stdout', ({ data }) => terminal.write(data));
const result = await kernel.run('node task.cjs', {
  timeoutMs: 30000,
  maxOutputChars: 1024 * 1024,
  signal: controller.signal,
});
if (result.code !== 0) console.error(result.stderr);
unsubscribe();
```

`run(command, options)` resolves `WebNoderRunResult`: `{ code, stdout, stderr,
cwd?, outputTruncated }`. Nonzero shell exit is a resolved result; protocol,
timeout, and abort failures reject. A command that ends without a numeric exit
code reports `1` (`128 + n` when it was stopped by signal `n`, e.g. `143` for
`SIGTERM`), never `0`. Capture defaults to 1 Mi characters; max
is 16 Mi. `onData({ stream, data })` is an alternative streaming callback; do
not also print the same chunks from stdout/stderr events unless desired.

- `command` is a line for the runtime's POSIX-style shell (README →
  *Terminal*): quoting, `$VAR`/`$?`/positional expansion, `$(…)`, `$((…))`,
  pipelines, redirections including `2>&1`, here-documents and here-strings,
  `;`/`&&`/`||` lists, `sh script.sh`, `sh -c`, `source` and `set -e/-u/-x/-o
  pipefail`. A failing command inside a list sets `$?` and the list continues;
  a line that ends in a failure resolves with a nonzero `code` and the error on
  `stderr`. POSIX blocks work too: `if`/`for`/`while`/`until`/`case`,
  functions (`return`, `local`), `{ …; }`, `( … )`, `break`/`continue`, `read`,
  and redirections or pipes on a whole block. Common bash extensions work as
  well: arrays, brace expansion, `(( … ))`, `for ((…))`, `$'…'`, `<(…)`/`>(…)`,
  `pushd`/`popd` and aliases, plus `awk` and `od`. `select` and job control
  fail with an explicit error; run that logic in a `node` script.
- `run()` calls are queued and run one at a time, in call order, so each
  result carries only its own output: `Promise.all([kernel.run('a'),
  kernel.run('b')])` runs `a`, then `b`. While a call waits in the queue, its
  `signal` or `timeoutMs` (which counts the waiting time) rejects only that
  call, because nothing was started. Output that a background job (`cmd &`)
  writes while another command runs is credited to that command, as in a
  shared terminal. The SDK is not a full PTY.
- `run('node server.js')` resolves once the entry file has been evaluated and
  its startup work (pending fs calls, referenced timers, kernel calls) has
  settled. Listening servers, stdio and IPC do not keep it pending, so the
  server keeps serving while you run further commands. Tool CLIs that keep
  startup work running (watchers, dev servers such as `npm run dev`) can stay
  pending: append `&` (`run('npm run dev &')`) or do not await them, and use
  `waitForServer(port)` as the readiness signal.
- `sendInput(text)` forwards stdin byte for byte; send a newline when submitting a line. It throws `ERR_KERNEL_STOPPED` (or `ERR_KERNEL_DESTROYED`) when the kernel is not running instead of dropping the input. Like Node, a command reading stdin (a readline prompt, or `'data'` listeners on `process.stdin`) keeps running until it gets its input, closes the reader or exits, so `run()` resolves after the answer. Piped input (`echo x | node app.js`) ends with EOF.
- `npm install` keeps the versions an existing `package-lock.json` (v2/v3)
  pins while they still satisfy `package.json`, as npm does, so a project with
  a lockfile installs the same tree every time and is unaffected by new
  upstream publishes. Packages named on the command line, `npm update` and
  `--no-package-lock` resolve fresh; a lock entry outside the declared range,
  an unreadable lockfile or a v1 lockfile is ignored. `npm ci` installs the
  lockfile exactly and fails if it disagrees with `package.json`.
- Like npm, `npm install` leaves only the resolved tree on disk: installed
  packages the plan no longer contains (after `npm uninstall`, a dependency
  removed from `package.json`, or `--omit=dev`) are deleted, together with an
  empty `@scope` folder. Folders the installer did not create (no
  `.webnoder-package.json` receipt) are left alone.
- `kill(pid, signal = 'SIGTERM', { all? })` resolves a boolean acknowledging
  submission, not confirmed process exit. For all child processes use
  `kill(0, 'SIGKILL', { all: true })` and wait for relevant ports to close.
- `run` timeout/abort **stops the entire kernel once submitted**, because
  arbitrary JS cannot safely be interrupted in place. It is not per-command
  rollback. `timeoutMs` applies after submission, not to initial boot waiting.
  Call `whenReady()` first and handle boot failure separately.

## Virtual HTTP and preview

```js
await kernel.run('node server.cjs &');
await kernel.waitForServer(3000, { path: '/health', timeoutMs: 15000 });
const response = await kernel.http('http://localhost:3000/api/items', {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ name: 'Example' }), timeoutMs: 5000,
  signal: controller.signal,
});
const mounted = await kernel.mountPreview(iframe, { port: 3000 });
await mounted.reload('/');
// When replacing/unmounting this preview:
mounted.destroy();
```

| API | Contract |
| --- | --- |
| `http(input, init?)` | Promise `WebNoderHttpResponse`: `{ status, headers, bytes, body }`; status >=400 is not automatically rejected |
| `httpJson(input, init?)` | Parses JSON; rejects HTTP status >=400 and invalid JSON |
| `waitForServer(port, { path, timeoutMs, intervalMs, signal })` | Requires actual listen notification and a health response <500; a 404 counts as responsive, so choose a meaningful health path. Defaults: `path` `'/'`, `timeoutMs` 180 000 (3 min), `intervalMs` 250 |
| `mountPreview(iframe, { port, path, inspector, allowPorts })` | Promise `MountedPreviewHandle`; bridges app fetch/forms/assets/console/virtual sockets; do not set iframe.src to localhost. **The preview can only reach the port it was mounted on** — plus any extra sibling ports the embedder lists in `allowPorts` (WebSockets only; fetch/XHR stay on the mounted port) (see below) |
| `MountedPreviewHandle.reload(path?)` | Promise of the reloaded document/bridge |
| `MountedPreviewHandle.destroy()` | Dispose preview listeners/sockets/inspector attachment; does not kill the server or erase files |
| `resolvePreviewUrl(port, path?)` | Generate a URL for an existing configured routing setup; by itself not a substitute for mountPreview |
| `setNetworkConfig(network)` | Updates runtime external-network policy; does not make virtual ports real host ports |
| `setRegistries(registries)` | Replaces the private npm registry configuration (for example after SSO sign-in or a tenant switch); `null` restores the public registry. Returns the routing the kernel sees: `{ default, scopes, relay, lock }`, never credentials |
| `clearRegistryCredentials()` | Forgets cached registry credentials so the next request asks `registries.credentials` again (call on sign-out) |

`WebNoderHttpOptions` extends RequestInit with `timeoutMs`; default host deadline
is 30 seconds, including boot and bounded body preparation. Zero disables the
host deadline, but the frame retains its 10-minute safety bound. Signal abort
releases waiting/routing state **without stopping the kernel**; it does not
undo already executed server work. Only credential-free loopback HTTP(S) URLs
are accepted. Bodies are limited to 1 MiB; GET/HEAD bodies are rejected. Ports
must be integers 1–65535; preview paths must stay on the selected origin.

Use kernel.http for the **host IDE**. Within the **project preview**, use normal
relative `fetch('/api/...')` (or a configured Vite proxy to another virtual
port). The user's browser must not call a real localhost backend by mistake.
The loading screen lives inside the iframe until document resources load; this
is not a promise of arbitrary framework hydration/business readiness.

## Preview inspection, profiling, and cookies

- `createInspector()` returns `PreviewInspector`. `mountPreview` attaches one
  by default; pass `inspector: false` to disable or pass your owned inspector.
- **Port isolation (NTF-147):** a mounted preview can only ever reach the port it was mounted on. The sandboxed bridge refuses cross-port `fetch()`, `XMLHttpRequest` and `WebSocket` with a `TypeError` whose message says other ports are disabled — the SDK never attaches the host's cookie jar to a preview request (`credentials: 'omit'`; the document's own cookies, attached by the bridge, are the whole story). This is the default for every mount; the same rule is enforced in the IDE's in-page preview and popup bridges. An embedder that mounts a dev server which serves its live HMR channel on a separate port (Vite dev in middlewareMode does this) may pass that sibling port in `mountPreview`'s `allowPorts` (a plain array of port numbers, default `[]`) to let the preview open WebSockets there — fetch/XHR stay on the mounted port either way, so the sibling is socket-only, and the SDK still validates the WebSocket target against the permitted set before forwarding it to the kernel. The same-origin service-worker preview (loopback hosts, opt-in per browser in Editor settings) is the one mode where the URL decides which port is reached — every request and socket the page makes uses the URL's own authority.
- Inspector methods: `attach`, `detach`, `isAttached`, `ping`, `metrics`,
  `text`, `console`, `errors`, `networkFailures`, `query`, `dom`, `interactive`,
  `act`, `waitUntil`, `snapshot`, `destroy`. They are async where declared in
  the types; selectors/actions run through the preview agent, not direct
  cross-origin DOM access. These are DOM/telemetry snapshots, not pixel screenshots.
- `PreviewNotAttachedError`, `PreviewInspectionTimeoutError`, and
  `PreviewAgentUnavailableError` carry the corresponding `PREVIEW_*` codes.
- `startProfile({ maxSpans? })`, `getProfile()`, `stopProfile()` return profiler
  state/reports; timings are browser-worker spans, not host CPU accounting.
- Kernel cookie methods: `getPreviewCookies(port, path?, { includeHttpOnly? })`
  returns the Cookie header string; `setPreviewCookie(port, cookie, path?)`
  sets a document-style cookie; `clearPreviewCookies(port?)` clears one/all ports.
- `VirtualCookieJar` is an exported utility with `set`, `setDocumentCookie`,
  `getCookieHeader`, `getCookies`, `exportForBridge`, `clear`. Cookies are scoped
  to virtual ports; do not treat preview cookies as your host authentication.
- Cookie semantics: `Path`, `Expires`/`Max-Age` and `HttpOnly` (hidden from
  `document.cookie` in the preview) are enforced. `Secure`, `SameSite` and
  `Domain` are parsed but **not enforced**: each virtual port has one jar on
  loopback, so there is no cross-site context to apply them to. The SDK jar
  lives in memory for the kernel's lifetime. Only the IDE's service-worker
  previews persist cookies, in Cache Storage.

## Checkpoints and portable backups

1. Quiesce writers / flush your database. Stop child workers and wait for their
   ports to close; application-specific database flushing is your responsibility.
2. `createWorkspaceBackup({ paths?, includeDependencies? })` reads canonical
   `/project` records with SHA-256 integrity metadata; dependencies excluded by default.
3. `WorkspaceStore.save(key, backup, { expectedRevision })` is IndexedDB CAS.
   Zero is for a previously nonexistent key, not permission to overwrite.
4. `WorkspaceStore.load(key, { generation: 'current' | 'previous' })` returns a
   checkpoint or null. Deleted keys retain revisioned tombstones.
5. Create with `autostart: false`; call `restoreWorkspace(backup)` while
   idle/stopped, then `start()`. Reinstall dependencies if excluded.

Additional exports: `createBackup(files, { createdAt? })`, `validateBackup(input)`;
store methods `remove(key, { expectedRevision })`, `list()`,
`storageStatus({ requestPersistence? })`. See WORKSPACE_RECOVERY.md for formats,
size budgets, explicit rollback, and conflict handling. Checksums are not
signatures; browser storage can be evicted; explicit exports can contain secrets.

## Host server adapters (`webnoder/vite`, `webnoder/next`, `webnoder/server`)

These run in **your host's Node.js server or build config**, not in the
browser. They solve two hosting problems: sending the cross-origin isolation
headers (needed for `SharedArrayBuffer` and worker threads), and serving the
kernel and service worker from your own origin with no CDN. They have no
dependencies and are ESM-only.

All three accept the same `WebNoderIntegrationOptions`:

| Option | Default | Contract |
| --- | --- | --- |
| `coop` | `'same-origin'` | `'same-origin'` or `'same-origin-allow-popups'` |
| `coep` | `'require-corp'` | `'require-corp'` or `'credentialless'` |
| `corp` | `'same-origin'` | `'same-origin'`, `'same-site'` or `'cross-origin'` |
| `extraHeaders` | none | Extra headers merged into the isolation set; `null`/`undefined` values are skipped |
| `exclude` | none | Paths that get **no** isolation headers: a string (prefix match), RegExp, function `(pathname) => boolean`, or an array of these. Ignored by `webnoder/next` |
| `basePath` | `'/__webnoder__'` | Route prefix for the kernel; `'/'` or `''` serves it at the root |
| `kernelPath` | bundled `o/embed/webnoder-kernel.js` | File to serve as the kernel |
| `swPath` | bundled `o/site/coi-sw.js` | File to serve as the service worker |
| `serveRootKernel` | `false` | Also serve the kernel at `/webnoder-kernel.js` |

An unset (`undefined`/`null`) `coop`/`coep`/`corp` uses the default. Any other
value outside the list **throws** a `TypeError` with code
`ERR_WEBNODER_INVALID_OPTION` when the middleware, plugin or header set is
created, so a typo such as `coep: 'credentialles'` fails at startup instead of
quietly serving a different policy. Every response gets
`Origin-Agent-Cluster: ?1`.

Served routes (GET and HEAD only; any other method passes through to your app):

| Route | Cache-Control | Extra headers |
| --- | --- | --- |
| `{basePath}/webnoder-kernel.js` | `public, max-age=300` | isolation set, `X-Content-Type-Options: nosniff` |
| `/coi-sw.js` and `{basePath}/coi-sw.js` | `no-cache` | isolation set, `Service-Worker-Allowed: /` |

Files are read from disk and re-read when their size or mtime changes.

**Service worker messages.** The page that registered `coi-sw.js` can
`postMessage` these to `navigator.serviceWorker.controller`:

| Message | Effect | Reply |
| --- | --- | --- |
| `{ type: 'status' }` | Report the offline shell cache | `{ type: 'shell-status', cached, urls, version }` |
| `{ type: 'clear-cache' }` | Drop and refill the shell cache | `{ type: 'shell-cleared' }` |
| `{ type: 'clear-preview-cookies', port? }` | Clear persisted preview cookies for one port, or all | `{ type: 'preview-cookies-cleared' }` |
| `{ type: 'skip-waiting' }` | Activate a waiting worker version | none |
| `{ type: 'deregister' }` | Unregister the worker | none |

Messages are accepted only from in-scope window clients that are not preview
pages (`/__webnoder_preview__/…`, `?webnoder-preview=1`). Messages from
preview pages or out-of-scope clients are ignored without a reply. The worker
caches only in-scope GET navigations and static assets, never `fetch()`/XHR
calls, non-GET requests, `Authorization` requests or `no-store` responses (see
the README "Offline shell" section).

| Entry point | Export | Returns / behavior |
| --- | --- | --- |
| `webnoder/vite` | `webnoder(options)` (also default) | Vite plugin `webnoder:cross-origin-isolation`; covers both `vite dev` and `vite preview`. Does **not** affect a static build you deploy elsewhere |
| `webnoder/next` | `withWebNoder(nextConfig, options)` (also default) | Returns your config with a `headers()` that keeps your existing rules and appends WebNoder's. It sets headers only; it does not serve the kernel file |
| `webnoder/next` | `getWebNoderHeaders(options)` | The raw `headers()` rules: isolation headers on `options.source` (default `'/(.*)'`) plus a `/coi-sw.js` rule |
| `webnoder/server` | `createWebNoderMiddleware(options)` | `(req, res, next)` middleware for Express, Connect or plain `node:http`: serves the asset routes, otherwise sets isolation headers and calls `next()` |
| `webnoder/server` | `createWebAssetResponse(request, options)` | Web Fetch helper: a `Response` for an asset route, otherwise `null` (Next route handlers, Hono, Remix, SvelteKit hooks). One handler per distinct option set is reused, and the bundle is read once and re-checked for changes at most once a second |
| `webnoder/server` | `applyIsolationHeaders(res, options)` | Sets the isolation headers on one Node `ServerResponse` |
| all three | `getCrossOriginIsolationHeaders(options)` | The header map as a plain object |
| `next`, `server` | `resolveEmbedAssets()` | Absolute paths `{ embedDir, siteDir, kernelPath, swPath }` of the bundled assets |

```js
// vite.config.js
import { webnoder } from 'webnoder/vite';
export default { plugins: [webnoder({ exclude: '/api' })] };

// next.config.mjs (pair with createWebAssetResponse in a route handler to serve the kernel)
import { withWebNoder } from 'webnoder/next';
export default withWebNoder({ reactStrictMode: true });

// Express
import express from 'express';
import { createWebNoderMiddleware } from 'webnoder/server';
const app = express();
app.use(createWebNoderMiddleware());
```

Cross-origin isolation applies to the **whole page**: with `require-corp`,
every cross-origin image, script or iframe on an isolated page must send CORP
or CORS headers, or the browser blocks it. Use `exclude` for routes that do not
host the IDE. Use `coep: 'credentialless'` only where the browser supports it.

## Private npm registries and SSO

Full guide: [Private registries and SSO](PRIVATE_REGISTRIES_AND_SSO.md).

**`registries` option** (constructor or `setRegistries()`): `default` replaces
registry.npmjs.org for unscoped packages, `scopes` maps `@org` to a registry,
`credentials` is a function `({ registry, url, refresh }) => { token | basic |
username+password | headers, expiresAt }` or a map keyed by registry URL,
`relay` chooses whether this page or the kernel performs the request, and
`lock` makes the workspace's `.npmrc`, `npm_config_*` and `--registry` ignored.
Credentials stay in the host page: the kernel only receives URLs and routing.
Registries with credentials or on the page's own origin are relayed through
the page by default. A relayed request is a GET or HEAD under a configured
registry; on 401/403 the provider is asked once more with `refresh: true`.

```js
// Recommended: the server registry proxy plus the SSO session cookie.
const kernel = WebNoderKernel.create({ registries: { default: '/__webnoder__/registry/', lock: true } });

// Or a token from a browser SSO client (MSAL, Auth0 SPA, Okta Auth JS).
const kernel2 = WebNoderKernel.create({
  registries: {
    scopes: { '@acme': 'https://npm.pkg.example.com/' },
    credentials: async ({ refresh }) => ({ token: await sso.getAccessToken({ forceRefresh: refresh }) }),
  },
});
```

Inside the workspace, npm reads `~/.npmrc`, `/project/.npmrc` and
`npm_config_*` (registry, `@scope:registry`, `//host/path/:_authToken`,
`:_auth`, `:username` + `:_password`, `${ENV}` expansion), and supports
`npm config get|set|delete|list`, `npm login --auth-token`, `npm logout`,
`npm whoami`, `npm ping` and `--registry`. A registry chosen by workspace files
must be in the host's `allowedFetchDomains`.

| Entry point | Export | Returns / behavior |
| --- | --- | --- |
| `webnoder/registry-proxy` (also `webnoder/server`) | `createRegistryProxy(options)` | `{ handle(request), middleware, basePath }`. Read-only npm registry proxy at `/__webnoder__/registry`: `upstream`, `scopes`, server-side `credentials`, `authenticate` (required unless `allowAnonymous`), per-package `authorize`. `publicOrigin` sets the origin of rewritten tarball URLs (otherwise the request's own); `trustProxy` reads `X-Forwarded-Proto/-Host` and requires `publicOrigin`. Rewrites tarball URLs, streams tarballs and byte ranges, never forwards browser cookies, never replays tokens across origins, refuses writes (405) and forged tarball targets (404) |
| `webnoder/sso` (also `webnoder/server`) | `createOidcAuth(options)` | `{ handle, middleware, authenticate, getAccessToken, loginPath, discover }`. OpenID Connect Authorization Code + PKCE at `/__webnoder__/auth/login`, `/callback`, `/session`, `/logout` (POST, or GET from the same site; a cross-site GET gets a confirmation page). Each sign-in has its own state cookie, so parallel tabs work; server-side sessions (`store`), `allowedEmailDomains`, `allowedGroups`, `authorize`, `protect`, `keepTokens` with refresh |
| `webnoder/sso` (also `webnoder/server`) | `createJwtHeaderAuth(options)` | Verifies the signed assertion an SSO edge proxy forwards (`header`/`cookie`, `issuer`, `audience`, `jwksUri`). This is the SAML integration path |
| `webnoder/sso` (also `webnoder/server`) | `cloudflareAccess({ teamDomain, audience })`, `googleIap({ audience })` | Presets of `createJwtHeaderAuth` for Cloudflare Access and Google IAP |
| `webnoder/sso` (also `webnoder/server`) | `createJwtVerifier(options)` | JWS verification against a JWKS (RS/PS/ES 256-512, EdDSA; never `none` or HMAC; a token without `kid` is tried against every matching key) with issuer, audience, expiry, not-before and nonce checks |
| `webnoder/sso` (also `webnoder/server`) | `createMemorySessionStore()` | The default single-instance session store; pass a shared `{ get, set, delete }` store when running several instances |
| `webnoder/sso` | `decodeJwt`, `base64UrlEncode`, `base64UrlDecode`, `randomToken` | Low-level helpers |

```js
import express from 'express';
import { createWebNoderMiddleware, createOidcAuth, createRegistryProxy } from 'webnoder/server';

const oidc = createOidcAuth({ issuer: 'https://acme.okta.com', clientId: process.env.OIDC_CLIENT_ID, clientSecret: process.env.OIDC_CLIENT_SECRET, protect: true, allowedGroups: ['engineering'] });
const registry = createRegistryProxy({
  upstream: { url: 'https://acme.jfrog.io/artifactory/api/npm/npm/', token: process.env.ARTIFACTORY_TOKEN },
  scopes: { '@acme': { url: 'https://npm.pkg.github.com/', token: process.env.GITHUB_PACKAGES_TOKEN } },
  authenticate: oidc.authenticate,
});
const app = express();
app.use(oidc.middleware);        // sign-in routes, then a session gate for everything below
app.use(registry.middleware);    // /__webnoder__/registry/*
app.use(createWebNoderMiddleware());
```

## Error codes

Every error the SDK throws or rejects with has a stable `code`. Branch on
`error.code`; messages are for people and may be reworded between releases.
Argument errors are `TypeError`s; the rest are `Error`s. In TypeScript, use
`WebNoderError` and `WebNoderErrorCode` from `webnoder`.

```js
try { await kernel.run(cmd, { timeoutMs: 60_000 }); }
catch (error) {
  if (error.code === 'ETIMEDOUT') showTimeout();
  else if (error.code === 'ERR_KERNEL_STOPPED') offerRestart();
  else throw error;
}
```

### Arguments (TypeError for wrong types)

| Code | Meaning |
| --- | --- |
| `ERR_INVALID_ARG_TYPE` | A required argument has the wrong type (path, handler, command, iframe, files object, signal). |
| `ERR_INVALID_ARG_VALUE` | An argument has the right type but an unusable value (file record, HTTP method, GET/HEAD body, preview port/path, inspector port). |
| `ERR_OUT_OF_RANGE` | A numeric option is outside its range (`timeoutMs`, `maxOutputChars`, `intervalMs`). |
| `ERR_INVALID_PORT` | A virtual port is not an integer between 1 and 65535. |
| `EINVAL` | Invalid network or registry configuration (URL, scope, credentials). |

### Kernel lifecycle

| Code | Meaning |
| --- | --- |
| `ERR_KERNEL_BOOT_TIMEOUT` | The kernel frame did not report back in time: blocked sandboxed iframes or blob workers, or a strict host CSP. The message names the last boot step reached and `error.bootPhases` lists every step with its time (for example `kernel-hello`, `init-sent`, `runtime-worker-alive`). |
| `ERR_KERNEL_BOOT` | Starting the kernel failed before it was ready. |
| `ERR_KERNEL_FAILED` | The kernel entered the `failed` state; pending commands and requests reject with it. |
| `ERR_KERNEL_CRASHED` | The kernel's interactive process exited unexpectedly. |
| `ERR_KERNEL_STOPPED` | The call needs a running kernel, or the kernel was stopped while the call was pending. |
| `ERR_KERNEL_DESTROYED` | The instance was destroyed; create a new one. |
| `ERR_KERNEL_TIMEOUT` | An internal kernel request got no answer within 30 s. |
| `ERR_KERNEL_REQUEST` | The kernel rejected a request without a more specific code. |
| `ERR_CONTAINER_NOT_FOUND` | The `container` selector matched no element. |
| `ERR_NO_DOCUMENT_BODY` | The page has no `<body>` to host the kernel's asset decompressor. |
| `ERR_ASSET_DECOMPRESS` | The bundled asset decompressor failed or timed out. |

### Commands and filesystem

| Code | Meaning |
| --- | --- |
| `ABORT_ERR` | Cancelled through an `AbortSignal` (`name` is `AbortError`). For `run()`, the kernel is stopped so no orphan keeps running. |
| `ETIMEDOUT` | `run()` exceeded `timeoutMs` (the kernel is stopped). The message says how long ago the kernel last sent anything, how much output arrived and which processes were alive; `error.kernelSilentMs` and `error.processes` carry the same data. |
| `EPERM` | Writing outside `/project` and `/tmp`, or removing either root. |
| `EFBIG` | A request body or file exceeds its budget. |
| `ENOTCAPABLE` | Blocked by the host network policy (relay disabled, blocked target, blocked domain). |
| `ENETUNREACH` | The network policy does not allow this destination. |

### Virtual HTTP and preview

| Code | Meaning |
| --- | --- |
| `ERR_HTTP_STATUS` | `httpJson()` or the preview loader got HTTP >= 400; the error has `status` (and `response` for `httpJson`). |
| `ERR_INVALID_JSON` | `httpJson()` got a body that is not JSON; `cause` holds the parse error. |
| `ERR_HTTP_ORIGIN` | `http()` was given a URL that is not a loopback `http(s)` URL. |
| `ERR_HTTP_REQUEST` | The virtual HTTP request failed inside the kernel. |
| `ERR_PREVIEW_ORIGIN` | The preview origin is not a credential-free `http(s)` origin. |
| `ERR_PREVIEW_PATH` | A preview path tries to leave the virtual origin. |
| `ERR_PREVIEW_LOAD_TIMEOUT` | The preview document did not load within 60 s (iframe or CSP permissions). |
| `ERR_PREVIEW_CANCELLED` | A newer `reload()` or `destroy()` replaced this preview load. |
| `ERR_PREVIEW_DESTROYED` | The mounted preview was destroyed. |
| `ERR_PREVIEW_STORAGE_QUOTA` | Preview `localStorage`/`sessionStorage` exceeded 2 MiB. |
| `PREVIEW_NOT_ATTACHED` | `PreviewNotAttachedError`: no iframe is attached for that port. |
| `PREVIEW_TIMEOUT` | `PreviewInspectionTimeoutError`: the preview agent did not answer in time. |
| `PREVIEW_AGENT_UNAVAILABLE` | `PreviewAgentUnavailableError`: the preview document has no inspection agent. |
| `ERR_PREVIEW_INSPECTION` | The preview agent reported an inspection failure without a more specific code. |
| `ERR_INSPECTOR_DESTROYED` | The `PreviewInspector` was destroyed. |

### Workspace checkpoints (`WorkspaceStore`, backups)

| Code | Meaning |
| --- | --- |
| `ERR_WORKSPACE_BUSY` | Checkpoint or restore attempted while commands are running or the kernel is active. |
| `ERR_WORKSPACE_CONFLICT` | `expectedRevision` is stale: another tab saved first. Prompt; do not silently overwrite. |
| `ERR_WORKSPACE_REVISION` | `expectedRevision` is missing or invalid. |
| `ERR_WORKSPACE_INTEGRITY` | A stored checkpoint failed its checksum. Offer the previous generation explicitly. |
| `ERR_WORKSPACE_FORMAT` | A backup is not a valid WebNoder workspace backup. |
| `ERR_WORKSPACE_LIMIT` | A backup exceeds the file-count or size limits. |
| `ERR_WORKSPACE_PATH` | A backup contains a path outside the workspace. |
| `ERR_WORKSPACE_KEY` | Invalid checkpoint key. |
| `ERR_WORKSPACE_UNAVAILABLE` | IndexedDB is unavailable (private mode, policy, opaque origin). |
| `ERR_WORKSPACE_BLOCKED` | Another tab holds an older database version open. |
| `ERR_WORKSPACE_TRANSACTION` | The IndexedDB transaction aborted. |

### Runtime (Node-style) codes

Host requests that fail inside the runtime (`fs`, `http`, `child_process`,
`setFiles()`, `writeFile()`, backups) carry Node's own codes verbatim, e.g.
`ENOENT`, `EEXIST`, `EISDIR`, `ENOTDIR`, `EBADF`, `EACCES`, `EBUSY`,
`EADDRINUSE`, `ELOOP`, `EMFILE`, `EMLINK`, `ENAMETOOLONG`, `ENOTEMPTY`,
`ENOSPC`, `EROFS`, `ENOTSUP`, `ENOSYS`, `ECANCELED`, `EXDEV` and `EPERM`.
Branch on `error.code` exactly as you would for Node.

Errors from commands *inside* the runtime (`fs`, `child_process`, …) follow
Node's own codes (`ENOENT`, `EACCES`, `ERR_NOT_SUPPORTED`, …) and reach you as
output and exit codes of `run()`, not as SDK exceptions.

## Error handling checklist

- `ABORT_ERR` / `ETIMEDOUT`: distinguish HTTP cancellation from whole-kernel
  command cancellation before deciding whether to restart.
- `EFBIG` / `ENOSPC`: surface workspace/request budget errors; do not update the
  editor's saved indicator until the acknowledged write resolves.
- `ERR_WORKSPACE_CONFLICT`: prompt reload/export/explicit merge; do not silently
  retry with the latest revision and overwrite another tab.
- `ERR_WORKSPACE_INTEGRITY`: show recovery UI; previous-generation recovery is
  an explicit user action, not a silent fallback.
- Missing native modules/OS commands/raw external sockets are unsupported
  capabilities, not something docs or a wrapper can turn into a full OS.

---

Node.js® is a registered trademark of the OpenJS Foundation. WebNoder is an
independent Node.js-compatible runtime and is not affiliated with or endorsed
by the OpenJS Foundation. See [LEGAL.md](LEGAL.md).
