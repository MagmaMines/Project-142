#!/usr/bin/env node
/**
 * One product version, everywhere an integrator can observe it.
 *
 * package.json is the source of truth. The SDK bundle, the standalone manifest and
 * the IDE license text already read it at build time; the sites below are literals
 * inside hand-written sources, so this tool keeps them in step.
 *
 *   node tools/version.mjs              # print the version and every site
 *   node tools/version.mjs --check      # fail if any site differs from package.json (CI)
 *   node tools/version.mjs --set 3.0.0  # bump package.json and every site, then rebuild
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VERSION = String.raw`\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?`;

/** Each site: file, a regex with exactly one capture group around the version, and what it is. */
export const SITES = [
  { file: 'o/runtime/worker-runtime.js', pattern: String.raw`versions:\{webnoder:'(${VERSION})'`, what: 'process.versions.webnoder' },
  { file: 'o/site/index.html', pattern: String.raw`window\.WebNoder = Object\.freeze\(\{ version: '(${VERSION})'`, what: 'IDE automation API window.WebNoder.version' },
  { file: 'o/site/index.html', pattern: String.raw`function appVersion\(\) \{ return \(window\.WebNoder && window\.WebNoder\.version\) \|\| '(${VERSION})'`, what: 'IDE version fallback' },
  { file: 'o/site/index.html', pattern: String.raw`const WebNoderReleaseMatrix = Object\.freeze\(\{\n  version: '(${VERSION})'`, what: 'IDE release matrix' },
  { file: 'o/site/index.html', pattern: String.raw`WebNoder (${VERSION}) browser project\.`, what: 'starter README template' },
  { file: 'o/site/index.html', pattern: String.raw`\\x1b\[33m(${VERSION}) — isolated install`, what: 'terminal banner' },
  // The window title uses the marketing spelling: 3.0.0-rc.6 -> "3.0 RC.6", 3.0.0 -> "3.0.0".
  { file: 'o/site/index.html', pattern: String.raw`<title>WebNoder (\d+\.\d+(?: RC\.\d+|\.\d+[^ ]*)) — `, what: 'window title', display: titleVersion },
];

export function titleVersion(version) {
  const rc = /^(\d+\.\d+)\.\d+-rc\.(\d+)$/.exec(version);
  return rc ? `${rc[1]} RC.${rc[2]}` : version;
}

export function packageVersion(base = root) {
  return JSON.parse(fs.readFileSync(path.join(base, 'package.json'), 'utf8')).version;
}

export function scan(base = root) {
  return SITES.map(site => {
    const text = fs.readFileSync(path.join(base, site.file), 'utf8');
    const matches = [...text.matchAll(new RegExp(site.pattern, 'g'))];
    return { ...site, found: matches.map(m => m[1]) };
  });
}

export function check(base = root) {
  const expected = packageVersion(base);
  const problems = [];
  for (const site of scan(base)) {
    if (site.found.length !== 1) problems.push(`${site.file}: expected exactly one ${site.what}, found ${site.found.length}`);
    else if (site.found[0] !== (site.display ? site.display(expected) : expected)) problems.push(`${site.file}: ${site.what} is ${site.found[0]}, package.json is ${expected}`);
  }
  return { expected, problems };
}

export function setVersion(next, base = root) {
  if (!new RegExp('^' + VERSION + '$').test(next)) throw new Error('not a semver version: ' + next);
  const pkgFile = path.join(base, 'package.json');
  const pkgText = fs.readFileSync(pkgFile, 'utf8');
  fs.writeFileSync(pkgFile, pkgText.replace(/("version":\s*")[^"]+(")/, `$1${next}$2`));
  const byFile = new Map();
  for (const site of SITES) byFile.set(site.file, [...(byFile.get(site.file) || []), site]);
  for (const [file, sites] of byFile) {
    const full = path.join(base, file);
    let text = fs.readFileSync(full, 'utf8');
    for (const site of sites) {
      text = text.replace(new RegExp(site.pattern, 'g'), (match, current) => match.replace(current, site.display ? site.display(next) : next));
    }
    fs.writeFileSync(full, text);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args[0] === '--set') {
    setVersion(args[1]);
    console.log(`version set to ${args[1]} in package.json and ${SITES.length} source sites; now run: npm run build:runtime && npm run notices`);
  } else {
    const { expected, problems } = check();
    if (args.includes('--check')) {
      if (problems.length) { for (const p of problems) console.error('version: ' + p); process.exit(1); }
      console.log(`version ${expected}: package.json and ${SITES.length} source sites agree`);
    } else {
      console.log('package.json ' + expected);
      for (const site of scan()) console.log(`${site.found.join(',') || '(missing)'}  ${site.what}  (${site.file})`);
      if (problems.length) process.exitCode = 1;
    }
  }
}
