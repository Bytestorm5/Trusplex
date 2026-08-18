# ADR-0013 — service_deployment: one capability for serverless, containers, and edge functions

**Status:** accepted · **Date:** 2026-08-18

Implements the `service_deployment` capability spec (v0.2, `docs/specs/service-deployment.md`).
The spec carries the full argument; this ADR records what this slice
actually built and the encoding decisions the spec left to the
implementation.

## One capability, seven declarations

Serverless deploys, container deploys, and edge-function deploys are the
same capability: they differ on declared axes, not in kind. A Cloudflare
Worker and a Cloud Run service both have immutable releases, a traffic
answer, env vars, and domains — what varies is `release_model`,
`deploy_granularity`, `runtime_contract`, `scale`, `regions`,
`source_inputs`, and `env_value_kinds`. Each declaration is a UI gray-out
and a write-time validation, never a branch in the write path.

**Encoding.** The kernel's `CapabilityDeclaration` is `supports: string[]`
plus `limits: Record<string, number | string | boolean>`, and the seven
declarations fit it without kernel changes: verb availability and the
list-valued axes are `supports` entries (`kind.web`,
`source_input.worker_bundle`, `env_value_kind.write_only`,
`runtime_contract.handler`), the scalar axes are `limits` entries
(`releaseModel: "weighted"`), and `deploymentProfileOf()` parses a
declaration back into a typed profile with `null` — never a guessed
default — for anything undeclared. The conformance suite rejects
unrecognised feature names and unparseable axis values.

## Env var values are a union; writes are plaintext-only

`EnvVar.value` is `literal | write_only | provider_ref` — never a bare
string. `write_only` is settable-never-readable; `provider_ref` preserves
the provider's reference syntax verbatim (`raw` is authoritative, spec
§7.4), is always `portability: "proprietary"`, and is **represented, never
resolved** — resolving would take custody of secrets that had no plaintext
form and freeze values the provider re-resolves each deploy.

v1 write support is plaintext-only, enforced structurally: the edit schema
accepts `set`-literal and `remove` and nothing else. The §6.1 rules are
capability contract, tested by the conformance suite:

1. a write that touches one key preserves every other key byte-for-byte
   (read-modify-write over the full provider list, unreadables sent back
   verbatim);
2. a key whose current value cannot be read back is refused with
   `ValidationError` — "set it in the provider dashboard" is the honest v1
   answer;
3. `EnvWriteResult.deployed: false` is a drift state ("changed but not
   shipped"), surfaced in the UI banner and the audit note, not a success.

## Irreversible writes are first-class

`planRelease` is the pre-apply diff, computed before anything is written:
`blockers` (apply must refuse — `RollbackBlockedError`), `irreversible`
with mandatory reasons (the schema refuses a bare flag), and `sideEffects`
(persistent effects on future deploys, e.g. Cloud Run's sticky traffic
table when that connector lands). The engine recomputes the plan inside
`applyRelease` so a stale confirm dialog cannot decide a write, and the
audit note carries `IRREVERSIBLE: …` so "why can't we roll back?" has a
timestamped answer.

## Cloudflare Workers is the first implementation

Per the spec's §5.1 reversal, Workers is a workload, not a separate
`edge_functions` capability: `runtime_contract: handler` (health fields
are null — the schema refuses a handler pretending to have a port),
`release_model: weighted` (versions are releases; the active deployment's
percentage table is the traffic column), `deploy_granularity: workload`.
The two Cloudflare rollback rules live in `planRelease`: a deployed
version carrying Durable Object lifecycle migrations is a permanent
rollback boundary (blocker), and a target version whose KV/D1 referents
were deleted is caught by the binding-stability pre-check before Cloudflare
would discover it at serve time.

`deploy.create` is deliberately undeclared: deploys keep shipping from
Wrangler/CI; Trusplex reads, promotes, rolls back, and edits vars. The
declaration's notes say so, and the conformance suite holds undeclared
verbs to `UnsupportedError`.

**Containers are an attachment, not a workload** (spec §5.2): image,
instance type and `max_instances` are readable workload config;
`getByName(...)` instance selection is application code and is not
modelled. Bindings (KV, R2, D1, DO, service, queue, AI) and Containers
ride as `ext.cloudflare.attachments`, each entry carrying the verbatim
binding object. The attachments list stays **ext-namespaced until a second
provider genuinely populates it** — promoting a one-provider structure to
Core is the failure the spec exists to avoid. The dashboard renders any
`ext.<connector>.attachments` key generically; it never names a connector.

## Engine, permissions, surfaces

`engine.deployments` follows the dns pattern: every entry point takes an
`AuthContext`; `trusplex.deployments.read` / `.write` /
`.release` (destructive) gate reads, env edits, and traffic moves; release
applies audit the before/after traffic table, env edits audit the env diff
(write-only values appear as their markers — the diff cannot leak what the
provider would not show). Operator gets `trusplex.deployments.*`, Viewer
gets read. The MCP surface exposes `list_workloads`, `get_workload`,
`plan_release`, `apply_release`, `set_env_var` — the agent sees the same
pre-apply plan the dashboard dialog renders.

## Deferred, per the spec's sequencing

v2's resource identity map and reference→edge annotation, v3's reference
authoring, `application`-granularity providers (DigitalOcean's atomic App
Spec), `kind: static` resolution, preview environments, and every
connector beyond Cloudflare. The `image_registry` split-off (spec §1) is
noted but not built — nothing in this slice needed it.
