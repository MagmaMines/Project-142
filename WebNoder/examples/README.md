# WebNoder SDK examples

Five complete apps built on the public SDK entry point (`import { create } from 'webnoder'`, here `../o/embed/kernel.mjs`). Each runs real npm packages and Node.js-style programs in the browser tab, with no backend. Each page ends with a **Compare** section: the same app written for WebContainers and NodePod, plus a table of what works where.

| App | File | What it shows | npm packages | Main SDK calls |
| --- | --- | --- | --- | --- |
| Course playground with graded exercises | `playground.html` | Learners Run and Submit code; hidden `node:test` graders give a per-check score from TAP; infinite-loop recovery | none | `run`, `writeFile`, `removeFile`, `timeoutMs` |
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
| `node --test --test-reporter=tap` grader, exit 1 on failure | ✔ | ✖ `test is not a function` | Documented |
| `npm install express sql.js` | ✔ | ✔ | Documented |
| Express 5 `POST` with JSON body → 201 | ✔ 201, 422 on invalid input, 400 on malformed JSON | ✖ 422 because `express.json()` saw no body (a plain `node:http` body arrives) | Documented |
| 20 sequential host → server GETs | ✔ 31 ms | ✔ 15 ms | No host request API |
| Vite 7 + `@vitejs/plugin-react` dev server | ✔ | Not verified (esbuild-wasm init, headless) | Documented |
| React Fast Refresh keeps state after an edit | ✔ 60–200 ms edit → DOM (3 runs) | Not measured | Documented |
| marked + gray-matter + highlight.js + fflate build | ✔ | ✔ | Documented |
| vitest 3 `run --reporter=json` | ◐ with `pool: 'threads'`; the default `forks` pool hangs | ✖ tinypool startup error | Documented |
| mocha 11 `--reporter json` | ✔ | ✔ | Documented |
| jest 30 `--json` with `jest.fn`, `jest.mock`, fake timers | ✔ | ✖ `require.resolve.paths is not a function` | Documented |

The WebNoder timings printed by the e2e run (warm npm registry) are in the `TIMINGS` line of `npm run e2e:examples`. Numbers vary with network and CPU; treat them as indicative.

### Known limits found while building these examples

- **vitest:** the default `forks` pool hangs in WebNoder. Use `pool: 'threads'`, which needs a cross-origin-isolated page. The pool spawns child processes over IPC, which is the part that fails.
- **jest:** CommonJS test suites run with jest's default config. jest's native ESM mode (`--experimental-vm-modules`) was not tested.
- **Grading isolation:** the course grader runs the learner's code in the same browser tab. It is safe against infinite loops (`timeoutMs` stops the kernel and the app restarts it), but it is not a security boundary against a determined learner. For exams with stakes, grade on a server as well.

### Fixed in the runtime while building these examples

- **`node:test`:** tests now run on their own after the entry module evaluates. A failure sets exit code 1 (before this, test files exited 0 without running). There are `spec`, `tap` and `dot` reporters. `node --test` discovers files, and globs and `--test-name-pattern` are supported. This is covered by `test/node-test-runner.test.mjs`.
- **`MessagePort` in IPC:** inside an IPC payload, a `worker_threads` `MessagePort` now serializes to `{}` as in Node, instead of throwing.
- **`node --check`:** it used to run the file. It now only parses the file (CommonJS, or ESM with top-level await) and exits 1 on a SyntaxError.
- **`vm` contexts with host accessors:** jest-environment-node copies `performance`, `crypto` and other host getters onto its context. Reading or overwriting them through the context threw `Illegal invocation`, which broke every jest 30 run. jest 30 now works, including fake timers.

## Licensing

These examples are part of the proprietary WebNoder SDK (© Beyoneer XYZ team). Use requires a signed licence; contact the Beyoneer XYZ Team at https://beyoneer.xyz. Node.js® is a registered trademark of the OpenJS Foundation; WebNoder is not affiliated with or endorsed by it. WebContainers and StackBlitz are trademarks of StackBlitz, Inc.; NodePod is a project by its respective authors. Product names are used only to identify the products compared.
