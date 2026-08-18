# Capability Spec: `service_deployment`

**Status:** draft v0.2 · supersedes the `container deployment` (T1), `serverless / source deployment` (T2) and `edge functions` (T2) rows in `capability-tier-map.md`

**Changes from v0.1:** Cloudflare Workers moved in as a workload (v0.1 excluded it on a mistaken reading). Cloudflare Containers modelled as an attachment rather than a workload. `edge_functions` collapsed into this capability as a consequence. `runtime_contract` and `attachments` added.

---

## 0. Summary of decisions

1. **Container deployment is not T1.** OCI covers image format and distribution, not service definition. The T1 row was correct about registries and wrong about runtimes.
2. **Serverless, containers and edge functions are one capability.** They differ on declared axes, not in kind.
3. **The capability is T2**: lifecycle verbs normalize, config does not.
4. **Seven declarations, not two.** `accepts` + `scale_to_zero` is under-specified; it survives as a filter, not as the model.
5. **`edge_functions` dissolves.** Once a handler-shaped artifact is a declared runtime contract rather than a separate capability, Workers, Deno Deploy, Netlify Edge and Vercel Edge all become workloads. See §5.1 — this is the most reversible decision in the document.
6. **Cloudflare Containers is an attachment on a Worker workload**, not a peer workload.
7. **Fly is supported at the `fly deploy` level only.** Direct Machines API usage is declared out of contract.
8. **Env var values are a discriminated union**, not strings. Writes never replace a value that could not be read.
9. **Cross-capability references are represented, never resolved.** Raw stays authoritative; any detected edge is a derived annotation.
10. **Irreversible writes are first-class.** Some deploys cannot be rolled back. The pre-apply diff must say so.

---

## 1. Why this capability exists

`capability-tier-map.md` listed container deployment as T1 under "OCI Image Spec + OCI Distribution Spec" and then listed Kubernetes, ECS/Fargate, Cloud Run, Fly, Railway, Render, DO App Platform and Nomad as providers. Registries and runtimes were placed in one row. They are not the same thing.

OCI covers three layers:

| OCI spec | What it governs | Tier | Relevance |
|---|---|---|---|
| Image Spec | Layer, manifest, config format | T1 | Real. Keep |
| Distribution Spec | Registry push/pull | T1 | Real. Keep — this is what the original row actually described |
| Runtime Spec | How a runtime unpacks a bundle and execs | T1 nominally | **Irrelevant.** On a managed provider you never call it. It is the contract between containerd and runc |

The missing layer is the one operators actually touch: *this artifact, this much memory, this port, these env vars, this health check, this scaling policy, on this domain*. No cross-vendor spec covers it.

**Image distribution splits off as its own capability** (`image_registry`, T1, genuinely portable). What remains is `service_deployment`.

### 1.1 Why no standard exists (and why the near-misses don't count)

**Score (CNCF Sandbox)** and the **Compose Spec** are authoring formats that compile *downward* — a Score Implementation CLI translates a spec into Kubernetes, Helm, Compose, Cloud Run, etc. Nothing reads back. Without a read path there is no drift detection, no pre-apply diff, and no reconciliation, which are the load-bearing safety properties of this product. A one-directional generator is an IaC tool; Trusplex explicitly is not one (`trusplex-pitch.md` §7).

**Knative** is the closest to an API-shaped standard. Cloud Run's Admin API v1 Service resource is Knative-compatible — but Google's own docs direct programmatic callers to v2. The vendor with the most standards-shaped container API steers API traffic off the standard-shaped version. Treat this as settled: no standard is arriving soon.

**WinterTC / WinterCG Minimum Common API** standardizes the *runtime environment* a handler executes in — not deployment, versioning, routing or rollback. It is a reason handler-shaped code is portable between providers. It is not a control-plane contract, and it was the stated justification for a separate `edge_functions` row. See §5.1.

---

## 2. Consolidation

Serverless deploys, container deploys and edge-function deploys are the same capability. They vary on axes orthogonal to each other and to the verb set:

| Provider | Source | Image | Bundle | Runtime contract | To zero |
|---|---|---|---|---|---|
| Vercel | yes | yes (Vercel Container Registry) | — | both | yes |
| Netlify | yes | no | — | both | yes |
| Cloudflare Workers | yes | — | yes | handler | n/a (scale-to-zero is the model) |
| Deno Deploy | yes | no | yes | handler | yes |
| Cloud Run | yes (buildpacks) | yes | — | http_server | yes |
| Fly | yes (Dockerfile) | yes | — | http_server | yes (tri-state) |
| DO App Platform | yes | yes | — | http_server | partial (component sleep) |
| Render | yes | yes | — | http_server | plan-dependent |
| Railway | yes | yes | — | http_server | partial |
| ECS / Fargate | no | yes | — | http_server | no |

No axis predicts another. All are declarations.

**Consequence for the two reference stacks:** `GitHub → Vercel/Netlify/CF Workers → DB` and `GitHub → DigitalOcean → DB` are the same capability with different declarations. They are not two or three product surfaces.

---

## 3. Core object model

```
application                       # optional grouping; atomic-deploy boundary
└── workload
    ├── kind: web | worker | scheduled | static
    ├── runtime_contract: http_server | handler
    ├── source: { type, registry?, builder?, ref? }
    ├── resources: { cpu, memory, instance_class? }
    ├── env: EnvVar[]             # see §6
    ├── attachments: Attachment[] # see §7 — ext-namespaced until a 2nd provider populates it
    ├── health: { path?, port?, timeouts? }
    ├── domains: DomainBinding[]  # linked write → DNS
    └── release[]                 # immutable; routing model varies by provider
```

**`application` is optional and provider-shaped.** Where `deploy_granularity: application` (DigitalOcean), it is mandatory and a write to any workload is a read-modify-write of the whole spec. Where `deploy_granularity: workload` (Render, Cloud Run, Vercel, Cloudflare), it is a UI grouping only.

**`kind` is required and is not derivable from the other declarations.** It answers two questions the verb set depends on: is this routable, and does it terminate?

**`runtime_contract` gates field applicability, not behaviour.** It is not a fork in the write path — see §5.1.

**`release` is not a deployment record.** It is the addressable unit traffic can be pointed at, and its semantics vary — see `release_model` in §4.

---

## 4. Declarations

Each declaration is a UI gray-out and a write-time validation, not a branch in the write path.

### `deploy_granularity: workload | application`
Whether a single workload can be mutated independently.
- `application` — DigitalOcean App Platform (the App Spec is submitted whole)
- `workload` — Render, Cloud Run, Vercel, Cloudflare, ECS

### `release_model: pointer | weighted | in_place`
How a new release takes traffic.
- `pointer` — immutable deployment plus a mutable alias. Promotion and rollback are pointer moves. **Vercel, Netlify.**
- `weighted` — a deployment references one or two immutable versions with a percentage split. **Cloud Run, Cloudflare Workers.**
  - Cloud Run: the split is *stateful* — once traffic is split or assigned to a previous revision, subsequent deploys inherit that pattern until traffic is returned to latest. Must surface in the pre-apply diff as a side effect on future deploys.
  - Cloudflare: splits are per-request probabilistic by default; version affinity is available via a request header. Rollback replaces a split deployment with a single-version one at 100%.
- `in_place` — the service object is updated and instances roll. Strategy (rolling / canary / blue-green / immediate) is a deploy-time argument with no persistent state. **Fly, Render, ECS.**

### `runtime_contract: http_server | handler`
What the platform expects the artifact to expose.
- `http_server` — process listens on a port. `health.port`, `health.path` and probe config are meaningful.
- `handler` — module exports a handler (`fetch(Request) → Response`). No port; health is provider-inferred. Those fields gray out.

Providers may support both (Vercel: containers and functions). Declared per workload, not per provider.

### `scale: { to_zero, dimension, floor_scope }`
- `to_zero: none | stop | suspend` — not a boolean. Fly's autostop is tri-state: `false` disables, `true` stops with a cold start, `"suspend"` preserves memory for a faster resume.
- `dimension: requests | cpu | replicas` — Cloud Run scales on concurrent requests, ECS on CPU/memory target tracking, Render and DO on replica count. Same verb, different control loop.
- `floor_scope: global | primary_region` — Fly's `min_machines_running` applies only to the primary region and has no effect elsewhere. Fly also has no maximum-running setting; the max is however many Machines exist.

Handler-contract providers are scale-to-zero by construction with no operator control. Declare `to_zero: none` with `operator_controlled: false` rather than pretending there is a knob.

### `regions: { model, placement_hints }`
- `model: single | per_instance | global`
  - `single` — Cloud Run (per service), DO App Platform (per app)
  - `per_instance` — Fly
  - `global` — Vercel, Netlify, Cloudflare Workers
- `placement_hints: bool` — Fly supports prioritized region lists, geographic meta-regions (`us`, `eu`) and `any` placement, but only through the Machines API, not through `scale`, `deploy` or `launch`. Declare unsupported at the `fly deploy` level (§5.3).

### `source_inputs: [...]`
Replaces the flat `accepts: [git_source, prebuilt_image]`. `git_source` conceals at least four distinct behaviours:
- `framework_preset` — provider autodetects. Vercel returns 400 on a detection/settings mismatch unless explicitly suppressed
- `buildpack` — DigitalOcean, Render
- `dockerfile` — Fly, Render, Railway
- `prebuilt_artifact` — Vercel Build Output API
- `worker_bundle` — Cloudflare, Deno Deploy. A script plus metadata, uploaded rather than built

`prebuilt_image` additionally requires `registry_scope: any | provider_owned`. Cloudflare pushes to its own registry; Vercel has its own Container Registry.

### `env_value_kinds: [...]`
Which of the §6 value kinds the provider can express. Drives which UI controls are enabled.

### `kinds_supported: [...]`
Which `workload.kind` values the provider offers. Render ships web, private service, background worker, cron, static and workflow as peer-level types. Cloud Run splits Services and Jobs into separate APIs. Vercel fuses functions, cron and static output into one deployment.

---

## 5. Runtime contracts, attachments, and what stays out

### 5.1 Why `edge_functions` dissolves

v0.1 excluded Cloudflare Workers on the grounds that there was "no service object to scale and no URL to point a domain at." That was wrong — it described Containers and was applied to Workers.

Workers has versions (immutable) and deployments (which version(s) serve traffic, one at 100% or two split by percentage), with rollback, per-deployment attribution of who deployed what and when, and custom domains and routes. Env vars and secrets are present. The verb set — deploy, list versions, promote, roll back, tail logs, set vars — normalizes cleanly. It is `release_model: weighted`, the same model as Cloud Run.

What actually differs is the *artifact* and the *runtime contract*: an isolate exporting a handler rather than a process listening on a port. `source_inputs` already varies four ways, so a fifth value is not special-casing, and the port/handler difference is a contract between the user's code and the platform — not control-plane state Trusplex writes.

**Consequence.** If a handler contract is a declaration rather than a capability boundary, then Deno Deploy, Netlify Edge and Vercel Edge are workloads too, and the `edge_functions` row has nothing left in it. WinterTC standardizes the runtime environment, not the control plane, so it does not justify a separate capability.

**Reversibility.** This is the most reversible decision here. If it goes wrong, the symptom will be `runtime_contract: handler` accumulating conditional logic beyond field gating — at which point restore `edge_functions` as a sibling capability and move the handler providers back. Watch for it explicitly at connector four.

**Known asymmetry:** Vercel and Netlify edge functions are not independently deployable — they ship inside the parent deployment. Model them as workloads under an `application` with `deploy_granularity: application` for that provider, or omit them as separate workloads entirely at v1. Deno Deploy and Cloudflare Workers are standalone. Unresolved; see §10.

### 5.2 Cloudflare Containers is an attachment, not a workload

Containers ship as part of a Worker deploy: `[[containers]]` declares a `class_name`, `image`, `max_instances` and instance type, backed by a Durable Object. Instances are created on demand from application code (`env.MY_CONTAINER.getByName(...)`), and requests route Worker → Durable Object → container. There is no independent URL and no stable instance set to enumerate.

Split it by what is control-plane state and what is not:

| Aspect | Where it goes |
|---|---|
| Image, instance type, `max_instances` | Workload config. Readable, writable, diffable |
| Rollout on deploy | The workload's release |
| `getByName(...)` instance selection | Application code. **Not modelled** |

The v0.1 argument ("routing is application code, so it cannot fit") proved too much — every provider has request routing in application code. Trusplex does not model an Express router either. The error was treating Cloudflare's *instance selection* as control-plane state.

### 5.3 What genuinely stays out

**Durable Objects as a coordination primitive.** Already T3 in `capability-tier-map.md`, and correctly so. Single-threaded coordination with transactional storage has no cross-vendor equivalent. A Container's *backing* DO is an implementation detail of the attachment; a user-authored DO class is a T3 passthrough.

**Fly Machines API.** `fly deploy`-shaped usage models cleanly. Direct Machines API usage does not: it is a machine-orchestration interface (Fly's own docs: "no plan, no state, no graph, just HTTP") where each Machine carries its own config, region and lifecycle state, and updating a Machine config triggers a stop/start cycle rather than a hot reload. Support the `fly deploy` level; detect divergence (machines within an app differing in config or image) so the UI warns rather than silently misrepresenting state.

### 5.4 Irreversible writes

Some deploys cannot be undone, and this must be first-class in the pre-apply diff rather than discovered at rollback time.

- **Cloudflare:** Worker bundle versions that change Durable Object class lifecycle cannot be uploaded alongside other changes, and once such a change is deployed, rollback to any prior version is permanently blocked. Cloudflare's own guidance is to deploy lifecycle changes independently to limit blast radius — enforce that as a write-time rule, not a warning.
- **Cloudflare:** rollback is also blocked if KV or D1 resources have been deleted or modified between the target version and the active one. This is a cross-capability dependency, and it is a concrete case where the §7 reference graph buys safety rather than only legibility: Trusplex can know a rollback will fail before it is attempted.
- **General:** any write whose inverse is not expressible must be flagged `irreversible: true` in the diff, with the reason.

---

## 6. Environment variable values

Values are **not strings**. The core type is a discriminated union:

```
EnvVar.value:
  | { kind: "literal",       value: string }
  | { kind: "write_only" }                    # settable, never readable
  | { kind: "provider_ref",  raw: <opaque>,
                             portability: "proprietary",
                             resolved?: ResourceRef }   # see §7
```

`write_only` is required independently of refs. Render alone has `sync: false` (prompt in dashboard) and `generateValue: true` (generated, never shown); Vercel has sensitive vars that do not read back. Plaintext-only does not avoid unreadable values.

### 6.1 Write rules

**Users may not author refs in v1.** Write support is plaintext-only. "Set this in the provider dashboard" is an acceptable v1 answer.

**Reading must still be lossless.** These rules are non-negotiable:

1. **Never replace a value that could not be read.** A write that touches one key must preserve every other key byte-for-byte, including refs and write-only values.
2. **Bulk endpoints are full-replace.** Render's update-env-vars endpoint replaces the entire list and removes anything omitted. A read that missed group-linked or unparsed values, followed by a write-back, deletes working configuration.
3. **Env groups are a separate resource.** Render's per-service env var read covers only variables set directly on the service, not those from a linked environment group. Group-derived values must be read from their own endpoint and must never be written back onto the service.
4. **Env var writes are not deploys.** Render requires a separate deploy call regardless of the service's `autoDeploy` setting. Surface this — a changed variable that has not shipped is a drift state, not a completed write.

---

## 7. Cross-capability references

A workload's config routinely points at resources owned by other capabilities: a database, another service, an object store, a KV namespace. Two encodings exist.

| Encoding | Providers | Shape |
|---|---|---|
| **Through env vars** | Render (`fromDatabase`, `fromService`, `fromGroup`), DigitalOcean (`${db.DATABASE_URL}`), ECS (`valueFrom`), Cloud Run (Secret Manager) | A value that is a reference rather than a literal |
| **As a typed list** | Cloudflare (KV, R2, D1, DO, service, queue, AI bindings) | A separate structured field on the workload |

These are the same concept. `attachments` in §3 is the unified representation.

**Staging, deliberately.** Keep attachments under `ext.cloudflare.attachments` until a second provider genuinely populates the core field. Promoting a one-provider structure to core is the failure this whole document exists to avoid, and the fact that the generalization is *elegant* is not evidence it is right.

### 7.1 Three operations, decided separately

| Operation | Decision |
|---|---|
| **Represent** — show the reference as an edge to a known resource | Yes, v2 |
| **Resolve** — fetch the referent's value and store it as a literal | **No.** Ever |
| **Write** — construct provider-native reference syntax | v3, per connector |

### 7.2 Why resolve is rejected

Resolving requires exactly the resource-graph knowledge that representing avoids: existence of the referent, credentials-read scope on it, a fetch, and storage. It also:

- **takes custody of secrets that had no plaintext form.** A `fromDatabase: connectionString` ref means the password lives in the provider and never in Trusplex. Flattening puts it in the store, in audit diffs, and in backups.
- **produces stale snapshots.** The provider re-resolves each deploy; a literal does not.
- **is Trusplex lock-in.** Leaving would mean exporting frozen strings with no provenance. `trusplex-pitch.md` §3.3 rules this out explicitly.

### 7.3 Representing references

Prerequisite: a stable identity map from provider-native resource IDs to Trusplex resource IDs. Already required for linked writes, drift detection and the portability ledger — not new cost.

Payoff: a dependency graph ("what breaks if I delete this database", "will this rollback fail"), a sharper portability annotation (`common` for a resolvable same-provider reference, `proprietary` for an unresolvable one), and a materially better client-handover packet.

**Detection input varies by provider, and this is the real cost:**

| Shape | Cost | Example |
|---|---|---|
| Typed list in the API read | Direct mapping | Cloudflare bindings |
| Structured field in the API read | Name lookup | (verify per provider) |
| Interpolation syntax in the API read | Small per-connector parser | DigitalOcean — `${db.DATABASE_URL}` in the App Spec, which *is* the API object |
| Only present in a repo file | Requires the git connector; invisible otherwise | Render — `fromDatabase` / `fromService` / `fromGroup` live in `render.yaml`, while the REST env var endpoints are flat key/value |

**Referent types are not just databases.** Render alone has `fromDatabase`, `fromService` (with `envVarKey` or a property such as `hostport`), `fromGroup`, and self-reference. Cloudflare has seven binding types. Database-only detection fails on the first inherited app.

### 7.4 The hard constraint

**Raw is authoritative. The detected edge is a derived annotation.** On write, emit the preserved provider syntax verbatim — never something reconstructed from the graph. A parse bug must degrade to "we cannot show you what this points at," never to "we rewrote it as what we guessed."

---

## 8. Sequencing

| Phase | Scope |
|---|---|
| **v1** | Verbs + core object + declarations. Env vars as a discriminated union; references opaque and preserved verbatim; writes plaintext-only. Attachments ext-namespaced. Irreversible-write flags. Read-first on both reference stacks |
| **v2** | Resource identity map, then reference → edge annotation where the API exposes it. Dependency graph falls out. Rollback pre-checks. Portability annotations sharpen |
| **v3** | Reference authoring on write, one connector at a time. Promote `attachments` to core if a second provider has populated it |

Detection is a legibility feature. It ships **after** the safety rules, not instead of them.

---

## 9. Accepted per-provider cost

The consolidation does not eliminate special handling. It bounds it to four known cases:

1. **DigitalOcean's atomic App Spec** — every write is a read-modify-write of the whole application.
2. **Cloud Run's sticky traffic table** — a deploy has a persistent side effect on future deploys, which must appear in the pre-apply diff.
3. **Cloudflare's irreversible Durable Object lifecycle changes** — a write-time rule blocking bundling with other changes, plus a permanent rollback boundary.
4. **Cloudflare's rollback dependency on binding stability** — a pre-check against the reference graph before offering rollback.

Four, not twenty. Cases 3 and 4 are both Cloudflare, both rollback-adjacent, and both arguably instances of the general `irreversible` mechanism in §5.4 rather than true special cases.

**This is the bar.** When connector five asks for an exception, the question is whether it resembles these or opens a new class.

---

## 10. Open items

- [ ] **Vercel and Netlify edge functions:** are they separate workloads under an `application`, or not modelled separately at v1? Blocks completing the §5.1 collapse. Leaning toward not modelling them separately at v1 — they are not independently deployable.
- [ ] **Per provider: does the reference survive the API read?** Determines whether §7.3 detection is a lookup or a second data source. Verify against live responses, not docs.
- [ ] **Render:** confirm whether any reference provenance is exposed on the env var endpoints, or whether `render.yaml` is the only source.
- [ ] **Cloudflare:** confirm the bindings list is fully readable and writable via the Workers script-settings API, including secrets (expected `write_only`).
- [ ] **Vercel OCI support:** confirm current shape of Vercel Functions + Vercel Container Registry and where it lands on `source_inputs` / `registry_scope`.
- [ ] **Deno Deploy:** not examined at API level. Assumed `handler`, `pointer` or `weighted` releases — verify.
- [ ] **Railway:** not examined at API level. Assumed `workload` granularity, `in_place` releases — verify.
- [ ] **Netlify:** assumed to mirror Vercel's `pointer` model — verify, particularly around branch deploys.
- [ ] **Static workloads:** decide whether `kind: static` belongs here or in its own capability. DigitalOcean serves static sites from CDN rather than a container; Render treats static as a web service runtime. Leaning toward keeping it here with a declaration.
- [ ] **Preview environments:** deferred. `capability-tier-map.md` already marks preview-env semantics T3. Confirm that holds once `release_model: pointer` is implemented, since Vercel's preview deployments are unbounded in cardinality (one per push) and may need their own retention/listing model.
- [ ] **Vercel first-deploy quirk:** the first deployment of a new project is always production. Confirm and encode as a capability declaration or a write-time warning.
- [ ] **Map-level edit:** if §5.1 holds, remove the `edge functions` row from `capability-tier-map.md` and relocate its binding-decomposition note here.
