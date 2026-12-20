/* Compile-only public API acceptance. Never starts a runtime in CI's Node. */
import {
  create,
  WorkspaceStore,
  createBackup,
  validateBackup,
  type WorkspaceBackup,
  type WorkspaceCheckpoint,
  type WebNoderError,
  type WebNoderErrorCode,
} from '../../o/embed/webnoder-kernel.js';

export async function exerciseSDKTypes(input: WorkspaceBackup | string) {
  const kernel = create({ autostart: false, loading: false });
  const offOutput = kernel.on('stdout', event => console.log(event.data.toUpperCase()));
  const offPorts = kernel.on('server', event => console.log(event.port.toFixed(), event.listening));
  const offProcesses = kernel.on('kernel-processes', event => event.processes.map(process => process.pid));
  kernel.on('error', ({ error }) => console.error(error.message));
  const store = new WorkspaceStore({ name: 'typed-workspaces' });
  const record: WorkspaceCheckpoint | null = await store.load('project');
  if (record?.backup) await kernel.restoreWorkspace(record.backup);
  await kernel.restoreWorkspace(await validateBackup(input));
  await kernel.start();
  await kernel.writeFileBytes('file.bin', new Uint8Array([0, 255]));
  kernel.setPreviewCookie(3000, 'example=1; Path=/');
  const cookie: string = kernel.getPreviewCookies(3000);
  kernel.clearPreviewCookies(3000);
  console.log(cookie);
  const controller = new AbortController();
  const result = await kernel.run('node app.js', {
    signal: controller.signal,
    timeoutMs: 1000,
    maxOutputChars: 1024,
    onData: ({ stream, data }) => console.log(stream, data),
  });
  await kernel.http('http://localhost:3000/health', { timeoutMs: 5000, signal: controller.signal });
  await kernel.httpJson('http://localhost:3000/api', { timeoutMs: 5000 });
  await kernel.waitForServer(3000, { timeoutMs: 5000, signal: controller.signal });
  const truncated: boolean = result.outputTruncated;
  const backup = await kernel.createWorkspaceBackup({ paths: ['/project'], includeDependencies: false });
  const saved = await store.save('project', backup, { expectedRevision: record?.revision ?? 0 });
  const previous = await store.load('project', { generation: 'previous' });
  const report = kernel.diagnostics();
  const info = await store.storageStatus({ requestPersistence: false });
  const removed = await store.remove('project', { expectedRevision: saved.revision });
  const list = await store.list();
  const portable = await createBackup({ '/project': { d: true } });
  // The documented error-handling pattern: branch on a typed, stable code.
  const restartCodes: WebNoderErrorCode[] = ['ERR_KERNEL_STOPPED', 'ERR_KERNEL_DESTROYED'];
  try { kernel.sendInput('y\n'); await kernel.run('npm test', { timeoutMs: 60_000 }); }
  catch (caught) {
    const error = caught as WebNoderError;
    if (error.code === 'ETIMEDOUT') console.warn('timed out');
    else if (restartCodes.includes(error.code)) await kernel.start();
    else if (error.code === 'ERR_HTTP_STATUS') console.warn(error.status?.toFixed());
    else throw error;
  }
  offOutput(); offPorts(); offProcesses();
  kernel.destroy();
  return { truncated, previous, report, info, removed, list, portable };
}
