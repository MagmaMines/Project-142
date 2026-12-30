# WebNoder runtime guide

How the WebNoder runtime behaves in detail: the two runtime profiles, package
installs, preview, storage, the terminal, compatibility with Node.js®, the
framework matrix and the limits. For integrating WebNoder into your own product,
start with the [integration guide](WEB_IDE_INTEGRATION.md) and the
[API reference](API_REFERENCE.md).

Node.js® is a registered trademark of the OpenJS Foundation. WebNoder is an
independent Node.js-compatible runtime and is not affiliated with or endorsed
by the OpenJS Foundation ([LEGAL.md](LEGAL.md)).

## Two runtime profiles (one of them works today)

| | Compatibility engine (**what ships**) | Native browser-WASM profile (**experimental, not working yet**) |
|---|---|---|
| Status | used for every result, test and report in this guide | blocked: its runtime package acquisition fails in the audited browsers ([FRAMEWORK_COMPATIBILITY_REPORT.md](FRAMEWORK_COMPATIBILITY_REPORT.md)) |
| Where | worker inside the page | isolated origin (`PORT+1`) |
| Node API | Node-compatible runtime (`fs`, loopback `net`/`http`/`tls`, `crypto`, `zlib`, `child_process` and `worker_threads` over workers, …) | intended: a portable Node build in WASM |
| npm | streamed installer in the worker | intended: real npm/pnpm inside the VM |
| Needs | nothing (cross-origin isolation adds shared memory and synchronous child processes) | COOP/COEP, SharedArrayBuffer, JSPI |

Everything this guide describes is the compatibility engine unless a sentence
says "native". Do not plan on the native profile until an acceptance run in a
real browser passes; the IDE's **Install** and **Build** buttons run
`npm install` and `npm run build` in the compatibility engine.

## Installing big packages ("packets")

`registry size exceeded` came from buffering a whole tarball in one response.
The installer now never holds a complete tarball:

1. a single `Range: bytes=0-0` request per registry origin (cached for the
   session) proves that ranges are honoured;
2. the tarball is cut into 4 MiB byte ranges fetched by up to three parallel
   requests, each retried and resumed from the last received byte;
3. no total size is needed: the last packet arrives shorter than requested (or
   the next offset is rejected with 416) and ends the stream. Browsers only
   expose CORS-safelisted response headers, so `Content-Range` and
   `Content-Length` are never required;
4. packets are handed to gzip → tar → filesystem **strictly in order**, so peak
   memory stays near `concurrency × segmentBytes` (about 12 MiB) regardless of
   package size;
5. SHA-512 is computed while streaming and checked before the transaction
   commits; a mismatch rolls the whole install back;
6. registries that ignore ranges fall back to a single stream automatically.

Verified end-to-end against the live registry: `next@16.4.3` installs 10,152
files / 186 MiB in about 28 s inside the worker. `node_modules` never enters the
editor's source workspace; it is compressed into a dependency checkpoint and
restored after a reload.

## Private npm registries and single sign-on

Installs can come from private registries (Artifactory, Nexus, GitHub
Packages, GitLab, Azure Artifacts, CodeArtifact, Verdaccio), and users can sign
in through your identity provider:

- **Workspace `.npmrc`**: `@scope:registry`, `//host/:_authToken`, `${NPM_TOKEN}`,
  plus `npm config`, `npm login --auth-token`, `npm logout`, `npm whoami` and
  `npm ping`. Tokens are shown as `(protected)`.
- **Host-managed registries**: `create({ registries: { default, scopes,
  credentials, lock } })`. Credentials stay in your page; the workspace gets
  only URLs, and `lock` stops workspace files from redirecting installs.
- **Server registry proxy + SSO** (`webnoder/server`): `createRegistryProxy` adds
  the registry token on your server, so it never reaches the browser.
  `createOidcAuth` signs users in with Entra ID, Okta, Google, Auth0 or
  Keycloak (PKCE, group rules). SAML works through Cloudflare Access or Google
  IAP via `cloudflareAccess()` / `googleIap()`.

Guide: [PRIVATE_REGISTRIES_AND_SSO.md](PRIVATE_REGISTRIES_AND_SSO.md).

## Preview: native modules where it is safe, a rewriting loader everywhere else

Two preview paths exist and the IDE chooses between them per page load. The
sandboxed path is the default everywhere; the same-origin path is an explicit,
loopback-only developer opt-in.

**Same-origin service worker (opt-in, loopback only).** When the page is served
from `localhost` / `127.0.0.1` / `::1`, a service worker is controlling the
page, *and* the developer has ticked "Same-origin preview with HMR" in Editor
settings (stored per browser in the IDE origin's `localStorage`, never in a
workspace, so an imported project cannot turn it on), `o/site/coi-sw.js` turns the IDE origin into a proxy for the project's
virtual dev ports. The preview frame is loaded from
`/__webnoder_preview__/<port>/<path>`; the worker forwards each request to the
open IDE tab, which answers it from the worker runtime's virtual loopback. Once
a preview document has claimed its client, that client's root-relative
subresources (`/src/main.js`, `/style.css`, `/logo.svg`) route to the same
virtual port, so the page runs as a normal origin: ES modules load natively, Vite
serves `/@vite/client`, assets stream as usual. For HTML documents the worker
injects a small WebSocket shim that bridges `ws://` to the IDE tab over a
`BroadcastChannel`; the tab feeds those frames into the same kernel upgrade path
the srcdoc preview uses. The result is framework HMR — a Vite update reaching a
real `import.meta.hot` handler and touching the DOM — without a reload or a
rewritten transport. The price is isolation: the preview document runs on the
IDE's origin, so project code (including any npm package it loads) can read
every workspace in that browser and drive the IDE — see
[SECURITY.md](SECURITY.md). Without the opt-in, the IDE answers
`/__webnoder_preview__/` requests with 403, so a link or typed URL cannot run
project output on the IDE origin either.

**Sandboxed `srcdoc` (default).** Everywhere else — every hosted deployment of
the IDE, loopback without the opt-in, and any browser where the worker is not
registered — the preview stays an opaque-origin `srcdoc` iframe and modules go
through the rewriting loader (`o/runtime/preview-bridge.js`), with the same
live-reload behaviour as before. The same worker is served from a static host,
so a deployment that loses `/coi-sw.js` degrades to this path rather than
failing.

Why the split is deliberate: the service-worker path gives the project's code
same-origin privileges on the IDE origin. That is fine for a developer running
their own project on their own machine, and it is exactly what Nodepod-style
previews do. It is not something to hand to a hosted multi-tenant IDE without a
separate origin, so it is off by default, loopback-only and an explicit opt-in,
and the deployed path keeps the sandboxed frame.

Under either path the IDE's own live reload still runs for projects without a
framework dev server:

- every save marks the file changed; live reload waits for the write to settle
  (500 ms; 1500 ms is reserved for the experimental native profile) and
  refreshes the preview;
- the preview bridge captures scroll position, typed form values and focus
  before the reload and restores them afterwards;
- `node_modules`, `.webnoder`, build output and VCS directories are ignored so a
  dependency install does not trigger a refresh storm;
- the toggle in the preview header disables it, and the state chip shows
  `Live` / `Manual`.

### Preview port isolation

Whichever path is chosen, a mounted preview can reach only the port it was
mounted on: the sandboxed bridge refuses cross-port `fetch()`, `XMLHttpRequest`
and `WebSocket` (cross-origin calls to another virtual port never happen —
they refuse with an error naming the mounted port), and the embed SDK sends
`credentials: 'omit'`, so the host page's cookie jar is never attached to a
preview request (the document's own cookies and nothing else). The same rule
is enforced in the IDE's in-page preview and popup bridges. An embedder may
permit extra sibling ports for WebSockets via `mountPreview`'s `allowPorts`
(e.g. the HMR port a Vite dev server in middlewareMode serves on); fetch and
XHR stay on the mounted port regardless. The same-origin service-worker path
only processes URLs on the preview origin it was configured for; the page
itself is the authority.

If the experimental native profile becomes available, its dev servers keep
their own framework HMR and the IDE will not interfere with it.

## Storage, quotas and the "quota exceeded" error

Next.js builds write 100–400 MiB of `.next` output. When that output was packed
into the dependency checkpoint, the origin quota ran out and the runtime echoed
the browser's own `QuotaExceededError` text as "Storage capacity quota
exceeded". The fix is structural, not cosmetic:

- checkpoints never include `.next`, `.nuxt`, `.output`, `dist`, `.cache`,
  `.npm`, `.pnpm-store`, `coverage` or npm's staging directories — all of that
  is rebuildable;
- browser quota estimation reads `navigator.storage.estimate()`, computes an
  explicit source budget and preflights large writes instead of silently
  corrupting snapshots;
- quota errors trigger garbage collection of rebuildable dependency
  checkpoints and package caches, then retry once cleanly;
- quota errors are reported once, in plain language, with the next step.

The source workspace is no longer a fixed 64 MiB. It is half of whatever the
origin can actually store — floored at 64 MiB and capped at 20 GiB — with a
quarter of that per file and 20,000 entries. The number comes from
`navigator.storage.estimate()` at boot, is enforced by the editor, the importer,
the runtime filesystem, `statfs`/`df` and the browser kernel, and is printed by
`storage df` with the quota it came from. Autosave stores one IndexedDB record
per distinct file content (keyed by its SHA-256) plus a small manifest under
`current`/`previous`, so a multi-gigabyte workspace never has to fit in a single
value and a debounced save writes only the files that changed.

The terminal exposes the same controls: `storage df` (usage, quota, policy,
workspace size), `storage gc` (frees checkpoints, build output and stale
mounts), `storage persist` (asks the browser for persistent storage). The IDE
adds Help → Storage with the same numbers and buttons, and autosave or
checkpoint writes that hit the quota point at it instead of failing silently.

## Terminal

The terminal is a POSIX-style shell built for the browser runtime:

- quoting (`'…'`, `"…"`, backslash), `$VAR` / `${VAR}` / `$?` expansion and
  `NAME=value command` prefixes;
- command substitution (`$(cmd)` and backquotes, nestable, run when their
  command runs) and integer arithmetic (`$((X * 2 + 1))`);
- pipelines (`a | b`), redirection (`>`, `>>`, `<`, `2>`, `&>`, `2>&1`,
  `1>&2`; merged streams keep their write order), here-documents (`<<EOF`,
  `<<'EOF'`, `<<-EOF`) and here-strings (`<<< text`), `;` / newline / `&&` /
  `||` sequencing, `&` background jobs and globbing (quote a pattern to
  disable it). `NAME=$(cmd)` assignments are not word-split;
- in a list, a failing command reports its error, sets `$?` (127 for an
  unknown command) and the list goes on, as in `sh`; a line that ends in the
  failure rejects, so `kernel.shell('cat missing')` still throws. Output that
  is piped, redirected or captured carries no colour codes;
- commands: `ls cat head tail wc grep sort uniq cut tr tee sed find stat du df
  storage tree touch mkdir rm cp mv ln chmod echo printf seq basename dirname
  realpath date sleep xargs env export unset source history time test [ true
  false which command type read eval local shift curl wget clear`, plus the
  runtime commands `node npm npx esbuild serve ps kill ports open close-port`;
- `npm run <script>` executes package scripts through the same shell;
- scripts: `sh script.sh a b` / `bash -c '…' name a b` (positional `$0`–`$9`,
  `$#`, `$@`, `exit N`; `cd` and variables stay inside the child shell),
  `source file`, comments and `set -e` / `-u` / `-x` / `-o pipefail`;
- shell programming: `if`/`elif`/`else`, `for NAME [in WORDS]`,
  `while`/`until`, `case … esac` (glob and `a|b` patterns), functions
  (`name() { …; }`, `function name { … }`, `return`, `local`, `$1`–`$9`),
  `{ …; }` groups, `( … )` subshells, `break`/`continue [n]`, `! cmd` and
  `read [-r] [-p prompt] NAME…` (IFS splitting). Redirections and pipes apply
  to a whole block: `done > log`, `done | sort`, `cat f | while read l; do …`,
  `done < file` and here-documents. Lines ending in `&&`, `||` or `|` continue
  on the next line, and loops yield so Ctrl+C / Stop interrupts
  `while true`. Globs expand relative to the pattern (`*.txt` → `a.txt`) and
  skip dotfiles unless the pattern starts with `.`;
- the common bash extensions: indexed and associative arrays (`a=(x y)`,
  `a+=(z)`, `a[i]=v`, `${a[@]}`, `${#a[@]}`, `${!a[@]}`, `declare -a/-A`,
  `read -a`), brace expansion (`{a,b}`, `{1..9..2}`), `(( … ))` commands,
  C-style `for ((…; …; …))`, `$'…'` quoting, process substitution (`<(cmd)`,
  `>(cmd)`), `pushd`/`popd`/`dirs`, `alias`/`unalias` (expanded in the
  terminal; off in scripts until `shopt -s expand_aliases`, as in bash) and
  `shopt`. `awk` is a POSIX awk (fields, `-F`/`-v`/`-f`, patterns and ranges,
  arrays, user functions, `printf`, `sub`/`gsub`/`match`/`split`, every
  `getline` form, `>`/`>>`/`|` output and `system`), and `od` follows GNU
  `od`. Pipes carry text, so bytes that are not valid UTF-8 do not survive a
  pipe (`printf '\xff' | od -c` shows the replacement character);
- `command --help` prints one-line usage. Not implemented: `select` and job
  control (`jobs`, `fg`), which fail with an explicit error. Only `read`
  consumes a block's stdin (`cat` inside `while read` sees the unread rest
  without consuming it).

## How compatible is it, really?

Measured, not asserted — the repository does not ask you to take a number on faith.
`npm run compat` starts from **Node's own module list**, not from the modules the
runtime happens to expose, compares every export with the running Node and prints
a table:

```
module               cover   runtime/node   first gaps
crypto               100.0%      67 /67
module               100.0%      32 /30
...
overall 100.0% of 1336 Node exports across 55 modules (55 implemented) on Node 22.22.3
deprecated internals (_*): 0.0% of 53 exports across 11 modules, reported separately
```

Scoring from Node's list is the point: an earlier revision iterated
`Object.keys(CORE)`, so a builtin that was missing entirely — `console`, `dgram`,
`repl`, `sys`, `trace_events`, `wasi` were all absent — simply vanished from the
denominator instead of scoring zero. Those six are now implemented, `require()`
agrees with `module.builtinModules`, and a module that stops existing can only
make the number go *down*.

All `1336` public Node exports across all `55` modules now exist on the exported
surface (`100.0%`), including `crypto.X509Certificate` (PEM/DER certificate
parsing, `subject`/`issuer`/`subjectAltName`/`infoAccess`, host/email/IP/issuer/private-key/signature
checks, `toLegacyObject()`), `crypto.Certificate` (SPKAC `verifySpkac`,
`exportPublicKey`, `exportChallenge`), `crypto.createECDH` (P-256/P-384/P-521
with compressed/hybrid point codecs and `ECDH.convertKey`), and `crypto.scrypt`
— compared against OpenSSL in `test/crypto.test.mjs` and
`test/crypto-asymmetric.test.mjs`.

Export coverage says a name exists; it does not say the output looks right.
`npm run fidelity` checks what a developer actually reads in the terminal against
output pinned from Node 22.22.3, byte for byte: `util.inspect` across two value
corpora and 14 option sets, `console.log`, every `node:assert` message and diff
(including the quoted source of a failing `assert.ok(...)`), deep-equality
results, stack line/column positions (hashbang files and line 1 included) and
the error shape of 78 common failures (`code`, `errno`, `syscall`, `path`,
message). 86/86 checks and 1483/1483 output lines currently match; the known
differences are listed in [NODE_COMPATIBILITY_REPORT.md](NODE_COMPATIBILITY_REPORT.md).
`util.inspect`, deep equality and `node:assert` are adapted ports of Node's own
`lib/` sources (MIT, attributed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)).

The deprecated `_`-prefixed internals (`_http_agent`, `_stream_readable`, …) are
Node's own implementation details, not API. The runtime does not ship them and
does not advertise them in `builtinModules` — advertising a module that cannot be
loaded is exactly the failure mode described above.

The runtime's own internals (`dws`, `test_module` and the `typescript`
fallback) are not builtins either: `builtinModules`, `isBuiltin()` and
`process.getBuiltinModule()` leave them out, and an npm package with one of
those names loads normally. As in Node, bare `test` is not a builtin (only
`node:test` is), a `node:` specifier never falls back to `node_modules`, and an
unknown one throws `ERR_UNKNOWN_BUILTIN_MODULE`.

The legacy `url` API (`url.parse`, `format`, `resolve`, `resolveObject`,
`Url`) is Node 22.22.3's own `lib/url.js`, unmodified, so legacy resolution
and parsing match Node's quirks exactly.

An error thrown by an HTTP request handler (or a rejection of an `async`
handler) behaves as in Node: the program's `uncaughtException` or
`unhandledRejection` listener gets it, and without one the program crashes
with Node's report while the client sees a reset connection (ECONNRESET). The
client never receives the error text. Warnings (`process.emitWarning`,
EventEmitter's MaxListeners leak warning) print as
`(node:PID) [CODE] Name: message` and honour `--no-warnings`,
`--no-deprecation`, `--throw-deprecation` and `NODE_NO_WARNINGS=1`.

The baseline (`o/compat/node-compat.json`) is committed and `npm run verify` fails
if coverage drops, while `test/compat-report.test.mjs` fails if any single module
gets worse. That makes the number a regression test instead of a slogan.

Compatibility bugs fixed while closing the gap to 99.3%:

- **`util.getSystemErrorName(-2)` returned `'ERRNO_-2'`** and `getSystemErrorMessage`
  returned `'system error -2'`, so code that maps errno numbers to names (every
  loader that prints a friendly `ENOENT`) got nonsense. There is now one libuv
  errno table behind `util.getSystemErrorName`, `util.getSystemErrorMessage`,
  `util.getSystemErrorMap()`, `os.constants.errno` and `os.constants.priority`,
  so an errno can never disagree with itself, and `EWOULDBLOCK` still reports as
  `EAGAIN` the way libuv does.
- **`os.constants.errno` was an empty object** — `os.constants.errno.EACCES` was
  `undefined`. It now carries the full table (85 names).
- The deprecated-but-exported `util.is*` predicates (`isBuffer`, `isObject`,
  `isPrimitive`, …), `util.toUSVString`, `util._extend` and
  `process.loadEnvFile()` (dotenv parsing that never overwrites an existing
  variable, exactly like Node) were missing entirely.

The loader and the CLI surface had real defects too, each reproduced with a
package from the registry before it was fixed:

- **`readline` interfaces never emitted `'line'`.** `createInterface()` returned an
  EventEmitter with a `question()` method and nothing else, so a CLI reading stdin
  by line (`cat data | tool`, a REPL loop, `inquirer`) received nothing and hung.
  It is now a real interface: CRLF-aware line buffering, `'line'`/`'close'`/
  `'pause'`/`'resume'`, `question()`, async iteration, `setPrompt`/`prompt`, and
  `readline/promises` with a promise-returning `question()` and `Readline`.
- **`package.json` `"imports"` maps (`#internal` specifiers) did not resolve**, so
  chalk, ora and `@babel/core` died with `Cannot find module '#ansi-styles'`.
  `#name` specifiers now resolve through the nearest `package.json`, including
  `*` patterns, and fail with Node's `ERR_PACKAGE_IMPORT_NOT_DEFINED`.
- **Import attributes (`import data from './x.json' with { type: 'json' }`) were
  left in the rewritten output**, producing a `SyntaxError` (cli-spinners, ora).
- **Slash subpath builtins did not exist**: `require('path/win32')`,
  `path/posix`, `util/types`, `stream/consumers` and `inspector/promises` all threw
  `MODULE_NOT_FOUND` (execa imports `path/win32`). `path.win32` was also the posix
  object with a different `sep`, so `path.win32.join()` returned forward slashes.
- **`module._resolveFilename` was missing**, so `module-alias`-style patching threw.
  `Module` now carries `_resolveFilename`, `_nodeModulePaths`, `_findPath`,
  `_load`, `_extensions`, `_cache` (the real `require.cache`), `globalPaths`,
  `constants`, `findPackageJSON`, `runMain` and the compile-cache/source-map
  stubs, and `require()` resolves through `_resolveFilename` so a patch takes
  effect.
- **`process.env` did not coerce to strings.** `process.env.PORT = 3000` stayed a
  number and `= undefined` vanished, unlike Node (`'3000'`, `'undefined'`);
  `process.env = {...}` now replaces the object too.
- **`process.browser` was `true`.** TypeScript checks it to decide whether it may
  touch `fs`/`path`, so `require('typescript')` silently degraded to a version-only
  stub and `createProgram()` crashed. Node defines no `process.browser`; the
  runtime no longer does either, and typescript 5.9.3 compiles.
- **The built-in `typescript` fallback answered differently from TypeScript.**
  Without an installed `typescript`, `require('typescript')` returns a small
  fallback. `transpile()` returned a Promise, its cache keyed on the source
  length plus two characters (so an edit could return stale output), `<T>`
  generics were mistaken for JSX, and the character-level stripper produced
  invalid JavaScript for generic arrows, `new Map<K, V>()`, overloads, `<T>x`
  assertions, function-type annotations and type-only exports. The fallback
  now behaves like the real API: `transpile()` returns a string and
  `transpileModule()` returns `{ outputText, diagnostics, sourceMapText }`,
  both synchronously. Types are erased by a parser that keeps every line and
  column where it was. Enums, namespaces, parameter properties,
  auto-accessors, `import x = require()` and legacy class decorators
  (`experimentalDecorators`, emitted as `__decorate`/`__param`) are emitted
  the way tsc does. Its output matches tsc's on 1,593 of 1,637 real source
  files (rxjs, immer, zod, effect); the other 44 differ only in equivalent
  enum/namespace form. JSX needs esbuild, which has no synchronous API here,
  so it throws `ERR_WEBNODER_TYPESCRIPT_FALLBACK` (await the WebNoder extension
  `transpileAsync()` instead). Anything else the fallback cannot erase
  faithfully throws the same code instead of emitting wrong JavaScript. Its
  version is `0.0.0-webnoder-fallback`, so `>=4` version checks fail and tools
  that need the real compiler say so. Run `npm install typescript` for type
  checking, `createProgram()` or `compile`.
- **`crypto` GCM accepted any authentication tag.** `setAuthTag()` took tags of
  any length, could be called twice, existed on a `Cipher`, and ignored
  `authTagLength`. Like Node, it now rejects lengths other than 4, 8 and 12–16
  bytes (`ERR_CRYPTO_INVALID_AUTH_TAG`), rejects a second call
  (`ERR_CRYPTO_INVALID_STATE`), and honours `authTagLength` on both sides.
  `crypto.randomUUID()` throws `ENOTSUP` instead of falling back to
  `Math.random()` when the browser has no secure random source.
- **`npm install` left removed dependencies behind.** It now prunes packages
  that are no longer in the tree, as npm does. It only removes packages it
  installed itself (marked by a `.webnoder-package.json` receipt).
- **`fs.glob`/`globSync` were missing and `path.matchesGlob` mishandled `**`** —
  `src/**/*.js` did not match `src/a.js` (a globstar segment must match zero
  directories). `fs.glob`, `fs.globSync`, `fs.exists`, `fchmod`, `fchown`,
  `futimes`, `lutimes`, `chown`, `readv`/`writev`, `fsync`/`fdatasync` and
  `openAsBlob` were added; `stat()` now reports the owner set by `chown`.
- `events.listenerCount`/`getEventListeners`, `timers.active`/`enroll`/`unenroll`,
  `async_hooks.asyncWrapProviders`, `buffer.File`/`resolveObjectURL`,
  `process.getuid`/`getgroups`/`threadCpuUsage`/`finalization`/`assert` and the
  `util._errnoException` family were missing from their modules. The compatibility
  report also counts own property names on both sides now, so an existing but
  non-enumerable member (`process.pid`) is no longer scored as absent.

What the remaining behavioural boundaries actually are (export surface is 100.0% across the 55 scored Node modules; `node:sqlite` and `node:sea` are not provided). [NODE_COMPATIBILITY_REPORT.md](NODE_COMPATIBILITY_REPORT.md) is the authoritative per-module status:

| Area | Status |
|---|---|
| `path`, `url`, `querystring`, `punycode`, `os`, `tty`, `readline`, `perf_hooks`, `string_decoder`, `timers/promises`, `stream/promises` | complete export surface, behaviour implemented |
| `vm` | complete export surface, behaviour implemented; a context is a separate global of JavaScript built-ins and `console` that cannot reach the realm it was created in (`process`, `require`, `fetch`, `Buffer`, `setTimeout`, ... resolve to `undefined`). Node's `timeout` option is accepted but not enforced in a browser worker — a runaway script cannot be preempted and freezes the worker (the kernel's startup watchdog is the only backstop). |
| `events`, `stream`, `assert`, `buffer`, `module`, `worker_threads`, `net`, `fs/promises`, `child_process`, `fs`, `http`, `https` | 100% export surface; `fs` stores in virtual FS, `http`/`https` over virtual loopback, `worker_threads` runs real sibling workers with `SharedArrayBuffer` SPSC rings, and `child_process` supports both async (`spawn`/`exec`/`execFile`/`fork`) and COI sync (`spawnSync`/`execSync`/`execFileSync`) |
| `crypto` | 100% export surface: hashing, HMAC, PBKDF2, HKDF, **scrypt**, random, in-house AES (CBC/CTR/CFB/OFB/GCM), RSA (PKCS#1 v1.5, PSS, OAEP), ECDSA, Ed25519, **ECDH** on P-256/384/521, key-pair generation for rsa/ec/ed25519/x25519, **`X509Certificate`** (PEM/DER), and **`Certificate`** (SPKAC); the rest (sync rsa-pss/DSA key generation, encrypted PEM) throws `ERR_CRYPTO_OPERATION_FAILED` / `ERR_OSSL_UNSUPPORTED` rather than returning wrong bytes |
| `zlib` | 100% export surface: gzip/deflate/inflate round-trip through pako, Brotli (sync, async, streams) through embedded `brotli-wasm`; Zstd throws `ERR_ZLIB_UNAVAILABLE` |
| `wasi` | Preview 1 WASI host (`args`, `environ`, `clock`, `random`, virtual-FS `fd_*`/`path_*`, `poll_oneoff` clocks & fds, `runChild`, SAB-backed memories) and virtual-loopback `sock_accept`/`sock_recv`/`sock_send`/`sock_shutdown`; `proc_raise` returns `ENOSYS` |
| `tls`, `http2`, `dgram`, `dns` | virtual loopback: `tls` servers/clients with SNI, ALPN and `X509Certificate` checks, `http2` sessions and streams (also across workers), `dgram` loopback UDP; `dns` resolves loopback/IP literals offline and other names over DNS-over-HTTPS when CSP allows. External raw TCP/UDP/TLS is impossible from a browser and fails with stable codes; outbound HTTP(S) goes through `fetch` or the host relay |
| `cluster` | real: `fork()` starts a `VirtualNodeWorker` with its own module cache, `cluster.workers`, `fork`/`online`/`message`/`exit` events and two-way IPC. There is no OS process or shared listening socket |
| `inspector`, `domain` | `inspector` has a real `Session` (command routing, `Network`, console routing) but no DevTools debugger agent; `domain` is a minimal compatibility host |

Compatibility with **frameworks** is therefore bounded by three things, in order
of impact: native addons (SWC/lightningcss/oxide, Turbopack), external raw
sockets, and memory (one browser tab's heap; threads are real Web Workers, but
without cross-origin isolation they cannot share memory). Everything else — module resolution, ESM/CJS interop, bundler
transforms, HTTP servers on loopback — is implemented.

## HTTP over the virtual loopback

`http.request` is a real `ClientRequest`, not a `fetch` wrapper. Requests to
`localhost`/`127.0.0.1` are delivered straight to the `http.createServer` handler
in the same worker, so a proxy inside the runtime can talk to a dev server inside
the runtime without touching the network:

```js
const req = http.request({ port: 4000, path: '/api/items?limit=2', headers: { accept: 'application/json' } });
req.setTimeout(5000, () => req.destroy(Object.assign(new Error('socket hang up'), { code: 'ETIMEDOUT' })));
stream.pipe(req);            // body streaming, exactly as http-proxy-middleware does it
req.on('response', res => res.pipe(process.stdout));
```

Node semantics covered by `test/http-loopback.test.mjs` (15 cases): header
get/set/remove helpers, `auth` → Basic, `path`/`pathname`/`search` precedence,
`'finish'` before `'response'`, stream piping into the request, custom status
messages, `'timeout'` without an implicit destroy, `abort()` → `ECONNRESET`,
`ECONNREFUSED` for closed ports, `https.request` over the same virtual
transport, and `ServerResponse.assignSocket()`/`detachSocket()`. When the target port belongs to **another** virtual process (the
usual case for `npm run dev`, where Vite runs in a child worker), the request is
relayed through the kernel instead of failing, so a proxy in one process reaches
a server in another. Non-loopback `https` still uses the browser stack, and the module now
exports `STATUS_CODES` (all 63), `METHODS`, `maxHeaderSize`,
`validateHeaderName`/`validateHeaderValue`, `Agent`, `globalAgent` and the
platform's WHATWG `WebSocket` classes when present.

## Framework matrix

`npm run matrix` installs real frameworks from the npm registry into the virtual
filesystem, boots them inside the worker runtime and records what happened. These
are not mock packages: the tarballs, dependency trees and integrity metadata come
from registry.npmjs.org, and each row runs the framework's own API. The latest
run passes **43 / 43** checks across 2,314 installed packages (see
[FRAMEWORK_COMPATIBILITY_REPORT.md](FRAMEWORK_COMPATIBILITY_REPORT.md) for the
verbatim table and notes):

| Framework / check | Version | What the smoke test does |
|---|---|---|
| express | 5.3.0 | `app.listen()` + `app.get()` route answered through the virtual HTTP client (query parsing included) |
| koa | 3.3.0 | `app.callback()` mounted on `http.createServer`, JSON body via `ctx.body` |
| fastify | 5.12.8 | `fastify.listen()`, route plugin loading, `fastify.close()` |
| hono | 4.13.21 | `app.fetch(new Request(...))` with routing and `c.json()` |
| nestjs | 12.6.0 | `@nestjs/core` + `@nestjs/platform-express` serving HTTP 200 on loopback |
| react | 19.3.1 | `react-dom/server` `renderToString()` |
| vue | 3.5.46 | `createSSRApp()` + `@vue/server-renderer` |
| preact | 11.2.0 | `preact-render-to-string` — preact 11 is **ESM only** |
| svelte | 5.59.1 | `svelte/compiler` compiles a component — ESM only, reached through a subpath export |
| angular | 22.3.0 | `@angular/platform-server` `renderApplication()` SSR of a standalone component |
| astro | 5.18.2 | static build emitting `dist/index.html` via Vite + esbuild WASM + Astro compiler (Astro 6 needs Node `>=22.23.4`) |
| sveltekit | 2.70.4 | `svelte-kit sync` + Vite 7.3.8 + `@sveltejs/adapter-node` build (SvelteKit 3 / Rolldown thread pools excluded) |
| remix | 2.17.5 | Remix v2 esbuild server build (`@remix-run/dev`) emitting the server bundle |
| next | 15.5.29 | loads `next` and resolves native `@next/swc-linux-x64-gnu` to `@next/swc-wasm-nodejs` via the native-fallback map, compiling JSX via `transformSync` |
| nuxt | 4.4.8 | bounded Nuxt 4 dev SSR: `loadNuxt` + `build(nuxt)` connects Vite-node over Unix socket IPC to Nitro in its virtual `worker_threads.Worker` and renders `app/app.vue` over loopback HTTP; Nuxt `>=4.5.0` needs Rolldown worker threads |
| vite (+ 8 vite-* rows) | 6.4.6 | bounded Vite 6 coverage: Node API dev transform/serving, React dev/build, CLI `vite build`, and HMR WebSocket/invalidation using embedded WASM Rollup/esbuild |
| esbuild | 0.28.2 / 0.25.12 WASM | embedded Go-WASM `esbuild` transforms TypeScript/JS through the bridged `fs` |
| tailwind-4 / tailwind-3 | 4.3.5 / 3.4.19 | compiles CSS utilities (`@tailwindcss/postcss` and v3 PostCSS plugin) |
| mocha, stylelint, chokidar, prettier, eslint | latest | test runner, CSS/JS linters, directory watcher, code formatter |
| hapi | 21.4.13 | `Hapi.server()` + `server.start()` answering a real request through the virtual HTTP client |
| socket.io | 4.8.4 | Engine.IO polling handshake (`/socket.io/?EIO=4&transport=polling`) returns a session id |
| graphql | 17.1.0 | `buildSchema()` + `graphql()` executes `{ hello }` |
| zod | 4.6.7 | schema parse accepts a valid payload and rejects an invalid one |
| typescript | 5.9.3 | `transpileModule()` compiles TypeScript (typescript 7 is native-only, so the row pins `^5`) |
| babel | 8.1.3 | `@babel/core` + `@babel/preset-react` transform JSX into `createElement` calls |
| postcss | 8.5.33 | a plugin pipeline rewrites a declaration |
| sass | 1.108.2 | `compileString()` compiles SCSS |
| yargs | 18.2.0 | a real CLI parses `--port`/`--name` with type coercion |
| chalk | 6.0.1 | ESM default export, resolved through the package's `#ansi-styles` **imports** map |
| dotenv | 18.0.10 | reads a `.env` file into `process.env` |

The result of the last run is committed to `o/compat/framework-matrix.json`
(version, package count, what ran and the exact error when it fails), and
`npm run matrix:check` fails if a framework that used to work stops working.
When a package attempts to load a `.node` native addon, the resolver consults
its native-fallback map (and `WEBNODER_NATIVE_FALLBACK` overrides) to redirect
known binaries (such as `@next/swc-*` → `@next/swc-wasm-nodejs`) to an
installed JS/WASM twin, or fails honestly with `ENOSYS` (`test/native-fallback.test.mjs`).

Known limits, measured rather than hidden:

- **Vite support is real but bounded.** The framework matrix runs Vite 6's
  Node API (plus Vite 7.3.8 under SvelteKit) with embedded WASM Rollup/esbuild
  providers: dev HTTP, TypeScript transforms, a production fixture build, React
  integration, and virtual HMR transport/invalidation pass. `vite build` now
  runs through a tested CLI compatibility path for a TypeScript entry and emits
  a production bundle. Common options in that adapter are intentionally
  limited; arbitrary CLI options, plugins, optimizeDeps and large projects are
  not established. Unsupported options fail explicitly instead of being ignored.
  Browser DOM HMR has been verified for one fixture (Vite 6, one CSS+SVG module
  graph, opt-in loopback service-worker preview): an edit reaches `import.meta.hot` and
  updates the DOM with no reload. Plugin fast-refresh (React/Vue), multi-module
  update graphs and other frameworks' HMR clients remain unverified.
- **`http` upgrade / WebSocket handshakes work on the virtual loopback, not
  across a real socket.** An in-process duplex stands in for the TCP pair: the
  client writes an RFC 6455 handshake, the server sees `'upgrade'` with one half
  and the client reads `101` from the other. That is enough for a Vite HMR client
  (verified in-browser) and for `ws`-style servers that do not inspect the
  socket. What is missing is an OS socket: `getsockname()`/`remoteAddress` are
  synthesized, backpressure and half-close are approximated, and a library that
  needs the real descriptor will notice.
- unmapped native addons (lightningcss native binaries, Turbopack, Rolldown WASI
  thread pools) cannot run in the worker runtime. Packages
  checking the Node version see `v22.22.3+webnoder`: the `+webnoder` part is
  semver build metadata, so version ranges such as `>=18` still match.
- **Blocking `Atomics.wait` in an in-realm worker thread fails fast.** Without
  cross-origin isolation, a `worker_threads` Worker shares the runtime's one
  thread, so an untimed wait could never be woken. It throws
  `ERR_WEBNODER_ATOMICS_WAIT` instead of freezing the tab. Pools that wait that
  way by default (tinypool, piscina) need `useAtomics: false`; vitest's own pool
  already works (see *Heavy real-dependency stress* below).
- **TypeScript 7 (the native Go compiler) is out of scope**: use the
  `typescript@5`/`6` JavaScript compiler, which `tsc`, `ts-node`-style loaders
  and the matrix use.
- **Shell programming beyond POSIX sh and common bash:** blocks, functions,
  arrays, brace expansion, `(( … ))`, C-style `for`, `$'…'`, process
  substitution and `awk` work (see *Terminal*), but `select` and job control
  do not. Put that logic in a `node` script.

### Heavy real-dependency stress

`npm run heavy-deps -- --group=<name>` installs the **latest** releases of
widely used packages from the public npm registry into the runtime (booted the
way the IDE boots it) and runs a behavioural check per area. Each check does
real work, not just `require()`: HTTP round trips over the virtual network,
crypto, worker threads, child processes, builds and test runs. Every check
script also passes on real Node (the same files are the oracle).

| Group | Direct deps | Checks | What runs |
|---|---|---|---|
| `backend` | 29 | 9 | express + helmet/cors/compression/rate-limit/multer, Apollo Server, ws, axios, JWT/bcrypt, joi/yup/ajv, winston/pino, nodemailer (stream transport), execa, passport |
| `data` | 28 | 8 | sql.js, drizzle, kysely, knex, typeorm + class-validator, mongoose/pg/mysql2/ioredis protocol clients, date libraries, immer/zod/superjson/msgpackr/protobufjs, bullmq |
| `documents` | 32 | 7 | pdf-lib, pdfkit, exceljs, xlsx, docx, jszip/archiver/tar/adm-zip/unzipper, markdown, cheerio/jsdom, template engines, CSV/XML/YAML, jimp, qrcode, katex |
| `frontend-ssr` | 26 | 5 | React 19 SSR with router/query/redux/styled-components/emotion, Vue + pinia SSR, Svelte 5, Preact, Solid, MDX, i18next |
| `cloud-sdk` | 24 | 5 | AWS S3/DynamoDB/SQS + presigner, Azure Blob, Google Cloud Storage, OpenAI, Anthropic, Stripe, Octokit, Slack, Sentry, OpenTelemetry, got/node-fetch/undici, gRPC (against local mocks) |
| `tooling` | 27 | 2 + 9 commands | TypeScript, Babel, esbuild/SWC WASM, rollup, webpack, terser, PostCSS/Sass/Less, ESLint, Prettier, and **jest, vitest and mocha** running real test suites |

`--only=a,b` runs selected checks and `--json=out.json` writes a machine-readable
result. Run one group per process; a group's `node_modules` can be several
hundred MB. Results depend on the machine and the registry at the time of the run.

### Template command sweep

`node tools/run-all-commands.mjs --only=<template>` boots a fresh runtime per
template and runs what a user would type: `npm install`, every package script
(`start` after a `build`), the reported `npm start dev`, the template's own
CLI commands and a battery of about 60 shell commands. Without `--only` it
sweeps all 12 templates; give each heavy Next/Nuxt template its own process.
Failures are written to `test/.run-all-failures/<group>-<template>.txt`.
`WEBNODER_SWEEP_DEBUG=1` adds every runtime message (notices, kernel calls)
to the report of a command that failed without output.

The sweep runs in Node, where a program's child processes share one realm
instead of getting their own worker, so it cannot reproduce a worker pool
faithfully. Three rules keep it honest about that:

- in a Next template, a command that left a server running is followed by a
  fresh runtime (the same project files) before the next build, so the old
  server cannot trip over the rebuild;
- a Next build counts as finished only once `.next/BUILD_ID` and
  `.next/export-marker.json` exist, not when the shell returns;
- Next's page-data step runs in a jest-worker child. In the harness that
  child shares the parent's realm and has no real IPC channel, so after
  compiling, the build can wait forever at "Collecting page data" while the
  shell has already returned 0. Such a build is recorded as a `LIMIT` with
  the stage it reached, and `npm start` after it is skipped as a `LIMIT`. A
  build that fails, or does not finish compiling, is a `FAIL`. The real
  browser gives every process its own worker, and `npm run e2e:acceptance`
  builds, rebuilds and starts both Next templates there.

## ES modules

`require()` of an ES module works, including ESM-only packages. The loader
tokenizes the source (strings, template literals, comments and regex literals are
handled, so `"import x"` inside a string is not touched), rewrites static
`import`/`export` into CommonJS bindings and evaluates the result in a wrapper
whose parameters cannot collide with module locals (`vite` declares its own
`__dirname`).

What the transform supports, all covered by `test/esm-loader.test.mjs`:

- default, named, aliased and namespace imports; side-effect imports;
  `export default` for values, functions and classes; `export { … }`,
  `export { … } from`, `export * from`, `export * as ns from`;
- `export const/let/var`, destructuring declarations (`export const { a, b: c,
  ...rest }`, array patterns), `export function`, `export async function`,
  `export class`, generators;
- `import.meta` (`url`, `filename`, `dirname`, `resolve`) and dynamic `import()`
  in both ESM and CommonJS files, resolved through the same virtual loader;
- `package.json` `"type": "module"`, `.mjs`/`.cjs` extensions, `"exports"` maps
  with conditions and `*` patterns (so `svelte/compiler` resolves), CommonJS ⇄
  ESM interop in both directions, and circular graphs.

Exported bindings are live through getters, so `export let counter` updates when
the module mutates it, and load-time circular graphs (`export function`
hoisting, bottom exports, `export *` re-exports) resolve once exports settle.
Two deliberate limits: top-level `await` is rejected with Node's
`ERR_REQUIRE_ASYNC_MODULE` code (there is no synchronous way to wait), and
post-evaluation `export let` reassignments in a cycle update namespace objects
but remain snapshotted for destructured named imports taken during loading.

## Accessibility

The IDE follows the WAI-ARIA Authoring Practices patterns for what it builds:

- **File tree:** one Tab stop (roving tabindex). ↑/↓ move, ←/→ collapse,
  expand or go to the parent, Home/End jump, Enter opens, Shift+F10 or the
  Menu key opens file actions.
- **Editor tabs:** the tab is the focusable control, labelled with unsaved
  state. ←/→/Home/End switch, Delete closes, and the editor is a `tabpanel`
  labelled by the active tab.
- **Resizers:** window splitters with `aria-valuenow` and `aria-controls`.
  Arrow keys resize, Home/End go to the limits.
- **Quick open (Ctrl/⌘+P):** a combobox with `aria-activedescendant` over a
  listbox.
- **Dialogs:** native modal dialogs labelled by their heading, with focus
  returned on close.
- **Announcements:** runtime ready/error, command exit and npm install results
  go to a polite live region.
- **Terminal:** *Editor settings → Terminal screen reader mode* turns on
  xterm's accessible output mirror.
- **Display:** text meets 4.5:1 contrast, including dim (SGR 2) and coloured
  terminal output, via `minimumContrastRatio`. Every focusable control shows a
  focus ring. Forced-colors (Windows High Contrast) and reduced-motion styles
  are included.

`test/browser/ide-accessibility-e2e.cjs` runs axe-core (WCAG 2.2 A/AA plus best
practices) on the workspace, the palette, all nine dialogs, a running project
and a phone viewport. It also drives every pattern above with real key presses
in Chromium, Firefox and WebKit, as part of the acceptance matrix.
`test/ide-accessibility.test.mjs` guards the markup in `npm test`.

Limits, stated plainly:

- The code editor is CodeMirror 5 in `textarea` input mode, chosen for
  mobile IME reliability. Screen readers get its text input but not the rich
  structure a CodeMirror 6 editor would give. axe's
  `scrollable-region-focusable` finding on `.CodeMirror-scroll` is the one
  accepted exclusion: keyboard users scroll it with the caret.
- Automated rules and scripted key presses catch only part of what real
  assistive-technology users hit. No testing with NVDA, JAWS, VoiceOver or
  TalkBack users has been done yet.

## Offline shell

`o/site/coi-sw.js` is one service worker doing two jobs, because a scope can only
have one:

1. injects COOP/COEP/CORP so the page becomes cross-origin isolated on any static
   host (SharedArrayBuffer, JSPI, WASIX);
2. caches the single-file shell (`webnoder-shell-v6`, network-first for
   navigations, stale-while-revalidate for static assets) so the IDE, editor
   and terminal still open with no network.

What it caches is deliberately narrow, because the framework adapters let it
control a host application (`Service-Worker-Allowed: /`): only GET navigations
and static subresources (script, style, image, font, manifest, worker) inside
its own scope, never with an `Authorization` header, never a response marked
`no-store`, keyed by exact URL (so `?v=` cache busting works) and capped at 96
entries. `fetch()`/XHR calls (your API), non-GET requests, registry traffic and
`Range` requests always go to the network. The streaming installer owns the
last two. Offline fallback reads only this worker's cache, never other caches
on a shared origin. Preview cookies (service-worker previews) are mirrored to
Cache Storage so a browser stopping the idle worker does not log the app out;
post `{ type: 'clear-preview-cookies', port }` to the worker to clear them.
The worker only obeys control messages (`status`, `clear-cache`,
`clear-preview-cookies`, `skip-waiting`, `deregister`, `webnoder-sw-open`)
from the IDE page itself: an in-scope window that is not a preview. A preview
page runs your users' app code on the IDE origin, so its messages are ignored
without a reply. It cannot unregister the worker, wipe the cache or cookies, or
claim another tab's port routing.
`offline status` / `offline clear` in the terminal report and rebuild the
cache, and `WebNoder.status().offlineShell()` exposes it to the page.

When `coi-sw.js` is not served (a lone copy of the HTML, or the
`ide-input`/`react-api-ide` acceptance suites, which return 404 on purpose),
registration fails with one console warning and the IDE keeps running with
sandboxed previews. Subdomain previews (`previewOrigin` with `p{port}-{id}`
labels) route every request on a `p<port>[-id].` host to that port, so do not
host the IDE itself on a hostname whose first label looks like `p3000` or
`p1-staging`.

## Node compatibility

The worker runtime aims at "modules load and common code paths work", not
byte-for-byte Node:

- `async_hooks` (`AsyncLocalStorage` propagates across `await`, promises,
  timers, `process.nextTick`, fs callbacks and `for await`; the module loader
  rewrites `await` because a worker has no V8 promise hooks),
  `AsyncResource`, `util.parseArgs`,
  `util.isDeepStrictEqual`, `util.types`, `util.styleText`, `buffer.isUtf8`,
  `buffer.atob/btoa`, `module.createRequire`/`builtinModules`/`isBuiltin`,
  `url.fileURLToPath`/`pathToFileURL`, `path.posix`/`win32`, `vm.Script`,
  `perf_hooks.PerformanceObserver` are implemented;
- `child_process` runs through separate workers (8 processes), including both
  async (`spawn`, `exec`, `execFile`, `fork`) and synchronous (`spawnSync`,
  `execSync`, `execFileSync` via cross-worker `SharedArrayBuffer` +
  `Atomics.wait` under cross-origin isolation, falling back cleanly to
  `ERR_NOT_SUPPORTED` when COI is unavailable); `net` covers loopback TCP,
  `http`/`https` speak the same virtual loopback (see below);
- `crypto` includes a from-scratch AES core (CBC, ECB, CTR, CFB, OFB and GCM
  with AAD and auth-tag verification), `Hash`/`Hmac` classes with `copy()`,
  `crypto.hash`, `hkdf`, Miller-Rabin `checkPrime`/`generatePrime`, the eight
  RFC modp Diffie-Hellman groups, `KeyObject`/`createSecretKey`,
  `generateKey('aes'|'hmac')` and `getCipherInfo`, `X509Certificate` and
  `Certificate` (SPKAC), plus **RSA** implemented on
  BigInt: PEM/DER/JWK key parsing, PKCS#1 v1.5 signatures, PKCS#1 v1.5 and OAEP
  encryption, all byte-identical to OpenSSL and asserted in
  `test/crypto.test.mjs` (ciphers) and `test/crypto-asymmetric.test.mjs` (keys,
  signatures, encryption, X.509/SPKAC);
- `dns` and `dns/promises` resolve over DNS-over-HTTPS, because a browser cannot
  open a UDP socket: `resolve4/6`, `resolveMx/Txt/Caa/Srv/Soa/Tlsa/Naptr/Ns/Ptr`,
  `resolveAny`, `reverse`, `lookupService`, `lookup` and `Resolver.setServers`
  all return Node-shaped records (`test/dns.test.mjs`);
- `worker_threads` runs real sibling Web Workers orchestrated by `frame-kernel`
  (up to `16` concurrent threads under cross-origin isolation with SPSC
  `SharedArrayBuffer` ring mailboxes, `MessageChannel`/`MessagePort` transfer,
  `BroadcastChannel`, `getEnvironmentData`/`setEnvironmentData`, `SHARE_ENV`,
  and `postMessageToThread`, falling back to `postMessage` when `SharedArrayBuffer`
  is unavailable); `dgram` is a virtual UDP bus that delivers to sockets bound
  in the same runtime and answers `ENOTSUP` for anything leaving the browser;
- a program run from the terminal gets Node's exit lifecycle. `beforeExit`
  fires when it runs out of work, and again after each round of work its
  listeners schedule. Then `exit` fires with the final code: a listener can
  still set `process.exitCode` or call `process.exit()`, and an uncaught error
  skips `beforeExit`. An unreferenced `Worker` does not keep the program alive
  and ends with it. A program that leaves a server listening keeps running in
  the background, so it gets neither event (`test/node-parity-regressions.test.mjs`
  compares all of this with real Node);
- no native addons. `node:test` is a real runner: test files run their tests
  after the entry evaluates and exit 1 on failure, with the `spec`, `tap` and
  `dot` reporters, `--test-name-pattern`, hooks, subtests, `skip`/`todo`, and
  `node --test` file discovery (`test/node-test-runner.test.mjs`). `mock`
  provides `mock.fn`, `mock.method` (with an optional implementation),
  `mock.reset`/`restoreAll`, and a port of Node's `mock.timers` that fakes
  `setTimeout`, `setInterval`, `setImmediate`, `Date` and
  `timers/promises`'s `scheduler.wait` (`enable`, `tick`, `runAll`, `setTime`,
  `reset`, with Node's errors). Each test's `t.mock` is its own tracker and is
  restored when the test ends. `mock.getter`/`mock.setter` are not
  implemented. `--test-concurrency` is accepted but test files always run one
  after another, as with `--test-concurrency=1`. Coverage
  (`--experimental-test-coverage`), snapshots and watch mode are not
  implemented.
  vitest runs on all four pools (`forks`, `threads`, `vmThreads`, `vmForks`)
  with or without cross-origin isolation; memory that is really shared between
  workers needs isolation. jest 30 runs CommonJS suites, including fake
  timers and its on-disk cache, and native ESM suites under
  `--experimental-vm-modules`.

Anything unsupported throws an explicit `Error` with a stable `code` instead of
failing silently. `crypto.scrypt`/`scryptSync` (RFC 7914 Salsa20/8 + BlockMix),
`crypto.createECDH` (P-256, P-384, P-521, with compressed/hybrid point codecs and
`ECDH.convertKey`), `crypto.X509Certificate`, and `crypto.Certificate` are
implemented in-house and compared with OpenSSL, as are RSA (PKCS#1 v1.5, PSS,
OAEP), ECDSA and Ed25519 signing, and key generation for `rsa`, `ec`,
`ed25519` and `x25519` (sync and async). The asymmetric gaps that remain are
sync `rsa-pss` and DSA key generation and encrypted PEM keys. Brotli runs
through embedded `brotli-wasm`; Zstd fails with `ERR_ZLIB_UNAVAILABLE` and the
reason instead of a wrong result.

## Running on a browser that is not your dev machine

`test/degraded-browser.test.mjs` boots the same single file with the globals a
constrained worker does not have — no `fetch`, no `crypto`/`crypto.subtle`, no
`CompressionStream`, no `SharedArrayBuffer`, no `caches`/`localStorage`/`indexedDB`,
no `navigator` — and then writes files, runs a script through the terminal,
serves a virtual HTTP request, compresses with gzip/deflate and hashes with
SHA-256/HMAC. What cannot work there fails by name (`ENOTSUP` for a missing
CSPRNG, `ENETUNREACH` for a missing network) rather than with a `ReferenceError`
at import time.

`test/node-prefix.test.mjs` and `test/developer-apps.test.mjs` cover the other
half: `require('fs')` and `require('node:fs')` are the same object,
`module.builtinModules` matches the running Node's public list, and real programs
— a routed JSON API, a CLI that reads argv and piped stdin, a stream pipeline
into gzip, an HMAC-signed token, an ESM entry with top-level `await`, a timer
queue — are written into the virtual project and run with `node app.js`.

## Limits

- install budgets: 64 MiB compressed / 256 MiB unpacked per package, 512 MiB and
  2,048 packages per graph, 64 MiB per file;
- dependency checkpoints: 128 MiB compressed per project;
- source workspace: half of the origin quota, floored at 64 MiB and capped at
  20 GiB, with a quarter of that per file (16 MiB floor, 256 MiB ceiling) and
  20,000 entries;
- preview request bodies: 1 MiB, preview pages: 16 MiB;
- three resident process groups; extra groups wait.

The source workspace is measured, not guessed: the editor, the ZIP importer,
`df`/`statfs`, the runtime filesystem and the browser kernel all read one rule
(`npm test` compares the two copies of it). Each file also has to become one
IndexedDB value, so the per-file ceiling stops at 256 MiB, well below V8's
~512 MiB string limit. Autosave stores one record per distinct file content,
keyed by SHA-256, plus a small manifest — a 20 GiB workspace no longer has to
fit in a single value, and a debounced save only rewrites what changed. When a
browser reports no quota (some private browsing modes) the budget stays at
the historical 64 MiB, so nothing regresses.

The rest are deliberate: they turn an out-of-memory crash into a clear message.
