# Codebase audit and verified fixes

Audit date: 2026-12-08, results updated 2026-12-15. Changes are local to the current working branch; this audit did not push or deploy anything. This is an engineering review, not an independent security certification or a guarantee that every bug has been eliminated.

## Scope and method

Reviewed the repository structure, runtime and broker sources, embedding SDK and adapters, deployment tools, dependency manifests, persistence implementation, and existing automated coverage. Applied selected ESLint correctness rules to first-party runtime JavaScript, embedding modules/template, and tooling; reviewed findings rather than treating every style warning as a defect. Reproduced concrete failures, added regressions, compared compatibility behavior against native Node 22.22.3, rebuilt generated runtime/SDK/standalone artifacts, and ran the full verification and serial Chromium acceptance suites.

The working tree already contained loader, persistence, SDK, deployment, and developer-workflow improvements. The fixes below describe the additional audit pass, not a claim that all existing changes were newly made during this pass.

## Verified fixes

| Finding | Fix and regression evidence |
| --- | --- |
| Unused `chromium` development dependency introduced five advisory findings through its dependency chain | Removed the unused package and 68 packages from the installed dependency tree. Browser tests use `playwright-core` and `@sparticuz/chromium` or an explicit executable. Full `npm audit --json` now reports zero vulnerabilities, including development dependencies. |
| Malformed percent-encoded URLs could throw out of the static server request callback | Return HTTP 400 and continue serving valid requests. Tests cover invalid UTF-8, incomplete escapes, NUL, and encoded backslashes. |
| Static server could follow a symlink outside its public directory | Verify canonical filesystem containment and regular-file status before streaming. Regression attempts to read an external secret through a symlink and receives 404. This is not a hardened server against concurrent adversarial filesystem mutation. |
| Static server method, redirect, and stream edge cases | Restrict methods to GET/HEAD, encode redirect path segments safely while preserving queries, and handle stream errors/client disconnects. Regression includes a directory containing `#` and HEAD behavior. |
| Adapter exclusion regexes with global/sticky state could alternate results | Evaluate from index zero and restore the caller's `lastIndex`. |
| Adapter asset cache could serve obsolete bundles indefinitely after a rebuild | Refresh cached bytes when size or modification/change timestamps differ. |
| Next wrapper discarded the original header callback receiver | Call the original callback with the original configuration object as `this`. |
| SDK HTTP requests had no practical caller deadline/cancellation cleanup | Add a 30-second default host deadline and optional `timeoutMs`/`signal`; cover readiness and bounded streamed body preparation, remove pending entries on every outcome, and cancel frame routing. Preserve HTTP transport error codes. Validate methods, loopback URLs, body sizes, and body content types. |
| `waitForServer` could exceed its advertised timeout while awaiting a hung request | Pass the remaining total deadline into each health request and support AbortSignal during polling. Real Chromium regression verifies the deadline. |
| Preview URL paths could escape the selected origin | Reject absolute/protocol-relative paths, backslashes, and controls; validate ports and configured HTTP(S) preview origins; check the resolved origin. |
| Asynchronous host-fetch replies could reach a replacement kernel channel | Capture and verify the originating channel before forwarding a reply. |
| `Buffer.fill` had broken encoding overloads, incorrect coercion/validation, and typed-array pattern behavior | Match tested native Node behavior for overloads, offsets/end, empty strings/patterns, numeric coercion, BigInt rejection, and raw typed-array bytes. A 528-case boundary matrix compares results/error codes with native Node. |
| Promise timers ignored cancellation and some used untracked native timers | Implement AbortSignal cleanup, option validation, `ref`, interval disposal, and tracked worker timer use for timeout/immediate/interval/scheduler promises. Unit tests verify listener cleanup; real Chromium verifies a child interval remains alive until its tick and a cancelled timeout rejects. |
| Profiler collection with no worker actors never produced its immediate report | Register collection before taking the empty-actor completion path; regression verifies the report. |
| Duplicate object keys and dead CPU-percent arithmetic obscured runtime behavior | Remove identical duplicate entries and dead arithmetic without pretending to supply real CPU metrics. |

HTTP cancellation releases waiting/routing state; it does not roll back server-side effects or forcibly interrupt arbitrary handler execution. `timeoutMs: 0` disables the host deadline, not the frame's existing 10-minute safety bound. Command cancellation remains distinct: stopping arbitrary submitted JavaScript requires stopping the entire kernel.

## Final validation

> **Current results (2026-12-15, `b3f664f`):** 621/621 tests, 137/137 Node parity checks, 86/86 Node output-fidelity checks (1483/1483 lines byte-identical to Node 22.22.3), 43/43 frameworks, 14/14 browser acceptance suites in 8 groups on Chromium 158 (local), Firefox 159 and WebKit 27.2 (CI 49600804856), including the IDE accessibility suite (axe-core WCAG 2.2 A/AA, real-key ARIA patterns) and the SDK API contract (every public method and documented error code on a plain third-party page), consumer package smoke (NodeNext + Bundler) green. The 45/45 heavy real-dependency result is from the battle-test run and was not repeated. See `BATTLE_TEST_REPORT.md`. The table below is the snapshot this audit was written against.

These results are from the final rebuilt sources, after the promise-timer fixes:

| Check | Result |
| --- | --- |
| `npm run verify` | **474/474 tests passed**, including generation, syntax, artifact, and compatibility gates |
| `npm run differential` | **129/129 behaviors matched Node 22.22.3** |
| `npm run e2e:acceptance` | **All eight serial Chromium suites passed**: shared loading; workspace recovery; IDE launch/input; embedded React/Express; IDE React/Express; connected SQL example; HTTP/socket; Nuxt development |
| New targeted regressions | **16/16 passed**, including the 528-case Buffer boundary matrix |
| HTTP routing stress regression | 270 sequential hung requests expired without exhausting the 256 pending-route limit; abort and total health-check deadline passed; subsequent healthy request succeeded |
| `npm run typecheck` | Passed, including new HTTP timeout/signal API usage |
| `npm run doctor` | Embedded sources, SDK bundle, standalone artifact, deployment headers passed |
| `npm run deploy:stage` | Passed; generated deployment staged locally |
| Selected ESLint correctness rules | Passed on first-party runtime, embed modules/template, and tooling |
| Full npm dependency audit | **0 reported vulnerabilities** across all severities |
| `git diff --check` | Passed |

The final command logs are local, ignored scratch artifacts under `.cache/`: `audit-verify-final.log`, `audit-differential.log`, `audit-browser-final.log`, `audit-targeted-final.log`, `audit-eslint-final.log`, and `audit-dependencies-final.json`. They are not release assets and may not survive workspace snapshots.

## Research references

Official upstream sources were consulted for intended behavior, rather than inferring compatibility only from the current implementation:

- [Node v22 Buffer implementation](https://github.com/nodejs/node/blob/v22.x/lib/buffer.js): fill overloads, validation, and coercion, supplemented by native Node probes.
- [Node v22 promise timers implementation](https://github.com/nodejs/node/blob/v22.x/lib/timers/promises.js): cancellation, option validation, interval cleanup, scheduler delegation.
- [Node v22 events documentation](https://github.com/nodejs/node/blob/v22.x/doc/api/events.md): promise-based once arguments, errors, abort, and EventTarget behavior.
- [Node v22 HTTP documentation](https://github.com/nodejs/node/blob/v22.x/doc/api/http.md): timeout behavior. The browser SDK's total deadline is an explicit SDK contract, not a claim that Node's socket timeout has the same semantics.
- [IndexedDB specification](https://github.com/w3c/IndexedDB/blob/main/index.bs): transaction durability is a user-agent hint, not an absolute power-loss guarantee.

## Remaining limits and unverified areas

- Passing these checks does not prove that every defect in every code path is fixed. This was not exhaustive manual review of every vendored/minified library or binary.
- npm audit covers the npm dependency graph; it does **not** establish vulnerability-free embedded/vendored libraries, remotely installed project dependencies, or future advisories.
- Browser acceptance is recorded on headless Chromium. Mobile devices, low-memory machines and large production workloads still need their own acceptance runs before wider claims.
- No independent penetration test or archive/metadata fuzzing campaign was performed in this pass.
- A browser worker is not hardened multi-tenant isolation or a hard CPU/heap limit. Native Node addons, host executables, and external raw TCP/UDP remain unsupported.
- Persistence remains subject to browser quota/eviction, explicit checkpoint coordination, and application-specific flush requirements. A checksum is not authentication and strict IndexedDB durability is not a power-loss guarantee.
- Follow-up integration work adds a complete private local SDK candidate (ESM, types, adapters, examples and docs), but does not publish an npm release. Product licensing is declared (proprietary, LICENSE © Beyoneer XYZ team); third-party notices are generated and audited (THIRD_PARTY_NOTICES.md, 12 components; legal review pending); real-device browser sign-off and external enterprise release gates remain separate work. See WEB_IDE_INTEGRATION.md.
- The user's earlier exact Background actions / Express failure sequence is still unavailable. Automated backend regressions pass, but that unseen sequence cannot honestly be declared reproduced and fixed.
- The product was renamed Beownir → WebNoder by owner direction; audit findings apply to the renamed codebase as it now stands.
