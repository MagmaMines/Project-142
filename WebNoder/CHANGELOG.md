# Changelog

Breaking changes are marked **Breaking**. Upgrade notes follow each release.

## Unreleased

### Security

- Registry relays never treat arbitrary page-origin URLs as registry URLs;
  URLs are normalised before the prefix check (frame kernel, SDK and worker).
- `createRegistryProxy` signs tarball ids with HMAC (`tarballSecret`) and
  refuses unsigned or altered ids.
- The cross-tab service-worker preview runs only on loopback hosts, and
  service-worker previews no longer forward the IDE's cookies.
- `createOidcAuth` caps pending logins (`maxPendingLogins`, default 10 000) in
  their own store, so anonymous `/login` traffic cannot sign users out.
- The `crypto.subtle` AES-GCM fallback is real AES-GCM (IV, AAD, tag checks);
  ECDH rejects public keys that are not on the curve.
- Hosted responses send `frame-ancestors 'self'`, `X-Frame-Options` and HSTS.
- Release candidates ship a CycloneDX 1.5 SBOM (`webnoder.cdx.json`,
  `npm run sbom`) and get Sigstore-signed SLSA build-provenance and SBOM
  attestations; verify with `gh attestation verify` (see DEPLOYMENT.md).
- Security reports go through GitHub private vulnerability reporting; the
  deployed site publishes `/.well-known/security.txt` (RFC 9116).
- **Breaking (fail closed):** an unknown `coop`, `coep` or `corp` value for
  `getCrossOriginIsolationHeaders`, the serving middleware or the Vite plugin
  throws `ERR_WEBNODER_INVALID_OPTION` at configuration time instead of
  silently becoming the default (NTF-126).
- The registry proxy serves legacy unscoped package names with capital
  letters (`JSONStream`, `Base64`) and no longer lowercases tarball names;
  scoped names stay lowercase (NTF-152).
- **Breaking (IDE, loopback only):** the same-origin service-worker preview
  (native ES modules and browser HMR) is now an opt-in in Editor settings,
  stored per browser. By default every host uses the sandboxed preview, and the
  IDE answers `/__webnoder_preview__/` requests with 403 unless the opt-in is on.
  Upgrade note: on `localhost`, tick "Same-origin preview with HMR" to get the
  previous behaviour.
- **Breaking:** `createRegistryProxy` throws when `trustProxy` is set without
  `publicOrigin`, and checks that `publicOrigin` is an http(s) URL. Tarball links
  in packuments no longer come from an unchecked `X-Forwarded-Host`. Upgrade
  note: pass `publicOrigin: 'https://your.site'` next to `trustProxy: true`.
  Ids and Basic credentials are base64-encoded as UTF-8 without the deprecated
  `escape`/`unescape` (NTF-172).
- **Breaking:** a cross-site `GET /__webnoder__/auth/logout` (by
  `Sec-Fetch-Site`, else `Referer`) no longer ends the session; it shows a
  same-origin confirmation page that logs out by POST. A cross-site POST is
  refused even without an `Origin` header. Same-origin links and typed URLs
  still log out by GET (NTF-166).
- The preview subdomain label, the preview bridge token and the loading-screen
  token come from `crypto.getRandomValues`, not `Math.random` (NTF-169).
- `createJwtVerifier` (and so `createOidcAuth`/`createJwtHeaderAuth`) tries
  every matching key for a token without `kid`, so sign-in keeps working while
  a JWKS holds both the old and the new key (NTF-164).
- `createOidcAuth` gives each sign-in its own state cookie
  (`<cookieName>-tx-<state prefix>`), so starting sign-in in a second tab no
  longer breaks the first. The failure message no longer blames "another
  browser" (NTF-165).

- **Breaking:** a preview can reach only the port it was mounted on (NTF-147). The
  sandboxed bridge refuses cross-port `fetch()`, `XMLHttpRequest` and `WebSocket` with a
  clear error instead of re-routing to another origin's server; the embed SDK's preview
  path forces the mounted port and passes `credentials: 'omit'`, so the host's cookie jar
  (HttpOnly included) is never attached to a preview request (document cookies only). The
  same rule is enforced in the IDE's in-page preview and popup bridges. A mount may
  explicitly permit extra sibling ports for **WebSockets only** — `mountPreview(iframe,
  { port: 3000, allowPorts: [24678] })` — for an app whose dev server serves its live HMR
  channel on a separate port (Vite dev in middlewareMode); fetch/XHR stay on the mounted
  port in either mode, and the SDK still validates the WebSocket target before
  forwarding it to the kernel.
- Project code can no longer widen the host's fetch allowlist or enable the host relay
  through `process.env` (NTF-175): `WEBNODER_ALLOWED_FETCH_DOMAINS` and
  `WEBNODER_CORS_PROXY` are ignored by the worker; the allowlist is the embedder's control.

### SDK

- The kernel boot handshake survives a lost message: the kernel frame repeats
  its hello until an init arrives, the SDK re-sends a lost init on a fresh
  channel (the first channel the kernel answers on wins), and a page
  `DecompressionStream` that never settles falls back to the bundled pako
  after 20 s (NTF-225).
- `ERR_KERNEL_BOOT_TIMEOUT` names the last boot step reached and carries
  `error.bootPhases`; `diagnostics().bootPhases` reports the same steps.
  A `run()` timeout says when the kernel last spoke, how much output arrived
  and which processes were alive (`error.kernelSilentMs`, `error.processes`).

- **Breaking (default):** `bootTimeoutMs` defaults to 2 minutes instead of 10.
- **Breaking (default):** `waitForServer` gives up after 3 minutes instead of
  10 (pass `timeoutMs` for slower servers); the bundled-asset decompressor
  times out after 2 minutes.
- `import { create } from 'webnoder/kernel'` and `require('webnoder/kernel')`
  return the named API.
- `createWorkspaceBackup`, `restoreWorkspace` and `WorkspaceStore` accept
  workspaces up to 384 MiB (256 MiB per file, 40 000 entries).
  `createBackup`/`validateBackup` accept `{ limits }`.
- **Breaking:** `run()` calls are queued and run one at a time in call
  order, so each result holds only its own output. A queued call's
  `timeoutMs`/`signal` also cover its wait; a call that times out or is
  aborted while queued is never sent (`ETIMEDOUT` with `error.queued`, or
  `AbortError`) (NTF-148).
- **Breaking:** `mountPreview()` and a preview handle's `reload()` reject with
  `ERR_KERNEL_STOPPED` after `stop()` instead of waiting forever (NTF-149).

### Server helpers

- `writeFetchResponse` (and so the SSO and registry-proxy middleware) settles
  when a client disconnects while the socket is full, and cancels the body.
  Before, every download cancelled mid-transfer left a pending promise (NTF-151).
- `createWebAssetResponse` reuses one asset handler per option set and reads the
  kernel bundle once; it checks the file for changes at most once a second
  instead of reading 7.7 MB on every request (NTF-158).

### IDE

- A Next.js production build (direct or through a package script) prints a
  warning first: it needs about 3.5 GB of tab memory.
- README states tested framework versions (Nuxt 4.4.x, Astro 5.x) and the
  Next.js build memory requirement.

- The preview WebSocket shim resolves the port from the URL first (`/socket?port=`
  wins over the configured preview port) and only the tab that opened the socket
  forwards the handshake (NTF-145).
- The IDE inspector's `fill` writes through the element's native setter (React's
  value tracker sees it), `press` dispatches keypress/beforeinput/keydown/keyup with the
  default action intact, and `select` only sets `.value` when the option exists
  (NTF-146).
- Inspector element refs live in a WeakMap instead of `data-webnoder-ref` attributes in
  the app DOM, so MutationObservers, `outerHTML` and snapshot tests see an unmodified
  document (NTF-170).
- The host-fetch relay caps response bodies by declared length before reading (EFBIG),
  and caps chunked/compressed bodies as they stream (NTF-154).
- Inspector requests only accept replies from the iframe they asked for (`event.source`
  checked) — not from any other window on the page (NTF-161).
- `npm run verify` gates on `build-embed --check`, so a release candidate is never
  built from a template that no longer matches the shipped kernel (NTF-167).

### Documentation

- Corrected claims that did not match the code: the built-in module count
  (`node:sqlite`/`node:sea` are not provided), a nonexistent `webnoder build`
  command, `kernel.exec` (it is `run`), the workspace-restore boot path
  (`verified.files`), what a foreground `run('node server.js')` does, the
  networking/crypto/COOP-COEP statements in EMBEDDING.md, the GUIDE's
  networking, `wasi` and `cluster` table, and the native browser-WASM profile
  (experimental, not working yet).
- Report timestamps follow `SOURCE_DATE_EPOCH` when it is set.

### Runtime

- **Breaking (matches Node):** a `vm` context now isolates from the realm it is created in. `vm.runInNewContext`/`runInContext`/`Script`, `vm.compileFunction` and the ESM `SourceTextModule`/`SyntheticModule` paths no longer reach the enclosing worker's globals — `process`, `require`, `fetch`, `Buffer`, `setTimeout`, `navigator`, `globalThis.fetch` and friends resolve to `undefined` inside a context, and only the JavaScript built-ins and `console` (Node's own set, as probed against Node 22.22.3) remain. `globalThis` inside a context is the context itself (one stable object per context), a fresh context owns its built-ins, and own properties of the context sandbox are visible and settable. What remains unsupported in a browser worker: Node's `timeout` option is accepted but not enforced — a runaway script cannot be preempted by the runtime (the kernel's startup watchdog is the only backstop). NTF-183.
- **Breaking (matches Node):** an error thrown by an HTTP request handler, or a
  rejection of an `async` handler, goes to the program's `uncaughtException` or
  `unhandledRejection` listeners (honouring `--unhandled-rejections`), and
  without one the program crashes with Node's report. The client never sees
  the error: it gets ECONNRESET ("socket hang up") from a crash, and the
  request stays open when a listener handles it. Before, the runtime answered
  500 with the stack trace. Destroying a client request that has no response
  yet emits ECONNRESET, as in Node (NTF-196).
- EventEmitter warns once per event when listeners pass `getMaxListeners()`
  (`MaxListenersExceededWarning`, with `emitter`, `type` and `count`).
  `process.emitWarning` accepts Node's `(warning, type, code)` and
  `(warning, { type, code, detail })` forms, checks its arguments, emits
  `'warning'` and prints `(node:PID) [CODE] Name: message` with the
  `--trace-warnings` hint. `--no-warnings`, `NODE_NO_WARNINGS=1`,
  `--no-deprecation`, `--throw-deprecation` and `--trace-deprecation` work.
  Known gap: Node counts its printer as a `'warning'` listener; the runtime
  does not (NTF-188).
- **Breaking (matches Node):** the legacy `url` API is Node 22.22.3's own
  `lib/url.js`, vendored unmodified. `url.resolve()` resolves relative bases
  (`url.resolve('/one/two', 'three')` is `/one/three`, not a `file:` URL),
  `resolveObject()` is real instead of a stub that returned an empty object,
  `url.Url` is the legacy class again, and `parse()`/`format()` keep Node's
  behaviour (no path normalisation, IDNA hosts, `\` handling).
  `url.fileURLToPath()` throws `ERR_INVALID_FILE_URL_HOST` for a host other
  than `localhost`, `ERR_INVALID_FILE_URL_PATH` for an encoded `/`,
  `ERR_INVALID_URL` for a relative string and `ERR_INVALID_ARG_TYPE` for other
  types, and supports `{ windows: true }`. `url.domainToUnicode()` decodes
  punycode (NTF-189).
- **Breaking (matches Node):** `dws`, `test_module` and the `typescript`
  fallback are runtime internals, not builtins: they are gone from
  `module.builtinModules`, `isBuiltin()`, `process.getBuiltinModule()` and
  `repl.builtinModules`, and an npm package with one of those names now loads.
  Bare `test` is not a builtin either (only `node:test`). A `node:` specifier
  never falls back to `node_modules`; an unknown one throws
  `ERR_UNKNOWN_BUILTIN_MODULE` (NTF-187).
- **Breaking:** the built-in `typescript` fallback (used when no `typescript`
  package is installed) is rebuilt. `transpile()`/`transpileModule()` are
  always synchronous; JSX throws `ERR_WEBNODER_TYPESCRIPT_FALLBACK` there and
  is available through `await ts.transpileAsync()`. `version` is
  `0.0.0-webnoder-fallback` and `compile` is gone. The cache key covers the
  whole source and `tsconfig.json` is found in parent directories.
- `.ts` files run through a real TypeScript eraser instead of the heuristic
  type stripper. Lines and columns are kept, and the output matches `tsc` for
  enums, namespaces, parameter properties, `import x = require()`,
  `export =` and legacy decorators. Constructs that need the real compiler
  fail with `ERR_WEBNODER_TYPESCRIPT_FALLBACK` and a position.
  **Breaking:** the global `__decorate`/`__param` helpers are gone; each module
  that uses decorators gets its own.
- **Breaking (matches npm):** `npm install` and `npm uninstall` delete installed
  packages the resolved tree no longer contains (empty `@scope` folders too).
  Folders without the installer's receipt are kept.
- **Breaking (security):** without a CSPRNG, `crypto.randomUUID()` throws
  `ENOTSUP` like `randomBytes` instead of falling back to `Math.random`.
- **Breaking (matches Node):** GCM `setAuthTag()` rejects invalid tag lengths
  with `ERR_CRYPTO_INVALID_AUTH_TAG` and a second call with
  `ERR_CRYPTO_INVALID_STATE`.
- A stream that fails during `for await` no longer raises a second, uncaught
  error after the loop has caught the first.
- The WebAssembly compile cache hashes every byte, so a same-size rebuild is
  never served the old module.
- Text that begins with `__WEBNODER_WASM64__:` is stored as bytes by every
  writer (fs, shell redirection, piped stdin, SDK `writeFile`) and reads back
  unchanged.
- Runtime API: `npm.uninstall()` accepts one name or an array; `spawn()` no
  longer causes an unhandled rejection when only `child.on('error')` is used;
  `exists`, `watch`, `serve` and synchronous `spawn` failures are
  `WebNoderAPIError`s.
- A pull-based `Readable` with `setEncoding()` no longer stalls when a chunk
  ends inside a multi-byte character; the stream asks for more data.
- **Breaking (matches Node):** package `exports` are authoritative. A subpath
  a package does not export (or maps to `null`) now throws
  `ERR_PACKAGE_PATH_NOT_EXPORTED` instead of loading the file from disk;
  `..`/`node_modules` segments throw `ERR_INVALID_MODULE_SPECIFIER`. Conditions
  follow the `exports` key order and the most specific pattern wins, as in Node.
- `.mts` files are ES modules and `.cts` files CommonJS; TypeScript imported
  from an ES module entry, or living in a `"type": "module"` package, now
  compiles and loads.
- A failed `net.connect` (external host, refused port, missing Unix socket)
  emits `'error'` once instead of twice.

- `process.version` is `v22.22.3+webnoder`; semver ranges such as `>=18` now
  match.
- Streams decode each `setEncoding` stream separately (base64/hex carry).
- Large outputs are delivered in full (rate-limited) instead of truncated.
- `AsyncLocalStorage` propagates like Node: concurrent `run()` contexts stay
  isolated across `await`, promises, timers, `setImmediate`, `nextTick`,
  `queueMicrotask`, fs callbacks, `for await` and catch/finally after a
  rejected `await`. `AsyncResource.bind`, `AsyncLocalStorage.bind`/`snapshot`
  and `disable` follow Node. The module loader rewrites `await` for this (stack
  columns are mapped back to the file); code built with `eval`/`new Function`/
  `vm` is not rewritten.
- `util.promisify(setTimeout)` and `util.promisify(setImmediate)` work.
- Shell: POSIX field splitting and `"$@"`, tilde expansion, parameter
  operators (`${V:-x}`, `${V%.*}`, `${#V}` …), full `$(( ))` arithmetic,
  comments, `let`, `NAME+=`, `trap … EXIT`, `test`/`[`/`[[` with `-a -o ( )`.
- Utilities: a real `sed` (addresses, ranges, hold space, labels, BRE/ERE,
  `-i[SUFFIX]`), `find` expressions and `-exec`, `grep -o -A -B -C -m -x -L`,
  `sort -t -k -h -V`, `cut -c`, `xargs -0 -n -I -d`, `env -i -u`,
  `head -n -N`, `tail -n +N`, `ls -t -r -S -d`, `stat -c`, `date +FORMAT`,
  `printf %b %q`, new `tac`, `rev`, `paste`, `yes`, `readlink`.
- **Breaking:** unknown options to `ls cat wc grep sort uniq cut tr tee du
  mkdir rm cp mv ln sed stat` are errors (as in coreutils) instead of being
  ignored; piped `ls` prints one plain name per line.
- Shell: bash arrays (indexed and associative, `declare -a/-A`, `read -a`),
  brace expansion, `(( … ))`, C-style `for`, `$'…'`, process substitution
  (`<(cmd)`, `>(cmd)`), `pushd`/`popd`/`dirs`, `alias`/`unalias` and `shopt`
  (aliases are off in scripts unless `shopt -s expand_aliases`, as in bash).
- New `awk` (POSIX awk) and `od` (GNU `od` formats). `echo -e`, `printf`
  (format and `%b`) and `tr` share one escape decoder: `\xHH`, octal, `\u`,
  `\c`.
- **Breaking (matches Node):** `Buffer` follows Node for every encoding,
  `alloc`/`fill` value, `write`, `indexOf`/`lastIndexOf`/`includes`,
  `compare`/`equals` and `concat`. Hex decoding stops at the first invalid
  pair, base64 skips invalid characters, `ascii`/`latin1` encode one byte per
  character, and invalid arguments throw Node's coded errors
  (`ERR_INVALID_ARG_TYPE`, `ERR_UNKNOWN_ENCODING`, `ERR_OUT_OF_RANGE`,
  `ERR_BUFFER_OUT_OF_BOUNDS`) instead of returning something else (NTF-185).
- **Breaking (matches Node):** `process.stdout` and `process.stderr` are real
  `Writable` streams: write callbacks run, `once`/`off`/`removeListener` work,
  `fd` is 1 and 2 (`process.stdin.fd` is 0), and `write()` validates its
  arguments (`ERR_INVALID_ARG_TYPE`, `ERR_UNKNOWN_ENCODING`). A write after
  `end()` is dropped without throwing. `process.memoryUsage.rss()` exists.
  `stream.finished` and `stream.pipeline` call back with Node's arguments, and
  `Writable#destroyed` is a boolean (NTF-181).
- **Breaking (matches Node):** `crypto.getDiffieHellman('modp1'…'modp18')`
  returns a working `DiffieHellmanGroup` (`generateKeys`, `computeSecret`,
  interoperable with Node). Peer keys are validated and `setPrivateKey` no
  longer recomputes the public key (NTF-207).
- **Breaking (matches Node):** `console.table` draws Node's table (an
  `(index)` column, quoted strings, the `properties` argument), and
  `util.inspect` shows a promise's state and value (`Promise { 4 }`). To track
  that, the global `Promise` is a transparent `Proxy` of the native one;
  promises created by the engine itself (an `async` function's result) still
  show `<pending>` (NTF-222).
- **Breaking:** one identity everywhere: `os.userInfo()` reports uid and gid
  1000, user `webnoder`, shell `/bin/sh` and `$HOME` (default `/`);
  `process.getuid()`/`getgid()` and `fs.stat` owners agree (NTF-054).
- **Breaking (matches Node):** `fs` validates and honours open flags (`wx`,
  `a`, `r+` …) in `openSync`, `writeFileSync`, `appendFileSync` and streams;
  new files get `0o666 & ~umask` (644) and directories `0o777 & ~umask` (755);
  `process.umask()` returns `0o022`; append descriptors write at the end;
  `EBADF`/`EISDIR` as in Node; a trailing slash on a file is `ENOTDIR`;
  `existsSync('')` is `false`; `rmdirSync(…, { recursive: true })` works;
  `linkSync` makes a real hard link for the session; inode numbers are stable
  (NTF-176).
- **Breaking (matches Node):** `node:test`'s `mock.timers` really fakes timers
  and `Date` (a port of Node 22's implementation), each test's `t.mock` is its
  own tracker, and `mock.method(obj, name, impl)` uses `impl` (NTF-105).

- **Breaking (matches Node):** `http.request` / `http.get` to a plain-http URL whose
  host is not loopback is refused with `ENOTCAPABLE` instead of being re-routed to the
  local virtual server on that port, which used to serve this project's API for any host
  while silently rewriting the `Host` header (NTF-179).
- **The workspace write path is total-limit-safe again (NTF-177/197).** The per-file and
  total checks now run on the size the write would leave behind before any state — file,
  hot record, entry accounting — is mutated, so a refused write leaves the filesystem
  exactly as it was, and `error.bytes` reports the whole logical workspace as it would
  look after the write. The chunked-I/O hot path validates the resulting size before it
  splices the record.

## 3.0.0-rc.6

### SDK behaviour changes

- **Breaking:** `run()` reports a missing exit code as `1` (`128 + n` for a
  process stopped by signal `n`) instead of `0`.
- **Breaking: calls on a stopped kernel fail at once.** After `stop()`, or
  before `start()` with `autostart: false`, `run`, `kill`, `http`, `httpJson`,
  `waitForServer`, `writeFile`, `removeFile`, `setFiles` and
  `createWorkspaceBackup` reject with `ERR_KERNEL_STOPPED` instead of waiting.
  After `destroy()` they reject with `ERR_KERNEL_DESTROYED`.
- **Breaking: `sendInput(text)` is raw.** It forwards exactly the text you
  pass and no longer appends a newline; send `value + '\n'` to submit a line.
  It throws `ERR_KERNEL_STOPPED` / `ERR_KERNEL_DESTROYED` when the kernel is
  not running, instead of silently dropping the input.
- **stdin follows Node.js semantics.** A command that is reading stdin (a
  readline prompt, or `'data'` listeners on `process.stdin`) keeps running
  until it gets input, closes the reader or exits, so `run()` resolves after
  the answer. Piped input (`echo x | node app.js`, `node -e`) ends with EOF.
- **`npm install` honours `package-lock.json`.** Versions pinned by an existing
  v2/v3 lockfile are kept while they satisfy `package.json`, as with npm.
  `npm update`, `--no-package-lock` and packages named on the command line
  resolve fresh. Projects with a lockfile now install the same tree every time.
- Preview inspector methods validate the port and reject a non-integer port
  with `ERR_INVALID_ARG_VALUE` (previously a request to "port NaN").

### Runtime fixes

- **`node:test` runs tests and sets the exit code.** Test files now execute
  their tests after the entry module evaluates. A failing test exits 1; before
  this, test files exited 0 without running. The `spec`, `tap` and `dot`
  reporters, `--test-name-pattern`, hooks, subtests, `skip`/`todo` and
  `node --test` file discovery are supported.
- **`node --check` only parses.** It used to run the file. It now checks
  CommonJS or ES module syntax (top-level `await` allowed) without importing
  anything, and exits 1 on a `SyntaxError`.
- **`v8.serialize` / `v8.deserialize` use V8's wire format.** They were JSON,
  which turned `Map`, `Set`, `Date`, typed arrays, `undefined` and cycles into
  something else. Output is now byte-identical to Node.js 22 for those values,
  and `v8.Serializer` / `v8.Deserializer` follow Node's API. This fixes jest's
  on-disk cache, which broke every jest run after the first in a workspace.
- **jest 30 works.** A `vm` context that carries copied host accessors
  (jest-environment-node copies `performance`, `crypto` and others) no longer
  throws `Illegal invocation` on read or on overwrite, so fake timers work.
- A `worker_threads` `MessagePort` inside an IPC message serializes to `{}`, as
  in Node.js, instead of throwing.
- **vitest works on every pool.** The default `forks` pool works, and so do
  `threads`, `vmThreads` and `vmForks`, with or without cross-origin
  isolation. A page that is not cross-origin isolated gets an emulated
  `SharedArrayBuffer`, which works inside one worker; memory that is really
  shared between workers still needs cross-origin isolation. Its prototype has
  Node's own `byteLength`, `maxByteLength`, `growable`, `slice` and `grow`,
  which reject other receivers, so packages that brand-check buffers (devalue,
  used by Nuxt) load. `fork()`
  accepts `undefined` args with options as the third argument, as tinypool
  passes them. IPC messages sent while a child starts are no longer lost.
- **jest native ESM works.** `node --experimental-vm-modules` exposes
  `vm.SourceTextModule`, `vm.SyntheticModule` and `vm.Module`, which Node hides
  without the flag. `vm.compileFunction` honours `importModuleDynamically`,
  with Node's error codes when the callback or the flag is missing.
  `import.meta.resolve` matches Node.
- **`node -e` / `-p` and argv follow Node.** `process.argv` and `execArgv` split
  the way Node does. An uncaught error in `-e` code prints Node's
  `[eval]:line` report and exits 1. `import()` in CommonJS `-e` code loads
  builtins and packages; before, it always failed. Detection follows Node:
  top-level `await` or `import.meta` makes the code a module, and `import()`
  alone keeps it CommonJS. Uncaught-error reports print Node's exact text,
  without a `✖` marker, and in red only when stderr is a terminal.
- **A `worker_threads` Worker that crashes reports the thread's own stack** on
  its `'error'` event, as in Node, instead of the parent's internal frames. `execFile` and `fork` validate their
  arguments with Node's `ERR_INVALID_ARG_TYPE` messages.
- **`process.stdout.isTTY` is `undefined` when output is piped**, as in Node.
- **`res.end(chunk)` no longer calls `res.write`.** As with Node's internal
  `write_`, a wrapper around `write` sees only explicit writes.

### Examples

- Five complete apps in `examples/` (start at `gallery.html`): a course
  playground, an Express + SQLite REST API, a React + Vite IDE, a docs builder
  and a CI test runner. Each one is compared with WebContainers and NodePod;
  see `examples/README.md` for method and results.

### Browsers

- Firefox and WebKit (Safari's engine) pass the full acceptance suite in CI
  alongside Chromium; see [BROWSER_SUPPORT.md](BROWSER_SUPPORT.md).
- Synchronous `child_process` (`execSync`, `spawnSync`) works on WebKit
  through a relay worker when the page is cross-origin isolated.

### Service worker

- Control messages are accepted only from the IDE's own window clients.
- The offline cache (v6) stores only in-scope GET navigations and static
  assets.

### IDE

- Accessibility: axe-core reports no WCAG 2.2 A/AA violations in 13 UI states;
  dialogs, tabs and menus follow the WAI-ARIA keyboard patterns.

### Upgrade notes

1. Handle `ERR_KERNEL_STOPPED` where you previously awaited calls on a kernel
   that might be stopped (offer a restart; see the error checklist in
   [API_REFERENCE.md](API_REFERENCE.md#error-codes)).
2. If you call `sendInput`, append `'\n'` when submitting a line, and guard it
   with `kernel.ready` or a `try`/`catch`.
3. Commit `package-lock.json` in templates you ship if you want reproducible
   installs; use `npm update` to move to newer versions.
4. Test files that relied on `node:test` exiting 0 now fail when a test
   fails. That is the intended behaviour; fix the test or mark it `todo`.

### Storage compatibility: nothing to do

The storage layer is unchanged; existing workspaces open as they are.

| Store | Name / version | Content |
| --- | --- | --- |
| IndexedDB | `webnoder-workspace` v3 | projects, file trees, metadata |
| IndexedDB | `webnoder-workspace-cache` v2 | dependency cache, rebuildable checkpoints |
| localStorage | `webnoder.fs.v1` | the legacy single-project filesystem, imported once if present |
| localStorage | `webnoder-origins`, `webnoder-live-reload`, `webnoder-coi-reload` | UI preferences |

No key was renamed and no schema migration runs. An unreadable dependency
cache entry is dropped and the package is re-fetched with integrity
verification.
