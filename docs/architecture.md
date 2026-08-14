# Trusplex — Repository & Module Architecture Specification

**Status:** Draft v0.1 — precedent-setting pass
**Scope:** Monorepo layout, layering rules, package anatomy, connector instancing, and enforcement for the initial T1 slice (domain search + DNS + `edge_proxy`, plus T4 uptime).

---

## 1. Purpose

This document fixes the structural decisions that are expensive to reverse. It exists because two properties must hold from the first commit rather than be retrofitted:

1. **Extractability.** Any capability, together with the parts of each connector that implement it, must be liftable into a standalone published package by moving files — not by untangling imports.
2. **Multi-account.** A connector is code; the credentials it runs against are data. One operator may hold three Cloudflare accounts, and every layer of the system must treat that as the normal case rather than an edge case.

Everything below is downstream of those two.

---

## 2. Vocabulary

These terms are used precisely throughout the codebase. Deviation in identifiers is a review blocker.

| Term | Meaning | Lifetime |
|---|---|---|
| **Capability** | A shared contract for a class of action — `dns`, `domain_registration`, `object_storage`, `uptime`. Owns schemas, verb signatures, errors, and the conformance suite. | Compile-time |
| **Connector** | A package implementing one or more capabilities against a specific vendor's API. Stateless code. Identified by a stable slug (`cloudflare`, `porkbun`). | Compile-time |
| **Provider Account** | A persisted record binding a connector to one set of credentials, with a user-supplied label. *"Cloudflare — Acme Corp"* and *"Cloudflare — personal"* are two Provider Accounts of one Connector. | Persisted |
| **Connector Instance** | The runtime object produced by `connector.create(...)` for a given Provider Account. Holds the HTTP client, rate limiter, and token cache for that account. | Request / job scoped |
| **Binding** | An association of a project + capability → Provider Account, with an optional default flag. | Persisted |
| **Engine** | The layer owning state cache, drift, audit, credential decryption, linked-write resolution, and the job runner. | — |

The distinction between **Connector** and **Provider Account** is the load-bearing one. Almost every multi-account bug reduces to code that conflated them.

---

## 3. Layering

Five layers. Dependencies point downward only, with no exceptions.

```
                apps/              (web, worker, mcp)
                  │
                engine/            state · drift · audit · credentials · linked writes · jobs
                  │
                registry/          capability ↔ connector resolution, account binding
                  │
    ┌─────────────┴─────────────┐
connectors/*                services/*        (T4 in-house implementations)
    │                             │
capabilities/*  ───────────────────┘
    │
kernel/                            zero runtime dependencies
```

**The dependency rule.** A connector may import `kernel` and the capability packages it implements. It may import **nothing else in the workspace**. In particular a connector never imports `engine`, never touches the database, never reads a secret store, and never reads `process.env`.

This is the rule that preserves extraction. A single violation is usually invisible for months and then makes the extraction a rewrite. It is enforced mechanically (§10), not by discipline.

`services/*` — the T4 implementations we own — sit at the same layer as connectors and obey the same rule. `uptime` is structurally a connector whose vendor happens to be us. This is the claim the build order is designed to validate: the registry cannot tell the difference.

---

## 4. Repository layout

```
trusplex/
├── apps/
│   ├── web/                      # Next.js dashboard
│   ├── worker/                   # plain Node — checks, reconciliation, webhook intake
│   └── mcp/                      # agent surface
├── packages/
│   ├── kernel/
│   ├── capabilities/
│   │   ├── dns/
│   │   ├── domain-registration/
│   │   └── edge-proxy/
│   ├── connectors/
│   │   ├── cloudflare/
│   │   └── porkbun/
│   ├── services/
│   │   └── uptime/
│   ├── registry/
│   ├── engine/
│   └── ui/
├── tooling/
│   ├── tsconfig/
│   ├── eslint-config/
│   └── vitest-config/
├── pnpm-workspace.yaml
└── turbo.json
```

**Toolchain:** pnpm workspaces, Turborepo, TypeScript project references, Vitest, Changesets (from the first published package onward). Nx is more machinery than this repo needs at this size.

**Package naming:** `@trusplex/kernel`, `@trusplex/capability-dns`, `@trusplex/connector-cloudflare`, `@trusplex/service-uptime`. The directory nesting is for humans; the package name is what survives extraction unchanged.

**Module format:** ESM only. `"type": "module"`, `exports` maps with explicit subpaths, no deep imports into `src/` from outside a package. Every package sets `"sideEffects": false` unless it genuinely has them.

---

## 5. `kernel`

Zero runtime dependencies. If something needs an HTTP client, a database, or a secret store, it does not belong here.

Contents:

- The three-layer object envelope — `Core`, `Extensions`, `Raw`.
- `PortabilityAnnotation` — `standard | common | proprietary`.
- The error taxonomy — `AuthError`, `NotFoundError`, `ConflictError`, `RateLimitError`, `UnsupportedError`, `ProviderError`, `ValidationError`. Connectors map vendor errors into this set; nothing above the connector layer parses vendor error strings.
- `CapabilityDeclaration` — the supports/limits shape.
- `Credentials` — an **interface**, never an implementation.
- `ResourceUrn` construction and parsing (§7.3).

The envelope, as a type sketch:

```ts
export interface Resource<TCore, TExt = Record<string, unknown>> {
  urn: ResourceUrn;
  core: TCore;                       // typed, portable, guaranteed
  ext: TExt;                         // namespaced ext.<connector>.*, declared by JSON Schema
  raw: unknown;                      // untouched provider response, read-only, always present
  meta: {
    accountId: AccountId;            // which Provider Account this came from
    connectorId: ConnectorId;
    fetchedAt: string;
  };
}
```

`raw` being always present is not a convenience — it is the specific architectural answer to the lowest-common-denominator failure that killed libcloud and jclouds. It is never optional, never stripped in production, never omitted "to save space."

---

## 6. Capability packages

```
packages/capabilities/dns/
├── src/
│   ├── schema.ts          # zod — the Core DnsRecord
│   ├── operations.ts      # verb signatures the connector must satisfy
│   ├── declaration.ts     # supports: [wildcard, caa, alias]; limits
│   ├── errors.ts          # capability-specific error refinements
│   └── index.ts
├── testing/
│   └── conformance.ts     # the suite every implementation must pass
└── package.json           # exports: "." and "./testing"
```

**The conformance suite ships from the capability package.** This is the highest-leverage convention in this document. It means:

- A connector either satisfies the contract or it does not, and CI says which.
- It is the standing answer to maintenance asymmetry — the risk that killed the predecessors. Provider API drift surfaces as a failing named test rather than a silent behavioural change.
- An extracted capability package arrives carrying its own proof of correctness, rather than needing test infrastructure rebuilt around it downstream.

Capability packages depend on `kernel` and `zod`. Nothing else.

**Versioning.** A capability's Core schema is a public contract from the moment a second connector implements it. Additive changes are minor; any change to an existing Core field is major and requires a coordinated connector bump. Extensions are versioned by the connector that declares them, independently.

---

## 7. Connector packages

### 7.1 Anatomy

```
packages/connectors/cloudflare/
├── src/
│   ├── core/
│   │   ├── client.ts       # HTTP, retries, pagination
│   │   ├── auth.ts
│   │   ├── errors.ts       # vendor → kernel error mapping
│   │   ├── ratelimit.ts
│   │   └── identify.ts     # account fingerprinting (§8.4)
│   ├── dns/
│   │   ├── index.ts        # implements DnsCapability
│   │   ├── mapping.ts      # provider shape ↔ Core
│   │   └── extensions.ts   # ext.cloudflare.* JSON Schema + portability annotations
│   ├── edge-proxy/
│   ├── manifest.ts         # capabilities implemented; linked writes declared
│   └── index.ts            # the factory
└── test/
    ├── conformance.test.ts
    ├── multi-instance.test.ts
    └── fixtures/
```

### 7.2 Intra-connector isolation

Two rules, both lint-enforced:

1. `src/<capability>/**` may import `src/core/**` and its own capability package. It may **not** import a sibling capability directory.
2. Cross-capability coupling is expressed **only** as a declared linked write in `manifest.ts`, resolved by the engine.

Rule 2 is not a workaround. Cloudflare's `proxied` flag is a CDN toggle fused into a DNS record; modelling it as `edge_proxy` with a declared linkage is the intended design, and this rule makes the general mechanism the path of least resistance on connector one — before there is a special case to regret.

Under these rules, extraction is mechanical: `src/core/` becomes `@trusplex/cloudflare-core`, each capability directory becomes its own package depending on it, and no import statement changes meaning.

### 7.3 Resource addressing

Resource identifiers are unique **within a Provider Account only**. Two Cloudflare accounts can both hold a zone for `example.com`; DigitalOcean and Cloudflare can both hold record IDs that collide numerically. Every resource is therefore addressed by URN:

```
trusplex:{accountId}:{capability}:{resourceType}:{providerResourceId}

trusplex:acct_01J9F3K2Q:dns:record:9f21c0b4e7
```

`accountId` is our opaque ULID, not the vendor's account identifier — vendor identifiers are not guaranteed stable or unique across vendors, and some connectors have none. A bare provider resource ID must never cross a package boundary above the connector layer.

---

## 8. Multi-account: Provider Accounts and Connector Instances

The requirement is that one operator may hold several accounts with the same vendor — a consultant with a personal Cloudflare account and one per client, an agency inheriting a client's existing account. This has limited bearing on folder layout and heavy bearing on how connectors are constructed and addressed.

### 8.1 Connectors are factories, not modules

A connector's default export is a **pure factory**. It is called once per Provider Account, per process, and everything mutable lives on the returned instance.

```ts
export interface Connector {
  readonly id: ConnectorId;              // 'cloudflare'
  readonly manifest: ConnectorManifest;  // static: capabilities, linked writes, ext schemas
  create(ctx: InstanceContext): ConnectorInstance;
}

export interface InstanceContext {
  accountId: AccountId;
  credentials: Credentials;              // decrypted by engine, never persisted by connector
  config?: Record<string, unknown>;      // non-secret per-account settings
  signal?: AbortSignal;
  clock: Clock;                          // injected — never Date.now() in connector code
  logger: Logger;
}
```

Forbidden in connector packages, and lint-enforced:

- Module-level mutable state of any kind — no shared client, no memo map, no token cache at module scope.
- Reading `process.env`.
- Singleton exports. `export const cloudflare = new CloudflareClient()` is the specific bug this section exists to prevent.

A `multi-instance.test.ts` in every connector constructs two instances with different credentials, exercises both, and asserts no cross-talk. This catches accidental module state that a single-instance conformance run cannot.

### 8.2 The Provider Account record

```ts
interface ProviderAccount {
  id: AccountId;
  connectorId: ConnectorId;
  label: string;                    // user-supplied: "Cloudflare — Acme Corp"
  credentialRef: CredentialRef;     // envelope-encrypted, one data key per account
  config: Record<string, unknown>;
  fingerprint: string | null;       // vendor-side identity (§8.4)
  enabledCapabilities: Capability[];// the per-account toggle
  scopeMetadata: ScopeMetadata;     // observed token scopes, for pre-emptive UI graying
  status: 'active' | 'degraded' | 'auth_failed' | 'disabled';
}
```

`enabledCapabilities` is per-account rather than per-connector because a token scoped only to DNS on one account and to DNS + R2 on another is the common case, not an unusual one.

### 8.3 Capability declarations are per-account

Declarations describe what *this account* can do, not what the vendor can do. Plan tier changes limits; token scope changes supported verbs. So:

```ts
instance.declare(capability: Capability): Promise<CapabilityDeclaration>
```

...is an instance method, resolved at bind time, cached with a TTL, and re-resolved on credential rotation or on any `UnsupportedError`. The UI grays out what will fail per account, and two accounts of the same connector may legitimately gray out differently.

### 8.4 Fingerprinting

Every connector implements `identify()`, returning a stable vendor-side account identifier where one exists (Cloudflare account ID, AWS account number) and `null` where it does not.

Three uses:

1. **Duplicate detection.** Warn — do not block — when adding an account whose fingerprint matches an existing one. The agency-and-client-both-added-it case is legitimate.
2. **Credential-swap detection.** If a rotated credential yields a different fingerprint, the account now points somewhere else. Halt writes and require explicit confirmation; silently continuing here corrupts the state cache and the audit trail simultaneously.
3. **Rate-limit bucketing.** See below.

### 8.5 Rate limiting is keyed by fingerprint

Vendor rate limits apply to the vendor's account, not to our record of it. Two Provider Accounts sharing a fingerprint share one limit budget upstream and must share one limiter locally. Keying the limiter on `accountId` will appear correct until the duplicate-account case occurs in production, at which point both accounts get throttled unpredictably.

The limiter therefore lives in the engine's instance pool, keyed `${connectorId}:${fingerprint ?? accountId}`, and is injected into the instance rather than created by it.

### 8.6 Binding and resolution

```ts
interface CapabilityBinding {
  projectId: ProjectId;
  capability: Capability;
  accountId: AccountId;
  isDefault: boolean;
}
```

A project may bind several accounts to one capability — two Cloudflare accounts holding different zones is normal. Resolution order for an operation:

1. **Explicit** `accountId` on the request. Always wins.
2. **Ownership** — the resource URN names its account, so any operation on an existing resource is unambiguous by construction.
3. **Project default** for that capability, for creates only.
4. **Ambiguity → hard error.**

Step 4 is the important one. When an operation is addressed by a natural key rather than a URN — "update the A record for `example.com`" — and that key resolves in more than one bound account, the engine **must** raise `AmbiguousTargetError` listing every candidate account. It must never pick one, and must never prefer the default. This matters most for the agent surface, where a plausible-looking guess produces a write to the wrong client's zone with a full audit trail attesting that it was intentional.

### 8.7 Linked writes are account-local

A declared linked write resolves within the originating account only. `edge_proxy` on account A cannot mutate a DNS record held by account B, even if both are bound to the same project and the hostname matches. The engine rejects any linked-write resolution that would cross an account boundary, as a structural invariant rather than a runtime check that could be relaxed later.

### 8.8 Downstream consequences

- **State cache** is keyed by URN, so account scoping is automatic. Drift detection is per-account; a zone existing in one account and not another is not drift.
- **Audit records** carry `actor`, `accountId`, `connectorId`, `capability`, resource URN, the diff, and any linked writes applied. `connectorId` alone is insufficient to reconstruct what happened.
- **Portability ledger** targets an *account*, not a vendor. "Migrate from Cloudflare account A to Cloudflare account B" is the degenerate case where every extension carries over, and it is a useful first test of the ledger precisely because the expected answer is known.
- **Credentials** use one data key per Provider Account, so revoking or rotating one account touches nothing else.

---

## 9. Apps

### 9.1 `apps/web` — Next.js

Next.js is the right choice for the dashboard, chiefly for server components on the read-heavy views. It must remain genuinely thin: route handlers and server actions call into `engine` and do nothing else. No business logic, no direct connector construction, no database access outside `engine`.

Two reasons this is non-negotiable. The worker and the MCP app need identical logic and cannot import from a Next app. And request-scoped runtimes are the wrong home for long-lived instance pools and rate limiters.

### 9.2 `apps/worker` — plain Node

Exists from the first commit, even running a single check. It owns the uptime scheduler, reconciliation passes, and webhook intake. Uptime checks are long-running interval jobs that have no business inside a serverless request lifecycle — and per the capability map, one never monitors a host from that host.

### 9.3 `apps/mcp` — agent surface

Stubbed early, because it shapes the engine's public API. If `engine` is only ever consumed by a React server component, its interface will drift toward what is convenient to render rather than what is legible to a model. A stub that exposes capability declarations and the ambiguity errors of §8.6 keeps that honest.

---

## 10. Enforcement

Structure that is documented but not enforced decays on connector two. All of the following run in CI and block merge.

| Rule | Mechanism |
|---|---|
| Layer dependency direction | `dependency-cruiser` config in repo root |
| Connectors importing only `kernel` + own capabilities | `dependency-cruiser` |
| No sibling-capability imports inside a connector | `dependency-cruiser` path rule |
| No module-level state in connectors | ESLint custom rule + review |
| No `process.env` in `packages/**` | `eslint no-restricted-properties` |
| No `Date.now()` / `new Date()` in connectors | `eslint no-restricted-syntax` — clock is injected |
| Conformance suite passes per connector per capability | Vitest, recorded fixtures |
| Multi-instance isolation | Vitest, per connector |
| Every declared extension has a JSON Schema and a portability annotation | Manifest validation test |

Conformance runs against recorded cassettes in PR CI and against live credentials nightly. The nightly is how provider drift is detected before a user does.

---

## 11. Extraction procedure

Recorded here so the guarantee is concrete rather than aspirational. To extract capability `X`:

1. `packages/capabilities/X/` → its own repo. It depends only on `kernel` and `zod`, both publishable.
2. For each connector implementing `X`: `src/core/` → `@trusplex/<connector>-core`; `src/X/` → `@trusplex/<connector>-X` depending on that core package and on `@trusplex/capability-X`.
3. `manifest.ts` splits along capability lines; linked writes referencing capabilities outside the extracted set are dropped from the extracted manifest.
4. No import statement is rewritten except package-name prefixes.

If any step requires editing logic rather than moving files, a layering rule was violated upstream and the fix belongs there rather than in the extraction.

---

## 12. First slice

Per the build order, and chosen to force honesty rather than to demo well.

1. **`dns` with two connectors from day one** — Cloudflare and Porkbun — including the write path and audit log. A single-connector T1 abstraction is a lie that stays undiscovered for six months.
2. **The extension mechanism and `edge_proxy` in the same pass.** `proxied` is the forcing function for the general linked-write case.
3. **`service-uptime` (T4) alongside.** A few hundred lines, useful with zero connectors attached, and it exercises the job runner and alerting paths everything else will need.
4. **`domain_registration`** — a deliberate pairing with step 1. Cloudflare and Porkbun both implement `dns` *and* `domain_registration`, while Route53 splits them across separate APIs, so the first slice exercises a multi-capability connector, an independently swappable capability, and RDAP-versus-registrar-API divergence while all of it is still cheap to change.

**Multi-account is in scope for the first slice, not deferred.** Two Cloudflare Provider Accounts, both bound to one project, both holding a zone for the same domain, is the acceptance test for §8. It is far cheaper to satisfy now than to retrofit through a state cache and an audit schema later.

Steps 1 and 3 together validate the load-bearing architectural claim: a T1 connector and a T4 owned service sit behind the same capability registry, so the dashboard cannot tell whether `dns` resolves to Cloudflare or `uptime` resolves to our own checker.

---

## 13. Deliberately deferred

- **`packages/db` as a separate package.** Migrations stay inside `engine` until the worker's needs actually force the split. Splitting early buys nothing and costs a boundary to maintain.
- **`packages/ui` beyond shared primitives.** The `ext.*` JSON Schema renderer belongs here from the start; everything else can live in `apps/web` until a second consumer exists.
- **Changesets and publishing.** Configured at the first extraction, not before.
- **Cross-account operations of any kind.** Not deferred so much as forbidden by §8.7 pending a concrete use case that justifies the safety cost.

---

## 14. Open decisions

- **License**, per the pitch appendix — FSL with delayed open-source publication versus permissive. Must be decided before the first public commit, since a late change is worse received than an early constraint.
- **Validation library.** Zod is assumed throughout; if the JSON Schema round-trip for declared extensions proves awkward, this is the one substitution in this document that is cheap to make early and expensive later.
- **Second DNS connector.** Porkbun is assumed above for the registrar pairing. DigitalOcean is the alternative if a simpler API is preferred for the first honest-abstraction test, at the cost of losing the `domain_registration` overlap.
