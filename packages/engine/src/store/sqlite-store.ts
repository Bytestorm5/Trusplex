/**
 * SQLite-backed StateStore — the default (ADR-0007). One file, WAL mode,
 * `BEGIN IMMEDIATE` transactions per update, so a co-located web app and
 * worker mutate safely across processes (the JSON store's documented
 * last-write-wins gap is closed). Uses node:sqlite — the built-in driver,
 * no native build step. Node still flags it experimental; the surface we
 * touch (exec/prepare/run/get) has been stable since 22.5.
 */

import { DatabaseSync } from "node:sqlite";
import { type StateStore, assertTableName } from "./state-store.js";

export class SqliteStore implements StateStore {
  private readonly db: DatabaseSync;
  private readonly locks = new Map<string, Promise<unknown>>();
  private closed = false;

  constructor(file: string) {
    this.db = new DatabaseSync(file);
    this.db.exec("PRAGMA journal_mode = WAL");
    this.db.exec("PRAGMA synchronous = NORMAL");
    this.db.exec("PRAGMA busy_timeout = 5000");
    this.db.exec(
      "CREATE TABLE IF NOT EXISTS trusplex_tables (name TEXT PRIMARY KEY, doc TEXT NOT NULL)",
    );
  }

  read<T>(table: string): T[] {
    assertTableName(table);
    const row = this.db
      .prepare("SELECT doc FROM trusplex_tables WHERE name = ?")
      .get(table) as { doc: string } | undefined;
    return row ? (JSON.parse(row.doc) as T[]) : [];
  }

  async update<T, R = void>(
    table: string,
    mutate: (rows: T[]) => { rows: T[]; result?: R },
  ): Promise<R> {
    assertTableName(table);
    return this.runExclusive(`table:${table}`, async () => {
      // BEGIN IMMEDIATE takes the write lock up front; with busy_timeout a
      // concurrent process's transaction waits instead of failing.
      this.db.exec("BEGIN IMMEDIATE");
      try {
        const row = this.db
          .prepare("SELECT doc FROM trusplex_tables WHERE name = ?")
          .get(table) as { doc: string } | undefined;
        const current = row ? (JSON.parse(row.doc) as T[]) : [];
        const { rows: next, result } = mutate(current);
        this.db
          .prepare(
            "INSERT INTO trusplex_tables (name, doc) VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET doc = excluded.doc",
          )
          .run(table, JSON.stringify(next));
        this.db.exec("COMMIT");
        return result as R;
      } catch (error) {
        this.db.exec("ROLLBACK");
        throw error;
      }
    });
  }

  async runExclusive<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const previous = this.locks.get(key) ?? Promise.resolve();
    const next = previous.then(fn, fn);
    this.locks.set(key, next.catch(() => undefined));
    return next;
  }

  /** True when no table has ever been written — drives legacy migration. */
  isEmpty(): boolean {
    const row = this.db
      .prepare("SELECT COUNT(*) AS n FROM trusplex_tables")
      .get() as { n: number };
    return row.n === 0;
  }

  async close(): Promise<void> {
    if (!this.closed) {
      this.closed = true;
      this.db.close();
    }
  }
}
