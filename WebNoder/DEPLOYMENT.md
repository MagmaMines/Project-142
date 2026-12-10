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
extra logo/font/CDN downloads. The product and its API are named WebNoder
(renamed from Beownir by owner direction; © Beyoneer XYZ team).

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
except the checksum manifest itself. This does not publish an npm release or
clear the remaining commercial release gates (third-party notices and
browser sign-off). Licensing itself is declared: proprietary, see LICENSE
(© Beyoneer XYZ team).
