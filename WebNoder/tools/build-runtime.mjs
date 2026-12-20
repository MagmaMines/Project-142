#!/usr/bin/env node
/** Deterministic build order, with explicit failures and no shell dependency. */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
// Notices first: they regenerate the IDE licenseText block that the standalone build embeds.
for (const file of ['tools/third-party-notices.mjs', 'tools/sync-embedded.mjs', 'tools/build-embed.mjs', 'tools/build-standalone.mjs']) {
  const result = spawnSync(process.execPath, [file], { cwd: root, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
}
fs.copyFileSync(new URL('../webnoder-standalone.html', import.meta.url), new URL('../o/site/index.html', import.meta.url));
console.log('Third-party notices, IDE, SDK, service source embeddings and standalone artifact are synchronized.');
