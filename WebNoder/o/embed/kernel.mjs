import './webnoder-kernel.js';

const api = globalThis.WebNoderKernel;
if (!api) {
  throw new Error('WebNoderKernel failed to register on globalThis.');
}

export const WorkspaceStore = api.WorkspaceStore;
export const createBackup = api.createBackup;
export const validateBackup = api.validateBackup;
export const version = api.version;
export const create = api.create;
export const WebNoderKernel = api.WebNoderKernel;
export const VirtualCookieJar = api.VirtualCookieJar;
export const PreviewInspector = api.PreviewInspector;
export const PreviewNotAttachedError = api.PreviewNotAttachedError;
export const PreviewInspectionTimeoutError = api.PreviewInspectionTimeoutError;
export const PreviewAgentUnavailableError = api.PreviewAgentUnavailableError;
export const normalisePath = api.normalisePath;
export const capabilities = api.capabilities;
export default api;
