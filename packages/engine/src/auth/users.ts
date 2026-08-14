/**
 * Trusplex users. Identity lives here (usernames, password hashes, OIDC
 * links); authorization lives in Alfiz (grants of the seeded roles).
 * The very first boot seeds admin/admin with a forced password change —
 * the documented default until it is changed.
 */

import { AuthError, ConflictError, NotFoundError, ValidationError } from "@trusplex/kernel";
import type { StateStore } from "../store/state-store.js";
import { ulid } from "../store/ulid.js";
import { hashPassword, verifyPassword } from "./passwords.js";

const TABLE = "users";

export interface UserRow {
  id: string;
  username: string;
  displayName: string;
  /** null for OIDC-only users. */
  passwordHash: string | null;
  mustChangePassword: boolean;
  /** 'local' or 'oidc:<providerId>'. */
  source: string;
  /** OIDC subject for federated users. */
  oidcSubject: string | null;
  active: boolean;
  createdAt: string;
}

export const DEFAULT_ADMIN = { username: "admin", password: "admin" } as const;

export class UserService {
  private readonly store: StateStore;

  constructor(store: StateStore) {
    this.store = store;
  }

  list(): UserRow[] {
    return this.store.read<UserRow>(TABLE);
  }

  byId(id: string): UserRow {
    const user = this.list().find((row) => row.id === id);
    if (!user) throw new NotFoundError(`No user ${id}`);
    return user;
  }

  byUsername(username: string): UserRow | null {
    return this.list().find((row) => row.username === username) ?? null;
  }

  /** Seeds admin/admin once, flagged mustChangePassword. */
  async seedDefaultAdmin(): Promise<UserRow | null> {
    if (this.list().length > 0) return null;
    const admin: UserRow = {
      id: `user_${ulid()}`,
      username: DEFAULT_ADMIN.username,
      displayName: "Administrator",
      passwordHash: hashPassword(DEFAULT_ADMIN.password),
      mustChangePassword: true,
      source: "local",
      oidcSubject: null,
      active: true,
      createdAt: new Date().toISOString(),
    };
    await this.store.update<UserRow>(TABLE, (rows) =>
      rows.length > 0 ? { rows } : { rows: [admin] },
    );
    return this.byUsername(DEFAULT_ADMIN.username);
  }

  verifyLogin(username: string, password: string): UserRow {
    const user = this.byUsername(username);
    if (!user || !user.active || !user.passwordHash) {
      throw new AuthError("Unknown username or wrong password.");
    }
    if (!verifyPassword(password, user.passwordHash)) {
      throw new AuthError("Unknown username or wrong password.");
    }
    return user;
  }

  async create(input: {
    username: string;
    password: string | null;
    displayName?: string;
    source?: string;
    oidcSubject?: string | null;
    mustChangePassword?: boolean;
  }): Promise<UserRow> {
    if (!/^[a-zA-Z0-9._:@-]{2,120}$/.test(input.username)) {
      throw new ValidationError("Usernames are 2–120 word characters.");
    }
    if (this.byUsername(input.username)) {
      throw new ConflictError(`Username ${input.username} is taken.`);
    }
    if (input.password !== null && input.password.length < 8) {
      throw new ValidationError("Passwords are at least 8 characters.");
    }
    const user: UserRow = {
      id: `user_${ulid()}`,
      username: input.username,
      displayName: input.displayName ?? input.username,
      passwordHash: input.password === null ? null : hashPassword(input.password),
      mustChangePassword: input.mustChangePassword ?? input.password !== null,
      source: input.source ?? "local",
      oidcSubject: input.oidcSubject ?? null,
      active: true,
      createdAt: new Date().toISOString(),
    };
    await this.store.update<UserRow>(TABLE, (rows) => ({
      rows: [...rows, user],
    }));
    return user;
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    const user = this.byId(userId);
    if (!user.passwordHash || !verifyPassword(currentPassword, user.passwordHash)) {
      throw new AuthError("Current password is wrong.");
    }
    if (newPassword.length < 8) {
      throw new ValidationError("Passwords are at least 8 characters.");
    }
    if (newPassword === currentPassword) {
      throw new ValidationError("The new password must differ.");
    }
    await this.store.update<UserRow>(TABLE, (rows) => ({
      rows: rows.map((row) =>
        row.id === userId
          ? {
              ...row,
              passwordHash: hashPassword(newPassword),
              mustChangePassword: false,
            }
          : row,
      ),
    }));
  }

  async setActive(userId: string, active: boolean): Promise<void> {
    this.byId(userId);
    await this.store.update<UserRow>(TABLE, (rows) => ({
      rows: rows.map((row) => (row.id === userId ? { ...row, active } : row)),
    }));
  }

  async findOrCreateOidcUser(input: {
    providerId: string;
    subject: string;
    email: string | null;
    name: string | null;
  }): Promise<UserRow> {
    const source = `oidc:${input.providerId}`;
    const existing = this.list().find(
      (row) => row.source === source && row.oidcSubject === input.subject,
    );
    if (existing) {
      if (!existing.active) throw new AuthError("Account is deactivated.");
      return existing;
    }
    const username = input.email ?? `${source}:${input.subject}`;
    const collision = this.byUsername(username);
    return this.create({
      username: collision ? `${source}:${input.subject}` : username,
      password: null,
      displayName: input.name ?? input.email ?? username,
      source,
      oidcSubject: input.subject,
      mustChangePassword: false,
    });
  }
}
