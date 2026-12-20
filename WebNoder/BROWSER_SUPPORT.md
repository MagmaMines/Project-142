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
This section is the single record of CI run history; other documents link
here instead of repeating counts.

- **Firefox 159: 19 of 21 CI runs green.** Green: 49225667631 (`6abf41d`),
  49228005460 (`98b00e2`), 49232157352 (`99e1063`), 49242517394 (`72a8224`),
  49245096126 (`fe06a42`), 49247126518 (`d316e60`), 49307796783 (`1a48dec`),
  49310310196 (`1f6e2e8`), 49519715146 (`5b8902a`, 11/11), 49522880633
  (`b88b26b`, 11/11), 49536193971 (`3f3f5eb`, 11/11), 49538109109 (`7626057`,
  11/11), 49551914985 (`7a3de7d`, 12/12 with the new `ide-accessibility` suite),
  49555196219 (`7abe55a`, 12/12), 49557336220 (`87a8fb5`, 12/12), 49585219718
  (`ee89f36`, 14/14 with the new `sdk-embed` and `sdk-api-contract` suites),
  49587440856 (`456c002`, 14/14), 49600804856 (`b3f664f`, 14/14 with
  lockfile-pinned framework installs), 49747505409 (`fdc26f6`, 14/14),
  50022622485 (`7bb13cd`, 14/14). With the 15th suite (`boot-handshake`):
  50482462492 and 50482455646 (`8ae6c74`) 15/15; 50484318639 (`f0ef1f0`)
  15/15; 50486198394 and 50486205858 (`831a162`) 15/15; 50495389840 and
  50495398081 (`e97d3df`, `process.nextTick` order) 15/15; 50502917499 and
  50502926432 (`9561d6d`, bash features and `awk`) 15/15; 50515140623
  (`8674811`, S3/S4 batch) and 50517422339 (`957d953`) 15/15, the first
  recorded in BROWSER_TEST_RESULTS.json; 50515149809 (`8674811`) and
  50517429193 (`957d953`) 15/15 apart from one WebKit suite each, see below;
  50640628991, 50640636620 (`9c1b12a`, second S3/S4 batch; 50640628991
  recorded in BROWSER_TEST_RESULTS.json), 50642798683, 50642806865
  (`4cf6326`), 50649726094 and 50649733107 (`b9f340d`) 15/15, apart from one
  WebKit macOS suite in 50642806865, see below; 50664538753 and 50664546005
  (`4c706b9`, third S3/S4 batch; 50664538753 recorded in
  BROWSER_TEST_RESULTS.json), 50666853834 and 50666860774 (`853e658`) 15/15,
  apart from one WebKit macOS suite in 50664538753, see below. Failure 50484311474 (`f0ef1f0`, `sql-example`)
  was message wording only: an HMR save landed first, so the late-cycle error
  named `/src/cycle-a.js?t=<timestamp>`. The message now drops the dev
  server's cache-buster (`831a162`).
  Failure 49302906235 (`12a9e47`, loading suite) was a test race, not a
  runtime fault. The IDE's static markup already said "Ready" before boot had
  defined `window.WebNoder`. The IDE now says "Starting…" until the runtime is
  ready, and the test waits for the API. Failure 49579132398 (`0deb350`) was
  the new `sdk-api-contract` suite finding a real runtime bug on all three
  engines: a command waiting on a readline prompt finished before its answer
  arrived. The other 13 suites passed. Fixed in `ee89f36` (see
  [API_REFERENCE.md](API_REFERENCE.md), `sendInput`).
- **WebKit 27.2 (Safari's engine): 15 of 17 CI runs green since the
  cross-origin-isolation fixes below.** 49245096126 (`fe06a42`), 49247126518
  (`d316e60`) and 49302906235 (`12a9e47`): 10/10 each; 49307796783 (`1a48dec`),
  49310310196 (`1f6e2e8`), 49519715146 (`5b8902a`), 49522880633 (`b88b26b`) and
  49536193971 (`3f3f5eb`): 11/11 including `sync-process`; 49538109109
  (`7626057`): 11/11; 49555196219 (`7abe55a`): 12/12 including
  `ide-accessibility`; 49557336220 (`87a8fb5`): 12/12; 49585219718 (`ee89f36`):
  14/14 including `sdk-embed` and `sdk-api-contract`; 49587440856 (`456c002`),
  49600804856 (`b3f664f`) and 49747505409 (`fdc26f6`): 14/14. Failure 49579132398
  (`0deb350`) was the same real stdin bug the new API contract found on every
  engine (see Firefox above). Failure 49551914985 (`7a3de7d`) was the new
  `ide-accessibility` suite's own harness: it served `coi-sw.js` without
  COOP/COEP, so the IDE's designed one-time isolation reload destroyed the page
  during the first axe pass. All 11 runtime suites passed in that run. The suite
  now serves the deployment headers and asserts `crossOriginIsolated`.
- **WebKit from `e0d417d` to `7e6de5b`: not green (NTF-225), fixed in
  `8ae6c74`.** Runs failed different suites each time (for example 50008255296
  at `e0d417d`; 50022609560 and 50022622485 at `7bb13cd`, 12/14; WebKit on
  macOS 12/14). Every failure was a runtime worker that stopped partway
  through evaluating the runtime, with no error event: the first boot never
  connected (kernel-boot timeout) or a relay sync child hit `ETIMEDOUT`.
  **Root cause:** while a worker started, the runtime probed the web-stream
  classes by creating streams and issuing a BYOB read that it cancelled at
  once. After that, the starting WebKit worker hung for good in a later
  stream operation, and a fresh worker on the same page hung at the same
  place. Bisection on the same CI runners: the current runtime without that
  probe passed all suites 4/4 with no restart (50480222668, 50480216112), and
  with it every stall came after the probe's read and cancel. `stream/web` is
  now built on first use and reads from no stream. A startup watchdog in the
  kernel now replaces a worker that makes no startup progress (at most twice),
  and CI annotates any such restart even on passing suites.
  **Since the fix:** WebKit 27.2 on Linux 15/15 in every run: 50482462492 and
  50482455646 (`8ae6c74`, plus 6 extra repeats), 50484311474 and 50484318639
  (`f0ef1f0`, plus 6 repeats), 50486198394 and 50486205858 (`831a162`),
  50495389840 and 50495398081 (`e97d3df`), 50502917499 and 50502926432
  (`9561d6d`), 50515140623, 50517422339 and 50517429193 (`8674811` and
  `957d953`, the S3/S4 batch; 50515140623 recorded in
  BROWSER_TEST_RESULTS.json), then 50640628991, 50640636620, 50642798683,
  50642806865, 50649726094 and 50649733107 (`9c1b12a`, `4cf6326` and
  `b9f340d`, the second S3/S4 batch; 50640628991 recorded in
  BROWSER_TEST_RESULTS.json), then 50664538753 and 50664546005 (`4c706b9`,
  the third S3/S4 batch; 50664538753 recorded in BROWSER_TEST_RESULTS.json),
  50666853834 and 50666860774 (`853e658`): 35 of 36 runs, with no watchdog restart outside
  the `boot-handshake` suite, which forces two on every engine. The
  one failure, 50515149809 (`8674811`, `react-api-ide`, 14/15), happened after
  the project had installed and its server was listening: the IDE's preview
  loading document (a `srcdoc` frame) did not report its `load` event within
  60 s. The same SDK passed that suite in the three other runs, and the
  loading document is not touched by the batch; it is recorded as an
  unreproduced WebKit Linux failure.
  WebKit on macOS: 15/15 in 50482462492, 50484311474, 50484318639,
  50486198394, 50486205858, 50495389840, 50495398081, 50502917499, 50502926432,
  50515140623, 50515149809, 50517422339, 50640628991, 50640636620,
  50642798683, 50649726094, 50649733107, 50664546005, 50666853834 and
  50666860774. Failure 50482455646 (`loading`, 14/15)
  was a test race: the IDE preview's backend replied after 1.2 s and the
  loader was gone before the test looked. It now replies after 6 s
  (`f0ef1f0`). Failure 50517429193 (`957d953`, `sql-example`, 14/15): all 8
  example checks passed, then WebKit's page process crashed (Playwright
  `Page crashed`) while the test waited for the preview frame. The same SDK
  passed that suite in the three other runs; it is recorded as an
  unreproduced WebKit macOS crash. Failure 50642806865 (`4cf6326`,
  `sql-example`, 14/15) was the same crash at the same point (`Target
  crashed` while waiting for `#notice`, after the example's dependencies
  installed); the same SDK passed that suite in the five other runs. Two of
  the last twelve WebKit macOS runs crashed there and none elsewhere, so it is
  tracked as an intermittent WebKit macOS page-process crash in `sql-example`.
  Failure 50664538753 (`4c706b9`, `react-api-ide`, 14/15) was the WebKit Linux
  failure above on macOS: the project installed and its server listened, then
  the preview loading document did not report its `load` event within 60 s.
  The third batch changed only how that document's message token is generated
  (Web Crypto, NTF-169); the same timeout predates it (50515149809), and the
  same SDK passed the suite in the PR run 50664546005 and on every other
  engine. It is tracked as an intermittent WebKit preview-loading timeout.
- **Branded browsers (first run 50022622485, `7bb13cd`, same SDK):** Google
  Chrome 159.0.8154.107 and Microsoft Edge 159.0.4402.55 passed 14/14 on
  Linux; Chrome 159.0.8154.112 and Edge 159.0.4402.72 passed 15/15 in every
  run since `8ae6c74` (latest 50640628991, 50640636620, 50642798683,
  50642806865, 50649726094, 50649733107, 50664538753, 50664546005, 50666853834
  and 50666860774, `9c1b12a` to `853e658`). These
  are evidence-only and are not merged into the README table.
- **Synchronous child processes on Safari (new at `1a48dec`):** WebKit's kernel
  frame cannot carry a SharedArrayBuffer (see below). But the workers it
  creates share memory with each other: the engine probe's `workerShare.direct`
  check in real WebKit has worker A move a SAB to worker B over a channel the
  frame created, and `Atomics.wait` returns `"ok"` with B's value. `execSync`,
  `spawnSync` and `execFileSync` now use that path:
  1. the caller moves its SAB to a frame-created relay worker;
  2. the kernel posts the result to the relay as plain bytes;
  3. the relay writes the result into the SAB and wakes the caller.

  The frame never touches shared memory. `runtime doctor --json` reports
  `syncChildProcess: "relay"` on Safari, `"kernel-shared-memory"` on
  Chromium/Firefox, and `"unavailable"` on any page without COOP/COEP. On
  those pages sync calls fail fast with `ERR_NOT_SUPPORTED`. The
  `sync-process` suite asserts the expected path per engine.

  Both CI results are in the recorded evidence file and the README table.
  That file is bound to one SDK bundle (`sdkSha256`) and suite list
  (`suiteSha256`). CI publishes each engine's report as a
  `browser evidence (<engine>)` annotation (and an artifact), and
  `node tools/merge-browser-evidence.mjs report.json --source "…"` merges it
  only when both hashes match; each merged entry records `recordedBy`.

  Both engines run in GitHub Actions (`Runtime acceptance` matrix, headless
  Linux, Playwright engines). Latest runs, oldest first:

  | Suite | Firefox 159.0 (`1736482` → `151e221` → `ff720ed` → `9742c31` → `e42a137` → `6abf41d` → `98b00e2` → `99e1063` → `72a8224` → `fe06a42`) | WebKit 27.2 (`1736482` → `151e221` → `ff720ed` → `98b00e2` → `99e1063` → `72a8224` → `fe06a42`) |
  | --- | --- | --- |
  | host-portability | pass · pass · pass · pass · pass · **pass** · **pass** · **pass** · **pass** · **pass** | pass · pass · pass · pass · pass · **pass** · **pass** |
  | http-socket | pass · pass · pass · pass · pass · **pass** · **pass** · **pass** · **pass** · **pass** | pass · pass · pass · pass · pass · **pass** · **pass** |
  | starter | pass · pass · pass · pass · pass · **pass** · **pass** · **pass** · **pass** · **pass** | fail · fail · fail · fail · fail (preview heading never appeared) · **pass** · **pass** |
  | recovery | pass · pass · pass · pass · pass · **pass** · **pass** · **pass** · **pass** · **pass** | fail · pass · fail · fail · fail (kernel frame silent for 600 s) · **pass** · **pass** |
  | react-api | fail · pass · pass · pass · pass · **pass** · **pass** · **pass** · **pass** · **pass** | pass · pass · pass · pass · pass · **pass** · **pass** |
  | nuxt | fail · fail · fail · **pass** · **pass** · **pass** · **pass** · **pass** · **pass** · **pass** | pass · pass · pass · pass · pass · **pass** · **pass** |
  | sql-example | fail · fail · fail · **pass** · **pass** · **pass** · **pass** · **pass** · **pass** · **pass** | fail · pass · fail · fail · fail (timeout) · **pass** · **pass** |
  | ide-input | fail · fail · fail · fail · **pass** · **pass** · **pass** · **pass** · **pass** · **pass** | pass · pass · pass · pass · pass · **pass** · **pass** |
  | react-api-ide | fail · fail · fail · fail · fail ("Runtime restarted", fixed after) · **pass** · **pass** · **pass** · **pass** · **pass** | fail · pass · fail ("Runtime restarted", fixed in `6abf41d`) · pass · pass · **pass** · **pass** |
  | loading | fail · fail · fail · fail · fail (footer reported hidden, fixed) · **pass** · **pass** · **pass** · **pass** · **pass** | fail · fail · fail · fail · fail (kernel frame silent for 600 s) · fail (COEP `credentialless` frame refused, fixed after) · **pass** |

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

  - **Kernel boot handshake (WebKit, more robust; not the root cause):** the SDK
    sent the kernel's init message on the frame's first `load` event, and
    inserted the frame before recording it as current. An engine that fires
    `load` synchronously on insertion, or for the initial `about:blank`
    (WebKit does), used up that one-shot handler, and the kernel waited
    silently. That is WebKit's intermittent "kernel frame did not report back
    within 600 s" with no console output (loading, recovery). The kernel now
    announces itself with a hello, and the host (SDK and IDE) answers that
    message from that frame's window, exactly once. A unit test reproduces the
    early `load` and fails on the previous bundle. This is the more robust
    handshake, but CI (`98b00e2`) showed it was not WebKit's cause.

  - **WebKit on cross-origin-isolated pages (fixed, confirmed in CI):**
    exactly the four suites served by `tools/serve-examples.mjs` failed
    (loading, recovery, starter, sql-example). That server sends
    `COOP: same-origin` and `COEP: require-corp`; every suite on the plain
    server passes. The engine probe narrowed it down step by step:
    kernel-shaped frames (kernel CSP, 7 MiB inline script, hidden 0×0 style,
    all combined) run script in WebKit on that page, yet the real SDK kernel
    never reported ready (45 s), while it boots in 200 ms on the plain page.
    The difference: in a sandboxed (opaque-origin) frame on a COOP+COEP page,
    WebKit exposes `SharedArrayBuffer` but reports `crossOriginIsolated` as
    false. The kernel chose shared memory by `typeof SharedArrayBuffer`, put
    its control slab into the worker's init message, and WebKit dropped that
    message without an exception — the worker received `messageerror`, so
    nothing failed visibly until the boot timeout. The kernel now shares memory
    only when `crossOriginIsolated === true`, workers follow the kernel's
    decision for their message rings, and a worker that receives an
    undeliverable message reports it, so boot fails at once with a reason
    instead of hanging. Chromium is unaffected: its kernel frame is isolated on
    such pages, and `execSync` (which needs shared memory) still works there.
    `WEBNODER_EMULATE_NONISOLATED_FRAME=1` makes Chromium behave like WebKit
    here; it reproduces the exact CI signature with the old kernel (frame not
    isolated, SDK silent for 45 s on the COOP+COEP page only), and all four
    suites pass with the fix. CI gates that emulation on every push.
    Confirmed in real WebKit at `72a8224`: recovery, starter and sql-example
    pass (9/10). The remaining failure, loading, is a second COEP issue: the
    IDE's service worker labels preview documents
    `Cross-Origin-Embedder-Policy: credentialless`, which WebKit does not
    implement, so it refused to show the preview inside the `require-corp`
    page. The worker now sends `require-corp` to WebKit engines (Safari and
    every iOS browser); Chromium and Firefox keep `credentialless`. With it,
    WebKit passes all ten suites (`fe06a42`).
    Consequence on Safari: the kernel runs without shared memory even on
    isolated pages. Synchronous child processes therefore use the relay
    worker described above (since `1a48dec`). Before that change they
    reported "require cross-origin isolation".
  - **Chromium 159 IDE preview (fixed):** ide-input and react-api-ide failed
    intermittently in CI with the preview document at 0×0 (`<html>` included)
    or typed text missing. Chromium 159 puts sandboxed iframes in their own
    process; `--enable-features=IsolateSandboxedIframes --site-per-process`
    reproduces it on 158 (7 of 12 runs failed). Three separate causes:
    1. Product: a `hidden` iframe that is un-hidden and navigated in the same
       task can keep a 0×0 viewport in its process for good (12 of 40 in a
       minimal repro). The preview loader now un-hides the frame, lets two
       animation frames pass, then navigates (0 of 40).
    2. Test: keys typed within milliseconds of the click reached the IDE
       editor before focus moved into the out-of-process frame.
    3. Test: a click sent just after the frame first painted could land on the
       `<iframe>` element in the host instead of the field inside.
    `typeInFrame()` waits until the field is focused inside the frame and the
    host reports the iframe as active, and re-clicks if the click missed (no
    person clicks and types that fast). With isolation forced: 15 of 15 runs
    pass. CI runs those suites with isolation forced on every push.

## CI

The Git-root workflow `.github/workflows/runtime-verify.yml` runs the verify
job plus per-engine acceptance jobs that install the engine and its OS
libraries, run the full suite list, and upload the JSON result artifact when
one exists. Install or launch failures fail the job — there is no
`continue-on-error` compatibility pass. Only inspected, retained results may
change a README support claim.

A separate `branded-browsers` job runs the same suite list in **stable Google
Chrome** and **Microsoft Edge** (`WEBNODER_BROWSER_CHANNEL=chrome|msedge`, the
real branded builds rather than Playwright's Chromium) and in **WebKit on
macOS**, publishing `browser-chrome-results`, `browser-msedge-results` and
`browser-webkit-macos-results`. Until each entry has passed once it is marked
`continue-on-error` and reported as evidence only; its results are not merged
into `BROWSER_TEST_RESULTS.json` and do not change the README table. Not
covered by any automated run yet: Safari itself (macOS or iOS), Android
Chrome, touch input and small viewports. Those need real devices or a device
cloud (an open owner item).

Run one locally with an installed branded browser:
`WEBNODER_BROWSER_CHANNEL=chrome npm run e2e:browser-matrix -- --browser chromium`.

Before broader claims, supplement the recorded headless Linux run with your
target browsers, devices and long-running/memory-pressure conditions.
