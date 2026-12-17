# WebNoder

**A Node.js®-compatible runtime that runs entirely in the browser.** Give your
web IDE, course platform or developer product a real terminal: `npm install`,
`node server.js`, `npm run dev` and a live preview, executed in your users'
browsers with no execution servers to run or pay for.

Made by the **Beyoneer XYZ team** · <https://beyoneer.xyz>

> **Commercial software.** WebNoder is proprietary and every use needs a
> signed license, including evaluation. To buy a license, a support plan or an
> SLA, contact the Beyoneer XYZ team at <https://beyoneer.xyz>.
> [Licensing](LICENSING.md) · [Support and SLA](SUPPORT_AND_SLA.md) ·
> [License](LICENSE)

## What it does

- **Runs Node.js programs in a Web Worker.** Every module in Node 22's
  `builtinModules` list plus `node:test` (55 scored; not `node:sqlite` or
  `node:sea`), with 137/137 behaviour checks and 86/86 output-fidelity checks identical to
  Node.js 22.22.3.
- **Installs from real npm registries** (npm, pnpm, yarn and bun commands) with
  SHA-512 integrity checks, honours `package-lock.json`, streams large
  packages, and supports private registries and single sign-on.
- **Serves previews.** Virtual HTTP servers and WebSockets on an in-page
  loopback, shown in a sandboxed preview with hot reload. Vite, React,
  Express, Nuxt (4.4.x), Astro (5.x), Next.js builds and 43 framework templates
  are tested; the built-in Nuxt template pins 4.4.8. Nuxt 4.5+ and Astro 6
  do not run yet (`@latest` installs them), and a Next.js production build
  needs about 3.5 GB of tab memory (see [FRAMEWORK_COMPATIBILITY_REPORT.md](FRAMEWORK_COMPATIBILITY_REPORT.md)).
- **Includes a POSIX-style shell**, a virtual filesystem with checkpoints and
  backups, and typed SDK adapters for Vite, Next.js and Node.js servers.
- **Keeps code on the user's device.** Project code runs in a sandboxed,
  opaque-origin iframe. Nothing is sent to Beyoneer XYZ.

A complete reference IDE (`webnoder-standalone.html`, one file) ships with it.

<!-- browser-support:start -->
## Supported on your Browsers

Support below means the **recorded headless Linux acceptance run**, not every
version/device or complete Node compatibility. Stars represent 8 tested
groups, not a subjective quality rating.

| Engine | Tested version | Verified groups | Result |
| --- | --- | --- | --- |
| <img src="docs/browser-logos/chromium.png" width="40" height="40" alt="Chromium logo"> | **Chromium** 158.0.8127.0 | ★★★★★★★★ | 14/14 acceptance suites passed |
| <img src="docs/browser-logos/firefox.png" width="40" height="40" alt="Firefox logo"> | **Firefox** 159.0 | ★★★★★★★★ | 14/14 acceptance suites passed |
| <img src="docs/browser-logos/webkit.png" width="40" height="40" alt="WebKit logo"> | **WebKit** 27.2 | ★★★★★★★★ | 14/14 acceptance suites passed |

The stars cover SDK/files/commands; HTTP/preview/input; checkpoint/SQL
persistence; React/Vite/Express/Nuxt integration; preview loading/lifecycle;
host portability; IDE accessibility; and the SDK API contract (every public
method and documented error code on a plain third-party page). Chromium
results do not independently certify branded Chrome/Edge.

[Results and reproduction](BROWSER_SUPPORT.md) · [Machine-readable evidence](BROWSER_TEST_RESULTS.json) · [Logo attribution](docs/browser-logos/NOTICE.md)
<!-- browser-support:end -->

## Quick look

```html
<script src="webnoder-kernel.js"></script>
<script>
  const kernel = WebNoderKernel.create();
  kernel.whenReady().then(async () => {
    await kernel.writeFile('app.js', "console.log('hello from your IDE');\n");
    const result = await kernel.run('node app.js'); // { code: 0, stdout: 'hello from your IDE\n', ... }
  });
</script>
```

ES modules, TypeScript declarations and bundler packages are available too; see
the [integration guide](WEB_IDE_INTEGRATION.md).

## Documentation

| For | Read |
| --- | --- |
| Building a web IDE or platform on WebNoder | [WEB_IDE_INTEGRATION.md](WEB_IDE_INTEGRATION.md) |
| Every SDK method, event and error code | [API_REFERENCE.md](API_REFERENCE.md) |
| Embedding details, security model, hosting needs | [EMBEDDING.md](EMBEDDING.md) |
| How the runtime behaves: installs, preview, storage, terminal, compatibility, limits | [GUIDE.md](GUIDE.md) |
| Private npm registries and SSO | [PRIVATE_REGISTRIES_AND_SSO.md](PRIVATE_REGISTRIES_AND_SSO.md) |
| Checkpoints, backups and recovery | [WORKSPACE_RECOVERY.md](WORKSPACE_RECOVERY.md) |
| Deploying, headers, building from source | [DEPLOYMENT.md](DEPLOYMENT.md) |
| What changed, and breaking changes | [CHANGELOG.md](CHANGELOG.md) |
| Known limits and remaining release gates | [ENTERPRISE_READINESS.md](ENTERPRISE_READINESS.md) |
| Security model and reporting a vulnerability | [SECURITY.md](SECURITY.md) |

## Evidence

Every push runs type checks, a packed-package consumer install, the full unit
and integration suite, the Node.js differential and output-fidelity suites,
and browser acceptance in Chromium, Firefox and WebKit. Results are recorded,
not estimated:

- [BROWSER_SUPPORT.md](BROWSER_SUPPORT.md) and
  [BROWSER_TEST_RESULTS.json](BROWSER_TEST_RESULTS.json): browser results and
  CI run history.
- [NODE_COMPATIBILITY_REPORT.md](NODE_COMPATIBILITY_REPORT.md),
  [FRAMEWORK_COMPATIBILITY_REPORT.md](FRAMEWORK_COMPATIBILITY_REPORT.md),
  [PERFORMANCE_REPORT.md](PERFORMANCE_REPORT.md) and
  [SECURITY_AUDIT.md](SECURITY_AUDIT.md): generated from measurements by
  `npm run reports`.

**Honest limits.** WebNoder is Node.js-compatible, not Node.js. Native addons
without a WebAssembly build, raw external sockets, host binaries and bash-only
syntax do not work in a browser. Project code is not a hard CPU/heap
sandbox. Browser evidence comes from headless Linux engines, not every device.
The full list is in [ENTERPRISE_READINESS.md](ENTERPRISE_READINESS.md).

## Repository layout

```
webnoder-standalone.html     the generated single-file reference IDE
o/embed/                     the SDK: webnoder-kernel.js, ESM, types, adapters
o/runtime/                   worker runtime, npm installer, kernel, preview bridge
o/site/                      IDE source and the service worker (coi-sw.js)
examples/                    gallery.html: five complete apps (course playground,
                             Express + SQLite API, React + Vite IDE, docs builder,
                             CI test runner), each compared with WebContainers and
                             NodePod; web-ide.html (minimal IDE); index.html (full app)
test/                        unit, integration and browser acceptance suites
tools/                       build, verification, reports and release tooling
third_party/                 pinned third-party components and their licenses
```

## Legal

WebNoder © Beyoneer XYZ team. All rights reserved. See [LICENSE](LICENSE),
[LICENSING.md](LICENSING.md), [TERMS_OF_SERVICE.md](TERMS_OF_SERVICE.md) and
[LEGAL.md](LEGAL.md) (trademarks, copyright and takedown notices).

WebNoder builds on open-source components (CodeMirror, xterm.js, esbuild,
pako, semver, @noble/hashes, brotli-wasm, parts of Node.js and Rollup), all
under permissive licenses. Their credits and full license texts are in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Node.js® is a registered trademark of the OpenJS Foundation. WebNoder is not
affiliated with, endorsed by or sponsored by the OpenJS Foundation. Other
names and logos are trademarks of their respective owners and identify tested
compatibility only.
