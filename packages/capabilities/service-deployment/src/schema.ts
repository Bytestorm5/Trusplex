/**
 * The Core object model for service_deployment (capability spec §3).
 * Serverless deploys, container deploys and edge-function deploys are one
 * capability: they differ on DECLARED AXES (declaration.ts), not in kind.
 *
 * Two spec rules are encoded structurally rather than documented:
 *
 * - Env var values are a discriminated union, never strings (§6). A value
 *   the provider will not read back is `write_only`; a provider-native
 *   reference is `provider_ref` with the raw syntax preserved verbatim —
 *   represented, never resolved (§7).
 * - `runtime_contract` gates field applicability (§4): a `handler` workload
 *   has no port to probe, so its health fields must be null. The schema
 *   refuses an envelope that pretends otherwise.
 *
 * `attachments` (§7) is deliberately ABSENT from Core: it stays under
 * `ext.<connector>.attachments` until a second provider genuinely populates
 * it. Promoting a one-provider structure to core is the failure the spec
 * exists to avoid.
 */

import { z } from "zod";

// ── axes ─────────────────────────────────────────────────────────────

/** Is this routable, and does it terminate? Not derivable from other fields. */
export const workloadKindSchema = z.enum(["web", "worker", "scheduled", "static"]);
export type WorkloadKind = z.infer<typeof workloadKindSchema>;

/** What the platform expects the artifact to expose (§4). Per workload, not per provider. */
export const runtimeContractSchema = z.enum(["http_server", "handler"]);
export type RuntimeContract = z.infer<typeof runtimeContractSchema>;

/**
 * What kind of input produced the artifact (§4 `source_inputs`). The flat
 * `git_source` of earlier drafts concealed four distinct behaviours; a
 * worker bundle is uploaded rather than built and is the fifth.
 */
export const sourceInputSchema = z.enum([
  "framework_preset",
  "buildpack",
  "dockerfile",
  "prebuilt_image",
  "prebuilt_artifact",
  "worker_bundle",
]);
export type SourceInput = z.infer<typeof sourceInputSchema>;

// ── env vars (§6) ────────────────────────────────────────────────────

/** Env var names: anything the shell would accept; no whitespace, no `=`. */
const envVarKey = z
  .string()
  .min(1)
  .max(256)
  .regex(/^[^\s=]+$/, "not a valid environment variable name");

/**
 * Values are NOT strings (§6). `write_only` is settable-never-readable
 * (Render's `sync: false`, Vercel sensitive vars); `provider_ref` is a
 * provider-native reference whose raw syntax is authoritative and is
 * preserved verbatim — a parse bug degrades to "we cannot show you what
 * this points at", never to "we rewrote it as what we guessed" (§7.4).
 */
export const envVarValueSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("literal"), value: z.string() }),
  z.object({ kind: z.literal("write_only") }),
  z.object({
    kind: z.literal("provider_ref"),
    /** The provider's own reference syntax, untouched. */
    raw: z.unknown(),
    portability: z.literal("proprietary"),
    /**
     * v2 (spec §7.3): a DERIVED annotation naming the referent as a
     * Trusplex URN when the resource identity map can supply one. Never
     * authoritative, never written back.
     */
    resolved: z.string().optional(),
  }),
]);
export type EnvVarValue = z.infer<typeof envVarValueSchema>;

export const envVarKindSchema = z.enum(["literal", "write_only", "provider_ref"]);
export type EnvVarKind = z.infer<typeof envVarKindSchema>;

export const envVarSchema = z.object({
  key: envVarKey,
  value: envVarValueSchema,
});
export type EnvVar = z.infer<typeof envVarSchema>;

/**
 * Write input for env vars. v1 write support is PLAINTEXT-ONLY (§6.1):
 * the schema accepts a literal or a removal and nothing else, so authoring
 * a ref or a write-only value is structurally impossible rather than
 * merely rejected. "Set this in the provider dashboard" is an acceptable
 * v1 answer.
 */
export const envVarEditSchema = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("set"),
    key: envVarKey,
    value: z.object({ kind: z.literal("literal"), value: z.string() }),
  }),
  z.object({ op: z.literal("remove"), key: envVarKey }),
]);
export type EnvVarEdit = z.infer<typeof envVarEditSchema>;

// ── workload (§3) ────────────────────────────────────────────────────

export const workloadSourceSchema = z.object({
  type: sourceInputSchema,
  /** Image registry host for `prebuilt_image`; null otherwise. */
  registry: z.string().nullable(),
  /** Framework preset or buildpack name, when the provider reports one. */
  builder: z.string().nullable(),
  /** Git ref, image tag, or bundle version label — whatever the source addresses. */
  ref: z.string().nullable(),
});
export type WorkloadSource = z.infer<typeof workloadSourceSchema>;

/**
 * Null means the provider manages it or does not expose it — a Workers
 * isolate has no memory knob, and pretending otherwise is fabrication.
 */
export const workloadResourcesSchema = z.object({
  cpu: z.number().positive().nullable(),
  memoryMb: z.number().int().positive().nullable(),
  instanceClass: z.string().nullable(),
});
export type WorkloadResources = z.infer<typeof workloadResourcesSchema>;

export const workloadHealthSchema = z.object({
  path: z.string().nullable(),
  port: z.number().int().positive().nullable(),
  timeoutSeconds: z.number().positive().nullable(),
});
export type WorkloadHealth = z.infer<typeof workloadHealthSchema>;

export const domainBindingSchema = z.object({
  /** Hostname — or a provider route pattern, preserved verbatim, for `route`. */
  hostname: z.string().min(1),
  kind: z.enum(["custom_domain", "route", "provider_subdomain"]),
});
export type DomainBinding = z.infer<typeof domainBindingSchema>;

const workloadCoreShape = z.object({
  /** Provider-side workload name (`api-worker`, a Cloud Run service id…). */
  name: z.string().min(1),
  kind: workloadKindSchema,
  runtimeContract: runtimeContractSchema,
  source: workloadSourceSchema,
  resources: workloadResourcesSchema,
  env: z.array(envVarSchema),
  health: workloadHealthSchema,
  /** Linked write → dns, eventually. Read-only in this slice. */
  domains: z.array(domainBindingSchema),
});

/**
 * `runtime_contract` gates field applicability (§4): a handler exports
 * `fetch(Request) → Response`, listens on no port, and its health is
 * provider-inferred. Those fields gray out — and here they must be null.
 */
export const workloadCoreSchema = workloadCoreShape.superRefine((core, ctx) => {
  if (core.runtimeContract === "handler") {
    if (core.health.path !== null || core.health.port !== null) {
      ctx.addIssue({
        code: "custom",
        path: ["health"],
        message:
          "handler-contract workloads have no port or probe path — health fields must be null (§4)",
      });
    }
  }
});
export type WorkloadCore = z.infer<typeof workloadCoreSchema>;

// ── application (§3) ─────────────────────────────────────────────────

/**
 * Optional grouping; the atomic-deploy boundary where `deploy_granularity`
 * is `application` (DigitalOcean's App Spec). Where granularity is
 * `workload` it is a UI grouping only, and connectors need not surface it.
 */
export const applicationCoreSchema = z.object({
  name: z.string().min(1),
  workloadNames: z.array(z.string()),
});
export type ApplicationCore = z.infer<typeof applicationCoreSchema>;

// ── release (§3, §4 release_model) ───────────────────────────────────

/**
 * The addressable unit traffic can be pointed at. NOT a deployment record —
 * its semantics vary by `release_model` (pointer moves, weighted splits,
 * in-place rolls), and the label is the only cross-provider handle.
 */
export const releaseCoreSchema = z.object({
  /** Short, stable, unique within the workload (`v12`). */
  label: z.string().min(1),
  /** ISO 8601, or null when the provider does not say. */
  createdAt: z.string().nullable(),
  /** Per-release attribution of who deployed, where the provider records it. */
  author: z.string().nullable(),
  message: z.string().nullable(),
  /**
   * Share of traffic currently routed here, 0–100. 0 is a known fact
   * ("not serving"); null means the provider does not expose the split.
   */
  trafficPercent: z.number().min(0).max(100).nullable(),
});
export type ReleaseCore = z.infer<typeof releaseCoreSchema>;

// ── pre-apply plans (§5.4) ───────────────────────────────────────────

/**
 * Irreversible writes are first-class: some deploys cannot be undone, and
 * the PRE-APPLY diff must say so rather than rollback discovering it. A
 * plan is computed before anything is written; `blockers` means apply will
 * be refused, `irreversible` means apply is legitimate but has no inverse —
 * and must carry the reason.
 */
export const releasePlanSchema = z
  .object({
    /** Both are pointer/percentage moves; the name says which direction. */
    kind: z.enum(["promote", "rollback"]),
    targetLabel: z.string().min(1),
    /** Human-readable pre-apply diff lines ("traffic: v3 100% → v2 100%"). */
    summary: z.array(z.string()),
    irreversible: z.boolean(),
    /** Why (required when irreversible — a bare flag is not a diff). */
    irreversibleReasons: z.array(z.string()),
    /** Hard blockers: apply MUST refuse. Empty means apply may proceed. */
    blockers: z.array(z.string()),
    /**
     * Persistent side effects on FUTURE deploys (Cloud Run's sticky traffic
     * table; Cloudflare replacing a split with a single version at 100%).
     */
    sideEffects: z.array(z.string()),
  })
  .superRefine((plan, ctx) => {
    if (plan.irreversible && plan.irreversibleReasons.length === 0) {
      ctx.addIssue({
        code: "custom",
        path: ["irreversibleReasons"],
        message: "an irreversible plan must say why (§5.4)",
      });
    }
  });
export type ReleasePlan = z.infer<typeof releasePlanSchema>;
