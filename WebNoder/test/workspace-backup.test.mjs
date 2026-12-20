import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { webcrypto } from "node:crypto";
const source = fs.readFileSync(
  new URL("../o/embed/workspace-store.js", import.meta.url),
  "utf8",
);
function api() {
  const sandbox = {
    crypto: webcrypto,
    TextEncoder,
    Uint8Array,
    setTimeout,
    clearTimeout,
  };
  vm.runInNewContext(source, sandbox);
  return sandbox.WebNoderWorkspaceStore;
}
const files = () => ({
  "/project": { d: true },
  "/project/note.txt": { c: "नमस्ते 🌍" },
});

test("workspace backups are canonical, detached and integrity checked", async () => {
  const { createBackup, validateBackup } = api();
  const input = files();
  const backup = await createBackup(input, {
    createdAt: "2026-11-28T00:00:00.000Z",
  });
  assert.match(backup.checksum, /^[a-f0-9]{64}$/);
  input["/project/note.txt"].c = "mutated";
  assert.equal(backup.files["/project/note.txt"].c, "नमस्ते 🌍");
  const restored = await validateBackup(JSON.stringify(backup));
  assert.equal(restored.checksum, backup.checksum);
  backup.files["/project/note.txt"].c = "corrupt";
  await assert.rejects(validateBackup(backup), {
    code: "ERR_WORKSPACE_INTEGRITY",
  });
});

test("backup imports reject traversal, missing parents, oversized files and malformed binary records", async () => {
  const { createBackup, validateBackup } = api();
  for (const path of [
    "/tmp/secret",
    "/project/../secret",
    "/project//double",
    "/project/back\\slash",
    "/project/trailing/",
  ]) {
    await assert.rejects(
      createBackup({ ...files(), [path]: { c: "unsafe" } }),
      { code: "ERR_WORKSPACE_PATH" },
    );
  }
  await assert.rejects(
    createBackup({ ...files(), "/project/dir/child": { c: "missing parent" } }),
    { code: "ERR_WORKSPACE_FORMAT" },
  );
  await assert.rejects(
    createBackup({
      ...files(),
      "/project/large": { c: "x".repeat(16 * 1024 * 1024 + 1) },
    }),
    { code: "ERR_WORKSPACE_LIMIT" },
  );
  await assert.rejects(
    createBackup({
      ...files(),
      "/project/bad": { c: "__WEBNODER_WASM64__:invalid!" },
    }),
    { code: "ERR_WORKSPACE_FORMAT" },
  );
  const binary =
    "__WEBNODER_WASM64__:" + Buffer.alloc(1024 * 1024, 255).toString("base64");
  assert.equal(
    (
      await validateBackup(
        await createBackup({ ...files(), "/project/file.bin": { c: binary } }),
      )
    ).files["/project/file.bin"].c,
    binary,
  );
  await assert.rejects(validateBackup("{}"), { code: "ERR_WORKSPACE_FORMAT" });
  await assert.rejects(validateBackup("{broken"), {
    code: "ERR_WORKSPACE_FORMAT",
  });
});

test("checkpoint storage requires explicit revisions and never silently falls back without IndexedDB", async () => {
  const { WorkspaceStore, createBackup } = api();
  const store = new WorkspaceStore();
  const backup = await createBackup(files());
  await assert.rejects(store.save("project", backup), {
    code: "ERR_WORKSPACE_REVISION",
  });
  await assert.rejects(store.save("project", backup, { expectedRevision: 0 }), {
    code: "ERR_WORKSPACE_UNAVAILABLE",
  });
  await assert.rejects(store.load("../unsafe"), { code: "ERR_WORKSPACE_KEY" });
  await assert.rejects(store.load("project", { generation: "auto" }), {
    code: "ERR_WORKSPACE_FORMAT",
  });
});
