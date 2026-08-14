/**
 * The first-slice state store: JSON tables on disk with atomic writes and
 * per-key serialization. Deliberately boring. `packages/db` stays deferred
 * until the worker's needs force the split (spec §13); everything above
 * this class speaks the table interface, so swapping in a database later
 * touches this file and nothing else.
 *
 * Concurrency model: writes are serialized in-process and land via
 * write-to-temp + rename; reads always hit the file, so a co-located
 * worker sees web writes and vice versa. Two processes writing the SAME
 * table can lose one write — acceptable for the first slice and recorded
 * in docs/adr/0004.
 */

import { mkdirSync, readFileSync, renameSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { type StateStore, assertTableName } from "./state-store.js";

export class JsonStore implements StateStore {
  private readonly dir: string;
  private readonly locks = new Map<string, Promise<unknown>>();

  constructor(dataDir: string) {
    this.dir = dataDir;
    mkdirSync(this.dir, { recursive: true });
  }

  /** All rows of a table. Missing table = empty. */
  read<T>(table: string): T[] {
    const file = this.fileOf(table);
    if (!existsSync(file)) return [];
    const text = readFileSync(file, "utf8");
    if (text.trim() === "") return [];
    return JSON.parse(text) as T[];
  }

  /** Serialized read-modify-write of one table. */
  async update<T, R = void>(
    table: string,
    mutate: (rows: T[]) => { rows: T[]; result?: R },
  ): Promise<R> {
    return this.runExclusive(`table:${table}`, async () => {
      const rows = this.read<T>(table);
      const { rows: next, result } = mutate(rows);
      const file = this.fileOf(table);
      const tmp = `${file}.tmp`;
      writeFileSync(tmp, JSON.stringify(next, null, 2));
      renameSync(tmp, file);
      return result as R;
    });
  }

  /** Serializes async work per key — the store's advisory lock. */
  async runExclusive<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const previous = this.locks.get(key) ?? Promise.resolve();
    const next = previous.then(fn, fn);
    // Keep the chain alive but swallow errors so one failure doesn't poison the lock.
    this.locks.set(key, next.catch(() => undefined));
    return next;
  }

  async close(): Promise<void> {
    // Nothing held open; writes are already flushed per update.
  }

  private fileOf(table: string): string {
    assertTableName(table);
    return join(this.dir, `${table}.json`);
  }
}
