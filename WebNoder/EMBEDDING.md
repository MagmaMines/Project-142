# Embedding the WebNoder kernel in your own web IDE

**New integration?** Follow [WEB_IDE_INTEGRATION.md](WEB_IDE_INTEGRATION.md), try
`/examples/web-ide.html`, and keep [API_REFERENCE.md](API_REFERENCE.md) open.
`npm run release:candidate` now includes a complete private local SDK package
with ESM, types, adapters, docs, and examples under `dist/webnoder-candidate/sdk`.

WebNoder ships as a single-file IDE, but the runtime inside it — virtual
filesystem, Node-compatible worker runtime, streamed npm installer, virtual
HTTP servers — does not require that IDE. **`o/embed/webnoder-kernel.js` is one
file you can drop into your own HTML/CSS interface**, with no build step and no
other files from this repository:

```html
<script src="webnoder-kernel.js"></script>
<script>
  const kernel = WebNoderKernel.create();
  kernel.whenReady().then(async () => {
    await kernel.writeFile('app.js', "console.log('hello from someone else\\'s IDE');\n");
    const run = await kernel.run('node app.js');   // { code: 0, stdout: "hello…\n", stderr: '' }
  });
</script>
```

Everything runs in the visitor's browser. There is no server, no WebSocket
backend, no native binary download. The bundle is approximately 7 MiB (check the current build output) because it carries the same runtime the IDE carries: the worker
runtime (1.17 MiB), the frame kernel (23 KB), pako (46 KB) and the esbuild
wasm/browser pair used to run ESM and TypeScript. It is generated from the
application's own sources, so it cannot drift from them — `npm run check`
fails the build if it does, and `test/embed.test.mjs` pins the payload
byte-for-byte.

A complete working example — a third-party-style page with its own editor,
console and run buttons that installs an npm package and starts a dev server —
lives at `test/embed/index.html`. `npm run embed:e2e` drives it headless
(see **What is actually tested** below).

---

## API

`WebNoderKernel.create([options])` → `kernel`. The global is frozen and carries
`version`, `create`, `WebNoderKernel`, `VirtualCookieJar`, `normalisePath` and
`capabilities()`.

Options:

| option       | type    | meaning                                                                 |
|--------------|---------|-------------------------------------------------------------------------|
| `files`      | object  | initial files: `{'/project/app.js': '…'}` (strings, `{content}` or `{directory: true}`; `null` removes) |
| `container`  | element or selector | where the hidden kernel iframe goes (default `<body>`)        |
| `limits`     | object  | `{bytes, perFile, entries}` workspace budget overrides                  |
| `autostart`  | boolean | boot immediately (default `true`)                                       |
| `bootTimeoutMs` | number | boot-handshake deadline in ms (default `120000`); set lower to fail fast when a strict host CSP blocks the kernel bootstrap |

### Lifecycle

- `kernel.start()` — boots the kernel; resolves when ready. Called automatically unless `autostart: false`.
- `kernel.whenReady()` — promise that resolves when the runtime accepts commands.
- `kernel.destroy()` — terminates every process, server and timer, removes the hidden frame, rejects pending work. Commands afterwards reject.
- `kernel.state` — `idle` → `booting` → `ready` → `stopped`/`destroyed`/`failed`.
- `kernel.ports` — array of virtual ports with a listening server.

### Files

- `kernel.writeFile(path, content)` — writes a text file; parent directories are created. Relative paths resolve inside `/project`.
- `kernel.writeFileBytes(path, bytes)` — writes binary content (`Uint8Array`, `ArrayBuffer`, typed array, or base64 string). Read it back with `readFileBytes`.
- `kernel.removeFile(path)` — removes an entry.
- `kernel.setFiles(map)` — replaces the whole filesystem.
- `kernel.readFile(path)` / `kernel.exists(path)` — read the client-side mirror. The mirror updates when your programs write files (`fs.writeFileSync` inside `node` fires a `files` event the client applies). `readFile` returns text content, or `null` for binary files; use `readFileBytes(path)` to retrieve the raw bytes of any file (it decodes the base64 record that binary content is stored as).

Only `/project` and `/tmp` exist. Anything else — `/etc/passwd`, `C:\…`, a bare
`../escape` — normalises and then throws an `Error` with `code: 'EPERM'`
before a message is even sent. The kernel would reject it anyway; the client
fails fast with a name you can branch on.

### Commands

- `kernel.run(command, [{timeoutMs, onData}])` → `{code, stdout, stderr, cwd}`.
  Runs in a Node-compatible shell: `node file.js`, `node -e "…"`, `npm install`,
  `pnpm`, `yarn`, `bun`, `bunx`, `npm run …`, `npx …`, `ls`, `cat`, `mkdir`,
  `echo`, pipes and redirects work.
  Output streams through `onData({stream: 'stdout'|'stderr', data})` and the
  `stdout`/`stderr` events while the promise is pending.
  `run('node server.js')` **resolves once the entry file is evaluated** and its
  startup work has settled, even if the program keeps a server listening — the
  server keeps serving while you keep running commands. Dev-server CLIs
  (`npm run dev`) can stay pending while they watch files: start them with `&`
  or without `await`, then use `waitForServer(port)`.
- `kernel.sendInput(text)` — stdin for a program that is reading (prompts, REPLs).
- `kernel.kill(pid, signal?, options?)` — sends a signal to a process. Pass `{ all: true }` as the third argument to kill every virtual process (the shell, pid 1, is never killed — use `stop()`/`destroy()` for that).

### Preview Mounting & Inspection

- `kernel.mountPreview(iframe, { port, path, inspector })` → `{ port, path, inspector, reload, destroy }` —
  fetches HTML and local scripts/stylesheets from the virtual server on `port`,
  mounts a sandboxed `srcdoc` preview frame (`allow-scripts` + strict CSP),
  bridges virtual `fetch`/cookies/WebSocket/HMR over `MessageChannel`, and attaches
  a `PreviewInspector`.
  Preview `fetch` and XMLHttpRequest (including Axios's XHR adapter) can call a
  separate local runtime backend, e.g. React/Vite on `5173` can request
  `http://localhost:5000/api/items` from Express on `5000`. Loopback aliases
  `127.0.0.1`, `0.0.0.0`, and `[::1]` are supported. These target **virtual
  runtime servers**, not services on the viewer's computer. Relative `/api/...`
  requests stay on the preview port, so configure a Vite proxy when using that
  pattern. Arbitrary external origins remain blocked in sandboxed previews.
- `WebNoderKernel.PreviewInspector` / `kernel.createInspector()` — opt-in structured
  DOM/console/error/network/layout inspector (`attach`, `detach`, `ping`,
  `waitUntil`, `metrics`, `text`, `console`, `errors`, `networkFailures`, `query`,
  `dom`, `interactive`, `act`, `snapshot`, `destroy`) communicating via `MessageChannel`
  over both `srcdoc` previews and same-origin service-worker previews (`o/site/coi-sw.js`)
  without `eval`.

### Preview Web Storage

Sandboxed `srcdoc` previews receive virtual `localStorage` and `sessionStorage`;
native storage would throw because the preview has an opaque origin. `getItem`,
`setItem`, `removeItem`, `clear`, `key`, `length`, and named property access work
synchronously. Each area has a conservative 2 MiB serialized-data limit.

The IDE scopes data by project ID and virtual port. Local data is persisted in
namespaced host storage; session data lasts for the host page session. Preview
reloads retain both. In SDK integrations, pass a stable, project-specific
`storageNamespace` to `WebNoderKernel.create()` to retain local data across kernel
recreation; otherwise it is scoped to the generated preview session. The preview
cannot read the host IDE's unrelated storage keys. If host storage is blocked or
full, a warning is logged and an in-memory copy is retained for this host page.
This does not implement IndexedDB, cross-frame `storage` events, or a guarantee
of durable writes before a tab is abruptly closed.

### Opt-in Runtime Profiler

- `kernel.startProfile(options)` / `kernel.getProfile()` / `kernel.stopProfile()` —
  zero-overhead-when-inactive profiler capturing host, frame-kernel, and worker spans
  (boot, gunzip, commands, npm installs, esbuild transforms, virtual HTTP, filesystem
  sync, worker/thread lifecycle) with per-span aggregates (`count`, `totalMs`, `minMs`,
  `maxMs`, `avgMs`, `p95Ms`).

### Host Bundler & Server Adapters

Zero-dependency ESM adapters ship in `o/embed/` and via `package.json` `exports`:

- `webnoder/vite` (`o/embed/vite.mjs`) — `webnoder(options)` Vite plugin adding COOP/COEP
  headers and serving `/__webnoder__/webnoder-kernel.js` and `/coi-sw.js` locally.
- `webnoder/next` (`o/embed/next.mjs`) — `withWebNoder(nextConfig, options)` /
  `getWebNoderHeaders(options)` injecting Next.js `headers()` isolation rules.
- `webnoder/server` (`o/embed/server.mjs`) — `createWebNoderMiddleware(options)` for
  Express/Connect/Node HTTP and `createWebAssetResponse(request, options)` for Web Fetch handlers.

### Virtual HTTP

Programs listen on the kernel's in-page loopback. No real port is opened — a
browser cannot — but inside the kernel, `http.createServer().listen(5173)`
works, and the host page talks to it:

- `kernel.http('http://localhost:5173/path', {method, headers, body})` → `{status, headers, body, bytes}`
- `kernel.httpJson(url)` — same, parsed.
- `kernel.waitForServer(port, {path, timeoutMs, intervalMs})` — polls until a dev server answers; use it after `run('npm run dev')`-style commands.
- the `server` event fires `{port, listening}` when a program binds or unbinds a port.

### Events

`kernel.on(type, handler)` → unsubscribe function. Types: `stdout`, `stderr`,
`server`, `exit` (`{id, code, stdout, stderr}`), `files`, `state`, `error`,
`question`/`questionend` (a program is reading stdin), plus kernel messages
such as `pkgprogress` and `kernel-processes` passed through as-is.

### Probing

`WebNoderKernel.capabilities()` reports `worker`, `blob`, `iframe`,
`webassembly`, `serviceWorker`, `crossOriginIsolated`, `decompressionStream` —
check it before offering a Run button on an odd browser. `decompressionStream`
tells you whether the esbuild wasm decompresses on the fast path or falls back
to the bundled pako iframe.

---

## What a dev-server integration looks like

```js
const kernel = WebNoderKernel.create();
await kernel.whenReady();

await kernel.writeFile('package.json', JSON.stringify({
  name: 'demo', private: true, type: 'module',
  scripts: { dev: 'vite --port 5173' }, dependencies: { vite: '6.4.6' },
}, null, 2) + '\n');
await kernel.writeFile('index.html', '<h1 id="app">booting</h1><script type="module" src="/src/main.js"></script>');
await kernel.writeFile('src/main.js', "document.querySelector('#app').textContent = 'ready';\n");

await kernel.run('npm install');                 // streamed from registry.npmjs.org
kernel.run('npm run dev').catch(() => {});       // not awaited: may stay pending while vite watches
const response = await kernel.waitForServer(5173);
// response.body is the served HTML — render it in your own preview pane,
// rewrite asset URLs through kernel.http(), or just show the status.
```

If you want a live preview like the IDE's, you have two options: request each
asset with `kernel.http()` and build a `srcdoc` page from the bytes (the IDE's
approach — see `#previewBridgeSource` in `o/site/index.html`), or render only
data and keep your own DOM. There is no service worker in the embed; that part
of the IDE is not included.

---

## What you do NOT get

Stated as code, not as prose — each of these throws a **named error**, so your
UI can catch and explain it:

- **No external raw TCP/UDP.** `net`, `tls`, `http2` and `dgram` work between
  programs inside the kernel (virtual loopback: servers, clients, TLS with SNI
  and ALPN, UDP). A socket to any outside host fails with `ENOTSUP` ("Raw
  outbound TCP is unavailable in browser-only mode"). Inside programs, network
  access is limited by the kernel's own policy to `https://registry.npmjs.org`
  (npm installs) plus any private registries you configure; other hosts are
  blocked by that CSP, not by reachability.
- **No native addons.** `require('*.node')` and `process.dlopen` throw
  `ENOSYS`. There is no native Node.js inside the page.
- **No real ports.** Nothing outside the page can connect to your "server",
  and it cannot bind on the visitor's machine. Only `kernel.http()` (and your
  code) can reach it.
- **No unknown binaries.** `python`, `git`, `make` are not present:
  `run('python …')` exits non-zero with `Unknown command: python` on stderr;
  spawning them from Node code fails with `ENOENT: No browser executable named …`.
- **Crypto gaps are explicit.** TLS servers (`https.createServer`,
  `tls.createServer`) work on the virtual loopback, `X509Certificate` parses
  PEM/DER, RSA-PSS signatures work and `generateKeyPairSync` creates
  `rsa`/`ec`/`ed25519`/`x25519` keys. Not provided: synchronous `rsa-pss`/DSA
  key generation and encrypted PEM, which throw `ERR_CRYPTO_OPERATION_FAILED`
  or `ERR_OSSL_UNSUPPORTED` rather than returning wrong bytes. The measured
  matrix is in [NODE_COMPATIBILITY_REPORT.md](NODE_COMPATIBILITY_REPORT.md).
- **Process limit: 8** including the shell. The ninth spawn fails with
  `EAGAIN: Virtual process limit reached`.
- **Virtual request bodies ≤ 1 MiB, responses ≤ 8 MiB** between your page and
  a virtual server.

For npm there are install budgets (64 MiB compressed / 256 MiB unpacked per
package, 512 MiB per graph) and a workspace budget (64 MiB / 20,000 entries by
default, override with the `limits` option). Exceeding them fails with `ENOSPC`
/ `EFBIG` messages, not a crash.

---

## Security model

- The kernel runs in a **sandboxed iframe (`allow-scripts` only)** — an opaque
  origin. Project code cannot reach your page's DOM, cookies, `localStorage`
  or `IndexedDB`; the only bridge is a private `MessagePort`.
- The iframe carries its own CSP (`script-src 'unsafe-inline' 'unsafe-eval'
  'wasm-unsafe-eval' blob:; worker-src blob:; connect-src
  https://registry.npmjs.org; …`), and **the kernel's policy — not yours —
  constrains project code**. However, the kernel bootstrap is an inline script
  inside a `srcdoc` iframe, and `srcdoc` documents **inherit the host page's
  CSP** (sandboxing does not change that; measured in Chromium: a host serving
  `script-src 'self'` without `'unsafe-inline'` blocks the bootstrap and the
  kernel never boots). If your embedding page ships a strict `script-src`,
  allow inline scripts there (e.g. add `'unsafe-inline'`), or scope the
  directive so it does not restrict the document that creates the kernel.
  Set `bootTimeoutMs` if you want a fast, explicit failure instead of the
  120 s default when a host CSP or browser policy blocks the bootstrap.
- **Your page's CSP does not need `unsafe-eval`.** The client code never
  evaluates anything in your page. On engines without `DecompressionStream`
  without `DecompressionStream` the esbuild wasm is gunzipped inside a second
  sandboxed iframe running the bundled pako — still outside your policy.
- `destroy()` terminates every Worker, timer and virtual server; nothing keeps
  running afterwards.

---

## Hosting requirements

- Serve `webnoder-kernel.js` from any static host, same-origin with your page
  (a plain `<script src>`), or inline it — the bundle contains no raw
  `</script`, `<`, `>` or `&`, so it is safe to paste inside a `<script>`
  element.
- **Cross-origin isolation is not required, but recommended.** The embed boots
  and runs without COOP/COEP (that is how the E2E below is tested). With them
  the page gets `SharedArrayBuffer`, so `worker_threads` share real memory and
  synchronous `child_process` calls (`execSync`, `spawnSync`, `execFileSync`)
  work; without them those calls fail with `ERR_NOT_SUPPORTED` and shared
  memory is emulated. See [DEPLOYMENT.md](DEPLOYMENT.md) for the headers.
- `file://` works for the kernel itself, but npm installs need
  `https://registry.npmjs.org` reachable from the visitor's browser, or a
  private registry configured with the `registries` option.

## Private registries and SSO

```js
const kernel = WebNoderKernel.create({
  registries: {
    default: '/__webnoder__/registry/',            // your server's createRegistryProxy (recommended)
    scopes: { '@acme': 'https://npm.acme.dev/' },
    credentials: async ({ registry, refresh }) => ({ token: await getRegistryToken(registry, { refresh }) }),
    lock: true,                                     // workspace .npmrc / --registry cannot redirect installs
  },
});
```

Registry requests that need credentials, or that target your own origin,
are relayed through your page. The kernel never sees the token, and the
token never lands in the workspace or lockfile. On the server,
`createRegistryProxy` and `createOidcAuth` from `webnoder/server` keep registry
tokens server-side behind an SSO session. SAML is supported through Cloudflare
Access or Google IAP. The full guide, with IdP and registry recipes, is in
[PRIVATE_REGISTRIES_AND_SSO.md](PRIVATE_REGISTRIES_AND_SSO.md).

## Browser support

The language floor is **Chrome/Edge 85+, Firefox 79+ and Safari 14+**,
enforced by a build-time scan (`npm run check` fails on any language feature
newer than the floor, the embed client included). Platform features
(SharedArrayBuffer, service worker, OPFS, CompressionStream) are probed at boot
and degrade with a visible reason.

What is **executed** on every change: the full acceptance matrix in Chromium,
Firefox and WebKit (Safari's engine), including the SDK embed suite and the SDK
API contract (every public method and documented error code on a plain
third-party page), plus the differential suite against Node.js. Current
results and run history are in [BROWSER_SUPPORT.md](BROWSER_SUPPORT.md). These
are headless Linux engines; branded Safari on macOS/iOS and real devices are
not yet part of the recorded evidence.

## What is actually tested

`npm run embed:e2e` serves a plain page that loads nothing but
`webnoder-kernel.js` and checks, in a real browser: the versioned frozen API,
`capabilities()`, `EPERM` outside `/project` and `/tmp`, boot to `ready`,
nested `writeFile`, `run('node …')` exit code and output, multi-file
`require()`, `node -e`, a named error for an unknown binary, `npm install` from
the real registry and `require()` of the result, a virtual dev server on :5173,
commands while it serves, program-written files syncing back to the host,
booting with `DecompressionStream` removed (pako fallback), and `destroy()`.

`npm run embed:api` runs the 30-step SDK API contract. `test/embed.test.mjs`
(part of `npm test`) pins the bundle against the application sources, checks
that it parses and evaluates, and asserts the API surface and the documented
limits.

---

## Rebuilding

```
npm run embed:build    # regenerate o/embed/webnoder-kernel.js
npm run embed:check    # fail when the committed bundle is stale
npm run embed:e2e      # the browser suite above
```

`npm run check` also verifies freshness and that the client code respects the
browser floor, so a stale or floor-breaking embed cannot pass a release.
Editing the generated file is pointless — regenerate it from
`o/embed/webnoder-kernel-api.template.js` and the application's embedded
sources.

## Connected application example and current boundaries

`npm run serve:examples` serves `examples/index.html` (default port 8090). It uses
the SDK for files, terminal/stdin, process/port events, HTTP, previews, a real
React/Vite + Express + sql.js WASM application, and isolated background JS.
`npm run e2e:example` runs its real browser acceptance. Database persistence in
this example is across process restarts, not host-page reloads; export first.

Preview forms permit JavaScript submit events (`allow-forms`); the iframe remains
opaque, and `form-action 'none'` CSP still forbids native form navigation. Native
form posting and framework server actions are not implied. Cyclic modules use
stable aliases/native ESM where merging import maps are supported (feature-probed);
older-browser fallback retains cycle limitations. No service-worker routing was
added. Nuxt's tested pages fixture uses explicit memory history in the opaque
preview; arbitrary host-URL/history behavior is not supported by that fixture.

Read [BROWSER_SUPPORT.md](BROWSER_SUPPORT.md) for results and [ENTERPRISE_READINESS.md](ENTERPRISE_READINESS.md) for
remaining security, SQL durability, compiler and release limitations. No claim
of complete Node polyfills or universal/enterprise-certified compatibility is made.

## Port-preview loading screen

The shared pixel-logo loading screen appears **inside the port-preview iframe
only**, when `mountPreview()` opens or reloads an app. Starting the SDK or the
IDE never covers its host page. The footer remains `Powered by Beyoneer.xyz`.
The product is named WebNoder (© Beyoneer XYZ team) — see [LICENSE](LICENSE).

The iframe shows the screen while waiting for the backend and while the actual
app document's scripts/styles/images load. It disappears at document load and
bridge attachment—not arbitrary framework hydration or business readiness.
Percentages are stage milestones, not elapsed-time estimates. Errors stay
inside the iframe with a Dismiss action. `beyoneer:ready` on the host window has
`detail.phase: 'preview'`; container boot no longer emits this UI event. Use
`kernel.whenReady()` for runtime boot state.

Hosts with their own preview loading UI can use
`WebNoderKernel.create({ loading: false })`. The existing service worker adds
the same component to app-preview documents, not to the IDE shell or ordinary
page navigation. An uncached offline IDE request returns a plain reconnect
error. See `DEPLOYMENT.md` for URL-prefix deployment details.

## Workspace recovery, acknowledged writes and diagnostics

The SDK now exports `WorkspaceStore`, `createBackup`, and `validateBackup` in
both its browser global and ESM entry. `kernel.createWorkspaceBackup()` reads
the canonical VFS, `restoreWorkspace()` restores a verified backup only while
idle/stopped, and `diagnostics()` reports support/state without environment
values or source bodies. IndexedDB checkpoints use explicit expected revisions
and retain one previous generation; they are not automatic SQL durability.
See `WORKSPACE_RECOVERY.md` for code, schema, budgets and failure semantics.

Filesystem mutation promises now acknowledge kernel acceptance and reject
quota failures before updating the host mirror. `run()` supports AbortSignal
and bounded captured output (default 1 Mi characters per stream). **A submitted
command timeout/abort stops the whole kernel**, rather than leaving orphan
execution. See [API_REFERENCE.md](API_REFERENCE.md#commands-input-and-stopping) before adopting these lifecycle semantics.

---

Node.js® is a registered trademark of the OpenJS Foundation. WebNoder is an
independent Node.js-compatible runtime and is not affiliated with or endorsed
by the OpenJS Foundation. See [LEGAL.md](LEGAL.md).
