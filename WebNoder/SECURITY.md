# Security

## Reporting a vulnerability

Report security issues privately to the Beyoneer XYZ team through
<https://beyoneer.xyz> with the subject "Security report". Do not open a public
issue, pull request or discussion for a suspected vulnerability.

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
