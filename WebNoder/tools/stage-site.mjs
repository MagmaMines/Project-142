#!/usr/bin/env node
/** Assemble an allowlisted static deployment, never publish repository internals.
 * Sources stay in their existing locations. dist/site is disposable/ignored. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { integrationDocs, browserEvidenceFiles, exampleFiles } from "./sdk-files.mjs";
const root = fileURLToPath(new URL("../", import.meta.url));
export const publishedFiles = [
  "index.html",
  "coi-sw.js",
  "_headers",
  ".well-known/security.txt",
  ...exampleFiles,
  "o/embed/kernel.mjs",
  "o/embed/webnoder-kernel.d.ts",
  ...[...integrationDocs, ...browserEvidenceFiles].map(file => "docs/" + file),
  "o/embed/webnoder-kernel.js",
  "_redirects",
];
export function stageSite(destination = path.join(root, "dist/site")) {
  const output = path.resolve(destination);
  if (output !== path.join(root, "dist/site"))
    throw new Error("Deployment output must be dist/site.");
  // Only the fixed, disposable deployment directory is ever removed.
  fs.rmSync(output, { recursive: true, force: true });
  fs.mkdirSync(output, { recursive: true });
  const copies = [
    ["o/site/index.html", "index.html"],
    ["o/site/coi-sw.js", "coi-sw.js"],
    ["o/site/_headers", "_headers"],
    // RFC 9116 security contact (NTF-022); refreshed before its Expires date.
    ["o/site/.well-known/security.txt", ".well-known/security.txt"],
    ...exampleFiles.map(file => [file, file]),
    ["o/embed/kernel.mjs", "o/embed/kernel.mjs"],
    ["o/embed/webnoder-kernel.d.ts", "o/embed/webnoder-kernel.d.ts"],
    ...[...integrationDocs, ...browserEvidenceFiles].map(file => [file, "docs/" + file]),
    ["o/embed/webnoder-kernel.js", "o/embed/webnoder-kernel.js"],
  ];
  for (const [source, target] of copies) {
    const file = path.join(output, target);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.copyFileSync(path.join(root, source), file);
  }
  // Preserve links shared from a repository-root deployment, without an SPA
  // catch-all that would disguise a missing SDK as HTML with status 200.
  fs.writeFileSync(
    path.join(output, "_redirects"),
    [
      "/webnoder/examples/* /examples/:splat 301",
      "/WebNoder/examples/* /examples/:splat 301",
      "/webnoder/o/embed/* /o/embed/:splat 301",
      "/WebNoder/o/embed/* /o/embed/:splat 301",
      "",
    ].join("\n"),
  );
  return output;
}
if (process.argv[1] === fileURLToPath(import.meta.url))
  console.log("Static deploy staged at " + stageSite());
