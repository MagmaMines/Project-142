#!/usr/bin/env node
/** README badges are derived from recorded full-suite results, not UA guesses. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { suites, verifiedGroups } from './browser-matrix.mjs';
const root = fileURLToPath(new URL('../', import.meta.url));
const START = '<!-- browser-support:start -->', END = '<!-- browser-support:end -->';
export function renderBrowserSupport(report) {
  if (report.format !== 'webnoder-browser-matrix/1' || !Array.isArray(report.browsers)) throw new Error('Invalid browser matrix format');
  const labels = { chromium: 'Chromium', firefox: 'Firefox', webkit: 'WebKit' };
  const groupCount = new Set(suites.map(suite => suite.group)).size;
  const rows = [];
  for (const name of Object.keys(labels)) {
    const entries = report.browsers.filter(row => row.name === name);
    if (entries.length > 1) throw new Error('Report must contain at most one ' + name + ' entry');
    if (entries.length === 0) continue; // engine not part of this recorded run
    const entry = entries[0];
    const complete = entry.status === 'passed' && typeof entry.version === 'string' && entry.version.length > 0 && entry.tests.length === suites.length && verifiedGroups(entry.tests).length === groupCount;
    if (entry.status === 'passed' && !complete) throw new Error('Incomplete evidence for passed ' + name);
    // Only engines with complete passing evidence appear; untested engines are
    // simply not claimed here (details live in BROWSER_SUPPORT.md).
    if (!complete) continue;
    const icon = '<img src="docs/browser-logos/' + name + '.png" width="40" height="40" alt="' + labels[name] + ' logo">';
    rows.push('| ' + icon + ' | **' + labels[name] + '** ' + entry.version.replace(/[|\r\n<>]/g, '') + ' | ' + '★'.repeat(groupCount) + ' | ' + suites.length + '/' + suites.length + ' acceptance suites passed |');
  }
  if (rows.length === 0) throw new Error('No browser has complete passing evidence; refusing to render an empty support claim');
  return START + '\n## Supported on your Browsers\n\n' +
    'Support below means the **recorded headless Linux acceptance run**, not every\nversion/device or complete Node compatibility. Stars represent ' + groupCount + ' tested\ngroups, not a subjective quality rating.\n\n' +
    '| Engine | Tested version | Verified groups | Result |\n| --- | --- | --- | --- |\n' + rows.join('\n') + '\n\n' +
    'The stars cover SDK/files/commands; HTTP/preview/input; checkpoint/SQL\npersistence; React/Vite/Express/Nuxt integration; preview loading/lifecycle;\nhost portability; IDE accessibility; and the SDK API contract (every public\nmethod and documented error code on a plain third-party page). Chromium\nresults do not independently certify branded Chrome/Edge.\n\n' +
    '[Results and reproduction](BROWSER_SUPPORT.md) · [Machine-readable evidence](BROWSER_TEST_RESULTS.json) · [Logo attribution](docs/browser-logos/NOTICE.md)\n' + END;
}
export function updateReadme({ check = false } = {}) {
  const report = JSON.parse(fs.readFileSync(path.join(root, 'BROWSER_TEST_RESULTS.json'), 'utf8'));
  const currentSha = crypto.createHash('sha256').update(fs.readFileSync(path.join(root, 'o/embed/webnoder-kernel.js'))).digest('hex');
  if (report.sdkSha256 !== currentSha) throw new Error('Browser evidence is for a different SDK bundle. Rerun the browser matrix.');
  const file = path.join(root, 'README.md'), source = fs.readFileSync(file, 'utf8');
  const block = renderBrowserSupport(report);
  const start = source.indexOf(START), end = source.indexOf(END);
  if (start < 0 || end < start) throw new Error('Missing README browser-support markers');
  const output = source.slice(0, start) + block + source.slice(end + END.length);
  if (check) { if (output !== source) throw new Error('README browser support block is stale. Run npm run browsers:readme.'); }
  else fs.writeFileSync(file, output);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try { if (process.argv.slice(2).some(arg => arg !== '--check')) throw new Error('Only --check is supported'); updateReadme({ check: process.argv.includes('--check') }); console.log('README browser support matches recorded evidence.'); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
