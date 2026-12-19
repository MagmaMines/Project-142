#!/usr/bin/env node
/**
 * Documentation integrity: every relative link in every Markdown file resolves to a
 * file in the repository, and every #anchor resolves to a heading (or an explicit
 * <a id>) in the target file. External links are not fetched.
 *
 *   node tools/check-docs.mjs          # report
 *   node tools/check-docs.mjs --json   # machine-readable
 * Exit code 1 when anything is broken.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', '.cache', 'coverage', 'out']);

export function markdownFiles(dir = root) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...markdownFiles(full));
    else if (entry.name.endsWith('.md')) out.push(full);
  }
  return out.sort();
}

/** GitHub's heading slug: lowercase, drop punctuation except - and _, spaces to -. */
export function slug(heading) {
  return heading
    .replace(/<[^>]+>/g, '')
    .replace(/`/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-');
}

const anchorCache = new Map();
export function anchorsOf(file) {
  if (anchorCache.has(file)) return anchorCache.get(file);
  const text = fs.readFileSync(file, 'utf8').replace(/```[\s\S]*?```/g, '');
  const anchors = new Set();
  const seen = new Map();
  for (const [, heading] of text.matchAll(/^#{1,6}\s+(.+?)\s*#*\s*$/gm)) {
    const base = slug(heading);
    const n = seen.get(base) || 0;
    seen.set(base, n + 1);
    anchors.add(n ? base + '-' + n : base);
  }
  for (const [, id] of text.matchAll(/<a\s+(?:id|name)="([^"]+)"/g)) anchors.add(id);
  anchorCache.set(file, anchors);
  return anchors;
}

export function checkDocs(base = root) {
  const problems = [];
  let links = 0;
  for (const file of markdownFiles(base)) {
    const rel = path.relative(base, file);
    const text = fs.readFileSync(file, 'utf8').replace(/```[\s\S]*?```/g, m => m.replace(/[^\n]/g, ' ')).replace(/`[^`\n]*`/g, m => ' '.repeat(m.length));
    const lineOf = index => text.slice(0, index).split('\n').length;
    for (const match of text.matchAll(/(?<!!)\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)|!\[[^\]]*\]\(([^)\s]+)\)|<img\s[^>]*src="([^"]+)"/g)) {
      const target = match[1] || match[2] || match[3];
      if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(target)) continue; // http:, https:, mailto:, data:
      links++;
      const [targetPath, anchor] = target.split('#');
      const resolved = targetPath ? path.resolve(path.dirname(file), decodeURIComponent(targetPath)) : file;
      if (targetPath && !fs.existsSync(resolved)) {
        problems.push(`${rel}:${lineOf(match.index)} links to missing file ${targetPath}`);
        continue;
      }
      if (anchor && resolved.endsWith('.md') && !anchorsOf(resolved).has(anchor.toLowerCase())) {
        problems.push(`${rel}:${lineOf(match.index)} links to missing anchor #${anchor} in ${path.relative(base, resolved)}`);
      }
    }
  }
  return { files: markdownFiles(base).length, links, problems };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = checkDocs();
  if (process.argv.includes('--json')) console.log(JSON.stringify(result, null, 2));
  else {
    for (const p of result.problems) console.error('docs: ' + p);
    console.log(`docs: ${result.files} Markdown files, ${result.links} relative links checked, ${result.problems.length} broken`);
  }
  if (result.problems.length) process.exitCode = 1;
}
