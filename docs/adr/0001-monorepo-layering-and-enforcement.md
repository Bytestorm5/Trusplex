# ADR-0001 — Monorepo layering and mechanical enforcement

**Status:** accepted · **Date:** 2026-08-14

## Context

The repo spec (`docs/architecture.md`) fixes two properties that must hold from the first commit: extractability (any capability + the connector slices implementing it must lift out by moving files) and multi-account as the normal case. Both die by a thousand convenience imports unless enforced mechanically.

## Decision

- pnpm workspaces + Turborepo; TypeScript 5.9, strict, ESM-only (`NodeNext`), `exports` maps with explicit subpaths.
- Five layers with downward-only dependencies: `apps → engine → registry → connectors|services → capabilities → kernel`.
- Enforcement in CI, blocking merge:
  - `dependency-cruiser` (`.dependency-cruiser.cjs`): layer direction, connectors/services import only kernel + capabilities, no sibling-capability imports inside a connector, no cycles.
  - ESLint overlays by path (`tooling/eslint-config`): no `process.env` under `packages/**`; no top-level `let`/`var`, no `Date.now()`/zero-arg `new Date()`/`Math.random()` in connectors and services.
  - Conformance suites shipped from capability packages, run per connector from recorded fixtures; `multi-instance.test.ts` per connector; manifest validation (every extension carries JSON Schema + portability annotation).
- Shared tsconfigs live in `tooling/tsconfig` and use `${configDir}` so `rootDir`/`outDir` resolve per consuming package.
- Linting runs once from the repo root so the path-based overlays cannot be skipped by a package simply not opting in.

## Consequences

Adding a connector is boilerplate-heavy by design — the boilerplate *is* the contract. Deviations fail CI rather than surfacing six months later during an extraction.

One deliberate deviation from the spec's anatomy sketch: `core/ratelimit.ts` does not exist in the Cloudflare connector. Spec §8.5 supersedes §7.1 — the limiter is engine-owned (fingerprint-keyed) and injected via `InstanceContext.rateLimiter`; the connector's HTTP client cooperates (acquires slots, reports `Retry-After`) but never constructs one.
