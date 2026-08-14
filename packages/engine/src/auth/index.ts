/**
 * The auth facade: login (password + OIDC), sessions, user management, and
 * the Alfiz permission surface. Multi-user management comes with Alfiz for
 * free now that login exists: users hold role grants, admins compose more.
 */

import { AuthError } from "@trusplex/kernel";
import type { GrantRow } from "@alfiz/core";
import type { StateStore } from "../store/state-store.js";
import type { CredentialVault } from "../credentials.js";
import type { FetchLike } from "@trusplex/kernel";
import { type AuthContext, type Authorizer, subjectUserIdOf } from "../types.js";
import { UserService, type UserRow } from "./users.js";
import { SessionService } from "./sessions.js";
import { OidcService } from "./oidc.js";
import {
  ORG_SCOPE,
  ROLES,
  createAlfiz,
  seedRoles,
  type AlfizRuntime,
} from "./alfiz.js";

export type RoleId = (typeof ROLES)[keyof typeof ROLES];

export class AuthService implements Authorizer {
  readonly users: UserService;
  readonly sessions: SessionService;
  readonly oidc: OidcService;
  private readonly alfiz: AlfizRuntime;

  constructor(options: {
    store: StateStore;
    vault: CredentialVault;
    masterKey: Buffer;
    fetch: FetchLike;
  }) {
    this.users = new UserService(options.store);
    this.sessions = new SessionService(options.store, options.masterKey);
    this.oidc = new OidcService(options.store, options.vault, options.fetch);
    this.alfiz = createAlfiz(options.store);
  }

  /** Boot-time seeding: roles, the default admin, service principals. */
  async seed(): Promise<void> {
    await seedRoles(this.alfiz.app);
    const admin = await this.users.seedDefaultAdmin();
    if (admin) {
      await this.grantRole(admin.id, ROLES.admin);
    }
    // Service principals for the worker and the MCP surface.
    for (const service of ["worker", "mcp"] as const) {
      const subject = `user:svc_${service}` as const;
      const existing = await this.alfiz.app.listGrants({ subject });
      if (existing.length === 0) {
        await this.alfiz.app.createGrant({
          subject,
          roleId: ROLES.operator,
          scope: ORG_SCOPE,
          provenance: { kind: "system", note: `${service} service principal` },
        });
      }
    }
  }

  // ── password login ────────────────────────────────────────────────

  async login(
    username: string,
    password: string,
  ): Promise<{ token: string; user: UserRow }> {
    const user = this.users.verifyLogin(username, password);
    const token = await this.sessions.issue(user.id);
    return { token, user };
  }

  async logout(token: string): Promise<void> {
    await this.sessions.revoke(token);
  }

  /** Resolves a session cookie to an AuthContext. */
  contextFor(token: string | undefined | null): AuthContext {
    const userId = this.sessions.validate(token);
    const user = this.users.byId(userId);
    if (!user.active) throw new AuthError("Account is deactivated.");
    return { kind: "user", userId: user.id };
  }

  // ── OIDC login ────────────────────────────────────────────────────

  async completeOidcLogin(
    state: string,
    code: string,
  ): Promise<{ token: string; user: UserRow }> {
    const claims = await this.oidc.completeLogin(state, code);
    const user = await this.users.findOrCreateOidcUser(claims);
    // First-time federated users start as viewers; admins promote.
    const subject = `user:${user.id}` as const;
    const grants = await this.alfiz.app.listGrants({ subject });
    if (grants.length === 0) {
      await this.alfiz.app.createGrant({
        subject,
        roleId: ROLES.viewer,
        scope: ORG_SCOPE,
        provenance: { kind: "system", note: `first login via oidc` },
      });
    }
    const token = await this.sessions.issue(user.id);
    return { token, user };
  }

  // ── the permission surface (Authorizer) ───────────────────────────

  async can(
    auth: AuthContext,
    permission: string,
    scope?: string,
  ): Promise<boolean> {
    return this.alfiz.client.can(
      { userId: subjectUserIdOf(auth) },
      permission as never,
      (scope ?? ORG_SCOPE) as never,
    );
  }

  async require(
    auth: AuthContext,
    permission: string,
    scope?: string,
  ): Promise<void> {
    const allowed = await this.can(auth, permission, scope);
    if (!allowed) {
      throw new AuthError(
        `${subjectUserIdOf(auth)} lacks ${permission}${scope ? ` at ${scope}` : ""}`,
      );
    }
  }

  /** Every concrete permission the user holds anywhere — feeds conditional UI. */
  async heldKeys(auth: AuthContext): Promise<string[]> {
    return this.alfiz.client.heldKeys({ userId: subjectUserIdOf(auth) });
  }

  // ── role management (gated by trusplex.users.manage at call sites) ─

  async grantRole(userId: string, roleId: RoleId, actorUserId = "system"): Promise<void> {
    await this.alfiz.app.createGrant({
      subject: `user:${userId}`,
      roleId,
      scope: ORG_SCOPE,
      provenance:
        actorUserId === "system"
          ? { kind: "system", note: "seed" }
          : { kind: "admin", actorUserId },
    });
  }

  async revokeGrant(grantId: string, actorUserId: string): Promise<void> {
    await this.alfiz.app.deleteGrant(grantId, {
      kind: "admin",
      actorUserId,
    });
  }

  async grantsOf(userId: string): Promise<GrantRow[]> {
    return this.alfiz.app.listGrants({ subject: `user:${userId}` });
  }

  roles(): typeof ROLES {
    return ROLES;
  }
}

export { ORG_SCOPE, ROLES, projectScope } from "./alfiz.js";
export { DEFAULT_ADMIN, type UserRow } from "./users.js";
export type { OidcProviderRow, OidcProviderPublic } from "./oidc.js";
