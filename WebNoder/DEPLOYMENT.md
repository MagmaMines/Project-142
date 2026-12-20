# Static deployment and shared startup UI

## Netlify

The **Git repository root** has a `netlify.toml` selecting `base = "WebNoder"`.
The application config stages verified public assets into `dist/site`:

- `/` — self-contained IDE;
- `/examples/` — connected runtime/terminal/React/Express/SQLite example;
- `/o/embed/webnoder-kernel.js` — self-contained SDK;
- `/coi-sw.js` and `/_headers` — existing isolation/offline service and headers.

The build verifies source/artifact consistency and copies an explicit allowlist.
It does not publish the repository, dependencies, credentials, tests, or caches.
Generated `dist/` files are ignored by Git. Do not deploy only `examples/`: the
example needs its sibling `o/embed/` SDK. There is no SPA catch-all masking
missing scripts as successful HTML responses.

The previously shared `/webnoder/examples/` and `/WebNoder/examples/`
paths redirect to `/examples/` in the staged Netlify deployment. The example
also works directly from a repository subdirectory: its SDK URL is relative,
not `/o/embed/...` at the origin root.

If Netlify has old dashboard overrides, use the committed root config, or set
base `WebNoder`, build `npm run deploy:stage`, publish `dist/site` relative
to that base. Deploy the updated commit; changing local files cannot update an
already deployed site. A page returning HTTP 200 for a missing `.js` file is
not a valid SDK response—check its body and JavaScript MIME type.

## Local verification

```sh
cd WebNoder
npm run deploy:stage   # verifies artifacts and assembles dist/site
npm run serve:static   # stages and serves it on 0.0.0.0:8080
# Visit /examples/ for the connected example, / for the IDE.

npm run serve:examples # small example-only server, port 8090
npm run e2e:loading    # Chromium required
npm run e2e:ide-input
npm run e2e:example
```

## One loading component

`o/runtime/boot-screen.js` is the source of truth for the supplied black pixel
logo screen, green/blue message, segmented bar, and **Powered by Beyoneer.xyz**
footer. Its display is restricted to the **port-preview iframe** (SDK, IDE,
and popup app frames), including app-preview documents served by the existing
service worker. It never covers the IDE or an SDK host page. There are no
extra logo/font/CDN downloads.

- Percentages are **startup stage milestones**, not time/download estimates.
  Readiness is never announced by a simulated progress timer.
- The preview iframe displays the component during backend retrieval and app
  document resource loading. Completion is document load/bridge attachment,
  not arbitrary framework hydration/business readiness.
- `beyoneer:ready` on the host window has `event.detail.phase: 'preview'`.
  Container startup has no screen/event; use `kernel.whenReady()` instead.
- Preview errors remain inside the iframe with a Dismiss button. The component
  uses a shadow root so app CSS does not alter its styling.
- `WebNoderKernel.create({ loading: false })` disables SDK preview loading UI,
  without changing execution behavior.
- A service worker has no DOM. It injects the component into app-preview HTML
  only. An uncached offline IDE navigation returns a plain 503 reconnect error,
  not a branded loading page. Cached offline shells still boot normally.

This hardens specific loading, lifecycle, offline, and deployment paths. It is
not enterprise certification or a claim of universal framework/Node/browser
compatibility; see `ENTERPRISE_READINESS.md` for remaining limits.

## Host IDE integration assets

The staged site also publishes `/examples/web-ide.html`, browser ESM at
`/o/embed/kernel.mjs` (alongside its global bundle), and the integration
guides under `/docs/`. It still excludes repository metadata and private files.
`npm run release:candidate` additionally builds a complete private local SDK
package at `dist/webnoder-candidate/sdk`, preserving adapter asset paths, type
exports, examples and documentation. `SHA256SUMS` covers every packaged file
except the checksum manifest itself, and `webnoder.cdx.json` is a CycloneDX 1.5
SBOM (every embedded third-party component with version, SPDX license, package
URL and pinned WebAssembly hashes, bound to the SHA-256 of each packaged file;
`npm run sbom` prints it for the working tree). This does not publish an npm release or
clear the remaining commercial release gates (third-party notices and
browser sign-off). Deploying WebNoder needs a signed license that covers the
deployment ([LICENSING.md](LICENSING.md)).

## Opening the file directly

`o/site/index.html` (and `webnoder-standalone.html`) is a real single file that
opens from disk. A `file://` page has an opaque origin, so service workers are
unavailable (no isolation headers) and `worker_threads` runs in virtual
fallback mode. Everything else (editor, terminal, virtual filesystem, npm
installs and the sandboxed preview) works inside the tab.

| Symptom | Cause | Fix |
| --- | --- | --- |
| Help → This device says "not cross-origin isolated" | served without COOP/COEP, or opened as `file://` | serve with the headers above, or next to `coi-sw.js` |
| `quota exceeded` when installing | origin storage quota reached | run `storage gc` in the terminal, or export a backup and clear old projects |
| Install fails with `EINTEGRITY` | the registry returned bytes that do not match `dist.integrity` | retry; the install rolled back and kept nothing partial |
| Service worker does not register | `file://`, or the HTML is served without `coi-sw.js` next to it | serve it over HTTP(S) with `coi-sw.js` |

## The release artifact

`webnoder-standalone.html` is built, not hand-maintained:

```bash
node tools/build-standalone.mjs          # write the artifact
node tools/build-standalone.mjs --check  # stale/tampered/missing asset -> exit 1
node tools/standalone-smoke.mjs          # verify + boot + run commands, artifact only
```

The document carries a `<script id="webnoder-build-manifest">` block listing
every embedded source and native asset with its sha256, the anchors, and the
three references it cannot embed (`coi-sw.js`, `/native-kernel.mjs`,
`/node_modules/@wasmer/sdk/`). Builds are byte-for-byte reproducible.
`npm run release:candidate` writes the artifact, the SDK package, a
`SHA256SUMS` file and the `webnoder.cdx.json` SBOM under `dist/webnoder-candidate`.

### Verifying a release candidate

Candidates built by the **Release candidate** workflow
(`.github/workflows/release-candidate.yml`) carry two Sigstore-signed
attestations for every file in `SHA256SUMS`: SLSA build provenance (which
repository, commit and workflow run built it) and the CycloneDX SBOM. To check a
downloaded candidate:

```sh
sha256sum --check --strict SHA256SUMS
gh attestation verify webnoder-standalone.html --repo MagmaMines/Project-142
gh attestation verify webnoder-kernel.js --repo MagmaMines/Project-142 \
  --predicate-type https://cyclonedx.org/bom
```

The first `gh attestation verify` checks the build provenance; the second
checks the SBOM attestation. A file that was rebuilt elsewhere or altered
after the run fails verification.

## Building from source

For source licensees and the Beyoneer XYZ team. Use Node.js 22 (18.17+ works
for the tooling). From `WebNoder/`:

```sh
npm ci
npm run build          # notices, embedded sources, SDK, standalone artifact, IDE
npm run verify         # artifacts current, static checks, the whole test suite
npm run typecheck      # public SDK declarations, pinned TypeScript
npm run differential   # behaviour compared with the running Node.js
npm run fidelity       # inspect/console/assert output vs pinned Node.js 22 output
npm run consumer:smoke # npm pack, install as a customer, import every entry point
npm run docs:check     # every relative Markdown link and #anchor resolves
npm run reports        # regenerate the compatibility, security and performance reports
```

Edit the sources in `o/runtime/`, `o/embed/` and `o/site/`, then run
`npm run build`; never hand-edit a generated file (`webnoder-standalone.html`,
`o/embed/webnoder-kernel.js`, `THIRD_PARTY_NOTICES.md`, the reports).

Browser acceptance needs a Chromium executable (`WEBNODER_CHROMIUM`, or
`npx playwright-core install --with-deps chromium`):

```sh
npm run e2e:acceptance       # every browser suite, serially (--list, --only id,id)
npm run e2e:browser-matrix   # Chromium, Firefox and WebKit; a missing browser fails
npm run browsers:readme      # refresh the README support table from the evidence
```

CI (`.github/workflows/runtime-verify.yml`) runs typecheck, verify, the
differential suite, the staged-site header check, Chromium acceptance and the
Firefox/WebKit matrix on every push. `release-candidate.yml` builds the
integrity-checked candidate on manual dispatch and publishes nothing.
