# ADR-0002 — Alfiz for authorization

**Status:** accepted · **Date:** 2026-08-14

## Context

We need permissions control that (a) keeps the permission vocabulary in code next to what it gates, (b) gives us multi-user management for free once login exists, and (c) does not chain us to an external service for the standalone case.

## Decision

Use [Alfiz](https://www.alfiz.dev) (`@alfiz/core` + `@alfiz/application`) in its **standalone** topology: this application is the org root, storage sits on our own store.

- The catalog is defined in `packages/engine/src/auth/alfiz.ts`: namespace `trusplex`, permissions like `trusplex.dns.write`, `trusplex.dns.delete` (destructive), `trusplex.domains.register`, `trusplex.users.manage`; scope types `trusplex.org` (root) → `trusplex.project`, with a parent-pointer ancestry resolver so project-scoped checks walk up to org-root grants.
- Storage is a custom `StorageDriver` (`alfiz-driver.ts`) over the engine's JSON store, declared `durable: true`. `memoryDriver()` was rejected because a vanished store comes back *more* permissive: the negative layer (deactivations, revokes) exists only in storage.
- Roles are seeded by well-known id (`role_admin`, `role_operator`, `role_viewer`) so UI and future migrations agree on identity. The seeded admin holds `role_admin` at `trusplex.org:root`; the worker and MCP run as service principals holding `role_operator`.
- The engine implements one `Authorizer` interface backed by `alfiz.can()`, and **every mutating engine entry point checks it** — web, worker, and MCP get identical enforcement because none of them can reach a write without going through the engine.

## Consequences

- Adding a permission = one line in the catalog + a `require` at the gate; Alfiz's typed keys make an ungated or misspelled permission a compile-time error.
- Role composition, grants with provenance, access requests, and audit of grant changes come from Alfiz rather than being reinvented.
- `alfiz-verify` (build-time gate coverage checking) is not wired into CI yet — worth adopting when the web surface grows; noted as follow-up rather than blocking this slice.
