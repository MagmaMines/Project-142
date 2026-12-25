#!/usr/bin/env node
/**
 * Generates the node-url region of o/runtime/worker-runtime.js from o/compat/node-url/:
 * prelude.js plus Node 22.22.3's lib/url.js, unmodified (MIT, Joyent and Node contributors).
 * The worker evaluates it lazily, on first use. The runtime takes url.resolve() and
 * url.resolveObject() from it, so they follow Node's legacy resolution exactly (NTF-189).
 *
 *   node tools/gen-node-url.mjs            # rewrite the region
 *   node tools/gen-node-url.mjs --check    # fail when the region is stale (CI)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const vendor = path.join(root, 'o', 'compat', 'node-url');
const target = path.join(root, 'o', 'runtime', 'worker-runtime.js');
const BEGIN = '/* BEGIN generated: node-url (tools/gen-node-url.mjs - do not edit) */';
const END = '/* END generated: node-url */';

export function buildRegion() {
  const read = name => fs.readFileSync(path.join(vendor, name), 'utf8');
  return [
    BEGIN,
    read('prelude.js'),
    `const NODE_URL_SOURCE = ${JSON.stringify(read('url.js'))};`,
    END,
  ].join('\n');
}

function splice(source, region) {
  const start = source.indexOf(BEGIN), end = source.indexOf(END);
  if (start < 0 || end < 0 || end < start) throw new Error('worker-runtime.js has no generated node-url region');
  return source.slice(0, start) + region + source.slice(end + END.length);
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  const current = fs.readFileSync(target, 'utf8');
  const next = splice(current, buildRegion());
  if (process.argv.includes('--check')) {
    if (current !== next) { console.error('node-url region is stale: run node tools/gen-node-url.mjs'); process.exit(1); }
    console.log('node-url region is current');
  } else {
    fs.writeFileSync(target, next);
    console.log('node-url region written');
  }
}
