# Explicit workspace checkpoints and recovery

## Guarantees and boundaries

`WorkspaceStore` is an **opt-in host-origin IndexedDB store**, bundled into the
SDK. It stores a current and previous generation, validates SHA-256 checksums,
and performs revision compare-and-swap inside one read/write transaction.
It is not a remote database, encrypted vault, filesystem WAL, multiwriter SQL
engine, or guarantee against browser/OS/power failure. Browser storage may be
cleared/evicted. Persistent-storage permission reduces eviction risk; it does
not create a backup or make SQL API responses durably committed.

Checkpoints contain `/project` file records, including binary wire data. By
default dependency directories named `node_modules` are excluded; reinstall
packages after restore. `/tmp`, running processes, sockets, module heaps,
preview Web Storage, and shell environment are not captured.

**Quiesce application writers first.** A canonical VFS snapshot captures the
files already committed to the kernel, not pending worker messages or an
application transaction across several files. For sql.js, explicitly export
the database to the VFS before quiescing and checkpointing. The connected
example exports after inserts; its checkpoint button stops processes first.

## Save and restore

```js
const store = new WebNoderKernel.WorkspaceStore({ name: 'my-product-workspaces-v1' });
const saved = await store.load('project-a'); // null if never created
const kernel = WebNoderKernel.create({ autostart: false });
if (saved?.backup) await kernel.restoreWorkspace(saved.backup);
await kernel.start();

// Run the application, then ask it to flush and stop its writers.
// createWorkspaceBackup rejects while terminal commands are pending.
const backup = await kernel.createWorkspaceBackup();
const committed = await store.save('project-a', backup, {
  expectedRevision: saved?.revision ?? 0,
});
console.log(committed.revision); // retain this for the next save
```

`restoreWorkspace` is allowed only on an idle/stopped kernel, validates the
backup before changing files, and replaces its in-memory workspace. Stop
writers and restart/reinstall deliberately; it does not hot-replace a live DB.
Another boot path is to validate the stored backup and pass its files to a new
kernel. `validateBackup` resolves to the backup itself, so use its `files`:

```js
const verified = await WebNoderKernel.validateBackup(saved.backup);
const kernel = WebNoderKernel.create({ files: verified.files });
```

Never boot from a property that might be missing: `files: undefined` starts the
default empty project, and a checkpoint saved from it would replace the last
good generation.

`createWorkspaceBackup({ paths: ['/project/data.sqlite'] })` selects a subset
and includes parent directories. Paths must exist and be normalized absolute
`/project` paths. Use `includeDependencies: true` only if the same backup
budgets can contain them; this is not a substitute for a lockfile strategy.

## Concurrent tabs and conflicts

`save` **requires** `expectedRevision`. Use 0 only for a new key. A mismatched
revision rejects with `ERR_WORKSPACE_CONFLICT`; no file is overwritten. Read,
review/merge or choose another key—do not automatically retry with a freshly
loaded revision and old data. Independent tabs may run the same project, but
only a save with the current revision succeeds. This does not coordinate two
simultaneously running SQL writers before a checkpoint.

`remove(key, { expectedRevision })` writes a **revisioned tombstone**, not a
physical key deletion. This prevents a stale tab from resurrecting data after
delete/recreate (the ABA problem). `load` returns `{ deleted: true, backup:
null, revision }` for a tombstone; use that revision to deliberately reuse the
key. Tombstones contain no workspace files. `list()` includes them.

## Integrity failure and previous-generation recovery

The store does **not** silently load stale data if the current generation is
corrupt. Recovery is an explicit owner decision:

```js
try {
  const latest = await store.load('project-a');
} catch (error) {
  if (error.code !== 'ERR_WORKSPACE_INTEGRITY') throw error;
  const previous = await store.load('project-a', { generation: 'previous' });
  if (!previous?.backup) throw new Error('No verified previous generation');
  // Show previous.savedAt and generationRevision; obtain user approval.
  await store.save('project-a', previous.backup, {
    expectedRevision: previous.revision, // HEAD revision, not generationRevision
  });
}
```

Only one previous generation is retained. Recovery advances the head revision.
Do not treat this as archival retention; keep downloaded and externally backed
up exports. Checksums detect accidental corruption, **not malicious edits** by
an attacker who can rewrite the data and its checksum on the same origin.

## Portable export/import

```js
const backup = await kernel.createWorkspaceBackup();
const json = JSON.stringify(backup); // download as application/json
// Later, read a user-selected file with an import size limit first:
const verified = await WebNoderKernel.validateBackup(json);
await stoppedKernel.restoreWorkspace(verified);
```

`WebNoderKernel.createBackup(files)` is available for host-owned file maps;
`validateBackup` accepts a backup object or JSON string. ESM exports match the
browser global, and `o/embed/webnoder-kernel.d.ts` describes the API.

Backups can include `.env`, credentials in source, and private project data.
Nothing is sent over the network by this API, but exports are **not encrypted
or automatically redacted**. Protect them as sensitive documents. Diagnostics
are a separate API and deliberately do not include file contents/environment.

## Versioning, budgets and durability policy

- Format: `webnoder-workspace/1`; unknown versions are rejected, not guessed.
- Backups taken with `createWorkspaceBackup()`, restored with
  `restoreWorkspace()` or kept in `WorkspaceStore` use the large budget: up to
  40,000 entries, 256 MiB of encoded content per file and 384 MiB in total
  (the runtime's own per-file ceiling and entry cap). The standalone
  `createBackup()` / `validateBackup()` helpers keep the smaller default
  (20,000 entries, 16 MiB per file, 64 MiB total) for untrusted imports;
  pass `{ limits: 'max' }` or explicit `{ bytes, perFile, entries }` to raise
  it. Binary files use the VFS `__WEBNODER_WASM64__:` encoding, so base64
  overhead counts against those budgets. A text file written through the
  runtime or the SDK whose content itself begins with that marker is stored
  the same way (as its UTF-8 bytes), so it
  restores as the exact text instead of being decoded.
- A workspace can still grow past 384 MiB (the live workspace budget scales
  with browser quota). Back such projects up by `paths`, or keep large build
  output and data files outside the backup; the call fails with
  `ERR_WORKSPACE_LIMIT` or `EFBIG` before anything is written.
- SHA-256 covers canonical sorted file records, format, and timestamp. Imported
  paths, directory ancestry, content types and base64 structure are validated.
- IndexedDB resolves saves only after transaction completion. Strict durability
  is requested when supported; browser/OS semantics still govern disk flushing.
- Quota/open/transaction failures reject; they never become a successful
  in-memory-only save. The previous committed record remains after an aborted
  transaction. Database upgrades blocked by another tab produce a bounded,
  actionable failure.
- `store.storageStatus()` reports support/usage/quota/persistence. Only an
  explicit `storageStatus({ requestPersistence: true })` requests permission.
- No background autosave/unload save is promised. Do not rely on page-unload
  handlers to finish an IndexedDB transaction.

## Acceptance

`npm run e2e:recovery` uses actual Chromium IndexedDB and workers: binary and
Unicode roundtrip, worker-authored file snapshots, host reload, two-tab stale
writer conflict, transaction abort rollback, corruption detection, explicit
previous-generation recovery, and tombstone behavior. `npm run e2e:example`
also saves and restores actual sql.js rows after a host reload/reinstall.
These are targeted regressions, not power-cut, physical-disk, browser-eviction,
or all-browser durability tests.
