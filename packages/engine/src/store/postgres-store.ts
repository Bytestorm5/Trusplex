/**
 * Postgres-backed StateStore — the remote-database option (ADR-0007).
 *
 * Writes are fully transactional against the database: every update runs
 * `SELECT … FOR UPDATE` → mutate → `UPDATE` inside one transaction, so any
 * number of nodes mutate safely. Plain reads serve an in-process snapshot
 * refreshed lazily (default 3s TTL) — the sync `read` seam stays intact
 * and cross-node read staleness is bounded and documented. Writes never
 * consult the snapshot.
 */

import pg from "pg";
import { type StateStore, assertTableName } from "./state-store.js";

const DEFAULT_READ_TTL_MS = 3_000;

interface CacheEntry {
  rows: unknown[];
  fetchedAt: number;
  refreshing: boolean;
}

export class PostgresStore implements StateStore {
  private readonly pool: pg.Pool;
  private readonly cache = new Map<string, CacheEntry>();
  private readonly readTtlMs: number;
  private readonly locks = new Map<string, Promise<unknown>>();
  private closed = false;

  constructor(connectionString: string, options: { readTtlMs?: number } = {}) {
    this.pool = new pg.Pool({ connectionString, max: 10 });
    this.readTtlMs = options.readTtlMs ?? DEFAULT_READ_TTL_MS;
  }

  /** Create the schema and warm the snapshot. Call once before use. */
  async init(): Promise<void> {
    await this.pool.query(
      "CREATE TABLE IF NOT EXISTS trusplex_tables (name TEXT PRIMARY KEY, doc JSONB NOT NULL)",
    );
    const result = await this.pool.query<{ name: string; doc: unknown[] }>(
      "SELECT name, doc FROM trusplex_tables",
    );
    const now = Date.now();
    for (const row of result.rows) {
      this.cache.set(row.name, { rows: row.doc, fetchedAt: now, refreshing: false });
    }
  }

  read<T>(table: string): T[] {
    assertTableName(table);
    const entry = this.cache.get(table);
    if (!entry) {
      // Unknown table: schedule a fetch so the next read sees it; empty now.
      this.scheduleRefresh(table);
      return [];
    }
    if (Date.now() - entry.fetchedAt > this.readTtlMs) {
      this.scheduleRefresh(table);
    }
    return entry.rows as T[];
  }

  async update<T, R = void>(
    table: string,
    mutate: (rows: T[]) => { rows: T[]; result?: R },
  ): Promise<R> {
    assertTableName(table);
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      // Ensure the row exists so FOR UPDATE has something to lock.
      await client.query(
        "INSERT INTO trusplex_tables (name, doc) VALUES ($1, '[]'::jsonb) ON CONFLICT (name) DO NOTHING",
        [table],
      );
      const current = await client.query<{ doc: unknown[] }>(
        "SELECT doc FROM trusplex_tables WHERE name = $1 FOR UPDATE",
        [table],
      );
      const rows = (current.rows[0]?.doc ?? []) as T[];
      const { rows: next, result } = mutate(rows);
      await client.query(
        "UPDATE trusplex_tables SET doc = $2::jsonb WHERE name = $1",
        [table, JSON.stringify(next)],
      );
      await client.query("COMMIT");
      this.cache.set(table, {
        rows: next,
        fetchedAt: Date.now(),
        refreshing: false,
      });
      return result as R;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Cross-process advisory lock: a dedicated session holds
   * pg_advisory_lock(hashtext(key)) for the duration of fn.
   */
  async runExclusive<T>(key: string, fn: () => Promise<T>): Promise<T> {
    // Serialize in-process first so one session-lock client suffices per key.
    const previous = this.locks.get(key) ?? Promise.resolve();
    const next = previous.then(
      () => this.withAdvisoryLock(key, fn),
      () => this.withAdvisoryLock(key, fn),
    );
    this.locks.set(key, next.catch(() => undefined));
    return next;
  }

  async close(): Promise<void> {
    if (!this.closed) {
      this.closed = true;
      await this.pool.end();
    }
  }

  private async withAdvisoryLock<T>(
    key: string,
    fn: () => Promise<T>,
  ): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query("SELECT pg_advisory_lock(hashtext($1))", [key]);
      try {
        return await fn();
      } finally {
        await client
          .query("SELECT pg_advisory_unlock(hashtext($1))", [key])
          .catch(() => undefined);
      }
    } finally {
      client.release();
    }
  }

  private scheduleRefresh(table: string): void {
    if (this.closed) return;
    const entry = this.cache.get(table);
    if (entry?.refreshing) return;
    if (entry) entry.refreshing = true;
    void this.pool
      .query<{ doc: unknown[] }>(
        "SELECT doc FROM trusplex_tables WHERE name = $1",
        [table],
      )
      .then((result) => {
        this.cache.set(table, {
          rows: (result.rows[0]?.doc ?? []) as unknown[],
          fetchedAt: Date.now(),
          refreshing: false,
        });
      })
      .catch(() => {
        const stale = this.cache.get(table);
        if (stale) stale.refreshing = false;
      });
  }
}
