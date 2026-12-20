#!/usr/bin/env node
/**
 * Merge browser-matrix reports (e.g. the Firefox/WebKit CI artifacts
 * browser-<engine>.json) into BROWSER_TEST_RESULTS.json.
 *
 * Evidence is only merged when it is for the SAME SDK bundle and the SAME
 * suite list as the recorded file: a pass on an older bundle says nothing about
 * this one. Each merged engine records where its result came from.
 *
 *   node tools/merge-browser-evidence.mjs browser-firefox.json [--source "GitHub Actions run 123"]
 *   node tools/merge-browser-evidence.mjs --check browser-firefox.json   # validate only
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const FORMAT = 'webnoder-browser-matrix/1';

export function mergeEvidence(base, reports, { currentSdkSha256, source } = {}) {
  if (!base || base.format !== FORMAT || !Array.isArray(base.browsers)) throw new Error('Recorded evidence has an invalid format.');
  if (currentSdkSha256 && base.sdkSha256 !== currentSdkSha256) throw new Error('Recorded evidence is for a different SDK bundle. Rerun the browser matrix first.');
  const browsers = base.browsers.map(entry => ({ ...entry }));
  const merged = [];
  for (const { report, label } of reports) {
    if (!report || report.format !== FORMAT || !Array.isArray(report.browsers)) throw new Error(label + ': not a browser-matrix report.');
    if (report.sdkSha256 !== base.sdkSha256) throw new Error(label + ': recorded for SDK ' + String(report.sdkSha256).slice(0, 16) + ', not the current bundle ' + String(base.sdkSha256).slice(0, 16) + '.');
    if (report.suiteSha256 !== base.suiteSha256) throw new Error(label + ': recorded with a different suite list (suiteSha256 mismatch).');
    for (const entry of report.browsers) {
      if (!entry || typeof entry.name !== 'string') throw new Error(label + ': browser entry without a name.');
      const next = { ...entry, recordedBy: source || label, environment: report.environment };
      const at = browsers.findIndex(row => row.name === entry.name);
      if (at >= 0) browsers[at] = next; else browsers.push(next);
      merged.push(entry.name + ' ' + (entry.version || '?') + ' ' + entry.status);
    }
  }
  return { evidence: { ...base, browsers }, merged };
}

function main(argv) {
  const check = argv.includes('--check');
  let source = null;
  const files = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--check') continue;
    if (argv[i] === '--source') { source = argv[++i]; if (!source) throw new Error('--source needs a value.'); continue; }
    if (argv[i].startsWith('--')) throw new Error('Unknown option ' + argv[i]);
    files.push(argv[i]);
  }
  if (!files.length) throw new Error('Usage: merge-browser-evidence.mjs [--check] [--source text] report.json...');
  const target = path.join(root, 'BROWSER_TEST_RESULTS.json');
  const base = JSON.parse(fs.readFileSync(target, 'utf8'));
  const currentSdkSha256 = crypto.createHash('sha256').update(fs.readFileSync(path.join(root, 'o/embed/webnoder-kernel.js'))).digest('hex');
  const reports = files.map(file => ({ label: path.basename(file), report: JSON.parse(fs.readFileSync(file, 'utf8')) }));
  const { evidence, merged } = mergeEvidence(base, reports, { currentSdkSha256, source });
  if (!check) fs.writeFileSync(target, JSON.stringify(evidence, null, 2) + '\n');
  console.log((check ? 'Would merge: ' : 'Merged: ') + merged.join(', '));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
