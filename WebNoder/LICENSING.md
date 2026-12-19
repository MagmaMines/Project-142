# Licensing WebNoder

WebNoder is proprietary software of the **Beyoneer XYZ team**. It is not open
source and it is not free to use. **Every use needs a signed license
agreement**, including evaluation, development and production. The terms are in
[LICENSE](LICENSE).

**To buy a license, a support plan or an SLA, contact the Beyoneer XYZ team at
<https://beyoneer.xyz>.** Only the Beyoneer XYZ team can grant a license. No
reseller, fork or third-party copy can grant one.

## License types

Every license is a custom agreement. These are the usual starting points:

| License | For | Typical scope |
| --- | --- | --- |
| **Evaluation** | Teams assessing WebNoder before buying | Time-limited, non-production, named evaluators. Still needs a signed agreement. |
| **Internal** | Companies running WebNoder in their own tools | Named applications and domains used by your own staff. |
| **Commercial application** | Companies shipping WebNoder inside their own product or website | Named products and domains. Your end users use it through your product; they do not get a license to WebNoder itself. |
| **OEM / platform** | Web IDE, education and developer-platform vendors embedding WebNoder as the Node.js-compatible runtime of their product | Redistribution inside your product, white-label options, the SDK and adapters, and an optional source license. |
| **Source** | Licensees who need to build and audit WebNoder themselves | Read and build access to the source under the agreement's confidentiality and modification terms. |

The agreement sets the fees, the term, the number of products, domains or
seats, the territory, whether source access is included, and the support plan
and SLA ([SUPPORT_AND_SLA.md](SUPPORT_AND_SLA.md)).

## Term and renewal

Licenses are granted for the term written in the agreement, usually yearly with
renewal. A perpetual license for a specific version can be agreed. When a term
ends without renewal, use must stop unless the agreement says otherwise.

## The license certificate

Each signed agreement comes with a **WebNoder License Certificate**. It records
the licensee, the license type and scope, the licensed versions, the term, the
support plan and a certificate ID. Keep it with your records; your auditors,
procurement and legal teams can use it as proof of license. The fields are
shown in [docs/legal/LICENSE_CERTIFICATE_TEMPLATE.md](docs/legal/LICENSE_CERTIFICATE_TEMPLATE.md).

To check that a certificate is genuine, or to have one reissued after a company
name change, contact the Beyoneer XYZ team at <https://beyoneer.xyz> with the
certificate ID.

## What every license includes

- The runtime library, the SDK (`webnoder`, `webnoder/vite`, `webnoder/next`,
  `webnoder/server`, `webnoder/registry-proxy`), the service worker and the
  reference IDE, for the scope in your agreement.
- TypeScript declarations, the [API reference](API_REFERENCE.md), the
  [integration guide](WEB_IDE_INTEGRATION.md) and release evidence
  ([BROWSER_SUPPORT.md](BROWSER_SUPPORT.md)).
- Updates released during the term.
- Support at the level of your plan ([SUPPORT_AND_SLA.md](SUPPORT_AND_SLA.md)).

## Third-party components

WebNoder contains third-party open-source components under permissive licenses
(MIT, BSD-3-Clause, ISC, Apache-2.0, Zlib). They keep their own licenses, and
your WebNoder agreement does not limit the rights those licenses give you for
those components. Their full license texts and credits are in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). When you redistribute WebNoder
under an OEM license, ship that file with it.

## Trademarks, copyright and takedowns

See [LEGAL.md](LEGAL.md). In short: Node.js® is a registered trademark of the
OpenJS Foundation, and WebNoder is not affiliated with or endorsed by it.
Unlicensed copies of WebNoder are infringing, and we act on them.
