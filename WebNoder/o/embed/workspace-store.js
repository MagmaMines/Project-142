/* Versioned workspace backups and opt-in IndexedDB checkpoints.
 * Atomic storage is not an application/database transaction: quiesce writers
 * before taking a checkpoint. No silent autosave, overwrite, or recovery. */
(function installWorkspaceStore(global) {
  "use strict";
  if (global.WebNoderWorkspaceStore) return;
  const FORMAT = "webnoder-workspace/1";
  const MAX_BYTES = 64 * 1024 * 1024,
    MAX_ENTRIES = 20000,
    MAX_FILE = 16 * 1024 * 1024;
  /* The largest backup any caller may opt into. A backup is one JSON string,
   * so the ceiling stays well inside V8's ~512 Mi character string limit.
   * It matches the runtime's per-file ceiling and entry cap, so a workspace
   * the editor accepted can be backed up unless it exceeds 384 MiB (NTF-093). */
  const CEILING = Object.freeze({
    bytes: 384 * 1024 * 1024,
    perFile: 256 * 1024 * 1024,
    entries: 40000,
  });
  const DEFAULT_LIMITS = Object.freeze({
    bytes: MAX_BYTES,
    perFile: MAX_FILE,
    entries: MAX_ENTRIES,
  });
  function resolveLimits(limits) {
    if (limits === "max") return CEILING;
    if (!limits || typeof limits !== "object") return DEFAULT_LIMITS;
    const pick = (value, fallback, ceiling) =>
      Number.isFinite(Number(value)) && Number(value) > 0
        ? Math.min(Math.floor(Number(value)), ceiling)
        : fallback;
    const bytes = pick(limits.bytes, MAX_BYTES, CEILING.bytes);
    return {
      bytes,
      perFile: Math.min(pick(limits.perFile, MAX_FILE, CEILING.perFile), bytes),
      entries: pick(limits.entries, MAX_ENTRIES, CEILING.entries),
    };
  }
  const human = (value) =>
    value >= 1024 * 1024
      ? Math.round((value / (1024 * 1024)) * 10) / 10 + " MiB"
      : Math.round(value / 1024) + " KiB";
  const fail = (code, message) => Object.assign(new Error(message), { code });
  const encoder = () => new TextEncoder();
  function filesCopy(files, limits = DEFAULT_LIMITS) {
    if (!files || typeof files !== "object" || Array.isArray(files))
      throw fail("ERR_WORKSPACE_FORMAT", "Backup files must be an object.");
    const keys = Object.keys(files).sort();
    if (keys.length > limits.entries)
      throw fail(
        "ERR_WORKSPACE_LIMIT",
        "Backup exceeds " + limits.entries + " entries.",
      );
    const output = Object.create(null);
    let bytes = 0;
    for (const path of keys) {
      if (
        path.length > 768 ||
        /[\\\x00-\x1f]/.test(path) ||
        !(path === "/project" || path.startsWith("/project/")) ||
        path
          .split("/")
          .slice(1)
          .some((p) => !p || p === "." || p === "..")
      )
        throw fail(
          "ERR_WORKSPACE_PATH",
          "Unsafe backup path: " + path.slice(0, 100),
        );
      const entry = files[path];
      if (!entry || typeof entry !== "object" || Array.isArray(entry))
        throw fail("ERR_WORKSPACE_FORMAT", "Invalid backup entry: " + path);
      if (entry.d === true) output[path] = { d: true };
      else if (typeof entry.c === "string" && !entry.d) {
        if (
          entry.c.length > limits.perFile ||
          encoder().encode(entry.c).byteLength > limits.perFile
        )
          throw fail(
            "ERR_WORKSPACE_LIMIT",
            "Backup file exceeds " + human(limits.perFile) + ": " + path,
          );
        // Binary data travels in the same explicit wire encoding as the VFS.
        if (entry.c.startsWith("__WEBNODER_WASM64__:")) {
          const base64 = entry.c.slice("__WEBNODER_WASM64__:".length),
            firstPad = base64.indexOf("=");
          if (
            base64.length % 4 ||
            /[^A-Za-z0-9+/=]/.test(base64) ||
            (firstPad >= 0 && !/^={1,2}$/.test(base64.slice(firstPad)))
          )
            throw fail("ERR_WORKSPACE_FORMAT", "Invalid base64 file: " + path);
        }
        output[path] = { c: entry.c };
      } else
        throw fail("ERR_WORKSPACE_FORMAT", "Invalid backup content: " + path);
      bytes +=
        encoder().encode(path).byteLength +
        (output[path].c ? encoder().encode(output[path].c).byteLength : 0);
      if (bytes > limits.bytes)
        throw fail(
          "ERR_WORKSPACE_LIMIT",
          "Backup exceeds " + human(limits.bytes) + ".",
        );
    }
    if (!output["/project"]?.d)
      throw fail(
        "ERR_WORKSPACE_FORMAT",
        "Backup needs the /project directory.",
      );
    for (const path of keys) {
      if (path === "/project") continue;
      const parent = path.slice(0, path.lastIndexOf("/"));
      if (!output[parent]?.d)
        throw fail(
          "ERR_WORKSPACE_FORMAT",
          "Missing backup parent directory: " + parent,
        );
    }
    return output;
  }
  async function digest(payload) {
    if (!global.crypto?.subtle)
      throw fail(
        "ERR_WORKSPACE_UNAVAILABLE",
        "Workspace integrity checks require Web Crypto in a secure context.",
      );
    const bytes = await global.crypto.subtle.digest(
      "SHA-256",
      encoder().encode(JSON.stringify(payload)),
    );
    return Array.from(new Uint8Array(bytes), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
  }
  async function createBackup(
    files,
    { createdAt = new Date().toISOString(), limits } = {},
  ) {
    const budget = resolveLimits(limits);
    if (
      typeof createdAt !== "string" ||
      createdAt.length > 40 ||
      !Number.isFinite(Date.parse(createdAt))
    )
      throw fail("ERR_WORKSPACE_FORMAT", "Invalid backup timestamp.");
    const payload = {
      format: FORMAT,
      createdAt,
      files: filesCopy(files, budget),
    };
    if (JSON.stringify(payload).length > budget.bytes + 8 * 1024 * 1024)
      throw fail(
        "ERR_WORKSPACE_LIMIT",
        "Serialized backup exceeds the import budget.",
      );
    return { ...payload, checksum: await digest(payload) };
  }
  async function validateBackup(input, { limits } = {}) {
    const budget = resolveLimits(limits);
    if (typeof input === "string") {
      if (input.length > budget.bytes + 8 * 1024 * 1024)
        throw fail(
          "ERR_WORKSPACE_LIMIT",
          "Backup JSON exceeds the import budget.",
        );
      try {
        input = JSON.parse(input);
      } catch {
        throw fail("ERR_WORKSPACE_FORMAT", "Backup is not valid JSON.");
      }
    }
    if (!input || input.format !== FORMAT || typeof input.checksum !== "string")
      throw fail(
        "ERR_WORKSPACE_FORMAT",
        "Unsupported workspace backup format.",
      );
    if (typeof input.createdAt !== "string")
      throw fail("ERR_WORKSPACE_FORMAT", "Missing backup timestamp.");
    const copy = await createBackup(input.files, {
      createdAt: input.createdAt,
      limits: budget,
    });
    if (copy.checksum !== input.checksum)
      throw fail(
        "ERR_WORKSPACE_INTEGRITY",
        "Workspace checksum mismatch. Use a verified export or explicitly load the previous generation.",
      );
    return copy;
  }
  const keyCheck = (key) => {
    if (
      typeof key !== "string" ||
      !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(key)
    )
      throw fail(
        "ERR_WORKSPACE_KEY",
        "Workspace key must be 1–128 letters, numbers, dots, underscores or hyphens.",
      );
    return key;
  };
  const revisionCheck = (revision) => {
    if (!Number.isSafeInteger(revision) || revision < 0)
      throw fail(
        "ERR_WORKSPACE_REVISION",
        "Provide the last loaded expectedRevision (0 for a new workspace).",
      );
  };
  class WorkspaceStore {
    constructor({ name = "webnoder-workspaces-v1" } = {}) {
      keyCheck(name);
      this.name = name;
    }
    _open() {
      return new Promise((resolve, reject) => {
        if (!global.indexedDB) {
          reject(
            fail(
              "ERR_WORKSPACE_UNAVAILABLE",
              "IndexedDB is unavailable. Use a downloaded backup.",
            ),
          );
          return;
        }
        const request = global.indexedDB.open(this.name, 1);
        let expired = false;
        const timer = setTimeout(() => {
          expired = true;
          reject(
            fail(
              "ERR_WORKSPACE_BLOCKED",
              "Workspace database open timed out; close older tabs and retry.",
            ),
          );
        }, 10000);
        request.onupgradeneeded = () => {
          if (!request.result.objectStoreNames.contains("workspaces"))
            request.result.createObjectStore("workspaces");
        };
        request.onerror = () => {
          clearTimeout(timer);
          reject(request.error);
        };
        request.onblocked = () => {
          clearTimeout(timer);
          expired = true;
          reject(
            fail(
              "ERR_WORKSPACE_BLOCKED",
              "Workspace database upgrade is blocked by another tab.",
            ),
          );
        };
        request.onsuccess = () => {
          clearTimeout(timer);
          const db = request.result;
          db.onversionchange = () => db.close();
          if (expired) db.close();
          else resolve(db);
        };
      });
    }
    async _transaction(mode, action) {
      const db = await this._open();
      return new Promise((resolve, reject) => {
        let tx, result, failure;
        try {
          tx = db.transaction("workspaces", mode, { durability: "strict" });
        } catch (error) {
          if (error instanceof TypeError)
            tx = db.transaction("workspaces", mode);
          else {
            db.close();
            reject(error);
            return;
          }
        }
        tx.oncomplete = () => {
          db.close();
          resolve(result);
        };
        tx.onabort = () => {
          db.close();
          reject(
            failure ||
              tx.error ||
              fail(
                "ERR_WORKSPACE_TRANSACTION",
                "Workspace transaction aborted.",
              ),
          );
        };
        const done = (value) => {
          result = value;
        };
        const abort = (error) => {
          failure = error;
          tx.abort();
        };
        try {
          action(tx.objectStore("workspaces"), done, abort);
        } catch (error) {
          abort(error);
        }
      });
    }
    async save(key, backup, { expectedRevision } = {}) {
      keyCheck(key);
      revisionCheck(expectedRevision);
      const verified = await validateBackup(backup, { limits: "max" });
      return this._transaction("readwrite", (store, done, abort) => {
        const request = store.get(key);
        request.onsuccess = () => {
          const old = request.result;
          if ((old?.revision || 0) !== expectedRevision) {
            abort(
              fail(
                "ERR_WORKSPACE_CONFLICT",
                "Workspace changed in another tab. Reload before saving; no data was overwritten.",
              ),
            );
            return;
          }
          if (expectedRevision >= Number.MAX_SAFE_INTEGER) {
            abort(
              fail(
                "ERR_WORKSPACE_REVISION",
                "Workspace revision exhausted. Export and use a new key.",
              ),
            );
            return;
          }
          const record = {
            revision: expectedRevision + 1,
            savedAt: new Date().toISOString(),
            current: verified,
            previous: old?.current
              ? {
                  revision: old.revision,
                  savedAt: old.savedAt,
                  backup: old.current,
                }
              : null,
          };
          store.put(record, key);
          done({
            key,
            revision: record.revision,
            savedAt: record.savedAt,
            checksum: verified.checksum,
          });
        };
      });
    }
    async load(key, { generation = "current" } = {}) {
      keyCheck(key);
      if (!["current", "previous"].includes(generation))
        throw fail(
          "ERR_WORKSPACE_FORMAT",
          "Generation must be current or previous.",
        );
      const record = await this._transaction("readonly", (store, done) => {
        const req = store.get(key);
        req.onsuccess = () => done(req.result);
      });
      if (!record) return null;
      if (!record.current)
        return {
          key,
          revision: record.revision,
          generationRevision: record.revision,
          savedAt: record.savedAt,
          deleted: true,
          backup: null,
        };
      const selected =
        generation === "previous"
          ? record.previous
          : {
              revision: record.revision,
              savedAt: record.savedAt,
              backup: record.current,
            };
      if (!selected) return null;
      const backup = await validateBackup(selected.backup, { limits: "max" });
      return {
        key,
        revision: record.revision,
        generationRevision: selected.revision,
        savedAt: selected.savedAt,
        backup,
      };
    }
    async remove(key, { expectedRevision } = {}) {
      keyCheck(key);
      revisionCheck(expectedRevision);
      if (expectedRevision >= Number.MAX_SAFE_INTEGER)
        throw fail("ERR_WORKSPACE_REVISION", "Workspace revision exhausted.");
      return this._transaction("readwrite", (store, done, abort) => {
        const req = store.get(key);
        req.onsuccess = () => {
          if ((req.result?.revision || 0) !== expectedRevision) {
            abort(
              fail(
                "ERR_WORKSPACE_CONFLICT",
                "Workspace changed; delete was cancelled.",
              ),
            );
            return;
          }
          const revision = expectedRevision + 1;
          store.put(
            {
              revision,
              savedAt: new Date().toISOString(),
              current: null,
              previous: null,
            },
            key,
          );
          done({ key, revision, deleted: true });
        };
      });
    }
    async list() {
      return this._transaction("readonly", (store, done) => {
        const rows = [],
          request = store.openCursor();
        request.onsuccess = () => {
          const cursor = request.result;
          if (!cursor) {
            done(rows);
            return;
          }
          rows.push({
            key: cursor.key,
            revision: cursor.value.revision,
            savedAt: cursor.value.savedAt,
            hasPrevious: Boolean(cursor.value.previous),
            deleted: !cursor.value.current,
          });
          cursor.continue();
        };
      });
    }
    async storageStatus({ requestPersistence = false } = {}) {
      const storage = global.navigator?.storage;
      const persisted =
        requestPersistence && storage?.persist
          ? await storage.persist()
          : storage?.persisted
            ? await storage.persisted()
            : false;
      const estimate = storage?.estimate ? await storage.estimate() : {};
      return {
        supported: Boolean(global.indexedDB && global.crypto?.subtle),
        persisted,
        usage: estimate.usage ?? null,
        quota: estimate.quota ?? null,
        durability:
          "indexeddb-transaction; browser/OS durability and eviction policy apply",
      };
    }
  }
  global.WebNoderWorkspaceStore = Object.freeze({
    WorkspaceStore,
    createBackup,
    validateBackup,
    backupLimits: { default: DEFAULT_LIMITS, max: CEILING },
    format: FORMAT,
  });
})(typeof globalThis !== "undefined" ? globalThis : self);
