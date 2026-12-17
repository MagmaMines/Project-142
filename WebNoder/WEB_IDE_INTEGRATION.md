# Integrate WebNoder as the runtime of your web IDE

This guide is for web IDE, education and developer-platform teams that want
WebNoder as the Node.js®-compatible runtime behind their own product: users
type `npm install`, `node server.js` or `npm run dev` in your terminal, and it
runs in their browser with a live preview, with no execution servers on your
side.

> **License first.** Integrating, hosting or redistributing WebNoder needs a
> signed license. IDE and platform vendors normally take the **OEM / platform**
> license, which covers redistribution inside your product. Contact the
> Beyoneer XYZ team at <https://beyoneer.xyz>; see [LICENSING.md](LICENSING.md)
> and [SUPPORT_AND_SLA.md](SUPPORT_AND_SLA.md).

## What you get, and what "Node.js-compatible" means

| Your IDE owns | WebNoder owns |
| --- | --- |
| Editor, file tree, tabs, terminal UI, buttons, accounts, billing, collaboration, cloud storage | Running code, the virtual filesystem, `node`, `npm`/`pnpm`/`yarn`/`bun` installs from real registries, a POSIX-style shell, virtual HTTP servers and ports, the preview iframe, checkpoints |

```
 your page ──SDK (webnoder)──▶ sandboxed runtime iframe ──▶ Web Workers
   editor / terminal / preview      virtual FS, shell, npm        user's node processes
                                     virtual loopback :3000 ──▶ preview iframe
```

WebNoder implements the Node.js 22 APIs in JavaScript and WebAssembly. It is
**not** the Node.js executable compiled into the page, and it is not every
Node.js behaviour. What that means in practice:

- **Measured:** every module in Node 22's `builtinModules` plus `node:test`
  is present (55 scored, 100% of 1,336 exports; `node:sqlite` and `node:sea`
  are not provided — [NODE_COMPATIBILITY_REPORT.md](NODE_COMPATIBILITY_REPORT.md));
  137/137 behaviour checks and 86/86 output-fidelity checks match Node.js
  22.22.3 exactly; Vite, React, Express, Nuxt, Next.js builds and 43 framework
  templates run ([FRAMEWORK_COMPATIBILITY_REPORT.md](FRAMEWORK_COMPATIBILITY_REPORT.md)).
- **Not available in any browser runtime:** native addons (`.node` files,
  unless a WebAssembly build exists, which WebNoder substitutes automatically
  for known packages such as esbuild, Rollup and SWC), raw external TCP/UDP
  sockets, host binaries, and bash-only shell syntax.
- **Known gaps:** listed in [ENTERPRISE_READINESS.md](ENTERPRISE_READINESS.md)
  and the [runtime guide](GUIDE.md#limits).

Say "Node.js-compatible runtime" in your own product and marketing, not
"Node.js", and keep the trademark notice: Node.js® is a registered trademark
of the OpenJS Foundation, and neither WebNoder nor your product is endorsed by
it ([LEGAL.md](LEGAL.md)).

## Integration at a glance

1. Run the smallest example (step 1).
2. Pick a delivery mode: one script tag, browser ESM, or the package for your
   bundler (step 2).
3. Create one kernel per workspace and own its lifecycle (step 3).
4. Bind your editor and file tree to the kernel's filesystem (step 4).
5. Bind your terminal to `run`, the output events and `sendInput` (step 5).
6. Mount the preview for the port the user's server opens (step 6).
7. Add checkpoints so work survives a reload (step 7).
8. Pass the acceptance checklist for the browsers you support (step 8).
9. Serve your IDE with COOP/COEP headers so the full runtime profile is
   available ([DEPLOYMENT.md](DEPLOYMENT.md)); for private packages and SSO see
   [PRIVATE_REGISTRIES_AND_SSO.md](PRIVATE_REGISTRIES_AND_SSO.md).

Every method and error code is in the [API reference](API_REFERENCE.md).

## 1. Run the smallest working example

From `WebNoder/`:

```sh
npm ci
npm run serve:examples
# Open http://localhost:8090/examples/web-ide.html
```

The page source is `examples/web-ide.html`. It uses real public ESM imports,
not private protocol fields, and implements:

- editable project files and acknowledged Save;
- shell execution, streamed output, and a separate stdin form;
- a background Node-compatible HTTP server, no project npm installs;
- a port-3000 app iframe with its loading UI **inside the iframe only**;
- host API GET/POST through `kernel.http`;
- Stop, restart, preview disposal, bounded logs, and page teardown.

Click **Start app**, POST a value from the preview, then GET it from the host
API panel. Edit index.html → Save file → Reload preview. Edit server.cjs →
Save file → Start app to restart the backend. Run `node prompt.cjs` in the
terminal and use Send input to answer. This starter deliberately has **no
persistent workspace store**: a page reload discards its session. Add the
explicit checkpoint flow in step 7 when appropriate.

For the larger React → Vite proxy → Express → real sql.js WASM example, use
`/examples/index.html`. That example includes an explicit stop/checkpoint and
restore workflow; it is not merely an iframe of the existing IDE.

Five complete product-style apps start at `/examples/gallery.html`:

- a course playground that grades each submission in a fresh, disposable kernel, with the answers kept in the page;
- an Express 5 + SQLite REST API with an OpenAPI-driven tester;
- a React + Vite mini IDE with Fast Refresh;
- a Markdown docs-site builder;
- a CI-style runner for vitest, jest, mocha and node:test.

Each page ends with the same app written for WebContainers and NodePod, and a
table of what was measured. Method and results are in `examples/README.md`.
`npm run e2e:examples` drives all five in headless Chromium.

## 2. Choose your SDK delivery mode

### Self-hosted classic script

Copy only `o/embed/webnoder-kernel.js` into your own public assets:

```html
<script src="/runtime/webnoder-kernel.js"></script>
<script>
  const kernel = WebNoderKernel.create({ autostart: false });
</script>
```

### Self-hosted browser ESM

Copy **both** `kernel.mjs` and `webnoder-kernel.js` to the same directory:

```js
import { create } from '/runtime/kernel.mjs';
const kernel = create({ autostart: false });
```

### Local package for Vite / Next / your bundler

```sh
# In this repository:
npm run build:runtime
npm run release:candidate
# In your own IDE project; replace with your real absolute path:
npm install /absolute/path/to/WebNoder/dist/webnoder-candidate/sdk
```

```ts
import { create, type MountedPreviewHandle } from 'webnoder';
```

The generated SDK package includes ESM, the global bundle, TypeScript exports,
Vite/Next/Node adapters, the service-worker asset, examples, and these docs.
Its `private: true` and current license/release blockers are deliberately
preserved. This is **not** an instruction to install a publicly released npm
package or publish it. Keep the installed package's `o/embed` and `o/site`
layout intact so adapters resolve their assets correctly.

Serve over HTTP(S), not file:// for ESM examples. Deploy the complete asset
layout together and do not rewrite missing JS/module URLs to your SPA HTML.
The staged website includes this starter, browser ESM files, and `/docs/`.

## 3. Own exactly one kernel per workspace

```js
const kernel = create({
  autostart: false,
  storageNamespace: 'workspace-' + projectId,
  files: { 'hello.cjs': "console.log('Hello from the editor')" },
});
const offOutput = kernel.on('stdout', ({ data }) => terminal.write(data));
const offErrorOutput = kernel.on('stderr', ({ data }) => terminal.write(data));
const offState = kernel.on('state', ({ state }) => setRuntimeState(state));
await kernel.start();
```

Boot only in browser/client code after the DOM exists. Subscribe before boot.
Do not create a kernel inside an editor keystroke callback or on every React
render. Do not duplicate output by printing both run().stdout and the streamed
stdout event into the same terminal.

A kernel is one workspace/session; it is not an authenticated remote server
account. Choose a unique preview storage namespace per project. Native addons,
host binaries, and raw external TCP/UDP are not available.

## 4. Connect your editor and file tree

```js
// Monaco: editor.getValue(); CodeMirror: view.state.doc.toString().
await kernel.writeFile(activePath, editor.getValue());
setSavedIndicator(true); // only after the acknowledged write succeeds

// Switching files reads the mirrored text; do not lose unsaved editor buffers.
editor.setValue(kernel.readFile(nextPath) ?? '');
await kernel.removeFile(deletedPath);
```

Keep dirty buffers in IDE state. Debounce or use explicit Save; serialize
writes for the same file so an older slow save cannot overwrite a later edit.
Use `setFiles` once when replacing a complete project, **not** for a single-file
patch. It removes absent host files. Use byte APIs for binary files.

`files` events include worker-written changes. Reconcile them with unsaved
buffers rather than blindly replacing the active editor value. Mirror reads
are not durable storage or a transactionally consistent workspace backup.

## 5. Connect your terminal and processes

```js
// Run foreground tasks one at a time; inspect nonzero exit codes.
const result = await kernel.run('node hello.cjs', { timeoutMs: 30000 });
if (result.code !== 0) showError(result.stderr);

// Long-running app servers must run in the background.
await kernel.run('npm install', { timeoutMs: 180000 });
await kernel.run('npm run dev &');
await kernel.waitForServer(5173, { timeoutMs: 60000 });
```

A `<pre>` is a simple output log, not a PTY. For xterm.js connect `onData` to
`kernel.sendInput(data)`; for a line input send `value + '\n'`. Subscribe to
`question`/`questionend` when showing prompt UI. Connect terminal resize and
full shell editing only if you implement those semantics—do not assume the
SDK supplies a complete native PTY or Bash.

Provide an explicit **Stop runtime** control. Abort/timeout of a submitted
`run()` stops the entire kernel, including servers. For targeted child-worker
termination use `kill(pid, signal)`; it acknowledges submission, so wait for
ports/process events before restarting on the same port. All supported child
workers can be killed with `kill(0, 'SIGKILL', { all: true })`.

## 6. Connect the preview and API panel

```js
const mounted = await kernel.mountPreview(previewIframe, { port: 5173 });
await mounted.reload('/');
const response = await kernel.http('http://localhost:3000/api/items', {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ title: 'Created from the host IDE' }), timeoutMs: 5000,
});
apiPanel.textContent = `HTTP ${response.status}\n${response.body}`;
// Before replacing the iframe / switching workspace:
mounted.destroy();
```

Do **not** set the user's iframe.src or host fetch to `http://localhost:5173`.
That would target the visitor's real computer, not the virtual server. Use
`mountPreview` for the app and `kernel.http` for host tooling. The app itself
can use relative `fetch('/api/...')`. When frontend/backend ports differ,
configure a virtual Vite proxy (as in the connected example).

Loading UI is contained inside the port iframe; there is no host/IDE page
startup overlay. Completion means document resources loaded and bridge
attached, not arbitrary application hydration. `resolvePreviewUrl` only
creates a URL for an already configured route; it does not publish a port to
the internet. A default opaque-origin preview intentionally restricts some
same-origin browser features; see EMBEDDING.md before changing routing/security.

## React / Next client lifecycle

This minimal client component is a complete small console integration; the
framework-independent starter above demonstrates files + server + preview.
The same ownership/cleanup pattern applies when adding Monaco and a preview.

```tsx
'use client';
import { useEffect, useRef, useState } from 'react';
import { create, type WebNoderKernel } from 'webnoder';

export function RuntimeConsole() {
  const ref = useRef<WebNoderKernel | null>(null);
  const [output, setOutput] = useState('');
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    const kernel = create({ autostart: false });
    ref.current = kernel;
    const append = (text: string) => {
      if (active) setOutput(old => (old + text).slice(-100000));
    };
    const off = [
      kernel.on('stdout', ({ data }) => append(data)),
      kernel.on('stderr', ({ data }) => append(data)),
      kernel.on('state', ({ state }) => { if (active) setReady(state === 'ready'); }),
    ];
    kernel.start().catch(error => append(String(error)));
    return () => {
      active = false;
      for (const unsubscribe of off) unsubscribe();
      kernel.destroy();
      if (ref.current === kernel) ref.current = null;
    };
  }, []);
  async function run() {
    const kernel = ref.current;
    if (!kernel?.ready || busy) return;
    setBusy(true);
    try {
      await kernel.writeFile('hello.cjs', "console.log('Hello from React')");
      const result = await kernel.run('node hello.cjs', { timeoutMs: 5000 });
      if (result.code !== 0) throw new Error(result.stderr);
    } catch (error) {
      if (ref.current === kernel) setOutput(old => old + '\n' + String(error));
    } finally { if (ref.current === kernel) setBusy(false); }
  }
  return <section><button disabled={!ready || busy} onClick={run}>Run</button>
    <pre>{output}</pre></section>;
}
```

Effect cleanup must tolerate React development Strict Mode's setup/cleanup
cycle. If an async mountPreview resolves after component cleanup, immediately
destroy that returned handle; do not keep an orphan preview. Never place user
code, secrets, or kernel instances in server-rendered HTML.

For Vite, `webnoder()` from `webnoder/vite` adds isolation headers and local
assets. For Next, use `withWebNoder` from `webnoder/next` in next.config and create
the runtime only inside client code. Express/Connect can use
`createWebNoderMiddleware` from `webnoder/server`. These adapters configure
headers/assets, **not a server-side execution backend**. TypeScript projects
using the Node server adapter also need their normal Node development types
(`@types/node`) in the host project. See EMBEDDING.md for
exact adapter options and CSP requirements.

## 7. Add explicit workspace recovery

Read WORKSPACE_RECOVERY.md before implementing autosave. A safe explicit flow:
quiesce application writers, flush the DB, kill child workers, wait for their
ports to close, create a canonical backup, then CAS-save it to WorkspaceStore.
On load use `autostart: false`, restore the verified backup, start, and reinstall
excluded dependencies. Preserve expectedRevision and show cross-tab conflicts.

Do not claim that pagehide/beforeunload can reliably finish an asynchronous
checkpoint. Offer explicit Save checkpoint, Export backup, and Import backup
controls. Browser IndexedDB is not a substitute for external backups.

## 8. Acceptance before shipping your IDE

- Run the starter and connected demo on your actual deployed origin/prefix.
- Check JS/module MIME types, CSP (a strict `script-src` without
  `'unsafe-inline'` blocks the kernel's srcdoc bootstrap — see
  [EMBEDDING.md](EMBEDDING.md)), COOP/COEP, frame/worker permissions, and no
  SPA fallback for missing SDK files.
- Test save → run, foreground prompt input, background API GET/POST, stop →
  restart, failed boot, port readiness, preview reload, and component unmount.
- Test explicit checkpoint/reload/restore, binary files, quota errors, eviction,
  and two-tab stale-writer conflicts if persistence is enabled.
- Test the browsers/devices you support to the evidence standard in
  [BROWSER_SUPPORT.md](BROWSER_SUPPORT.md): complete recorded runs, no skips,
  no user-agent guesses. No hard multi-tenant resource isolation is implied.
- Confirm your license covers your deployment, and ship
  [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) with any redistribution
  (the IDE also shows it under **Help → Licenses**).

## What's still separate work

The SDK, examples, typed API reference, local package and deployment layout
are provided here. Your production accounts, remote collaboration, cloud
storage, billing, backend infrastructure and product-specific editor UX are
yours to build. WebNoder does not provide hard CPU/heap isolation between
projects in one tab, universal native-addon support, or certification for
browsers and devices beyond the recorded evidence in
[BROWSER_SUPPORT.md](BROWSER_SUPPORT.md).
