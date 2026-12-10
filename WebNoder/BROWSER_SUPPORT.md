# Browser support: measured, not assumed

This document describes **runtime-library acceptance**, using the reference
host/IDE only as a test harness. It is not a promise of complete native Node,
every npm package, every browser version, or production certification.

## Current evidence

The authoritative snapshot is [BROWSER_TEST_RESULTS.json](BROWSER_TEST_RESULTS.json).
It records the exact engine version when launched, Playwright/Node/platform,
SDK SHA-256, acceptance source fingerprint, individual suite outcomes and timing.
The README browser-logo/star block is generated from this evidence.

- **Chromium:** a Linux headless engine is available here; the matrix runs the
  entire ten-suite acceptance set. Consult the JSON for its final result/version.
- **Firefox:** installation was attempted with Playwright, but its archive
  downloads failed with network/TLS `ECONNRESET`. No Firefox executable was
  available to run the library. This is **not verified**, not evidence that the
  runtime fails in Firefox.
- **WebKit:** its separate installation was also attempted and failed to download
  the browser archive with `ECONNRESET`. No WebKit executable was available.
  This is **not verified**, not a Safari or WebKit compatibility result.

Firefox/WebKit are therefore **not listed** in the current README's supported
table at all. Do not turn “configured in CI” into “tested and supported.” A successful remote
run must be inspected and its evidence retained before changing that status.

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
finite. A WebKit Linux result is not certification of released Safari,
iOS Safari, browser extensions, mobile devices, or embedded webviews. Likewise,
Chromium is not separate branded Chrome/Edge certification. Engines may expose
different optional capabilities; test your application's required features.

## Reproduce on a machine with browser-download access

From `WebNoder/`, using the repository's locked dependencies:

```sh
npm ci
npx playwright-core install --with-deps chromium firefox webkit
npm run e2e:browser-matrix -- --browser all --report BROWSER_TEST_RESULTS.json
npm run browsers:readme
npm run browsers:readme -- --check
```

The matrix executes each engine's suites **serially** to avoid competing compiler
heaps. It never silently substitutes Chromium for Firefox/WebKit. Valid values
are `chromium`, `firefox`, `webkit`, or `all` for the matrix CLI:

```sh
npm run e2e:browser-matrix -- --browser firefox --report .cache/firefox.json
npm run e2e:browser-matrix -- --browser webkit --report .cache/webkit.json
WEBNODER_BROWSER=firefox npm run e2e:starter
```

Use the patched Playwright browser matching the installed Playwright version.
A system Firefox binary is not necessarily a drop-in Playwright replacement.
Optional explicit executable overrides are `WEBNODER_CHROMIUM`,
`WEBNODER_FIREFOX` and `WEBNODER_WEBKIT`; they do not select a different engine.
Only Chromium receives Chromium-specific launch flags. When Chromium is not
installed by Playwright, the existing @sparticuz/chromium fallback remains
available. Firefox/WebKit have no fallback to another engine.

The README updater expects one entry for **each** engine from an `--browser all`
report. It checks the report's SDK digest, validates full-suite evidence, and
refuses to give stars to an incomplete result. Single-engine CI reports are
artifacts, not automatic edits of the README support claim.

## CI

The actual Git-root workflow `.github/workflows/runtime-verify.yml` retains
Chromium acceptance and adds separate Firefox and WebKit Linux jobs. Each job
installs its selected engine and OS libraries, runs all ten suites, and uploads
its JSON result when one exists. Install/launch failures fail the job; there is
no `continue-on-error` compatibility pass. These jobs will execute after the
workflow changes are pushed; defining them does not establish their results.

Only confirmed results should be used for release decisions. Linux headless
coverage should be supplemented with real macOS/Safari, Windows, mobile,
long-running and memory-pressure testing before making broader support claims.
