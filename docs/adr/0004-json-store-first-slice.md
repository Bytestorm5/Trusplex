# ADR-0004 — First-slice storage: JSON tables, `packages/db` deferred

**Status:** superseded by [ADR-0007](0007-database-sqlite-default-postgres-remote.md) (SQLite default, Postgres remote; the JSON store remains as a fallback and its interface discipline carried over unchanged) · **Date:** 2026-08-14

## Context

Spec §13 defers `packages/db` until the worker's needs force the split. The first slice still needs durable state: provider accounts, envelope-encrypted credentials, bindings, users, sessions, OIDC providers, Alfiz grants/roles/revokes, the audit log, and DNS change tracking.

## Decision

`JsonStore` (`packages/engine/src/store/json-store.ts`): one JSON file per table under the data dir, atomic write-to-temp + rename, serialized read-modify-write per table, and an advisory `runExclusive` used by the Alfiz driver. Credentials are envelope-encrypted (AES-256-GCM, one data key per Provider Account wrapped by the master key) so revoking one account touches nothing else (spec §8.8).

## Known limits (accepted for this slice)

- Two **processes** writing the same table can lose a write (web + worker share the dir; reads always re-hit disk so co-located processes see each other's writes, but concurrent same-table writes are last-write-wins). The worker only writes `dns_changes`; the web app writes everything else — collisions are unlikely but possible.
- No indexes, no history beyond the audit log, whole-table rewrites.

## Exit path

Everything above the store speaks its narrow table interface, and Alfiz sits behind the `StorageDriver` seam — swapping in SQLite/Postgres (or `@alfiz/prisma`) touches `json-store.ts` + `alfiz-driver.ts` and nothing else. That interface discipline, not the JSON files, is the decision this ADR records.
