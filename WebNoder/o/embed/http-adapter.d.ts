/* Structural Node types so these declarations need no @types/node. */
export interface NodeLikeRequest {
  method?: string;
  url?: string;
  originalUrl?: string;
  headers: Record<string, string | string[] | undefined>;
  socket?: { encrypted?: boolean } | null;
}
export interface NodeLikeResponse {
  statusCode: number;
  statusMessage?: string;
  headersSent?: boolean;
  writableEnded?: boolean;
  setHeader(name: string, value: string | number | readonly string[]): unknown;
  write(chunk: Uint8Array): boolean;
  end(chunk?: string | Uint8Array): unknown;
  once(event: string, listener: (...args: any[]) => void): unknown;
  off(event: string, listener: (...args: any[]) => void): unknown;
  destroy(error?: Error): unknown;
}

export type FetchHandler = (request: Request) => Promise<Response | null>;
export type NodeMiddleware = (req: NodeLikeRequest, res: NodeLikeResponse, next?: (error?: unknown) => void) => void;
export function nodeRequestToFetch(req: NodeLikeRequest, options?: { trustProxy?: boolean }): Request;
export function writeFetchResponse(res: NodeLikeResponse, response: Response): Promise<void>;
export function toNodeMiddleware(handle: FetchHandler, options?: { trustProxy?: boolean }): NodeMiddleware;
export function jsonResponse(status: number, body: unknown, headers?: Record<string, string>): Response;
