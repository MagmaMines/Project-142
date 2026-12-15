# WebNoder Battle Test Report

**Date:** 2026-12-15
**Branch:** `arena/d875375e-project-142` · **Base:** `6aa1586` plus uncommitted fixes from four rounds
**Final artifact:** `webnoder-standalone.html` sha256 `7ded89b56c1655d58836807a6c1bb27b315c96dc942c56e32e249e175e407e75` (7.94 MiB) · embed kernel `645ebb46fe155693` (7412 KiB)
**Scope:** every test surface the repository ships, plus a new heavy real-dependency stress suite, run to completion against the **final** artifact. Each runtime fix triggered a rebuild, and every affected surface was run again on the new bundle.

## Executive summary

Round 3 asked for an "enterprise grade" check: install the latest releases of the packages real backends, data layers, document pipelines, SSR apps, cloud integrations and toolchains depend on, make them do real work, and fix whatever breaks.

- **45/45 heavy-dependency checks pass** in six groups with 166 direct dependencies, all latest versions from the public registry. Every check script also passes on real Node 22 (the same files are the oracle).
- **621/621 tests**, **137/137 Node.js parity checks**, **86/86 output-fidelity checks**, **43/43 frameworks**, **50/50 real-browser acceptance checks** (last full acceptance run) plus **8/8 IDE accessibility checks** (axe-core WCAG 2.2 A/AA in 13 UI states and real-key APG patterns), **19/19 embed checks**, browser evidence 11/11 suites on Chromium, Firefox and WebKit, worker threads 7/7, HMR, smoke.
- **Template sweep:** every npm script of all 12 starter templates, 0 failures. The two Next templates now report their production builds honestly as 4 harness `LIMIT`s each: the Node test harness cannot run Next's worker pool, and its old checks had been passing builds that never finished (also in the committed version). Real Next builds are proven in Chromium by the acceptance suite.
- **Round 4** added POSIX shell control flow (`if`/`for`/`while`/`case`, functions, subshells) and fixed a `vm` gap that the brand-new jsdom 31.3 exposed. See *Round 4* below; every gate was rerun on the resulting artifact.
- **Defects found and fixed in round 3:** see *Round 3* below. Each has a regression test, a parity fixture compared with real Node, or a sweep/e2e that fails without it.

**Out of scope, as agreed:** native addons (`.node`) and native executables. The item the user marked "unsupported now" was not implemented; it and the other gaps are listed under *Known limits*.

## Surfaces run (final bundle)

| Surface | Command | Result |
|---|---|---|
| Unit + integration | `npm test` | **621/621** (+1 lockfile-respecting `npm install`; +2 SDK lifecycle fail-fast and SW control-message trust; round 3: 546; +7 shell/`vm`; +22 private registries + SSO; +4 watchdog and acceptance runner; +5 cross-browser regressions (single-import-map prefetch, no blocking persist() at boot, no inline module wrappers, superseded boots, kernel hello handshake); +6 sync relay and third-party notices; +5 release hygiene: version source, doc links, error-code catalogue, package allowlist, live workflows; +9 Node output fidelity; +7 IDE accessibility markup; +7 service-worker cache policy and cookie persistence) |
| Node.js parity | `npm run differential` | **137/137** identical to Node 22.22.3 (round 2: 129) |
| Node output fidelity | `npm run fidelity` | **86/86** checks, **1483/1483** lines byte-identical to pinned Node 22.22.3 output: `util.inspect` (2 corpora × 14 option sets), `console.log`, `node:assert` messages/diffs, deep equality, stack positions, 78 error shapes |
| Heavy real-dependency stress | `npm run heavy-deps -- --group=<g>` ×6 | **45/45** (table below) |
| Framework matrix | `npm run matrix:check` | **43/43**, no regression vs `o/compat/framework-matrix.json` |
| Real-browser acceptance (14 suites) | `npm run e2e:acceptance` | **50 PASS, 0 FAIL** on the 13 suites of the last full run, including `next build` + rebuild for both Next templates and `nuxt dev`. The new `ide-accessibility` suite (8 PASS) has run in the browser matrix but not yet in a full acceptance run (the Next builds need about 3.5 GB) |
| Browser matrix evidence | `npm run e2e:browser-matrix -- --browser chromium --report BROWSER_TEST_RESULTS.json` | **14/14 suites in 8 groups** on Chromium 158.0.8127.0 (local), Firefox 159.0 and WebKit 27.2 (CI 49555196219), for one SDK bundle; checksums in `BROWSER_TEST_RESULTS.json` |
| Embed suite | `npm run embed:e2e` | **19/19** |
| Browser HMR e2e | `npm run e2e:browser` | **PASS** |
| Worker-threads e2e | `npm run e2e:threads` | **7/7** |
| Standalone smoke | `npm run standalone:smoke` | **PASS** |
| Template command sweep | `node tools/run-all-commands.mjs --only=<id>` ×12 | **0 FAIL** in every template; Next: 4 documented harness limits each |
| Reports (5 documents) | `npm run reports` | regenerated |
| Stage / release candidate | `npm run deploy:stage`, `npm run release:candidate` | OK; `CANDIDATE-STATUS.txt` still gated (not cleared for commercial distribution) |

### Heavy real-dependency stress (`tools/heavy-deps.mjs`)

Each group installs the latest releases into the runtime, booted the way the IDE boots it, and runs behavioural checks: HTTP round trips over the virtual network, crypto, worker threads, child processes, builds and test runs, not just `require()`.

| Group | Direct deps | Checks | What runs |
|---|---|---|---|
| `backend` | 29 | **9/9** | express + helmet/cors/compression/rate-limit/multer, Apollo Server, ws, axios, JWT/bcrypt, joi/yup/ajv, winston/pino (worker-thread transport), nodemailer, execa, passport, rxjs |
| `data` | 28 | **8/8** | sql.js, drizzle, kysely, knex, typeorm + class-validator, mongoose/pg/mysql2/ioredis protocol clients, date libraries, immer/zod/superjson/msgpackr/protobufjs, bullmq |
| `documents` | 32 | **7/7** | pdf-lib, pdfkit, exceljs, xlsx, docx, jszip/archiver/tar/adm-zip/unzipper, markdown, cheerio/jsdom, template engines, CSV/XML/YAML, jimp, qrcode, katex |
| `frontend-ssr` | 26 | **5/5** | React 19 SSR with router/query/redux/styled-components/emotion, Vue + pinia, Svelte 5, Preact, Solid, MDX, i18next |
| `cloud-sdk` | 24 | **5/5** | AWS S3/DynamoDB/SQS + presigner, Azure Blob, Google Cloud Storage, OpenAI, Anthropic, Stripe, Octokit, Slack, Sentry, OpenTelemetry, got/node-fetch/undici, gRPC (against local mocks) |
| `tooling` | 27 | **11/11** | TypeScript, Babel, esbuild/SWC WASM, rollup, webpack, terser, PostCSS/Sass/Less, ESLint, Prettier, and **jest, vitest and mocha** running real suites |

**Oracle:** every check file was also run on real Node 22.22.3 with the same `package.json` (`45/45`). One check (`backend/logging`) was racy on real Node: pino unrefs its transport worker once it is ready, so Node could exit before the transport's `close`. The check now holds the program open until `close`, as pino's documentation advises.

### Template sweep detail (final runtime, one fresh process per template)

Round 4: all 12 templates were swept on the shell-control-flow runtime, with the counts below unchanged from round 3. Two narrow fixes followed: `vm` `DONT_CONTEXTIFY` built-ins, and rejecting `NAME=(…)` arrays. The sweep's vite-native run (75/75), all heavy groups, acceptance and the other gates were then rerun on the final artifact.

| Template | Checks | Result |
|---|---|---|
| vite-native | 75/75 | PASS |
| next-app-native | 67/71 + 4 LIMIT | PASS (build steps: harness limit, see below) |
| next-pages-native | 67/71 + 4 LIMIT | PASS (build steps: harness limit, see below) |
| express-native | 68/68 | PASS |
| nuxt-native | 69/69 | PASS |
| processes | 66/66 | PASS |
| http | 66/66 | PASS |
| script | 66/66 | PASS |
| html | 68/68 | PASS |
| react | 68/68 | PASS |
| express | 71/71 | PASS |
| wasm | 66/66 | PASS |

Each run includes the shell battery. Here-strings (`<<<`), the four `LIMIT` entries of round 2, now work. Registry-backed battery checks such as `npm view express` depend on the network and can time out on a slow link.

## Round 4: shell control flow

The NodePod comparison showed one gap that mattered to the user: the terminal could not run shell programs. Round 4 implements POSIX `sh` control flow in the virtual shell, then reran every gate.

### What the shell now runs

| Feature | Notes |
|---|---|
| `if` / `elif` / `else` / `fi`, `while` / `until` … `do` … `done`, `for NAME [in WORDS]` | Conditions are full command lists; `for` without `in` walks `"$@"`; words are glob-expanded |
| `case WORD in PAT\|PAT) … ;; esac` | Glob patterns, character classes, `*)` default |
| Functions: `name() { …; }` and `function name { …; }` | Own positional parameters, `return [n]`, `local`, recursion (including inside `$(( $(f) ))`) |
| `{ …; }` groups and `( … )` subshells | A subshell keeps its `cd`, variables and functions to itself |
| Redirects and pipes on a whole block | `done > file`, `done < file`, `cmd \| while read …`, heredocs into `while read`, `{ …; } \| wc -l` |
| New builtins | `read [-r] [-p] [-s]` (IFS field splitting, last name takes the rest), `break [n]`, `continue [n]`, `return`, `shift`, `local`, `eval`, `command [-v\|-V]`, `type`, `seq` |
| Semantics kept from `sh` | `set -e` is not triggered inside conditions or `&&`/`\|\|`; unknown commands give `127` and the script continues; `exit` inside `$( )` ends only the substitution and sets `$?` (as bash does); loops yield every 30 ms so Ctrl+C stops `while true` |

**Behaviour change (glob):** an unquoted pattern now expands to paths *relative to the pattern* (`ls *.txt` gives `a.txt b.txt`, not absolute paths) and skips dotfiles unless the pattern starts with `.`, as `sh` does. Quoted patterns are still passed through unchanged.

**Still bash-only, not implemented:** `for ((…))`, `(( ))`, arrays (`a=(…)`), `select` and job control fail with an explicit error; brace expansion `{a,b}` and `$'…'` stay literal, exactly as in POSIX `sh` (dash). Two simplifications: `"$@"` becomes separate words only in `for`, and inside a block only `read` consumes the block's redirected stdin.

**Coverage:** `test/shell-control-flow.test.mjs` runs 38 scripts, each expectation taken from real `bash`/`sh` (`bash` passes 38/38), plus the existing shell battery in every template sweep. The same 38 scripts run in NodePod 1.11.2 pass 26/38: it cannot redirect into or pipe out of `while read`, `break 2`, `command -v`, subshell isolation or `shift`.

### Defect found by the gates

| Defect | Fix | Covered by |
|---|---|---|
| `jsdom` 31.3 (released during this round) failed to create a window with `runScripts: 'dangerously'`: `Cannot read properties of undefined (reading 'prototype')`. jsdom stopped copying JS globals into its `vm` context and now relies on a `vm.createContext(vm.constants.DONT_CONTEXTIFY)` global already owning `Object`, `Array`, `Promise`… WebNoder returned a bare object | The `DONT_CONTEXTIFY` global owns the same 63 built-ins as in Node (non-enumerable; `Infinity`/`NaN`/`undefined` locked; `globalThis` is itself) plus newer engine built-ins | `test/next-build-compat.test.mjs` "vm.createContext(DONT_CONTEXTIFY) …" (expected output from real Node), heavy-deps `documents :: html-markdown` |

## Round 3: defects found and fixed

### Node.js runtime

| Defect | Fix | Covered by |
|---|---|---|
| `process.on('beforeExit')` / `process.on('exit')` never fired for a program run from the terminal (pid 1); pino, `signal-exit` users and cleanup hooks silently skipped their work | Node's exit lifecycle for terminal programs: `beforeExit` repeats while listeners schedule work, `exit` gets the final code, `exitCode` set in a listener and `process.exit()` inside `exit` behave as in Node, an uncaught error skips `beforeExit`. Listeners are scoped to the program and removed afterwards | parity fixtures `exit-lifecycle`, `exit-in-exit`, `exit-listener-throws`, `exit-after-uncaught` |
| An unreferenced `Worker` kept the program alive: its own `parentPort` listener (hung forever) and its timers counted as the program's work. In the browser, a kernel thread's main-side port did the same | A worker's ports and timers count for the worker; the `Worker` handle's ref state decides for the program. A finished program's unreferenced workers end with it, without `exit` events | parity fixture `worker-unref` |
| `listen()` callbacks ran with the wrong `this` (http and net servers) | Called as a `'listening'` listener, `this === server` | parity fixture `listen-this` |
| `ClientRequest` had no `req.res` before `'response'`; got aborted pending requests | `req.res` set before `'response'` and kept through close | parity fixture `http-req-res` |
| Streams, events, vm and console gaps hit by jest, vitest, tinypool and mocha: `EventEmitterAsyncResource`, `events.once` on duck-typed emitters, `MessagePort` starting on `addListener`/`once`, `vm.compileFunction` contexts, `import()` of URL objects and from `new Function()`, `new Console()` output, `util.format` specifiers | Implemented as in Node | parity fixtures (one per item) |
| HTTP wire details: header commit/framing, repeated headers, trailers, close ordering, the full `http2.constants` table, net server `end` | Node's semantics | parity fixtures `wire-headers-*`, `http2-trailers`, `http-close-order`, `net-server-end` |
| Stream corner cases: `Readable.from`, batch reads, readable state, `fs.createReadStream` ranges, zlib streams | Node's semantics | parity fixtures |
| `crypto.generateKeyPairSync('rsa')` was not available | In-house RSA key generation (sync and async) | `test/crypto-asymmetric.test.mjs` |
| `npm:` alias packages linked their bins to the wrong directory; napi-rs packages that omit their WASI binding could not load | Bins link to the alias directory; the WASI binding is added as a soft dependency | `test/node-parity-regressions.test.mjs` |

### Shell

| Defect | Fix | Covered by |
|---|---|---|
| Here-strings (`<<<`) and heredocs did not feed builtins (`sort`, `uniq`, `tr`, `tee`, `cat`, `grep`) | Supported | parity test "here-strings and heredocs feed shell builtins" |
| `$(...)`, backquotes, `$((...))`, `sh script.sh`/`sh -c` positional parameters, `set -e`, `pipefail`; `NAME=$(...)` was word-split; an unquoted newline did not separate commands; `wc -l` padded its single count | Implemented as in sh | parity cases compared with real `sh` |
| `2>&1` reordered stdout and stderr | Write order kept | parity case |
| A child spawned from a captured parent (`npm test 2>&1`, a pipe, `$(...)`) had its failures folded into the parent's capture: jest's `watchman` probe saw "exit 1" instead of `ENOENT` and jest under `2>&1` misbehaved | A capture only absorbs errors of the line that created it | `test/shell.test.mjs` "spawning an unknown command from a captured parent…" |

### Test tooling (Node vm harness)

- **The harness's in-realm child processes** now report `spawn`, use non-TTY piped stdio, and keep their exit status apart from the parent's. They also hold the parent's line open while they run, which jest's watchman probe needed. Two regressions found by the sweep were fixed along the way:
  - A worker-pool child that outlives its parent (Next's jest-worker `processChild`) wrote a stale exit status and line number over the next command, which broke the second `next build` in one runtime. The child's state is now restored only while its own line is current, and a `kill()` ends it as far as the parent can tell.
  - Starting the child one tick late changed which line the parent's handles belonged to. The child now starts synchronously.
- **Exit lifecycle vs. in-realm children.** In the harness, a child shares the parent's realm and `process` object, so whose `exit` listener is whose cannot be told apart. A program that overlapped another one in the realm therefore skips the lifecycle; running the other program's handlers (Next's build lock release) broke the next build. In the IDE, pid 1 never runs two programs at once.
- **Flaky Next sweeps (also seen on the pre-round runtime, about 1 run in 3).** Repeated runs of the App Router sweep failed in two ways; both were harness artifacts, not runtime bugs, and the browser acceptance run (separate workers) never showed them:
  - *"npm start dev (pre-build failed)"*: `next start` returns 0 once it listens and keeps initializing. The sweep closed its port and rebuilt in the same realm; the build deleted `.next/`, the old server threw "Could not find a production build", and the build's in-realm worker reported that as its own exit 1. In Next templates the sweep now continues in a fresh runtime after any command that left a server listening. (Not for every template: a fresh runtime empties the old one's files, and a Vite dev server still running there spun forever in chokidar's re-add loop, which the first attempt at this change ran into.) (A runtime-side attempt, attributing uncaught errors to programs by stack frame, was dropped: it also ignored a program's own errors thrown from `vm` code.)
  - *"npm start" failing with no output*: the trace showed `npm run build` returning exit 0 in the middle of "Collecting page data", with `.next/` frozen at about 100 files and no `BUILD_ID`. Next's page-data step runs in a jest-worker child; the harness runs that child in the parent's realm without a real IPC channel, the child's line goes idle, and the parent's settle loop, which checks the *current* line, took that as the end of the build. The build then waits forever for its child's answer. The old "50 files" check passed these builds, and `npm start` returned 0 as soon as it listened, before `next start` noticed the missing build. **This is not new:** the committed runtime and harness (`6aa1586`) stall too, earlier, while still compiling (44 files); this round's runtime gets through compilation and TypeScript. Retrying (same or fresh runtime) never helped. The sweep now requires `BUILD_ID` and `export-marker.json` (the last file Next writes). A build that compiled and then stalled is a `LIMIT` naming the stage, `npm start` after it is skipped as a `LIMIT`, and a build that fails or does not finish compiling is a `FAIL`. Real Next builds are verified where processes are real: `e2e:acceptance` in Chromium builds both templates (App Router: `BUILD_ID` present, 140 files, then an incremental rebuild with a new `BUILD_ID`; Pages Router: 83 files) and `next start` serves their pages and API routes (50 PASS, 0 FAIL this round). Making the settle loop wait for its own line removes the false "finished" but leaves a 10-minute hang, so that change was not kept.
  - The "no output" part was a second harness bug: a child finishing during a later command took that command's whole output as its own piped stdout. A child now only claims output from before the next terminal line.
  - `WEBNODER_SWEEP_DEBUG=1` adds the runtime's messages to a failure report; the sweep no longer excuses here-string failures as `LIMIT`.
- **Heavy-dependency harness** `tools/heavy-deps.mjs` (`--group`, `--only`, `--json`, `--timeout`) with groups in `test/heavy-deps/`.

### Documentation

- README: Terminal section (shell features), *Heavy real-dependency stress*, exit lifecycle, crypto and compression limits (verified: Brotli runs through the embedded `brotli-wasm` 3.0.1; Zstd fails with `ERR_ZLIB_UNAVAILABLE`), browser support block regenerated from the new evidence.
- `API_REFERENCE.md` command list; the five generated reports refreshed (`npm run reports`).

## Round 2 (summary)

- **Next.js production builds work:** `next build --webpack`, then `next start`, in real Chromium for App Router (with incremental rebuild) and Pages Router. Faults fixed: settle vs. background WASM/WebCrypto/stream work, the SWC WASM adapter, module loading in workers, jest-worker child exceptions, the production server probe.
- **The Nuxt starter template works** on the 4.4.8 line: `nuxt dev` (SSR, hydration, Nitro API, HMR) and `nuxt build`.
- Sweep defects: `curl`/`wget` to a closed port hung; `process.exit()` in a worker thread could end the parent; `fs.renameSync` did not follow POSIX; dependency checkpoints dropped symlinks and modes.
- Harness IPC relay for `fork()` (opt-in, `loadRuntime({ ipc: true })`).

## Round 1 (summary)

Leaked fs watchers wedged command settle; `npm start` wiped the environment; IDE "Run" missed servers with heartbeat timers; piped `console.error` carried ANSI codes; a green sweep never exited; single-process sweep OOM.

## Known limits (deliberate, documented)

- **Native addons and native executables** are out of scope.
  - **Turbopack** is a native binary: Next builds use `next build --webpack`, which the templates do.
  - **TypeScript 7** (the native Go compiler): use `typescript@5`/`6`.
  - **SWC** runs through `@next/swc-wasm-nodejs` / `@swc/wasm`.
- **Nuxt ≥ 4.5** pulls in rolldown, whose WASI binding starts a real thread pool at load time. The template pins 4.4.x.
- **Crypto:** synchronous `rsa-pss` and DSA key generation, legacy DSA signing and encrypted PEM keys are not implemented and fail with an explicit error code. RSA (PKCS#1 v1.5, PSS, OAEP), ECDSA, Ed25519 and rsa/ec/ed25519/x25519 key generation work.
- **Zstd** compression fails with `ERR_ZLIB_UNAVAILABLE` (Brotli works).
- **Shell:** POSIX control flow works (round 4). Bash-only syntax is not implemented: `for ((…))`, `(( ))`, arrays, `select` and job control fail with an explicit error; brace expansion and `$'…'` stay literal as in POSIX `sh`.
- **Background programs:** a program that leaves a server listening keeps running after its command returns, so it gets no `exit` event until it is stopped.
- **Memory.** A full Next production build peaks at about 3.5 GB in the tab.
- **Browsers.** Recorded evidence is Chromium (with sandboxed-iframe isolation also gated). Firefox 159 and WebKit 27.2 pass 14/14 in CI on the current bundle (including the IDE accessibility and SDK API contract suite), merged into the evidence. Run-by-run history, including the two test-harness failures and their fixes, is in [BROWSER_SUPPORT.md](BROWSER_SUPPORT.md#current-evidence). Sync `child_process` works on Safari through a relay worker, proven by the `sync-process` suite in real WebKit. None of this covers branded Chrome/Edge or real macOS/iOS Safari. Details: `BROWSER_SUPPORT.md`.
- **Test harness, not product:** the Node-based template sweep cannot finish `next build` (Next's page-data worker pool runs in the parent's realm without real IPC there). It reports those steps as `LIMIT`; `e2e:acceptance` covers them in a real browser.

## Environment

- Box: 4 GiB RAM + 4 GiB swap, 2 CPUs, Node v22.22.3, Playwright 1.65.1.
- Browser runs use the bundled Chromium fallback (`LD_LIBRARY_PATH=/tmp/chromium-libs/lib`, `WEBNODER_CHROMIUM=/tmp/chromium`).
- Heavy suites, and browser Next builds in particular, were run one at a time.

## Verdict

**Pass.** Every release gate, every template's full command sweep and the 45-check heavy-dependency suite are green against the final bundle, and every heavy check matches real Node. What remains are the documented native-only paths, the crypto/compression gaps above, bash-only shell syntax and the build memory ceiling. One test gap is now stated instead of hidden: the Node harness cannot finish a Next production build (its worker pool needs real processes), so Next builds are verified in Chromium only. No test suite can prove the absence of all bugs, but every failure that could be reproduced in this round has been fixed and covered by a test.
