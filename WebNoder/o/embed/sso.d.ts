import type { FetchHandler, NodeMiddleware } from './http-adapter.js';
export type { FetchHandler, NodeMiddleware } from './http-adapter.js';

export interface SsoUser {
  sub: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
  groups: string[];
  issuer: string;
}

export interface SsoSession {
  /** Opaque session id (null for edge-proxy assertions). */
  id: string | null;
  user: SsoUser;
  /** Epoch milliseconds. */
  expiresAt: number;
}

/** Shared session storage. Use Redis or a database when running more than one instance. */
export interface SessionStore {
  get(id: string): Promise<any> | any;
  set(id: string, value: any, ttlSeconds: number): Promise<void> | void;
  delete(id: string): Promise<void> | void;
}

interface AccessRules {
  /** Require a verified email in one of these domains. */
  allowedEmailDomains?: string[];
  /** Require membership in one of these groups (see groupsClaim). */
  allowedGroups?: string[];
  /** Claim holding group names. Default "groups". */
  groupsClaim?: string;
  /** Final say: return false to deny. */
  authorize?: (user: SsoUser, claims: Record<string, unknown>) => boolean | Promise<boolean>;
  /** Require a session for other requests: true, or a predicate on the path. */
  protect?: boolean | ((pathname: string, request: Request) => boolean);
  /** Trust X-Forwarded-Proto/Host from a reverse proxy (Node middleware only). */
  trustProxy?: boolean;
  onError?: (error: Error) => void;
  fetch?: typeof fetch;
  clockToleranceSeconds?: number;
  algorithms?: string[];
}

export interface OidcAuthOptions extends AccessRules {
  /** Issuer URL, e.g. https://login.microsoftonline.com/<tenant>/v2.0 or https://acme.okta.com */
  issuer: string;
  clientId: string;
  /** Confidential clients only; public clients rely on PKCE. */
  clientSecret?: string;
  /** Default "/__webnoder__/auth". */
  basePath?: string;
  /** Default `${origin}${basePath}/callback`. Register it with your IdP. */
  redirectUri?: string;
  /** Public origin when behind a proxy, e.g. https://ide.acme.com */
  publicOrigin?: string;
  /** Added to "openid". Default ["profile", "email"]. Add "offline_access" for refresh tokens. */
  scopes?: string[];
  /** Extra authorization parameters (audience, prompt, domain_hint, ...). */
  authorizationParams?: Record<string, string>;
  /** Default 8 hours. */
  sessionTtlSeconds?: number;
  store?: SessionStore;
  /** Keep access/refresh tokens server-side so getAccessToken() can return them. */
  keepTokens?: boolean;
  cookieName?: string;
  /** Default: Secure when the request is https. */
  secureCookies?: boolean;
  defaultReturnTo?: string;
  postLogoutRedirect?: string;
  /** Also end the IdP session (end_session_endpoint). Default true. */
  idpLogout?: boolean;
  maxAuthAgeSeconds?: number;
}

export interface OidcAuth {
  handle: FetchHandler;
  middleware: NodeMiddleware;
  authenticate(request: Request): Promise<SsoSession | null>;
  /** Current access token for the session, refreshed when needed (requires keepTokens). */
  getAccessToken(requestOrSession: Request | SsoSession): Promise<string | null>;
  loginPath: string;
  discover(): Promise<Record<string, unknown>>;
}

export interface JwtHeaderAuthOptions extends AccessRules {
  header?: string;
  cookie?: string;
  issuer: string;
  audience: string | string[];
  jwksUri: string;
  loginUrl?: string;
  /** Path answering { authenticated, user }; null disables it. */
  sessionPath?: string | null;
  emailVerifiedByProxy?: boolean;
}

export interface JwtHeaderAuth {
  handle: FetchHandler;
  middleware: NodeMiddleware;
  authenticate(request: Request): Promise<SsoSession | null>;
}

export interface JwtVerifier {
  verify(token: string, expectations?: { issuer?: string; audience?: string | string[]; nonce?: string }): Promise<Record<string, any>>;
  refresh(): Promise<unknown>;
}

export function createOidcAuth(options: OidcAuthOptions): OidcAuth;
export function createJwtHeaderAuth(options: JwtHeaderAuthOptions): JwtHeaderAuth;
export function cloudflareAccess(options: { teamDomain: string; audience: string } & Partial<JwtHeaderAuthOptions>): JwtHeaderAuth;
export function googleIap(options: { audience: string } & Partial<JwtHeaderAuthOptions>): JwtHeaderAuth;
export function createJwtVerifier(options: { jwksUri?: string; resolveJwksUri?: () => Promise<string>; issuer?: string; audience?: string | string[]; algorithms?: string[]; clockToleranceSeconds?: number; maxTokenAgeSeconds?: number; fetch?: typeof fetch; now?: () => number }): JwtVerifier;
export function createMemorySessionStore(options?: { maxEntries?: number; maxPendingLogins?: number }): SessionStore & { readonly size: number };
export function decodeJwt(token: string): { header: Record<string, any>; payload: Record<string, any>; signingInput: string; signature: Uint8Array };
export function base64UrlEncode(bytes: Uint8Array | ArrayBuffer): string;
export function base64UrlDecode(text: string): Uint8Array;
export function randomToken(bytes?: number): string;
