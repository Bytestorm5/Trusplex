# Contributing

The architecture spec (`docs/architecture.md`) is normative; ADRs (`docs/adr/`) record what this slice decided. This file is the short operational version.

## Before you push

```sh
pnpm verify   # build + typecheck + tests + eslint + dependency-cruiser
```

CI runs the same set and blocks merge. If `depcruise` is the thing failing, do not "fix" the rule — the rule is the architecture.

## Review blockers (non-negotiable)

- **Vocabulary drift** (spec §2). Capability / Connector / Provider Account / Connector Instance / Binding are precise terms; identifiers must use them precisely. Capability ids are lowercase snake_case.
- **Layer violations.** A connector or in-house service imports the kernel and its own capability packages — nothing else in the workspace. Nothing above the connector layer parses vendor error strings or sees a bare provider resource id.
- **Module state in connectors.** Everything mutable lives on the instance `create(ctx)` returns. No `process.env`, no ambient clock, no singleton clients.
- **Guessing at ambiguity.** Natural-key operations that resolve in more than one bound account raise `AmbiguousTargetError` with every candidate — never a silent pick, never the default.
- **Stripped envelopes.** `raw` is always present; extensions are declared (`ext.<connector>.*` + JSON Schema + portability annotation) or rejected.
- **Ungated writes.** Every mutating engine entry point authorizes through Alfiz and writes an audit event with actor, account, connector, capability, URN, and diff.

## Adding a capability

1. `packages/capabilities/<name>/` — schema.ts (zod Core), operations.ts (verb signatures), declaration.ts (feature names), errors.ts (refinements), `src/testing/conformance.ts` (the suite implementations must pass). Depends on kernel + zod, nothing else.
2. Core is a public contract from the second implementation onward: additive = minor, changing an existing field = major + coordinated connector bump.

## Adding a connector

See the checklist in `CLAUDE.md`. The extraction test (spec §11) is the acid test: if lifting your connector out would require editing logic rather than moving files, fix the layering, not the extraction.

## UI

Use the design system (`.claude/skills/trusplex-design/`, production port in `packages/ui`). Dark default + first-class light theme, flat colors, no gradients, no emoji, headlines end with periods, machine strings in mono. Contrast rule: never re-declare a `--text-*` color-alias name as a font shorthand (ADR-0005 has the war story).

## Commits & PRs

Small, reviewable, one concern per PR. State what breaks if the change is wrong. Honesty is a feature — flag risks in the PR body plainly.
