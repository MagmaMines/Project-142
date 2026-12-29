export interface WebNoderNetworkConfig {
  allowedFetchDomains?: string[];
  corsProxy?: string;
  useHostProxy?: boolean;
}

/** Credentials for a private registry. Prefer a server-side registry proxy (`webnoder/registry-proxy`) so tokens never reach the browser. */
export interface WebNoderRegistryCredentials {
  /** Sent as `Authorization: Bearer <token>`. */
  token?: string;
  /** Pre-encoded base64 `user:password`, sent as `Authorization: Basic <basic>`. */
  basic?: string;
  username?: string;
  password?: string;
  /** Extra `authorization`, `x-*` or `npm-*` headers. */
  headers?: Record<string, string>;
  /** Epoch milliseconds; the SDK reuses these credentials until shortly before. */
  expiresAt?: number;
}

export interface WebNoderRegistryCredentialRequest {
  /** Registry base URL the request belongs to (always ends in "/"). */
  registry: string;
  url: string;
  /** True after the registry answered 401/403: return fresh credentials (e.g. refresh an SSO token). */
  refresh: boolean;
}

/**
 * Private npm registries. URLs may be relative to this page
 * (`/__webnoder__/registry/`) to use the server registry proxy with the
 * signed-in SSO session.
 */
export interface WebNoderRegistriesConfig {
  /** Replaces https://registry.npmjs.org for unscoped packages. */
  default?: string;
  /** Per-scope registries, e.g. `{ '@acme': 'https://npm.acme.dev/' }`. */
  scopes?: Record<string, string>;
  /** Called by this page (never the workspace) for each relayed registry request. Or a static map keyed by registry URL. */
  credentials?: ((request: WebNoderRegistryCredentialRequest) => WebNoderRegistryCredentials | null | Promise<WebNoderRegistryCredentials | null>)
    | Record<string, WebNoderRegistryCredentials>;
  /**
   * Fetch through this page instead of from the kernel. Default: registries
   * with credentials or on this page's origin are relayed; `false` makes the
   * kernel fetch public CORS mirrors directly; `true` relays all.
   */
  relay?: boolean;
  /** Ignore .npmrc, npm_config_* and --registry inside the workspace (no redirecting installs, no dependency confusion). */
  lock?: boolean;
}

export interface WebNoderKernelOptions {
  files?: Record<string, string | { content?: string; c?: string; directory?: boolean; d?: boolean } | null>;
  container?: HTMLElement | string;
  limits?: { bytes?: number; perFile?: number; entries?: number };
  network?: WebNoderNetworkConfig;
  /** Private npm registries and their credentials (see WebNoderRegistriesConfig). */
  registries?: WebNoderRegistriesConfig;
  previewOrigin?: string;
  previewSessionId?: string;
  /** Stable, project-specific namespace for preview localStorage persistence. */
  storageNamespace?: string;
  profiler?: boolean | { enabled?: boolean; maxSpans?: number };
  hostFetch?: (url: string, init?: { method?: string; headers?: Record<string, string>; body?: unknown }) => Promise<Response>;
  autostart?: boolean;
  /** Boot handshake deadline in ms (default 120000). Lower it to fail fast when a strict host CSP or browser policy blocks the kernel bootstrap. */
  bootTimeoutMs?: number;
  /** Show startup inside mounted port-preview iframes only. Default true; never covers the host page. */
  loading?: boolean;
}

export interface PreviewInspectWaitUntil {
  selector?: string;
  timeout?: number;
}

export type PreviewWaitUntilCondition = 'domcontentloaded' | 'load' | 'settled' | PreviewInspectWaitUntil;

export interface PreviewActionSpec {
  action: 'click' | 'fill' | 'select' | 'press';
  ref?: string;
  selector?: string;
  value?: string;
  key?: string;
}

/** Stable codes on every error the SDK throws or rejects with (see API_REFERENCE.md "Error codes"). */
/** One step of the kernel boot handshake with its time since start() (NTF-225).
 * Reported by diagnostics().bootPhases and by ERR_KERNEL_BOOT_TIMEOUT errors
 * (error.bootPhases); phases are diagnostic labels, not a stable enum. */
export interface KernelBootPhase { phase: string; ms: number }

export type WebNoderErrorCode =
  'ERR_INVALID_ARG_TYPE' |
  'ERR_INVALID_ARG_VALUE' |
  'ERR_OUT_OF_RANGE' |
  'ERR_INVALID_PORT' |
  'EINVAL' |
  'ERR_KERNEL_BOOT_TIMEOUT' |
  'ERR_KERNEL_BOOT' |
  'ERR_KERNEL_FAILED' |
  'ERR_KERNEL_CRASHED' |
  'ERR_KERNEL_STOPPED' |
  'ERR_KERNEL_DESTROYED' |
  'ERR_KERNEL_TIMEOUT' |
  'ERR_KERNEL_REQUEST' |
  'ERR_CONTAINER_NOT_FOUND' |
  'ERR_NO_DOCUMENT_BODY' |
  'ERR_ASSET_DECOMPRESS' |
  'ABORT_ERR' |
  'ETIMEDOUT' |
  'EFBIG' |
  'ENOTCAPABLE' |
  'ENETUNREACH' |
  'ERR_HTTP_STATUS' |
  'ERR_INVALID_JSON' |
  'ERR_HTTP_ORIGIN' |
  'ERR_HTTP_REQUEST' |
  'ERR_PREVIEW_ORIGIN' |
  'ERR_PREVIEW_PATH' |
  'ERR_PREVIEW_LOAD_TIMEOUT' |
  'ERR_PREVIEW_CANCELLED' |
  'ERR_PREVIEW_DESTROYED' |
  'ERR_PREVIEW_STORAGE_QUOTA' |
  'PREVIEW_NOT_ATTACHED' |
  'PREVIEW_TIMEOUT' |
  'PREVIEW_AGENT_UNAVAILABLE' |
  'ERR_PREVIEW_INSPECTION' |
  'ERR_INSPECTOR_DESTROYED' |
  'ERR_WORKSPACE_BUSY' |
  'ERR_WORKSPACE_CONFLICT' |
  'ERR_WORKSPACE_REVISION' |
  'ERR_WORKSPACE_INTEGRITY' |
  'ERR_WORKSPACE_FORMAT' |
  'ERR_WORKSPACE_LIMIT' |
  'ERR_WORKSPACE_PATH' |
  'ERR_WORKSPACE_KEY' |
  'ERR_WORKSPACE_UNAVAILABLE' |
  'ERR_WORKSPACE_BLOCKED' |
  'ERR_WORKSPACE_TRANSACTION' |
  /* Runtime (Node-style) codes that can pass through the kernel as-is: the
   * workspace and `httpJson`/host-request errors carry them verbatim (NTF-162). */
  'EPERM' |
  'ENOENT' |
  'EEXIST' |
  'EISDIR' |
  'ENOTDIR' |
  'EBADF' |
  'EACCES' |
  'EBUSY' |
  'EADDRINUSE' |
  'ELOOP' |
  'EMFILE' |
  'EMLINK' |
  'ENAMETOOLONG' |
  'ENOTEMPTY' |
  'ENOSPC' |
  'EROFS' |
  'ENOTSUP' |
  'ENOSYS' |
  'ECANCELED' |
  'EXDEV';


/** Shape of SDK errors. Branch on `code`; `message` is human-readable and may change. */
export interface WebNoderError extends Error {
  readonly code: WebNoderErrorCode;
  /** HTTP status, for `ERR_HTTP_STATUS`. */
  readonly status?: number;
  readonly cause?: unknown;
}

export class PreviewNotAttachedError extends Error {
  readonly code: 'PREVIEW_NOT_ATTACHED';
  readonly port: number;
}

export class PreviewInspectionTimeoutError extends Error {
  readonly code: 'PREVIEW_TIMEOUT';
  readonly port: number;
  readonly op: string;
}

export class PreviewAgentUnavailableError extends Error {
  readonly code: 'PREVIEW_AGENT_UNAVAILABLE';
  readonly port: number;
}

export class PreviewInspector {
  constructor(options?: { timeoutMs?: number });
  attach(port: number, iframe: HTMLIFrameElement, options?: { token?: string }): this;
  detach(port: number): this;
  isAttached(port: number): boolean;
  ping(port: number, opts?: { timeoutMs?: number; retry?: boolean }): Promise<{ ready: boolean; readyState: string; url: string; title: string; mutationVersion: number }>;
  metrics(port: number, opts?: { timeoutMs?: number }): Promise<Record<string, unknown>>;
  text(port: number, opts?: { selector?: string; maxLength?: number; timeoutMs?: number }): Promise<{ text: string; length: number; truncated: boolean }>;
  console(port: number, opts?: { clear?: boolean; timeoutMs?: number }): Promise<Array<{ level: string; args: string[]; timestamp: number }>>;
  errors(port: number, opts?: { clear?: boolean; timeoutMs?: number }): Promise<Array<{ type: string; message: string; stack?: string; timestamp: number }>>;
  networkFailures(port: number, opts?: { clear?: boolean; timeoutMs?: number }): Promise<Array<{ method: string; url: string; status: number; timestamp: number }>>;
  query(port: number, selector: string, opts?: { limit?: number; computedStyles?: string[]; timeoutMs?: number }): Promise<Array<Record<string, unknown>>>;
  dom(port: number, opts?: { selector?: string; maxDepth?: number; maxChildren?: number; timeoutMs?: number }): Promise<Record<string, unknown> | null>;
  interactive(port: number, opts?: { limit?: number; timeoutMs?: number }): Promise<Array<Record<string, unknown>>>;
  act(port: number, spec: PreviewActionSpec, opts?: { timeoutMs?: number }): Promise<{ ok: boolean; action: string; ref?: string; mutationVersion: number }>;
  waitUntil(port: number, condition: PreviewWaitUntilCondition, opts?: { timeoutMs?: number }): Promise<Record<string, unknown>>;
  snapshot(port: number, opts?: { waitUntil?: PreviewWaitUntilCondition; selector?: string; limit?: number; timeoutMs?: number }): Promise<Record<string, unknown>>;
  destroy(): void;
}

export interface ProfilerSpan {
  name: string;
  category: string;
  source: string;
  pid: number;
  threadId: number;
  startMs: number;
  durationMs: number;
  detail: Record<string, unknown> | null;
}

export interface ProfilerReport {
  startedAt: number;
  endedAt: number;
  durationMs: number;
  spans: ProfilerSpan[];
  aggregates: Record<string, { count: number; totalMs: number; minMs: number; maxMs: number; avgMs: number; p95Ms: number }>;
  summary: {
    totalSpans: number;
    byCategory: Record<string, { count: number; totalMs: number }>;
    slowSpanCount: number;
    slowSpans: ProfilerSpan[];
    warnings: string[];
  };
  environment: {
    version: string;
    userAgent: string;
    crossOriginIsolated: boolean;
  };
}

export interface MountedPreviewHandle {
  readonly port: number;
  readonly path: string;
  readonly inspector: PreviewInspector | null;
  reload(nextPath?: string): Promise<void>;
  destroy(): void;
}

export interface WebNoderCookie {
  name: string;
  value: string;
  path: string;
  domain: string;
  expiresAt: number | null;
  httpOnly: boolean;
  secure: boolean;
  sameSite: string;
}

export class VirtualCookieJar {
  set(port: number, setCookieHeader: string | string[], requestPath?: string): void;
  setDocumentCookie(port: number, raw: string, requestPath?: string): void;
  getCookieHeader(port: number, requestPath?: string, options?: { includeHttpOnly?: boolean }): string;
  getCookies(port: number): WebNoderCookie[];
  exportForBridge(port: number): string[];
  clear(port?: number): void;
}

export interface WorkspaceBackup {
  format: 'webnoder-workspace/1';
  createdAt: string;
  files: Record<string, { c?: string; d?: boolean }>;
  checksum: string;
}
export interface WorkspaceCheckpoint {
  key: string;
  revision: number;
  generationRevision: number;
  savedAt: string;
  deleted?: boolean;
  backup: WorkspaceBackup | null;
}
export class WorkspaceStore {
  constructor(options?: { name?: string });
  save(key: string, backup: WorkspaceBackup | string, options: { expectedRevision: number }): Promise<{ key: string; revision: number; savedAt: string; checksum: string }>;
  load(key: string, options?: { generation?: 'current' | 'previous' }): Promise<WorkspaceCheckpoint | null>;
  remove(key: string, options: { expectedRevision: number }): Promise<{ key: string; revision: number; deleted: true }>;
  list(): Promise<Array<{ key: string; revision: number; savedAt: string; hasPrevious: boolean; deleted: boolean }>>;
  storageStatus(options?: { requestPersistence?: boolean }): Promise<{ supported: boolean; persisted: boolean; usage: number | null; quota: number | null; durability: string }>;
}
/** Backup size budget. The default is 64 MiB total, 16 MiB per file and 20,000
 * entries; `'max'` (used by `createWorkspaceBackup`, `restoreWorkspace` and
 * `WorkspaceStore`) allows 384 MiB, 256 MiB per file and 40,000 entries. */
export type WorkspaceBackupLimits = 'max' | { bytes?: number; perFile?: number; entries?: number };
export function createBackup(files: WorkspaceBackup['files'], options?: { createdAt?: string; limits?: WorkspaceBackupLimits }): Promise<WorkspaceBackup>;
export function validateBackup(input: WorkspaceBackup | string, options?: { limits?: WorkspaceBackupLimits }): Promise<WorkspaceBackup>;

export interface WebNoderProcessInfo {
  pid: number;
  ppid: number;
  state: string;
  command: string;
  cwd: string;
  ports: number[];
}
export interface WebNoderEventMap {
  state: { state: string };
  stdout: { data: string };
  stderr: { data: string };
  question: { data: string; pid?: number };
  questionend: Record<string, never>;
  server: { port: number; listening: boolean };
  error: { error: Error };
  exit: { id: string; code: number; stdout: string; stderr: string };
  files: { files: Record<string, { c?: string; d?: boolean } | null>; versions?: Record<string, number> };
  'kernel-processes': { processes: WebNoderProcessInfo[] };
  'preview-console': { port: number; level: string; args: unknown[] };
}
export interface WebNoderRunResult {
  code: number;
  stdout: string;
  stderr: string;
  cwd?: string;
  outputTruncated: boolean;
}
export type WebNoderHttpOptions = RequestInit & { timeoutMs?: number };
export interface WebNoderHttpResponse {
  status: number;
  headers: Record<string, string | string[]>;
  bytes: Uint8Array;
  body: string;
}

export class WebNoderKernel {
  constructor(options?: WebNoderKernelOptions);
  readonly state: string;
  readonly ready: boolean;
  readonly ports: number[];
  readonly files: Record<string, { c?: string; d?: boolean }>;
  start(): Promise<this>;
  stop(): void;
  destroy(): void;
  whenReady(): Promise<this>;
  on<K extends keyof WebNoderEventMap>(type: K, handler: (payload: WebNoderEventMap[K]) => void): () => void;
  on(type: string, handler: (payload: unknown) => void): () => void;
  off<K extends keyof WebNoderEventMap>(type: K, handler: (payload: WebNoderEventMap[K]) => void): this;
  off(type: string, handler: (payload: unknown) => void): this;
  setFiles(files: NonNullable<WebNoderKernelOptions['files']>): Promise<{ files: Record<string, unknown> }>;
  writeFile(path: string, content: string): Promise<{ path: string }>;
  writeFileBytes(path: string, bytes: Uint8Array | ArrayBuffer | ArrayBufferView | string): Promise<{ path: string }>;
  readFile(path: string): string | null;
  readFileBytes(path: string): Uint8Array | null;
  exists(path: string): boolean;
  removeFile(path: string): Promise<{ path: string }>;
  run(command: string, options?: { timeoutMs?: number; signal?: AbortSignal; maxOutputChars?: number; onData?: (chunk: { stream: string; data: string }) => void }): Promise<WebNoderRunResult>;
  createWorkspaceBackup(options?: { paths?: string[]; includeDependencies?: boolean }): Promise<WorkspaceBackup>;
  restoreWorkspace(backup: WorkspaceBackup | string): Promise<{ files: number; checksum: string }>;
  diagnostics(): { version: string; state: string; ports: number[]; bootPhases: KernelBootPhase[]; pendingCommands: number; pendingRequests: number; capabilities: Record<string, boolean>; support: Record<string, string | boolean>; warnings: string[] };
  /** Writes raw stdin (no newline added). Throws ERR_KERNEL_STOPPED / ERR_KERNEL_DESTROYED when the kernel is not running. */
  sendInput(data: string): void;
  kill(pid: number, signal?: string, options?: { all?: boolean }): Promise<boolean>;
  http(input: string, init?: WebNoderHttpOptions): Promise<WebNoderHttpResponse>;
  httpJson(input: string, init?: WebNoderHttpOptions): Promise<unknown>;
  /** Polls until `port` is listening and answers `path` with a status below 500. Defaults: path '/', timeoutMs 180000, intervalMs 250. */
  waitForServer(port: number, options?: { path?: string; timeoutMs?: number; intervalMs?: number; signal?: AbortSignal }): Promise<unknown>;
  getPreviewCookies(port: number, path?: string, options?: { includeHttpOnly?: boolean }): string;
  setPreviewCookie(port: number, cookie: string, path?: string): void;
  clearPreviewCookies(port?: number): void;
  resolvePreviewUrl(port: number, path?: string): string;
  setNetworkConfig(network: WebNoderNetworkConfig): WebNoderNetworkConfig | null;
  /** Replaces the registry configuration (e.g. after SSO sign-in); `null` restores the public registry. Returns the routing the kernel sees (no credentials). */
  setRegistries(registries: WebNoderRegistriesConfig | null): { default: string | null; scopes: Record<string, string>; relay: string[]; lock: boolean } | null;
  /** Forgets cached registry credentials (call on sign-out). */
  clearRegistryCredentials(): void;
  createInspector(): PreviewInspector;
  mountPreview(iframe: HTMLIFrameElement, options?: { port?: number; path?: string; inspector?: PreviewInspector | false; allowPorts?: number[] }): Promise<MountedPreviewHandle>;
  startProfile(options?: { maxSpans?: number }): Promise<{ enabled: boolean; startedAt: number }>;
  getProfile(): Promise<ProfilerReport>;
  stopProfile(): Promise<ProfilerReport>;
}

export const version: string;
export function create(options?: WebNoderKernelOptions): WebNoderKernel;
export function normalisePath(input: string, options?: { relativeTo?: string }): string;
export function capabilities(): Record<string, boolean>;
declare const WebNoderApi: {
  version: string;
  WorkspaceStore: typeof WorkspaceStore;
  createBackup: typeof createBackup;
  validateBackup: typeof validateBackup;
  create: typeof create;
  WebNoderKernel: typeof WebNoderKernel;
  VirtualCookieJar: typeof VirtualCookieJar;
  PreviewInspector: typeof PreviewInspector;
  PreviewNotAttachedError: typeof PreviewNotAttachedError;
  PreviewInspectionTimeoutError: typeof PreviewInspectionTimeoutError;
  PreviewAgentUnavailableError: typeof PreviewAgentUnavailableError;
  normalisePath: typeof normalisePath;
  capabilities: typeof capabilities;
};
export default WebNoderApi;
