#!/usr/bin/env node
/** Build a reproducible, integrity-checked candidate bundle (not a public release). */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { build as buildEmbed } from './build-embed.mjs';
import { sdkFiles, integrationDocs, browserEvidenceFiles, exampleFiles } from './sdk-files.mjs';
import { root, verifyArtifact, ARTIFACT_NAME } from './build-standalone.mjs';
import { run as auditNotices } from './third-party-notices.mjs';
import { buildSbom, validateSbom, timestampFromEnv, SBOM_FILE } from './sbom.mjs';

const outDir = path.resolve(process.argv[2] || path.join(root, 'dist', 'webnoder-candidate'));
const artifactPath = path.join(root, ARTIFACT_NAME);
if (!fs.existsSync(artifactPath)) throw new Error('standalone artifact is missing; run npm run build:standalone');
const html = fs.readFileSync(artifactPath, 'utf8');
const { problems, manifest } = verifyArtifact(html);
if (problems.length) throw new Error('artifact failed verification:\n' + problems.map(x => ' - ' + x).join('\n'));
if (!manifest) throw new Error('artifact has no integrity manifest');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const digest = crypto.createHash('sha256').update(html).digest('hex');
const sourceEmbed = fs.readFileSync(path.join(root, 'o/embed/webnoder-kernel.js'));
if (!sourceEmbed.equals(Buffer.from(buildEmbed()))) throw new Error('embed bundle is stale; run npm run build:runtime');
const packagedSources = [...sdkFiles, ...integrationDocs, ...browserEvidenceFiles, ...exampleFiles];
for (const file of packagedSources) if (!fs.statSync(path.join(root, file)).isFile()) throw new Error('missing SDK package file: ' + file);
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'webnoder-standalone.html'), html);
/* The headless embed client ships next to the IDE file: third-party pages load
 * it instead of the whole IDE (see EMBEDDING.md). */
const embedPath = path.join(root, 'o', 'embed', 'webnoder-kernel.js');
if (!fs.existsSync(embedPath)) throw new Error('embed bundle is missing; run node tools/build-embed.mjs');
const embed = fs.readFileSync(embedPath);
fs.writeFileSync(path.join(outDir, 'webnoder-kernel.js'), embed);
/* The flat files carry third-party code too, so their notices travel with them. */
const notices = auditNotices({ check: true });
if (notices.problems.length) throw new Error('third-party notices are stale or incomplete:\n' + notices.problems.map(x => ' - ' + x).join('\n'));
fs.copyFileSync(path.join(root, 'THIRD_PARTY_NOTICES.md'), path.join(outDir, 'THIRD_PARTY_NOTICES.md'));
// Preserve the original flat global bundle and add a complete local-install
// package. Keep o/embed + o/site relative paths intact for Node adapters.
const checksumFiles = ['webnoder-standalone.html', 'webnoder-kernel.js', 'THIRD_PARTY_NOTICES.md'];
for (const source of packagedSources) {
  const target = path.join('sdk', source);
  fs.mkdirSync(path.dirname(path.join(outDir, target)), { recursive: true });
  fs.copyFileSync(path.join(root, source), path.join(outDir, target));
  checksumFiles.push(target);
}
const sdkPackage = {
  name: pkg.name, version: pkg.version, private: true, license: pkg.license,
  description: 'WebNoder SDK: Node.js-compatible browser runtime by the Beyoneer XYZ team. Proprietary; use requires a signed license.',
  engines: pkg.engines, files: ['o', 'examples', ...integrationDocs, ...browserEvidenceFiles, 'README.md'], exports: pkg.exports,
};
fs.writeFileSync(path.join(outDir, 'sdk/package.json'), JSON.stringify(sdkPackage, null, 2) + '\n');
fs.writeFileSync(path.join(outDir, 'sdk/README.md'), `# Browser runtime SDK candidate

This is a private internal candidate, not a published npm release.

Install from a local path in your own web IDE: \`npm install /absolute/path/to/sdk\`.
Use \`import { create } from 'webnoder'\` in a client-side component/module.
No runtime Node dependencies are required. The package includes TypeScript
exports and Vite, Next, and Node server adapters. Native OS execution is not provided.

License: proprietary (© Beyoneer XYZ team). Use requires a signed license
agreement; see LICENSE and LICENSING.md, and contact the Beyoneer XYZ team at
https://beyoneer.xyz. Support and SLA: SUPPORT_AND_SLA.md.
Third-party components and their licenses: THIRD_PARTY_NOTICES.md.
Trademarks, copyright and takedowns: LEGAL.md. Node.js® is a registered
trademark of the OpenJS Foundation; WebNoder is not affiliated with or endorsed
by it.

Start with [WEB_IDE_INTEGRATION.md](WEB_IDE_INTEGRATION.md) and
[API_REFERENCE.md](API_REFERENCE.md). The small example is
[examples/web-ide.html](examples/web-ide.html); serve this directory over HTTP,
not file://. Five complete apps (course playground, Express + SQLite API,
React + Vite IDE, docs builder, CI test runner) start at examples/gallery.html,
with comparisons in examples/README.md. The React/Express/SQLite demo is examples/index.html.
Review ENTERPRISE_READINESS.md and the outer CANDIDATE-STATUS.txt before distribution.
`);
checksumFiles.push('sdk/package.json', 'sdk/README.md');
fs.writeFileSync(path.join(outDir, 'CANDIDATE-STATUS.txt'), [
  `Product: ${pkg.name} ${pkg.version}`,
  `Artifact SHA-256: ${digest}`,
  `Manifest format: ${manifest.format}`,
  `Embedded sources: ${manifest.sources.length}`,
  '',
  'INTERNAL CANDIDATE ONLY — NOT CLEARED FOR COMMERCIAL DISTRIBUTION.',
  `Package metadata declares private=${Boolean(pkg.private)} and license=${pkg.license || 'UNSET'} (proprietary — see LICENSE, (c) Beyoneer XYZ team).`,
  'Product licensing is declared: proprietary under the WebNoder Proprietary License (LICENSE).',
  `Third-party notices: THIRD_PARTY_NOTICES.md (${notices.components} components, verbatim upstream license texts, wasm binaries pinned to upstream sha256; audited by tools/third-party-notices.mjs --check). Not yet reviewed by counsel; the Rust crates inside the two wasm binaries are inventoried, not reproduced.`,
  `Software bill of materials: ${SBOM_FILE} (CycloneDX 1.5, generated from third_party/components.json and bound to the SHA-256 of every file listed in SHA256SUMS).`,
  'Provenance: candidates built by .github/workflows/release-candidate.yml carry a Sigstore-signed SLSA build provenance attestation and an SBOM attestation for every file; verify with: gh attestation verify <file> --repo MagmaMines/Project-142',
  'Remaining release gates: legal review of THIRD_PARTY_NOTICES.md and real-device browser sign-off (branded Chrome/Edge, macOS/iOS Safari). Automated evidence covers headless Chromium, Firefox and WebKit on Linux only (BROWSER_TEST_RESULTS.json).',
  'This package proves artifact integrity only; it is not a security certification or a claim of full Node.js compatibility.'
].join('\n') + '\n');
checksumFiles.push('CANDIDATE-STATUS.txt');
/* CycloneDX SBOM bound to the SHA-256 of every file in the candidate; the
 * release workflow attests it together with the build provenance. */
const sbom = buildSbom({ timestamp: timestampFromEnv(), files: checksumFiles.map(file => ({ name: file.split(path.sep).join('/'), bytes: fs.readFileSync(path.join(outDir, file)) })) });
const sbomProblems = validateSbom(sbom);
if (sbomProblems.length) throw new Error('SBOM is invalid:\n' + sbomProblems.map(x => ' - ' + x).join('\n'));
fs.writeFileSync(path.join(outDir, SBOM_FILE), JSON.stringify(sbom, null, 2) + '\n');
checksumFiles.push(SBOM_FILE);
fs.writeFileSync(path.join(outDir, 'SHA256SUMS'), checksumFiles.map(file => crypto.createHash('sha256').update(fs.readFileSync(path.join(outDir, file))).digest('hex') + '  ' + file.split(path.sep).join('/')).join('\n') + '\n');
console.log(`verified candidate bundle: ${outDir}`);
console.log(`version ${pkg.version}; sha256 ${digest}`);
console.log('commercial release: licensing declared (proprietary, LICENSE); third-party notices generated and audited; gated on legal review + real-device browser sign-off — see CANDIDATE-STATUS.txt');
