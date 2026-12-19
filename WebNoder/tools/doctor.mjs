#!/usr/bin/env node
/** Read-only, offline release-artifact diagnostics. No secrets, source bodies,
 * network calls, auto-fixes, telemetry or enterprise-certification claims. */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const checks = [
  ['embedded-sources', 'tools/sync-embedded.mjs', '--check'],
  ['sdk-bundle', 'tools/build-embed.mjs', '--check'],
  ['standalone-artifact', 'tools/build-standalone.mjs', '--check'],
  ['deployment-headers', 'tools/deploy-files.mjs'],
];
const results = checks.map(([name, ...args]) => {
  const start = Date.now();
  const result = spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8', timeout: 30000, maxBuffer: 64 * 1024, env: { PATH: process.env.PATH } });
  return { name, ok: result.status === 0, durationMs: Date.now() - start, detail: result.error ? result.error.code || 'Command failed' : (result.stdout + result.stderr).trim().slice(-2000) };
});
const nodeMajor = Number(process.versions.node.split('.')[0]);
const report = {
  format: 'webnoder-doctor/1', node: process.versions.node,
  ok: nodeMajor >= 22 && results.every(row => row.ok), checks: results,
  warnings: [
    ...(nodeMajor < 22 ? ['Development/release verification is tested on Node 22; upgrade before releasing.'] : []),
    'Browser acceptance must be run separately; artifact checks do not execute the runtime.',
    'Native addons, host executables and external raw sockets are not supported.',
    'No enterprise certification, hardened multitenant isolation, or power-loss durability is implied.',
  ],
};
if (process.argv.includes('--json')) console.log(JSON.stringify(report, null, 2));
else {
  console.log('Runtime development doctor · Node ' + report.node);
  for (const row of results) console.log((row.ok ? 'PASS ' : 'FAIL ') + row.name + ' (' + row.durationMs + ' ms)' + (row.ok ? '' : '\n' + row.detail));
  for (const warning of report.warnings) console.log('NOTE ' + warning);
  console.log('Next: npm test; npm run differential; npm run e2e:acceptance');
}
process.exitCode = report.ok ? 0 : 1;
