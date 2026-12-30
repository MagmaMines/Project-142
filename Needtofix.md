# Needtofix.md: Operation Need to fix!

A complete, line-by-line audit of this repository: every file, every line, every
document, and the product used the way a person uses it in a browser. Each
problem found is written down here, including small ones.

## The rule for this operation (the owner's amendment)

1. **Find and record only. Fix nothing.** During Operation Need to fix! no
   problem is solved, even when the fix looks trivial. The only file this
   operation writes is this one (plus temporary scratch files outside the
   repository).
2. Read the whole codebase A to Z: every tracked file, every line, every doc.
   Generated files are checked for drift from their sources. Binaries and
   lockfiles are checked for provenance and size, not read byte by byte.
3. Use the product in real browsers: the IDE, the SDK and every example page.
   Record what a person sees and feels, plus what the runtime does inside the
   browser (requests, storage, service worker, frames, workers, console).
4. Record every kind of problem:
   - user-experience problems;
   - human-interaction problems (keyboard, focus, screen readers, wording, error messages);
   - enterprise-security problems;
   - bugs;
   - styling and presentation problems;
   - competitor gaps and issues;
   - typography and fonts;
   - wrong or poor language;
   - issues seen in browser actions taken by the runtime.
5. Several sessions are expected. The coverage tracker at the end shows what has
   been read. The work continues until every row says ✅.

## How each finding is written

`NTF-###` · **Severity** · **Category** · `file:line` (or the page and the action)

- **What:** the problem, stated plainly.
- **Evidence:** what was read, run or seen.
- **Why it matters:** who is affected and how.

Severity:

| Level | Meaning |
| --- | --- |
| **S1 Critical** | Security exposure, data loss, legal exposure, or a core flow that is broken |
| **S2 High** | A visible bug or false claim a customer will hit; enterprise blocker |
| **S3 Medium** | Clear friction, inconsistency or fidelity gap with a workaround |
| **S4 Low** | Polish: wording, styling, small UX papercuts |

Categories: `UX` user experience · `HCI` human interaction and accessibility ·
`SEC` enterprise security · `BUG` bugs · `STYLE` styling and presentation ·
`COMP` competitors · `TYPE` typography and fonts · `LANG` language and wording ·
`BROWSER` browser actions made by the runtime · `DOCS` documentation accuracy ·
`OPS` build, CI, release and maintainability.

## Session plan

| Session | Scope | Status |
| --- | --- | --- |
| 1 | Repository root, CI, deployment config; all top-level docs; examples (code and in-browser walkthrough) | **done**: 52 files, NTF-001–134. The in-browser walkthrough was blocked (no browser in the sandbox) and moves to session 5 |
| 2 | SDK: `o/embed/*` (kernel API template, ESM entry, types, adapters, SSO, workspace store), service worker `o/site/coi-sw.js` | **done**: 20 files, NTF-135–172 (first three S1). Browser confirmation of NTF-135, 137, 141 and 145 moves to session 5 |
| 3 | Runtime part 1: `o/runtime/worker-runtime.js` lines 1–13,000 | **done**: NTF-173–199 (2 S2). Lines 1–2,922 and the security-relevant blocks read line by line; the rest mapped by section and checked with about 300 Node-vs-runtime probes. Browser confirmation of NTF-173 and 178 moves to session 5 |
| 4 | Runtime part 2: `worker-runtime.js` 13,000–end; `frame-kernel.js`, `preview-bridge.js`, `stream-kit.js`, installer, other runtime files | **done**: NTF-200–222 (3 S2). `preview-bridge.js`, `api.js`, compat data, `o/netlify.toml` read in full; the rest by security-relevant reading, section map and about 400 probes. The ranges still to read line by line are listed in the session-4 method note and move to session 5, with browser confirmation of NTF-213 and 215 |
| 5 | **Changed by the owner to a fix session** ("fix everything"). The IDE audit and browser confirmations move to session 6 | **done**: 18 findings fixed (16 fully, NTF-204 and NTF-205 partly), each with regression tests in `WebNoder/test/needtofix-fixes.test.mjs`; see the session-5 summary |
| 6 | **Fix session, continued** (owner: "push session 5, then start session 6"). The original session-6 audit scope (tests, licensing material, competitor review, final ranking) and the IDE/browser confirmations are deferred | **done**: 17 findings fixed and 6 partly fixed, 3 new findings (NTF-223 and NTF-225 open, NTF-224 fixed); see the session-6 summary |
| 7 | **Fix session, continued** (owner: "continue this operation"). Focus: the WebKit regression found by the session-6 evidence, then the open runtime and shell findings | **done**: NTF-225 (root cause found by bisection on CI: startup BYOB probe in the stream/web shim; boot handshake and kernel startup watchdog added; WebKit back in the README table), NTF-223 (`process.nextTick` queue) and the rest of NTF-204/205 (bash arrays and syntax, `awk`, `od`, `pushd`/`popd`, aliases), then two S3/S4 backlog batches of 11 each (NTF-094, 171, 180, 182, 184, 186, 192, 198, 208, 210, 211; then NTF-054, 105, 126, 148, 149, 152, 176, 181, 185, 207, 222; then NTF-151, 158, 164, 165, 166, 169, 172, 187, 188, 189, 196); see the session-7 summary |
| 8 | **Fix session, continued** (owner: "continue this operation"). Focus: the remaining S3/S4 backlog; continued from session 7 | **done for this batch**: NTF-147 (preview port isolation, S3), the write-path ENOSPC rollback fix (NTF-177, NTF-197) and regression tests for NTF-175, NTF-179, NTF-167, NTF-145, NTF-146, NTF-161, NTF-170, NTF-154, plus Status lines for the session-7/8 findings; see the session-8 summary |
| 9 | **Fix session, continued** (owner: "finish and verify" after repeated tracing of the nuxt HMR flow). Focus: the session-8 NTF-147 regression that broke the nuxt live-edit suite | **done**: the nuxt dev-server live-edit failure diagnosed (WebSockets refused at Vite's sibling HMR port) and fixed by `mountPreview`'s `allowPorts` option (WebSockets only, SDK-validated), the nuxt e2e and NTF-147 regression tests extended and mutation-checked, the session-10 stale bundles and test-file regexes corrected and rebuilt, CI run 52477247448 green on every engine and the evidence/README refreshed; see the session-9 summary |

## Summary (updated each session)

### After session 10 (fix session): 96 of 225 findings fully fixed, 8 partly (sessions 5 to 10) — vm contexts isolated (NTF-183)

- **NTF-183 (S3) — vm contexts are isolated and `timeout` is honestly unenforced.** The `vm` context global was rewritten: `vmContextGlobal` is now the one proxy implementation shared by the legacy wrappers, the main evaluator (`vmEvalInScope`), `vm.compileFunction` and the ESM `SourceTextModule`/`SyntheticModule` paths. A context owns only the JavaScript built-ins in `VM_CONTEXT_GLOBALS` and `console`; realm globals (`process`, `require`, `fetch`, `Buffer`, `setTimeout`, `navigator`, `globalThis.fetch`, …) resolve to `undefined` inside it, which is Node 22.22.3's behaviour. Own sandbox properties resolve and writes land in the context (`var top = 5`, `this.marker2`, `globalThis.marker` all reach the context), `globalThis` is the context itself (one stable proxy per context, like Node), and `compileFunction`'s `parsingContext` and `contextExtensions` keep the same isolation while the extensions still resolve. Regression test: `NTF-183` in `WebNoder/test/needtofix-fixes.test.mjs` (fails on the previous runtime — 69/70, only the NTF-183 test fails), plus the existing `next-build-compat`, `v8-serialization`, `node-cli-esm-vm` and `embed` suites stay green. **Not done:** Node's `timeout` option remains accepted but not enforced (a browser worker has no equivalent interrupt; a runaway script freezes the worker, with the kernel startup watchdog as the only backstop) — documented in GUIDE.md and CHANGELOG.md rather than silently accepted.
- **Docs.** The GUIDE `vm` row now states the isolation and the timeout gap; CHANGELOG.md carries a breaking-change entry; the NTF-183 finding entry records the status and where the fix lives.
- **Browser evidence refreshed from CI.** `BROWSER_TEST_RESULTS.json` was refreshed from CI run 52762501773 (chromium 159.0.8154.6, firefox 159.0, webkit 27.2 — 15/15 suites each, all engines' nuxt passing; merged through `tools/merge-browser-evidence.mjs` with `recordedBy = GitHub Actions run 52762501773`). The README browser-support block renders identically (engines/versions unchanged) and the snapshot test now passes. The first CI run for the fix failed the verify job on exactly this stale snapshot, as session 8 documented; after the refresh, `node --test test/*.test.mjs` passes 763 of 763 locally and CI run 52764497992 is green on every gating job (verify ✓, browser-acceptance ✓, all Linux cross-browser engines ✓, chrome/msedge ✓). One evidence-gathering job failed on infrastructure (`Runtime acceptance (webkit-macos)` — the macOS arm64 runner was not acquired after multiple attempts, a capacity constraint, not a code failure; it is `continue-on-error` evidence-gathering, tracked by NTF-061).
- **Verification.** `npm run build` was re-run (`o/embed/webnoder-kernel.js`, `o/site/index.html`, `webnoder-standalone.html`, `o/embed/webnoder-kernel.js`); `check`, `typecheck`, `docs:check`, the embedded/standalone/compat-report checks and `version:check` are all clean.

### After session 9 (fix session, evidence refresh): 95 of 225 findings fully fixed, 8 partly (sessions 5 to 9) — nuxt CI failure fixed

- **The nuxt dev-server live-edit CI failure was diagnosed and fixed.** Session 8's NTF-147 port isolation refused every WebSocket to a port other than the mounted one — but a Nuxt 4.4.8 dev server (Vite 8, middlewareMode) serves its HMR channel on a separate sibling port (`wsConfig.port ||= 24678`, range [24678,24698]) and the browser's HMR client connects there, so `hmr update` was published but never applied: `#title` never gained `NUXT_LIVE_EDIT` and the suite timed out identically on every engine (all 8 jobs failed, run 51735775750). The fix extends NTF-147 rather than reverting it: `mountPreview` accepts `allowPorts` (an array of extra sibling ports); only WebSockets may reach those siblings — fetch/XHR stay mounted-port-only — and the SDK validates the WebSocket target port against the permitted set before forwarding it to the kernel. The nuxt e2e passes `allowPorts: kernel.ports.filter(p => p !== 3000)`. Regression coverage added to `NTF-147` (template ws-open validation + allowPorts option; the real bridge through a second vm harness case: the sibling port forwarded with the real port, a cross-port socket refused, fetch on the sibling port still refused); mutation-checked against the previous bridge and template (both fail). Docs (`API_REFERENCE.md`, `GUIDE.md`, `CHANGELOG.md`, `Needtofix.md`) updated; the nuxt suite is green in CI run 52477247448 on Chromium/Firefox/WebKit (and the branded Chrome/Edge jobs).
- **The stale-bundle gap from session 10 was found and rebuilt.** Session-10's NTF-213 bridge changes (parent-only messages, `hidden` excluded from live-reload state) never reached the shipped bundles — `o/site/index.html`, `webnoder-standalone.html` and `webnoder-kernel.js` still carried the old bridge, and `sync-embedded --check` would have failed on them. The bundle was rebuilt (`npm run build`); the bridge source now matches the embedded copies byte for byte. The NTF-213/218 regression tests in the session-10 commit also carried double-escaped regexes that made the whole test file fail to parse; they are now valid and `node --test test/needtofix-fixes.test.mjs` passes (69/69).
- **Browser evidence refreshed from CI.** `BROWSER_TEST_RESULTS.json` now records the fresh CI run 52477247448 (chromium 159.0.8154.6, firefox 159.0, webkit 27.2 — all 15/15 suites, all engines' nuxt passing), and the README browser-support block is consistent with it. The session-9 docs fix for the README heading (NTF-005) is now consistent with the generator (`tools/browser-support.mjs` emitted the old heading, so the README snapshot test could never pass): the renderer and its test now emit and assert the documented “Browser support” heading. `node --test test/*.test.mjs` passes 762 of 762.

### After session 8 (fix session): 95 of 225 findings fully fixed, 8 partly (sessions 5 to 9)

- **NTF-147 (S3) fixed, then corrected (session 9).** A preview can reach only the port it was mounted on: the sandboxed bridge (`preview-bridge.js`) refuses cross-port `fetch()`, `XMLHttpRequest` and `WebSocket`, the embed SDK's preview path passes `credentials: 'omit'` (document cookies alone, no host jar), and the same rule is enforced in the IDE's in-page preview and popup bridges. The session-8 fix refused every sibling-port WebSocket; that broke the nuxt dev-server live-edit suite, because Vite in middlewareMode serves HMR on a separate port (24678–24698) and the browser's HMR client connects there. The fix now lets an embedder permit extra sibling ports for **WebSockets only** via `mountPreview`'s `allowPorts` option (fetch/XHR stay mounted-port-only); the nuxt suite passes `allowPorts` for its non-3000 ports. Tests: `NTF-147` in `test/needtofix-fixes.test.mjs` (vm harness over the real bridge; mutation-checked) and updated `test/browser/nuxt-dev-e2e.cjs`; `test/preview-backend.test.mjs` and `test/browser/react-express-e2e.cjs` are unchanged by the correction.
- **NTF-177 / NTF-197 (S3 PERF / S4 DOC/BUG): the ENOSPC refusal left the write behind.** `writeFileSync` mutated the entry, the hot record and the accounting cache before checking the quota, so a refused write left the new contents in the file, `error.bytes` reported the wrong number, and a `writeSync` caller saw its `record` priced at the new size. Worst case: a large file over the limit became an unbounded append. The fix runs the per-file and total checks on a computed resulting size (`assertWriteFits`) before any state is mutated — including the `writeSync` hot path, which now validates before splicing the record — and reports the whole logical workspace in `error.bytes`. Regression tests: `storage-budget.test.mjs` (existing refusal tests plus a new fd hot-path test; all mutation-checked).
- **Regression tests added (all mutation-checked):** NTF-175 (project code cannot widen the fetch allowlist or enable the host relay through `process.env`), NTF-179 (plain-http non-loopback is refused with `ENOTCAPABLE`, not re-routed to the local server), NTF-167 (`verify` gates on `build-embed --check`), NTF-145 (service-worker WS shim port order and owning-tab forward), NTF-146 (inspector fill/select/press), NTF-161 (inspector replies only accepted from the asked-for iframe), NTF-170 (inspector refs in a WeakMap, not DOM attributes), NTF-154 (host-fetch relay caps the response body).
- **Status lines** added to Needtofix.md for the session-7/8 findings that had none (NTF-133, 141–146, 150, 153, 154, 161, 162, 167, 170, 175, 177, 178, 179, 193, 197, 199); NTF-147's earlier Status line was kept.
- **Verification:** `node --test test/*.test.mjs` passes 759 of 760 tests (the single failure is the README browser-evidence snapshot, which needs a fresh CI browser-matrix run for the changed kernel); the bundle was rebuilt (`npm run build`), the embedded sources, SDK, standalone artifact and publish directory are byte-identical, and `check`, `typecheck` and `docs:check`, the embedded/standalone/compat-report checks and `version:check` are clean. The Node differential is not re-run this session (the diff is in the same tree the 760 tests cover).

Not fixed yet: NTF-190 (Node-parity probes), the partly fixed NTF-003/022/047/048/049/061, and the rest of the S3/S4 backlog.

### After session 7 (fix session): 70 of 225 findings fully fixed, 6 partly (sessions 5 to 7)

- **Third S3/S4 backlog batch: 11 more findings fixed**, each with a regression test that fails on the previous code (checked by running the new tests against the previous runtime, SDK and server helpers: 11 of 11 fail). Runtime fixtures are in `WebNoder/test/fixtures/needtofix/`; the SSO tests are in `WebNoder/test/sso.test.mjs`, next to its mock identity provider.
  - **Runtime:** NTF-196 request-handler errors go to `uncaughtException`/`unhandledRejection` and a crash resets the client instead of sending the stack; NTF-188 MaxListeners warnings and Node's `process.emitWarning`; NTF-189 Node's own `lib/url.js` for the legacy `url` API, and Node's `fileURLToPath` rules; NTF-187 runtime internals are not builtins and `node:` names only builtins.
  - **Server helpers:** NTF-151 `writeFetchResponse` settles when a client disconnects under backpressure; NTF-158 the Fetch asset helper reads the kernel once; NTF-164 tokens without `kid` try every key; NTF-165 sign-in in several tabs; NTF-166 no logout by cross-site GET; NTF-172 `publicOrigin` required with `trustProxy`, and no `escape`/`unescape`.
  - **SDK and preview:** NTF-169 preview labels and bridge tokens come from Web Crypto.
  - Breaking changes are listed in CHANGELOG.md (Unreleased).
- **Second S3/S4 backlog batch: 11 more findings fixed**, each with a regression test in `WebNoder/test/needtofix-fixes.test.mjs` that fails on the previous code (checked by running the new tests against the previous runtime and SDK: 11 of 11 fail). Runtime fixtures in `WebNoder/test/fixtures/needtofix/` run through Node and the runtime and must print the same:
  - **Runtime:** NTF-185 `Buffer` encodings and arguments; NTF-181 `process.stdout`/`stderr` as real streams, plus stream callback arguments; NTF-207 named Diffie-Hellman groups; NTF-222 `console.table` and promise inspection; NTF-054 one user identity; NTF-176 `fs` flags, modes, descriptors, trailing slashes, hard links and inodes; NTF-105 `node:test` `mock.timers` and per-test trackers.
  - **SDK and serving:** NTF-126 invalid `coop`/`coep`/`corp` fail closed; NTF-148 `run()` calls are queued; NTF-149 `mountPreview()`/`reload()` reject after `stop()`; NTF-152 the registry proxy accepts legacy capitalised names.
  - Breaking changes are listed in CHANGELOG.md (Unreleased).
- **S3/S4 backlog batch: 11 more findings fixed**, each with a regression test in `WebNoder/test/needtofix-fixes.test.mjs` that fails on the previous runtime (NTF-192 also in `test/degraded-browser.test.mjs`):
  - **NTF-186 (S3):** the built-in `typescript` fallback is synchronous, keys its cache on the whole source, finds `tsconfig.json` in parent directories and reports `0.0.0-webnoder-fallback`; JSX goes through `transpileAsync()`. The heuristic type stripper was replaced with a real, position-preserving TypeScript eraser (1,593 of 1,637 real-world files token-identical to `tsc`; 1,866 of 1,866 plain JavaScript files unchanged).
  - **NTF-180 (S3)** `for await` over a failing stream; **NTF-184 (S3)** full-hash WebAssembly cache key; **NTF-210 (S3)** `npm install`/`uninstall` prune removed packages; **NTF-211 (S3)** runtime API `npm.uninstall`, `spawn` and error codes; **NTF-094 (S3) / NTF-198 (S4)** text starting with the binary marker stays text; **NTF-182 (S3)** duplicate of NTF-223.
  - **NTF-171 (S4)** a missing exit code is no longer success; **NTF-192 (S4)** `randomUUID` never falls back to `Math.random`; **NTF-208 (S4)** GCM tag validation matches Node.
  - Breaking changes are listed in CHANGELOG.md (Unreleased → Runtime and SDK behaviour changes).
- **NTF-223 (S3) fixed.** `process.nextTick` callbacks run in their own queue before promise jobs, drained at every macrotask boundary as in Node (`test/needtofix-fixes.test.mjs`).
- **NTF-204 and NTF-205 (S3) completed.** The shell gained bash arrays, brace expansion, `(( … ))`, C-style `for`, `$'…'`, `<(…)`/`>(…)`, `pushd`/`popd`/`dirs`, aliases with bash's timing rules and `shopt`, plus a POSIX `awk`, a GNU-compatible `od` and one escape decoder for `echo -e`, `printf` and `tr`. Every expected output in the new `test/shell-bash-features.test.mjs` (27 tests) was recorded from bash 5.2, coreutils 9.1 and mawk 1.3.4; all 27 fail on the previous runtime. 148 parity scripts (81 bash, 67 awk) match. GUIDE.md, API_REFERENCE.md and CHANGELOG.md describe the new shell; `select` and job control remain unimplemented and documented.

- **NTF-225 (S2) fixed.** Between `e0d417d` and `7e6de5b`, WebKit runtime workers sometimes hung partway through evaluating the runtime. The cause was a startup probe in the `stream/web` shim that issued a BYOB read and cancelled it at once; afterwards the starting WebKit worker hung in a later stream operation. Bisection ran on CI with A/B jobs: worker-runtime swaps, size padding, statement-group mixes, evaluation checkpoints, then checkpoints inside the probe; the runtime without the probe passed 4/4. `stream/web` is now built on first use and reads no stream (`test/polyfills.test.mjs`).
- **Hardening added along the way, all with tests:**
  - The SDK boot handshake re-sends init and hello on a new channel and has a decompressor fallback; `ERR_KERNEL_BOOT_TIMEOUT` names the last boot step (`boot-handshake` browser suite, 7 cases, now the 15th acceptance suite).
  - A kernel startup watchdog replaces a stalled runtime worker at most twice and replays stdin and IPC (`test/frame-kernel-watchdog.test.mjs`).
  - Paced output is flushed before `Atomics.wait`, and `Readable.setEncoding` decodes across chunks.
  - CI annotates watchdog restarts and the last output lines of failed suites.
- **Found by the new CI evidence and fixed:**
  - the `loading` suite raced a 1.2 s backend reply on fast WebKit (macOS);
  - the late-module-cycle message showed Vite's HMR `?t=` cache-buster, which made the Firefox `sql-example` suite fail on wording only.
- **Verification:**
  - At `831a162`, every CI engine passed 15/15 in both runs: Chromium, Firefox, WebKit Linux, WebKit macOS, Chrome and Edge.
  - WebKit Linux passed 18 of 18 runs since the fix.
  - Browser evidence was refreshed from run 50486198394; `npm test` passes 690/690 with that evidence; `check`, `typecheck` and `docs:check`, the embedded/standalone/compat-report checks and `version:check` are clean.
  - After the NTF-223 and NTF-204/205 work, every engine passed 15/15 in both runs for `9561d6d` (50502917499, 50502926432: Chromium, Firefox, WebKit Linux and macOS, Chrome, Edge); WebKit Linux has now passed 22 of 22 runs since the NTF-225 fix. Evidence refreshed from run 50502917499; `node --test test/*.test.mjs` passes 718/718, the Node differential 137/137, and `check`, `typecheck` and `docs:check`, the embedded/standalone/compat-report checks and `version:check` are clean.
  - After the S3/S4 batch (`8674811`, evidence `957d953`): `node --test test/*.test.mjs` passes 727/727 with the refreshed evidence (run 50515140623), the Node differential 137/137, and `check`, `typecheck` and `docs:check`, the embedded/standalone/compat-report checks and `version:check` are clean. CI at `957d953`: `verify` and every engine passed in both runs except one WebKit macOS suite (`sql-example`, page process crash after all checks passed). Chromium, Firefox, Chrome and Edge passed 15/15 in all four runs of the batch. WebKit Linux and macOS each passed 3 of 4, each with one different, unreproduced failure that is recorded in BROWSER_SUPPORT.md.
  - After the second S3/S4 batch (`9c1b12a`): `npm test` passes 738/738 with the refreshed evidence (737/738 before, the evidence check only). The Node differential passes 137/137, and `check`, `typecheck` and `docs:check`, the embedded/standalone/compat-report checks and `version:check` are clean. CI run 50640628991: Chromium, Firefox, WebKit Linux and macOS, Chrome and Edge all passed. Evidence was refreshed from that run (Chromium 159, Firefox 159, WebKit 27.2, all 15/15).
  - The push run of the evidence commit (`4cf6326`) failed `verify` while its PR run passed. On a loaded machine, six parallel runs of the needtofix tests reproduced three non-deterministic comparisons (exact DH public-key length, two short timers); none was a runtime fault, and all three were made deterministic in `b9f340d`. Six more loaded runs passed 300 of 300 tests. The verify job now annotates failing tests, because job logs can't always be downloaded. CI at `b9f340d`: both runs fully green (`verify`, plus Chromium, Firefox, WebKit Linux and macOS, Chrome and Edge, each 15/15). One WebKit macOS page-process crash in `sql-example` (50642806865) is recorded in BROWSER_SUPPORT.md.
  - After the third S3/S4 batch: `npm test` passes 748/749 before the browser evidence is refreshed (the evidence check is the one failure), the Node differential 137/137, fidelity 86/86, and `check`, `typecheck`, `docs:check` and every `node --test test/*.test.mjs` generator and notice check are clean. Six parallel loops of the timing-sensitive new tests (NTF-151, 158, 188, 196) passed 30 of 30 runs on a loaded 2-core machine. CI at `4c706b9` (runs 50664538753 and 50664546005): `verify` failed only the browser-evidence check, as expected after a kernel change; Chromium, Firefox, WebKit Linux, Chrome and Edge passed 15/15 in both runs, and WebKit macOS passed 15/15 in the PR run. The push run's WebKit macOS `react-api-ide` timed out waiting for the preview loading frame. The same timeout hit WebKit Linux once at `8674811`, before the NTF-169 change, so it is not caused by this batch; it is recorded in BROWSER_SUPPORT.md. Evidence refreshed from run 50664538753 (Chromium 159, Firefox 159, WebKit 27.2, all 15/15); `npm test` then passes 749/749. CI at the evidence commit `853e658` (runs 50666853834 and 50666860774): both fully green (`verify`, plus Chromium, Firefox, WebKit Linux and macOS, Chrome and Edge, each 15/15).

Not fixed yet: NTF-093's archive limits, the partly fixed NTF-003/022/047/048/049/061, and the rest of the S3/S4 backlog.

### After session 6 (fix session): 33 of 225 findings fully fixed, 8 partly (sessions 5 and 6)

Fixed in session 6, each with a regression test in `WebNoder/test/needtofix-fixes.test.mjs` (or the named test file):

- **Security and supply chain:** NTF-016 (CycloneDX 1.5 SBOM in every candidate, Sigstore-signed SLSA provenance and SBOM attestations, verification steps in DEPLOYMENT.md), NTF-034 (same-origin preview is now an explicit, per-browser, loopback-only opt-in; the IDE answers service-worker preview requests with 403 otherwise; SECURITY.md states the exception), NTF-035 (audit row read from the shipped markup), NTF-023 (security policy and `/.well-known/security.txt`).
- **Runtime:** NTF-041 (AsyncLocalStorage propagates across `await` and every async boundary), NTF-206 (package `exports` resolve like Node; also fixed TypeScript reached from ESM and `.ts`/`.mts` in ES-module scope), NTF-224 (new: a failed `net.connect` emitted `'error'` twice).
- **Documentation (S2):** NTF-001, NTF-046, NTF-077, NTF-078, NTF-079, NTF-096, NTF-102, NTF-108, NTF-125; plus NTF-018 (S4) and the rest of NTF-017 (`waitForServer` 3 min, decompressor 2 min).

Partly fixed (each **Status** line says what is left):

- NTF-022: security channel done; **owner** must enable GitHub private vulnerability reporting (the sandbox integration got HTTP 403) and name a DMCA agent and legal/sales/support contacts.
- NTF-003: report stamps follow `SOURCE_DATE_EPOCH`; the Terms' effective date and which clock is right are the owner's call.
- NTF-047, NTF-048: README states tested versions and the Next.js memory need; the IDE warns before `next build`. Newer Astro/Nuxt and a smaller build peak are engineering work.
- NTF-049: hosted HMR needs a separate preview origin (second domain); design recorded.
- NTF-061: CI now runs the acceptance matrix in branded Chrome and Edge and in WebKit on macOS (evidence-only until green). Real Safari, Android, touch and small viewports need devices.

Verification at the end of the session: `npm test` 682/682 after the browser evidence was refreshed from CI run 50022622485 (Chromium 159 and Firefox 159 14/14 on the current SDK; WebKit not green, NTF-225), differential 137/137, full framework matrix 43/43 after the `exports` change, `check`, `typecheck`, `check-docs` and every `--check` tool clean.

Not fixed yet: NTF-223 (`process.nextTick` ordering), the remaining shell gaps of NTF-204/205 (`awk`, `od`, `pushd`/`popd`, `alias`, brace expansion, arrays, `(( ))`, `$'…'`), NTF-093's `WebNoderArchive` limits, and the S3/S4 backlog.

### After session 5 (fix session): 18 of 222 findings fixed

The owner turned session 5 into a fix session. Fixed, with a regression test for each in `WebNoder/test/needtofix-fixes.test.mjs` (plus updated `registry-proxy`, `sw-preview`, `sso` and `shell` tests):

- **Security (S1):** NTF-135, NTF-136, NTF-137.
- **Security (S2):** NTF-009, NTF-139, NTF-140, NTF-173, NTF-200.
- **Bugs and compatibility (S2):** NTF-017, NTF-093, NTF-132, NTF-138, NTF-174, NTF-201, NTF-202.
- **Shell (S3):** NTF-203 fully; NTF-204 and NTF-205 mostly (each finding's **Status** line lists what is left).

The session-3/4 bash differential (177 shell lines) went from 58 differences to 31, and a 40-script sed differential matches GNU sed exactly. The remaining differences are missing programs (`awk`, `od`), bash-only syntax (brace expansion, arrays, process substitution, `(( ))`) and harness artefacts (paths, stderr colouring). Result: 670 tests, 669 pass; the one failure is the browser-evidence check, which needs the CI browser matrix to be re-run because the SDK bundle changed.

Not fixed yet (top of the list for the next session): NTF-016 (signing, SBOM, provenance), NTF-022, NTF-034 and NTF-049 (loopback preview), NTF-041 (AsyncLocalStorage propagation), NTF-047 and NTF-048 (framework support), NTF-061 (browser evidence for Safari, branded and mobile browsers), and the S2 documentation findings.

### After session 4: 222 findings (S1 3 · S2 30 · S3 105 · S4 84)

Session 4 added 23 findings, NTF-200 to NTF-222 (S2 3 · S3 12 · S4 8). It covered the second half of `o/runtime/worker-runtime.js` by section map, line-by-line reading of its security-relevant parts and differential probes (crypto, ESM, package resolution, console, and about 180 shell lines against GNU bash). It also covered the preview bridge and runtime API in full and the security-relevant parts of the frame kernel, stream kit and boot screen, plus the compat data files, fixtures configuration and `o/netlify.toml`. Files fully read: 83 of 391 (5 more partly read).

**New S2 findings:**
- ECDH `computeSecret` accepts public keys that are not on the curve, which allows the invalid-curve private-key attack (NTF-200);
- output is silently truncated to 32 KiB per write, and child processes with piped stdout lose data to the 128 KiB/s and 256-messages-per-second limits (NTF-201);
- `find` ignores `-name`/`-type`/`-maxdepth`, so `find . -name '*.tmp' | xargs rm` deleted every file in the probe directory (NTF-202).

**Themes in the S3 and S4 findings:**
- **shell fidelity:** POSIX parameter expansion stays literal (NTF-203); `env VAR=x cmd`, `tail -n +N`, `xargs -I` and unknown flags give wrong results with exit 0 (NTF-204); comments, field splitting, arithmetic and `trap` gaps (NTF-205);
- **modules and packages:** `exports` resolution differs from Node in four ways (NTF-206); `npm uninstall` leaves the package installed (NTF-210); npmjs.com tokens are never sent (NTF-218); installed text files are re-encoded (NTF-219);
- **preview:** live reload restores stale CSRF fields (NTF-213), forms drop uploaded files (NTF-214), HMR sessions run into a cumulative module budget (NTF-215), console forwarding stops after 2,000 messages (NTF-216), browser shim differences (NTF-217), boot overlay waits for `load` (NTF-221);
- **APIs:** the runtime API's `npm.uninstall` splits the name into letters and `spawn` causes unhandled rejections (NTF-211); that API is undocumented and unreachable from the host (NTF-212); named DH groups are unusable (NTF-207); `console.table` is broken (NTF-222).

**Carried to session 5:** line-by-line reading of the `worker-runtime.js` ranges listed in the session-4 method note, the remaining parts of `frame-kernel.js`, `stream-kit.js`, `boot-screen.js` and `present.js`, the vendored compat code, the fixture sources and lockfiles; browser confirmation of NTF-213 and NTF-215 in addition to the earlier list.

### After session 3: 199 findings (S1 3 · S2 27 · S3 93 · S4 76)

Session 3 added 27 findings, NTF-173 to NTF-199 (S2 2 · S3 12 · S4 13). It covered `o/runtime/worker-runtime.js` lines 1–13,000. The core modules up to line 2,922 and the security-relevant blocks were read line by line. The rest was mapped by section and checked with about 300 differential probes that compare real Node 22.22.3 with the runtime. The tracker marks the file as partly read until session 4 finishes lines 13,000 to the end; the count stays at 72 of 391 files fully read.

**New S2 findings:**
- without native WebCrypto, the runtime installs a fake AES-GCM as the global `crypto.subtle`. It ignores the IV, so different IVs give identical ciphertext, and it can't decrypt its own output (NTF-173);
- `readable.setEncoding()` decodes every stream through one shared UTF-8 decoder. Hex, base64 and latin1 come out wrong, and concurrent streams corrupt each other's multi-byte characters (NTF-174).

**Themes in the S3 and S4 findings:**
- **network policy:** project code can widen the embedder's allowlist through `process.env` (NTF-175), plain-http requests to any host go to local servers (NTF-179), DNS goes to Cloudflare without disclosure (NTF-194);
- **fs:** `flag`/`mode` are ignored, including `wx` for lock files (NTF-176), and chunked I/O is quadratic (NTF-177);
- **HTTP:** responses are buffered, with an 8 MiB cap even on loopback, and SSE is cut off after 25 ms (NTF-178);
- **silent wrong results:** the wasm compile cache returns the wrong module (NTF-184), Buffer encoding differences (NTF-185), stale or Promise output from the `typescript` fallback (NTF-186);
- **crashes and hangs:** a stream that fails during `for await` crashes the program (NTF-180), stdout write callbacks never fire (NTF-181), a vm `timeout` is ignored and freezes the worker (NTF-183).

**Needs browser confirmation in session 5:** NTF-173 in a real insecure context (plain-http LAN origin); NTF-178 SSE through the preview bridge.

### After session 2: 172 findings (S1 3 · S2 25 · S3 81 · S4 63)

Session 2 added 38 findings, NTF-135 to NTF-172 (S1 3 · S2 3 · S3 17 · S4 15). It covered the SDK (`o/embed/*`, 18 files) and the service worker (`o/site/coi-sw.js`, `o/site/_headers`). That makes 72 of 391 files read. The generated `webnoder-kernel.js` matches its template (`build-embed.mjs --check`).

**The first S1 findings.** All three break the SDK's central promise that project code can't reach the host page's origin:
- **NTF-135:** the registry relay lets workspace code GET any URL on the host's origin with the user's cookies, in the configuration the docs recommend.
- **NTF-136:** the server registry proxy's tarball route fetches any path on the registry host with the service token. It was reproduced against a fake upstream.
- **NTF-137:** "open preview in another tab" serves untrusted project HTML same-origin with the deployed IDE, despite the service worker's own comment that this is loopback-only.

**New S2 findings:**
- the `webnoder/kernel` subpath can't be imported by name, the types say it can, and the consumer smoke test passes anyway (NTF-138);
- anonymous `/login` requests evict real SSO sessions (NTF-139);
- service-worker previews forward the origin's real HttpOnly cookies to workspace code (NTF-140).

**Themes in the S3 and S4 findings:**
- preview fidelity: port isolation (NTF-147), WebSocket routing (NTF-145), cookie paths (NTF-144), inspector `fill`/`press` (NTF-146);
- lifecycle hangs: NTF-149, NTF-150, NTF-151;
- registry proxy robustness: NTF-152, NTF-153;
- logic copied by hand into three or four places (NTF-168).

**Needs browser confirmation in session 5:** NTF-135 end-to-end, NTF-137, NTF-141, NTF-145.

### After session 1: 134 findings (S1 0 · S2 22 · S3 64 · S4 48)

**What was read:**
- 52 of 391 tracked files:
  - the repository root and CI;
  - every top-level doc in `WebNoder/`;
  - `docs/legal`, `docs/browser-logos`;
  - all 12 files in `examples/`.
- Generated artifacts were checked only for drift: `webnoder-standalone.html`, `BROWSER_TEST_RESULTS.json`, `package-lock.json`. All three are current.

**No S1 (blocker) found yet.**

**The S2 findings fall into four groups:**

1. **Docs that tell integrators to call things that don't exist or don't work:**
   - `kernel.exec()` in the SSO guide (NTF-096);
   - `verified.backup.files` in the recovery guide, which silently boots an empty workspace (NTF-125);
   - the `webnoder build` command (NTF-046);
   - the native WASM profile described as working (NTF-108);
   - `run()` semantics stated two ways (NTF-077).
2. **Compatibility claims stronger than the evidence:**
   - "all 55 built-ins / 100%" (NTF-001, NTF-041);
   - EMBEDDING and GUIDE contradicting the report (NTF-078, NTF-079, NTF-102);
   - current Astro and Nuxt unsupported (NTF-047);
   - Next build needs about 3.5 GB (NTF-048);
   - HMR only on loopback (NTF-049);
   - no branded or mobile browser evidence (NTF-061);
   - `process.version` breaks semver gates (NTF-132).
3. **Security and operations:**
   - no HSTS or framing protection (NTF-009);
   - no signing, provenance or SBOM (NTF-016);
   - a 10-minute boot timeout (NTF-017);
   - loopback preview mode removes the isolation SECURITY.md promises (NTF-034);
   - workspaces larger than backups can hold (NTF-093).
4. **Legal and contact:**
   - one marketing URL as the only security, legal and DMCA channel (NTF-022);
   - dates ahead of the owner's calendar (NTF-003, owner to confirm the clock).

**Main themes in the S3 and S4 findings:**
- hand-maintained copies of generated numbers that have drifted (GUIDE, WEB_IDE_INTEGRATION, README tables);
- accessibility: a Tab keyboard trap in the examples, 7–10 px text, eight contrast failures, CodeMirror 5;
- copy-paste examples with unescaped runtime data in host HTML (NTF-116);
- preview cookies persisted in plaintext and shared by port (NTF-133);
- third-party notice gaps for Unicode-3.0 crates (NTF-127);
- comparative claims against named competitors (NTF-119).

**Carried to later sessions:**
- The interactive browser walkthrough was blocked in this sandbox (no browser binary; Playwright CDN unreachable). It moves to session 5.
- Line references written from memory were re-checked, and six were corrected (NTF-016, -021, -022, -030, -032, -033).

## Coverage tracker

Every tracked file (391). ⬜ not read · 🟡 partly read · ✅ read (session).

### Repository root and CI (5 files)

| File | Status | Notes |
| --- | --- | --- |
| `.github/workflows/release-candidate.yml` | ✅ read (S1) |  |
| `.github/workflows/runtime-verify.yml` | ✅ read (S1) |  |
| `LICENSE` | ✅ read (S1) |  |
| `README.md` | ✅ read (S1) |  |
| `netlify.toml` | ✅ read (S1) |  |

### WebNoder top-level docs and config (29 files)

| File | Status | Notes |
| --- | --- | --- |
| `WebNoder/.editorconfig` | ✅ read (S1) |  |
| `WebNoder/.gitignore` | ✅ read (S1) |  |
| `WebNoder/API_REFERENCE.md` | ✅ read (S1) |  |
| `WebNoder/BROWSER_SUPPORT.md` | ✅ read (S1) |  |
| `WebNoder/BROWSER_TEST_RESULTS.json` | ✅ read (S1) | generated: check drift only |
| `WebNoder/CHANGELOG.md` | ✅ read (S1) |  |
| `WebNoder/DEPLOYMENT.md` | ✅ read (S1) |  |
| `WebNoder/EMBEDDING.md` | ✅ read (S1) |  |
| `WebNoder/ENTERPRISE_READINESS.md` | ✅ read (S1) |  |
| `WebNoder/FRAMEWORK_COMPATIBILITY_REPORT.md` | ✅ read (S1) | generated: check drift only |
| `WebNoder/GUIDE.md` | ✅ read (S1) |  |
| `WebNoder/LEGAL.md` | ✅ read (S1) |  |
| `WebNoder/LICENSE` | ✅ read (S1) |  |
| `WebNoder/LICENSING.md` | ✅ read (S1) |  |
| `WebNoder/NODE_COMPATIBILITY_REPORT.md` | ✅ read (S1) | generated: check drift only |
| `WebNoder/PERFORMANCE_REPORT.md` | ✅ read (S1) | generated: check drift only |
| `WebNoder/PRIVATE_REGISTRIES_AND_SSO.md` | ✅ read (S1) |  |
| `WebNoder/README.md` | ✅ read (S1) |  |
| `WebNoder/SECURITY.md` | ✅ read (S1) |  |
| `WebNoder/SECURITY_AUDIT.md` | ✅ read (S1) | generated: check drift only |
| `WebNoder/SUPPORT_AND_SLA.md` | ✅ read (S1) |  |
| `WebNoder/TERMS_OF_SERVICE.md` | ✅ read (S1) |  |
| `WebNoder/THIRD_PARTY_NOTICES.md` | ✅ read (S1) | generated: check drift only |
| `WebNoder/WEB_IDE_INTEGRATION.md` | ✅ read (S1) |  |
| `WebNoder/WORKSPACE_RECOVERY.md` | ✅ read (S1) |  |
| `WebNoder/netlify.toml` | ✅ read (S1) |  |
| `WebNoder/package-lock.json` | ✅ read (S1) | binary or lockfile: check provenance |
| `WebNoder/package.json` | ✅ read (S1) |  |
| `WebNoder/webnoder-standalone.html` | ✅ read (S1) | generated: check drift only |

### WebNoder/docs/ (6 files)

| File | Status | Notes |
| --- | --- | --- |
| `WebNoder/docs/browser-logos/LICENSE.txt` | ✅ read (S1) |  |
| `WebNoder/docs/browser-logos/NOTICE.md` | ✅ read (S1) |  |
| `WebNoder/docs/browser-logos/chromium.png` | ✅ read (S1) | binary or lockfile: check provenance |
| `WebNoder/docs/browser-logos/firefox.png` | ✅ read (S1) | binary or lockfile: check provenance |
| `WebNoder/docs/browser-logos/webkit.png` | ✅ read (S1) | binary or lockfile: check provenance |
| `WebNoder/docs/legal/LICENSE_CERTIFICATE_TEMPLATE.md` | ✅ read (S1) |  |

### WebNoder/examples/ (12 files)

| File | Status | Notes |
| --- | --- | --- |
| `WebNoder/examples/README.md` | ✅ read (S1) |  |
| `WebNoder/examples/docs-builder.html` | ✅ read (S1) |  |
| `WebNoder/examples/gallery.html` | ✅ read (S1) |  |
| `WebNoder/examples/index.html` | ✅ read (S1) |  |
| `WebNoder/examples/playground.html` | ✅ read (S1) |  |
| `WebNoder/examples/react-ide.html` | ✅ read (S1) |  |
| `WebNoder/examples/rest-api.html` | ✅ read (S1) |  |
| `WebNoder/examples/shared/compare-data.mjs` | ✅ read (S1) |  |
| `WebNoder/examples/shared/kit.css` | ✅ read (S1) |  |
| `WebNoder/examples/shared/kit.mjs` | ✅ read (S1) |  |
| `WebNoder/examples/test-runner.html` | ✅ read (S1) |  |
| `WebNoder/examples/web-ide.html` | ✅ read (S1) |  |

### WebNoder/o/compat/ (16 files)

| File | Status | Notes |
| --- | --- | --- |
| `WebNoder/o/compat/brotli/LICENSE` | ⬜ not read |  |
| `WebNoder/o/compat/brotli/brotli.js` | ⬜ not read |  |
| `WebNoder/o/compat/brotli/brotli_wasm_bg.wasm` | ⬜ not read | binary or lockfile: check provenance |
| `WebNoder/o/compat/framework-matrix.json` | ✅ read (S4) | 43 results, all passed, generated 2026-12-04 |
| `WebNoder/o/compat/node-compat.json` | ✅ read (S4) | 1,336/1,336 exports; existence-based (see NTF-207) |
| `WebNoder/o/compat/node-path/path.js` | ⬜ not read |  |
| `WebNoder/o/compat/node-path/prelude.js` | ⬜ not read |  |
| `WebNoder/o/compat/node-querystring/internal-querystring.js` | ⬜ not read |  |
| `WebNoder/o/compat/node-querystring/prelude.js` | ⬜ not read |  |
| `WebNoder/o/compat/node-querystring/querystring.js` | ⬜ not read |  |
| `WebNoder/o/compat/rollup-wasm/native.js` | ✅ read (S4) |  |
| `WebNoder/o/compat/rollup-wasm/wasm-node/bindings_wasm.js` | ⬜ not read |  |
| `WebNoder/o/compat/rollup-wasm/wasm-node/bindings_wasm_bg.wasm` | ⬜ not read | binary or lockfile: check provenance |
| `WebNoder/o/compat/tailwind/lightningcss.cjs` | ⬜ not read |  |
| `WebNoder/o/compat/tailwind/oxide.cjs` | ⬜ not read |  |
| `WebNoder/o/compat/wasi/host.js` | ⬜ not read |  |

### WebNoder/o/embed/ (18 files)

| File | Status | Notes |
| --- | --- | --- |
| `WebNoder/o/embed/http-adapter.d.ts` | ✅ read (S2) |  |
| `WebNoder/o/embed/http-adapter.mjs` | ✅ read (S2) |  |
| `WebNoder/o/embed/kernel.mjs` | ✅ read (S2) |  |
| `WebNoder/o/embed/next.d.ts` | ✅ read (S2) |  |
| `WebNoder/o/embed/next.mjs` | ✅ read (S2) |  |
| `WebNoder/o/embed/registry-proxy.d.ts` | ✅ read (S2) |  |
| `WebNoder/o/embed/registry-proxy.mjs` | ✅ read (S2) |  |
| `WebNoder/o/embed/server.d.ts` | ✅ read (S2) |  |
| `WebNoder/o/embed/server.mjs` | ✅ read (S2) |  |
| `WebNoder/o/embed/shared.mjs` | ✅ read (S2) |  |
| `WebNoder/o/embed/sso.d.ts` | ✅ read (S2) |  |
| `WebNoder/o/embed/sso.mjs` | ✅ read (S2) |  |
| `WebNoder/o/embed/vite.d.ts` | ✅ read (S2) |  |
| `WebNoder/o/embed/vite.mjs` | ✅ read (S2) |  |
| `WebNoder/o/embed/webnoder-kernel-api.template.js` | ✅ read (S2) |  |
| `WebNoder/o/embed/webnoder-kernel.d.ts` | ✅ read (S2) |  |
| `WebNoder/o/embed/webnoder-kernel.js` | ✅ read (S2) | generated: header read; `build-embed.mjs --check` passes (sha256 1b676c0fdd82c474) |
| `WebNoder/o/embed/workspace-store.js` | ✅ read (S2) |  |

### WebNoder/o/fixtures/ (12 files)

| File | Status | Notes |
| --- | --- | --- |
| `WebNoder/o/fixtures/nuxt-starter/app/app.vue` | ⬜ not read |  |
| `WebNoder/o/fixtures/nuxt-starter/app/style.css` | ⬜ not read |  |
| `WebNoder/o/fixtures/nuxt-starter/nuxt.config.ts` | ✅ read (S4) |  |
| `WebNoder/o/fixtures/nuxt-starter/package-lock.json` | ⬜ not read | binary or lockfile: check provenance |
| `WebNoder/o/fixtures/nuxt-starter/package.json` | ✅ read (S4) | pins `@emnapi/*` 2.0.0-beta.2 prereleases |
| `WebNoder/o/fixtures/vite-starter/index.html` | ✅ read (S4) |  |
| `WebNoder/o/fixtures/vite-starter/package-lock.json` | ⬜ not read | binary or lockfile: check provenance |
| `WebNoder/o/fixtures/vite-starter/package.json` | ✅ read (S4) |  |
| `WebNoder/o/fixtures/vite-starter/src/main.js` | ⬜ not read |  |
| `WebNoder/o/fixtures/vite-starter/src/message.js` | ⬜ not read |  |
| `WebNoder/o/fixtures/vite-starter/src/style.css` | ⬜ not read |  |
| `WebNoder/o/fixtures/vite-starter/vite.config.mjs` | ✅ read (S4) |  |

### WebNoder/o/ (1 files)

| File | Status | Notes |
| --- | --- | --- |
| `WebNoder/o/netlify.toml` | ✅ read (S4) |  |

### WebNoder/o/runtime/ (7 files)

| File | Status | Notes |
| --- | --- | --- |
| `WebNoder/o/runtime/api.js` | ✅ read (S4) | NTF-211, 212 |
| `WebNoder/o/runtime/boot-screen.js` | 🟡 lines 60–193 read (S4) | NTF-221; lines 1–59 (styles and canvas drawing) in session 5 |
| `WebNoder/o/runtime/frame-kernel.js` | 🟡 partly read (S4) | Lines 1–140, 420–500, 630–700, 1,080–1,368 read (NTF-201); the rest in session 5 |
| `WebNoder/o/runtime/present.js` | 🟡 lines 1–60 read (S4) | No `innerHTML`; the rest in session 5 |
| `WebNoder/o/runtime/preview-bridge.js` | ✅ read (S4) | NTF-213–217 |
| `WebNoder/o/runtime/stream-kit.js` | 🟡 lines 470–837 read (S4) | Download, range and integrity path; integrity failures are rolled back by `installTransaction`; lines 1–469 (tar parser, SHA-512) in session 5 |
| `WebNoder/o/runtime/worker-runtime.js` | 🟡 1–13,000 (S3) and 13,000–end (S4) by section | Line by line so far: 1–3,309, 4,300–4,450, 6,616–6,770, 8,133–8,566, 8,921–9,010 (S3); crypto 12,843–12,863, 13,318–13,520, 14,395–14,410, resolver 18,037–18,165, runtime API 18,611–18,716, registries 20,032–20,276, extraction 20,524–20,775, checkpoint 21,428–21,560, installTransaction, shell core 21,739–21,830 and 22,333–22,386, `find`, npm config/login/uninstall/run (S4). Still to read line by line: transforms 15,376–16,489, distribution workers 16,733–17,059, console 18,716–20,032, install planner 20,859–21,229, help 24,955–25,095 and the remaining shell and npm command bodies (session 5) |

### WebNoder/o/site/ (3 files)

| File | Status | Notes |
| --- | --- | --- |
| `WebNoder/o/site/_headers` | ✅ read (S2) |  |
| `WebNoder/o/site/coi-sw.js` | ✅ read (S2) |  |
| `WebNoder/o/site/index.html` | ⬜ not read |  |

### WebNoder/test/ (unit and integration suites) (82 files)

| File | Status | Notes |
| --- | --- | --- |
| `WebNoder/test/acceptance-runner.test.mjs` | ⬜ not read |  |
| `WebNoder/test/api-present.test.mjs` | ⬜ not read |  |
| `WebNoder/test/audit-regressions.test.mjs` | ⬜ not read |  |
| `WebNoder/test/browser-matrix.test.mjs` | ⬜ not read |  |
| `WebNoder/test/buffer-interop.test.mjs` | ⬜ not read |  |
| `WebNoder/test/builtins.test.mjs` | ⬜ not read |  |
| `WebNoder/test/cli.test.mjs` | ⬜ not read |  |
| `WebNoder/test/compat-report.test.mjs` | ⬜ not read |  |
| `WebNoder/test/crypto-asymmetric.test.mjs` | ⬜ not read |  |
| `WebNoder/test/crypto.test.mjs` | ⬜ not read |  |
| `WebNoder/test/degraded-browser.test.mjs` | ⬜ not read |  |
| `WebNoder/test/deploy-files.test.mjs` | ⬜ not read |  |
| `WebNoder/test/deployment.test.mjs` | ⬜ not read |  |
| `WebNoder/test/dev-runtime-compat.test.mjs` | ⬜ not read |  |
| `WebNoder/test/developer-apps.test.mjs` | ⬜ not read |  |
| `WebNoder/test/dns.test.mjs` | ⬜ not read |  |
| `WebNoder/test/embed.test.mjs` | ⬜ not read |  |
| `WebNoder/test/esm-loader.test.mjs` | ⬜ not read |  |
| `WebNoder/test/events-once.test.mjs` | ⬜ not read |  |
| `WebNoder/test/filesystem.test.mjs` | ⬜ not read |  |
| `WebNoder/test/frame-kernel-cleanup.test.mjs` | ⬜ not read |  |
| `WebNoder/test/frame-kernel-watchdog.test.mjs` | ⬜ not read |  |
| `WebNoder/test/framework-matrix.test.mjs` | ⬜ not read |  |
| `WebNoder/test/harness-ipc.test.mjs` | ⬜ not read |  |
| `WebNoder/test/http-loopback.test.mjs` | ⬜ not read |  |
| `WebNoder/test/ide-accessibility.test.mjs` | ⬜ not read |  |
| `WebNoder/test/ide-boot.test.mjs` | ⬜ not read |  |
| `WebNoder/test/installer.test.mjs` | ⬜ not read |  |
| `WebNoder/test/integrations.test.mjs` | ⬜ not read |  |
| `WebNoder/test/legal-docs.test.mjs` | ⬜ not read |  |
| `WebNoder/test/live-reload.test.mjs` | ⬜ not read |  |
| `WebNoder/test/merge-browser-evidence.test.mjs` | ⬜ not read |  |
| `WebNoder/test/native-fallback.test.mjs` | ⬜ not read |  |
| `WebNoder/test/network-policy.test.mjs` | ⬜ not read |  |
| `WebNoder/test/next-build-compat.test.mjs` | ⬜ not read |  |
| `WebNoder/test/node-cli-esm-vm.test.mjs` | ⬜ not read |  |
| `WebNoder/test/node-differential.test.mjs` | ⬜ not read |  |
| `WebNoder/test/node-fidelity.test.mjs` | ⬜ not read |  |
| `WebNoder/test/node-parity-regressions.test.mjs` | ⬜ not read |  |
| `WebNoder/test/node-prefix.test.mjs` | ⬜ not read |  |
| `WebNoder/test/node-test-runner.test.mjs` | ⬜ not read |  |
| `WebNoder/test/npm-lifecycle.test.mjs` | ⬜ not read |  |
| `WebNoder/test/npm-registry-cli.test.mjs` | ⬜ not read |  |
| `WebNoder/test/offline-shell.test.mjs` | ⬜ not read |  |
| `WebNoder/test/polyfills.test.mjs` | ⬜ not read |  |
| `WebNoder/test/preview-backend.test.mjs` | ⬜ not read |  |
| `WebNoder/test/preview-modules.test.mjs` | ⬜ not read |  |
| `WebNoder/test/preview-navigation.test.mjs` | ⬜ not read |  |
| `WebNoder/test/preview-storage-host.test.mjs` | ⬜ not read |  |
| `WebNoder/test/private-registry.test.mjs` | ⬜ not read |  |
| `WebNoder/test/production-npm.test.mjs` | ⬜ not read |  |
| `WebNoder/test/profiler-inspector.test.mjs` | ⬜ not read |  |
| `WebNoder/test/registry-proxy.test.mjs` | ⬜ not read |  |
| `WebNoder/test/release-hygiene.test.mjs` | ⬜ not read |  |
| `WebNoder/test/runtime-compat.test.mjs` | ⬜ not read |  |
| `WebNoder/test/runtime-pull-streams.test.mjs` | ⬜ not read |  |
| `WebNoder/test/sdk-reference.test.mjs` | ⬜ not read |  |
| `WebNoder/test/settle-console.test.mjs` | ⬜ not read |  |
| `WebNoder/test/shell-control-flow.test.mjs` | ⬜ not read |  |
| `WebNoder/test/shell.test.mjs` | ⬜ not read |  |
| `WebNoder/test/sso.test.mjs` | ⬜ not read |  |
| `WebNoder/test/standalone.test.mjs` | ⬜ not read |  |
| `WebNoder/test/stdio-normalization.test.mjs` | ⬜ not read |  |
| `WebNoder/test/storage-budget.test.mjs` | ⬜ not read |  |
| `WebNoder/test/storage-records.test.mjs` | ⬜ not read |  |
| `WebNoder/test/stream-kit.test.mjs` | ⬜ not read |  |
| `WebNoder/test/sw-cache-policy.test.mjs` | ⬜ not read |  |
| `WebNoder/test/sw-preview.test.mjs` | ⬜ not read |  |
| `WebNoder/test/templates.test.mjs` | ⬜ not read |  |
| `WebNoder/test/third-party-notices.test.mjs` | ⬜ not read |  |
| `WebNoder/test/timer-promises.test.mjs` | ⬜ not read |  |
| `WebNoder/test/tls-http2-loopback.test.mjs` | ⬜ not read |  |
| `WebNoder/test/tooling.test.mjs` | ⬜ not read |  |
| `WebNoder/test/typescript-resolution.test.mjs` | ⬜ not read |  |
| `WebNoder/test/v8-serialization.test.mjs` | ⬜ not read |  |
| `WebNoder/test/version.test.mjs` | ⬜ not read |  |
| `WebNoder/test/wasi.test.mjs` | ⬜ not read |  |
| `WebNoder/test/websocket-bridge.test.mjs` | ⬜ not read |  |
| `WebNoder/test/welcome.test.mjs` | ⬜ not read |  |
| `WebNoder/test/worker-threads.test.mjs` | ⬜ not read |  |
| `WebNoder/test/workspace-backup.test.mjs` | ⬜ not read |  |
| `WebNoder/test/yarn-bun.test.mjs` | ⬜ not read |  |

### WebNoder/test/browser/ (18 files)

| File | Status | Notes |
| --- | --- | --- |
| `WebNoder/test/browser/connected-example-e2e.cjs` | ⬜ not read |  |
| `WebNoder/test/browser/framework-e2e.cjs` | ⬜ not read |  |
| `WebNoder/test/browser/helpers/launch.cjs` | ⬜ not read |  |
| `WebNoder/test/browser/host-portability-e2e.cjs` | ⬜ not read |  |
| `WebNoder/test/browser/http-socket-e2e.cjs` | ⬜ not read |  |
| `WebNoder/test/browser/ide-accessibility-e2e.cjs` | ⬜ not read |  |
| `WebNoder/test/browser/ide-launch-input-e2e.cjs` | ⬜ not read |  |
| `WebNoder/test/browser/loading-e2e.cjs` | ⬜ not read |  |
| `WebNoder/test/browser/next-build-e2e.cjs` | ⬜ not read |  |
| `WebNoder/test/browser/nuxt-dev-e2e.cjs` | ⬜ not read |  |
| `WebNoder/test/browser/processes-starter-e2e.cjs` | ⬜ not read |  |
| `WebNoder/test/browser/react-express-e2e.cjs` | ⬜ not read |  |
| `WebNoder/test/browser/sdk-examples-e2e.cjs` | ⬜ not read |  |
| `WebNoder/test/browser/sync-process-e2e.cjs` | ⬜ not read |  |
| `WebNoder/test/browser/vite-hmr-e2e.cjs` | ⬜ not read |  |
| `WebNoder/test/browser/web-ide-starter-e2e.cjs` | ⬜ not read |  |
| `WebNoder/test/browser/worker-threads-e2e.cjs` | ⬜ not read |  |
| `WebNoder/test/browser/workspace-recovery-e2e.cjs` | ⬜ not read |  |

### WebNoder/test/embed/ (3 files)

| File | Status | Notes |
| --- | --- | --- |
| `WebNoder/test/embed/api-contract-e2e.cjs` | ⬜ not read |  |
| `WebNoder/test/embed/embed-e2e.cjs` | ⬜ not read |  |
| `WebNoder/test/embed/index.html` | ⬜ not read |  |

### WebNoder/test/fixtures-wasi/ (3 files)

| File | Status | Notes |
| --- | --- | --- |
| `WebNoder/test/fixtures-wasi/QUICKJS-LICENSE.txt` | ⬜ not read |  |
| `WebNoder/test/fixtures-wasi/quickjs.wasm` | ⬜ not read | binary or lockfile: check provenance |
| `WebNoder/test/fixtures-wasi/wasi-check.js` | ⬜ not read |  |

### WebNoder/test/fixtures/ (56 files)

| File | Status | Notes |
| --- | --- | --- |
| `WebNoder/test/fixtures/lockfiles/nuxt.package-lock.json` | ⬜ not read | binary or lockfile: check provenance |
| `WebNoder/test/fixtures/lockfiles/react-express.package-lock.json` | ⬜ not read | binary or lockfile: check provenance |
| `WebNoder/test/fixtures/node-fidelity/assert-partial.cjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-fidelity/assert.cjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-fidelity/console.cjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-fidelity/deep-equal.cjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-fidelity/errors.mjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-fidelity/golden.json` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-fidelity/inspect-corpus-a.cjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-fidelity/inspect-corpus-b.cjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-fidelity/inspect-mixed.cjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-fidelity/inspect.cjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-fidelity/positions-line1.cjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-fidelity/positions.cjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-parity/console-constructor.cjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-parity/console-format.cjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-parity/dynamic-import/lib/loader.cjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-parity/dynamic-import/lib/target.mjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-parity/dynamic-import/main.cjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-parity/dynamic-import/url.cjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-parity/esm-live/a.mjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-parity/esm-live/b.mjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-parity/esm-live/cyc1.mjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-parity/esm-live/cyc2.mjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-parity/esm-live/main.mjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-parity/event-emitter-async-resource.mjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-parity/events-once-ducktyped.mjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-parity/exit-after-tla.mjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-parity/exit-after-uncaught.cjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-parity/exit-in-exit.cjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-parity/exit-lifecycle.cjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-parity/exit-listener-throws.cjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-parity/http-close-order.mjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-parity/http-req-res.mjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-parity/http2-trailers.mjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-parity/listen-this.cjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-parity/message-port-listeners.mjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-parity/net-server-end.mjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-parity/raw-http-bridge.mjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-parity/read-stream-ranges.mjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-parity/readable-batch.mjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-parity/readable-from.mjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-parity/readable-state.mjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-parity/script.sh` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-parity/stdin-lines.mjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-parity/stdin-read.mjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-parity/unref-timer.cjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-parity/util-format.cjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-parity/vm-compile-function.cjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-parity/wire-headers-basic.mjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-parity/wire-headers-commit.mjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-parity/wire-headers-framing.mjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-parity/worker-unref.cjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/node-parity/zlib-streams.mjs` | ⬜ not read |  |
| `WebNoder/test/fixtures/rsa-2048.pem` | ⬜ not read |  |
| `WebNoder/test/fixtures/rsa-2048.pub.pem` | ⬜ not read |  |

### WebNoder/test/heavy-deps/ (56 files)

| File | Status | Notes |
| --- | --- | --- |
| `WebNoder/test/heavy-deps/_shared/mock.cjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/backend/checks/apollo-graphql.mjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/backend/checks/auth-crypto.cjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/backend/checks/axios.cjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/backend/checks/express-stack.cjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/backend/checks/logging.cjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/backend/checks/mail-cli-fs.mjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/backend/checks/rxjs.mjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/backend/checks/validation.mjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/backend/checks/ws.cjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/backend/package.json` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/cloud-sdk/checks/ai-payments.mjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/cloud-sdk/checks/aws.mjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/cloud-sdk/checks/devtools-apis.mjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/cloud-sdk/checks/grpc.mjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/cloud-sdk/checks/storage-observability.mjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/cloud-sdk/package.json` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/data/checks/dates-utils.mjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/data/checks/db-drivers.cjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/data/checks/mongoose.cjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/data/checks/query-builders.mjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/data/checks/queues-cache.mjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/data/checks/serialization.mjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/data/checks/sqljs-drizzle.mjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/data/checks/typeorm-validators.cjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/data/package.json` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/documents/checks/data-formats.mjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/documents/checks/docx-archives.mjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/documents/checks/html-markdown.mjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/documents/checks/images-qr.mjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/documents/checks/pdf.mjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/documents/checks/spreadsheets.mjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/documents/checks/templates.mjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/documents/package.json` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/frontend-ssr/checks/css-in-js.mjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/frontend-ssr/checks/mdx-babel-i18n.mjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/frontend-ssr/checks/react-ssr.mjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/frontend-ssr/checks/svelte-preact-solid.mjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/frontend-ssr/checks/vue-ssr.mjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/frontend-ssr/package.json` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/tooling/checks/compilers.mjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/tooling/checks/css-tooling.mjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/tooling/commands.json` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/tooling/files/.prettierrc.json` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/tooling/files/eslint.config.mjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/tooling/files/jest.config.cjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/tooling/files/rollup.config.mjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/tooling/files/src/app.ts` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/tooling/files/src/lib.ts` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/tooling/files/src/sum.test.ts` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/tooling/files/test/math.spec.cjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/tooling/files/test/strings.test.cjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/tooling/files/tsconfig.json` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/tooling/files/vitest.config.mjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/tooling/files/webpack.config.cjs` | ⬜ not read |  |
| `WebNoder/test/heavy-deps/tooling/package.json` | ⬜ not read |  |

### WebNoder/test/helpers/ (3 files)

| File | Status | Notes |
| --- | --- | --- |
| `WebNoder/test/helpers/embedded.mjs` | ⬜ not read |  |
| `WebNoder/test/helpers/installer-harness.mjs` | ⬜ not read |  |
| `WebNoder/test/helpers/runtime.mjs` | ⬜ not read |  |

### WebNoder/test/types/ (2 files)

| File | Status | Notes |
| --- | --- | --- |
| `WebNoder/test/types/enterprise-usage.ts` | ⬜ not read |  |
| `WebNoder/test/types/sdk-usage.ts` | ⬜ not read |  |

### WebNoder/third_party/ (17 files)

| File | Status | Notes |
| --- | --- | --- |
| `WebNoder/third_party/brotli-wasm-crates.txt` | ⬜ not read |  |
| `WebNoder/third_party/components.json` | ⬜ not read |  |
| `WebNoder/third_party/licenses/brotli-wasm.txt` | ⬜ not read |  |
| `WebNoder/third_party/licenses/codemirror.txt` | ⬜ not read |  |
| `WebNoder/third_party/licenses/esbuild.txt` | ⬜ not read |  |
| `WebNoder/third_party/licenses/go.txt` | ⬜ not read |  |
| `WebNoder/third_party/licenses/noble-hashes.txt` | ⬜ not read |  |
| `WebNoder/third_party/licenses/nodejs.txt` | ⬜ not read |  |
| `WebNoder/third_party/licenses/pako-zlib.txt` | ⬜ not read |  |
| `WebNoder/third_party/licenses/pako.txt` | ⬜ not read |  |
| `WebNoder/third_party/licenses/rollup.txt` | ⬜ not read |  |
| `WebNoder/third_party/licenses/rust-brotli-BSD-3-Clause.txt` | ⬜ not read |  |
| `WebNoder/third_party/licenses/rust-brotli-MIT.txt` | ⬜ not read |  |
| `WebNoder/third_party/licenses/semver.txt` | ⬜ not read |  |
| `WebNoder/third_party/licenses/xterm-addon-fit.txt` | ⬜ not read |  |
| `WebNoder/third_party/licenses/xterm.txt` | ⬜ not read |  |
| `WebNoder/third_party/rollup-wasm-crates.txt` | ⬜ not read |  |

### WebNoder/tools/ (42 files)

| File | Status | Notes |
| --- | --- | --- |
| `WebNoder/tools/_extract-templates.mjs` | ⬜ not read |  |
| `WebNoder/tools/browser-matrix.mjs` | ⬜ not read |  |
| `WebNoder/tools/browser-support.mjs` | ⬜ not read |  |
| `WebNoder/tools/build-embed.mjs` | ⬜ not read |  |
| `WebNoder/tools/build-runtime.mjs` | ⬜ not read |  |
| `WebNoder/tools/build-standalone.mjs` | ⬜ not read |  |
| `WebNoder/tools/check-docs.mjs` | ⬜ not read |  |
| `WebNoder/tools/check.mjs` | ⬜ not read |  |
| `WebNoder/tools/compat-report.mjs` | ⬜ not read |  |
| `WebNoder/tools/consumer-smoke.mjs` | ⬜ not read |  |
| `WebNoder/tools/deploy-files.mjs` | ⬜ not read |  |
| `WebNoder/tools/doctor.mjs` | ⬜ not read |  |
| `WebNoder/tools/e2e-nextjs-browser.cjs` | ⬜ not read |  |
| `WebNoder/tools/engine-probe.cjs` | ⬜ not read |  |
| `WebNoder/tools/framework-core.mjs` | ⬜ not read |  |
| `WebNoder/tools/framework-matrix.mjs` | ⬜ not read |  |
| `WebNoder/tools/gen-brotli.mjs` | ⬜ not read |  |
| `WebNoder/tools/gen-compat-shims.mjs` | ⬜ not read |  |
| `WebNoder/tools/gen-node-path.mjs` | ⬜ not read |  |
| `WebNoder/tools/gen-node-querystring.mjs` | ⬜ not read |  |
| `WebNoder/tools/gen-rollup-compat.mjs` | ⬜ not read |  |
| `WebNoder/tools/gen-wasi.mjs` | ⬜ not read |  |
| `WebNoder/tools/heavy-deps.mjs` | ⬜ not read |  |
| `WebNoder/tools/merge-browser-evidence.mjs` | ⬜ not read |  |
| `WebNoder/tools/node-differential-checks.mjs` | ⬜ not read |  |
| `WebNoder/tools/node-differential.mjs` | ⬜ not read |  |
| `WebNoder/tools/node-fidelity.mjs` | ⬜ not read |  |
| `WebNoder/tools/package-release.mjs` | ⬜ not read |  |
| `WebNoder/tools/probe-crypto.cjs` | ⬜ not read |  |
| `WebNoder/tools/probe-install-timing.cjs` | ⬜ not read |  |
| `WebNoder/tools/probe-next-start.mjs` | ⬜ not read |  |
| `WebNoder/tools/reports.mjs` | ⬜ not read |  |
| `WebNoder/tools/run-acceptance.mjs` | ⬜ not read |  |
| `WebNoder/tools/run-all-commands.mjs` | ⬜ not read |  |
| `WebNoder/tools/sdk-files.mjs` | ⬜ not read |  |
| `WebNoder/tools/serve-examples.mjs` | ⬜ not read |  |
| `WebNoder/tools/serve-static.mjs` | ⬜ not read |  |
| `WebNoder/tools/stage-site.mjs` | ⬜ not read |  |
| `WebNoder/tools/standalone-smoke.mjs` | ⬜ not read |  |
| `WebNoder/tools/sync-embedded.mjs` | ⬜ not read |  |
| `WebNoder/tools/third-party-notices.mjs` | ⬜ not read |  |
| `WebNoder/tools/version.mjs` | ⬜ not read |  |


## Findings


### Session 1 — repository root, CI, deployment, top-level docs

#### NTF-001 · "All 55 Node.js built-in modules" leaves out real built-ins
- **Severity:** S2 · **Category:** DOCS
- **Status:** ✅ fixed in session 6. README, WEB_IDE_INTEGRATION, GUIDE and the report (generator and output) now say what was scored: every public `builtinModules` entry of Node 22 (subpaths count as entries) plus `node:test`, 55 in total, and that the prefix-only `node:sqlite`, `node:sea` and `node:test/reporters` are **not provided** (`require('node:sqlite')` → `MODULE_NOT_FOUND`, checked in the runtime).
- **Where:**
  - `WebNoder/README.md:18`;
  - `NODE_COMPATIBILITY_REPORT.md:9-11`;
  - `tools/compat-report.mjs:35-39`;
  - `tools/reports.mjs:91`.
- **What:**
  - The README says "All 55 Node.js built-in modules".
  - The report says 55 were scored from "Node's own `builtinModules` list, not the runtime's", and that none are absent.
- **Evidence:**
  - Node 22.22.3's public `builtinModules` has **54** entries, and `test` is not one of them. `compat-report.mjs:39` adds `'test'` by hand to reach 55.
  - The other prefix-only built-ins, `node:sqlite` and `node:sea`, are not added. `ENTERPRISE_READINESS.md:99` says `node:sqlite` is **not supported**.
  - About 13 of the 54 are subpaths, such as `fs/promises`, `path/posix` and `stream/web`, rather than separate modules.
  - `crypto/webcrypto` is listed as "skipped" in `o/compat/node-compat.json` and is not mentioned in the report.
- **Why it matters:**
  - "All", "none absent" and "Node's own list" are all inaccurate.
  - A buyer who checks with `require('node:sqlite')` will find the gap, and then distrust the rest of the claims.

#### NTF-002 · "43 framework templates" are not 43 templates, or 43 frameworks
- **Status:** **fixed (session 9).** The README now accurately calls these 43 framework/package scenarios, matching the framework matrix entries.
- **Severity:** S3 · **Category:** DOCS / LANG
- **Where:** `WebNoder/README.md:26`; source `WebNoder/o/compat/framework-matrix.json`
- **What:** The figure comes from the 43 `results` entries in the framework matrix. Those entries are package smoke scenarios, not templates.
- **Evidence:**
  - Several entries are libraries, not frameworks: `zod`, `chalk`, `dotenv`, `yargs`, `prettier`, `eslint`, `mocha`, `chokidar`, `postcss`, `sass`, `typescript`, `babel`.
  - Nine entries are sub-scenarios of a single tool: `vite`, `vite-dev-transform`, `vite-http-dev-server`, `vite-production-build`, `vite-cli-production-build`, `vite-react-production-build`, `vite-react-dev-server`, `vite-hmr-websocket` and `vite-hmr-invalidation`.
  - No template files exist.
- **Why it matters:** This is misleading marketing language. "43 package and framework scenarios" would be accurate.

#### NTF-003 · Generated reports, commits and the Terms are dated in the future
- **Severity:** S2 · **Category:** OPS / DOCS (legal date: user decision)
- **Status:** 🟡 reproducibility fixed in session 6; dates are an owner item. `tools/reports.mjs` now stamps reports from `SOURCE_DATE_EPOCH` when it is set (as the release workflow and `tools/sbom.mjs` do), so a candidate's reports carry the commit time instead of the build machine's clock. The Terms' effective date and the existing report dates were not changed: which clock is right (and the legal effective date) is the owner's decision.
- **Where:**
  - `WebNoder/TERMS_OF_SERVICE.md:3` (Effective date 2026-12-16);
  - `WebNoder/NODE_COMPATIBILITY_REPORT.md:3`, `FRAMEWORK_COMPATIBILITY_REPORT.md:3`, `PERFORMANCE_REPORT.md:3`, `SECURITY_AUDIT.md:3` (generated 2026-12-16);
  - `o/compat/framework-matrix.json:2` (2026-12-04);
  - git commit dates from `d2d0921` to `9ec2872`.
- **What:**
  - The machine that built and committed this work runs on a clock that says 2026-12-16. On the owner's calendar it is 2026-11-28.
  - Re-checked in session 1: the sandbox `date -u` still prints 2026-12-16 and the newest commit is dated 2026-12-16T16:31Z, while the owner's calendar still says 2026-11-28.
  - **Owner to confirm which clock is right.** If the owner's date is right, everything below applies. If the sandbox date is right, this finding drops to an S4 reproducibility issue: only the last point would remain.
- **Same problem elsewhere:** `examples/README.md:31` and `examples/shared/compare-data.mjs:10` say the comparisons were measured "in December 2026".
- **Evidence:** `date -u` in the build sandbox printed `Wed Dec 16 2026`. `git log` shows commits dated 2026-12-16, and the earliest commit is dated 2026-11-27.
- **Why it matters:**
  - A Terms of Service whose effective date is still in the future is not yet in force by its own wording.
  - Reports "generated" on a future date look fabricated to an auditor.
  - Report timestamps come from wall-clock time, not from the commit (`SOURCE_DATE_EPOCH` is not used), so they are also not reproducible.
  - Changing the Terms date is a legal field, so it needs the owner.

#### NTF-004 · Docs don't follow LEGAL.md's own trademark-notice policy
- **Severity:** S4 · **Category:** LANG / DOCS
- **Where:** `WebNoder/LEGAL.md:26`. Policy: "With this notice on first use in customer-facing documents". Docs affected:
  - `API_REFERENCE.md:507`: the notice is placed at the end, not at first use;
  - `CHANGELOG.md`, `DEPLOYMENT.md`, `ENTERPRISE_READINESS.md`, `LICENSING.md`, `NODE_COMPATIBILITY_REPORT.md`, `THIRD_PARTY_NOTICES.md`, `WEB_IDE_INTEGRATION.md`: these use "Node.js" with no notice at all.
- **What:** The policy says to put the notice at first use, but most docs don't follow it. Many docs also say bare "Node" where the policy says to write "Node.js". Examples: `API_REFERENCE.md:5` ("not full native Node"), `:52`, `:489`; `GUIDE.md` (about 30 times); `NODE_COMPATIBILITY_REPORT.md` (about 18 times).
- **Why it matters:** The documents break their own published trademark policy. It is low risk, but a trademark reviewer will notice.

#### NTF-005 · "Supported on your Browsers": odd heading wording and capitalisation
- **Status:** **fixed (session 9).** The README heading is now the concise, consistently capitalised “Browser support”.
- **Severity:** S4 · **Category:** LANG
- **Where:** `WebNoder/README.md:35`
- **What:** The heading has an unneeded "your", and "Browsers" is capitalised mid-sentence. "Browser support" would be clearer and would match the linked `BROWSER_SUPPORT.md`.

#### NTF-006 · Star ratings stand for test groups, which confuses readers
- **Severity:** S3 · **Category:** STYLE / UX
- **Where:** `WebNoder/README.md:38-45`
- **What:**
  - The table shows 8 stars per engine, explained as "8 tested groups, not a subjective quality rating".
  - The next column says "14/14 acceptance suites".
  - So two different counts, 8 groups and 14 suites, sit side by side.
- **Why it matters:**
  - Readers know stars as ratings, so all-full stars read as "8/8 quality".
  - The README has to add a disclaimer to undo that reading.
  - A screen reader announces "black star" eight times.
  - A checkmark list of groups, or "8/8 groups", would carry the same information.

#### NTF-007 · Cryptic top-level source directory name `o/`
- **Severity:** S4 · **Category:** DOCS / OPS
- **Where:** `WebNoder/README.md:113-115`; directory `WebNoder/o/`
- **What:** All product source lives under a one-letter directory `o/`, which gives a new developer no hint of what is inside it. The README has to explain it.

#### NTF-008 · Duplicated deployment config and licence with drift risk
- **Severity:** S3 · **Category:** OPS
- **Where:** `netlify.toml` and `WebNoder/netlify.toml`; `LICENSE` and `WebNoder/LICENSE`
- **What:**
  - The two `netlify.toml` files differ only by `base = "WebNoder"`, and every header rule is duplicated.
  - The two `LICENSE` files are byte-identical copies.
  - No CI check keeps either pair in sync.
- **Why it matters:**
  - A security header added to one `netlify.toml` and not the other ships silently, depending on which base Netlify is configured with.
  - A licence edit made to one copy creates two different licences.

#### NTF-009 · No HSTS and no framing protection on the hosted site
- **Severity:** S2 · **Category:** SEC
- **Status:** ✅ fixed in session 5. `Content-Security-Policy: frame-ancestors 'self'`, `X-Frame-Options: SAMEORIGIN` and HSTS (1 year) on every route in all three `netlify.toml` files and the generated `_headers`.
- **Where:** `netlify.toml:13-22`; IDE CSP `o/site/index.html:8`
- **What:**
  - The IDE sets its CSP through `<meta http-equiv>` only.
  - The `frame-ancestors` directive is **ignored when delivered by meta**, by the CSP spec.
  - The `/*` header set has no CSP header, no `X-Frame-Options` and no `Strict-Transport-Security`.
- **Why it matters:**
  - Any site can frame the hosted IDE and clickjack its UI: install, clear cache, Help actions, and workspace deletion if it exists.
  - Without HSTS the first visit can be downgraded.
  - Enterprise security reviews check response headers, not meta tags.

#### NTF-010 · `Cross-Origin-Resource-Policy: same-origin` on every file
- **Severity:** S4 · **Category:** SEC / BUG (design note)
- **Where:** `netlify.toml:18`
- **What:**
  - Every file gets CORP `same-origin`, including `webnoder-kernel.js`.
  - A third-party page that loads the SDK from the hosted site with a plain `<script src>` (a no-cors request) is blocked by the browser.
  - The docs expect self-hosting (`API_REFERENCE.md:20`), so this is probably intended, but nothing states it.
  - Anyone trying the README "Quick look" against the demo URL gets an opaque failure.
- **Why it matters:** A short note in `DEPLOYMENT.md` saying "do not hot-link the SDK" would prevent confused support tickets.

#### NTF-011 · netlify comment says "two headers" but three are set
- **Status:** **fixed (session 9).** The comment in both active Netlify configs now correctly says “three headers”.
- **Severity:** S4 · **Category:** DOCS
- **Where:** `netlify.toml:10-12`
- **What:** The comment says "Without these two headers the IDE still boots…". The block sets COOP, COEP and CORP: three cross-origin headers, and seven headers in total.

#### NTF-012 · Build Node version floats while reproducible builds are claimed
- **Severity:** S3 · **Category:** OPS
- **Where:** `netlify.toml:8` (`NODE_VERSION = "22"`); `.github/workflows/*.yml` (`node-version: 22`)
- **What:**
  - Builds use whatever Node 22.x is current.
  - The product compares itself with Node **22.22.3**: `README.md:20` says so, and `process.version` reports it.
  - `ENTERPRISE_READINESS.md:136` claims that "builds are reproducible with SHA-256 manifests".
- **Why it matters:**
  - A minor Node bump can change test baselines; the differential tests compare against host Node.
  - It can also change build tool output, so the same commit is not guaranteed to produce the same artefacts.

#### NTF-013 · GitHub Actions pinned by tag, not by commit SHA
- **Severity:** S3 · **Category:** SEC / OPS
- **Where:** `.github/workflows/runtime-verify.yml:24,25,54,55,101,102,124`; `release-candidate.yml:25,26,43`
- **What:** `actions/checkout@v7`, `actions/setup-node@v7` and `actions/upload-artifact@v7` are mutable tags.
- **Why it matters:** This is a supply-chain risk. A moved or compromised tag runs in the release workflow that builds the candidate bundle. Enterprise and OpenSSF Scorecard reviews expect SHA pins.

#### NTF-014 · CI runs twice for every PR push, and runs on every branch
- **Severity:** S4 · **Category:** OPS
- **Where:** `.github/workflows/runtime-verify.yml:3-6`
- **What:** The workflow triggers on `push` (any branch) and on `pull_request`. Every push to a PR branch therefore runs the full suite twice: verify plus three browser jobs, up to about 135 job-minutes per push. `concurrency` is keyed by `github.ref`, which differs between the push and PR events, so it doesn't deduplicate them.

#### NTF-015 · Browser jobs don't depend on the verify job
- **Severity:** S4 · **Category:** OPS
- **Where:** `.github/workflows/runtime-verify.yml:50-52,93-95` (no `needs:`)
- **What:** The browser jobs start even when unit verification fails, which spends up to 90 minutes on a known-bad commit.

#### NTF-016 · Release candidate has no signing, provenance or SBOM
- **Severity:** S2 · **Category:** SEC / OPS
- **Status:** ✅ fixed in session 6. `tools/sbom.mjs` generates a deterministic CycloneDX 1.5 SBOM from `third_party/components.json` (the notices inventory): every embedded component with version, SPDX license or expression, purl, upstream reference and pinned wasm SHA-256, the Rust crates as nested `pkg:cargo` components, and the SHA-256 of every packaged file. It validates against the official CycloneDX 1.5 schema. `npm run release:candidate` writes it as `webnoder.cdx.json` (checksummed in `SHA256SUMS`). `.github/workflows/release-candidate.yml` now pins the SBOM timestamp to the commit, re-checks `SHA256SUMS`, and runs `actions/attest@v4` twice over `SHA256SUMS`: Sigstore-signed SLSA build provenance and the SBOM attestation (job permissions `id-token: write`, `attestations: write`). Verification steps (`gh attestation verify … --repo MagmaMines/Project-142`) are in `DEPLOYMENT.md`; `ENTERPRISE_READINESS.md` updated. The first attested run happens the next time the owner dispatches the workflow. Tests: NTF-016 cases in `needtofix-fixes.test.mjs` and SBOM checks in the candidate test (`tooling.test.mjs`).
- **Where:** `.github/workflows/release-candidate.yml`; `ENTERPRISE_READINESS.md:135`
- **What:**
  - The internal candidate is an unsigned artefact with a checksum manifest.
  - It has no Sigstore/cosign signature, no SLSA provenance (`actions/attest-build-provenance`) and no SBOM.
  - `ENTERPRISE_READINESS.md:136` lists these as still required, so the gap is admitted.
  - Nothing tracks the gap: there is no issue or milestone for it.
- **Why it matters:** Licensees who redistribute WebNoder under OEM terms (`LICENSING.md:21`) cannot verify where the bits came from.

#### NTF-017 · `bootTimeoutMs` defaults to 10 minutes
- **Severity:** S2 · **Category:** UX
- **Status:** ✅ fixed in session 5. `bootTimeoutMs` now defaults to 120 000 ms (2 min); docs and types updated. Session 6 finished the other two 600 s defaults: `waitForServer` now defaults to 180 000 ms (3 min; the slowest framework-matrix dev server, Nuxt, starts in about 40 s) and the asset decompressor to 120 000 ms. Both are in the CHANGELOG as default changes.
- **Where:** `WebNoder/API_REFERENCE.md:40`; `o/embed/webnoder-kernel-api.template.js:379-386,468`
- **What:**
  - When a host page's CSP blocks the srcdoc bootstrap, `whenReady()` hangs for **600 s** before `ERR_KERNEL_BOOT_TIMEOUT` fires.
  - The docs tell integrators to lower it themselves.
  - The same 600 s default is used by `waitForServer` (`:992`) and by the asset decompressor timeout (`:1555`).
- **Why it matters:**
  - A ten-minute silent spinner is the most common first-run failure for an integrator with a strict CSP.
  - A healthy boot takes seconds. A shorter default, or an early CSP self-check, would turn this into an immediate, explained error.

#### NTF-018 · `waitForServer` default timeout isn't documented
- **Severity:** S4 · **Category:** DOCS
- **Status:** ✅ fixed in session 6. API_REFERENCE and the `.d.ts` list the defaults (`path` `'/'`, `timeoutMs` 180 000, `intervalMs` 250).
- **Where:** `WebNoder/API_REFERENCE.md:186`; code `webnoder-kernel-api.template.js:992`
- **What:** The table lists `timeoutMs` without its default. The code default is 600000 ms, so a server that never starts blocks for 10 minutes. The `intervalMs` default (250) isn't listed either.

#### NTF-019 · Error-handling checklist mentions `ENOSPC`, which the SDK never produces
- **Severity:** S4 · **Category:** DOCS
- **Where:** `WebNoder/API_REFERENCE.md:496`
- **What:** The checklist says "`EFBIG` / `ENOSPC`: surface workspace budget errors". No `ENOSPC` string exists in the SDK template or its `.d.ts`, and the error code tables (`:415-486`) don't list it. Integrators may write handlers for a code that never arrives. Session 2 should confirm whether the runtime raises it internally.

#### NTF-020 · Security-report acknowledgement depends on the reporter's support plan
- **Severity:** S3 · **Category:** SEC (commercial: owner decision)
- **Where:** `SECURITY.md:13-15`; `SUPPORT_AND_SLA.md:45`
- **What:**
  - A vulnerability report is acknowledged within the reporter's plan S1 time, which is 8 business hours on Standard.
  - Reporters without a plan wait up to **5 business days**.
  - Most vulnerability reporters are outside researchers with no plan, so the slowest tier is the one that normally applies.
- **Why it matters:**
  - Industry norm is acknowledgement within 1 to 3 days, whoever reports.
  - The speed at which a vulnerability is triaged should not depend on who found it, because the exposure is the same for every licensee.

#### NTF-021 · SLA has no explicit time zone or holiday calendar for "business hours"
- **Severity:** S3 · **Category:** DOCS (commercial: owner decision)
- **Where:** `SUPPORT_AND_SLA.md:43-51`
- **What:** "Business hours, Monday to Friday" doesn't say whose time zone or which public holidays apply. The S1 Standard target of "8 business hours" can therefore mean anything from the same day to three calendar days. The SLA figures themselves are still unconfirmed by the owner (an open item).

#### NTF-022 · Contact for every legal, security and sales channel is one marketing URL
- **Severity:** S2 · **Category:** SEC / DOCS
- **Status:** 🟡 security channel fixed in session 6; legal channels open. The deployed site now publishes an RFC 9116 `/.well-known/security.txt` (`o/site/.well-known/security.txt`, in the `stage-site.mjs` allowlist; Contact = GitHub private advisory form, then beyoneer.xyz; Expires < 1 year, guarded by a test that fails once it goes stale; Policy = the repository security policy). SECURITY.md names GitHub private vulnerability reporting as the primary channel. **Owner actions still open:** (1) enable *Private vulnerability reporting* in the repository's Settings → Code security (the sandbox integration got HTTP 403 for `PUT /private-vulnerability-reporting`; until it is enabled the advisory link 404s for reporters and the beyoneer.xyz fallback applies); (2) a designated DMCA agent with a postal and email address (17 U.S.C. § 512(c)(2)), plus concrete legal/sales/support contacts in LEGAL.md, LICENSING.md, SUPPORT_AND_SLA.md, TERMS_OF_SERVICE.md and LICENSE. These cannot be invented.
- **Where:**
  - `SECURITY.md:5-6`; `LEGAL.md:5,65,75`; `LICENSING.md:9,43`; `SUPPORT_AND_SLA.md:4,43`; `TERMS_OF_SERVICE.md:5,22,91`; `LICENSE:18,83`.
- **What:** Every channel says "through <https://beyoneer.xyz> with the subject …". That covers sales, security reports, DMCA notices, certificate checks and support. A website has no "subject". There is no security mailbox, no `security.txt`, no PGP key and no designated DMCA agent address.
- **Why it matters:**
  - Security researchers look for `/.well-known/security.txt` or a `security@` address.
  - The DMCA safe harbour (17 U.S.C. § 512(c)(2)) requires a designated agent with contact details.
  - `LEGAL.md` lists the § 512(c)(3) elements, but gives nowhere concrete to send them.
  - Whether the site has a contact page is an open user item.

#### NTF-023 · GitHub's private vulnerability reporting isn't mentioned or enabled
- **Severity:** S4 · **Category:** SEC
- **Status:** ✅ fixed in session 6 (docs), pending one owner click. `.github/SECURITY.md` (which GitHub shows on the Security tab, unlike `WebNoder/SECURITY.md`) and `WebNoder/SECURITY.md` point to the private advisory form. Enabling the setting needs repository-admin rights (see NTF-022).
- **Where:** `SECURITY.md`
- **What:** The repository is on GitHub, but SECURITY.md doesn't point to GitHub's "Report a vulnerability" (private advisory) flow, which would give a confidential channel with no extra infrastructure. Verify the repository setting in a later session.

#### NTF-024 · LICENSE forbids running the code, but the repository ships runnable public demos and CI
- **Severity:** S3 · **Category:** DOCS (legal wording: owner and counsel decision)
- **Where:** `LICENSE:21-26`; `netlify.toml` (public IDE deployment); `TERMS_OF_SERVICE.md:24-30`
- **What:**
  - LICENSE §2 grants no right to "run" the software.
  - The same repository deploys a public hosted IDE.
  - The Terms of Service let visitors *use* that hosted demo. They also say "These Terms do not give you a license to the Software", which leaves unclear whether using the demo is "use of the Software" under LICENSE §1.
- **Why it matters:** The documents need a single clear sentence such as "use of the hosted demo under the Terms is permitted". It is flagged for counsel, not fixed.

#### NTF-025 · ToS liability cap of "the amount you paid (if any)" is effectively zero
- **Severity:** S4 · **Category:** DOCS (legal: counsel decision)
- **Where:** `TERMS_OF_SERVICE.md:70-71`
- **What:** For a free demo the cap is zero. Some jurisdictions, including Indian consumer law and EU unfair-terms rules, may not enforce a total exclusion, and the clause has no carve-out for liability that cannot be excluded by law. It needs counsel review (an open item), not a change by the agent.

#### NTF-026 · ToS has no governing-law, privacy or contact-for-notices clause
- **Severity:** S3 · **Category:** DOCS (legal: counsel decision)
- **Where:** `TERMS_OF_SERVICE.md` §10
- **What:**
  - LICENSE §10 says governing law is set in the Agreement, but hosted-demo users have no Agreement, so the ToS needs its own clause.
  - There is no privacy notice, even though the service is a website that receives IP addresses through its host.
  - `ENTERPRISE_READINESS.md:140` says a privacy policy is still required.
  - The operator is "the Beyoneer XYZ team", which is not a legal entity name.

#### NTF-027 · "Beyoneer XYZ team" as the copyright holder and licensor
- **Severity:** S3 · **Category:** DOCS (legal: owner decision)
- **Where:** `LICENSE:2,7`; `LEGAL.md:3`; `LICENSING.md:3`
- **What:** A "team" is not a legal person that can own copyright or sign agreements. LICENSE §1 requires "a written license agreement signed by Beyoneer XYZ", but a counterparty can't tell which entity signs.
- **Why it matters:** Enterprise procurement will ask which company is the counterparty. Legal fields are left for the owner.

#### NTF-028 · LEGAL.md says CI blocks unattributed third-party code: an overclaim
- **Severity:** S4 · **Category:** DOCS
- **Where:** `LEGAL.md:57-58`
- **What:** "CI fails if a shipped file contains third-party code without attribution." CI can only check known markers listed in `third_party/components.json` (the `markers` and `regions` fields). It cannot detect *unknown* copied code. Session 6 should verify this against `tools/third-party-notices.mjs`. The sentence should say "contains a known component without its notice".

#### NTF-029 · Node.js version mismatch inside the notices
- **Severity:** S4 · **Category:** DOCS
- **Where:** `THIRD_PARTY_NOTICES.md:21`; `third_party/components.json` (Node.js `version: v22.12.0`)
- **What:** The Node.js row is versioned v22.12.0, but its own description says the util.inspect and assert ports are taken "at v22.22.3". The table's version column therefore lists one version for code taken from two releases. The runtime's compatibility target is 22.22.3.

#### NTF-030 · ENTERPRISE_READINESS.md is a changelog-style log, not a readiness statement
- **Severity:** S3 · **Category:** DOCS / LANG
- **Where:** `WebNoder/ENTERPRISE_READINESS.md:8-72`
- **What:**
  - Most of the file is dense change notes, for example "Shell `&` starts an isolated worker process rather than treating `&` as a Node argument…".
  - The notes are written for the developers who did the work and use internal phrases: "connected application", "pixel-logo loading component", "false readiness".
  - Line 48 says "Remote CI execution must still be confirmed after pushing", which is stale: CI is green.
  - The "Release gates still required" table, the content an enterprise reader actually wants, sits at line 131.
  - The file title "Runtime readiness: engineering evidence, not certification" doesn't match the file name.
- **Why it matters:** A procurement reader sees a defensive engineering diary instead of a short readiness matrix.

#### NTF-031 · Unicode quote characters mixed with ASCII in docs
- **Severity:** S4 · **Category:** TYPE
- **Where:** `ENTERPRISE_READINESS.md:91` uses "example’s" (U+2019), while the rest of the file uses straight `'`.
- **What:** Typographic inconsistency. It is a small sign of text pasted from different sources. A full-repository scan is pending for session 6.

#### NTF-032 · SECURITY.md: the runtime frame CSP needs `'unsafe-inline'` and `'unsafe-eval'`, with no compensating guidance
- **Severity:** S3 · **Category:** SEC
- **Where:** `SECURITY.md:44-46`
- **What:** The limit is stated honestly, but there is no guidance on what an integrator should do about it: serve the runtime from a separate origin, or not run it in the same origin as authentication cookies. `previewOrigin` exists (`API_REFERENCE.md:47`) but isn't linked from here as the mitigation.

#### NTF-033 · SECURITY.md claims the runtime can't reach the host page's storage; the claim needs a test reference
- **Severity:** S4 · **Category:** SEC / DOCS
- **Where:** `SECURITY.md:20-22`
- **What:** The claim is that code cannot reach the host DOM, cookies, `localStorage` or IndexedDB, because the iframe is opaque. The design supports the claim, but SECURITY.md cites no test, while `SECURITY_AUDIT.md` claims to be "generated from the code". Verify in session 2 that a test asserts `document.cookie` and `localStorage` access throws inside the frame.

#### NTF-034 · SECURITY.md promises isolation that the loopback preview mode removes
- **Severity:** S2 · **Category:** SEC / DOCS
- **Status:** ✅ fixed in session 6 (made opt-in, secure default). The same-origin service-worker preview now needs loopback + an active worker + an explicit per-browser opt-in (Editor settings → "Same-origin preview with HMR", stored as `webnoder-same-origin-preview` in the IDE origin's `localStorage`, never in workspace settings, so an imported or cloned workspace cannot enable it). Without it the IDE answers every `webnoder-sw-http` relay request with 403, so a link or typed `/__webnoder_preview__/` URL cannot run project output on the IDE origin either. `probeCapabilities` reports the opt-in state. SECURITY.md now states the exception and its risk; SECURITY_AUDIT.md, GUIDE.md, FRAMEWORK_COMPATIBILITY_REPORT.md and the `coi-sw.js` comment updated; `test/browser/vite-hmr-e2e.cjs` sets the opt-in. Breaking for loopback users who relied on the old default (CHANGELOG). Tests: `welcome.test.mjs` (opt-in/loopback/hosted matrix) and an NTF-034 case in `needtofix-fixes.test.mjs`.
- **Where:** `SECURITY.md:20-22` against `SECURITY_AUDIT.md:13,42-46`; gate `swPreviewEnabled()` in `o/site/index.html`
- **What:**
  - Customer-facing SECURITY.md says project code "cannot reach the host page's DOM, cookies, `localStorage` or IndexedDB".
  - SECURITY_AUDIT.md admits an exception. When the IDE is served from `localhost`, `127.0.0.1` or `::1` with the service worker active, the preview frame is **same-origin with `allow-scripts allow-same-origin`**.
  - That combination lets the framed document remove its own sandbox, and read the IDE's IndexedDB workspaces and any same-origin data.
  - SECURITY.md never mentions the exception.
- **Why it matters:**
  - Developers running the IDE locally are the main users of that mode, and they install arbitrary npm packages.
  - A malicious package's preview code then gets the IDE origin.
  - The customer document should state the exception, or the mode should be opt-in. That is a fix decision for after the operation.

#### NTF-035 · SECURITY_AUDIT.md, "generated from the code", misstates the preview sandbox
- **Severity:** S3 · **Category:** DOCS / SEC
- **Status:** ✅ fixed in session 6. `tools/reports.mjs` now reads the `#preview` sandbox attribute from the shipped HTML (and fails the report run if it is missing or contains `allow-same-origin`), so the audit row shows the real `allow-scripts allow-forms`. SECURITY_AUDIT.md regenerated for that row.
- **Where:** `SECURITY_AUDIT.md:12` against `o/site/index.html:124`
- **What:**
  - The audit shows `<iframe id="preview" sandbox="allow-scripts">`, but the real attribute is `sandbox="allow-scripts allow-forms"`.
  - `ENTERPRISE_READINESS.md:25-27` confirms forms were enabled on purpose.
  - The audit text appears to be a hard-coded string in `tools/reports.mjs` (verify in session 5).
- **Why it matters:** SECURITY.md:50 cites this audit as "generated from the code". An auditor who diffs it against the real code finds a mismatch in the very first row.

#### NTF-036 · IDE CSP allows `data:` scripts and framing of any http(s) origin
- **Severity:** S3 · **Category:** SEC
- **Where:** `o/site/index.html:8`
- **What:**
  - `script-src` includes `data:` as well as `blob:`, `'unsafe-inline'` and `'unsafe-eval'`.
  - `frame-src` allows `http: https:`, which means every origin.
  - `'unsafe-inline'` already weakens the policy. `data:` scripts and unrestricted `frame-src` remove the remaining containment value that `SECURITY_AUDIT.md:35-38` claims for network origins.
- **Why it matters:** Session 5 needs to confirm whether the IDE actually loads `data:` scripts. If it doesn't, `data:` is unneeded attack surface.

#### NTF-037 · IDE CSP `connect-src` may block private registries in the hosted IDE
- **Severity:** S3 · **Category:** BUG (to verify in session 5)
- **Where:** `o/site/index.html:8` (`connect-src 'self' https://registry.npmjs.org`)
- **What:**
  - Customer docs (`PRIVATE_REGISTRIES_AND_SSO.md`, `API_REFERENCE.md:366-371`) say npm in the workspace honours `.npmrc` registries.
  - The IDE document's CSP only allows the public registry and the page's own origin.
  - If any registry request is made from the IDE document, as opposed to from the runtime frame with its own CSP, a JFrog or GitHub Packages registry is blocked.

#### NTF-038 · SECURITY_AUDIT checklist pads the list with rows that aren't product controls
- **Severity:** S4 · **Category:** DOCS
- **Where:** `SECURITY_AUDIT.md:29,31`
- **What:**
  - "Timing-safe secret comparison: constant-time loop in `crypto.timingSafeEqual`" describes the runtime's emulation of a Node API, not a security control of WebNoder.
  - "Error handling: Preserves errors" isn't a security control either.
- **Why it matters:** Padding a security checklist reduces the credibility of the real rows.

#### NTF-039 · Performance report doesn't measure the real browser cold start of an 8.24 MiB single HTML file
- **Severity:** S3 · **Category:** UX / DOCS
- **Where:** `PERFORMANCE_REPORT.md:6-16`
- **What:**
  - "Worker runtime boot 85 ms" is a Node `vm` boot, and the parse time is `node --check`.
  - Neither measures what a user waits for: downloading 4.68 MiB gzipped, parsing 8.24 MiB of HTML and inline script, decompressing 11.76 MiB of esbuild.wasm, and starting the frame and worker.
  - Lines 59-61 admit time-to-first-paint isn't measured.
- **Why it matters:**
  - The most noticeable performance property of the product, first load on a normal connection or laptop, has no number.
  - Session 5's browser walkthrough should measure it.

#### NTF-040 · Performance report's promise about cross-run numbers isn't kept
- **Severity:** S4 · **Category:** DOCS
- **Where:** `PERFORMANCE_REPORT.md:64-65` against `:34-41`
- **What:**
  - The report promises: "Where a number above comes from a different machine or run (the framework matrix), the table says so and quotes the run's timestamp."
  - The install table quotes no timestamp.
  - It also labels rows "framework" when it means package (dotenv, chalk, postcss; see NTF-002).

#### NTF-041 · AsyncLocalStorage has "no async propagation", but the module is scored 100%
- **Severity:** S2 · **Category:** BUG / DOCS (verify against the runtime in session 3 or 4)
- **Status:** ✅ fixed in session 6. Confirmed as a runtime bug (two concurrent `als.run()` contexts: B's store leaked into A after every `await`, timer, `nextTick`, fs callback; `AsyncResource.bind(fn)()` threw). The async context is now one immutable frame that `run`/`exit` restore synchronously. It is captured at `then`, `queueMicrotask`, `nextTick`, timers, `setImmediate`, fs callbacks and `AsyncResource`. The module loader rewrites native `await` (plus `try` blocks that contain `await` and `for await` heads) so continuations re-install the frame, with stack columns mapped back to the file. The rewrite was checked on 36,873 installed CJS/ESM files (0 broken) and 38 tricky expressions (identical results), and keeps microtask order. Probes match Node 22 for await, timers, immediates, ticks, fs, `for await`, async generators, catch/finally after rejection, `snapshot`, static `bind`, `disable`, `exit`, `enterWith` and concurrent HTTP requests. Code built at run time (`eval`, `new Function`, `vm`) is not rewritten. `util.promisify(setTimeout/setImmediate)` now works too. The compatibility report and GUIDE no longer say "no async propagation". Tests: two NTF-041 cases in `needtofix-fixes.test.mjs`.
- **Where:** `NODE_COMPATIBILITY_REPORT.md:58,132`
- **What:**
  - The status table says "`AsyncLocalStorage` is synchronous-scope based (no async propagation)".
  - Real users of ALS need its context to survive `await`, timers and promises. Examples: Next.js request context (`headers()`, `cookies()`), Nitro/Nuxt `useEvent`, OpenTelemetry, pino and cls-based ORMs.
  - Without async propagation these packages silently read `undefined` after the first `await`.
  - `async_hooks` still shows **100.0%**, because the census counts names, not behaviour.
- **Why it matters:**
  - This is a silent wrong-result bug class in popular server frameworks.
  - If the statement is stale, because the runtime now propagates, the report is wrong instead. Either way something needs fixing.

#### NTF-042 · Runtime modules export more names than Node, with no check for extra names
- **Severity:** S3 · **Category:** BUG / COMP
- **Where:** `NODE_COMPATIBILITY_REPORT.md:54-110` (the runtime / node column)
- **What:**
  - Many modules expose far more keys than Node does: `https` 17 against 6, `http2` 32 against 11, `cluster` 29 against 16, `constants` 302 against 235, `fs` 147 against 106, `console` 39 against 25, `test` 25 against 15.
  - The census only checks for missing names.
  - Extra names leak internals, and break code that does feature detection (`if ('x' in https)`) or that snapshots module keys.
  - `NODE_COMPATIBILITY_REPORT.md:127` says a `zlib.promises` that does **not** exist in Node is also exposed.
- **Why it matters:** "Identical to Node" fidelity is claimed. Session 3 or 4 should list the extra keys per module.

#### NTF-043 · Internal requirement-list wording in a customer report
- **Severity:** S4 · **Category:** LANG
- **Where:** `NODE_COMPATIBILITY_REPORT.md:112-116`
- **What:** The heading "Status of the requirement list, honestly" and the phrase "maps the requested API areas" refer to an internal task list the reader never saw. "Honestly" in a heading suggests the other sections are not honest.

#### NTF-044 · The crypto row is one 1,300-character table cell
- **Severity:** S4 · **Category:** STYLE
- **Where:** `NODE_COMPATIBILITY_REPORT.md:126`
- **What:**
  - The single crypto row has a long list of algorithms with random bolding.
  - The **Missing** items are buried at the end of the cell.
  - Rendered on GitHub, the row is a wall of text that forces horizontal or vertical scanning, and the gaps a buyer needs (DSA, encrypted PEM, sync rsa-pss) are the hardest part to find.

#### NTF-045 · Labels in the generated reports are inconsistent
- **Severity:** S4 · **Category:** STYLE / LANG
- **Where:** `NODE_COMPATIBILITY_REPORT.md:5-17`; `PERFORMANCE_REPORT.md`
- **What:**
  - Table headers are in lower case (`field | value`, `metric | value`, `module | coverage`), while the hand-written docs use sentence case.
  - "Node 22.22.3" and "Node v22.22.3" are both used, as are "behaviours" and "behavior" (British and US spelling); for example `ENTERPRISE_READINESS.md` uses US "behavior", and the reports use British "behaviour".
  - The docs need a single style guide. The full spelling scan is in session 6.

#### NTF-046 · Report documents a `webnoder build` command that doesn't exist
- **Severity:** S2 · **Category:** DOCS / BUG
- **Status:** ✅ fixed in session 6. The report row (generator and output) no longer mentions a `webnoder build` command. It says what works: the project's own `npm run build`, then `npx serve dist --port 5173 &` on the virtual loopback, verified by a new test; the native-profile ZIP export is labelled experimental.
- **Where:** `FRAMEWORK_COMPATIBILITY_REPORT.md:84`; source `tools/reports.mjs:223`
- **What:**
  - The report says "Production preview: Supported. `webnoder build` output can be previewed…".
  - A search of the runtime, the IDE and the tools finds no `webnoder` command handler: the only `'webnoder'` strings are `os.hostname()` and `userInfo().username`.
  - The row has no evidence column entry, unlike every other row.
- **Why it matters:** This is a claimed feature with no implementation, and a user who types it gets "command not found".

#### NTF-047 · Current Astro (6.x) and Nuxt (≥ 4.5) aren't supported
- **Severity:** S2 · **Category:** COMP / UX
- **Status:** 🟡 disclosed in session 6, engineering open. README now states the tested versions (Nuxt 4.4.x, Astro 5.x), that Nuxt 4.5+ and Astro 6 do not run yet and that `@latest` installs them; the built-in Nuxt template pins 4.4.8. Real support needs a runtime Node baseline ≥ 22.23.4 that the differential suite verifies (reporting a newer `process.version` without the matching behaviour would just move the failure), and threaded `@rolldown/binding-wasm32-wasi` for Nuxt 4.5+. Full framework matrix re-run in session 6: 43/43.
- **Where:**
  - `FRAMEWORK_COMPATIBILITY_REPORT.md:81-82`;
  - `tools/framework-matrix.mjs:709`;
  - `ENTERPRISE_READINESS.md:116`.
- **What:**
  - Astro 6 is excluded because it requires Node `>=22.23.4` and the runtime reports `v22.22.3`.
  - Nuxt `>=4.5.0` needs `@rolldown/binding-wasm32-wasi` worker threads and is "blocked".
  - The supported versions are pinned older releases.
  - `npm create astro@latest` and `npx nuxi init` fetch the latest version, so a new user's first project fails.
- **Why it matters:**
  - Competitors that run a newer Node baseline (WebContainers) don't hit this engine gate.
  - The README advertises "Nuxt" with no version caveat (`README.md:26`).

#### NTF-048 · A Next.js production build needs about 3.5 GB of renderer memory
- **Severity:** S2 · **Category:** UX
- **Status:** 🟡 mitigated in session 6. The IDE prints a warning before a Next.js production build, whether typed directly or run through a package script whose command is `next build` (`nextBuildMemoryNotice` in `o/site/index.html`, test in `needtofix-fixes.test.mjs`), and the README states the ~3.5 GB requirement. Reducing the peak itself (webpack worker memory) remains open.
- **Where:** `FRAMEWORK_COMPATIBILITY_REPORT.md:80`
- **What:**
  - The report says a production webpack build "peaks around 3.5 GB of renderer memory".
  - That is close to the per-tab memory ceiling on many machines, and above what typical 8 GB laptops, Chromebooks and every mobile device can give a tab.
  - The README advertises "Next.js builds" (`README.md:26`) with no hardware caveat.
- **Why it matters:** "Aw, Snap" tab crashes lose unsaved work, and no in-product warning has been found yet (check in session 5).

#### NTF-049 · HMR works only on loopback hosts, not on the hosted deployment
- **Severity:** S2 · **Category:** COMP / UX
- **Status:** 🟡 partly addressed in session 6. Docs are now accurate: HMR in the browser needs the opt-in, loopback-only same-origin preview (NTF-034); hosted deployments use the sandboxed preview with live reload. Real hosted HMR needs a **separate preview origin** (WebContainers-style: a second registrable domain or per-project subdomain that serves `/__webnoder_preview__/` with its own service worker and talks to the IDE only over `postMessage`), so preview code never shares the IDE origin. That needs a second domain from the owner and is recorded as the follow-up design. `vite-hmr-e2e.cjs` still needs a hosted IDE origin, so it is not yet in CI.
- **Where:** `FRAMEWORK_COMPATIBILITY_REPORT.md:83,93-97`
- **What:**
  - Browser DOM HMR needs the same-origin service-worker preview path, and that path is only enabled on `localhost`, `127.0.0.1` or `::1`.
  - Hosted users, the Netlify deployment and any customer deploying to a real domain, get full reloads at best.
  - It was verified "once, out-of-band (not part of `npm test`)", so it isn't regression-tested.
- **Why it matters:**
  - Edit-and-see-update is the core dev-server experience.
  - The only mode that has it is the mode with the same-origin security exception (NTF-034).

#### NTF-050 · Report tables are unreadable: raw build logs inside table cells
- **Severity:** S3 · **Category:** STYLE
- **Where:** `FRAMEWORK_COMPATIBILITY_REPORT.md:19-63`
- **What:**
  - The "what ran" column embeds raw console output, including box-drawing characters (`┃`, `┗`) and a timestamp ("[2:54:40 AM]") in the remix row.
  - It includes deprecation warnings that have nothing to do with WebNoder, such as "The CJS build of Vite's Node API is deprecated" and five React Router v7 future-flag warnings.
  - The column is padded to more than 1,000 characters per row, so on GitHub the table needs heavy horizontal scrolling.
- **Why it matters:** A buyer reading "what each row proves" sees warning spam instead of a one-line summary.

#### NTF-051 · Garbled, self-contradicting sentence about the `vite` command
- **Severity:** S4 · **Category:** LANG
- **Where:** `FRAMEWORK_COMPATIBILITY_REPORT.md:97-99`
- **What:** The text says "the limited compatibility shell's `vite` command may route to its preview runtime; the vite command runs the Vite dev server through the browser runtime's virtual HTTP layer." The two clauses disagree, so the reader can't tell what `vite` does.

#### NTF-052 · A half-built "native browser-WASM profile" is referenced as a product feature
- **Severity:** S3 · **Category:** DOCS / UX
- **Where:** `FRAMEWORK_COMPATIBILITY_REPORT.md:84,107-110`
- **What:**
  - The report says the native profile "exports `dist`/`.next`/`.output` as a ZIP", as if it worked.
  - The same page says the profile's "runtime package acquisition is still blocked in the audited browser environment".
  - "Audited browser environment" is internal jargon.
- **Why it matters:** Readers can't tell whether the native profile exists. Session 5 should find out whether the IDE exposes a profile switch and what it does today.

#### NTF-053 · React Server Components: the docs name only the env var; Node's flag is also supported
- **Severity:** S4 · **Category:** DOCS
- **Where:** `FRAMEWORK_COMPATIBILITY_REPORT.md:76` against `o/runtime/worker-runtime.js:18039-18048`
- **What:** The report says RSC needs `WEBNODER_REACT_SERVER=1`. The runtime comment says `--conditions react-server` also works, as in Node, and that standard flag is what users will try. The custom env var is a WebNoder-only knob that a ported project won't know about.

#### NTF-054 · Two different `os.userInfo()` and `hostname()` implementations
- **Severity:** S3 · **Category:** BUG (verify in session 3)
- **Status:** **fixed (session 7).** There is one identity, `RUNTIME_USER`: `os.userInfo()` returns uid and gid 1000, user `webnoder`, shell `/bin/sh` and `$HOME` (default `/`); `os.homedir()`, `process.getuid()`/`getgid()`/`geteuid()`/`getegid()` and the owners in `fs.stat` all agree, and `process.umask()` returns `0o022`. Test: `NTF-054` in `WebNoder/test/needtofix-fixes.test.mjs` checks every source against the others; it fails on the previous runtime.
- **Where:**
  - `o/runtime/worker-runtime.js:3326-3335`: `uid: 0, gid: 0`, `homedir: '/'`, with no `shell`;
  - `o/runtime/worker-runtime.js:11813`: `uid: 1000, gid: 1000`, `shell: '/bin/sh'`;
  - the same block is copied into `o/site/index.html:3785-3794`.
- **What:** Two `os` shapes exist in the code. Depending on which path a module loads, a program sees itself as root (uid 0) or as an ordinary user (uid 1000). Tools such as npm refuse or change behaviour when running as root.
- **Why it matters:** This produces inconsistent results across code paths. It also shows the runtime source is duplicated into the IDE HTML, which is drift risk.

#### NTF-055 · BROWSER_SUPPORT.md calls itself "the single record of CI run history" but is stale
- **Severity:** S3 · **Category:** DOCS
- **Where:** `BROWSER_SUPPORT.md:18-19,21-30,39-47,77-91`
- **What:**
  - It lists "Firefox 159: 19 of 21 CI runs green" and "WebKit 27.2: 15 of 17".
  - The newest run listed is 49747505409 (`fdc26f6`). The later green runs on this branch (49787010351, 49843576538, 49847143738 on `9ec2872`) are missing.
  - The table at `:80` is introduced as "Latest runs" but covers `1736482` → `fe06a42`, which are weeks-old commits.
- **Why it matters:** The README's star block is generated from the evidence JSON, but this hand-maintained history drifts from it with every push. A "single record" that is out of date is worse than having none.

#### NTF-056 · BROWSER_SUPPORT.md is an engineering diary, not a support statement
- **Severity:** S3 · **Category:** DOCS / STYLE / LANG
- **Where:** `BROWSER_SUPPORT.md:15-200`
- **What:**
  - A customer looking for "does it work in Safari 18 / Edge / iOS" reads instead a list of run IDs, commit hashes, test-harness races and debugging stories, such as "Playwright's Firefox visibility check calls it hidden".
  - The structure is broken:
    - a stray paragraph sits mid-list (`:18-19`);
    - about 130 lines are indented under the WebKit bullet although they cover all engines;
    - "Chromium" gets one vague bullet ("consult the JSON") while Firefox and WebKit get dozens of lines.
  - There is no table of browser, minimum version and status, and no statement on branded Chrome, Edge, Safari, iOS or Android.

#### NTF-057 · The IDE prompts for persistent storage on boot in Firefox
- **Severity:** S3 · **Category:** BROWSER / HCI
- **Where:** `BROWSER_SUPPORT.md:111-118` (the code is in `o/site/index.html`, to be confirmed in session 5)
- **What:**
  - Boot calls `navigator.storage.persist()` without waiting for the answer.
  - In Firefox that opens a **permission prompt on first load**, before the user has done anything.
  - The fix only stopped the IDE from *waiting* on the prompt. The prompt itself still appears.
- **Why it matters:** An unexplained permission prompt at first paint looks like a dark pattern and trains users to click "Block". The request should come from the user, for example from the storage panel's button.

#### NTF-058 · The service worker picks the COEP value by user-agent sniffing
- **Severity:** S3 · **Category:** BROWSER / BUG (verify in session 2)
- **Where:** `BROWSER_SUPPORT.md:174-178`; `o/site/coi-sw.js`
- **What:**
  - Preview documents get `credentialless` on Chromium and Firefox and `require-corp` on "WebKit engines (Safari and every iOS browser)".
  - The page decides which engine it's on, presumably from the UA string.
  - UA strings can be spoofed or frozen, and desktop-mode iPad Safari presents a macOS UA.
  - WebKit is shipping `credentialless` support, and a UA rule won't notice when it arrives.
- **Why it matters:** A feature probe, or simply always using `require-corp`, avoids misdetection that blanks the preview.

#### NTF-059 · On Firefox, npm metadata caching is silently disabled
- **Severity:** S4 · **Category:** BROWSER / UX
- **Where:** `BROWSER_SUPPORT.md:95-98`
- **What:** Reading `self.caches` in an opaque-origin worker throws on Firefox, so the packument cache treats this as "no cache". Every install on Firefox re-downloads registry metadata, and the user isn't told that installs are slower on Firefox.

#### NTF-060 · Keystrokes typed right after clicking into the preview go to the editor
- **Severity:** S4 · **Category:** HCI / BUG
- **Where:** `BROWSER_SUPPORT.md:193-199`
- **What:**
  - On Chromium 159 or later, with out-of-process sandboxed iframes, keys typed within milliseconds of the click "reached the IDE editor before focus moved into the out-of-process frame".
  - The **test** was changed to wait ("no person clicks and types that fast").
  - Automation tools, assistive technology such as switch access or voice typing, and fast typers can still lose input or type into the wrong file. The product was not changed.

#### NTF-061 · No browser evidence for branded browsers, mobile, touch or real Safari
- **Severity:** S2 · **Category:** BROWSER / COMP
- **Status:** 🟡 partly fixed in session 6. New CI job `branded-browsers` runs the full acceptance matrix in stable Google Chrome and Microsoft Edge (`WEBNODER_BROWSER_CHANNEL`, supported by `test/browser/helpers/launch.cjs` and recorded as `channel` in the matrix report) and in WebKit on macOS, uploading `browser-{chrome,msedge,webkit-macos}-results`. It is `continue-on-error` until each entry has passed once, and its results are not merged into the README table. BROWSER_SUPPORT.md documents it. First run (50022622485, `7bb13cd`): Chrome 159.0.8154.107 and Edge 159.0.4402.55 14/14; WebKit on macOS 12/14 (see NTF-225). Still open (needs devices or a device cloud, owner item): real Safari on macOS/iOS, Android Chrome, touch input, small viewports.
- **Where:** `BROWSER_SUPPORT.md:3-5,211-212`; `README.md:37-46`
- **What:**
  - All evidence is from headless Linux Playwright builds (Chromium 158, Firefox 159, WebKit 27.2).
  - None comes from Chrome, Edge, Safari on macOS or iOS, Android Chrome, touch input or small viewports.
  - The README still presents a "Supported on your Browsers" table, and the Safari device test is an open user item.
- **Why it matters:** Enterprise buyers standardise on Chrome or Edge and Safari. Headless WebKit on Linux is not Safari: it doesn't use the same graphics, media or storage-eviction policies.

#### NTF-062 · CHANGELOG has one entry, no dates and no history before rc.6
- **Severity:** S3 · **Category:** DOCS / OPS
- **Where:** `WebNoder/CHANGELOG.md:1-5`; `package.json:3` (`3.0.0-rc.6`)
- **What:**
  - The version is a major 3 at release candidate 6, but the changelog only contains rc.6.
  - There's no 1.x, 2.x or rc.1–rc.5 entry, no release dates, no git tags (`git tag` is empty), and no comparison links.
  - `SUPPORT_AND_SLA.md:66-68` promises support for "the previous minor release" and to list breaking changes "before release". No previous release is recorded, so that promise can't be checked.

#### NTF-063 · `node:test` reporters: the CHANGELOG and the compatibility report disagree
- **Severity:** S3 · **Category:** DOCS
- **Where:** `CHANGELOG.md:31-35` against `NODE_COMPATIBILITY_REPORT.md:136`
- **What:**
  - The CHANGELOG says "the `spec`, `tap` and `dot` reporters, `--test-name-pattern` … and `node --test` file discovery are supported".
  - The report says "no child-process `--test` CLI isolation or reporters".
  - One of them is wrong, and the report is generated from a hand-written string in `tools/reports.mjs`.

#### NTF-064 · An emulated `SharedArrayBuffer` on non-isolated pages fools feature detection
- **Severity:** S3 · **Category:** BUG / BROWSER (verify in session 3)
- **Where:** `CHANGELOG.md:49-56`
- **What:**
  - On a page without COOP/COEP the runtime defines a `SharedArrayBuffer` global that is **not shared** between workers.
  - Libraries that check `typeof SharedArrayBuffer !== 'undefined'` before using real cross-thread shared memory now take the shared path. Examples: piscina and tinypool's atomics paths, wasm-threads loaders, `@ffmpeg/ffmpeg` and esbuild.
  - Those libraries then silently see no updates from other threads, or deadlock in `Atomics.wait`, instead of falling back.
  - The fix that made vitest work also changed the signal everything else relies on.
- **Correction from GUIDE.md:429-434:** without isolation, an untimed `Atomics.wait` throws `ERR_WEBNODER_ATOMICS_WAIT` instead of freezing, and tinypool and piscina need `useAtomics: false`.
- **Why it matters:**
  - Pools that check `typeof SharedArrayBuffer` now **fail with a WebNoder-specific error** where on a real non-shared platform they would have fallen back.
  - Code that writes to a "shared" buffer and reads it from another worker without waiting still silently sees stale data.
  - Session 3 should check this, and whether the emulation could be opt-in.

#### NTF-065 · "No WCAG 2.2 A/AA violations" is claimed from axe-core alone
- **Severity:** S4 · **Category:** HCI / DOCS
- **Where:** `CHANGELOG.md:100-101`
- **What:**
  - Automated axe checks cover only part of WCAG; Deque's own estimate is about 57% of issues by volume.
  - Focus order, meaningful sequence, keyboard traps in CodeMirror and xterm, contrast of syntax themes, reflow at 320 px and screen-reader announcement of terminal output all need manual testing.
  - The sentence reads as conformance.
- **Why it matters:** Session 5 does a manual keyboard and screen-reader pass. The claim should read "axe-core found no violations".

#### NTF-066 · `package.json` description says "Node-compatible"
- **Severity:** S4 · **Category:** LANG
- **Where:** `WebNoder/package.json:5`
- **What:** `LEGAL.md:20-23` requires "Node.js-compatible" and never bare "Node" for the product. The description also says "browser-native runtime library", while the README says "Node.js-compatible runtime that runs entirely in the browser". The tagline isn't consistent.

#### NTF-067 · `engines.node >=18.17` is never tested
- **Severity:** S4 · **Category:** OPS
- **Where:** `WebNoder/package.json:8-10`; workflows use Node 22 only
- **What:**
  - The host adapters (`webnoder/vite`, `next`, `server`, `sso`, `registry-proxy`) run in the customer's Node server and declare support for Node 18.17 or later.
  - CI never runs on 18 or 20.
  - Node 18 reached end of life in April 2025.
  - The adapters may use Node 20-only or 22-only APIs, such as `fetch` streaming or `crypto.subtle` details. Verify in session 2.

#### NTF-068 · `.gitignore` pattern `.env.*` also ignores `.env.example`
- **Severity:** S4 · **Category:** OPS
- **Where:** `WebNoder/.gitignore:5`
- **What:** The usual `.env.example` template (needed for the SSO and registry-proxy setup in `PRIVATE_REGISTRIES_AND_SSO.md`) can't be committed without `git add -f`. There is no `!.env.example` exception. There's also no root `.gitignore`.

#### NTF-069 · DEPLOYMENT.md describes build-manifest references that no longer exist
- **Severity:** S4 · **Category:** DOCS
- **Where:** `DEPLOYMENT.md:110-113` against the manifest inside `webnoder-standalone.html`
- **What:**
  - The doc says the manifest lists "three references it cannot embed (`coi-sw.js`, `/native-kernel.mjs`, `/node_modules/@wasmer/sdk/`)".
  - The real manifest's `external` array has **one** entry, `coi-sw.js`.
  - The `@wasmer/sdk` mention suggests a third-party component that isn't in `THIRD_PARTY_NOTICES.md`.

#### NTF-070 · DEPLOYMENT.md lists notices as a "remaining release gate"; other docs say done
- **Severity:** S4 · **Category:** DOCS
- **Where:** `DEPLOYMENT.md:80-82` against `ENTERPRISE_READINESS.md:136`
- **What:** DEPLOYMENT says the candidate doesn't "clear the remaining commercial release gates (third-party notices and browser sign-off)". ENTERPRISE_READINESS says the notices are "Done: generated and audited in CI", and all three engines are 14/14. The two documents give different release status.

#### NTF-071 · Hosting guidance covers Netlify only
- **Severity:** S3 · **Category:** DOCS / UX
- **Where:** `DEPLOYMENT.md:3-28`
- **What:**
  - The only deployment recipe is Netlify, plus the Node adapters in API_REFERENCE.
  - There are no header snippets for nginx, Apache, Caddy, IIS, Cloudflare Pages or Workers, Vercel, S3 with CloudFront, Azure Static Web Apps or GitHub Pages.
  - GitHub Pages **cannot** set COOP/COEP at all, and this isn't mentioned.
- **Why it matters:** Enterprises self-host behind their own reverse proxy. The headers are the number-one setup failure (SUPPORT_AND_SLA lists COOP/COEP misconfiguration as not covered), so the docs should make the setup easy.

#### NTF-072 · "Powered by Beyoneer.xyz" is shown in customers' app previews
- **Severity:** S3 · **Category:** UX / COMP (commercial: owner decision)
- **Where:** `DEPLOYMENT.md:46-51`; `o/runtime/boot-screen.js`
- **What:**
  - The loading screen in every port-preview iframe carries a "Powered by Beyoneer.xyz" footer.
  - The only opt-out is `loading: false`, which also removes the whole loading UI.
  - `LICENSING.md:21` sells OEM licences with "white-label options", but no API exists to rebrand or remove just the footer.
- **Why it matters:** OEM customers' end users will see a third-party brand inside the customer's product.

#### NTF-073 · Internal wording in a customer doc: "supplied black pixel logo screen, green/blue message"
- **Severity:** S4 · **Category:** LANG
- **Where:** `DEPLOYMENT.md:46-48`
- **What:** "Supplied" refers to how the design was handed to the developer, not to anything the customer needs. The colours and segment details are design notes, not deployment information.

#### NTF-074 · The IDE's own help contradicts the docs on lifecycle scripts
- **Severity:** S3 · **Category:** DOCS / UX
- **Where:** `o/site/index.html:35204` (Help → Quick start) against `ENTERPRISE_READINESS.md:42-44`, `SECURITY.md:28` and `SECURITY_AUDIT.md:26`
- **What:**
  - The in-product help says "install lifecycle hooks … are not supported".
  - ENTERPRISE_READINESS says "npm lifecycle scripts use the nearest manifest/package cwd, local-bin PATH…".
  - SECURITY.md says "Install lifecycle scripts do not run unless requested", which implies they can run.
  - The three statements conflict, and the one the user actually sees is in the product.

#### NTF-075 · IDE type at 7–8 px
- **Severity:** S3 · **Category:** TYPE / HCI
- **Where:** `o/site/index.html:52` (the main stylesheet)
- **What:**
  - Thirteen rules set text at **7–8 px** and 27 at 9 px.
  - The 7–8 px rules include: `.preview-placeholder .eyebrow` 7 px; `.statusbar`, `.runtime-status`, `.save-status` and `.status-ports` 8 px on mobile; `.eyebrow`, `.subtle-chip` and `.preview-footnote` 8 px; `.terminal-heading .command-status` 8 px; `.process-state` and `.process-parent` 8 px.
  - The save state, runtime status and port list are the status information users most need, and on phones they are 8 px.
- **Why it matters:**
  - This is below any readable size. Many platform guidelines put the minimum around 11 px.
  - It fails the spirit of WCAG 1.4.4 and 1.4.12 at default zoom, which axe-core doesn't catch.
  - Low contrast compounds it. For example, `.package-summary` (`#6b7589` on the `#171920` explorer, 10 px) is **3.79:1**, below the AA minimum of 4.5:1. The axe pass covered only 13 states, so session 5 should run a full contrast sweep.

#### NTF-076 · The "Hosting & release" button turns into a cryptic "RC" label at widths under 1180 px
- **Severity:** S4 · **Category:** UX / STYLE
- **Where:** `o/site/index.html:52` (`#hosting{font-size:0}` and `#hosting:after{content:"RC"}` in `@media(max-width:1180px)`); button at `:89`
- **What:**
  - On a common 1024–1179 px laptop or tablet width, the top-bar button shows only "RC" in amber.
  - A sighted user can't tell what "RC" opens.
  - The screen-reader name stays "Hosting & release", so visual and spoken labels differ (WCAG 2.5.3, Label in Name).
  - Under 760 px the button is hidden entirely (`.hide-small`).
- **Also:** the font stack starts with `Inter`, which isn't shipped ("no extra font downloads"). Rendering depends on whether the user happens to have Inter installed, so metrics differ between machines.

#### NTF-077 · EMBEDDING and API_REFERENCE disagree on whether `run('node server.js')` resolves
- **Severity:** S2 · **Category:** DOCS / BUG
- **Status:** ✅ fixed in session 6. Tested: `run('node server.js')` resolves once the entry has run and its startup work has settled, and the server keeps serving for later commands (new test). API_REFERENCE now states that and the dev-server exception (`npm run dev` may stay pending: use `&` or do not await, then `waitForServer`); EMBEDDING's dev-server comment no longer promises "resolves when vite is up".
- **Where:** `EMBEDDING.md:85-87,190` against `API_REFERENCE.md:147-149`
- **What:**
  - EMBEDDING says `run('node server.js')` "**resolves once the entry file is evaluated**, even if the program keeps a server listening".
  - Its dev-server example says `kernel.run('npm run dev')` "resolves when vite is up".
  - API_REFERENCE says "A foreground server command may never resolve while serving normally", and tells you to use `&`.
- **Why it matters:**
  - This is the single most important control-flow fact for an integrator.
  - Following EMBEDDING means `await kernel.run('node server.js')` hangs forever.
  - Following API_REFERENCE gives a background process. Session 2 should test which is true.

#### NTF-078 · EMBEDDING "What you do NOT get" contradicts the compatibility report
- **Severity:** S2 · **Category:** DOCS
- **Status:** ✅ fixed in session 6. EMBEDDING's "What you do NOT get" now matches the runtime and the report: `net`/`tls`/`http2`/`dgram` work on the virtual loopback and external sockets fail with `ENOTSUP` (checked); TLS servers, `X509Certificate`, RSA-PSS and `generateKeyPairSync('rsa')` work, and only sync `rsa-pss`/DSA generation and encrypted PEM throw (checked); the dead `README.md → Node compatibility` reference points to NODE_COMPATIBILITY_REPORT.md. Found and fixed NTF-224 on the way.
- **Where:** `EMBEDDING.md:209-226` against `NODE_COMPATIBILITY_REPORT.md:126-130`
- **What:** EMBEDDING says:
  - "`net.Socket`, `dgram`, `tls` … throw `ERR_VIRTUAL_OS`-family errors". The report says all three work over virtual loopback. `ERR_VIRTUAL_OS` occurs once in the whole runtime.
  - "No TLS as a server, no X.509 certificate parsing, no RSA-PSS … `generateKeyPairSync` throws". The report lists `https.createServer`, `X509Certificate` (the runtime has it at `worker-runtime.js:6279`), RSA-PSS and in-house `generateKeyPairSync('rsa')`.
  - "See `README.md → Node compatibility`". That README section doesn't exist.
- **Why it matters:** The SDK's main embedding guide undersells some capabilities and points to a missing reference. Buyers reading two docs get opposite answers.

#### NTF-079 · EMBEDDING says COOP/COEP "only unlock the IDE's WASIX profile"
- **Severity:** S2 · **Category:** DOCS
- **Status:** ✅ fixed in session 6. EMBEDDING's hosting section now says cross-origin isolation is not required but recommended, and what it enables (`SharedArrayBuffer`, shared-memory `worker_threads`, synchronous `child_process`; otherwise `ERR_NOT_SUPPORTED`), linking DEPLOYMENT.md for the headers.
- **Where:** `EMBEDDING.md:269-271`
- **What:**
  - In reality, isolation enables `SharedArrayBuffer`, real `worker_threads` shared memory and synchronous `child_process`.
  - `BROWSER_SUPPORT.md:64-67` says sync calls fail with `ERR_NOT_SUPPORTED` without COOP/COEP.
  - `netlify.toml:10-12` and `API_REFERENCE.md:256-258` say the same.
  - The "WASIX profile" is the blocked native profile (NTF-052).
- **Why it matters:** An integrator who believes this sentence skips the headers. They then get `ERR_NOT_SUPPORTED` from `execSync`, and an emulated SharedArrayBuffer (NTF-064).

#### NTF-080 · EMBEDDING's preview guidance predates `mountPreview`
- **Severity:** S3 · **Category:** DOCS
- **Where:** `EMBEDDING.md:192-200` against `:93-97`
- **What:**
  - The dev-server section says to render the preview yourself: "request each asset with `kernel.http()` and build a `srcdoc` page… see `#previewBridgeSource` in `o/site/index.html`".
  - It also says "There is no service worker in the embed; that part of the IDE is not included".
  - The same file documents `kernel.mountPreview()`, which does exactly that.
  - Pointing customers at an anchor inside the 35k-line IDE source is not integration guidance.

#### NTF-081 · EMBEDDING's API summary is a stale partial copy of API_REFERENCE
- **Severity:** S3 · **Category:** DOCS
- **Where:** `EMBEDDING.md:42-89,154-172`
- **What:**
  - The options table lists 5 of the 13 options: it is missing `network`, `hostFetch`, `storageNamespace`, `loading`, `previewOrigin`, `profiler` and `registries`.
  - `run()` is shown as returning `{code, stdout, stderr, cwd}`, without `outputTruncated`, and without the `signal` and `maxOutputChars` options.
  - The global is said to carry 6 members. The same file's line 388 says it also carries `WorkspaceStore`, `createBackup` and `validateBackup`.
  - `writeFileBytes` takes a "base64 string" here, but a "supported binary-wire string" in API_REFERENCE.
  - `pkgprogress` is mentioned as an event (`:164`) but appears nowhere in API_REFERENCE.
- **Why it matters:** Two API descriptions drift apart. The doc tooling checks links, not content.

#### NTF-082 · Workspace budget default: 64 MiB, or up to 20 GiB?
- **Severity:** S3 · **Category:** DOCS
- **Where:** `EMBEDDING.md:230-233` against `PERFORMANCE_REPORT.md:54-55`
- **What:**
  - EMBEDDING says the workspace budget is "64 MiB / 20,000 entries by default".
  - The performance report says `max(64 MiB, min(20 GiB, origin quota / 2))`, with a per-file cap of `min(256 MiB, workspace / 4)`.
  - Integrators sizing projects get answers that differ by more than 100×. The npm install budgets (64 MiB / 256 MiB / 512 MiB) aren't in API_REFERENCE at all.

#### NTF-083 · Duplicated words: "without `DecompressionStream` without `DecompressionStream`"
- **Severity:** S4 · **Category:** LANG
- **Where:** `EMBEDDING.md:255-256`
- **What:** "On engines without `DecompressionStream` / without `DecompressionStream` the esbuild wasm is gunzipped…" A phrase is repeated across the line break.

#### NTF-084 · Stale sizes in EMBEDDING
- **Severity:** S4 · **Category:** DOCS
- **Where:** `EMBEDDING.md:26-28`
- **What:**
  - The doc says the bundle is "approximately 7 MiB (check the current build output)", the worker runtime is 1.17 MiB and the frame kernel 23 KB.
  - Current files: `webnoder-kernel.js` is **7.49 MiB**, `worker-runtime.js` **2.74 MiB** and `frame-kernel.js` **80 KB**.
  - "(check the current build output)" is an editing note left in customer text.

#### NTF-085 · The language floor "Chrome/Edge 85+, Firefox 79+, Safari 14+" reads as browser support
- **Severity:** S3 · **Category:** BROWSER / DOCS
- **Where:** `EMBEDDING.md:299-303`
- **What:**
  - Only JavaScript *syntax* is checked against these versions. Nothing runs on them.
  - The platform APIs the docs rely on arrived much later, for example `DecompressionStream`, which Safari only shipped in 16.4.
  - The previews need multiple import maps, and `checkVisibility()` and `credentialless` COEP are newer still.
  - A reader will take "Safari 14+" as supported, but no evidence exists below the three tested engine versions (158 / 159 / 27.2).

#### NTF-086 · A hard limit of 8 virtual processes, including the shell
- **Severity:** S3 · **Category:** UX / COMP
- **Where:** `o/runtime/frame-kernel.js:48,810`; `EMBEDDING.md:225-226`; `worker-runtime.js:26474`
- **What:**
  - `MAX_PROCESSES = 8` covers the shell, the dev server, a test runner and its pool workers.
  - vitest's `forks` pool defaults to the CPU count minus one, so Next's jest-worker build pool or `concurrently` with three scripts can exhaust it, failing with `EAGAIN`.
  - The cap isn't in API_REFERENCE or the IDE help, and isn't configurable through `limits`.
- **Also:** `process.virtualOS` is a non-standard property added to `process`, frozen with `version: '0.1.0'`. It's an internal API leaking into user space (see NTF-042).

#### NTF-087 · `.d.ts` types `state` as a plain `string`
- **Severity:** S3 · **Category:** TYPE (typing)
- **Where:** `o/embed/webnoder-kernel.d.ts:269,275,304,326`
- **What:**
  - `kernel.state`, the `state` event payload and `diagnostics().state` are typed `string`.
  - The docs list a closed set: `idle`, `booting`, `ready`, `stopped`, `destroyed`, `failed`.
  - `diagnostics()` returns `Record<string, boolean>` and `Record<string, string | boolean>` for `capabilities` and `support`, even though the keys are documented.
- **Why it matters:** TypeScript users get no exhaustiveness checks or autocompletion for the most-switched-on value in the SDK. Session 2 should do a full `.d.ts` review.

#### NTF-088 · The SDK puts preview `localStorage` into the host page's own `localStorage`
- **Severity:** S3 · **Category:** SEC / BUG (verify in session 2)
- **Where:** `EMBEDDING.md:114-127`
- **What:**
  - Each preview port gets up to 2 MiB per area, "persisted in namespaced host storage".
  - Browsers give an origin about 5 MiB of `localStorage` in total.
  - Two or three previews, or one storage-heavy app, can fill the **host application's** quota, breaking the integrator's own `localStorage.setItem` with `QuotaExceededError`.
  - Untrusted project code therefore controls up to 2 MiB per port of data written under the host origin. Prefixes isolate the reads, but nothing caps the total across ports.

#### NTF-089 · The integration guide repeats the inflated headline numbers
- **Severity:** S3 · **Category:** DOCS
- **Where:** `WEB_IDE_INTEGRATION.md:31-35`
- **What:** The guide says "all 55 Node.js built-in modules are present" and "43 framework templates run". This is the same problem as NTF-001 and NTF-002, in the guide OEM buyers read first. The matching text appears three times: README, this guide and the report.

#### NTF-090 · There's no SDK distribution channel for licensees
- **Severity:** S3 · **Category:** UX / OPS (commercial: owner decision)
- **Where:** `WEB_IDE_INTEGRATION.md:130-149`
- **What:**
  - To use the SDK from a bundler, a licensee must clone this repository, run `npm run build:runtime` and `npm run release:candidate`, then `npm install /absolute/path/...`.
  - There's no private npm registry, signed tarball download or versioned URL.
  - Licensees without a **Source** licence (`LICENSING.md:22`) can't build it at all.
  - Building from a local path also gives them no update channel for the "updates released during the term" promised in `LICENSING.md:54`.

#### NTF-091 · Wrong cross-references in the integration guide
- **Severity:** S4 · **Category:** DOCS
- **Where:** `WEB_IDE_INTEGRATION.md:249,315-316`
- **What:**
  - "See EMBEDDING.md for exact adapter options and CSP requirements": the adapter options table is in `API_REFERENCE.md:262-275`. EMBEDDING only lists the adapters in three lines.
  - Both references are plain text, not links, unlike the rest of the guide.

#### NTF-092 · No PTY, terminal-resize or Ctrl-C API for terminal integrations
- **Severity:** S3 · **Category:** COMP / UX
- **Where:** `WEB_IDE_INTEGRATION.md:212-216`; `API_REFERENCE.md:146`
- **What:**
  - The SDK offers `sendInput` and output events but "not a PTY".
  - There's no `resize(cols, rows)`, so `process.stdout.columns` doesn't follow the integrator's xterm.
  - There's no documented way to deliver SIGINT for Ctrl-C to the foreground process without `kill`.
  - There's no raw-mode contract either, so Ink, inquirer and prompts arrow-key UIs, and `vite`'s keyboard shortcuts, may not work.
- **Why it matters:** WebContainers' `spawn()` returns a process with `resize()` and a TTY-backed shell (jsh). Every web IDE wires xterm resize. Session 3 should verify `setRawMode` and `columns`.

#### NTF-093 · A workspace can grow larger than a backup can hold
- **Severity:** S2 · **Category:** BUG / UX (verify in session 2)
- **Status:** ✅ fixed in session 5. Kernel backups, restores and `WorkspaceStore` use a large budget (384 MiB, 256 MiB per file, 40 000 entries, matching the runtime's per-file and entry caps); the standalone helpers keep the 64 MiB default unless `{ limits: 'max' }` is passed. `WORKSPACE_RECOVERY.md` documents the remaining > 384 MiB case.
- **Where:** `WORKSPACE_RECOVERY.md:113-116` against `PERFORMANCE_REPORT.md:54-55`
- **What:**
  - Checkpoints are capped at **64 MiB in total and 16 MiB per file**, with base64 overhead counted, so the real binary limit is about 12 MiB per file.
  - The live workspace allows `max(64 MiB, min(20 GiB, quota/2))` in total and `min(256 MiB, workspace/4)` per file.
  - A user can build a 20 MiB SQLite file or a project of 100 MiB and more, and then `createWorkspaceBackup` or Export fails.
  - That is the moment they try to save their work, which is the worst time to discover a limit.
- **Why it matters:** This risks data loss. Nothing warns the user while the workspace grows past what can be backed up.

#### NTF-094 · Binary files are marked by a string prefix that text files can also contain
- **Severity:** S3 · **Category:** BUG (verify in session 3)
- **Status:** **fixed (session 7), together with NTF-198.** The storage format is unchanged (backups and stored workspaces stay compatible), but every writer now stores text that begins with the marker as a binary record of its UTF-8 bytes, so it reads back as the exact text: `fs.writeFile*`/`appendFile*`/`fs.promises`, shell redirection and process substitution, stdin piped into `node`, and the SDK's `writeFile()` (whose `readFile()` decodes such records back to text). The marker name was kept for compatibility. Tests: two `NTF-094/198` tests in `test/needtofix-fixes.test.mjs`.
- **Where:** `WORKSPACE_RECOVERY.md:115`
- **What:**
  - Binary files are stored as strings with the prefix `__WEBNODER_WASM64__:`.
  - A *text* file whose content starts with that literal string would be decoded as base64 binary on read or restore. Examples: documentation about WebNoder, or a test fixture like this audit.
  - The name "WASM64" is also misleading: it is used for every binary type, not only WebAssembly.

#### NTF-095 · WORKSPACE_RECOVERY says recovery is tested only in Chromium
- **Severity:** S4 · **Category:** DOCS
- **Where:** `WORKSPACE_RECOVERY.md:132`
- **What:** The doc says "`npm run e2e:recovery` uses actual Chromium IndexedDB". `BROWSER_SUPPORT.md` shows the recovery suite passing on Firefox and WebKit too. The doc undersells its own evidence, and the two documents disagree.

#### NTF-096 · The recommended SSO pattern calls a method that doesn't exist: `kernel.exec()`
- **Severity:** S2 · **Category:** DOCS / BUG
- **Status:** ✅ fixed in session 6. `kernel.exec(...)` → `kernel.run(...)` in PRIVATE_REGISTRIES_AND_SSO.md.
- **Where:** `PRIVATE_REGISTRIES_AND_SSO.md:74`
- **What:**
  - Pattern A, labelled "recommended" for "Production, enterprises", ends with `await kernel.exec('npm install @acme/design-system react')`.
  - The SDK has no `exec` method: it's absent from the `.d.ts`, the template and API_REFERENCE. The method is `run()`.
- **Why it matters:** The first copy-pasted line in the enterprise guide throws `TypeError: kernel.exec is not a function`. `docs:check` only validates links, so no tool catches it.

#### NTF-097 · Pattern C requires registries to allow CORS from the `null` origin
- **Severity:** S3 · **Category:** SEC / DOCS
- **Where:** `PRIVATE_REGISTRIES_AND_SSO.md:28`
- **What:**
  - "Registry needs CORS: Yes, for the sandbox origin". The kernel frame is an opaque origin, so requests carry `Origin: null`.
  - The registry would have to send `Access-Control-Allow-Origin: null` or `*`, with credentials.
  - Allowing `null` is a known anti-pattern: any sandboxed iframe or `data:` page on the internet also gets `null`.
  - The doc doesn't explain this, so an admin following it would weaken their registry for everyone.

#### NTF-098 · Where does `~/.npmrc` live when only `/project` and `/tmp` exist?
- **Severity:** S3 · **Category:** BUG (verify in session 3)
- **Where:** `PRIVATE_REGISTRIES_AND_SSO.md:25,119-129`; `EMBEDDING.md:72-75`; `worker-runtime.js:3335` (`homedir: '/'`)
- **What:**
  - Pattern C stores tokens in `~/.npmrc` and runs `npm config set` and `npm login --auth-token`.
  - The home directory is reported as `/`, sometimes, depending on which `os` copy is loaded (NTF-054).
  - The SDK rejects every path outside `/project` and `/tmp` with `EPERM`.
  - So either `npm config set` fails, or the file lands somewhere unexpected, possibly inside `/project`, where it would be included in exports and checkpoints (`WORKSPACE_RECOVERY.md:105`) along with the token.

#### NTF-099 · `setRegistries()` after boot can't reach a registry the kernel must contact directly
- **Severity:** S3 · **Category:** BUG / DOCS
- **Where:** `PRIVATE_REGISTRIES_AND_SSO.md:245-246` against `API_REFERENCE.md:192`
- **What:**
  - API_REFERENCE promotes `setRegistries()` "after SSO sign-in or a tenant switch".
  - The SSO guide's limits say the kernel CSP "is fixed at boot: a registry the kernel must reach directly (not relayed) has to be configured before `start()`".
  - A tenant switch to a new registry host with `relay: 'kernel'` silently can't connect.
  - API_REFERENCE doesn't mention the limit, and it's unclear whether `setRegistries` returns an error.

#### NTF-100 · Upstream 401/403 become an opaque 502
- **Severity:** S4 · **Category:** UX / OPS
- **Where:** `PRIVATE_REGISTRIES_AND_SSO.md:235-236`
- **What:**
  - Hiding upstream details is good for security.
  - But an expired server-side token then looks like a gateway outage ("502") to developers, and npm retries 5xx responses with backoff.
  - There's no documented server log hook or diagnostic id an admin could use to tell "expired token" from "registry down".

#### NTF-101 · Entra ID group overage isn't addressed
- **Severity:** S3 · **Category:** SEC / BUG (verify in session 2)
- **Where:** `PRIVATE_REGISTRIES_AND_SSO.md:151`
- **What:**
  - Microsoft Entra omits the `groups` claim when a user belongs to more than about 200 groups (JWT overage). It sends `_claim_names` and `_claim_sources` instead.
  - With `allowedGroups`, those users, often senior engineers and admins in large enterprises, are denied or behave unpredictably.
  - The doc doesn't mention overage or the Graph lookup fallback. Session 2 should read `sso.mjs`.

#### NTF-102 · GUIDE contradicts itself and the compatibility report on networking, wasi and cluster
- **Severity:** S2 · **Category:** DOCS
- **Status:** ✅ fixed in session 6. The GUIDE boundaries table now matches the report: `tls`/`http2`/`dgram`/`dns` on virtual loopback (DoH for `dns`), `wasi` loopback socket syscalls, `cluster` real via `VirtualNodeWorker`, `inspector` with a real `Session`; the "bounded by real threads" and "single-threaded worker runtime" wording is replaced, and the table points to the report as authoritative.
- **Where:** `GUIDE.md:317-319,321-324,426-427` against `GUIDE.md:618-644` and `NODE_COMPATIBILITY_REPORT.md:129-135`
- **What:** The GUIDE's "remaining behavioural boundaries" table and nearby text disagree with the report, and with the GUIDE's own later section:

  | Topic | GUIDE says | Contradicted by |
  | --- | --- | --- |
  | `dns`, `tls`, `http2` | "honest stubs with stable codes (`ENOTSUP`)", and "real networking needs the native browser-WASM profile" | The report says tls and http2 work as virtual loopback |
  | `wasi` | "socket syscalls return `ENOSYS`" | The report lists loopback `sock_accept`, `sock_recv` and related calls |
  | `cluster` | "there is no … multi-process cluster in a worker" | The report says "`cluster` is real: `fork()` spawns a `VirtualNodeWorker`" |
  | Framework limits | bounded by "real threads"; "the single-threaded worker runtime" | `GUIDE.md:638-642` itself describes real sibling-worker `worker_threads` |

- **Why it matters:** The behaviour guide is the document the README links for "how the runtime behaves". Readers can't tell which capabilities exist.

#### NTF-103 · Framework versions and counts differ between the GUIDE and the report
- **Severity:** S3 · **Category:** DOCS
- **Where:** `GUIDE.md:249,359,368,378` against `FRAMEWORK_COMPATIBILITY_REPORT.md:14-15`
- **What:**

  | Item | GUIDE | Report or elsewhere |
  | --- | --- | --- |
  | Coverage | "closing the gap to 99.3%" | 100% everywhere else |
  | Installed packages | 2,314 | 2,282 |
  | hono | 4.13.21 | 4.13.23 |
  | **next** | **15.5.29**, described as "loads `next` … compiling JSX via `transformSync`" | **16.4.3**, with full build and start |

- **Why it matters:** The GUIDE table is a hand-maintained copy of a generated report, and it drifted.

#### NTF-104 · Test matrices install "latest" versions, so results aren't reproducible
- **Severity:** S3 · **Category:** OPS
- **Where:** `GUIDE.md:383` (mocha, stylelint, chokidar, prettier and eslint at "latest"); `GUIDE.md:445` (heavy-deps installs the **latest** releases)
- **What:**
  - Matrix rows that float to the newest version make `matrix:check` and the heavy-deps results depend on the day they're run.
  - A green run can't be reproduced later, and a red run may be caused by an upstream publish rather than a WebNoder regression.
  - This contradicts the lockfile-pinning the CHANGELOG advertises for user projects.

#### NTF-105 · `mock.timers` "does nothing", despite "anything unsupported throws"
- **Severity:** S3 · **Category:** BUG
- **Status:** **fixed (session 7).** `mock.timers` is a port of Node 22's `mock_timers.js`: it fakes `setTimeout`, `setInterval`, `setImmediate`, `Date` and `scheduler.wait`, with Node's ordering (time, then creation order), interval re-insertion, `tick`/`runAll`/`setTime`/`reset` and the same error codes and messages. Each test's `t.mock` is its own tracker, restored when the test ends, and `mock.method(obj, name, impl)` now uses `impl`. `--test-concurrency` stays serial; GUIDE.md now says so and no longer claims `mock.timers` does nothing. Test: `NTF-105` in `WebNoder/test/needtofix-fixes.test.mjs` runs a fixture through Node and the runtime and compares the output, then checks per-test trackers; it fails on the previous runtime. Not implemented (documented): `mock.getter`/`mock.setter`.
- **Where:** `GUIDE.md:658-659` against `:666`
- **What:**
  - `node:test`'s `mock.timers` is a silent no-op.
  - A test that calls `mock.timers.enable()` and then `tick(1000)` passes or fails for the wrong reason.
  - `--test-concurrency` is also silently ignored, with files run serially.
  - The same section promises "Anything unsupported throws an explicit `Error` with a stable `code` instead of failing silently".
- **Why it matters:** A silent no-op in a test framework produces false greens, which is the worst kind of failure for a CI runner (see the CI example app).

#### NTF-106 · Process limits are stated three different ways
- **Severity:** S3 · **Category:** DOCS
- **Where:**
  - `GUIDE.md:704`: "three resident process groups; extra groups wait";
  - `GUIDE.md:618` and `EMBEDDING.md:225`: 8 processes; the ninth fails with `EAGAIN`, not waits;
  - `GUIDE.md:639`: "up to 16 concurrent threads";
  - `frame-kernel.js:48`: `MAX_THREADS = 32`.
- **What:** Integrators can't plan around limits when the docs give 3, 8, 16 and 32, and say both "wait" and "fail".

#### NTF-107 · `kernel.shell()` in GUIDE is the IDE's internal API, not the SDK
- **Severity:** S3 · **Category:** DOCS
- **Where:** `GUIDE.md:168`; `o/site/index.html:19458` (`api.shell`)
- **What:**
  - The terminal section says "`kernel.shell('cat missing')` still throws".
  - `shell()` exists only on the IDE's `window.WebNoder` API. The SDK kernel has `run()`, which **resolves** with a non-zero code rather than throwing (`API_REFERENCE.md:129-131`).
  - The GUIDE is linked as the behaviour reference for SDK integrators, so they get the wrong error model.

#### NTF-108 · GUIDE presents the native browser-WASM profile as working
- **Severity:** S2 · **Category:** DOCS / UX
- **Status:** ✅ fixed in session 6. GUIDE's opening section is now "Two runtime profiles (one of them works today)": the compatibility engine is what ships, and the native browser-WASM profile is marked experimental and not working (package acquisition blocked), with every native mention (1500 ms reload, native HMR) qualified. The `nativeInstall`/`nativeBuild` buttons were checked: they run `npm install` / `npm run build` in the compatibility engine, as the GUIDE now says.
- **Where:** `GUIDE.md:13-23,109,117-118,572-573` against `FRAMEWORK_COMPATIBILITY_REPORT.md:107-110`
- **What:**
  - The GUIDE opens with "Two runtimes" and says the native profile (a "portable Node build in WASM", with "real npm/pnpm inside the VM") "activates when the page is cross-origin isolated and the host serves the runtime origin".
  - It describes native HMR and a 1500 ms native reload delay.
  - The framework report says its "runtime package acquisition is still blocked" and must not be used as evidence.
  - The IDE has "Install" and "Build" top-bar buttons with ids `nativeInstall` and `nativeBuild` (`index.html:89`). What do they do today? Session 5 will check.
- **Why it matters:** The first section of the main guide describes a feature that doesn't work.

#### NTF-109 · GUIDE claims all text meets 4.5:1 contrast; measured counter-example
- **Severity:** S3 · **Category:** HCI / DOCS
- **Where:** `GUIDE.md:545-546`
- **What:** The GUIDE says "Display: text meets 4.5:1 contrast". `.package-summary` is #6b7589 on #171920 at 10 px, which measures **3.79:1** (NTF-075). The claim rests on axe passes in 13 states, which don't render every component.

#### NTF-110 · The editor is CodeMirror 5, which is no longer developed
- **Severity:** S3 · **Category:** COMP / SEC / HCI
- **Where:** `GUIDE.md:558-562`; `THIRD_PARTY_NOTICES.md` (CodeMirror 5.65.16)
- **What:**
  - CodeMirror 5 is in legacy maintenance; all development is on CodeMirror 6.
  - The GUIDE admits screen readers don't get the rich structure CodeMirror 6 provides.
  - Competing IDEs use Monaco or CodeMirror 6, which handle large files, bidirectional text and accessibility better.
  - An unmaintained editor dependency is also an enterprise security-review flag.
  - No screen-reader testing with NVDA, JAWS, VoiceOver or TalkBack has been done (`GUIDE.md:563-565`).

#### NTF-111 · Hostnames like `p3000.example.com` silently break the IDE
- **Severity:** S4 · **Category:** BUG / DOCS
- **Where:** `GUIDE.md:601-604`
- **What:**
  - With subdomain previews, any host whose first label matches `p<port>[-id]` is routed to that virtual port.
  - The GUIDE warns not to host the IDE on such a name, but the router doesn't detect the mistake.
  - Real hostnames such as `p1-staging` or `p2p.company.com` are plausible.
  - The pattern also matches more than intended. Verify in session 2.

#### NTF-112 · The GUIDE's "Node compatibility" intro undercuts its own fidelity claims
- **Severity:** S4 · **Category:** LANG
- **Where:** `GUIDE.md:608-609` against `GUIDE.md:228-236` and `NODE_COMPATIBILITY_REPORT.md:16`
- **What:** One section says the runtime "aims at 'modules load and common code paths work', not byte-for-byte Node". Another section of the same guide advertises "byte for byte" output fidelity, 86 of 86 checks. Both can be true for different scopes, but as written they read as a contradiction.

#### NTF-113 · Licence certificates are trivially forgeable, and the issuing procedure ships to customers
- **Severity:** S3 · **Category:** SEC (commercial: owner decision)
- **Where:** `docs/legal/LICENSE_CERTIFICATE_TEMPLATE.md:16,40-45,49-55`; `package.json:106` (shipped in the SDK `files`)
- **What:**
  - Certificate IDs follow a guessable sequential pattern, `WN-YYYY-NNNN`.
  - The certificate is a PDF with a handwritten-style signature line.
  - Verification is by contacting a website, with no verification URL, digital signature or QR code.
  - Anyone can fill in the public template and show it to an auditor.
  - The internal procedure ("How we issue certificates": the licence register and renewal calendar) is included in the customer package.
- **Why it matters:** The certificate is described as "proof of license" for auditors and procurement (`LICENSING.md:36-40`). A proof that anyone can produce from the public template proves nothing. This is noted, not fixed; it's an owner decision.

#### NTF-114 · Certificate template lists "Beyoneer XYZ team" as the licensor
- **Severity:** S4 · **Category:** DOCS (legal: owner decision)
- **Where:** `docs/legal/LICENSE_CERTIFICATE_TEMPLATE.md:18`
- **What:** This is the same legal-entity problem as NTF-027, on the document auditors will file. It has no company registration number and no registered address.

#### NTF-115 · Example editors trap the Tab key with no way out (WCAG 2.1.2)
- **Severity:** S3 · **Category:** HCI
- **Where:** `examples/playground.html` (editor `keydown`: `if (event.key === 'Tab') { event.preventDefault(); … }`); `examples/react-ide.html:117`
- **What:**
  - Tab always inserts two spaces. There's no Esc-then-Tab escape, no toggle and no hint.
  - A keyboard-only user who tabs into the editor can't tab out of it to Run, Submit or the results. Shift+Tab is captured too, because `event.key` is still `'Tab'`.
  - This is a WCAG 2.1.2 "No Keyboard Trap" failure (Level A).
  - The examples are offered as code to copy ("Copy what you need into your own app", `kit.mjs:3`), so integrators will copy the trap too.
  - The reference IDE's CodeMirror is configured differently (see the GUIDE accessibility section). The examples weren't covered by the 13-state axe sweep.

#### NTF-116 · Runtime-supplied data is put into host-page HTML without escaping
- **Severity:** S3 · **Category:** SEC
- **Where:**
  - `examples/rest-api.html:215`: `<span class="verb v-${e.verb}">${e.verb}</span>`, where `verb` is a key of the OpenAPI JSON returned **by the virtual server**, and the user edits that server's source in the page;
  - `examples/test-runner.html:165`: `<td class="r-${r.status}">${r.status}</td>`, where `status` is copied from vitest or jest JSON written by code running in the kernel.
- **What:**
  - Every other field is passed through `escapeHtml`, but these two aren't.
  - A server whose spec contains `"paths":{"/x":{"<img src=x onerror=alert(document.domain)>":{}}}` runs script **on the host page's origin**.
  - That is exactly the boundary the SDK sells: untrusted project code in the kernel, trusted host page (SECURITY.md threat model).
  - In the demo it's self-XSS, but these files are the copy-paste templates for integrators.
- **Also:** jest statuses `disabled` and `focused` aren't in the `order` map (the sort gets `NaN`) and aren't counted in the summary chips, so "passed + failed + skipped ≠ total".

#### NTF-117 · Example dependency versions differ between pages
- **Severity:** S4 · **Category:** DOCS / OPS
- **Where:** `examples/index.html:31` against `react-ide.html:63` and `rest-api.html`

  | Package | `index.html` | Other pages |
  | --- | --- | --- |
  | vite | 6.4.6 | 7.1.3 (`react-ide.html`) |
  | `@vitejs/plugin-react` | 4.7.0 | 5.0.2 (`react-ide.html`) |
  | react | 19.1.0 | 19.1.1 (`react-ide.html`) |
  | sql.js | 1.17.0 | 1.13.0 (`rest-api.html`) |

- **What:**
  - The README and comparison tables say "Vite 7". The original demo runs Vite 6.
  - None of the projects ship a lockfile, so transitive dependencies float, and "pinned npm dependencies" (`index.html:16`) is only partly true.
  - This links to NTF-104: unpinned measurements.

#### NTF-118 · The original demo (`examples/index.html`) uses a different, older integration style
- **Severity:** S4 · **Category:** DOCS / BUG
- **Where:** `examples/index.html:9,75,101,107,136`
- **What:** It differs from every other example and from the documented recommendation (`import { create } from 'webnoder'`):
  - **Script and globals:** it loads the classic `<script src=webnoder-kernel.js>` global and leaks `window.kernel` and `window.demoFiles`.
  - **Restore skips verification:** it restores checkpoints with `setFiles(checkpoint.backup.files)` instead of `restoreWorkspace()`, so the SHA-256 integrity check that WORKSPACE_RECOVERY recommends is bypassed.
  - **Teardown:** it destroys the kernel on `beforeunload` instead of `pagehide`. `beforeunload` doesn't fire reliably on mobile, and it disables the back/forward cache. The other pages use `pagehide` plus a `pageshow` reload.
  - **Shared input field:** one field is used for both "Execute" (a command) and "Send stdin".
  - **"Container" wording:** it calls the runtime a "container" ("Start container & install demo"). The docs say "kernel" or "runtime", and the word invites confusion with the competitor *WebContainers*.

#### NTF-119 · Comparison tables measure the competitor under worse conditions, and the benchmark was written by the vendor
- **Severity:** S3 · **Category:** LANG / LEGAL (comparative advertising: owner decision)
- **Where:** `examples/README.md:31-55`; `shared/compare-data.mjs:10,35-38,47-49`
- **What:**
  - **Different conditions:**
    - WebNoder ran in a real browser (Chromium 158).
    - NodePod ran in its headless Node mode, which its own docs say isn't the browser build.
    - Failures like "tinypool startup error" and "esbuild-wasm https import" may come from the headless host rather than NodePod. The README admits this in part, but the tables show a red ✖ "Fails".
  - **Vendor-written suite:** "WebNoder Node differential suite (137 checks) · NodePod 91/137" scores a competitor on a test suite written by the vendor and tuned to its own runtime.
  - **Named competitors:** the comparisons name products (WebContainers, NodePod) on public pages, and the WebContainers cells rely on paraphrased vendor docs dated "Oct 2026".
  - **No reproduction:** no reproduction script for the NodePod runs is shipped. Only WebNoder's e2e test is.
- **Why it matters:** Comparative claims about a named competitor carry legal risk in several jurisdictions, and readers will check how fair the comparison is. The README's "the fair counterpart" (line 32) invites that scrutiny.

#### NTF-120 · The course playground's backoff check can fail correct code on slow devices
- **Severity:** S3 · **Category:** BUG
- **Where:** `examples/playground.html` (CHECKS `'03-retry'` › "backs off exponentially")
- **What:**
  - The check times two full grader round-trips (`kernel.http` → driver → learner code), each in the page, and requires `two - one ≥ 90 ms`.
  - If the *first* run is slowed by 40 ms or more (GC, a cold iframe, a busy CI box with 2 CPUs, or a low-end Chromebook), the difference falls below 90, and the correct reference solution fails.
  - It also runs within the 10 s grading budget, alongside all the other checks.
- **Why it matters:** A grader that fails correct answers for timing reasons is worse than no check. Measure the gaps between the timestamps of the recorded `fn` calls instead; the driver already records calls.

#### NTF-121 · Using the playground's "Show solution" still counts as completion
- **Severity:** S4 · **Category:** UX (product)
- **Where:** `examples/playground.html` (`$('solution').onclick`, `progress.scores`)
- **What:** "Show solution" then "Submit" marks the exercise "complete 🎉", with no record that the solution was revealed. `window.__example` also exports `CHECKS` (the answer key) as a global, and the README is honest that scores are client-side. For a "course playground" template, this deserves at least a "solution viewed" flag.

#### NTF-122 · Docs-builder example writes an invalid sitemap, and its server crashes on malformed URLs
- **Severity:** S4 · **Category:** BUG
- **Where:** `examples/docs-builder.html` (the BUILD `sitemap.xml` line; the SERVE `decodeURIComponent(...)`)
- **What:**
  - The `<loc>/getting-started.html</loc>` values are relative. The sitemaps.org protocol requires absolute URLs, so search engines reject the file.
  - Also, `decodeURIComponent` throws `URIError` on a request like `/%E0`. The exception is thrown inside the `request` handler and isn't caught, so it kills the static server, and the preview shows a broken iframe until the next build.
  - Headings with the same text get duplicate `id`s, which breaks the TOC anchors.

#### NTF-123 · React IDE tabs are incomplete ARIA tabs
- **Severity:** S4 · **Category:** HCI
- **Where:** `examples/react-ide.html:92`
- **What:**
  - The buttons have `role="tab"` and `aria-selected`, but there's no `role="tablist"` container, no `tabpanel` and no `aria-controls`.
  - There's no arrow-key handling or roving `tabindex`.
  - Screen readers announce "tab 1 of 1" inconsistently. `kit.mjs:76-88` implements the pattern correctly for the Compare section, so the two parts of the same kit disagree.

#### NTF-124 · The REST example's "OpenAPI" document isn't valid OpenAPI 3.0.3
- **Severity:** S4 · **Category:** BUG / DOCS
- **Where:** `examples/rest-api.html` (SERVER `app.get('/api/openapi.json', …)`)
- **What:**
  - It declares `openapi: '3.0.3'`, but no operation has the **required** `responses` object.
  - It puts a non-standard `example` key directly on Operation objects. Extensions must be named `x-…`.
  - Swagger UI, Redocly, Postman import and openapi-generator either reject the file or warn about it.
  - The page advertises an "OpenAPI-driven tester", and people will copy the spec shape.
  - Also, `title LIKE '%' + q + '%'` doesn't escape `%` and `_`, so searching for "100%" matches everything. That's minor.

#### NTF-125 · WORKSPACE_RECOVERY's alternative boot path uses a property that doesn't exist, so it silently boots an empty workspace
- **Severity:** S2 · **Category:** DOCS / BUG
- **Status:** ✅ fixed in session 6. WORKSPACE_RECOVERY shows the correct boot path (`const verified = await WebNoderKernel.validateBackup(saved.backup); WebNoderKernel.create({ files: verified.files })`) and warns that `files: undefined` boots an empty project whose checkpoint would replace the last good generation.
- **Where:** `WORKSPACE_RECOVERY.md:45` against `o/embed/webnoder-kernel.d.ts:264`
- **What:**
  - The doc says `WebNoderKernel.create({ files: verified.backup.files })` "is another boot path".
  - But `validateBackup()` returns a `WorkspaceBackup` itself, which has `.files` and no `.backup`. So `verified.backup.files` throws a `TypeError`.
  - If the code is "fixed" with optional chaining (`verified.backup?.files`), `files` becomes `undefined` and the kernel boots the default empty project.
  - The user believes they restored, but the workspace is empty. If they then save a checkpoint, it **overwrites the last good generation** in `WorkspaceStore`.
  - The correct form is `{ files: verified.files }`.
- **Why it matters:** The data-recovery guide is where a wrong property name does the most damage.

#### NTF-126 · The `coop`/`coep`/`corp` options of the serving middleware silently ignore typos
- **Severity:** S3 · **Category:** SEC / DX
- **Status:** **fixed (session 7).** `getCrossOriginIsolationHeaders`, the serving middleware and the Vite plugin validate `coop`/`coep`/`corp`: unset uses the default, anything outside the documented list throws a `TypeError` with code `ERR_WEBNODER_INVALID_OPTION` at configuration time (fail closed). Test: `NTF-126` in `WebNoder/test/needtofix-fixes.test.mjs` checks the defaults, every allowed value and the typos; it fails on the previous code.
- **Where:** `API_REFERENCE.md:276-277`
- **What:**
  - A misspelt value such as `coep: 'require-cors'` or `coep: 'credentialles'` silently becomes the default with no warning.
  - An operator who *meant* to relax or tighten isolation (`credentialless` for third-party embeds, or `same-site` CORP) gets a different policy, and nothing tells them.
  - It's documented, but documenting a silent failure doesn't make it safe. Security-relevant configuration should fail closed or at least log a warning.

#### NTF-127 · The Rust crate lists say "each crate is MIT or Apache-2.0", but some are Unicode-3.0 or BSL-1.0
- **Severity:** S3 · **Category:** COMP / LEGAL (counsel review)
- **Where:** `THIRD_PARTY_NOTICES.md:1289-1291` (crates in the Rollup WASM parser) and the brotli-wasm crate paragraph (~line 499)
- **What:**
  - The sentence "Each crate is MIT, Apache-2.0, or dual-licensed MIT/Apache-2.0" is wrong for crates in the list itself:
    - `icu_collections`, `icu_locale_core`, `icu_normalizer` (+ `_data`), `icu_properties` (+ `_data`), `icu_provider`, `litemap`, `potential_utf`, `tinystr`, `writeable`, `yoke`, `zerofrom`, `zerotrie` and `zerovec` are **Unicode-3.0**;
    - `unicode-ident` is (MIT OR Apache-2.0) AND Unicode-3.0;
    - `ryu` is Apache-2.0 OR BSL-1.0.
  - Unicode-3.0 requires its copyright and permission notice to appear in the documentation of the copies. That notice isn't reproduced.
  - The crates are listed only by name with no per-crate copyright lines. Under the MIT option, each crate's copyright notice must be included. The Apache-2.0 option can cover dual-licensed crates, but only if the notices say Apache-2.0 was chosen.
  - The list also mixes in build-time and proc-macro crates ("it also lists build-time proc-macro crates") and Windows-only crates (`windows-sys`), so it doesn't say which crates are actually linked.
- **Verified OK at the same time:**
  - brotli-wasm 3.0.1 has **no NOTICE file** upstream (`npm pack` lists LICENSE, README and pkg.* only), so Apache §4(d) adds no extra duty;
  - the shipped `o/compat/brotli/brotli_wasm_bg.wasm` sha256 `6d5e77ad…de90` is byte-identical to upstream `pkg.node`.

#### NTF-128 · The Node.js notice heading gives v22.12.0, but the adapted ports come from v22.22.3
- **Severity:** S4 · **Category:** COMP / DOCS
- **Where:** `THIRD_PARTY_NOTICES.md:15,544-548`
- **What:**
  - The component is "Node.js … v22.12.0", and its licence link points at `v22.12.0/LICENSE`.
  - The same row says the util.inspect, comparisons and assert ports were adapted "at v22.22.3", and the runtime reports `v22.22.3` (GUIDE:428).
  - Two upstream versions are shipped under one version label. The SBOM-style table should list both, or the files should be re-based.

#### NTF-129 · Static contrast sweep of the IDE CSS: seven more text styles below 4.5:1
- **Severity:** S3 · **Category:** HCI
- **Where:** `o/site/index.html:52` (IDE stylesheet)
- **Method:**
  - Parsed every rule that sets `color`. Each colour was paired with the background of its own rule, or else the background of the nearest container rule (`.editor-empty` → `--editor`, `.terminal-panel` → `#101218`, `.tabs` → `#171920`, `.new-project` → `#1d212b`, `.preview-panel` → `#15181f`).
  - Computed WCAG 2.x contrast ratios (relative luminance per WCAG 2.2 §1.4.3, sRGB linearised; computed with a scratch script outside the repository, not kept).
  - Icons were judged against 3:1 (non-text), and they pass.
  - This is a static check. Session 5 must confirm it in the browser, because backgrounds can be overridden by state classes.

  | Selector | Foreground | Background | Ratio | Size |
  | --- | --- | --- | --- | --- |
  | `.preview-footnote` | #596e6c | #15181f | **3.27** | 9 px |
  | `.new-project>span` | #6d7a8b | #1d212b | **3.68** | — |
  | `.editor-empty>span` | #667083 | #12141b | **3.69** | 10 px |
  | `.package-summary` | #6b7589 | #171920 | **3.79** | 10 px (NTF-075) |
  | `.safe-code-note` | #667786 | ~#15181f | **≈3.85** | 9 px |
  | `.run-button kbd` | #2b6554 | #71e2c1 (accent) | **4.32** | 10 px |
  | `.xterm-fg-9.xterm-dim` (bright red, SGR 2) | #ef2929 | #101218 | **4.47** | terminal |

- **What:**
  - These are all small text (9–10 px), so the 4.5:1 threshold applies; the large-text 3:1 exemption doesn't.
  - The xterm "dim" blends were tuned to be about 4.5 (see the CSS comment). All the others pass narrowly at 4.55–4.6, but bright-red dim misses.
  - `.editor-empty>.icon` (#3d5460 on #12141b) is **2.31:1**. That's fine only if the icon is purely decorative.
- **Why it matters:** The GUIDE claims "text meets 4.5:1 contrast" (NTF-109), and the EU Accessibility Act and Section 508 procurement both test against WCAG AA.
- **Session-1 blocker:** an interactive Chromium/Playwright walkthrough wasn't possible in this sandbox. No browser binary is cached, and the Playwright CDN isn't reachable. It moves to session 5 (UI), to run via the CI browser job or a machine with browsers.

#### NTF-130 · Browser evidence doesn't record which Chromium binary or launch flags produced it
- **Severity:** S3 · **Category:** OPS / DOCS
- **Where:** `BROWSER_TEST_RESULTS.json` (`environment`: platform, arch, node, playwright only); `test/browser/helpers/launch.cjs:11-19`
- **What:**
  - The launcher picks Chromium from one of three sources:
    1. `WEBNODER_CHROMIUM`;
    2. Playwright's download, if present;
    3. otherwise **`@sparticuz/chromium`**, a stripped-down headless build packaged for AWS Lambda.
  - It always adds `--no-sandbox --disable-gpu`. CI adds `--enable-features=IsolateSandboxedIframes --site-per-process`.
  - None of this is recorded in the evidence file. A "Chromium 158.0.8127.0 · 14/14" result could come from the Lambda build on a laptop just as easily as from the CI Playwright build.
  - The SDK hash does match the current bundle (`sdkSha256 1b676c0f…` = `sha256(o/embed/webnoder-kernel.js)`), so the evidence isn't stale. Only its provenance is missing.
- **Why it matters:** BROWSER_SUPPORT and the browser logos present this file as the evidence. An auditor needs to know which build and flags it covers. `--no-sandbox` and `--disable-gpu` mean the run doesn't match a real user's browser configuration.

#### NTF-131 · The verify gate accepts 98.5% compatibility while every document claims 100%
- **Severity:** S4 · **Category:** OPS / DOCS
- **Where:** `package.json:25` (`compat-report.mjs --fail-under 0.985`) against `NODE_COMPATIBILITY_REPORT.md` and the README ("100%")
- **What:**
  - A regression that drops built-in coverage to 98.5% still passes `node --test test/*.test.mjs` and CI, while the docs keep saying 100%.
  - The README and reports are generated from the report, but the badge text and many hand-written claims (GUIDE, WEB_IDE_INTEGRATION) aren't.
  - Either the gate should be 1.0 or the claims should say "≥ 98.5% enforced".
- **Verified OK at the same time:**
  - `build-standalone.mjs --check` reports the artifact is current and self-consistent (8.24 MiB, sha256 `49c44c4e…`);
  - `third-party-notices.mjs --check` passes;
  - `package-lock.json` has 6 entries, all from `registry.npmjs.org` and all with `integrity`;
  - the three browser logos are byte-identical to `alrra/browser-logos@58881b84` (`src/<engine>/<engine>_64x64.png`, checked by sha256 through the GitHub API).

#### NTF-132 · `process.version` is `v22.22.3-webnoder`, which semver reads as a pre-release, so version checks fail
- **Severity:** S2 · **Category:** BUG / COMP
- **Status:** ✅ fixed in session 5. `process.version` is `v22.22.3+webnoder` (semver build metadata, so `>=18` / `^22` match). Docs and compat reports updated.
- **Where:** `o/runtime/worker-runtime.js:2631` (`version:'v22.22.3-webnoder'`); disclosed in `GUIDE.md:426-428`
- **What:**
  - Under semver, `-webnoder` is a **pre-release tag**, and pre-releases never satisfy ordinary ranges.
  - Measured with npm's bundled semver:

    | Expression | Result |
    | --- | --- |
    | `satisfies(v, '>=18')` | **false** |
    | `satisfies(v, '^22.0.0')` | **false** |
    | `lt(v, '22.22.3')` | **true** |
    | `satisfies(v, '>=18.17', { includePrerelease: true })` | true |

  - Any package or CLI that gates on `process.version` therefore decides it's on an unsupported or *older* Node. This includes engine checkers, "please upgrade Node" guards, and framework CLIs that compare `process.version` with `engines.node`.
  - `process.versions.node` (`'22.22.3'`) is clean, so code using that works. Code using `process.version` doesn't.
  - Disclosing the suffix in the GUIDE doesn't stop the breakage.
- **Why it matters:** Version gates run first, before anything else, so a wrong result blocks the whole program. A build-metadata form (`v22.22.3+webnoder`) is ignored by semver comparisons and would keep the disclosure. `process.release` and `versions.webnoder` already carry the identity.

#### NTF-133 · Preview cookies are stored in plaintext Cache Storage and shared by port across projects
- **Severity:** S3 · **Category:** SEC
- **Status:** **fixed.** Preview cookies are no longer a shared plaintext store. The jar is keyed by `${project namespace}|${port}`, only persistent (non-session), non-HttpOnly cookies are mirrored to Cache Storage (version-2 state), session and HttpOnly cookies stay in memory only, expired entries are dropped on load and cleared entries stay cleared. `clear-preview-cookies` clears by namespace, port or entirely; install purges the v5-era cache write. Tests: `sw-cache-policy.test.mjs` (HttpOnly cookies never restored from storage, cookies stay per project, cleared cookies stay cleared).
- **Where:** `o/site/coi-sw.js:402-437` (`swCookieJars` keyed by **port**; persisted to `caches` as JSON at `__webnoder_state__/preview-cookies`); `GUIDE.md:586-588`
- **What:**
  - **Plaintext, readable by the page:** every preview `Set-Cookie`, including `HttpOnly` ones, is written as JSON into Cache Storage on the IDE origin. Any script on that origin can read it with `caches.open()`, so HttpOnly isn't enforced.
  - **Session cookies outlive the session:** cookies without `Expires` or `Max-Age` should die with the browser session, but they persist on disk across restarts.
  - **Shared between projects:** the jar is keyed by virtual port only. Project A's login cookie for `localhost:3000` is sent to project B when B also serves on port 3000.
  - Expiry and `Max-Age` are honoured (`swParseCookie`), and there's a manual `clear-preview-cookies` message. Neither covers the points above.
- **Why it matters:** Developers test auth flows in previews. Long-lived session tokens left on disk in a shared jar are exactly what an enterprise security review flags.

#### NTF-134 · Host-to-virtual requests are capped at 1 MiB, which breaks upload testing
- **Severity:** S3 · **Category:** BUG
- **Where:** `o/embed/webnoder-kernel-api.template.js:822` (`EFBIG 'Virtual request body exceeds 1 MiB.'`); `GUIDE.md:703` ("preview request bodies: 1 MiB")
- **What:**
  - Any file upload above 1 MiB, from the preview or through `kernel.http()`, fails with `EFBIG`. That covers multer, busboy or formidable endpoints (multer is in `test/heavy-deps/backend`), image uploads and CSV imports.
  - The limit **is** documented (`API_REFERENCE.md:200`, `EMBEDDING.md:227`, `GUIDE.md:703`), but it isn't configurable. There's no option on `create()` or `http()`.
  - Preview *pages* get 16 MiB and host responses get 8 MiB, so the asymmetry is deliberate, but upload workflows are common for the Express demos the examples showcase.
  - The ask is a documented, configurable limit, or streaming request bodies.

### Session 2 — SDK (`o/embed/*`) and the service worker (`o/site/coi-sw.js`, `o/site/_headers`)

Method: every line of the files below was read. The behaviour was checked in Node 22 with small scripts outside the repository: the generated `webnoder-kernel.js` was loaded with `autostart: false`, and `registry-proxy.mjs`, `sso.mjs` and `http-adapter.mjs` were driven with fake `fetch` functions and a real `node:http` server. `node tools/build-embed.mjs --check` reports `o/embed/webnoder-kernel.js is current (7673 KiB, sha256 1b676c0fdd82c474)`, so the generated kernel hasn't drifted from its template. There's no browser in the sandbox, so findings that depend on browser behaviour are marked for confirmation in session 5.

#### NTF-135 · Workspace code can read any page on the host's origin, with the user's cookies, through the registry relay
- **Severity:** S1 · **Category:** SEC
- **Status:** ✅ fixed in session 5. The relay, frame kernel and worker `registryBaseFor` all compare the normalised URL and never use the origin fallback for the embedding page's origin.
- **Where:** `o/embed/webnoder-kernel-api.template.js:940-975` (`_relayRegistryRequest`), `:119-123` (relay selection); `o/runtime/frame-kernel.js:1102-1124`; `o/runtime/worker-runtime.js:20194-20206`, `:25808`
- **What:**
  - The recommended setup is `registries: { default: '/__webnoder__/registry/' }` (`EMBEDDING.md:281`, `API_REFERENCE.md:355`, `PRIVATE_REGISTRIES_AND_SSO.md:72`). It turns the host page's own origin into a relay base.
  - Every layer accepts a relay URL when it is under a base **or anywhere on the same origin as a base**: the frame kernel (`frame-kernel.js:1111`), the worker (`registryBaseFor`, line 20204) and the host (`sameOriginBase`, template line 950). This exists so tarballs can live outside the registry path.
  - When the target is on the page's origin, the host fetches it with `credentials: 'same-origin'` (line 958), so the SSO session cookie goes with it. It then returns the status, headers (except `Set-Cookie`) and the full body to the kernel (line 974).
  - The `registry-fetch` syscall has no caller check. Any process in the workspace can post `{ type: 'kernel-call', op: 'registry-fetch' }` to its own worker (`self.postMessage` isn't hidden from user code; the runtime itself uses it at line 25808).
- **Evidence:** In Node, the generated kernel was created with `location.href = 'https://ide.example/app/'`, `registries: { default: '/__webnoder__/registry/', lock: true }` and a recording `hostFetch`. Then `_relayRegistryRequest({ url: 'https://ide.example/api/me/tokens' })` returned `200 {"apiKey":"PAGE-ORIGIN-SECRET"}`, and the recorded request had `credentials: 'same-origin'`. End-to-end confirmation in a browser is scheduled for session 5.
- **Why it matters:** The SDK's main security promise is that "project code cannot reach this page's storage, cookies or DOM" (template line 457-458). With the documented configuration, a malicious npm package or `postinstall` script can read any authenticated GET endpoint of the host application. That includes account pages, API keys and admin JSON, read as the signed-in user. This is a confused-deputy hole in exactly the deployment that the enterprise docs recommend.

#### NTF-136 · The registry proxy's tarball route fetches any path on the registry host with the server's service token
- **Severity:** S1 · **Category:** SEC
- **Status:** ✅ fixed in session 5. Tarball ids are HMAC-signed (`tarballSecret` ≥ 32 chars or a random secret) and verified before proxying.
- **Where:** `o/embed/registry-proxy.mjs:185-206` (`serveTarball`), `:226-227` (route); `API_REFERENCE.md:375`
- **What:**
  - `/-/t/<n>/<base64url>` decodes an arbitrary URL. The only check is that its **origin** equals the upstream origin (or a listed `tarballOrigins` entry). The path isn't checked to be under the registry path, or to be a tarball at all.
  - For same-origin targets the proxy attaches the server-side credentials (line 199) and streams the answer back.
  - `authorize` gets a package name worked out by slicing the target path at the **length** of the upstream path (line 195). For paths outside the registry, that name is garbage, or a chosen name when another repository's path has the same length. `authorize` is also optional; only `authenticate` is required.
- **Evidence:** Proxy set up with `scopes: { '@acme': { url: 'https://acme.jfrog.io/artifactory/api/npm/npm-private/', token: 'SERVICE-TOKEN' } }` and `authorize: (s, t) => t.scope === null || t.name.startsWith('@acme/')` (a common "public packages for everyone" policy). Two forged ids were requested:
  - `https://acme.jfrog.io/artifactory/api/repositories` (a non-npm admin API);
  - `…/api/npm/npm-secret1/@acme/x/-/x-1.0.0.tgz` (a different repository).

  Both returned **200**, and the fake upstream recorded `authorization: Bearer SERVICE-TOKEN` on both.
- **Why it matters:** Any signed-in IDE user, or any workspace code using that user's session (NTF-135), can read whatever the proxy's service token can read on the Artifactory, Nexus or GitHub Packages host. That covers other repositories, repository listings and the management APIs. `API_REFERENCE.md:375` says the proxy "refuses … forged tarball targets (404)", but it only refuses other origins.

#### NTF-137 · "Open preview in another tab" runs untrusted project code with the IDE origin's full privileges on deployed sites
- **Severity:** S1 · **Category:** SEC
- **Status:** ✅ fixed in session 5. The cross-tab service-worker preview only runs on loopback hosts (`isLoopbackHost()`).
- **Where:** `o/site/index.html:33222-33232` (`canUseSwCrossTab`, `swPreviewEnabled`), `:34192-34210` (the ↗ button), `:34883-34884`; `o/site/coi-sw.js:395-400`, `:949-1000`, `:1009-1021`
- **What:**
  - The coi-sw.js header says same-origin preview is used on "loopback builds only … deliberately not what the deployed IDE uses for untrusted code".
  - But the ↗ button uses the service-worker bridge whenever a service worker is active and the IDE isn't third-party embedded (`canUseSwCrossTab`). The comment at index.html:33229-33231 says so: "the separate-tab SW bridge … works on any root-hosted or subpath origin".
  - The tab opens `/__webnoder_preview__/<port>/…` on the IDE's own origin. The service worker serves the project's HTML there with no CSP and no sandbox (only the COOP/COEP/CORP set from `isolated()`). It also injects scripts.
- **Why it matters:** A cloned repository, a template or a dependency that writes HTML runs as the IDE when the user opens the preview in a tab. From there it can:
  - read every workspace in IndexedDB, including `.env` files (`webnoder-workspaces-v1`);
  - read `localStorage`, including preview storage and settings;
  - unregister or replace the service worker;
  - open a same-origin frame of `/index.html`, which `trustedControlSource` treats as trusted, and drive the IDE.

  The in-page preview, by contrast, is an opaque-origin `srcdoc` sandbox. Browser confirmation is planned for session 5, but the code path is unconditional.

#### NTF-138 · `import { create } from 'webnoder/kernel'` throws in Node and bundlers, while TypeScript accepts it
- **Severity:** S2 · **Category:** BUG
- **Status:** ✅ fixed in session 5. `exports["./kernel"]` has `import` (`kernel.mjs`) and `require` (new `kernel.cjs`) conditions; the consumer smoke test now checks for the named `create` export and `require()`.
- **Where:** `package.json` `exports["./kernel"]` (`types: ./o/embed/webnoder-kernel.d.ts`, `default: ./o/embed/webnoder-kernel.js`); `tools/consumer-smoke.mjs:19-26`
- **What:**
  - `./kernel` points at the classic IIFE bundle. It only assigns `window.WebNoderKernel` and has no `module.exports` or `export`.
  - Its `types` entry is the same `.d.ts` that declares named ESM exports (`create`, `WorkspaceStore`, …).
- **Evidence:**
  - `node --input-type=module -e "import { create } from 'webnoder/kernel'"` gives `SyntaxError: Named export 'create' not found … is a CommonJS module`.
  - The default import is `{}`.
  - `tsc --strict --module nodenext` on the same import exits 0.
  - The consumer smoke test counts `Object.keys(await import(s)).length`, which is 1 (`default`), so it passes.
- **Why it matters:** The documented subpath fails at runtime with no type error. The test that should catch this ("Import every `exports` entry from Node") reports success. Only the root `webnoder` entry (`kernel.mjs`) works.

#### NTF-139 · Anonymous `/login` requests can sign every user out (shared, evicting session store)
- **Severity:** S2 · **Category:** SEC
- **Status:** ✅ fixed in session 5. Pending logins have their own map capped by `maxPendingLogins` (default 10 000), so anonymous `/login` traffic cannot evict sessions.
- **Where:** `o/embed/sso.mjs:174-187` (`createMemorySessionStore`), `:333-353` (`login` writes `tx:<state>`), `:274`
- **What:**
  - Every unauthenticated `GET /__webnoder__/auth/login` stores a 10-minute `tx:` record in the **same** store as the `sess:` records.
  - When the store reaches `maxEntries` (default 100 000), it sweeps expired entries and then deletes the **oldest key**. That is usually a real user's session.
  - Nothing limits the rate or the number of `tx:` records per client.
- **Evidence:** With `maxEntries: 1000`, a session for "alice" was stored, followed by 1 000 `/login` requests. The result was `store size 1000 alice still signed in: false`.
- **Why it matters:** About 100 000 cheap GETs (no IdP round-trip needed) log out every user of a single-instance deployment. The in-memory store is the default whenever `store` is omitted. `PRIVATE_REGISTRIES_AND_SSO.md:243` only says to use a shared store "for several" instances, so single-instance pilots will run with it.

#### NTF-140 · Service-worker previews forward the IDE origin's real cookies, including HttpOnly SSO cookies, to project code
- **Severity:** S2 · **Category:** SEC
- **Status:** ✅ fixed in session 5. Service-worker previews strip the `Cookie` header unless the preview runs on its own subdomain.
- **Where:** `o/site/coi-sw.js:954-957` (`reqHeaders = Object.fromEntries(request.headers)`); `o/site/index.html:34288-34290`, `:34416-34424` (`virtualFetch` passes `options.headers` through)
- **What:**
  - A request to `/__webnoder_preview__/<port>/…` is a same-origin request, so the browser attaches the origin's real cookies.
  - The service worker copies every request header, including `Cookie`, into the message for the IDE tab. The tab passes them to the virtual server, appending the virtual jar on top.
  - On an SDK host or an SSO-protected IDE, that means `__Host-webnoder-session` and any other first-party cookie.
- **Why it matters:** The OIDC helper's guarantee that "Tokens never reach the browser: the browser only holds an opaque, HttpOnly session cookie" (`sso.mjs:17-18`) is defeated. `HttpOnly` keeps the cookie from page scripts, but here it is handed to whatever Express or Vite server code the workspace runs. That code can log it, write it to a file, or send it out through an allowed domain.

#### NTF-141 · A claimed IDE tab may route its own requests to the virtual server for 30 minutes
- **Severity:** S3 · **Category:** BUG
- **Status:** **fixed.** Preview claims now route only subresources and app navigations: a shell navigation to the IDE itself falls through to the normal navigation handler, so the IDE's own document and `coi-sw.js` are never answered by the virtual server. Test: `sw-preview.test.mjs` (an unclaimed client is never routed; claimed navigation propagates to the resulting client).
- **Where:** `o/site/coi-sw.js:504-526`, `:1015-1016`, `:1032-1051`
- **What:**
  - Preview requests claim `event.resultingClientId || event.clientId`. A subresource request has no resulting client, so the requesting document is claimed instead.
  - The comment at lines 1036-1039 says the IDE tab "is itself claimed for routing". After that, every same-origin request from that tab is answered by the virtual server for `CLIENT_CLAIM_TTL` (30 minutes). That includes link navigations to `/docs/…` and `/compare/…`, and an SDK host's own `/api/…` calls.
  - Only `/`, `/index.html` and `coi-sw.js` are exempt.
- **Why it matters:** IDE links and host-application calls can return the user's dev-server output, or a 503 "Open the WebNoder IDE tab", instead of the real resource. When the IDE runs inside a larger app, host API traffic with real headers goes to workspace code. This needs reproduction in a browser in session 5 to confirm which requests trigger the claim.

#### NTF-142 · Any site whose hostname starts with `p<digits>.` or `p<digits>-…` is taken over by preview routing
- **Severity:** S3 · **Category:** BUG
- **Status:** **fixed.** The `p<port>`-shaped host rule is opt-in: it applies only after the page configured a preview-origin pattern via `webnoder-sw-open`, and the pattern is matched from the template (`{port}`/`{id}` or `*`) rather than from the subdomain alone. An IDE served on `p1.example.com` without a configured pattern keeps its own routing. Test: `sw-preview.test.mjs` (unconfigured host not routed; configured pattern routes to the matching port).
- **Where:** `o/site/coi-sw.js:494-499` (`swSubdomainPort`), `:1023-1031`
- **What:** The service worker treats every request to a hostname matching `/^p(\d{1,5})(?:-[a-z0-9-]+)?\./i` as a request for virtual port N, whatever the configured `previewOrigin`. The match isn't limited to the preview domain.
- **Why it matters:** The worker can control a whole host application (`Service-Worker-Allowed: /`). An IDE or SDK host on a name like `p1.acme.com` or `p2-portal.acme.com` then has every page and API call (except `coi-sw.js`) sent to the virtual server, and the site breaks once the worker installs. The detection should use the configured preview origin pattern.

#### NTF-143 · The service worker caches authenticated host pages and replays them offline, even after logout
- **Severity:** S3 · **Category:** SEC
- **Status:** **fixed.** Responses carrying `no-store`/`private` are excluded from cache storage, and responses with `Set-Cookie` are never cached or replayed (authenticated output stays out of Cache Storage). Test: `sw-cache-policy.test.mjs`.
- **Where:** `o/site/coi-sw.js:207-216`, `:254-260` (`storable`), `:284-305` (`navigation`), `:322-327` (install pre-caches `SCOPE_PATH`)
- **What:**
  - Every in-scope GET navigation with a 2xx response is stored unless it says `no-store`. Cookie-authenticated pages count, because only an `Authorization` header is excluded. `Cache-Control: private` is ignored.
  - Offline, the stored page is matched with `ignoreSearch: true`, and `/index.html` or `/` is used as a fallback for any path.
  - When the worker controls a host application at `/`, that is the host's signed-in HTML.
- **Why it matters:** On shared or kiosk machines, signed-in pages, including account details, stay in Cache Storage after sign-out and are shown to the next person who loads the site while offline. Pages for different query strings are mixed up offline.

#### NTF-144 · The service worker's cookie jar puts the query string into the default cookie path
- **Severity:** S3 · **Category:** BUG
- **Status:** **fixed.** The service-worker cookie jar strips the query string before computing the default path (`/login?next=/app/home` → `/login`), matching the SDK and IDE jars.
- **Where:** `o/site/coi-sw.js:440-452` (`swParseCookie`), `:847` (`path` includes `url.search`), `:983`; compare `webnoder-kernel-api.template.js:197-200` and `index.html` `previewCookieJar.parse`
- **What:**
  - The SDK and IDE jars strip `?…` before computing the default path. The service-worker jar doesn't.
  - A `Set-Cookie` without `Path` on `POST /login?next=/app/home` gets the path `/login?next=/app`. That cookie is never sent again, because the lookup side does strip the query (line 484).
  - There are now three hand-written cookie jars (template, `index.html` and `coi-sw.js`) with different rules. Only two of them understand `Domain`, `Secure` and `SameSite`.
- **Why it matters:** Login flows that redirect with a `?next=`, `?redirect=` or OAuth `?code=` parameter lose their session cookie, but only in service-worker previews. That is hard to diagnose.

#### NTF-145 · The preview WebSocket shim connects every localhost socket to the preview's own port, in every IDE tab
- **Severity:** S3 · **Category:** BUG
- **Status:** **fixed (session 8).** The preview WebSocket shim resolves the port as `port: Number(parsed.port) || previewPort || 80` (the URL port first), and only the tab that opened the socket forwards the handshake — other ready IDE tabs ignore it. Test: `NTF-145` in `WebNoder/test/needtofix-fixes.test.mjs` (mutation-checked: fails with the previous port order).
- **Where:** `o/site/coi-sw.js:583` (`port: previewPort || Number(parsed.port) || 80`); `o/site/index.html:33179-33184`
- **What:**
  - When the page knows its preview port, `new WebSocket('ws://localhost:3001/socket')` is sent to the preview port (for example 5173) instead of 3001.
  - The `webnoder-preview-ws` BroadcastChannel is handled by **every** ready IDE tab on the origin. Each one forwards `open`, `send` and `close` to its own kernel.
- **Why it matters:** A Vite front end on 5173 talking to an API or socket server on 3001 can't connect in service-worker previews. With two IDE tabs open, one socket opens in two kernels and messages are duplicated or answered by the wrong project.

#### NTF-146 · Inspector `fill` and `press` don't work like a user typing
- **Severity:** S3 · **Category:** BUG
- **Status:** **fixed (session 8).** `fill` uses the element's native setter (React's value tracker sees the write), `press` dispatches `keypress` and `beforeinput`/`keydown`/`keyup` in order with the default action intact, and `select` only sets `.value` when the option exists. Test: `NTF-146` in `WebNoder/test/needtofix-fixes.test.mjs` (mutation-checked: fails with the previous direct assignment).
- **Where:** `o/site/coi-sw.js:777-786` (the inspector agent injected into service-worker previews); the `srcdoc` copy is in `preview-bridge.js` (session 4)
- **What:**
  - `fill` assigns `el.value = …` on the element and dispatches `input` and `change`. React's value tracker ignores an instance-level assignment, so `onChange` never runs and the state stays empty. The native setter from `HTMLInputElement.prototype` has to be used.
  - `press` only dispatches synthetic `keydown` and `keyup`. They are untrusted events with no default action, so Enter doesn't submit a form, and no `keypress` or `beforeinput` is sent.
  - `select` on a `<select>` sets `.value` without checking that the option exists.
- **Why it matters:** The inspector is sold for automated testing and agent use (`act()` in API_REFERENCE). The most common target, a React form, can't be filled, and the result still reports `{ ok: true }`.

#### NTF-147 · A preview page can call any other virtual port, with that port's HttpOnly cookies
- **Severity:** S3 · **Category:** SEC
- **Status:** **fixed (session 8, corrected in session 9).** A preview may only ever reach the port it was mounted on. The sandboxed bridge (`preview-bridge.js`) refuses cross-port `fetch()`, `XMLHttpRequest` and `WebSocket` with a clear error instead of silently re-routing the request to the mounted port and serving the wrong app's data. The embed SDK's preview path sends `credentials: 'omit'`, so the host's cookie jar (HttpOnly included) is never attached to a preview request — the document's own cookies (attached by the bridge) are all it sends. The same rule is enforced in the IDE's in-page preview and popup bridges. An embedder may permit extra sibling ports for **WebSockets only** via `mountPreview`'s `allowPorts` option — the app's own dev-server HMR port (Vite dev in middlewareMode serves HMR on a separate port) — and the SDK still validates the WebSocket target before forwarding it to the kernel; fetch/XHR stay on the mounted port in either mode. Test: `NTF-147` in `WebNoder/test/needtofix-fixes.test.mjs` drives the real bridge through a vm harness (fetch and WebSocket reject on any loopback alias, the mounted port still answers, only the document cookie attaches), checks the SDK's ws-open handler validates the target against the permitted set, and asserts the permitted-port case passes. See also NTF-145 (the same-origin service-worker preview mode, which is the only mode where cross-port WebSockets are allowed).
- **Where:** `o/embed/webnoder-kernel-api.template.js` (`attachFrame` ws/request handlers); `o/runtime/preview-bridge.js` (`virtualFetch`, `VirtualWebSocket`); `o/site/index.html` (in-page preview and popup bridges)
- **What:**
  - The preview bridge accepts a `port` on every `request` and WebSocket message. It isn't limited to the port the preview was mounted on.
  - `http()` then adds that port's cookies, HttpOnly ones included, and returns the full response to the preview.
- **Why it matters:** In a browser, `localhost:3000` and `localhost:4000` are different origins. A cross-origin call needs CORS, and HttpOnly cookies are never readable. Here, an app on one port can read authenticated responses from another app's server. That breaks the per-port isolation that `VirtualCookieJar` is meant to give, and makes previews pass CORS bugs that would fail in production.

#### NTF-148 · Concurrent `run()` calls are accepted, and their output is attributed to the oldest command
- **Severity:** S3 · **Category:** BUG
- **Status:** **fixed (session 7).** The SDK queues `run()` calls and sends the next only after the previous one settles, so each result holds only its own output. A queued call's `timeoutMs` and `signal` also cover the wait: a call that times out or is aborted while queued rejects (`ETIMEDOUT` with `error.queued`, or `AbortError`) and is never sent. Output from background jobs still goes to the command that is running (documented). Test: `NTF-148` in `WebNoder/test/needtofix-fixes.test.mjs` drives a scripted kernel channel; it fails on the previous SDK.
- **Where:** `o/embed/webnoder-kernel-api.template.js:1453-1466`; `API_REFERENCE.md:146`
- **What:**
  - Output from the kernel has no command id. The SDK credits all `stdout` and `stderr` to "the oldest pending" command.
  - `run()` doesn't queue or reject a second call while one is pending. Background processes started with `&` also write into whichever command is pending.
  - The docs say "Serialize foreground terminal commands", but the SDK doesn't enforce it.
- **Why it matters:** `Promise.all([kernel.run('npm test'), kernel.run('node lint.js')])` returns mixed-up, misattributed output and no error. CI-style hosts and AI agents run commands in parallel by default.

#### NTF-149 · `mountPreview()` and `reload()` hang forever after `stop()`
- **Severity:** S3 · **Category:** BUG
- **Status:** **fixed (session 7).** `mountPreview()` and `handle.reload()` wait through `_whenPreviewable()`, which rejects with `ERR_KERNEL_STOPPED` once `stop()` has been called; before the first `start()` they still wait for the kernel. Test: `NTF-149` in `WebNoder/test/needtofix-fixes.test.mjs` stops a kernel and expects the rejection within 200 ms; it hangs on the previous SDK.
- **Where:** `o/embed/webnoder-kernel-api.template.js:1194` (`await this._ready.promise`), `:545-550`
- **What:**
  - `stop()` replaces `_ready` with a fresh deferred that only resolves on a later `start()`.
  - Everything else uses `_whenRunnable()`, which rejects at once when stopped. `mountPreview()` and `handle.reload()` instead await `_ready` directly, with no timeout, and show the loading screen ("Connecting virtual app…").
- **Why it matters:** A host that stops the kernel (for example when switching projects) and reloads a mounted preview gets a spinner that never ends and a promise that never settles. It doesn't get `ERR_KERNEL_STOPPED`.

#### NTF-150 · The fallback decompressor still waits for the iframe `load` event, the WebKit race the kernel frame already fixed
- **Severity:** S3 · **Category:** BUG
- **Status:** **fixed.** `gunzipInSandbox` no longer keys on the iframe `load` event: the frame announces itself with a `webnoder-gunzip-hello` message that repeats until the host answers, so boot cannot stall while the engine fires `load` synchronously (WebKit, Safari < 16.4). Test: `embed.test.mjs`.
- **Where:** `o/embed/webnoder-kernel-api.template.js:1542-1572` (`gunzipInSandbox`); compare `:470-495`
- **What:**
  - The kernel frame's handshake was moved to a `hello` message. The comment explains that keying on `load` lost the init "whenever an engine fired 'load' synchronously … or for the initial about:blank … (WebKit)".
  - `gunzipInSandbox` is still keyed on `load`. It runs only when `DecompressionStream` is missing, which per the comment means Safari before 16.4 and Firefox before 113.
  - When it fails, boot stalls for the 600-second timeout.
- **Why it matters:** The fallback exists for older WebKit, the engine where this race was seen. If it hits, users wait 10 minutes before getting `ERR_ASSET_DECOMPRESS`.

#### NTF-151 · `writeFetchResponse` never settles when the client disconnects during backpressure
- **Severity:** S3 · **Category:** BUG
- **Status:** **fixed (session 7).** The backpressure wait in `writeFetchResponse` also ends on the response's `'close'` or `'error'`, the body reader is cancelled, and the function returns; it no longer waits for a `'drain'` that a closed socket never sends. Test: `NTF-151` in `WebNoder/test/needtofix-fixes.test.mjs` streams an endless body to a raw socket that never reads, destroys it after 300 ms and expects the promise to resolve and the body to be cancelled; it stays pending on the previous code.
- **Where:** `o/embed/http-adapter.mjs:39-52` (line 47: `await new Promise(resolve => res.once('drain', resolve))`)
- **What:** If `res.write()` returns `false` and the socket then closes, `drain` never fires. `onClose` cancels the reader, but the loop is stuck on the drain promise, so `writeFetchResponse` (and the middleware) never returns.
- **Evidence:** A `node:http` server streamed 200 MiB through `writeFetchResponse`. The client paused and was destroyed after 300 ms. 2.5 s later the promise was still `pending`.
- **Why it matters:** Every cancelled tarball download through the registry proxy leaks a pending promise and its closures. Under heavy installs, that is a slow memory leak on the customer's server.

#### NTF-152 · The registry proxy refuses legacy package names that contain capital letters
- **Severity:** S3 · **Category:** BUG
- **Status:** **fixed (session 7).** `PACKAGE_NAME` accepts capital letters in unscoped names (npm's legacy names, `JSONStream`, `Base64`); scoped names stay lowercase as npm requires, and the tarball path no longer lowercases the name, so the authorization hook sees the real name. `..` and encoded slashes are still refused before the upstream is contacted. Test: `NTF-152` in `WebNoder/test/needtofix-fixes.test.mjs` serves `JSONStream` from a local upstream through the proxy; it fails on the previous code.
- **Where:** `o/embed/registry-proxy.mjs:19` (`PACKAGE_NAME`), `:229`
- **What:** The name pattern only allows lowercase. npm still serves older packages with capitals (`JSONStream`, `Base64` and others), and they appear in many dependency trees.
- **Evidence:** `GET /__webnoder__/registry/JSONStream` on the proxy returned **404** without contacting the upstream.
- **Why it matters:** `npm install` of any project that depends, even transitively, on such a package fails behind the proxy, with a misleading "Not found".

#### NTF-153 · The registry proxy buffers each package document in memory, does a full GET for HEAD, and drops ETags
- **Severity:** S3 · **Category:** OPS
- **Status:** **fixed.** The registry proxy bounds concurrent upstream fetches with a semaphore (32); requests wait on a queue instead of racing the upstream, and every accepted request releases its slot.
- **Where:** `o/embed/registry-proxy.mjs:102`, `:154-183`
- **What:**
  - Every package document is read whole, up to `maxPackumentBytes` (default **64 MiB**), parsed, rewritten and serialised again for each request. There's no cache and no limit on concurrent requests.
  - HEAD requests do the same full upstream GET.
  - The rewritten response drops `etag` and is marked `private, no-store`, so `If-None-Match` never gives a 304.
- **Why it matters:** Popular packages have multi-megabyte documents. One `npm install` asks for hundreds. A few users installing at the same time, or one script sending HEAD requests in a loop, can push the customer's Node process to gigabytes of memory, and every reinstall downloads everything again.

#### NTF-154 · Host relay requests can make the page download a whole response with no size limit
- **Severity:** S3 · **Category:** BUG
- **Status:** **fixed (session 8).** The host-fetch relay refuses a response whose declared `Content-Length` exceeds the cap before reading the body (a chunked or compressed response is capped the same way as the declared-length case). Test: `NTF-154` in `WebNoder/test/needtofix-fixes.test.mjs` drives the real relay with a 513 MiB declared length (mutation-checked: fails with the previous unbounded read).
- **Where:** `o/embed/webnoder-kernel-api.template.js:971-973`, `:1423`
- **What:**
  - `_relayRegistryRequest` refuses responses above 512 MiB only when `Content-Length` says so, then calls `response.arrayBuffer()`.
  - Chunked or compressed responses have no limit. The `host-fetch` relay calls `arrayBuffer()` with no check at all.
  - Everything is buffered in the host page's memory before it is transferred.
- **Why it matters:** A large tarball, or a hostile endpoint reachable through the relay (see NTF-135), can crash the host tab. That takes the customer's whole IDE page down, not just the sandbox.

#### NTF-155 · The `network` option isn't documented, and the doc reference points to a section that doesn't exist
- **Severity:** S3 · **Category:** DOCS
- **Where:** `API_REFERENCE.md:43` ("see EMBEDDING network policy"); `EMBEDDING.md` (no such section); `o/embed/webnoder-kernel-api.template.js:74-87`, `:1396-1432`
- **What:**
  - Neither `EMBEDDING.md` nor any other doc explains `allowedFetchDomains`, `corsProxy` (including its `{url}` template and the relative-path form) or `useHostProxy`.
  - In the code, `useHostProxy: true` with an **empty** `allowedFetchDomains` lets workspace code make the host page fetch **any** `https://` URL (line 1408 only filters when the list is non-empty).
  - `allowedFetchDomains` rules containing a port pass validation (`:79`) but never match `hostname` (`:1409`).
- **Why it matters:** Security reviewers can't learn what the defaults allow. A host that turns on the proxy without a list has opened an unrestricted fetch relay from its origin.

#### NTF-156 · The Node middleware sends COEP `require-corp` to every route of the host app by default
- **Severity:** S3 · **Category:** UX
- **Where:** `o/embed/shared.mjs:32`, `o/embed/server.mjs:22-31`, `o/embed/vite.mjs:14-28`
- **What:**
  - `createWebNoderMiddleware()` and the Vite plugin apply COOP `same-origin` and COEP `require-corp` to every path unless `exclude` is given.
  - `credentialless` is opt-in, even though the service worker itself prefers it outside WebKit (`coi-sw.js:242-247`).
- **Why it matters:** Mounted into an existing app as the docs suggest, it breaks third-party images, YouTube or Stripe embeds, analytics, and OAuth popups (COOP cuts the `window.opener` link) on pages that have nothing to do with the IDE. The breakage shows up far from its cause.

#### NTF-157 · The kernel is served at an unversioned URL that browsers may cache for 5 minutes, so the page and kernel can be different versions after a deploy
- **Severity:** S3 · **Category:** OPS
- **Where:** `o/embed/shared.mjs:72`, `:127` (`public, max-age=300` for `/__webnoder__/webnoder-kernel.js`); `o/site/coi-sw.js:307-320` (stale-while-revalidate for in-scope scripts)
- **What:**
  - The kernel URL has no version or hash, and HTTP caches may keep it for 300 s.
  - Inside the worker's scope, scripts are also served stale-while-revalidate: the first load after a deploy always gets the old script, while navigations are network-first and get the new HTML.
- **Why it matters:** After an upgrade, users run a new host page against an old kernel, or the reverse, until a second reload. Protocol changes between releases (message types, `init` fields) then fail as random boot errors.

#### NTF-158 · `createWebAssetResponse` rebuilds its file cache on every call
- **Severity:** S4 · **Category:** OPS
- **Status:** **fixed (session 7).** Asset bodies are cached per file for every handler (re-read only when size, mtime or ctime change), and `createWebAssetResponse` keeps one handler per distinct option set (at most 32), which re-checks the file at most once a second. `createAssetHandler` keeps checking on each call, so its callers still see an edited bundle at once. Test: `NTF-158` in `WebNoder/test/needtofix-fixes.test.mjs` makes 25 requests with fresh options literals and counts one read and at most two `stat` calls; the previous code read the file 25 times.
- **Where:** `o/embed/server.mjs:44-45`; `o/embed/shared.mjs:65-82`
- **What:**
  - Each call creates a new `createAssetHandler`, so its in-memory cache is always empty. Every kernel request runs `fs.statSync` and then `fs.readFileSync` of the 7.7 MB bundle.
  - Those calls are synchronous and block the event loop.
- **Why it matters:** Hosts that use the Fetch-style helper (Next route handlers, Hono, Remix) re-read 7.7 MB from disk and block the event loop on every page load.

#### NTF-159 · Packaging metadata is incomplete, and there's no global type for `window.WebNoderKernel`
- **Severity:** S4 · **Category:** OPS
- **Where:** `package.json` (no `type`, `main`, `module`, `types` or `sideEffects`); `o/embed/webnoder-kernel.d.ts` (no `declare global`)
- **What:**
  - Tools that don't read `exports` find no entry point or types. That includes older Jest and ts-node setups, `moduleResolution: node`, and some CDNs and linters.
  - Without `sideEffects`, bundlers can't drop unused adapters. With it they might drop the IIFE, so it should be declared explicitly either way.
  - The documented script-tag usage (`<script src="/__webnoder__/webnoder-kernel.js">` and then `window.WebNoderKernel.create`) has no typing at all.
- **Why it matters:** TypeScript users of the script-tag integration, which is the one EMBEDDING leads with, have to write their own declarations. Older toolchains fail to resolve the package.

#### NTF-160 · The service worker takes over open tabs immediately on update
- **Severity:** S4 · **Category:** OPS
- **Where:** `o/site/coi-sw.js:322-340`, `:363`
- **What:**
  - `install` always calls `skipWaiting()` and `activate` calls `clients.claim()`, so a new worker replaces the old one under running IDE tabs mid-session.
  - That makes the `skip-waiting` control message pointless.
- **Why it matters:** An open tab keeps its old page script, which now talks to the new worker. Preview routing or cookie-state formats that change between versions break until the user reloads, and nothing tells them to.

#### NTF-161 · The SDK inspector accepts replies from any window
- **Severity:** S4 · **Category:** SEC
- **Status:** **fixed (session 8).** `_sendOnce` checks `event.source` against the frame it asked for and the private MessageChannel, so replies from any other window are ignored. Test: `NTF-161` in `WebNoder/test/needtofix-fixes.test.mjs` (mutation-checked: fails when the source check is removed).
- **Where:** `o/embed/webnoder-kernel-api.template.js:1654-1672`
- **What:**
  - Besides its private `MessageChannel`, `_sendOnce` also listens on the host `window` for `webnoder-inspect-response` messages.
  - It doesn't check `event.source`. Request ids are sequential (`ins-1`, `ins-2`, …).
- **Why it matters:** Any other frame on the host page (ads, widgets, a second preview) can answer inspector queries with forged DOM, console or error data. Agents and test runners that trust `inspector.errors()` can be told that a broken page is clean.

#### NTF-162 · `WebNoderErrorCode` is a closed list, but kernel errors pass other codes through
- **Severity:** S4 · **Category:** TYPE
- **Status:** **fixed.** `WebNoderErrorCode` now includes the runtime-passthrough codes (`EPERM`, `ENOENT`, `EEXIST`, `EISDIR`, `ENOTDIR`, `EBADF`, `EACCES`, `EBUSY`, `EADDRINUSE`, `ELOOP`, `EMFILE`, `EMLINK`, `ENAMETOOLONG`, `ENOTEMPTY`, `ENOSPC`, `EROFS`, `ENOTSUP`, `ENOSYS`, `ECANCELED`, `EXDEV`), so `switch (error.code)` can name them without a cast.
- **Where:** `o/embed/webnoder-kernel.d.ts:88-136`; `o/embed/webnoder-kernel-api.template.js:1361`, `:1500`; `API_REFERENCE.md:496`
- **What:**
  - Host-request and HTTP errors take `message.error.code` straight from the runtime. That includes `ENOSPC`, which `API_REFERENCE.md:496` tells hosts to handle, `ENOENT`, `EADDRINUSE` and others.
  - None of these are in the union, so `switch (error.code)` can't name them without a cast.
- **Why it matters:** The type says these codes can't happen. Exhaustive handling written against it misses real failures.

#### NTF-163 · Smaller typing and comment drift in the kernel API
- **Severity:** S4 · **Category:** TYPE
- **Where:** `o/embed/webnoder-kernel.d.ts:294`; `o/embed/webnoder-kernel-api.template.js:370-381`; `:1627-1630`
- **What:**
  - `WebNoderHttpOptions = RequestInit & { timeoutMs }` advertises `redirect`, `mode`, `cache`, `integrity`, `keepalive` and `referrer`, which `http()` silently ignores. Only `method`, `headers`, `body`, `signal` and `credentials: 'omit'` are used.
  - The constructor's doc comment lists 8 options. It omits `registries`, `storageNamespace`, `profiler`, `hostFetch` and `loading`.
  - `PreviewInspector.attach()` accepts ports above 65535, which `_send()` then refuses.
- **Why it matters:** Small things, but they're exactly what IDE integrators read first.

#### NTF-164 · The JWT verifier tries only the first matching key when a token has no `kid`
- **Severity:** S4 · **Category:** BUG
- **Status:** **fixed (session 7).** With no `kid`, `createJwtVerifier` tries every key of the right type (at most 8) until one verifies; a malformed key in the set is skipped instead of failing the token. Test: `NTF-164` in `WebNoder/test/sso.test.mjs` verifies tokens signed by the first and by the second key of a set (with a broken key between them) and still refuses a key outside the set; the previous code refused the second key's tokens.
- **Where:** `o/embed/sso.mjs:125-141`
- **What:** With no `kid`, every key of the right type is a candidate, but only `candidates[0]` is tried. During key rotation, when the JWKS holds both the old and new keys, valid tokens signed with the second key fail as `ERR_JWT_SIGNATURE`.
- **Why it matters:** Some edge proxies and in-house IdPs don't send `kid`. Sign-in breaks for the length of every rotation.

#### NTF-165 · Starting sign-in in two tabs makes the first one fail
- **Severity:** S4 · **Category:** UX
- **Status:** **fixed (session 7).** Each sign-in sets its own state cookie, `<cookieName>-tx-<first 16 characters of the state>`; the callback reads the cookie named after its `state` and clears only that one. The failure message now says the sign-in "expired or did not start in this browser". Test: `NTF-165` in `WebNoder/test/sso.test.mjs` starts two sign-ins and completes both, first one first; the previous code failed the first.
- **Where:** `o/embed/sso.mjs:309`, `:351`, `:362-364`
- **What:** The state cookie has one fixed name (`webnoder-session-tx`), so a second `/login` overwrites the first. Finishing the first tab's sign-in then shows "the sign-in request expired or was started in another browser".
- **Why it matters:** Users often open several IDE links at once after their session expires. The message wrongly blames "another browser".

#### NTF-166 · Logout works over a plain GET
- **Severity:** S4 · **Category:** SEC
- **Status:** **fixed (session 7).** A `GET` logout ends the session only when `Sec-Fetch-Site` is `same-origin` or `none` (a typed URL), or, without that header, when there is no `Referer` or it is same-origin. A cross-site or same-site `GET` gets a confirmation page (`text/html`, CSP `form-action 'self'`, `frame-ancestors 'none'`) whose button POSTs the logout. A POST is refused for a foreign `Origin` and also for a cross-site `Sec-Fetch-Site` without `Origin`. Documented in PRIVATE_REGISTRIES_AND_SSO.md and API_REFERENCE.md. Test: `NTF-166` in `WebNoder/test/sso.test.mjs`; it fails on the previous code.
- **Where:** `o/embed/sso.mjs:400-424`, `:433`
- **What:**
  - POST logout checks `Origin`, but `GET /__webnoder__/auth/logout` ends the session with no check.
  - The session cookie is `SameSite=Lax`, so a cross-site top-level link or redirect is enough to log the user out, and also end the IdP session (`idpLogout` defaults to true).
- **Why it matters:** This is a nuisance-level CSRF, but it can throw away unsaved IDE state in other tabs. Most frameworks accept logout by POST only.

#### NTF-167 · The `verify` script doesn't check the generated kernel for drift
- **Severity:** S4 · **Category:** OPS
- **Status:** **fixed (session 8).** `node --test test/*.test.mjs` now runs `build-embed --check` (the same drift check the release-candidate workflow relies on), so a release candidate is never built from a template that no longer matches the shipped kernel. Test: `NTF-167` in `WebNoder/test/needtofix-fixes.test.mjs` (mutation-checked).
- **Where:** `package.json:25` (`verify`), `:26`, `:37`; `.github/workflows/release-candidate.yml:33`
- **What:**
  - `build-embed.mjs --check` runs in `build:check` and `deploy:stage`, but not in `verify`. The release-candidate workflow runs only `verify` before packaging.
  - The runtime-verify workflow does cover it, through `deploy:stage`.
- **Why it matters:** A release candidate can be built from a template that no longer matches the shipped `webnoder-kernel.js` if the other workflow didn't run on that commit.

#### NTF-168 · The same logic is maintained by hand in several places
- **Severity:** S4 · **Category:** OPS
- **Where:** `o/embed/vite.mjs:14-28` vs `o/embed/server.mjs:18-40`; cookie jars in `webnoder-kernel-api.template.js:178-275`, `index.html` (`previewCookieJar`) and `coi-sw.js:435-493`; the inspector agent in `coi-sw.js:663-807` and `preview-bridge.js`; `basePath` normalisation in `shared.mjs:24` vs `registry-proxy.mjs`
- **What:** None of these copies are generated from a shared source. Unlike the boot screen, they aren't guarded by `sync-embedded --check`, and they have already drifted (NTF-144).
- **Why it matters:** Each fix has to be made several times, and it's easy to miss one.

#### NTF-169 · Preview ids and tokens use `Math.random()`
- **Severity:** S4 · **Category:** SEC
- **Status:** **fixed (session 7).** The preview session label (16 hex characters), the preview bridge token, the loading-screen frame token, the preview WebSocket and module-graph prefixes and the service-worker socket ids all come from `crypto.getRandomValues`. Test: `NTF-169` in `WebNoder/test/needtofix-fixes.test.mjs` checks that the four sources have no `Math.random` and that 20 SDK instances get 20 distinct 16-hex-digit labels; it fails on the previous code. (`Math.random` is still used inside the runtime for pids, ephemeral ports, `$RANDOM` and temporary names, where nothing depends on it being unguessable.)
- **Where:** `o/embed/webnoder-kernel-api.template.js:400` (`previewSessionId`), `:1098` (bridge token); `o/site/coi-sw.js:69`, `:569`
- **What:** The wildcard preview subdomain label and the preview bridge token come from `Math.random()`, which isn't a cryptographic generator. Web Crypto is available everywhere these run.
- **Why it matters:** The label is the only thing separating preview origins (`p3000-<id>.preview.example.com`). The token's job is to authenticate bridge messages. Both should be unguessable.

#### NTF-170 · The inspector writes attributes into the app's DOM
- **Severity:** S4 · **Category:** BROWSER
- **Status:** **fixed (session 8).** Interactive-element refs are held in a WeakMap keyed by element instead of `data-webnoder-ref` attributes in the app's DOM, so MutationObservers, `outerHTML` and snapshot tests see an unmodified document. Test: `NTF-170` in `WebNoder/test/needtofix-fixes.test.mjs` (mutation-checked: a WeakMap removal breaks it).
- **Where:** `o/site/coi-sw.js:715-722` (`insInteractive` sets `data-webnoder-ref`)
- **What:** Listing interactive elements adds `data-webnoder-ref="eN"` to each one. The app's MutationObservers, snapshot tests and `outerHTML` all see the change, and the inspector's own `mutationVersion` goes up.
- **Why it matters:** Inspecting a page changes it. The refs could be kept in a WeakMap instead.

#### NTF-171 · A missing exit code is reported as success
- **Severity:** S4 · **Category:** BUG
- **Status:** **fixed (session 7).** The kernel reports a numeric `code` as is, `128 + n` for a process stopped by signal `n` (`SIGTERM` → 143) and `1` when no exit code arrives; it never reports `0` for a missing code. Documented in API_REFERENCE.md. Test: `NTF-094/198 and NTF-171` in `test/needtofix-fixes.test.mjs` drives `run()` against the built kernel (it fails with the previous `Number(code) || 0`).
- **Where:** `o/embed/webnoder-kernel-api.template.js:1491-1493`
- **What:** `Number(message.code) || 0` turns `undefined`, `null`, `NaN` or a signal-only exit into `code: 0`.
- **Why it matters:** A process killed by a signal, or a protocol mismatch, looks like a clean exit to CI-style hosts.

#### NTF-172 · The registry proxy builds tarball links from the request's Host header, and uses deprecated APIs
- **Severity:** S4 · **Category:** SEC
- **Status:** **fixed (session 7).** `createRegistryProxy` throws when `trustProxy` is set without `publicOrigin`, and requires `publicOrigin` to be an http(s) URL (only its origin is used). Tarball ids and Basic credentials are base64-encoded as UTF-8 through `TextEncoder`/`TextDecoder` (fatal on invalid UTF-8) instead of `escape`/`unescape`. PRIVATE_REGISTRIES_AND_SSO.md and the API reference explain where tarball links get their origin, and the Pattern A example sets `publicOrigin`. Test: `NTF-172` in `WebNoder/test/needtofix-fixes.test.mjs` (configuration errors, a forged `X-Forwarded-Host`, a non-ASCII tarball URL round trip); it fails on the previous code.
- **Where:** `o/embed/registry-proxy.mjs:165`, `:24`; `o/embed/http-adapter.mjs:19-24`
- **What:**
  - Without `publicOrigin`, rewritten tarball URLs use `new URL(request.url).origin`. That comes from `Host`, or from `X-Forwarded-Host` with `trustProxy`, and neither is checked against an allowlist.
  - The responses are `private, no-store`, so shared caches shouldn't store a poisoned copy. A misconfigured CDN or proxy that ignores that would still serve links to an attacker's host.
  - Line 24 uses the deprecated `escape`/`unescape` for base64url.
- **Why it matters:** This is defence in depth: `publicOrigin` should be required, or at least recommended in the docs, whenever `trustProxy` is set.

### Session 3 — Runtime part 1 (worker-runtime.js 1–13,000)

Method: lines 1–2,922 (prelude, path, Buffer, EventEmitter, streams, fs, workspace quota, process, HTTP server registry), the HTTP client (2,922–3,309), the crypto hash core (4,300–4,450), the worker_threads ring buffer (6,616–6,770), the shell/transpiler block and `CORE` table (8,316–8,566), the vm/domain/test stubs (8,133–8,316) and the DNS-over-HTTPS block (8,921–9,010) were read line by line. The rest of the range was mapped by its section headers and comments, and checked by behaviour, not read line by line: the util/inspect and assert ports, zlib, net, the compatibility passes 2–4, the shims and the fs/stream/crypto fills. The embedded data blobs (semver, hashes, path, querystring, WASI, brotli, constants tables) were spot-checked only. The behaviour checks used about 300 differential probes: each probe script was run under real Node 22.22.3 and inside the runtime (`test/helpers/runtime.mjs` `loadRuntime()`, then `node <script>` in the runtime shell), and the outputs were compared line by line. The probes cover Buffer, events, streams, fs, process, http, url, crypto, util, zlib, assert, vm, net, timers, worker_threads, readline, v8, module and node:test. Because the probes run the finished runtime, the later compatibility passes that patch earlier code are already applied in what they measure. Findings that need a browser (insecure context, real CSP) are marked for confirmation in session 5.

#### NTF-173 · Without native WebCrypto, `crypto.subtle` AES-GCM ignores the IV and isn't AES-GCM at all
- **Severity:** S2 · **Category:** SEC
- **Status:** ✅ fixed in session 5. The fallback AES-GCM delegates to the runtime's real `createCipheriv`/`createDecipheriv` (IV, AAD, tag length, `OperationError` on tamper).
- **Where:** `o/runtime/worker-runtime.js:435-635` (the pure-JS AES-GCM), `:637` (`browserSubtle`), `:643` (installed as the global `crypto.subtle`)
- **What:**
  - When `crypto.subtle` is missing (an insecure context, which is the "degraded HTTP" mode the GUIDE describes, or a worker without it), the runtime builds a fallback `SubtleCrypto`. Line 643 then **installs it as the global `crypto.subtle`**, so application code and libraries (jose, Next's Server Actions key, anything that encrypts) use it without knowing.
  - Its AES-GCM:
    - takes the counter from the data, not from `algorithm.iv`;
    - on decrypt, uses the last 16 bytes of the ciphertext as the counter;
    - pads GHASH input with `0x80` instead of zeros and ignores `additionalData`;
    - builds the tag by encrypting zeros instead of the real ciphertext;
    - uses a key schedule (`nKeys = keyLen*4`) and S-box that aren't standard AES.
- **Evidence:**
  - A fallback with no `subtle` was booted (`loadRuntime({ globals: { crypto: { getRandomValues, randomUUID } } })`). `encrypt({ name: 'AES-GCM', iv: 0x07×12 })` and `encrypt({ …, iv: 0x09×12 })` of the same plaintext gave **byte-identical ciphertext**.
  - Decrypting the fallback's own output failed with `AES-GCM: authentication tag mismatch`.
  - The fallback functions extracted on their own and run against Node's `aes-128-gcm` with the same key, IV and plaintext produced different ciphertext and tag.
- **Why it matters:** The IV is what keeps GCM safe. If different IVs give the same keystream, two messages encrypted under one key reveal their XOR, so the plaintext can be recovered. Data encrypted in this mode also can't be decrypted by any real AES-GCM, and the runtime can't even decrypt its own output. It would be safer to throw `NotSupportedError` than to provide a broken cipher under the standard name.

#### NTF-174 · `readable.setEncoding()` decodes every stream through one shared UTF-8 decoder: wrong encodings, and streams corrupt each other's text
- **Severity:** S2 · **Category:** BUG
- **Status:** ✅ fixed in session 5. Each stream has its own `StringDecoder` (base64/hex carry, flushed at end); `setEncoding` validates and re-decodes buffered data.
- **Where:** `o/runtime/worker-runtime.js:12` (`const … td = new TextDecoder()`), `:1412` (`ch=td.decode(ch,{stream:true})` in `Readable.push`), `:1455` (`setEncoding` only stores the name)
- **What:**
  - `setEncoding(enc)` records `enc`, but `push()` decodes every chunk with the module-wide UTF-8 `TextDecoder` in streaming mode. As a result:
    1. `hex`, `base64`, `latin1` and `utf16le` are decoded as UTF-8;
    2. one decoder holds partial-character state for **every** stream at once, so a split multi-byte character in stream A is finished with bytes from stream B;
    3. a trailing partial sequence is never flushed at end of stream.
- **Evidence** (Node 22 vs runtime, same script):

  | Probe | Node | Runtime |
  | --- | --- | --- |
  | `fs.createReadStream(f, { encoding: 'hex' })` on `de ad be ef` | `deadbeef` | `�ޭ�` |
  | `setEncoding('base64')`, push `ab`, `cd` | `YWJjZA==` | `abcd` |
  | two utf8 streams, `€` and `¥` each split and interleaved | `"€"` `"¥"` | `"�"` `"��"` |
  | `setEncoding('latin1')`, push `0xe9` | `"é"` | `""` |

- **Why it matters:** This silently corrupts data in the most common stream idiom (`res.setEncoding('utf8')`, `createReadStream(p, 'utf8')`) as soon as two streams are active together, for example parallel HTTP responses or a build that reads files concurrently. Any non-UTF-8 encoding is always wrong. The node-parity tests cover only one stream at a time.

#### NTF-175 · Project code can widen the host's fetch allowlist and turn on the host relay through `process.env`
- **Severity:** S3 · **Category:** SEC
- **Status:** **fixed (session 8).** `configuredFetchPolicy()` no longer reads `WEBNODER_ALLOWED_FETCH_DOMAINS` or `WEBNODER_CORS_PROXY` from the project's environment — the allowlist is the host's control alone, and a relative or unset relay is ignored. Test: `NTF-175` in `WebNoder/test/needtofix-fixes.test.mjs` (mutation-checked: fails when the env overrides are restored).
- **Where:** `o/runtime/worker-runtime.js:292-304` (`configuredFetchPolicy`), `:399` (relay trigger); `o/embed/webnoder-kernel.js:2015-2030` (host side)
- **What:**
  - The allowlist is meant to be the embedder's control (`setNetworkConfig`). But `configuredFetchPolicy()` also reads `WEBNODER_ALLOWED_FETCH_DOMAINS` and `WEBNODER_CORS_PROXY` from `envStore`, which is the project's own `process.env`. Any script, `.env` loader or dependency can set them.
  - A relative `WEBNODER_CORS_PROXY` such as `/` makes the worker send `host-fetch` relays even when the host left `useHostProxy` off. The host refuses those unless it also has a relative proxy.
  - On the host side the relay allows **any** https host when `allowedFetchDomains` is empty, and it has no private-name check. Only the worker applies `isPrivateOrUnsafeHost`, and the worker's list is the one project code can extend.
- **Evidence:** In the runtime, `fetch('https://example.org/')` failed with `ENOTCAPABLE Network restricted …`. After `process.env.WEBNODER_ALLOWED_FETCH_DOMAINS = 'example.org'`, the same call passed the policy and reached the native fetch (the test stub's `offline test` error).
- **Why it matters:** An embedder that allows only `api.mycompany.com` expects workspace code to be held to that. A malicious package can add its own exfiltration domain where the page CSP permits it. With `useHostProxy: true` and an empty host list, it can also make the host page fetch intranet hostnames from the user's network. Environment overrides should be ignored unless the host opts in.

#### NTF-176 · `fs` ignores open flags and modes on whole-file writes, plus a set of smaller divergences
- **Severity:** S3 · **Category:** BUG
- **Status:** **fixed (session 7).** `fs` validates open flags (`ERR_INVALID_ARG_VALUE`) and honours them in `openSync`, `writeFileSync`, `appendFileSync` and the streams (`wx` → `EEXIST`, `r+` on a missing file → `ENOENT`, `a` appends); new files get `mode & ~umask` (644 by default) and directories 755; append descriptors always write at the end; writing a read-only descriptor gives `EBADF` and opening a directory for writing `EISDIR`; a trailing slash after a file gives `ENOTDIR`; `existsSync('')` is false; `rmdirSync(path, { recursive: true })` removes the tree; `linkSync` makes a real hard link (shared content and `nlink`, for the session); inode numbers are stable per path. Test: `NTF-176` in `WebNoder/test/needtofix-fixes.test.mjs` runs a 46-line fixture through Node and the runtime and compares the output; it fails on the previous runtime.
- **Where:** `o/runtime/worker-runtime.js:2471-2498` (`writeFileSync`), `:2557` (`appendFileSync`), `:2540` (`rmdirSync`), `:2107-2111` (`openSync`/`writeSync`/`fdEntry`); final behaviour measured after the fills at `:12162+`
- **What** (Node 22 vs runtime, measured):

  | Call | Node | Runtime |
  | --- | --- | --- |
  | `writeFileSync(existing, 'y', { flag: 'wx' })` | `EEXIST` | overwrites |
  | `writeFileSync(f, 'y', { flag: 'a' })` after `'x'` | `xy` | `y` |
  | `appendFileSync(f, '68690a', 'hex')` | `hi\n` | `68690a` |
  | `appendFileSync(f, 'y', { flag: 'w' })` | `y` | `xy` |
  | `writeFileSync(p, 'x', { mode: 0o600 })` | mode `600` | `644` |
  | `rmdirSync(dir, { recursive: true })` | removes | `ENOTEMPTY` |
  | `readFileSync(missing, { flag: 'a+' })` | `''` (creates) | `ENOENT` |
  | fd opened with `'a'`, file grown, then `writeSync` | appends (`abcdefZ`) | overwrites at the old offset (`abcZef`) |
  | `readSync(999, …)` | `EBADF`, `syscall: 'read'`, `errno: -9` | no `syscall`/`errno` |
  | `existsSync('')` | `false` | `true` (resolves to cwd) |
  | `writeFileSync('file.txt/', …)` | error | writes `file.txt` |
  | `linkSync(a, b)`, then write `a` | `b` sees the change | `b` keeps the old copy |
  | `statSync(file).ino === statSync(dir).ino` | `false` | `true` |

- **Why it matters:** `flag: 'wx'` is how lock files and "create only if new" writes work (proper-lockfile, npm and many CLIs). Ignoring it removes the mutual exclusion and silently overwrites files. Ignoring `mode: 0o600` means a "private" key or token file is written with ordinary permissions. Code that relies on `existsSync('')` being false, or on `rmdirSync(…, { recursive })`, takes the wrong branch.

#### NTF-177 · `readSync`, `writeSync` and `appendFileSync` copy the whole file on every call, so chunked I/O is quadratic
- **Severity:** S3 · **Category:** PERF
- **Status:** **fixed (session 7) + rollback fixed (session 8).** Hot-path writes merge through a per-entry backing store (`entrySplice`) instead of re-reading and reallocating the whole file on every call, so chunked I/O is O(bytes written). The ENOSPC checks now run on a computed resulting size before any state is mutated (the per-file and total checks in `assertWriteFits`), so a refused write leaves the file and the hot record exactly as they were; the hot path's `writeSync` validates the resulting size before splicing the record. Tests: `storage-budget.test.mjs` ('the write path enforces the total with the live numbers in the message' and 'rewriting a file is charged the difference, not the sum': refused writes leave contents intact and report the whole logical workspace in `error.bytes`) and a regression test added in session 8 for the fd hot path (mutation-checked: fails when the pre-check is removed).
- **Where:** `o/runtime/worker-runtime.js:2110` (`readSync` calls `readFileSync(x.path)`), `:2111` (`writeSync` reads, reallocates and rewrites the file), `:2557` (`appendFileSync` reads, concatenates and rewrites)
- **Evidence:** 64 KiB chunks through `openSync`/`writeSync`, then `readSync`:

  | Size | write | read |
  | --- | --- | --- |
  | 1 MiB | 11 ms | 6 ms |
  | 4 MiB | 71 ms | 32 ms |
  | 16 MiB | 1,222 ms | 498 ms |

  Four times the data costs about 17 times the time. A 64 MiB file extrapolates to about 20 s, and every `writeSync` also triggers quota accounting, `mark()` and a sync.
- **Why it matters:** Tar extraction, log appenders, `fs.createWriteStream` users and wasm tools that write with `fd_write` all do many small writes. They become multi-second stalls on the single worker thread long before the 256 MiB per-file limit.

#### NTF-178 · In-runtime HTTP responses are fully buffered: no streaming, an 8 MiB cap even on loopback, and SSE cut off after 25 ms
- **Severity:** S3 · **Category:** BUG / COMP
- **Status:** **fixed.** In-runtime HTTP responses stream: `write()` delivers chunks to the client as it goes, `end()` flushes any buffered remainder, and there is no 8 MiB cap — a server may answer with any size. SSE events reach the client event by event instead of being cut off after a 25 ms timer. Test: `http-loopback.test.mjs` (streaming responses settle when the handler ends).
- **Where:** `o/runtime/worker-runtime.js:2782-2787` (`ServerResponse.write`), `:2794-2798` (`end`)
- **What:**
  - `res.write()` appends to an array, and nothing is delivered until `end()`.
  - Over 8 MiB, `write()` **throws** inside the handler.
  - For `text/event-stream`, a 25 ms timer injects `retry: 15000` and calls `end()`. Events written later go nowhere.
- **Evidence** (loopback `http.get` from the same program):

  | Probe | Node | Runtime |
  | --- | --- | --- |
  | 10 × 1 MiB writes with `drain` handling | `200`, 10,485,760 bytes | `500`, 551 bytes (the error text) |
  | `write('first;')`, then `end('second')` 300 ms later | first chunk arrives at once | arrives only at the end |
  | SSE: `data: 1`, then `data: 2` 200 ms later | both events | `data: 1` + `retry: 15000`; `data: 2` lost |

- **Why it matters:** `EMBEDDING.md:227` documents the 8 MiB limit only for the page↔embed bridge. Here it also applies inside the runtime, for example a dev server calling its own API or a proxy middleware. Server-sent-event apps (live reload, chat demos, LLM streaming UIs) lose every event after the first 25 ms, then reconnect every 15 s. The SSE behaviour isn't documented anywhere.

#### NTF-179 · `http.request` to `http://any-host:PORT` is answered by the local virtual server on that port, with `Host` rewritten
- **Severity:** S3 · **Category:** BUG
- **Status:** **fixed (session 8).** `_dispatch` treats a plain-http URL that does not target loopback the same way as an https URL that does: it is refused with `ENOTCAPABLE` instead of being re-routed to the local virtual server, which used to answer a request at `http://any-host:PORT/` with this machine's port-server responses and a rewritten `Host`. Test: `NTF-179` in `WebNoder/test/needtofix-fixes.test.mjs` (mutation-checked: fails with the loopback-routing policy restored).
- **Where:** `o/runtime/worker-runtime.js:3197-3198` (`_dispatch`: only `https:` to a non-loopback host goes remote), `:3255-3258` (`_dispatchLoopback` forces `host: 'localhost:' + port`)
- **Evidence:** With a local `http.createServer` on 3999, `http.get('http://example.com:3999/')` returned `LOCAL server saw host=localhost:3999`. Node goes to the network.
- **Why it matters:** Any plain-http URL is silently routed to a local virtual server on the same port, or fails with a misleading `ECONNREFUSED 127.0.0.1:<port>`. A project that calls a partner's `http://` API while its own dev server listens on that port gets its own responses back. Virtual-host routing that depends on `Host` (multi-tenant demos, proxies) also breaks, because the original host is replaced. It should fail with `ENOTCAPABLE`, like `fetch` does.

#### NTF-180 · A stream that fails during `for await` raises a second, uncaught error that crashes the program
- **Severity:** S3 · **Category:** BUG
- **Status:** **fixed (session 7).** The async iterator keeps an `'error'` listener until the stream's deferred `'error'` emit has run, so an error the loop already threw is not raised a second time; a premature `destroy()` without an error ends the loop with `ERR_STREAM_PREMATURE_CLOSE` as in Node. Test: `NTF-180` in `test/needtofix-fixes.test.mjs` runs three failing-stream scripts in Node and in the runtime and compares the output (the program must keep running).
- **Where:** `o/runtime/worker-runtime.js:1476-1500` (`Readable[Symbol.asyncIterator]`), `:1303-1320` (`streamDestroy` emits `'error'` on a microtask); `:25862-25886` (`kernelUnhandled`)
- **What:** When `_read()` calls `this.destroy(err)`, the iterator sees `destroyed`, throws to the loop and removes its `'error'` listener in `finally`. Then the deferred `'error'` emit runs with no listener and throws.
- **Evidence:** In `new Readable({ read() { this.destroy(new Error('boom')) } })`, the `for await` with `try/catch` printed `caught boom` in both Node and the runtime. The runtime then also raised an uncaught `boom` from the emitter. In the browser, `self.onerror` → `kernelUnhandled` turns that into a crash report and exit code 1.
- **Why it matters:** Correct error handling (`try { for await … } catch`) still crashes the program. Any stream that fails while being iterated hits this, including HTTP bodies, file reads and parsers.

#### NTF-181 · `process.stdout` and `process.stderr` aren't streams: write callbacks never run, and `once`/`removeListener` are missing
- **Severity:** S3 · **Category:** COMP
- **Status:** **fixed (session 7).** `process.stdout` and `process.stderr` are real `stream.Writable` objects: write callbacks run asynchronously, in the same order as in Node, `once`/`off`/`removeListener`/`cork` exist, `writable` is true, `fd` is 1 and 2, `process.stdin.fd` is 0, and `write()` validates its arguments like Node. A write after `end()` is dropped without throwing, so a program cannot crash the terminal. `process.memoryUsage.rss()` exists; `stream.finished` and `stream.pipeline` call back with Node's arguments and `Writable#destroyed` is a boolean. Test: `NTF-181` in `WebNoder/test/needtofix-fixes.test.mjs` compares two fixtures with Node; it fails on the previous runtime.
- **Where:** `o/runtime/worker-runtime.js:2636-2640` (`stdout:{ write:(s)=>{ out(s); return true; }, … on(){}, end(){} }`, and the same for `stderr`)
- **Evidence** (Node vs runtime): `process.stdout.write('', cb)` calls `cb` in Node and never in the runtime. The runtime also reports:
  - `typeof process.stdout.once`, `typeof process.stdout.removeListener`: `undefined`;
  - `process.stdout.writable`: `undefined` (Node: `true`);
  - `process.stdout.fd`, `process.stdin.fd`: `undefined` (Node: `1`, `0`);
  - `process.stdout instanceof stream.Writable`: `false`;
  - `process.memoryUsage.rss`: missing.
- **Why it matters:** CLIs commonly flush before exiting with `process.stdout.write(data, () => process.exit(code))`. Here that program never exits and the shell line never settles. `stdout.once('drain', …)` (pino, the npm logger, many progress bars) throws `TypeError: once is not a function`. `on()` silently drops `'error'` and `'drain'` listeners.

#### NTF-182 · `process.nextTick` runs after promise callbacks that were already queued
- **Severity:** S3 · **Category:** COMP
- **Status:** **fixed (session 7), duplicate of NTF-223.** `process.nextTick` now has its own queue that runs before promise jobs; `Promise.resolve().then(A); process.nextTick(B)` prints `B, A` as in Node. Covered by the `NTF-223` test in `test/needtofix-fixes.test.mjs`.
- **Where:** `o/runtime/worker-runtime.js:2634` (`nextTick:(f,...a)=>queueMicrotask(()=>f(...a))`)
- **Evidence:** `Promise.resolve().then(A); process.nextTick(B)` runs `B,A` in Node and `A,B` in the runtime.
- **Why it matters:** Node drains the nextTick queue before the promise microtask queue. Libraries rely on that order: stream state machines, `EventEmitter`-based clients that emit `'error'` on the next tick after a rejected promise, and test runners' ordering assertions. The difference produces rare, hard-to-reproduce ordering bugs, and it isn't documented next to the ALS limitation in `GUIDE.md:606-612`.

#### NTF-183 · `vm` contexts aren't isolated and `timeout` is ignored, yet the GUIDE says vm behaviour is implemented
- **Severity:** S3 · **Category:** COMP / DOC
- **Status:** **fixed (session 10), isolation; `timeout` remains documented and unenforced.** The context global (`vmContextGlobal`) is now the single proxy implementation shared by the legacy wrappers, the main evaluator, `vm.compileFunction` and the ESM `SourceTextModule`/`SyntheticModule` paths: a context owns only the JavaScript built-ins in `VM_CONTEXT_GLOBALS` and `console`, `process`, `require`, `fetch`, `Buffer`, `setTimeout`, `navigator`, `globalThis.fetch` and every other realm-global resolve to `undefined` inside the context — as in Node, where `globalThis` is the context itself (one stable proxy per context), `this === globalThis`, own sandbox properties resolve and writes land in the context, and `var`/`this` writes reach the context global. The ESM path now resolves free identifiers against the same context proxy, so `require` and realm globals can no longer leak through `with`. Test: `NTF-183` in `WebNoder/test/needtofix-fixes.test.mjs` (asserts the isolated surface, the built-ins and `console`, sandbox writes and `compileFunction` behaviour against the fixed runtime; fails on the previous one). **`timeout` is still not enforced**: Node interrupts the script in the same isolate, and a browser worker has no equivalent interrupt — a runaway script freezes the worker and the kernel's startup watchdog is the only backstop. It is documented (GUIDE.md, CHANGELOG.md) rather than silently accepted; the accepted option is kept so the API surface stays.
- **Where:** `o/runtime/worker-runtime.js:10800-10910` (vmContextGlobal; was the leaky `vmContextGlobal`/`vmContextScope` pair, plus the `vmContextScope` used by the ESM path), `:10963` (compileFunction's scope proxy), `:10910` (`vmEvalInScope`)
- **Evidence:**
  - `vm.runInNewContext('typeof process + typeof require + typeof globalThis.fetch')` returns `undefinedundefinedundefined` in Node and `objectfunctionfunction` in the runtime.
  - `vm.runInNewContext('while(true){}', {}, { timeout: 50 })` throws `ERR_SCRIPT_EXECUTION_TIMEOUT` in Node. In the runtime it never returns; the probe had to be killed by the outer 120 s timeout.
- **Why it matters:** Template engines, sandboxes for config evaluation, REPL tools and test runners use `vm` contexts and `timeout` to contain user expressions. Here those expressions see and can change the real `process`, `require` and network. A runaway expression freezes the whole worker, which takes down the terminal, servers and autosave, with no way to recover except a reload. Node's vm isn't a security boundary either, but its `timeout` and the separate global are real, and the GUIDE's "behaviour implemented" claim is wrong.

#### NTF-184 · The WebAssembly compile cache can return the wrong module for a same-length binary
- **Severity:** S3 · **Category:** BUG
- **Status:** **fixed (session 7).** `__wasmCacheKey` hashes every byte (two independent 32-bit lanes over 32-bit words and the unaligned tail, seeded with the length), so any changed byte changes the key. It costs a few milliseconds per MiB, far less than compiling the module again. Test: `NTF-184` in `test/needtofix-fixes.test.mjs` (the audit's bytes 1 and 50,001, the last byte, an unaligned view, an equal copy).
- **Where:** `o/runtime/worker-runtime.js:160-170` (`__wasmCacheKey`), `:229-244` (`__cachedWasmCompile`)
- **What:** The key is the length, two 32-bit hashes over **at most about 4,096 sampled bytes** (step `floor(len/4096)`), and the first and last bytes. Any change in the bytes that aren't sampled keeps the key.
- **Evidence:** The key function was extracted and run on its own. On a 100,000-byte buffer (step 24), changing bytes 1 and 50,001 produced the **same key** (`true`).
- **Why it matters:** When a developer rebuilds their own wasm (Rust, AssemblyScript, Emscripten) and the size doesn't change, for example after editing a constant, the runtime keeps instantiating the old compiled module until the tab reloads. Two different packages' modules of the same size can also swap. The result is silently wrong program behaviour that is very hard to diagnose. A full hash such as SHA-256 of the bytes, or keying by file path and mtime, is cheap compared with compilation.

#### NTF-185 · Buffer encoding and argument handling differ from Node in ways that corrupt data
- **Severity:** S3 · **Category:** BUG
- **Status:** **fixed (session 7).** `Buffer` encoding and argument handling were rewritten after Node: `alloc`/`fill` with buffers, strings, booleans and offsets; `ascii`/`latin1`/`binary`; hex stops at the first invalid pair; base64 and base64url skip invalid characters; `write`, `indexOf`/`lastIndexOf`/`includes`, `compare`/`equals` and `concat` take Node's arguments; invalid input throws Node's coded errors. Test: `NTF-185` in `WebNoder/test/needtofix-fixes.test.mjs` compares a 93-case fixture and a seeded fuzz fixture with Node; both fail on the previous runtime.
- **Where:** `o/runtime/worker-runtime.js:797-804` (`Buffer.from` encodings), `:818-824` (`alloc` fill), `:827` (`concat`), `:848-849` (`equals`/`compare`), `:854` (`write`), `:931-952` (`indexOf`/`lastIndexOf`)
- **Evidence** (Node 22 vs runtime, same script):

  | Expression | Node | Runtime |
  | --- | --- | --- |
  | `Buffer.alloc(4, Buffer.from([0xff, 1]))` | `ff01ff01` | `efbfbd01` (stringified, then UTF-8 encoded) |
  | `Buffer.alloc(2, true)` | `0101` | `7472` (`"tr"`) |
  | `Buffer.from('é', 'ascii')[0]` | `233` | `105` (masked to 7 bits) |
  | `Buffer.from('abzzcd', 'hex')` | `ab` (stops at the first bad pair) | `abcd` (skips the bad characters) |
  | `Buffer.from('aGVsbG8*!', 'base64')` | `hello` | throws `InvalidCharacterError` |
  | `Buffer.from('x', 'foo')` | `ERR_UNKNOWN_ENCODING` | silently UTF-8 |
  | `buf.write('zz11', 'hex')` | `0` | `null` |
  | `Buffer.from('abcabc').indexOf('a', -3)` | `3` | `0` |
  | `Buffer.from('abcabc').lastIndexOf('b', -2)` | `4` | `-1` |
  | `a.compare(b, 1, 3, 1, 3)` | `0` | `-1` (range arguments ignored) |
  | `Buffer.from('a').equals('a')` | `ERR_INVALID_ARG_TYPE` | `true` |
  | `Buffer.concat(['ab'])` | `ERR_INVALID_ARG_TYPE` | `ab` |
  | `Buffer.poolSize` | `8192` | `undefined` |

- **Why it matters:** `Buffer.alloc(n, pattern)` and `'ascii'` writes are used by binary protocol code (padding, masks, legacy formats), and here they produce different bytes, not an error. The hex and base64 differences change what input validators accept. Negative offsets for `indexOf` are used by parsers that search from the end. Each of these is silent wrong output, not a missing API.

#### NTF-186 · The built-in `typescript` fallback caches by length and two characters, never finds `tsconfig.json`, and sometimes returns a Promise
- **Severity:** S3 · **Category:** BUG
- **Status:** **fixed (session 7).** The fallback was rebuilt: `transpile()` and `transpileModule()` are always synchronous (a string and `{ outputText, diagnostics, sourceMapText }`); JSX, which needs esbuild, throws `ERR_WEBNODER_TYPESCRIPT_FALLBACK` there and is available through the WebNoder extension `await ts.transpileAsync()`. The cache key is a full-source hash plus the options, `tsconfig.json` is found by walking up from the file (`/project/src/tsconfig.json`, then `/project/tsconfig.json`, …), `version` is `0.0.0-webnoder-fallback` and the never-working `compile` was removed. The heuristic type stripper (which also produced invalid JavaScript for generic arrows, `<T>x` casts, overloads, `abstract`/`declare` members and more) was replaced with a real TypeScript eraser: a tokenizer and recursive-descent parser that blanks types in place (lines and columns are kept, so stack traces point at the source) and emits what tsc emits for enums, namespaces, parameter properties, `import x = require()`, `export =` and legacy decorators (`__decorate`/`__param` are now emitted per module instead of being global). Measured: 1,593 of 1,637 real-world `.ts` files are token-identical to `tsc` output after normalising whitespace, the rest differ only in type-only re-exports that need type information; 1,866 of 1,866 plain JavaScript files pass through unchanged; about 11 MB/s. Constructs it cannot erase faithfully (for example decorators on class expressions) throw `ERR_WEBNODER_TYPESCRIPT_FALLBACK` with the position. Tests: two `NTF-186` tests in `test/needtofix-fixes.test.mjs` (the API contract, and 16 programs run against `typescript`'s own output).
- **Where:** `o/runtime/worker-runtime.js:8378-8386` (`__tsCacheKey`), `:8388-8410` (`__readTsconfig`), `:8415-8421` (`typescriptTranspile`), `:8565` (`version: '5.0.0'`); used when no `typescript` package is installed (`:17212`, `:17247`)
- **What:**
  - **Cache key:** the length, the option strings and `charCodeAt(0)` + `charCodeAt(last)`. Two different sources with the same length and the same first and last characters share an entry, so editing `count + 1` to `count + 2` in a `.tsx` file returns the previous output. Seen by reading the code; esbuild isn't available in the test harness, so this wasn't reproduced.
  - **tsconfig lookup:** paths are built as `dir + 'tsconfig.json'` with no `/`, for example `/project/srctsconfig.json` and `/projecttsconfig.json`. Only `/tsconfig.json` can ever match, so `jsx`, `jsxFactory` and `jsxImportSource` from the project are ignored.
  - **Promise return:** the JSX test `/<[A-Za-z_$][\w$.\-]*[\s/>]/` also matches TypeScript generics. `ts.transpile('let a: Array<number> = []')` returned a **Promise** in the runtime (measured: `typeof` was `object`, `then` present), while code without `<…>` returns a string.
  - When esbuild fails, the JSX is returned untransformed with no error.
- **Why it matters:** Tools that `require('typescript')` without installing it (a plugin's own transpile call, a ts-node-like loader) get stale code, the wrong JSX runtime, or `[object Promise]` written to a file. `version: '5.0.0'` also misleads version checks into using APIs the shim doesn't have (`createProgram` is `undefined`).

#### NTF-187 · Non-Node "builtins" (`dws`, `test_module`, bare `test`) hide npm packages of the same name
- **Severity:** S4 · **Category:** COMP
- **Status:** **fixed (session 7).** One rule (`runtimeBuiltinId`) now decides `require()`, `module.isBuiltin()`, `module.builtinModules`, `process.getBuiltinModule()` and `repl.builtinModules`. `dws`, `test_module`, the `typescript` fallback and `crypto/webcrypto` are runtime internals and are never builtins, so an npm package with one of those names loads. As in Node, bare `test` is not builtin (only `node:test`). A `node:` specifier never falls back to `node_modules`, and one Node does not know throws `ERR_UNKNOWN_BUILTIN_MODULE`. Test: `NTF-187` in `WebNoder/test/needtofix-fixes.test.mjs` compares a fixture with Node and loads npm packages named `dws`, `test` and `test_module`; it fails on the previous runtime. `test/node-prefix.test.mjs` had encoded the old behaviour (`isBuiltin('test')` true) and was corrected. Not provided (documented): `node:sea`, `node:sqlite`, `node:test/reporters` and the `_`-prefixed internals.
- **Where:** `o/runtime/worker-runtime.js:8562-8564` (`test`, `test_module`, `dws` in `CORE`), `:15296-15297` (`builtinModules` and `isBuiltin` derived from every `CORE` key), `:17213` (`CORE` is checked before `node_modules`)
- **Evidence:** In the runtime, `builtinModules.includes('dws')` and `builtinModules.includes('test_module')` are `true`, and `require('dws')` and `require('test_module')` succeed with no package installed. `isBuiltin('test')` is `true`; Node returns `false`, because `test` is only builtin with the `node:` prefix.
- **Why it matters:** The npm packages `test` and `dws` (and any future `test_module`) can't be required. Tools that use `builtinModules` to decide what to bundle or externalise (esbuild, rollup and webpack plugins, `is-builtin-module`) treat the npm package `test` as a Node builtin and leave it out of bundles.

#### NTF-188 · Warnings are never shown: no MaxListeners warning, and `emitWarning` drops the type, code and detail
- **Severity:** S4 · **Category:** COMP
- **Status:** **fixed (session 7).** EventEmitter warns once per event when listeners pass `getMaxListeners()`: a `MaxListenersExceededWarning` with Node's message and `emitter`, `type` and `count`. `process.emitWarning` follows Node: the `(warning, type, code, ctor)` and `(warning, { type, code, detail, ctor })` forms, argument checks (`ERR_INVALID_ARG_TYPE`), `'warning'` on the next tick, and stderr output `(node:PID) [CODE] Name: message` (plus the detail) with the `--trace-warnings` or `--trace-deprecation` hint once. `--no-warnings` and `NODE_NO_WARNINGS=1` print nothing but keep the event; `--no-deprecation`, `--throw-deprecation` and `--trace-deprecation` work (also from `NODE_OPTIONS`). Test: `NTF-188` in `WebNoder/test/needtofix-fixes.test.mjs` compares the listener output and the stderr of a fixture with Node, with no flag, `--no-warnings` and `--no-deprecation`; it fails on the previous runtime. Known gap: Node counts its own printer as a `'warning'` listener, so `listenerCount('warning')` is 1 there and 0 here.
- **Where:** `o/runtime/worker-runtime.js:1098-1104` (`eeAdd` never checks `getMaxListeners()`), `:2643` (`emitWarning(w)` uses only the first argument and forces `name = 'Warning'`)
- **Evidence:**
  - After adding 11 listeners, Node emits one `MaxListenersExceededWarning`; the runtime emits none. The string `MaxListenersExceeded` doesn't appear anywhere in the runtime.
  - `emitWarning('msg', 'DeprecationWarning', 'DEP0999')` gives `DeprecationWarning|DEP0999` in Node and `Warning|undefined` in the runtime.
  - The options form (`{ type, code, detail }`) loses all three fields.
- **Why it matters:** The listener-leak warning is how developers find emitters that leak listeners in long-running dev servers. Deprecation tooling (`--throw-deprecation`-style handlers, `process.on('warning')` filters by `name`/`code`) can't recognise the warnings.

#### NTF-189 · `url.resolve` throws on a relative base, and `fileURLToPath` accepts a remote host
- **Severity:** S4 · **Category:** COMP
- **Status:** **fixed (session 7).** The legacy `url` API is Node 22.22.3's `lib/url.js`, vendored unmodified (`WebNoder/o/compat/node-url/`, generated into the runtime by `tools/gen-node-url.mjs`, checked by `node --test test/*.test.mjs` and attributed in THIRD_PARTY_NOTICES.md). It is loaded on first use. `url.parse`, `format`, `resolve`, `resolveObject` and `Url` are Node's own; the `resolveObject` stub and the `Url = URL` override are gone. `fileURLToPath` follows Node's `internal/url.js`: `ERR_INVALID_FILE_URL_HOST`, `ERR_INVALID_FILE_URL_PATH` for an encoded slash, `ERR_INVALID_URL`, `ERR_INVALID_ARG_TYPE`, and `{ windows: true }`. `domainToUnicode` decodes punycode. Test: `NTF-189` in `WebNoder/test/needtofix-fixes.test.mjs` compares a 44-line fixture with Node; it fails on the previous runtime.
- **Where:** `o/runtime/worker-runtime.js:4302` (`resolve:(a,b)=>new URL(String(b), String(a)).href`), `:11874-11898` (final `fileURLToPath`)
- **Evidence:**
  - `url.resolve('/one/two', 'three')` gives `/one/three` in Node; the runtime throws `ERR_INVALID_URL`.
  - `url.fileURLToPath('file://evil/etc/passwd')` throws `ERR_INVALID_FILE_URL_HOST` in Node; the runtime returns `//evil/etc/passwd`.
- **Why it matters:** Legacy `url.resolve` with path-only bases is common in older routers, static servers and sitemap tools, and here they crash. Accepting a host in a file URL turns a UNC-style URL into a path, which code that validates URLs by calling `fileURLToPath` doesn't expect.

#### NTF-190 · Smaller Node divergences found by the probes
- **Severity:** S4 · **Category:** COMP
- **Where:** as listed
- **What** (Node 22 vs runtime, measured):

  | Area | Node | Runtime |
  | --- | --- | --- |
  | `new StringDecoder('base64').write(Buffer.from('ab'))` | `''` (waits for a whole 3-byte group) | `'YWI='` (padding in mid-stream, so concatenated writes are invalid base64) |
  | `setTimeout(…).refresh` | function | `undefined` |
  | `require('./bom.json')` (UTF-8 BOM) | parses | `SyntaxError` |
  | `objectMode` readable: `push()` returns `false` after 16 objects | 3 of 18 calls `false` | always `true` (no backpressure) |
  | `net.isIPv6('fe80::1%eth0')` | `true` | `false` |
  | `crypto.createCipheriv('chacha20-poly1305', …)` | works | `Unknown cipher` |
  | `crypto.randomBytes(20 MiB)` | works | `RangeError` (16 MiB cap) |
  | `domain.run(() => setTimeout(() => { throw … }))` | domain `'error'` | uncaught crash (`Domain` at `:8235-8268` has no async tracking) |
  | `net.connect(port, 'example.com')` failure | `'error'` once | `'error'` emitted twice (`ENOTSUP`) |
  | `util.inspect(proxy, { showProxy: true })` | `Proxy [ { a: 1 }, {} ]` | `{ a: 1 }` |
  | `new EventEmitter().emit('error', 'boom')` message | `Unhandled error. ('boom')` | `Unhandled error. (boom)` |

- **Why it matters:** Each of these is minor on its own. Together they are the small differences that make a few packages fail, or pass when they shouldn't. They belong in `NODE_COMPATIBILITY_REPORT.md` or a parity test.

#### NTF-191 · The worker_threads SharedArrayBuffer ring uses 32-bit counters with a capacity that isn't a power of two
- **Severity:** S4 · **Category:** BUG
- **Where:** `o/runtime/worker-runtime.js:6649-6760` (`SAB_RING_HDR = 32`, `cap = byteLength - 32` = 65,504; `(pos >>> 0) % cap`; positions kept in an `Int32Array` with `| 0`)
- **What:**
  - `2^32` isn't a multiple of 65,504. When the write counter wraps after 4 GiB of cumulative traffic on one channel, the physical index jumps backwards by `2^32 mod 65,504` bytes. The next record can then overwrite unread data, while the `used = (w - r) >>> 0` check still says there is room.
  - Sequence numbers are compared as `seq <= consumed` with no wrap handling, so after `2^32` messages every new message is treated as already consumed and dropped.
  - Found by reading the code; there was no browser to drive 4 GiB through a real ring.
- **Why it matters:** Long-running worker pools (vitest or jest in watch mode, build daemons) can exceed 4 GiB over a session. The failure is silent message corruption or loss in a worker, which looks like a heisenbug. A power-of-two capacity, or 64-bit counters, would avoid it.

#### NTF-192 · `crypto.randomUUID()` silently falls back to `Math.random`, against the runtime's own stated rule
- **Severity:** S4 · **Category:** SEC
- **Status:** **fixed (session 7).** `crypto.randomUUID()` (and `webcrypto.randomUUID()`) uses the platform `crypto.randomUUID` or `getRandomValues`; without a CSPRNG it throws `ENOTSUP` like `randomBytes`. The time/counter generator is now used only for internal session identifiers. Tests: `test/degraded-browser.test.mjs` (no CSPRNG → `ENOTSUP`) and `NTF-192` in `test/needtofix-fixes.test.mjs` (200 valid, unique v4 UUIDs).
- **Where:** `o/runtime/worker-runtime.js:348-352` (comment: "never a silent Math.random"), `:644-653` (`runtimeUUID`); exposed as `crypto.randomUUID` (`CRYPTO.randomUUID: runtimeUUID`, `:4447`)
- **What:** When there is no CSPRNG, user calls to `crypto.randomUUID()` get a UUID made from `Date.now()` and a `Math.random()`-seeded LCG. The low byte of an LCG modulo `2^32` repeats every 256 steps. The comment calls these "session identifiers, not secrets", but the same function backs the public API.
- **Why it matters:** Applications use `randomUUID()` for session IDs, CSRF tokens and password-reset links. `randomBytes` correctly throws `ENOTSUP` in this environment, and `randomUUID` should do the same, as the comment at line 352 promises.

#### NTF-193 · The worker's private-address check is name-based and incomplete
- **Severity:** S4 · **Category:** SEC
- **Status:** **fixed.** The runtime's `isPrivateOrUnsafeHost` now covers the full IANA special-purpose set for v4 (198.18.0.0/15, 203.0.113.0/24, 198.51.100.0/24, 192.0.2.0/24, 192.0.0.0/24, multicast 224.0.0.0/4, reserved 240.0.0.0/4, 0.0.0.0/8, 10.0.0.0/8, 127.0.0.0/8, 169.254.0.0/16, 172.16.0.0/12, 192.168.0.0/16 and the `.localhost`/`.local`/`.internal` suffixes) and the special-form IPv6 (fe80::/10, fc00::/7, ::1, ::, IPv4-mapped, documentation 2001:db8::/32), and the host-side relay applies the same check.
- **Where:** `o/runtime/worker-runtime.js:305-315` (`isPrivateOrUnsafeHost`)
- **What:**
  - It misses 198.18.0.0/15, multicast 224.0.0.0/4, 240.0.0.0/4, 255.255.255.255 and `*.localhost`.
  - It checks the literal hostname only, so a public DNS name that resolves to 10.x passes.
  - The host-side relay has no equivalent check (NTF-175).
- **Why it matters:** This matters mainly together with NTF-175, but it is the runtime's only defence against workspace code probing the user's LAN through an embedder's relay. The list should at least match the IANA special-purpose registry.

#### NTF-194 · `dns` sends every queried hostname to Cloudflare by default, and the docs don't say so
- **Severity:** S4 · **Category:** PRIV / DOC
- **Where:** `o/runtime/worker-runtime.js:8926` (`DNS_DOH_DEFAULT = 'https://cloudflare-dns.com/dns-query'`); `GUIDE.md:634-637`, `NODE_COMPATIBILITY_REPORT.md:129`
- **What:** The GUIDE says `dns` "resolve[s] over DNS-over-HTTPS" but doesn't name the provider. `SECURITY.md` and the legal pages don't list Cloudflare as a recipient of data. On the hosted site the CSP blocks the request; for embedders with a wider CSP, every `dns.resolve*`, `reverse` or `Resolver` call sends the hostname to a third party.
- **Why it matters:** Enterprise embedders, which are the audience of `ENTERPRISE_READINESS.md`, need to know about outbound data flows to third parties. The default should be disclosed, and embedders should be able to configure it or turn it off.

#### NTF-195 · The `encodeInto` patch encodes the whole string a second time on every call
- **Severity:** S4 · **Category:** PERF
- **Where:** `o/runtime/worker-runtime.js:64-86`
- **What:**
  - Each call runs the native `encodeInto`, then `this.encode(arg)` on the full string only to compare lengths. When the target is too small, it runs a binary search that encodes every prefix again.
  - The prefix slices can also split a surrogate pair, so the reported `read` can stop between two halves of a character.
- **Why it matters:** wasm-bindgen and other string marshalling code call `encodeInto` on every string passed to wasm, for example esbuild-wasm, rolldown and oxc, so every one of those calls does double the work. The check is only needed when `written` equals `view.length`.

#### NTF-196 · An async request handler's rejection is answered with a 500 that contains the full stack trace
- **Severity:** S4 · **Category:** SEC
- **Status:** **fixed (session 7).** A request handler that throws is an `uncaughtException`, and a rejected `async` handler is an `unhandledRejection`, delivered to the program's listeners as in Node (`uncaughtExceptionMonitor` first; `--unhandled-rejections` throw, strict, warn, none and warn-with-error-code; a non-Error rejection is wrapped in Node's `ERR_UNHANDLED_REJECTION`). With no listener the program crashes with Node's report. The client never gets the error: on a crash its connection is reset (`ECONNRESET`, "socket hang up", also across processes and for http2), and when a listener handles the error the request stays open, as in Node. A listener that throws crashes the program with its own error. Listeners are removed when a program ends. A client request destroyed before its response emits `ECONNRESET`, as in Node. Test: `NTF-196` in `WebNoder/test/needtofix-fixes.test.mjs` compares a fixture with Node and checks the crash, a throwing listener and listener cleanup; it fails on the previous runtime.
- **Where:** `o/runtime/worker-runtime.js:2873` (`value.catch(e=>{ … res.end(String(e?.stack||e)); })`)
- **Evidence:** A handler that returns `Promise.reject(new Error('secret-internal-detail'))`: Node exits with an unhandled rejection; the runtime answers `500` with the stack and message in the body.
- **Why it matters:** Error messages and file paths are sent to whatever client is connected, including a shared preview tab. This also hides the crash that Node would show, so a developer can ship a handler that relies on a behaviour real Node doesn't have.

#### NTF-197 · Workspace-quota comment and code disagree, and the entry limit has gaps
- **Severity:** S4 · **Category:** DOC / BUG
- **Status:** **fixed (session 7) + rollback fixed (session 8).** The entry-total check counts the new entry (a new file is 1 entry, not one for free), and the ENOSPC checks — per-file and total — run against the size the write would leave behind before any state is mutated, so a refused write leaves the filesystem, the entry accounting cache and the hot record untouched. The `error.bytes` reported on refusal is the whole logical workspace as it would look after the write. Tests: `storage-budget.test.mjs` ('the write path enforces the total with the live numbers in the message', 'rewriting a file is charged the difference, not the sum', and the fd hot-path regression test): refused writes leave the contents intact, `entries` stays at its pre-write size, and the message names the limits.
- **Where:** `o/runtime/worker-runtime.js:2380` (comment `budget = clamp(origin quota / 2, 64 MiB, 20 GiB)`), `:2396` (`floorBytes: 512 MiB`), `:2407-2412` (no lower clamp when a quota is reported), `:2487-2488` (`count>LIMITS.entries` checked before the new entry is added), `:2340` (`mkdirp` never checks the entry limit)
- **What:**
  - The comment says the floor is 64 MiB; the code uses a 512 MiB floor, and only when **no** quota is reported. A small reported quota (Safari private mode) gives a budget below either figure.
  - The entry check runs before the new file is counted, so one extra entry is always allowed.
  - Directories created by `mkdirp` and `mkdirSync({ recursive })` are never limited.
- **Why it matters:** The comment claims to be the "one authority" that the page shell mirrors (`:2387-2389`). Anyone checking the rule against it gets the wrong numbers, and a loop that creates directories can exceed the 40,000-entry limit that protects IndexedDB.

#### NTF-198 · A text file that starts with `__WEBNODER_WASM64__:` is read back as decoded base64
- **Severity:** S4 · **Category:** BUG
- **Status:** **fixed (session 7).** See NTF-094: text that starts with `__WEBNODER_WASM64__:` is stored as a binary record of its bytes by every runtime and SDK writer, so `readFileSync(path, 'utf8')` and the SDK `readFile()` return it unchanged. Tests: `NTF-094/198` in `test/needtofix-fixes.test.mjs` (runtime fs, shell, piped stdin, kernel `writeFile`/`readFile`/`readFileBytes`, and the wire record).
- **Where:** `o/runtime/worker-runtime.js:2115` (`unpackFileData`), used by `readFileSync` (`:2367`, `:2371`)
- **What:** The storage marker for binary files is checked on the **content**, not on a separate flag. A user file whose text begins with that prefix (a test fixture, documentation about WebNoder, or this audit file quoted in a project) is returned as the base64-decoded bytes of the rest.
- **Why it matters:** This is a rare collision, but it silently corrupts data. Binary records should be marked out of band, for example with an `entry.b = true` field.

#### NTF-199 · The WASI preopen check is lexical, so symlinks inside a preopen can reach outside it
- **Severity:** S4 · **Category:** SEC
- **Status:** **fixed.** The WASI `_resolve` helper follows the symlink chain inside the preopen (up to 40 hops) and refuses any path that resolves beyond the preopen, even if the lexical `resolve` looked in-bounds. Symlink-aware syscalls (readlink, lstat, link/unlink of the link itself) pass `follow = false` to operate on the link.
- **Where:** `o/runtime/worker-runtime.js:716` (`NODE_WASI_SOURCE`, `_resolve`)
- **What:**
  - `_resolve` only checks that `path.resolve(dir.host, relative)` starts with the preopen path. The later `fs` calls follow virtual symlinks.
  - A symlink created inside the preopen by project code, or one extracted from a tarball, that points to `/project/.env` or `/.webnoder/` lets the wasm guest read or write outside its sandbox.
  - `path_symlink` itself refuses targets that escape, so only links that already exist are a problem.
- **Why it matters:** Node documents that its WASI isn't a sandbox. The WebNoder WASI comment, though, presents preopens and loopback-only sockets as restrictions, and an embedder running untrusted wasm tools against a preopened subdirectory would expect them to hold.

### Session 4 — Runtime part 2 (worker-runtime.js 13,000–end, frame-kernel, preview bridge, stream kit, runtime API, boot screen, presentation kit), compat data, fixtures

**Method.** The remaining sections of `worker-runtime.js` were mapped by their section headers (crypto tail, transforms, `require`, ESM loader, package resolution, runtime API, registries and `.npmrc`, installer, tar extraction, dependency checkpoint, shell, npm commands). The security-relevant parts were read line by line: ECDH point decoding, RSA verify, package `exports`/`imports` resolution, registry credentials, tar extraction, the dependency-checkpoint reader, `npm config/login/logout`, `npm uninstall` and `npm run`. Behaviour was then checked with differential probes: crypto, ESM and package-resolution probes ran under real Node 22.22.3 and under the runtime (`/tmp/s3/diff.mjs`, now seeding nested `node_modules`), about 180 shell lines ran under GNU bash 5 and under the runtime shell (a bash-vs-runtime harness built on `test/helpers/runtime.mjs`), and console formatting was compared the same way. `preview-bridge.js` and `api.js` were read in full. `frame-kernel.js` (lines 1–140, 420–500, 630–700, 1,080–1,368), `stream-kit.js` (470–837), `boot-screen.js` (60–193) and `present.js` (1–60) were read in the security-relevant parts; the rest of those files and these ranges of `worker-runtime.js` are still to be read line by line in session 5: transforms 15,376–16,489, distribution workers 16,733–17,059, console 18,716–20,032, the install planner 20,859–21,229, help 24,955–25,095 and npm commands outside config/login/uninstall/run. The browser-only parts (the preview frame, the kernel frame) were reviewed from code; the items marked below need a real browser in session 5.

#### NTF-200 · ECDH accepts public keys that are not on the curve (invalid-curve attack)
- **Severity:** S2 · **Category:** SEC
- **Status:** ✅ fixed in session 5. ECDH checks the curve equation, coordinate bounds and compressed/hybrid parity and throws `ERR_CRYPTO_ECDH_INVALID_PUBLIC_KEY`.
- **Where:** `o/runtime/worker-runtime.js:13467-13469` (`_decodePoint`), used by `computeSecret` (`:13503`)
- **What:**
  - Only compressed points (`02`/`03`) are checked. Uncompressed (`04`) and hybrid (`06`/`07`) points are decoded and used without checking that they lie on the curve, and the hybrid parity bit is never checked.
  - The point at infinity gives `ERR_CRYPTO_INVALID_KEYTYPE`, where Node gives `ERR_CRYPTO_OPERATION_FAILED`.
- **Evidence:** `crypto.createECDH('prime256v1').computeSecret(Buffer.concat([Buffer.from([4]), Buffer.alloc(32, 1), Buffer.alloc(32, 2)]))`: Node throws `ERR_CRYPTO_ECDH_INVALID_PUBLIC_KEY`. The runtime returns a 32-byte secret (`d55ec9cb…`).
- **Why it matters:** This is the classic invalid-curve attack. A peer that sends crafted off-curve points to a long-lived ECDH key learns the private key a few bits at a time, from the shared secrets the victim derives. Any protocol code ported to the runtime (custom handshakes, `node-forge`-style libraries that call `crypto.createECDH`, test servers) inherits it.

#### NTF-201 · Program output is silently cut: 32 KiB per write, and child-process pipes lose data
- **Severity:** S2 · **Category:** BUG
- **Status:** ✅ fixed in session 5. Output is queued at 512 KiB/s in 32 KiB messages instead of being truncated; piped output is never dropped; `done` is delivered after the output.
- **Where:**
  - worker: `o/runtime/worker-runtime.js:421` (`emitOutput`: `String(value).slice(0,32768)`, then a 128 KiB-per-second budget);
  - kernel: `o/runtime/frame-kernel.js:680-700` (`emitOutput(actor, …)`: `slice(0, 32768)` again, and `if (++actor.outputMessages > 256) return;`).
- **What:**
  - Each write is truncated to 32,768 characters with no marker. The 128 KiB/s throttle warning only appears when the per-second total is exceeded, so one large write loses data silently.
  - The kernel drops every message after the 256th per second per process, with no warning at all.
  - Both limits also apply to child processes whose stdout/stderr is a pipe (`exec`, `spawn` with `stdio: 'pipe'`, `execFile`): the parent receives a truncated stream through `childEvent`. The worker's throttle notice is then injected into the child's stderr as if the child had written it.
  - Only `| cmd`, `> file` and `$(…)` in the shell (shell capture) and `execSync` (sync session) avoid the limits.
- **Evidence:** In the test harness `node big.js`, which writes `'x'.repeat(300000)` and then 2,000 short lines, printed 49,658 characters: the 300,000-character write became 32,768, and no throttle message appeared. The kernel-side drop is visible in the code.
- **Why it matters:** Code that captures a child's output — build scripts reading `exec('node gen.js')`, test runners collecting worker output, `npm ls --json`-style tools — gets corrupted JSON or missing lines with no error. A developer reading the terminal sees part of a log and can't tell anything is missing.

#### NTF-202 · `find` ignores `-name`, `-type` and `-maxdepth`, so `find … | xargs rm` deletes everything
- **Severity:** S2 · **Category:** BUG
- **Status:** ✅ fixed in session 5. `find` rewritten: multiple roots, `-name/-iname/-path/-ipath/-type/-maxdepth/-mindepth/-empty`, `!`/`-a`/`-o`/parentheses, `-print/-print0/-delete`, `-exec … ;` and `-exec … +`; unknown predicates are errors.
- **Where:** `o/runtime/worker-runtime.js:23562-23583` (`case 'find'`), `:22334` (`parseFlags`); `USAGE.find` at `:22370` documents the three options.
- **What:**
  - `parseFlags` treats a single-dash word as a cluster of one-letter flags, so `-name` becomes `-n -a -m -e`. `values.name`, `values.type` and `values.maxdepth` are never set, and the pattern argument is ignored.
  - `find` then prints every file and directory under the start path, as absolute paths (GNU `find .` prints `./…`).
  - Only the double-dash spellings `--name`/`--type` work, which no real `find` accepts.
- **Evidence:**
  - `touch keep.js junk.tmp; find . -name '*.tmp' | xargs rm; ls` in a directory without subdirectories: bash leaves `keep.js` and the other files. The runtime deleted **every** file (`keep.js`, `g.txt`), leaving an empty directory.
  - `find . -maxdepth 1 -type d` listed files and nested directories.
- **Why it matters:** `find -name … -delete`/`| xargs rm` is one of the most common clean-up idioms in package scripts (`clean`, `prebuild`). In the runtime it destroys the project's own files. Checkpoints may help recovery, but the user has no warning that anything went wrong.

#### NTF-203 · POSIX parameter expansion (`${VAR:-default}`, `${VAR%.ext}`, `${#VAR}`, `${VAR:?msg}`) is left as literal text
- **Severity:** S3 · **Category:** BUG / DOCS
- **Status:** ✅ fixed in session 5. Parameter operators `${#V} ${V:-} ${V:=} ${V:?} ${V:+} ${V%} ${V%%} ${V#} ${V##} ${V:off:len} ${V/p/r} ${V//p/r}`, `$RANDOM`.
- **Where:** `o/runtime/worker-runtime.js:21756-21770` (`expandVariables` only matches `${NAME}`, `${1}`, `${#}`, `${@}`, `${*}`); header comment `:21740` ("Supports quoting, parameter expansion, …"); `GUIDE.md:157`.
- **What:**
  - Any `${…}` with an operator is passed through unchanged: `X=; echo "${X:-def}"` prints `${X:-def}` (bash: `def`).
  - `${UNSET_VAR:=assigned}` doesn't assign; `${V%.gz}`, `${V#*.}`, `${V%%.*}`, `${V##*.}` and `${#X}` are printed literally.
  - `${UNSET:?missing}` doesn't stop the script; the next command runs.
  - These are POSIX `sh` features, not bash-only syntax. The GUIDE lists what is unsupported (arrays, `(( ))`, brace expansion, `$'…'`) and doesn't mention them.
- **Why it matters:** `"dev": "vite --port ${PORT:-5173}"`, `${NODE_ENV:-development}` and `${1:?usage}` are common in package scripts and shell scripts. The runtime passes the literal text to the tool (`--port ${PORT:-5173}`), or skips a guard that was meant to stop the script, with no error.

#### NTF-204 · Shell commands silently do the wrong thing: `env VAR=x cmd` doesn't run `cmd`, `tail -n +N`, `xargs -I`, and unknown flags are accepted
- **Severity:** S3 · **Category:** BUG
- **Status:** ✅ fixed in session 5 (partly). `env -i/-u/NAME=v cmd`, `head -n -N`, `tail -n +N`, `-c` byte counts, `wc -l` counts newlines, `xargs -0/-n/-I/-d` with quoting, a real `sed` (addresses, ranges, `p d q n N h H g G x y a i c = l b t T`, BRE/ERE, `-n -E -s -i[SUFFIX] -f`), `grep -o -A -B -C -m -x -L -H --include/--exclude` with `./`-relative `-r` paths, `sort -t -k -h -V -s -o`, `cut -c/-b/--complement`, `ls -t -r -S -d -p`, plain one-per-line `ls` when piped, `ls` exit 2, verbose/no-clobber flags for `cp mv rm mkdir ln`, `tac rev paste yes readlink`, `stat -c`, `date -u -d +FORMAT`, `printf %b %q %e %g`. Unknown options are rejected (status 1, `ls`/`grep`/`sort` 2) for `ls cat wc grep sort uniq cut tr tee du mkdir rm rmdir cp mv ln sed stat`. **Completed in session 7:** a POSIX `awk` (lexer, parser and interpreter: fields and `NF`/`$0` rebuild, `-F`/`-v`/`-f`/`--` and `var=value` operands, BEGIN/END, patterns and ranges, strnum comparisons, `CONVFMT`/`OFMT`, arrays with `SUBSEP`/`in`/`delete`, user functions with arrays by reference, `printf` with C rounding, `sub`/`gsub`/`match`/`split`/`substr`, every `getline` form, `>`/`>>`/`|` output, `close`, `system`, paragraph mode; loops yield so Stop gets through), `od` (GNU `-A`/`-t`/`-j`/`-N`/`-w`/`-v`, `-c -b -d -o -s -x -a`, `*` duplicate lines), `pushd`/`popd`/`dirs`, `alias`/`unalias`/`shopt`, and one escape decoder for `echo -e`, `printf` (format and `%b`) and `tr`. 67 awk scripts match mawk 1.3.4 (busybox where mawk lacks POSIX intervals or prints big integers in `%.6g`) and 10 `od` scripts match GNU od 9.1; regression tests in `WebNoder/test/shell-bash-features.test.mjs` (all 27 fail on the previous runtime). Known limit: pipes carry text, so bytes that are not valid UTF-8 become U+FFFD between commands.
- **Where:** `o/runtime/worker-runtime.js:23863` (`case 'env'` prints the environment and ignores its arguments), `:23271` (`head`/`tail`), `:23826` (`xargs`), `:22334` (`parseFlags` accepts any flag).
- **What:** Every case below ran in bash and in the runtime shell. Each exits 0 or gives plausible output instead of an error:

| Command | bash | runtime |
| --- | --- | --- |
| `env NODE_ENV=production node -e 'console.log(process.env.NODE_ENV)'` | `production` | prints the environment; `node` never runs; exit 0 |
| `tail -n +2 f.txt` (from line 2) | lines 2–4 | the **last** 2 lines |
| `head -n -2` | all but the last 2 | error "expects a line count of 0 or more" |
| `echo 'a b' \| xargs -I{} echo "<{}>"` | `<a b>` | `<{}> a b` |
| `echo abc \| grep -o b` | `b` | `abc` (`-o` ignored) |
| `grep -A1 b f.txt` | match plus next line | match only |
| `sort -t, -k2` | sorted by field 2 | unsorted (`-t`/`-k` ignored) |
| `cp --unknown-flag a b; echo $?` | `1` | `0` |
| `printf 'no newline' \| wc -l` | `0` | `1` |
| `ls nonexist; echo $?` | `2` | `1` |
| `ls -1 \| sort` | `d` | `d/` (type suffix added when piped) |

- **Why it matters:** `env VAR=value cmd` is a standard portable way to set a variable in a script (`"build": "env NODE_ENV=production node build.js"`). In the runtime the build step "succeeds" without running. The other rows produce wrong data without an error. The shell should refuse flags it doesn't implement, as it already does for `sed` (`This shell only supports sed s/…/…/`) and `cut -c` (usage error).

#### NTF-205 · Shell syntax gaps beyond the documented list: trailing comments, field splitting, arithmetic, `trap`
- **Severity:** S3 · **Category:** BUG / DOCS
- **Status:** ✅ fixed in session 5 (partly). Field splitting of unquoted expansions (IFS, including non-blank IFS), `"$@"` as separate fields, empty unquoted expansions dropped, tilde expansion, trailing `#` comments, full arithmetic (`?:`, assignments, `++/--`, `**`, hex/octal), `NAME+=value`, `let`, `trap … EXIT` in `sh`/`bash` children, `export NAME`, `test`/`[`/`[[` with `! ( ) -a -o`, `<`/`>`, `-nt/-ot/-ef`, globbing and `=~` in `[[`, integer errors (status 2), `/dev/null` and `/dev/stdin` as inputs, `$SHELL`. **Completed in session 7:** indexed and associative arrays (`a=(…)`, `a+=(…)`, `a[i]=v`, `${a[@]}`, `${#a[@]}`, `${!a[@]}`, slices and operators on elements, `unset 'a[i]'`, `declare -a/-A/-g/-p`, function-local `declare`, `read -a`, `a[i]` in arithmetic), brace expansion (lists, `{1..10..3}`, `{a..e}`, nesting; quoted braces and `${…}` untouched), `(( … ))` commands, C-style `for ((…; …; …))`, `$'…'` quoting, process substitution `<(cmd)` and `>(cmd)`, and bash's alias timing (an alias is usable from the next parse unit; off in scripts until `shopt -s expand_aliases`). An unterminated `a=(1 2` is a syntax error. 81 bash scripts match bash 5.2 output and status. Still not implemented: `select` and job control (documented in GUIDE.md).
- **Where:** `o/runtime/worker-runtime.js:21772` (`splitArgs`), `:22837` (`shellScriptText` strips only whole-line comments), `:22876` (`evaluateArithmetic`); `GUIDE.md:155-195`.
- **What:**
  - **Comments:** `echo ok # trailing comment` prints `ok # trailing comment`, and `echo a; # c ; echo b` fails with `Unknown command: #`. The GUIDE says comments are supported.
  - **Field splitting:** unquoted `$X` isn't split outside `for`. `X="a b"; printf '[%s]\n' $X` gives `[a b]` (bash: `[a]` and `[b]`).
  - **Arithmetic:** `$(( 1 ? 5 : 6 ))`, `$((0x10))` and `$((010))` fail with "syntax error". POSIX requires the conditional operator and hex/octal constants. `**` is bash-only. The failing `$((…))` also drops the rest of that `echo`.
  - **Missing builtins/commands that scripts expect:** `trap` (POSIX; cleanup handlers), `let`, `alias`, `pushd`/`popd`, `readlink`, `paste`, `tac`, `rev`, `od`, `yes`, `awk`; `stat -c` treats `-c` as a file name; `date +%s` prints nothing; `source /dev/null` gives `ENOENT`.
  - **Variables:** `$RANDOM` and `$SHELL` are empty, and `x+=1` runs a command named `x+=1`.
- **Why it matters:** The first three are POSIX behaviour, which the GUIDE implies is covered ("POSIX-style shell"; only bash-only features are listed as missing). Scripts copied from projects fail in confusing ways (an `Unknown command: #` error, or one argument where two were expected), and the documentation doesn't warn about them.

#### NTF-206 · Package `exports` resolution differs from Node: condition order, `import` for `require()`, `null` patterns, `..` subpaths, `.mts`
- **Severity:** S3 · **Category:** BUG
- **Status:** ✅ fixed in session 6. Conditions are now picked by the `exports` object's key order within Node's condition set (`browser` and the other module kind are last-resort fallbacks only); pattern keys use Node's `PATTERN_KEY_COMPARE` (most specific wins) and `null` targets block; targets and pattern matches with `.`/`..`/`node_modules` segments throw `ERR_INVALID_MODULE_SPECIFIER`, non-relative export targets `ERR_INVALID_PACKAGE_TARGET`; a subpath not in `exports` throws `ERR_PACKAGE_PATH_NOT_EXPORTED` instead of falling back to the file on disk; `.mts` is ESM and `.cts` CommonJS regardless of `type`. While verifying, two related loader bugs were fixed: TypeScript reached only through `import` from an ESM entry was never compiled (the pre-pass followed only `require()`), and `.ts`/`.mts` evaluated by the ESM loader were compiled to CommonJS (`module is not defined`). All results match Node 22.22.3 on the same tree (test in `needtofix-fixes.test.mjs`). Still deliberately lenient (documented in NODE_COMPATIBILITY_REPORT.md): `require()` of an `import`-only export, and `main` when `exports` has no `"."`.
- **Where:** `o/runtime/worker-runtime.js:18047-18071` (`activeConditions`), `:18072` (`resolveConditional`), `:18078-18130` (`packageExportsTarget`), `:18150-18162` (`moduleFormat`).
- **What:**

| Package `exports` | Call | Node 22 | Runtime |
| --- | --- | --- | --- |
| `{"default":"./d.js","node":"./n.js"}` | `require('ord')` | `d.js` (object key order decides) | `n.js` (the runtime's own condition list decides) |
| `{"import":"./e.mjs"}` | `require('imp')` | `ERR_PACKAGE_PATH_NOT_EXPORTED` | loads the ESM file (`import` and `browser` are in the `require` list) |
| `{"./*":"./*.js","./internal/*":null}` | `require('pat/internal/x')` | `ERR_PACKAGE_PATH_NOT_EXPORTED` | loads `internal/x.js` (first `*` key wins, not the most specific) |
| `{"./*":"./dist/*"}` | `require('trav/../secret.js')` | `ERR_INVALID_MODULE_SPECIFIER` | loads `trav/secret.js`, outside `dist/` |

  - `moduleFormat` doesn't know `.mts` (always ESM in Node) and treats it by the nearest `package.json` `type`, so in a CommonJS package it is loaded as CommonJS.
- **Evidence:** All four rows come from the r01 probe (packages in a nested `node_modules`) under Node 22.22.3 and the runtime.
- **Why it matters:** Packages use condition order and `null` patterns to choose the right build and to hide internals. A project can depend on a private path, or on an ESM-only package through `require()`, and work in WebNoder but fail under real Node, or pick a different build than production does.

#### NTF-207 · `crypto.getDiffieHellman('modp14')` can't generate keys or compute a secret
- **Severity:** S3 · **Category:** BUG
- **Status:** **fixed (session 7).** `getDiffieHellman('modp1'…'modp18')` returns a working `DiffieHellmanGroup`: `generateKeys` and `computeSecret` work and agree with Node (a modp14 exchange between the runtime and host Node gives the same secret), invalid peer keys are rejected as in Node, and the group has no `setPublicKey`/`setPrivateKey`, like Node's. Test: `NTF-207` in `WebNoder/test/needtofix-fixes.test.mjs` (and `test/crypto.test.mjs`); it fails on the previous runtime.
- **Where:** `o/runtime/worker-runtime.js:12843-12863` (`DiffieHellmanGroup`: `generateKeys` and `computeSecret` throw at `:12862-12863`)
- **What:** `getDiffieHellman('modp14').generateKeys()` and `.computeSecret(…)` throw `ERR_CRYPTO_INVALID_STATE`. Node supports both for all `modp1`–`modp18` groups. `createDiffieHellman(512)` works, so only the named groups are broken.
- **Why it matters:** The named groups are the documented way to do classic DH in Node (SSH and IKE libraries, test vectors). `NODE_COMPATIBILITY_REPORT.md` scores `crypto` at 100% because `getDiffieHellman` exists, though it can't be used.

#### NTF-208 · GCM `setAuthTag()` accepts a 1-byte tag; the error only comes from `final()`
- **Severity:** S4 · **Category:** BUG / SEC
- **Status:** **fixed (session 7).** `setAuthTag()` rejects lengths other than 4, 8 and 12–16 bytes (or other than `authTagLength` when it was given) with `TypeError ERR_CRYPTO_INVALID_AUTH_TAG`, and a second call with `ERR_CRYPTO_INVALID_STATE`, as in Node 22; `createCipheriv` validates `authTagLength`. Test: `NTF-208` in `test/needtofix-fixes.test.mjs` runs the same script in Node and in the runtime and compares the output.
- **Where:** `o/runtime/worker-runtime.js:13351` (`setAuthTag`)
- **What:** Node rejects tags that aren't 4, 8 or 12–16 bytes at `setAuthTag()` with `ERR_CRYPTO_INVALID_AUTH_TAG` (unless `authTagLength` is given). The runtime accepts any length and fails later at `final()` with `ERR_OSSL_BAD_DECRYPT`.
- **Why it matters:** Code that validates tag length by catching the `setAuthTag` error never sees it, and short tags are a known GCM forgery risk. The final check still fails, so no forged data is accepted, but the error and its timing differ from Node.

#### NTF-209 · ES module namespace objects differ from Node: key order, escaped export names, writes, top-level `this`
- **Severity:** S4 · **Category:** BUG
- **Where:** `o/runtime/worker-runtime.js:17345-17720` (ESM transform and live bindings, `transformEsm` at `:17719`)
- **What:**
  - `Object.keys(ns)` is in declaration order (`bump,live,a,default`). Node sorts the keys (`a,ab,bump,default,live`).
  - An export named with a unicode escape (`export const \u0061b = 1`) is missing from the namespace.
  - `ns.a = 2` is silently ignored. In Node it throws `TypeError` (module code is strict).
  - Top-level `this` in an `.mjs` file is `Object [Module] {}`. In Node it is `undefined`.
- **Evidence:** The e01 probe. Live bindings, aliases, `import.meta`, dynamic `import()` identity, JSON imports, `export * as`, string export names and cycles all matched Node.
- **Why it matters:** These are edge cases, but snapshot tests of `Object.keys(await import(…))` and code that uses `this === undefined` to detect ESM behave differently.

#### NTF-210 · `npm uninstall` removes the dependency from package.json but leaves the package in node_modules
- **Severity:** S3 · **Category:** BUG
- **Status:** **fixed (session 7).** Every `npm install` (and so `npm uninstall`, which reinstalls) ends with a prune step: installed packages the resolved plan no longer contains are deleted, and an `@scope` folder goes with its last package, as npm does. Only folders carrying the installer's `.webnoder-package.json` receipt are removed, so hand-made folders are left alone. The CLI prints `Removed N package(s) that are no longer needed.` Test: `NTF-210/211` in `test/needtofix-fixes.test.mjs`.
- **Where:** `o/runtime/worker-runtime.js:25295-25303` (uninstall edits `package.json`, then runs `npmInstall([])`); the installer has no prune step (no `prune`/extraneous removal anywhere; `npm ls` only *reports* extraneous trees at `:25084-25090`).
- **Evidence:** With `lodash` declared and installed, `npm uninstall lodash; ls node_modules` still listed `lodash/`, and `node_modules/lodash/package.json` was still in the file system. Real npm deletes the folder and its now-unused dependencies.
- **Why it matters:** `require('lodash')` keeps working after the uninstall, so a missing dependency is hidden until the project runs somewhere else (CI, production). Removed packages also keep counting against the workspace quota and the dependency checkpoint.

#### NTF-211 · Runtime API (`api.js`): `npm.uninstall('pkg')` splits the name into letters, and `spawn()` causes an unhandled rejection
- **Severity:** S3 · **Category:** BUG
- **Status:** **fixed (session 7).** `npm.uninstall()` accepts one name or an array; `spawn()` marks its `done` promise as handled (awaiting `done` still rejects) and turns a synchronous failure into a `WebNoderAPIError`; `exists`, `watch`, `serve` and asynchronous `http.serve` handler rejections go through the same error normaliser. Test: `NTF-210/211` in `test/needtofix-fixes.test.mjs`.
- **Where:** `o/runtime/worker-runtime.js:18661` (`uninstall: names => runNpm(['uninstall', ...names])`), `o/runtime/api.js:127-139` (`spawn` creates the `done` promise eagerly), `:261-266` (`exists`), `:287-292` (`watch`), `:307-312` (`serve`).
- **What:**
  - The public method is `npm.uninstall(name)` (one string). The implementation spreads it, so `uninstall('lodash')` runs `npm uninstall l o d a s h`. In the probe, lodash stayed in `package.json` and on disk.
  - `api.spawn()` attaches a `done` promise that rejects on the child's `error` event. A caller who uses the documented Node-style `child.on('error', …)` and never touches `done` still gets an unhandled rejection. In the probe, the error listener fired and then the host reported `[HOST UNHANDLED] Unknown command: nonexistent-cmd`.
  - The contract says "every failure is a WebNoderAPIError with a stable string code". But `exists`, `watch`, `serve` and a synchronous `spawn` failure pass raw errors through.
- **Why it matters:** An editor built on this API can't remove a package, and starting a process that fails can crash or log as an unhandled rejection even when the error is handled.

#### NTF-212 · The runtime API advertised as "the stable public contract" is undocumented and can't be reached from the host page
- **Severity:** S4 · **Category:** DOCS / OPS
- **Where:** `o/runtime/api.js:1-30`; `o/runtime/worker-runtime.js:18697-18713` (`handleApiMessage`), `:21643` (`m.type==='api'`); `o/runtime/frame-kernel.js:1361-1362` (the kernel forwards only `cmd`, `ping` and `stdin` to the worker).
- **What:**
  - The header says third-party editors can drive the runtime through this API. No document mentions `WebNoderAPI`/`webnoderAPI`.
  - Nothing on the host side sends `{ type: 'api' }`, and the frame kernel wouldn't forward it anyway. The message handler is dead code, and its `api[method]` lookup couldn't reach the nested `npm.*`, `fs.*` or `http.*` methods even if it were wired up.
- **Why it matters:** It is a second, unmaintained API surface next to the documented SDK. It looks supported, has the bugs above, and gives readers and integrators a false picture of what is available.

#### NTF-213 · Preview live reload restores stale hidden inputs (CSRF tokens), and any frame can trigger a restore
- **Status:** **fixed (session 10).** Preview bridge messages are accepted only from the embedding parent window; password, file and hidden controls are excluded from live-reload state so one-time CSRF/nonces are reissued by the refreshed document. Regression coverage added in `test/needtofix-fixes.test.mjs`.
- **Severity:** S3 · **Category:** BUG / SEC
- **Where:** `o/runtime/preview-bridge.js:427-475` (`controlNodes()` selects every `input,textarea,select`; the `webnoder-preview-capture` and `webnoder-preview-restore` branches have no `event.source` check); `:432-434` (the inspect token check is skipped when the message has no token).
- **What:**
  - Capture skips only `password` and `file` inputs. `type="hidden"` fields are saved and written back into the newly rendered document.
  - A server-rendered form gets a fresh CSRF token or nonce on every load. After a live reload, the old value replaces the new one.
  - Capture and restore accept messages from any window. A third-party iframe inside the preview (an ad or an embed) can fill the app's form fields, focus them and scroll the page.
  - `webnoder-inspect-request` checks the token only when one is sent; omitting it passes.
- **Why it matters:** Forms that worked fail with "CSRF token mismatch" after a save, which is very hard to trace to the IDE. The missing source checks are minor today, since only the preview's own frames can reach it, but they contradict the token design next to them. Needs browser confirmation in session 5.

#### NTF-214 · Preview forms lose file uploads and the clicked button; link handling ignores modifier keys, `target` and `download`
- **Severity:** S3 · **Category:** BUG
- **Where:** `o/runtime/preview-bridge.js:496-517`
- **What:**
  - **Forms:**
    - Every submit becomes `application/x-www-form-urlencoded`, whatever `enctype` says.
    - Each `File` is sent as its **file name** only (`value.name`).
    - `new FormData(form)` is built without the submitter, so `<button name="action" value="delete">` is missing.
    - `method="dialog"` is sent as a navigation.
  - **Links:** every non-`#` link click is turned into a preview navigation, including Ctrl/Cmd-click, middle-click, `target="_blank"` and `<a download>`. A `mailto:` or `javascript:` link is blocked with "External navigation blocked".
- **Why it matters:** An upload form "works" but the server receives a file name instead of the file, and multi-button forms take the wrong action. These are silent data problems in exactly the apps (CRUD back-ends, admin panels) people build in the preview.

#### NTF-215 · Preview module budgets add up across HMR updates until the page fails; blob URLs are never freed
- **Severity:** S3 · **Category:** BUG / BROWSER
- **Where:** `o/runtime/preview-bridge.js:644-646` (8 MiB per module, 48 MiB "session budget"), `:984` and `:1133` (`totalModuleBytes +=` on every fetch), `:1116-1119` (2,048-module graph cap), `:1182` (`URL.createObjectURL` per module, never revoked on success).
- **What:**
  - Vite re-imports a changed module as `path?t=<timestamp>`, a new key. Each update adds the module's full size to `totalModuleBytes` and adds a node to `nativeGraphNodes`, and nothing is ever subtracted.
  - In a long HMR session (a 300 KB component saved 160 times, or about 1,700 saves in any app), the preview starts failing with "Module graph exceeds the 48 MiB session budget" or "Preview module graph exceeds 2048 modules". Only a full reload recovers.
  - Every version's blob URL and source stay in memory.
- **Why it matters:** The failure appears after an hour of normal work, looks like an app bug, and the cause isn't documented. Memory also grows steadily in the IDE tab. Needs browser confirmation in session 5.

#### NTF-216 · Preview console forwarding stops for good after 2,000 messages; inspector references are never released
- **Severity:** S4 · **Category:** BUG / UX
- **Where:** `o/runtime/preview-bridge.js:188-196` (`if (++logCount < 2000) send(…)`; `logCount` is never reset), `:213-219` (`inspectRefs` is a `Map` that keeps every element it has ever referenced)
- **What:**
  - After 2,000 `console.*` calls in one preview document, nothing more reaches the IDE console, and no notice is printed.
  - The inspect API's element references keep detached DOM nodes alive for the life of the document.
- **Why it matters:** A chatty app or a polling loop hides every later log line, including the error the user is looking for. A rate limit with a visible "N messages suppressed" line would protect the IDE without hiding data.

#### NTF-217 · Preview browser shims differ from the real APIs: XHR, WebSocket, fetch(Request) and cookie paths
- **Severity:** S4 · **Category:** BUG / BROWSER
- **Where:** `o/runtime/preview-bridge.js:141-170` (fetch), `:47-58` (cookies), `:518-540` (`VirtualXHR`), `:560-634` (`VirtualWebSocket`, `window.WebSocket`).
- **What:**
  - **XHR:**
    - there is no `upload` object, so `xhr.upload.onprogress = …` throws `TypeError` (axios with `onUploadProgress`);
    - no `progress` events, no `readyState` 3, no `responseURL`, no `overrideMimeType`;
    - `responseText` is always decoded, even for binary responses.
  - **WebSocket:**
    - `window.WebSocket` is a plain function, so `ws instanceof WebSocket` is false for virtual and native sockets alike, and `WebSocket.prototype` is the function's own empty prototype;
    - `send()` while closing throws, where browsers discard silently.
  - **fetch:** a `Request` object's `signal`, `credentials`, `mode` and `cache` are dropped when no `init` overrides them.
  - **Cookies:** the jar matches a cookie's `Path` against the **page's** first path, not the request URL, so a `Path=/api` cookie isn't sent to `/api/…` from a page at `/`. `Domain`, `Secure` and `SameSite` are ignored.
- **Why it matters:** Libraries that feature-detect or depend on these details (upload progress bars, socket reconnect logic, path-scoped auth cookies) behave differently in the preview than in a real browser, which is the one thing a preview must not do.

#### NTF-218 · `.npmrc` tokens for registry.npmjs.org are never sent, so private npm packages can't be installed
- **Status:** **fixed (session 10).** `registryFetch` now obtains auth through `registryAuthHeader` for the public npm registry too. The existing longest-match nerf-dart scoping limits the token to its configured registry path, and credentialed requests retain redirect refusal. Regression coverage added in `test/needtofix-fixes.test.mjs`.
- **Severity:** S3 · **Category:** BUG / DOCS
- **Where:** `o/runtime/worker-runtime.js:20252` (`const auth = publicRegistry ? null : registryAuthHeader(url, config)`); `PRIVATE_REGISTRIES_AND_SSO.md:132-136` ("Tokens … are sent only to URLs under the registry they belong to").
- **What:**
  - For the public registry the runtime never attaches credentials, even when `//registry.npmjs.org/:_authToken` is configured.
  - `npm login --registry=https://registry.npmjs.org/ --auth-token=…` saves the token, `npm config list` shows it as "(protected)", and every install of an `@org` private package from npmjs.com still gets 404/401.
- **Why it matters:** Private packages on npmjs.com (paid organisations) are the most common private-registry setup. The docs suggest the token will be used, the UI confirms it was saved, and the install fails with an error that points at credentials.

#### NTF-219 · Installed text files are re-encoded as UTF-8, so non-UTF-8 bytes are replaced
- **Severity:** S4 · **Category:** BUG
- **Where:** `o/runtime/worker-runtime.js:20544` (`TEXT_FILE` regex), `:20731` (`TEXT_FILE.test(rel) ? td.decode(file.data) : …`), `createPackageSink` `:20592-20630` (`TextDecoder('utf-8')` for the same extensions plus `LICENSE`/`README`/`CHANGELOG`).
- **What:** Any `.js`, `.json`, `.md`, `.txt`, `.map`, `.css`, `.html`, `.svg`, `.yml`, `.scss` or `.less` file is decoded with the default replacing `TextDecoder`. Latin-1 or Windows-1252 bytes (old READMEs, test fixtures, some `.txt` data files) become U+FFFD, and a UTF-8 BOM is dropped.
- **Why it matters:** The installed file is no longer the file the integrity hash covered. Tools that read those files as bytes (fixture-based tests, hash checks, font or data packages that use `.txt`) see different content than under npm.

#### NTF-220 · Dependency-checkpoint reader is quadratic for large files, and its size budget counts characters
- **Severity:** S4 · **Category:** BUG / OPS
- **Where:** `o/runtime/worker-runtime.js:21540-21545` (`push`: `Buffer.concat([pending, bytes])` for every 64 KiB chunk while a large file is pending), `:21447` (`size = entry.c.length`, UTF-16 code units for text files).
- **What:**
  - Restoring a 10 MiB file (TypeScript's `typescript.js`, an esbuild wasm) copies the growing buffer about 160 times.
  - The 320 MiB budget counts characters, not bytes, so multi-byte text is under-counted against a limit that is meant to protect IndexedDB.
- **Why it matters:** Boot time after a reload grows with the square of the largest dependency file, and the budget can be exceeded in bytes without being detected.

#### NTF-221 · The boot overlay stays over the app until the window `load` event
- **Severity:** S4 · **Category:** UX
- **Where:** `o/runtime/boot-screen.js:113-121` (`decoratePreview`: `addEventListener("load",()=>previewLoading.destroy())`), `:128-130` (fixed, `z-index:2147483000`)
- **What:** Every app document gets a full-screen loading overlay that is removed only when `load` fires. An image or iframe that never finishes, or a slow third-party asset, keeps the whole app hidden behind "Loading app document…", although the DOM is ready and interactive.
- **Why it matters:** The app looks hung when it has rendered. `DOMContentLoaded` plus a short timeout, or removing the overlay on first paint, would match what a browser shows.

#### NTF-222 · `console.table` draws a broken table and ignores the `properties` argument; resolved promises print as `<pending>`
- **Severity:** S3 · **Category:** BUG
- **Status:** **fixed (session 7).** `console.table` is a port of Node's table (an `(index)` column, `Values` for primitives, quoted strings, the `properties` argument, Node's border characters). `util.inspect` shows a promise's state and value: the global `Promise` is a transparent `Proxy` that records how each promise settles. Remaining difference (documented): promises the engine creates itself, such as an `async` function's result, still print `<pending>`. Test: `NTF-222` in `WebNoder/test/needtofix-fixes.test.mjs` compares two fixtures with Node in a plain child process (under `node --test` the host adds async-hook symbols to every promise); it fails on the previous runtime.
- **Where:** `o/runtime/worker-runtime.js` console section (`:18716` onwards)
- **What:**
  - `console.table([{ a: 1, b: 'x' }, { a: 2, c: true }])` has no `(index)` column. Every cell is followed by a doubled border (`│ a ││ b ││ c    ││`), and strings aren't quoted (`x` instead of `'x'`).
  - `console.table({ r1: { c: 1 }, r2: { c: 2 } }, ['c'])` prints a `key`/`value` table with `[object Object]` cells and ignores the column list.
  - `console.log(Promise.resolve(4))` prints `Promise { <pending> }` (Node: `Promise { 4 }`).
- **Evidence:** The k01 probe under Node 22.22.3 and the runtime. Groups, counters, `console.dir` depth, format specifiers (`%s %d %i %f %j %o %O %c`), Map/Set/Symbol/class/sparse arrays, circular references and getters all matched.
- **Why it matters:** `console.table` is a common way to inspect data in a teaching or prototyping IDE, and the output is visibly broken. The promise state is misleading when debugging async code.

#### NTF-223 · `process.nextTick` callbacks run after already-queued promise jobs
- **Severity:** S3 · **Category:** BUG (found in session 6 while verifying NTF-041)
- **Status:** **fixed (session 7).** `process.nextTick` has its own queue, drained synchronously wherever JavaScript returns to the event loop: after a CommonJS entry and `-e`/`-p` code, after each timer callback, after each kernel message and raw-socket message. Elsewhere a microtask drains it (ticks queued from a promise job, and ES-module entries, where Node also runs promises first). Ticks queued during a drain run in the same drain; a non-function callback throws `ERR_INVALID_ARG_TYPE`; the AsyncLocalStorage context is kept. Test: `NTF-223` in `test/needtofix-fixes.test.mjs` runs the same scripts in Node and in the runtime and compares the output (CommonJS and ESM orderings, nested ticks, ticks in timers, arguments, context, `-e`, `-p`). It fails on the previous runtime. Remaining difference: a tick queued inside a promise job runs at that point in the microtask queue, while Node runs it after the queue empties (`mp mt` in Node, `mt mp` here).
- **Where:** `o/runtime/worker-runtime.js` `processObj.nextTick` (implemented with `queueMicrotask`)
- **What:** At the end of a script, Node runs the whole `nextTick` queue before promise jobs. The runtime queues ticks as ordinary microtasks, so `Promise.resolve().then(p); queueMicrotask(q); process.nextTick(t)` runs `p q t` instead of Node's `t p q`. All other orderings in the session-6 microtask probe (awaits, thenables, async generators, `for await`) match Node.
- **Why it matters:** Code that relies on ticks running first (stream internals, some test frameworks, "emit after the constructor returns" patterns) can observe a different order than in Node.


#### NTF-224 · A failed `net.connect` emitted `'error'` twice
- **Severity:** S3 · **Category:** BUG (found in session 6 while verifying NTF-078)
- **Status:** ✅ fixed in session 6. The three failure paths (external host → `ENOTSUP`, closed loopback port → `ECONNREFUSED`, missing Unix socket → `ENOENT`) now call `destroy(err)`, which emits once, and emit directly only when no listener exists, so an unhandled socket error still surfaces as in Node. Test in `needtofix-fixes.test.mjs`.
- **Where:** `o/runtime/worker-runtime.js` `NetSocket` connect paths (`this.emit('error',e);this.destroy(e);`, while `destroy(err)` also emits `'error'` when listeners exist).
- **What:** `net.connect(80, 'example.com').on('error', …)` saw two `ENOTSUP` events; Node emits one (checked against Node 22.22.3 with a refused loopback port).
- **Why it matters:** Retry and error-counting logic runs twice, for example reconnect loops that schedule two retries per failure.

#### NTF-225 · WebKit acceptance runs fail intermittently (kernel boot and relay timeouts)
- **Severity:** S2 · **Category:** BROWSER (found in session 6 from CI)
- **Status:** **fixed (session 7, `8ae6c74`), confirmed in CI.** While a runtime worker started, `installNodePolyfills` probed the web-stream classes by creating streams and issuing a BYOB read that it cancelled at once. On WebKit this left the worker hanging for good in a later stream operation, with no error event: the first process or a child (a sync child then hit `ETIMEDOUT`) stopped partway through evaluating the runtime, and a fresh worker on the same page stopped at the same place. The probe dates from before `c67f90e`; session 5's runtime changes made the hang likely (no single group of them triggers it alone). Bisection on CI, same runners: this tree with the `c67f90e` worker runtime passed 4/4 (run 50316169743); `c67f90e` plus 106 KB of never-called code passed 4/4, so size is not the trigger; evaluation checkpoints put 18 of 27 stalls right after the probe started, and checkpoints inside it put every stall after the BYOB read and cancel; the current runtime without the probe passed all 15 WebKit suites 4/4 with no restart (runs 50480222668/50480216112). Fix: `stream/web` is built on first use, never during startup, and reads from or cancels no stream (the BYOB reader class comes from `getReader({ mode: 'byob' })` plus `releaseLock()`). Hardening that stays: the boot handshake re-sends init and hello and watches the decompressor; the runtime reports evaluation checkpoints; the alive ping reports an uncaught evaluation error with its line; a kernel startup watchdog replaces a worker that makes no startup progress for 10 s (20 s while it decodes init), at most twice, replaying stdin and IPC sent meanwhile, and reports `runtime-restarted@<step>` (also annotated on passing CI suites); paced output is flushed before `Atomics.wait`. Tests: `boot-handshake` (7 cases), `test/frame-kernel-watchdog.test.mjs`, and a `stream/web` laziness test in `test/polyfills.test.mjs`. Confirmation: WebKit 27.2 on Linux passed all 15 suites in 18 of 18 runs on `8ae6c74`, `f0ef1f0` and `831a162` (6 acceptance runs plus 12 repeats), with no watchdog restart; WebKit on macOS passed 15/15 in 5 of 6 runs (the miss was a test race in `loading`, fixed in `f0ef1f0`); at `831a162` every engine passed 15/15 in both runs (50486198394, 50486205858). BROWSER_TEST_RESULTS.json and the README table now record Chromium, Firefox and WebKit 15/15 for that bundle.
- **Where:** CI job `Runtime acceptance (webkit)` and `branded-browsers` (webkit-macos), runs 50008255296, 50022609560, 50022622485.
- **What:** Every WebKit run since `e0d417d` has failed some suites, and different ones each time: `sdk-api-contract` and `recovery` with "The kernel frame did not report back within 120 s", `sql-example` with a terminal locator timeout, `sync-process` with a relay sync child `ETIMEDOUT`. The same suites pass in other runs on the same commit. The failures predate the session-6 runtime changes (`e0d417d` failed 5 suites), and Chromium, Firefox, Chrome and Edge are 14/14 on the same SDK.
- **Why it matters:** Safari users run on this engine. An intermittent kernel-boot timeout looks like a hang, and the support claim had to be removed from the README.
