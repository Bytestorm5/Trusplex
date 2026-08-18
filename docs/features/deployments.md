# Deployments

The deployments page answers, for every workload the project's connections hold: **what is serving, what could serve instead, and what would happen if you pointed traffic somewhere else** — with the dangerous part of that answer shown *before* the write, not discovered at rollback time. Capability: `service_deployment` (spec: `docs/specs/service-deployment.md`, decisions: ADR-0013).

## One capability, declared axes

Serverless platforms, container runtimes, and edge-function hosts are one capability that varies on declared axes — `release_model` (pointer / weighted / in_place), `deploy_granularity`, `runtime_contract` (http_server / handler), `scale`, `regions`, `source_inputs`, `env_value_kinds`, `kinds_supported`. The workload page renders each account's declared profile as chips, and anything undeclared shows as unknown rather than a guessed default. `runtime_contract` gates field applicability: a handler workload has no port, so health fields are null and the schema refuses an envelope that pretends otherwise.

## Releases and the pre-apply plan

A release is the addressable unit traffic can be pointed at — a Workers version, eventually a Cloud Run revision or a Vercel deployment. The releases table shows the live traffic split (Cloudflare's weighted deployments read back as percentages; 0% is a known fact, null means the provider does not say).

**Every traffic move is planned first.** `planRelease` returns the pre-apply diff:

- **blockers** — apply will refuse (`RollbackBlockedError`). Cloudflare has two: a deployed version that changed Durable Object class lifecycle is a *permanent* rollback boundary, and a target version whose KV/D1 referents were deleted cannot serve — both caught before the write, the second by a binding-stability pre-check.
- **irreversible + reasons** — the write is legitimate but has no inverse (deploying a version that itself changes DO lifecycle). The confirm dialog shows it as a warning, the apply button turns danger, and the audit note records `IRREVERSIBLE: …`.
- **side effects** — persistent effects on future deploys (a split replaced by a single version at 100%).

The engine recomputes the plan inside `applyRelease`, so a stale dialog cannot decide a write. Applied moves audit the before/after traffic table.

## Environment variables

Values are a discriminated union, never strings: `literal` (shown), `write_only` (settable-never-readable — shown as a marker, never fabricated), `provider_ref` (the provider's own reference syntax, preserved verbatim and **represented, never resolved**). Writes are plaintext-only in v1 and obey the spec's §6.1 rules: a write that touches one key preserves every other key byte-for-byte, and a key whose value cannot be read back is refused — set those in the provider dashboard. Where a provider needs a separate deploy before changed vars serve, the result is a **drift state**, surfaced as a warning banner and in the audit note — not a completed write.

## Attachments

Cross-capability references (KV namespaces, D1 databases, Durable Objects, service bindings, queues — and Cloudflare Containers, which ship inside a Worker deploy and are an attachment, not a peer workload) ride as the ext-namespaced `ext.<connector>.attachments` list, each entry carrying the verbatim provider binding. The list stays out of Core until a second provider populates it; the dashboard renders any connector's attachments key generically.

## What this slice does not do

Trusplex does not build or upload artifacts — `deploy.create` is undeclared everywhere; deploys keep shipping from Wrangler/CI and Trusplex reads, promotes, rolls back, and edits vars. Reference→edge annotation (the dependency graph), reference authoring on write, and `application`-granularity providers are sequenced v2/v3 in the spec.

## Permissions, audit, MCP

`trusplex.deployments.read` (Viewer and up) gates the pages and plans; `.write` (Operator and up) gates env edits; `.release` (Operator and up, destructive) gates traffic moves. Everything mutating audits with actor, account, capability, URN, and diff. The MCP surface mirrors the dashboard: `list_workloads`, `get_workload`, `plan_release` (always plan before apply — the tool description says so), `apply_release`, `set_env_var`.
