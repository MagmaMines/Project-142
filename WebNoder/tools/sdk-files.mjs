/** Explicit SDK distribution allowlist. No source workers, credentials, caches,
 * node_modules or repository metadata are copied into the candidate package. */
export const sdkFiles = [
  'o/embed/webnoder-kernel.js', 'o/embed/kernel.mjs', 'o/embed/kernel.cjs', 'o/embed/webnoder-kernel.d.ts',
  'o/embed/shared.mjs', 'o/embed/vite.mjs', 'o/embed/vite.d.ts',
  'o/embed/next.mjs', 'o/embed/next.d.ts', 'o/embed/server.mjs', 'o/embed/server.d.ts',
  'o/embed/http-adapter.mjs', 'o/embed/http-adapter.d.ts', 'o/embed/sso.mjs', 'o/embed/sso.d.ts',
  'o/embed/registry-proxy.mjs', 'o/embed/registry-proxy.d.ts',
  'o/site/coi-sw.js',
];
export const integrationDocs = [
  'LICENSE', 'THIRD_PARTY_NOTICES.md', 'TERMS_OF_SERVICE.md',
  'BROWSER_SUPPORT.md', 'API_REFERENCE.md', 'WEB_IDE_INTEGRATION.md', 'EMBEDDING.md',
  'WORKSPACE_RECOVERY.md', 'DEPLOYMENT.md', 'ENTERPRISE_READINESS.md', 'PRIVATE_REGISTRIES_AND_SSO.md',
  'LICENSING.md', 'SUPPORT_AND_SLA.md', 'LEGAL.md', 'SECURITY.md', 'CHANGELOG.md', 'GUIDE.md',
  'NODE_COMPATIBILITY_REPORT.md', 'FRAMEWORK_COMPATIBILITY_REPORT.md', 'SECURITY_AUDIT.md', 'PERFORMANCE_REPORT.md',
  'docs/legal/LICENSE_CERTIFICATE_TEMPLATE.md', 'docs/browser-logos/NOTICE.md',
];
export const browserEvidenceFiles = ['BROWSER_TEST_RESULTS.json'];
/* Example apps (static HTML/ESM over the public SDK entry point). One list
 * drives staging, the example server and the candidate package. */
export const exampleFiles = [
  'examples/index.html', 'examples/web-ide.html', 'examples/gallery.html',
  'examples/playground.html', 'examples/rest-api.html', 'examples/react-ide.html',
  'examples/docs-builder.html', 'examples/test-runner.html', 'examples/README.md',
  'examples/shared/kit.css', 'examples/shared/kit.mjs', 'examples/shared/compare-data.mjs',
];
