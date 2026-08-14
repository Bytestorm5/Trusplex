/**
 * Legacy migration: a deployment that started on the JSON file store
 * (ADR-0004) boots against SQLite/Postgres and finds its data imported.
 * Runs only when the target store is completely empty; the JSON files are
 * left in place untouched (delete them once satisfied).
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { StateStore } from "./state-store.js";

export function legacyJsonTables(dataDir: string): string[] {
  if (!existsSync(dataDir)) return [];
  return readdirSync(dataDir)
    .filter((file) => file.endsWith(".json") && !file.endsWith(".tmp"))
    .map((file) => file.slice(0, -".json".length));
}

export async function importLegacyJson(
  store: StateStore,
  dataDir: string,
): Promise<string[]> {
  const imported: string[] = [];
  for (const table of legacyJsonTables(dataDir)) {
    const text = readFileSync(join(dataDir, `${table}.json`), "utf8");
    if (text.trim() === "") continue;
    const rows = JSON.parse(text) as unknown[];
    if (rows.length === 0) continue;
    await store.update(table, () => ({ rows }));
    imported.push(table);
  }
  return imported;
}
