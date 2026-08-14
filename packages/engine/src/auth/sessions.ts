/**
 * Browser sessions: opaque id + HMAC, persisted server-side so logout and
 * restart behave. The signing key derives from the master key, so one
 * secret bootstraps the whole engine.
 */

import { createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";
import { AuthError } from "@trusplex/kernel";
import type { StateStore } from "../store/state-store.js";

const TABLE = "sessions";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

interface SessionRow {
  id: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
}

export class SessionService {
  private readonly store: StateStore;
  private readonly key: Buffer;

  constructor(store: StateStore, masterKey: Buffer) {
    this.store = store;
    this.key = Buffer.from(
      hkdfSync("sha256", masterKey, Buffer.alloc(0), "trusplex-session", 32),
    );
  }

  /** Returns the cookie value: `${id}.${hmac}`. */
  async issue(userId: string): Promise<string> {
    const id = randomBytes(24).toString("base64url");
    const row: SessionRow = {
      id,
      userId,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
    };
    await this.store.update<SessionRow>(TABLE, (rows) => ({
      // opportunistic cleanup of expired sessions
      rows: [...rows.filter((r) => new Date(r.expiresAt) > new Date()), row],
    }));
    return `${id}.${this.sign(id)}`;
  }

  /** Validates a cookie value; returns the userId. */
  validate(token: string | undefined | null): string {
    if (!token) throw new AuthError("Not signed in.");
    const dot = token.lastIndexOf(".");
    if (dot <= 0) throw new AuthError("Malformed session.");
    const id = token.slice(0, dot);
    const mac = token.slice(dot + 1);
    const expected = this.sign(id);
    const a = Buffer.from(mac);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new AuthError("Bad session signature.");
    }
    const row = this.store.read<SessionRow>(TABLE).find((r) => r.id === id);
    if (!row) throw new AuthError("Session revoked.");
    if (new Date(row.expiresAt) <= new Date()) {
      throw new AuthError("Session expired.");
    }
    return row.userId;
  }

  async revoke(token: string): Promise<void> {
    const dot = token.lastIndexOf(".");
    if (dot <= 0) return;
    const id = token.slice(0, dot);
    await this.store.update<SessionRow>(TABLE, (rows) => ({
      rows: rows.filter((r) => r.id !== id),
    }));
  }

  private sign(id: string): string {
    return createHmac("sha256", this.key).update(id).digest("base64url");
  }
}
