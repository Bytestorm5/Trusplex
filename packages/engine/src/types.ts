/** Shared engine-level types. */

export type AuthContext =
  | { kind: "user"; userId: string }
  | { kind: "service"; name: "worker" | "mcp" };

export const actorOf = (auth: AuthContext): string =>
  auth.kind === "user" ? `user:${auth.userId}` : `service:${auth.name}`;

/** The Alfiz subject id a context checks as. */
export const subjectUserIdOf = (auth: AuthContext): string =>
  auth.kind === "user" ? auth.userId : `svc_${auth.name}`;

/**
 * Permission gate implemented by the auth module and injected into feature
 * services — every mutating engine entry point checks before acting, so
 * web, worker, and MCP get identical enforcement (spec §9).
 */
export interface Authorizer {
  require(auth: AuthContext, permission: string, scope?: string): Promise<void>;
  can(auth: AuthContext, permission: string, scope?: string): Promise<boolean>;
}
