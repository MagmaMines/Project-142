# Changelog

Breaking changes are marked **Breaking**. Upgrade notes follow each release.

## 3.0.0-rc.6

### SDK behaviour changes

- **Breaking: calls on a stopped kernel fail at once.** After `stop()`, or
  before `start()` with `autostart: false`, `run`, `kill`, `http`, `httpJson`,
  `waitForServer`, `writeFile`, `removeFile`, `setFiles` and
  `createWorkspaceBackup` reject with `ERR_KERNEL_STOPPED` instead of waiting.
  After `destroy()` they reject with `ERR_KERNEL_DESTROYED`.
- **Breaking: `sendInput(text)` is raw.** It forwards exactly the text you
  pass and no longer appends a newline; send `value + '\n'` to submit a line.
  It throws `ERR_KERNEL_STOPPED` / `ERR_KERNEL_DESTROYED` when the kernel is
  not running, instead of silently dropping the input.
- **stdin follows Node.js semantics.** A command that is reading stdin (a
  readline prompt, or `'data'` listeners on `process.stdin`) keeps running
  until it gets input, closes the reader or exits, so `run()` resolves after
  the answer. Piped input (`echo x | node app.js`, `node -e`) ends with EOF.
- **`npm install` honours `package-lock.json`.** Versions pinned by an existing
  v2/v3 lockfile are kept while they satisfy `package.json`, as with npm.
  `npm update`, `--no-package-lock` and packages named on the command line
  resolve fresh. Projects with a lockfile now install the same tree every time.
- Preview inspector methods validate the port and reject a non-integer port
  with `ERR_INVALID_ARG_VALUE` (previously a request to "port NaN").

### Browsers

- Firefox and WebKit (Safari's engine) pass the full acceptance suite in CI
  alongside Chromium; see [BROWSER_SUPPORT.md](BROWSER_SUPPORT.md).
- Synchronous `child_process` (`execSync`, `spawnSync`) works on WebKit
  through a relay worker when the page is cross-origin isolated.

### Service worker

- Control messages are accepted only from the IDE's own window clients.
- The offline cache (v6) stores only in-scope GET navigations and static
  assets.

### IDE

- Accessibility: axe-core reports no WCAG 2.2 A/AA violations in 13 UI states;
  dialogs, tabs and menus follow the WAI-ARIA keyboard patterns.

### Upgrade notes

1. Handle `ERR_KERNEL_STOPPED` where you previously awaited calls on a kernel
   that might be stopped (offer a restart; see the error checklist in
   [API_REFERENCE.md](API_REFERENCE.md#error-codes)).
2. If you call `sendInput`, append `'\n'` when submitting a line, and guard it
   with `kernel.ready` or a `try`/`catch`.
3. Commit `package-lock.json` in templates you ship if you want reproducible
   installs; use `npm update` to move to newer versions.

### Storage compatibility: nothing to do

The storage layer is unchanged; existing workspaces open as they are.

| Store | Name / version | Content |
| --- | --- | --- |
| IndexedDB | `webnoder-workspace` v3 | projects, file trees, metadata |
| IndexedDB | `webnoder-workspace-cache` v2 | dependency cache, rebuildable checkpoints |
| localStorage | `webnoder.fs.v1` | the legacy single-project filesystem, imported once if present |
| localStorage | `webnoder-origins`, `webnoder-live-reload`, `webnoder-coi-reload` | UI preferences |

No key was renamed and no schema migration runs. An unreadable dependency
cache entry is dropped and the package is re-fetched with integrity
verification.
