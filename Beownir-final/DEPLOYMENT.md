# Static deployment and shared startup UI

## Netlify

The **Git repository root** has a `netlify.toml` selecting `base = "Beownir-final"`.
The application config stages verified public assets into `dist/site`:

- `/` — self-contained IDE;
- `/examples/` — connected runtime/terminal/React/Express/SQLite example;
- `/o/embed/beownir-kernel.js` — self-contained SDK;
- `/coi-sw.js` and `/_headers` — existing isolation/offline service and headers.

The build verifies source/artifact consistency and copies an explicit allowlist.
It does not publish the repository, dependencies, credentials, tests, or caches.
Generated `dist/` files are ignored by Git. Do not deploy only `examples/`: the
example needs its sibling `o/embed/` SDK. There is no SPA catch-all masking
missing scripts as successful HTML responses.

The previously shared `/beownir-final/examples/` and `/Beownir-final/examples/`
paths redirect to `/examples/` in the staged Netlify deployment. The example
also works directly from a repository subdirectory: its SDK URL is relative,
not `/o/embed/...` at the origin root.

If Netlify has old dashboard overrides, use the committed root config, or set
base `Beownir-final`, build `npm run deploy:stage`, publish `dist/site` relative
to that base. Deploy the updated commit; changing local files cannot update an
already deployed site. A page returning HTTP 200 for a missing `.js` file is
not a valid SDK response—check its body and JavaScript MIME type.

## Local verification

```sh
cd Beownir-final
npm run deploy:stage   # verifies artifacts and assembles dist/site
npm run serve:static   # stages and serves it on 0.0.0.0:8080
# Visit /examples/ for the connected example, / for the IDE.

npm run serve:examples # small example-only server, port 8090
npm run e2e:loading    # Chromium required
npm run e2e:ide-input
npm run e2e:example
```

## One loading component, no runtime rename

`o/runtime/boot-screen.js` is the source of truth for the supplied black pixel
logo screen, green/blue message, segmented bar, and **Powered by Beyoneer.xyz**
footer. It is embedded into the IDE, SDK, and existing service worker's offline
fallback; there are no extra logo/font/CDN downloads. The runtime and API names
remain unchanged.

- Container percentages are **startup stage milestones**, not download-byte or
  remaining-time estimates. The screen does not simulate progress or use a
  timer to announce readiness.
- A successful container boot removes its screen only when the worker reports
  ready. Preview loading finishes when the document loads and its bridge is
  attached—not when arbitrary application hydration/business logic completes.
- `beyoneer:ready` is dispatched on the host window with `event.detail.phase`
  equal to `container` or `preview`. It is a notification, not a command to
  force readiness. Prefer `kernel.whenReady()` for SDK control flow.
- Errors remain visible with a Dismiss button; they never dispatch success.
  Stop/destroy removes the container screen. Screen styles live in a shadow
  root so project or host CSS does not affect them.
- SDK hosts that supply their own loading interface can use
  `BeownirKernel.create({ loading: false })`. This disables SDK container and
  preview loading UI without changing execution behavior.
- A service worker has no DOM. It cannot display a screen inside itself. Its
  uncached-offline response is a 503 HTML document carrying the same component
  and an explicit reconnect error. Cached offline shells still boot normally.

This hardens specific loading, lifecycle, offline, and deployment paths. It is
not enterprise certification or a claim of universal framework/Node/browser
compatibility; see `ENTERPRISE_READINESS.md` for remaining limits.
