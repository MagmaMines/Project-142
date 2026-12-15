# WebNoder vs WebContainers vs NodePod

**Date:** 2026-12-15 · **Versions:** WebNoder 3.0.0-rc.6 (exact artifact checksums in `BROWSER_TEST_RESULTS.json`), NodePod `@r1ck404/nodepod` 1.11.2, WebContainers (StackBlitz, current public docs).

**How to read this table**

- **[M]** means we measured it ourselves. The same scripts ran on the same machine against WebNoder and NodePod, and the expected output came from real Node 22.22.3 or real `bash`.
- **[D]** means the vendor's own documentation or README.
- **[3P]** means a third-party write-up.
- WebContainers was **not measured**. Its runtime is closed and needs StackBlitz's hosted service, so its cells come only from the documentation.
- Speed is listed for completeness only. It was not a goal and is not weighted.

## 1. Measured results (WebNoder vs NodePod)

| Test | WebNoder | NodePod | Notes |
|---|---|---|---|
| Node.js behaviour checks (output must match real Node exactly) | **137/137** [M] | 91/137 [M] | `tools/node-differential.mjs` fixtures |
| Mixed 30-check set (Node APIs, crypto, shell, npm, known gaps) | **24/30** [M] | 18/30 [M] | WebNoder's 6 misses: 4 documented gaps (sync rsa-pss/DSA keygen, encrypted PEM, Zstd) + `execSync` and `fork` IPC, which need a browser with cross-origin isolation (they pass in Chromium) |
| Shell scripts with control flow (expected output from real `bash`) | **38/38** [M] | 26/38 [M] | NodePod fails: `while read` from a pipe, file or heredoc; `done > file`; `break 2`; subshells; `command -v`; `shift`; `read` field splitting |
| Glob `ls *.txt` | **all matches** [M] | first match only [M] | |
| Synchronous crypto (sign/verify, keygen) | **4/4** [M] | 0/4 [M] | |
| Node APIs (child_process, worker_threads, …) | 5/7 in the Node test harness, **7/7 in Chromium** [M] | 5/7 [M] | |
| `npm install` + run a real app | **2/2** [M] | 1/2 [M] | |
| Build tools (`vite build`, esbuild) | **both work** [M] | `vite build` fails [M] | |
| Startup | ~300 ms [M] | ~12 ms [M] | informational only |
| Install (same package) | ~2.2 s [M] | 1.0–1.4 s [M] | informational only |
| Download size | 8.3 MB, one self-contained file [M] | ~4 MB + CDN assets [M] | |

## 2. Feature and product comparison (all three)

| Area | WebNoder | WebContainers | NodePod |
|---|---|---|---|
| **How it runs Node** | Node API compatibility engine in a worker; optional native Node build in WASM when the page is cross-origin isolated | Real Node.js compiled to WebAssembly [D] | Node APIs reimplemented in TypeScript/JS [D] |
| **Source / licence** | Proprietary, owned by you | Closed runtime; **paid licence required** for commercial production use (prototypes free) [D] | Source-available: MIT + **Commons Clause** (restricts selling it) [D] |
| **Self-hosting / offline** | Yes: one static HTML file; runs from disk; offline shell | Only on the Enterprise tier (on-prem/VPC) [D] | Yes: npm package; static hosting supported [D] |
| **Required headers** | None (works everywhere); COOP/COEP unlocks threads, sync `child_process` and the native profile | COOP/COEP + SharedArrayBuffer required [D] | Optional; without them, sync `child_process` and threaded WASI are unavailable [D] |
| **Chrome / Edge** | **Verified**: 11/11 acceptance suites in headless Chromium 158, plus the Chromium acceptance job (with Chromium 159's sandboxed-iframe process isolation forced) on every push [M] | Full support [D] | "Evergreen browsers", no published matrix [D] |
| **Firefox** | **Verified**: 11/11 suites in CI (Firefox 159; green in every run since one test race was fixed; [run history](BROWSER_SUPPORT.md#current-evidence)), recorded evidence [M] | Beta; preview frames limited [D] | Not stated [D] |
| **Safari** | **Verified**: 11/11 suites in CI (WebKit 27.2; green in every run since the isolation fixes; [run history](BROWSER_SUPPORT.md#current-evidence)), including sync `child_process` [M] | Beta since 16.4; preview frames limited [D] | Not stated [D] |
| **Embedding in another site** | Supported; embed suite 19/19 on a third-party page [M] | Chromium only [D] | Supported [D] |
| **npm** | Built-in streamed installer; 45/45 heavy real-dependency checks (latest versions) [M] | Real npm, pnpm and yarn [D] | Built-in installer with browser cache [D] |
| **Frameworks** | 43/43 in the framework matrix; Vite, Next.js (dev + `next build --webpack` in Chromium), Nuxt 4.4, Express, React [M] | Vite, Next.js, Astro, SvelteKit, … (used by those projects' tutorials) [D] | Express, Hono, Elysia, esbuild; Vite "may run, heavier" [3P] |
| **Shell** | POSIX `sh`: pipes, redirects, `if`/`for`/`while`/`case`, functions, subshells, `read` [M]; bash-only syntax not supported | Closed-source `jsh`; reported to lack `sleep` and `date` [3P] | Bash-like: pipes, redirects, variables, `&&` [3P]; background jobs `cmd &` [D] |
| **`worker_threads`** | Real sibling Web Workers [M] | Supported (real Node) [D] | Stub [3P] |
| **`vm`, `http2`, `dgram`, `cluster`** | `vm` real-semantics evaluator; `dgram` virtual UDP bus; `http2`/`tls` honest stubs; `cluster` minimal [M] | Real Node modules within browser limits [D] | Stubs [3P] |
| **Native addons (`.node`)** | No | No: disabled via `--no-addons` [D] | No [D] |
| **Memory ceiling** | Next.js production build peaks ~3.5 GB in the tab [M] | Tab memory limit; "Out of memory: wasm memory" documented [D]; ~1–2 GB practical [3P] | Not published |
| **Private npm registries** | Built in, no extra licence: `.npmrc`/scopes/tokens, host-managed registries with `lock`, server registry proxy (tokens never reach the browser); 22 tests [M] | Enterprise tier only [D] | Not documented |
| **SSO** | Built in: OIDC (Entra ID, Okta, Google, Auth0, Keycloak) with PKCE and group rules; SAML via edge proxy JWT (Cloudflare Access, Google IAP) [M] | SAML SSO on the Enterprise tier [D] | No |
| **Security model** | Isolated worker; not a security certification | Marketed as secure [D] | "Not a hardened sandbox" [D] |
| **Support** | Your team | Paid licence includes StackBlitz team access [D] | One maintainer; sponsorship has no SLA [D] |

## 3. Known gaps (shared vs unique)

| Gap | WebNoder | WebContainers | NodePod |
|---|---|---|---|
| Native addons / native binaries (Turbopack, TS 7 native) | Gap | Gap [D] | Gap [D] |
| Browser tab memory for big builds | Gap | Gap [D] | Gap (not measured by vendor) |
| Sync `child_process` on Safari | **Supported** on COOP+COEP pages via a relay worker; `sync-process` suite passes in WebKit CI [M] | Beta browser [D] | Not stated |
| SAML parsed directly (no edge proxy / OIDC) | Gap (by design) | Supported, Enterprise [D] | Gap |
| Sync rsa-pss/DSA keygen, encrypted PEM, Zstd | Gap (explicit error codes) | Unknown (no public information) | Gap [M] |
| Bash-only shell syntax (`(( ))`, arrays, brace expansion) | Gap (explicit error / literal) | Unknown | Partly [M] |
| Commercial licence cost | None | **Paid** [D] | **Restricted** (Commons Clause) [D] |

## Sources

- WebContainers browser support: https://developer.stackblitz.com/platform/webcontainers/browser-support, https://webcontainers.io/guides/browser-support
- WebContainers commercial licence: https://webcontainers.io/enterprise
- WebContainers native addons / memory: https://webcontainers.io/guides/troubleshooting
- WebContainers support FAQ: https://developer.stackblitz.com/guides/user-guide/general-faqs
- NodePod README: https://github.com/R1ck404/Nodepod
- NodePod modules overview [3P]: https://codevre.com/docs/ide/nodepod/
- `jsh` limits [3P]: https://github.com/stackblitz/webcontainer-core/issues/1165
- Memory figure [3P]: https://fast.io/resources/bolt-new-file-limit/
