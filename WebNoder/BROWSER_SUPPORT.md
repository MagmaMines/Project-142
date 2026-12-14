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
- **Firefox and WebKit (Safari's engine): not supported yet.** The first real
  runs came from GitHub Actions (`Runtime acceptance` matrix, run 49203175129,
  commit `1736482`, headless Linux, Playwright engines):

  | Suite | Firefox 159.0 | WebKit 27.2 |
  | --- | --- | --- |
  | host-portability | pass | pass |
  | http-socket | pass | pass |
  | starter | pass | fail (preview heading never appeared) |
  | recovery | pass | fail (kernel frame did not boot in 600 s) |
  | nuxt | fail (install: `caches` access threw) | pass |
  | react-api | fail (install: `caches` access threw) | pass |
  | ide-input | fail (timeout) | pass |
  | react-api-ide | fail (timeout) | fail ("Runtime restarted") |
  | sql-example | fail (timeout) | fail (timeout) |
  | loading | fail (boot footer reported hidden) | fail (kernel frame did not boot in 600 s) |
  | **Total** | **4/10** | **5/10** |

  Diagnosed and fixed since that run: Firefox throws `NS_ERROR_FAILURE` when
  an opaque-origin worker merely reads `self.caches`, so every `npm install`
  failed before it reached the registry. The packument cache probe now treats
  any failure as "no cache". Still open: WebKit's kernel frame does not boot on
  the cross-origin-isolated example pages (the leading hypothesis, not yet
  proven), Firefox's loading screen layout, and the timeouts, which may share
  the install cause. Neither browser is claimed until a rerun passes all ten
  suites.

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
