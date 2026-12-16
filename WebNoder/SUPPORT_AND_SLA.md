# Support and SLA

Support plans and SLAs are sold with a WebNoder license. To buy or upgrade a
plan, contact the Beyoneer XYZ team at <https://beyoneer.xyz>. The binding
terms are those in your signed agreement; this page describes the standard
plans the agreements start from.

## What the SLA covers, and what it does not

WebNoder runs **entirely client-side**: in your users' browsers, served from
**your** hosting. No Beyoneer XYZ server is in the path when your product runs
code, installs packages or serves previews. So:

- **Covered: defects in WebNoder.** The SLA is about how fast we respond to,
  work around and fix problems in the runtime, SDK, adapters, service worker
  and reference IDE.
- **No uptime figure for the runtime.** There is no Beyoneer XYZ service whose
  uptime could take your product down. Your product's availability is that of
  your own hosting and CDN.
- **Not covered:** outages or misconfiguration of your hosting, CDN, headers
  (COOP/COEP) or proxies; the public npm registry or your private registry;
  your identity provider; browser or operating-system bugs outside our
  documented workarounds; unsupported browsers or environments
  ([BROWSER_SUPPORT.md](BROWSER_SUPPORT.md)); modified copies of WebNoder; and
  capabilities documented as out of scope (native addons, raw external
  sockets, and others in [ENTERPRISE_READINESS.md](ENTERPRISE_READINESS.md)).
  We still help diagnose these on a best-effort basis when the cause is
  unclear.

## Severity levels

| Severity | Meaning |
| --- | --- |
| **S1 Critical** | A WebNoder defect stops production use for all or most of your users, or is an exploitable security vulnerability, and there is no workaround. |
| **S2 High** | A major feature is broken or badly degraded in production, or a workaround is impractical. |
| **S3 Normal** | A feature misbehaves but a reasonable workaround exists, or a non-production issue. |
| **S4 Low** | Questions, documentation and feature requests. |

## Standard plans

| | Standard | Enterprise |
| --- | --- | --- |
| Channel | Support portal / email through <https://beyoneer.xyz> | Same, plus a named contact and a shared channel |
| Coverage hours | Business hours, Monday to Friday | 24×7 for S1, business hours for S2–S4 |
| First response, S1 | 8 business hours | 2 hours |
| First response, S2 | 1 business day | 4 business hours |
| First response, S3 | 2 business days | 1 business day |
| First response, S4 | 5 business days | 2 business days |
| Workaround or fix target, S1 | 5 business days | 2 calendar days |
| Workaround or fix target, S2 | Next minor release | 10 business days |
| Security fixes | In a patch release | In a patch release, with advance notice before public disclosure |
| Updates | Included during the term | Included, plus a release preview channel |

Response times run from when we receive a complete report: the WebNoder
version, the browser and version, `kernel.diagnostics()` output, and the
smallest set of steps or project that shows the problem. Targets are targets
for providing a fix, workaround or clear plan; some browser-engine issues need
a browser vendor fix that we can only work around.

Service credits, if any, and the remedies for missed targets are defined in
your agreement.

## Supported versions

- The current release line receives fixes and security updates.
- The previous minor release receives security and S1 fixes for 12 months
  after its successor ships, unless your agreement says otherwise.
- Breaking changes are listed in [CHANGELOG.md](CHANGELOG.md) before release.

## Reporting a security issue

See [SECURITY.md](SECURITY.md). Do not file security issues publicly.

## Before you open a ticket

1. Check the release you run against [BROWSER_SUPPORT.md](BROWSER_SUPPORT.md)
   and the known limits in [ENTERPRISE_READINESS.md](ENTERPRISE_READINESS.md).
2. Collect `kernel.diagnostics()` and the browser console log.
3. Note whether the page is cross-origin isolated (`crossOriginIsolated` in the
   console), because several capabilities depend on it.
