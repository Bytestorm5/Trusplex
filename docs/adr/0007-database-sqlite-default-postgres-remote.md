# ADR-0007 — Database: SQLite by default, Postgres for remote

**Status:** accepted · **Date:** 2026-08-14 · **Supersedes:** ADR-0004's JSON-files default

## Context

ADR-0004 shipped the first slice on JSON file tables behind a narrow store interface and named its exit path: swap the store, touch nothing above it. The direction is now explicit — build for either a **local SQLite** database or a **remote database**.

## Decision

The seam is `StateStore` (`packages/engine/src/store/state-store.ts`): document tables with `read` / transactional `update` / `runExclusive` / `close`. Three implementations:

- **`SqliteStore` — the default.** One file (`<dataDir>/trusplex.db`) via `node:sqlite` (built-in, no native build step; still flagged experimental by Node — the tiny surface we use has been stable since 22.5). WAL mode, `BEGIN IMMEDIATE` per update with a busy timeout, so a co-located web app and worker write safely **across processes** — closing the JSON store's documented last-write-wins gap.
- **`PostgresStore` — the remote option** (`pg`). Every update is fully transactional against the database (`SELECT … FOR UPDATE` → mutate → `UPDATE`), so any number of nodes write safely. Plain reads serve an in-process snapshot refreshed lazily (3s TTL) to preserve the synchronous `read` seam; cross-node read staleness is bounded and writes never consult the snapshot. `runExclusive` maps to `pg_advisory_lock`.
- **`JsonStore` — retained** for tests and as a zero-dependency fallback.

Selection is app-side via `TRUSPLEX_DATABASE_URL` (apps read the environment; the engine takes options): empty/`sqlite` → default file; a path or `sqlite://path` → that file; `postgres://…` → Postgres; `json` → files. `engine.close()` releases the backend; the worker calls it on shutdown.

**Migration:** on first boot against an empty database, legacy `*.json` tables in the data dir are imported automatically and left untouched on disk. The Alfiz `StorageDriver` (ADR-0002) sits on `StateStore` and moved with zero changes — which was the point of the seam.

## Consequences

- The store contract is now executable: `packages/engine/test/store.test.ts` runs one behavioural suite over every local backend, so swapping defaults can never silently change semantics. The Postgres suite runs when `TRUSPLEX_TEST_DATABASE_URL` provides a server (CI follow-up).
- Tables are still whole-document reads/writes — right for this data volume, and per-row schemas can land inside `SqliteStore`/`PostgresStore` later without touching feature code.
- The engine gains a `pg` runtime dependency; `apps/web` marks the engine `serverExternalPackages` so bundlers leave `node:sqlite`/`pg` alone.
