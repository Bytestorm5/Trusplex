/**
 * The storage seam (ADR-0007). Everything above this interface — accounts,
 * bindings, audit, auth, Alfiz driver, DNS changes — speaks document
 * tables and nothing else, so the backing store swaps without touching
 * feature code:
 *
 *   - SqliteStore  (default): local file, transactional, cross-process safe
 *   - PostgresStore: remote database for multi-node deployments
 *   - JsonStore    : the original file-per-table store; tests and fallback
 */

export interface StateStore {
  /**
   * All rows of a table; a missing table is empty. Local stores answer
   * authoritatively; the remote store may serve a briefly-stale snapshot
   * (see PostgresStore) — writes never rely on `read`.
   */
  read<T>(table: string): T[];

  /**
   * Serialized, transactional read-modify-write against the authoritative
   * store. `mutate` receives the current rows and returns the replacement
   * set (and optionally a result to hand back).
   */
  update<T, R = void>(
    table: string,
    mutate: (rows: T[]) => { rows: T[]; result?: R },
  ): Promise<R>;

  /** Advisory serialization per key (the Alfiz driver's graph-write lock). */
  runExclusive<T>(key: string, fn: () => Promise<T>): Promise<T>;

  /** Release connections/file handles. Idempotent. */
  close(): Promise<void>;
}

/** Table names must stay path/identifier safe across every backend. */
export const TABLE_NAME_PATTERN = /^[a-z0-9_-]+$/i;

export function assertTableName(table: string): void {
  if (!TABLE_NAME_PATTERN.test(table)) {
    throw new Error(`Invalid table name: ${table}`);
  }
}
