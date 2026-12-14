# Browser support: measured, not assumed

This document describes **runtime-library acceptance**, using the reference
host/IDE only as a test harness. It is not a promise of complete native Node,
every npm package, every browser version, or production certification.

## Current evidence

The authoritative snapshot is [BROWSER_TEST_RESULTS.json](BROWSER_TEST_RESULTS.json):
exact engine version, Playwright/Node/platform, SDK SHA-256, acceptance source
fingerprint, per-suite outcomes and timing. The README browser-logo/star block
is generated from this evidence — `npm run browsers:readme -- --check` fails if
the README drifts from a recorded run.

- **Chromium** (recorded headless Linux run): the full acceptance matrix passes
  — every suite in every group. Consult the JSON for the exact version and
  timings of the latest run.
- **Firefox 159: all ten suites pass in CI, in two consecutive runs**
  (49225667631 at `6abf41d`, 49228005460 at `98b00e2`). It is not listed in
  the README's supported table yet: that table is generated from the recorded
  evidence file, and CI results are not yet recorded there.
- **WebKit (Safari's engine): not supported yet.**

  Both engines run in GitHub Actions (`Runtime acceptance` matrix, headless
  Linux, Playwright engines). Latest runs, oldest first:

  | Suite | Firefox 159.0 (`1736482` → `151e221` → `ff720ed` → `9742c31` → `e42a137` → `6abf41d` → `98b00e2`) | WebKit 27.2 (`1736482` → `151e221` → `ff720ed` → `98b00e2`) |
  | --- | --- | --- |
  | host-portability | pass · pass · pass · pass · pass · **pass** · **pass** | pass · pass · pass · pass |
  | http-socket | pass · pass · pass · pass · pass · **pass** · **pass** | pass · pass · pass · pass |
  | starter | pass · pass · pass · pass · pass · **pass** · **pass** | fail · fail · fail · fail (preview heading never appeared) |
  | recovery | pass · pass · pass · pass · pass · **pass** · **pass** | fail · pass · fail · fail (kernel frame silent for 600 s) |
  | react-api | fail · pass · pass · pass · pass · **pass** · **pass** | pass · pass · pass · pass |
  | nuxt | fail · fail · fail · **pass** · **pass** · **pass** · **pass** | pass · pass · pass · pass |
  | sql-example | fail · fail · fail · **pass** · **pass** · **pass** · **pass** | fail · pass · fail · fail (timeout) |
  | ide-input | fail · fail · fail · fail · **pass** · **pass** · **pass** | pass · pass · pass · pass |
  | react-api-ide | fail · fail · fail · fail · fail ("Runtime restarted", fixed after) · **pass** · **pass** | fail · pass · fail ("Runtime restarted", fixed in `6abf41d`) · pass |
  | loading | fail · fail · fail · fail · fail (footer reported hidden, see below) · **pass** · **pass** | fail · fail · fail · fail (kernel frame silent for 600 s) |

  Diagnosed and fixed since those runs:

  - **Firefox `caches`:** Firefox throws `NS_ERROR_FAILURE` when an
    opaque-origin worker merely reads `self.caches`, which broke every
    `npm install`. The packument cache probe treats any failure as "no cache"
    (react-api has passed since).
  - **Firefox import maps:** the engine probe (`tools/engine-probe.cjs`) shows
    that Firefox allows **one** import map per document and none after the
    first module load. The preview used to add a map per module graph and
    wrapped module scripts in inline module scripts, so Firefox rejected the
    maps and the loader fell back to a stub (sql-example's
    `export named 'value'` error, and most likely Nuxt hydration). The preview
    now queues module entries from classic scripts, resolves every startup
    graph (including literal `import("…")` targets) and inserts a **single**
    map before the first module runs. Chromium CI re-runs sql-example,
    react-api and nuxt-dev with that rule emulated
    (`WEBNODER_EMULATE_SINGLE_IMPORT_MAP=1`). Confirmed in real Firefox:
    nuxt and sql-example pass from `9742c31` on (7/10).
  - **Firefox IDE boot:** the IDE awaited `navigator.storage.persist()` while
    opening the workspace. Firefox answers that with a permission prompt, and
    the promise stays pending until the user responds (forever when headless),
    so the IDE never left "Opening your workspace…". Boot now requests
    persistence without waiting for the answer; the storage panel's explicit
    request still waits. Reproduced and verified in Chromium with
    `WEBNODER_EMULATE_PERSIST_PROMPT=1`, which CI now also gates. Confirmed
    in real Firefox: ide-input passes from `e42a137` on (8/10).
  - **Superseded boots:** a command waiting for the runtime failed with
    "Runtime restarted." when a project import restarted the runtime mid-boot.
    Slower engines boot long enough for this to happen (react-api-ide on
    Firefox and WebKit). The command now waits for the newer boot
    (`ensureRuntimeReady`, unit-tested for both orderings).
  - **Firefox loading check:** while a head script blocks parsing, the
    loader in the app document is laid out (150×18 box,
    `checkVisibility()` true; CI report), but Playwright's Firefox visibility
    check calls it hidden. On Firefox the test now asserts the box and
    `checkVisibility()` directly; other engines keep the strict check.

  Known gap on single-map engines: a **circular import among modules first
  loaded after page start** (not reachable from the entry or a literal
  `import("…")`) cannot be expressed without a second import map. It now fails
  with `ERR_WEBNODER_LATE_MODULE_CYCLE` and an actionable message instead of a
  silent stub. Reloading the preview after importing the module from the entry
  resolves it.

  - **Kernel boot handshake (WebKit, fix pending CI confirmation):** the SDK
    sent the kernel's init message on the frame's first `load` event, and
    inserted the frame before recording it as current. An engine that fires
    `load` synchronously on insertion, or for the initial `about:blank`
    (WebKit does), used up that one-shot handler, and the kernel waited
    silently. That is WebKit's intermittent "kernel frame did not report back
    within 600 s" with no console output (loading, recovery). The kernel now
    announces itself with a hello, and the host (SDK and IDE) answers that
    message from that frame's window, exactly once. A unit test reproduces the
    early `load` and fails on the previous bundle. This is the more robust
    handshake, but CI (`98b00e2`) shows it was not WebKit's cause: the kernel
    hello never arrives either, so the kernel script does not run at all.

  Still open on WebKit: exactly the four suites served by
  `tools/serve-examples.mjs` fail (loading, recovery, starter, sql-example).
  That server sends `COOP: same-origin` and `COEP: require-corp`, so its pages
  are cross-origin isolated. Every suite on the plain static server passes.
  A minimal sandboxed srcdoc frame on such a page does run script and blob
  workers in WebKit (engine probe), so something specific to the kernel frame
  matters. The probe now runs kernel-shaped frames on that page, varying one
  thing at a time (the kernel CSP, a 7 MiB inline script, the hidden 0×0
  style), to isolate it. Until fixed, WebKit hosts should not send COEP. Also open: the loading-footer visibility
  on Firefox, and two IDE suites (ide-input, react-api-ide) whose preview
  elements Chromium 159 in CI reports as hidden. Chromium 158 passes them
  locally. The browser tests now forward
  console errors as `[diag]` lines and print an IDE state dump and an element
  visibility report on these timeouts, so the next CI run identifies the
  cause. Neither browser is claimed until a rerun passes all ten suites.

## What the stars mean

Stars represent six concrete acceptance groups, not subjective ratings:

| Group | Required suites |
| --- | --- |
| SDK, files and commands | Public-ESM starter: acknowledged save/run, terminal stdin, backend restart, stop/start |
| HTTP, preview and input | IDE keyboard/forms/popup input plus cross-worker HTTP/Unix socket routing and cleanup |
| Persistence and SQL | IndexedDB checkpoints/CAS/corruption/reload recovery plus real sql.js database recovery |
| Framework integration | Embedded React/Vite/Express, reference-IDE React/Vite/Express, configured Nuxt/Nitro/HMR |
| Loading and lifecycle | Preview-only loading, real readiness, failure/dismissal and opt-out; host remains interactive |
| Host portability | Two kernel instances in one page, custom containers, unique frame ids, strict-CSP fail-fast, clean teardown |

A browser is listed in the README's supported table only after **all ten
suites pass**, satisfying all six groups. A missing executable, failed
launch, skipped suite or partial run cannot count as a pass. The matrix exits
nonzero for both blocked and failed engines; those states stay distinct.

These tests use the browser's actual worker/iframe/IndexedDB/WASM execution,
not just Node VM simulations or user-agent detection. Their scope is still
finite: recorded headless Linux results are not a certification for every
browser version, device, extension, mobile platform or embedded webview, and
branded distributions are not separately certified. Test your application's
required features on your own targets.

## Reproduce on a machine with browser-download access

From `WebNoder/`, using the repository's locked dependencies:

```sh
npm ci
npx playwright-core install --with-deps chromium
npm run e2e:browser-matrix -- --browser chromium --report BROWSER_TEST_RESULTS.json
npm run browsers:readme
npm run browsers:readme -- --check
```

The matrix executes an engine's suites **serially** to avoid competing
compiler heaps and never silently substitutes one engine for another. The CLI
accepts `--browser chromium` (or another installed Playwright engine) plus
`--report <path>`:

```sh
npm run e2e:browser-matrix -- --browser chromium --report .cache/chromium.json
```

Use the patched Playwright browser matching the installed Playwright version.
Optional explicit executable overrides are `WEBNODER_CHROMIUM`,
`WEBNODER_FIREFOX` and `WEBNODER_WEBKIT`; they select a binary path, never an
engine. When Chromium is not installed by Playwright, the existing
@sparticuz/chromium fallback remains available.

The README updater expects one entry for **each** engine from an `--browser all`
report. It checks the report's SDK digest, validates full-suite evidence, and
refuses to give stars to an incomplete result. Single-engine CI reports are
artifacts, not automatic edits of the README support claim.

## CI

The Git-root workflow `.github/workflows/runtime-verify.yml` runs the verify
job plus per-engine acceptance jobs that install the engine and its OS
libraries, run the full suite list, and upload the JSON result artifact when
one exists. Install or launch failures fail the job — there is no
`continue-on-error` compatibility pass. Only inspected, retained results may
change a README support claim.

Before broader claims, supplement the recorded headless Linux run with your
target browsers, devices and long-running/memory-pressure conditions.
