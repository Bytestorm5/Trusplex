# CLAUDE.md — working in the Trusplex repo

## What this is

A pnpm + Turborepo monorepo for Trusplex, a provider-agnostic control plane for web operations. The canonical architecture is `docs/architecture.md` (the repo spec); decisions taken while building this slice are in `docs/adr/`. Read those before structural changes — most "why is it like this?" questions are answered there.

## Commands

```sh
pnpm install
pnpm build              # turbo build (packages then apps)
pnpm test               # vitest per package
pnpm typecheck
pnpm lint               # eslint from the repo root (layer rules apply by path)
pnpm depcruise          # layering enforcement — must stay green
pnpm verify             # all of the above
pnpm --filter @trusplex/web dev      # dashboard on :3000 (admin/admin on first run) — the only required process
pnpm --filter @trusplex/worker dev   # OPTIONAL local cron-equivalent; hosted deployments cron GET /api/heartbeat instead (ADR-0008)
pnpm --filter @trusplex/mcp dev      # MCP agent surface (stdio)
```

## Load-bearing rules (CI-enforced, review blockers)

- **Layering points down only**: `apps → engine → registry → connectors|services → capabilities → kernel`. A connector/service imports `@trusplex/kernel` and its own capability packages, nothing else in the workspace — never engine, never a database, never `process.env` (config arrives via `InstanceContext`).
- **Connectors are pure factories** (`create(ctx)`), one instance per Provider Account. No module-level mutable state, no `Date.now()`/`new Date()` (use `ctx.clock`), no `Math.random()`. Everything vendor-specific about errors dies in the connector's `core/errors.ts`.
- **If it needs an API key, it is a Connection — and the reverse** (ADR-0009): never fake a keyed data source in-house (add a capability package and let a connector implement it), and never surface a keyless in-house service as a Connection (`credentialKinds: ["none"]` **alone** → engine infrastructure, auto-instantiated at boot, invisible in the Connections UI; `none` *alongside* other kinds means the credential is optional, as for a public Git remote). Identity providers obey the rule too — a client id and secret is a credential, so SSO providers are Connections, not a settings table (ADR-0010). Catalog cards, setup instructions, config fields, credential wording, and pre-scoped credential deep links are all `ConnectorManifest` fields (`catalog`, `credentialSetup`, `configFields`, `credentialLabels`) — **the app never special-cases a connector id**.
- **Vocabulary is exact** (spec §2): *Capability* (contract), *Connector* (code), *Provider Account* (credentials as data), *Connector Instance* (runtime object), *Binding* (project+capability→account). Capability ids are lowercase snake_case (`dns`, `domain_registration`). Conflating Connector and Provider Account is the classic multi-account bug.
- **Anything derived from a connection names it.** Provider Accounts carry an operator-visible `slug` (`GitHub1`), and a project imported from a repository is keyed `GitHub1/Bytestorm5/Trusplex` — a bare repository path collides across connections exactly like a bare provider id collides across accounts.
- **Resources are URNs** above the connector layer: `trusplex:{accountId}:{capability}:{resourceType}:{providerResourceId}`. Bare provider ids never cross that boundary.
- **Ambiguity is a hard error**: natural-key operations resolving in >1 bound account throw `AmbiguousTargetError` with every candidate. Never pick one, never prefer the default (spec §8.6).
- **Conformance suites ship from capability packages** (`@trusplex/capability-*/testing`) and every implementation runs them against recorded fixtures.
- **Feature writes authorize inside the engine** (dns, wizards, search, monitoring, and deployments take an `AuthContext` and check Alfiz before acting; `engine/src/auth/alfiz.ts` holds the catalog) and write audit events carrying actor + accountId + connectorId + capability + URN + diff. Account/binding/user management is gated at the app boundary (`eng.auth.require(...)` in every server action) in this slice — if you add a new surface that mutates those, gate it there too.

## UI work

Use the **`trusplex-design` skill** (`.claude/skills/trusplex-design/`) for anything visual — tokens, components, voice, theming rules. Production components live in `packages/ui` (same class names, typed, one stylesheet). Dark is the default theme; light is first-class. Never gradients, never emoji, headlines end with periods.

Known fixed bug (do not reintroduce): `--text-body`/`--text-code` are **color** aliases (colors.css); the font shorthands are `--font-body`/`--font-code` (typography.css). Re-declaring a `--text-*` name as a font shorthand silently turns text black in dark mode (see the design system readme).

## Adding a connector (the short version)

1. `packages/connectors/<slug>/` with `src/core/` (client, auth, errors, identify) and one `src/<capability>/` dir per capability; capability dirs never import each other (declared linked writes in `manifest.ts` instead).
2. Implement the capability package's operations interface; map vendor errors into the kernel taxonomy; declare extensions (`ext.<slug>.*`) with JSON Schema + portability annotation.
3. Run the capability's conformance suite from recorded fixtures, add a `multi-instance.test.ts` (two accounts, zero cross-talk), and a manifest validation test.
4. Register it in `engine.ts`'s default connector list. `pnpm depcruise` must stay green — if extraction (spec §11) would require editing logic rather than moving files, a layering rule was violated.

## Gotchas

- Every category with many named vendors also ships a **Custom** connector bound to none of them (`git-remote`, the `oidc` preset). A catalog without one asserts that the only vendors that exist are the ones we drew a card for.
- The engine's store is SQLite at `data/trusplex.db` by default; `TRUSPLEX_DATABASE_URL=postgres://…` switches to a remote database (ADR-0007). Everything speaks the `StateStore` seam (`engine/src/store/state-store.ts`) — never bypass it. Delete `data/` to reset a dev environment; `admin`/`admin` is reseeded.
- `packages/ui` ships TypeScript source; Next transpiles it (`transpilePackages`). It has no build step.
- Shared tsconfigs use `${configDir}` for `rootDir`/`outDir` — don't hardcode paths in package tsconfigs.
- Apps read the environment; packages never do (eslint blocks `process.env` under `packages/**`).
