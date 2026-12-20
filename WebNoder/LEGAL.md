# Legal: trademarks, copyright, takedowns and credits

WebNoder © Beyoneer XYZ team. All rights reserved. Use needs a signed license;
see [LICENSE](LICENSE) and [LICENSING.md](LICENSING.md). Contact:
<https://beyoneer.xyz>.

## Trademarks

**Node.js® is a registered trademark of the OpenJS Foundation.** WebNoder is
not affiliated with, endorsed by or sponsored by the OpenJS Foundation or the
Node.js project. WebNoder is an independent, **Node.js-compatible** browser
runtime: it implements the Node.js APIs in JavaScript and WebAssembly so that
Node.js programs and npm packages can run in a browser. It is not Node.js, it
does not contain the Node.js executable, and it is not certified by the OpenJS
Foundation.

How we refer to Node.js, following the
[OpenJS Foundation Trademark Policy](https://trademark-policy.openjsf.org/):

- Only as a factual description of compatibility, for example
  "Node.js-compatible runtime" or "compared with Node.js 22.22.3". Never as
  part of our product, company or domain name, and never as a noun for our own
  product.
- Never with the Node.js logo, and never more prominently than the WebNoder
  name.
- With this notice on first use in customer-facing documents.

The runtime reports `process.version` as `v22.22.3+webnoder` and
`process.release.name` as `node` because npm packages read these values to
choose code paths. They are compatibility values, not a claim to be Node.js.

Other names that appear in the documentation and test reports, including
Chromium, Chrome, Firefox, Safari, WebKit, Edge, npm, Vite, React, Next.js,
Nuxt, Vue, Svelte, Angular, Express, webpack®, Electron®, ESLint® and Lodash®,
are trademarks of their respective owners. They identify what WebNoder was
tested with, not an endorsement, partnership or certification. The browser
images in `docs/browser-logos/` are copied unmodified from
[alrra/browser-logos](https://github.com/alrra/browser-logos) under its MIT
license and identify the engine under test (see
[docs/browser-logos/NOTICE.md](docs/browser-logos/NOTICE.md)).

"WebNoder" and "Beyoneer" are marks of Beyoneer XYZ. Do not use them for your
product, or to imply that we endorse it, without written permission.

## Copyright

The WebNoder source, compiled bundles, IDE, documentation and examples are
protected by copyright. The source being visible in a public repository does
not grant a license ([LICENSE](LICENSE), section 2).

Parts of WebNoder are derived from open-source projects (for example Node.js
`lib/path.js`, `lib/querystring.js`, `lib/url.js` and adapted ports of `util.inspect` and
`assert`, all MIT). Those parts stay under their original licenses, their
copyright notices are kept in the code, and their full license texts are in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Every embedded component is
under a permissive license (MIT, BSD-3-Clause, ISC, Apache-2.0, Zlib); none is
under a copyleft license that would conflict with proprietary licensing. CI
fails if a shipped file contains third-party code without attribution.

## Copyright and DMCA notices

### Reporting unlicensed copies of WebNoder

If you find WebNoder copied, redistributed, hosted or rebranded without a
license, tell us through <https://beyoneer.xyz> with the subject "Copyright
notice" and the location of the copy. We enforce our rights. This includes
sending notices to the hosting provider, package registry or app store under
the U.S. Digital Millennium Copyright Act (17 U.S.C. § 512), the Indian
Copyright Act, 1957 and the Information Technology (Intermediary Guidelines and
Digital Media Ethics Code) Rules, 2021, or the equivalent law where the copy is
hosted.

### If you believe WebNoder infringes your rights

Send a notice through <https://beyoneer.xyz> with the subject "Copyright
notice" containing:

1. your physical or electronic signature;
2. identification of the copyrighted work you say is infringed;
3. the material in WebNoder you say infringes it, with enough detail for us to
   find it (file, version, lines);
4. your name, address, telephone number and email address;
5. a statement that you believe in good faith that the use is not authorized by
   the copyright owner, its agent or the law; and
6. a statement, under penalty of perjury, that the information in the notice is
   accurate and that you are the owner or authorized to act for the owner.

These are the elements 17 U.S.C. § 512(c)(3) requires. We review every complete
notice, remove or replace material that infringes, and reply to the sender.

### Counter-notices

If material you posted was removed because of a notice from us and you believe
that was a mistake, you can send a counter-notice to the provider that removed
it, under that provider's process.

## Your projects

Code, files and data that you or your users create with WebNoder belong to you
or them. WebNoder runs in the browser and does not send project content to
Beyoneer XYZ.

## Credits

WebNoder is built by the Beyoneer XYZ team on the work of these open-source
projects, with thanks:

CodeMirror · xterm.js · esbuild (with the Go runtime in its WebAssembly build) ·
pako · semver · @noble/hashes · brotli-wasm and Dropbox rust-brotli · Node.js
(`path`, `querystring`, `url`, `util.inspect`, `assert` ports) · Rollup's WebAssembly
parser.

Versions, copyright holders and full license texts are in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md), generated from
`third_party/components.json`. The same notices are shown in the IDE under
**Help → Licenses**.

## Not legal advice

This page explains our policies. It is not legal advice to you. The
[LICENSE](LICENSE) and your signed agreement are the binding documents.
