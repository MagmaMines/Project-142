#!/usr/bin/env node
/**
 * CycloneDX 1.5 software bill of materials for what WebNoder ships.
 *
 * Source of truth: third_party/components.json (the same inventory that
 * THIRD_PARTY_NOTICES.md is generated and audited from, so the SBOM cannot list
 * a different set of components than the notices). Each component gets its
 * version, SPDX license (id or expression), package URL, upstream reference,
 * which artifact ships it, and the pinned SHA-256 of vendored WebAssembly
 * binaries. The Rust crates compiled into those binaries are nested
 * components (pkg:cargo). The shipped files themselves are `file` components
 * with their SHA-256, so the SBOM is bound to the exact bytes of a candidate.
 *
 * The output is deterministic: no wall-clock timestamp unless
 * SOURCE_DATE_EPOCH is set, and the serial number is derived from the content.
 *
 *   node tools/sbom.mjs                 # print the SBOM for the working tree artifacts
 *   node tools/sbom.mjs --out FILE      # write it
 *
 * tools/package-release.mjs writes webnoder.cdx.json into every candidate, and
 * the release workflow attests it (actions/attest-sbom) next to the build
 * provenance of the same files.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { loadInventory } from './third-party-notices.mjs';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SBOM_FILE = 'webnoder.cdx.json';
const SUPPLIER = { name: 'Beyoneer XYZ team', url: ['https://beyoneer.xyz'] };
const SPDX_ID = /^[A-Za-z0-9.+-]+$/;

const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

/** CycloneDX `licenses` entry: a single SPDX id, or an SPDX expression. */
export function licenseEntry(license) {
  const text = String(license || '').trim();
  if (!text) return [];
  if (SPDX_ID.test(text)) return [{ license: { id: text } }];
  return [{ expression: text }];
}

/** Package URL (purl) for an inventory component, from its upstream source. */
export function purlFor(component) {
  const source = String(component.source || '');
  const npm = /^https:\/\/www\.npmjs\.com\/package\/(.+?)\/v\/([^/]+)$/.exec(source);
  if (npm) {
    const name = npm[1].startsWith('@') ? '%40' + npm[1].slice(1) : npm[1];
    return `pkg:npm/${name}@${npm[2]}`;
  }
  const github = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/([^/]+)\//.exec(source);
  if (github) return `pkg:github/${github[1]}/${github[2]}@${github[3]}`;
  return undefined;
}

function uuidFrom(hex) {
  // RFC 4122 layout (version 5-style bits) derived from the content hash.
  const h = hex.slice(0, 32).split('');
  h[12] = '5';
  h[16] = ((parseInt(h[16], 16) & 0x3) | 0x8).toString(16);
  const s = h.join('');
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20, 32)}`;
}

/**
 * Builds the SBOM.
 * @param {{ base?: string, files?: Array<{ name: string, bytes: Buffer|string }>, timestamp?: string }} options
 *   `files`: shipped files to bind (defaults to the IDE artifact and the SDK bundle in the tree).
 */
export function buildSbom({ base = root, files, timestamp } = {}) {
  const pkg = JSON.parse(fs.readFileSync(path.join(base, 'package.json'), 'utf8'));
  const inventory = loadInventory(base);
  const shipped = files || [
    { name: 'webnoder-standalone.html', bytes: fs.readFileSync(path.join(base, 'webnoder-standalone.html')) },
    { name: 'webnoder-kernel.js', bytes: fs.readFileSync(path.join(base, 'o', 'embed', 'webnoder-kernel.js')) },
  ];
  const productRef = `pkg:generic/webnoder@${pkg.version}`;
  const components = inventory.components.map(c => {
    const purl = purlFor(c);
    const component = {
      type: 'library',
      'bom-ref': 'component:' + c.id,
      supplier: undefined,
      name: c.name,
      version: c.version,
      description: c.role,
      licenses: licenseEntry(c.license),
      purl,
      hashes: (c.binaries || []).length === 1 ? [{ alg: 'SHA-256', content: c.binaries[0].sha256 }] : undefined,
      externalReferences: [{ type: /github\.com/.test(c.source) && !/npmjs/.test(c.source) ? 'vcs' : 'distribution', url: c.source }],
      properties: [
        { name: 'webnoder:shippedIn', value: c.shippedIn.join(',') },
        ...(c.binaries || []).map(b => ({ name: 'webnoder:binary', value: `${b.upstream} sha256:${b.sha256}` })),
      ],
      components: c.crateList.length ? c.crateList.map(line => {
        const [name, version] = line.split(/\s+/);
        return {
          type: 'library',
          'bom-ref': `component:${c.id}:cargo:${name}@${version}`,
          name, version,
          purl: `pkg:cargo/${name}@${version}`,
          properties: [{ name: 'webnoder:note', value: 'Rust crate in the upstream Cargo.lock of this WebAssembly binary (build-time proc-macro crates included)' }],
        };
      }) : undefined,
    };
    return JSON.parse(JSON.stringify(component));
  });
  const fileComponents = shipped.map(file => ({
    type: 'file',
    'bom-ref': 'file:' + file.name,
    name: file.name,
    hashes: [{ alg: 'SHA-256', content: sha256(file.bytes) }],
  }));
  const bom = {
    bomFormat: 'CycloneDX',
    specVersion: '1.5',
    serialNumber: '',
    version: 1,
    metadata: {
      ...(timestamp ? { timestamp } : {}),
      tools: { components: [{ type: 'application', name: 'webnoder tools/sbom.mjs', version: pkg.version }] },
      component: {
        type: 'application',
        'bom-ref': productRef,
        supplier: SUPPLIER,
        name: 'WebNoder',
        version: pkg.version,
        description: 'Node.js-compatible browser runtime, IDE and SDK',
        licenses: [{ license: { name: 'LicenseRef-WebNoder-Proprietary', url: 'https://beyoneer.xyz' } }],
        purl: productRef,
      },
      supplier: SUPPLIER,
    },
    components: [...components, ...fileComponents],
    dependencies: [
      { ref: productRef, dependsOn: [...components.map(c => c['bom-ref']), ...fileComponents.map(f => f['bom-ref'])] },
      ...components.filter(c => c.components).map(c => ({ ref: c['bom-ref'], dependsOn: c.components.map(x => x['bom-ref']) })),
    ],
  };
  bom.serialNumber = 'urn:uuid:' + uuidFrom(sha256(JSON.stringify(bom)));
  return bom;
}

/** Structural checks used by tests and the candidate packager. Returns a list of problems. */
export function validateSbom(bom, { base = root } = {}) {
  const problems = [];
  if (bom.bomFormat !== 'CycloneDX' || bom.specVersion !== '1.5') problems.push('not a CycloneDX 1.5 document');
  if (!/^urn:uuid:[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(bom.serialNumber || '')) problems.push('serialNumber is not an RFC 4122 URN');
  const inventory = loadInventory(base);
  const refs = new Set();
  const walk = list => { for (const c of list || []) { if (refs.has(c['bom-ref'])) problems.push('duplicate bom-ref ' + c['bom-ref']); refs.add(c['bom-ref']); walk(c.components); } };
  walk(bom.components);
  for (const c of inventory.components) {
    const entry = bom.components.find(x => x['bom-ref'] === 'component:' + c.id);
    if (!entry) { problems.push('missing component ' + c.id); continue; }
    if (entry.version !== c.version) problems.push(`${c.id}: version ${entry.version} != ${c.version}`);
    if (!entry.licenses || !entry.licenses.length) problems.push(`${c.id}: no license`);
    for (const binary of c.binaries || []) if (!entry.properties.some(p => p.value.includes(binary.sha256))) problems.push(`${c.id}: binary hash missing`);
    if (c.crateList.length !== (entry.components || []).length) problems.push(`${c.id}: crate count differs`);
  }
  for (const dependency of bom.dependencies || []) {
    if (dependency.ref !== bom.metadata.component['bom-ref'] && !refs.has(dependency.ref)) problems.push('dependency on unknown ref ' + dependency.ref);
    for (const ref of dependency.dependsOn) if (!refs.has(ref)) problems.push('dependsOn unknown ref ' + ref);
  }
  return problems;
}

export function timestampFromEnv(env = process.env) {
  const epoch = Number(env.SOURCE_DATE_EPOCH);
  return Number.isFinite(epoch) && epoch > 0 ? new Date(epoch * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z') : undefined;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const outIndex = args.indexOf('--out');
  const bom = buildSbom({ timestamp: timestampFromEnv() });
  const problems = validateSbom(bom);
  if (problems.length) { for (const p of problems) console.error('sbom: ' + p); process.exit(1); }
  const text = JSON.stringify(bom, null, 2) + '\n';
  if (outIndex >= 0) { fs.writeFileSync(args[outIndex + 1], text); console.log(`sbom: wrote ${args[outIndex + 1]} (${bom.components.length} top-level components)`); }
  else process.stdout.write(text);
}
