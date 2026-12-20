# WebNoder SDK examples

Five complete apps built on the public SDK entry point (`import { create } from 'webnoder'`, here `../o/embed/kernel.mjs`). Each runs real npm packages and Node.js-style programs in the browser tab, with no backend. Each page ends with a **Compare** section: the same app written for WebContainers and NodePod, plus a table of what works where.

| App | File | What it shows | npm packages | Main SDK calls |
| --- | --- | --- | --- | --- |
| Course playground with graded exercises | `playground.html` | Learners Run and Submit code; each submission is graded in a fresh, disposable kernel while the checks and answers stay in the page; infinite-loop recovery | none | `create`, `run`, `writeFile`, `waitForServer`, `http`, `destroy` |
| Express + SQLite REST API with a live API tester | `rest-api.html` | Express 5 CRUD API, validation, persistence in `data/tasks.sqlite`, OpenAPI-driven tester, in-runtime contract tests | express, sql.js | `waitForServer`, `http`, `httpJson`, `kill` |
| React + Vite mini IDE with hot reload | `react-ide.html` | File tree, tabs, terminal, preview, console; autosave triggers React Fast Refresh with state kept; production build | vite, react, @vitejs/plugin-react | `mountPreview`, `PreviewInspector`, `writeFile` |
| Markdown docs → static site builder | `docs-builder.html` | Front matter, nav, TOC, highlighting, search index, sitemap, ZIP download, watch mode | marked, gray-matter, highlight.js, fflate | `run`, `readFileBytes`, `mountPreview().reload` |
| CI-style test runner | `test-runner.html` | Install → syntax check → vitest / jest / mocha / node:test, one merged report with diffs, JUnit XML export | vitest, jest, mocha | `run({ onData })`, `readFile` |

Also included: `gallery.html` (the index for these apps), `web-ide.html` (the smallest starter) and `index.html` (the original React + Express + SQLite demo).

## Running them

```bash
npm run serve:examples        # http://localhost:8090/examples/gallery.html
```

The pages must be served over HTTP with cross-origin isolation (`Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`). The example server and the deployment config (`netlify.toml`) both send these headers. `file://` does not work. Installs download from the public npm registry unless you configure a private registry (see `PRIVATE_REGISTRIES_AND_SSO.md`).

End-to-end check in headless Chromium (needs the live registry):

```bash
npm run e2e:examples          # EXAMPLES=restApi,testRunner to run a subset
```

## How the comparison was made

- **WebNoder 3.0.0-rc.6:** each page was driven through its UI by `test/browser/sdk-examples-e2e.cjs` in headless Chromium 158 on Linux (2 CPUs), in December 2026.
- **NodePod 1.11.2** (`@r1ck404/nodepod`): the same files and commands ran in its headless mode (`@r1ck404/nodepod/headless`) on Node.js 22. Its host-side `request()` was used for HTTP, which is the fair counterpart to `kernel.http()`. Headless mode is not the browser build. Anything that needs a browser preview (Fast Refresh) is marked *not measured*. The Vite check is marked *not verified* because NodePod's esbuild-wasm initialisation tried an `https:` import that the headless host refuses.
- **WebContainers:** **not run.** It loads from StackBlitz and needs a commercial API key for for-profit production use. Its column says **Documented** where StackBlitz's public docs or demos claim support. Treat those cells as vendor claims, not measurements.

Cells in the tables read:
- **Works / Fails / Partial:** measured by us.
- **Documented:** a vendor claim we did not test.
- **n/a:** not applicable, or a licensing fact.

### Measured results

| Workload | WebNoder 3.0.0-rc.6 (Chromium) | NodePod 1.11.2 (headless) | WebContainers |
| --- | --- | --- | --- |
| `node --test --test-reporter=tap`, exit 1 on failure | ✔ | ✖ `test is not a function` | Documented |
| `npm install express sql.js` | ✔ | ✔ | Documented |
| Express 5 `POST` with JSON body → 201 | ✔ 201, 422 on invalid input, 400 on malformed JSON | ✖ 422 because `express.json()` saw no body (a plain `node:http` body arrives) | Documented |
| 20 sequential host → server GETs | ✔ 31 ms | ✔ 15 ms | No host request API |
| Vite 7 + `@vitejs/plugin-react` dev server | ✔ | Not verified (esbuild-wasm init, headless) | Documented |
| React Fast Refresh keeps state after an edit | ✔ 60–200 ms edit → DOM (3 runs) | Not measured | Documented |
| marked + gray-matter + highlight.js + fflate build | ✔ | ✔ | Documented |
| vitest 3 `run --reporter=json` | ✔ all four pools, default `forks`, no cross-origin isolation needed | ✖ tinypool startup error | Documented |
| mocha 11 `--reporter json` | ✔ | ✔ | Documented |
| jest 30 `--json` with `jest.fn`, `jest.mock`, fake timers | ✔ | ✖ `require.resolve.paths is not a function` | Documented |
| jest 30 native ESM (`--experimental-vm-modules`, `jest.unstable_mockModule`) | ✔ | Not measured | Not measured |

The WebNoder timings printed by the e2e run (warm npm registry) are in the `TIMINGS` line of `npm run e2e:examples`. Numbers vary with network and CPU; treat them as indicative.

### Grading: what the course playground protects, and what it does not

Each Submit gets a new kernel in a sandboxed iframe with an opaque origin. Only the learner's file and a small driver go into it, and it is destroyed afterwards. The hidden checks and expected values live only in the page's JavaScript. The page calls the learner's exported functions through `kernel.http()`, compares the replies itself, and times the retry backoff on its own clock. `npm run e2e:examples` submits these attacks, and none of them earns a mark it did not earn honestly:
- printing a fake TAP "all passed" report;
- patching `assert` or `Object.is`;
- searching the grader kernel's files for the answers;
- running its own server on the driver's port;
- patching `JSON.stringify`, `Array.prototype` or the http response methods to rewrite the recorded calls;
- infinite loops at load time and inside a function.

Each loop ends at the 10 s limit, when the kernel is destroyed (measured: 10.2 s).

What it does not protect: the score is computed in the learner's own browser, so anyone can edit the page, its JavaScript or `localStorage` in DevTools. The submitted code also runs in the same process as the driver. Code that rewrites runtime internals could change what the driver reports, but only to show behaviour it could also have produced honestly; the expected answers are never in its reach. For marks that count, re-run the same checks on a server.

### Fixed in the runtime while building these examples

- **vitest:** every pool works, including the default `forks`, plus `threads`, `vmThreads` and `vmForks`, on a page without cross-origin isolation. `test-runner.html` uses the default `forks` pool. The forks hang came from a `v8.serialize` stub. Pages without cross-origin isolation now get an emulated `SharedArrayBuffer`. Memory that is really shared between workers still needs a cross-origin-isolated page.
- **jest native ESM:** `node --experimental-vm-modules` exposes `vm.SourceTextModule`, `SyntheticModule` and `Module`. `vm.compileFunction` supports `importModuleDynamically` with Node's exact error codes. `test-runner.html` runs an ESM jest suite next to the CommonJS one.
- **Grading isolation:** see above. The old design ran hidden `node:test` files inside the learner's kernel and read their TAP output, which a submission could forge.
- **`res.end(chunk)`:** this no longer goes through `res.write`, matching Node's internal `write_`. A wrapper around `write` used to see the final chunk as well.

- **`node:test`:** tests now run on their own after the entry module evaluates. A failure sets exit code 1 (before this, test files exited 0 without running). There are `spec`, `tap` and `dot` reporters. `node --test` discovers files, and globs and `--test-name-pattern` are supported. This is covered by `test/node-test-runner.test.mjs`.
- **`MessagePort` in IPC:** inside an IPC payload, a `worker_threads` `MessagePort` now serializes to `{}` as in Node, instead of throwing.
- **`node --check`:** it used to run the file. It now only parses the file (CommonJS, or ESM with top-level await) and exits 1 on a SyntaxError.
- **`vm` contexts with host accessors:** jest-environment-node copies `performance`, `crypto` and other host getters onto its context. Reading or overwriting them through the context threw `Illegal invocation`, which broke every jest 30 run. jest 30 now works, including fake timers.

## Licensing

These examples are part of the proprietary WebNoder SDK (© Beyoneer XYZ team). Use requires a signed licence; contact the Beyoneer XYZ Team at https://beyoneer.xyz. Node.js® is a registered trademark of the OpenJS Foundation; WebNoder is not affiliated with or endorsed by it. WebContainers and StackBlitz are trademarks of StackBlitz, Inc.; NodePod is a project by its respective authors. Product names are used only to identify the products compared.
