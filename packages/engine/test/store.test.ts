/**
 * Store contract tests (ADR-0007): the same behavioural suite runs over
 * every local backend, so swapping the default can never silently change
 * semantics. PostgresStore shares the contract but needs a server; its
 * suite runs when TRUSPLEX_TEST_DATABASE_URL is set (CI follow-up).
 */

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import type { StateStore } from "../src/store/state-store.js";
import { JsonStore } from "../src/store/json-store.js";
import { SqliteStore } from "../src/store/sqlite-store.js";
import { importLegacyJson, legacyJsonTables } from "../src/store/migrate.js";

const dirs: string[] = [];
const stores: StateStore[] = [];
afterAll(async () => {
  for (const store of stores) await store.close();
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

function dir(): string {
  const d = mkdtempSync(join(tmpdir(), "trusplex-store-"));
  dirs.push(d);
  return d;
}

const BACKENDS: Array<{ name: string; make: () => StateStore }> = [
  { name: "json", make: () => track(new JsonStore(dir())) },
  { name: "sqlite", make: () => track(new SqliteStore(join(dir(), "t.db"))) },
];

function track<T extends StateStore>(store: T): T {
  stores.push(store);
  return store;
}

interface Row {
  id: number;
  value?: string;
}

for (const backend of BACKENDS) {
  describe(`StateStore contract — ${backend.name}`, () => {
    it("reads a missing table as empty", () => {
      const store = backend.make();
      expect(store.read("nothing_here")).toEqual([]);
    });

    it("round-trips rows and returns update results", async () => {
      const store = backend.make();
      const result = await store.update<Row, number>("things", (rows) => ({
        rows: [...rows, { id: 1 }, { id: 2 }],
        result: 42,
      }));
      expect(result).toBe(42);
      expect(store.read<Row>("things")).toEqual([{ id: 1 }, { id: 2 }]);
    });

    it("serializes concurrent updates — no lost writes in-process", async () => {
      const store = backend.make();
      await Promise.all(
        Array.from({ length: 25 }, (_, i) =>
          store.update<Row>("counter", (rows) => ({ rows: [...rows, { id: i }] })),
        ),
      );
      expect(store.read<Row>("counter")).toHaveLength(25);
    });

    it("a throwing mutate leaves the table untouched", async () => {
      const store = backend.make();
      await store.update<Row>("t", () => ({ rows: [{ id: 1 }] }));
      await expect(
        store.update<Row>("t", () => {
          throw new Error("boom");
        }),
      ).rejects.toThrow("boom");
      expect(store.read<Row>("t")).toEqual([{ id: 1 }]);
      // ...and the lock chain is not poisoned:
      await store.update<Row>("t", (rows) => ({ rows: [...rows, { id: 2 }] }));
      expect(store.read<Row>("t")).toHaveLength(2);
    });

    it("rejects hostile table names", () => {
      const store = backend.make();
      expect(() => store.read("../escape")).toThrow(/Invalid table name/);
    });

    it("runExclusive serializes per key", async () => {
      const store = backend.make();
      const order: number[] = [];
      await Promise.all([
        store.runExclusive("k", async () => {
          await new Promise((resolve) => setTimeout(resolve, 20));
          order.push(1);
        }),
        store.runExclusive("k", async () => {
          order.push(2);
        }),
      ]);
      expect(order).toEqual([1, 2]);
    });
  });
}

describe("SQLite specifics", () => {
  it("persists across close/reopen", async () => {
    const d = dir();
    const file = join(d, "persist.db");
    {
      const store = new SqliteStore(file);
      await store.update<Row>("t", () => ({ rows: [{ id: 7, value: "kept" }] }));
      await store.close();
    }
    const reopened = track(new SqliteStore(file));
    expect(reopened.read<Row>("t")).toEqual([{ id: 7, value: "kept" }]);
    expect(reopened.isEmpty()).toBe(false);
  });
});

describe("legacy JSON migration (ADR-0007)", () => {
  it("imports file tables into an empty database and leaves files alone", async () => {
    const d = dir();
    writeFileSync(join(d, "users.json"), JSON.stringify([{ id: "u1" }]));
    writeFileSync(join(d, "audit_events.json"), JSON.stringify([{ id: "a1" }]));
    writeFileSync(join(d, "empty.json"), "[]");

    expect(legacyJsonTables(d).sort()).toEqual(["audit_events", "empty", "users"]);

    const store = track(new SqliteStore(join(d, "db.sqlite")));
    const imported = await importLegacyJson(store, d);
    expect(imported.sort()).toEqual(["audit_events", "users"]);
    expect(store.read("users")).toEqual([{ id: "u1" }]);
    expect(legacyJsonTables(d)).toContain("users"); // untouched on disk
  });
});
