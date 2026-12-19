# Security

## Reporting a vulnerability

Report security issues privately through GitHub's private vulnerability
reporting: <https://github.com/MagmaMines/Project-142/security/advisories/new>
("Report a vulnerability" on the repository's Security tab). The report and the
discussion stay visible only to you and the maintainers until an advisory is
published. If you cannot use GitHub, contact the Beyoneer XYZ team through
<https://beyoneer.xyz> and ask for a private channel. Do not open a public
issue, pull request or discussion for a suspected vulnerability.

The deployed IDE publishes the same contacts in
[`/.well-known/security.txt`](https://www.rfc-editor.org/rfc/rfc9116) (RFC 9116).

Please include the WebNoder version (`WebNoderKernel.version`), the browser
and version, whether the page was cross-origin isolated, and the smallest
steps or project that reproduce the issue.

We acknowledge security reports within the S1 first-response time of the
reporter's support plan ([SUPPORT_AND_SLA.md](SUPPORT_AND_SLA.md)), or within
5 business days for reporters without a plan. We keep reporters informed,
fix confirmed issues in a patch release, notify licensees before public
disclosure, and credit reporters who want to be credited.

## Security model in one page

- **Project code runs in a Web Worker inside a sandboxed, opaque-origin
  iframe.** It cannot reach the host page's DOM, cookies, `localStorage` or
  IndexedDB; the only bridge is a private `MessagePort`.
- **No server-side execution.** WebNoder has no backend that runs user code,
  so there is no server execution surface to attack.
- **Package integrity.** Every npm tarball is checked against the registry's
  `dist.integrity` (SHA-512) before it is written; a mismatch rolls the whole
  install back. Install lifecycle scripts do not run unless requested.
- **Network policy.** Outbound requests from project code follow a
  configurable external-network policy (`setNetworkConfig`), and the runtime
  frame's CSP limits which origins it can reach.
- **Private registries.** Credentials come from your host page at request time
  and are not written to the project; see
  [PRIVATE_REGISTRIES_AND_SSO.md](PRIVATE_REGISTRIES_AND_SSO.md).
- **Service worker.** Control messages are accepted only from the IDE's own
  window clients, and it caches only in-scope static assets and navigations.
- **Previews are sandboxed by default.** The app preview is an opaque-origin
  sandboxed frame. **Exception, off by default:** on a loopback host
  (`localhost`, `127.0.0.1`, `::1`) a developer can enable *Same-origin preview
  with HMR* in Editor settings. That setting is stored per browser (never in a
  workspace) and makes preview pages run on the IDE's origin, so code from the
  project being previewed can read every workspace stored in that browser and
  control the IDE. Enable it only for projects and packages you trust. Without
  it, the IDE refuses to serve project output on its own origin.

## Limits you should plan for

- WebNoder is designed for **trusted development projects**. It is not a
  hardened multi-tenant boundary for running hostile code.
- A worker cannot be pre-empted: project code can use CPU and memory until the
  tab is closed or the kernel is stopped. Storage quotas are enforced; heap is
  not.
- The runtime frame's CSP needs `'unsafe-inline'`, `'unsafe-eval'` and
  `'wasm-unsafe-eval'`, because the runtime compiles user modules. Your own
  page does not need `'unsafe-eval'`.
- No independent penetration test or SOC 2 / ISO 27001 certification has been
  completed yet. The mechanisms above are listed with evidence in
  [SECURITY_AUDIT.md](SECURITY_AUDIT.md), which is generated from the code.
