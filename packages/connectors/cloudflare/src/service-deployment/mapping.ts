/**
 * Provider shape ↔ Core mapping for service_deployment. A Worker script is
 * a workload (`runtime_contract: handler`); its immutable versions are the
 * releases, and the active deployment's percentage table is the traffic
 * column (`release_model: weighted`). The full Cloudflare payloads always
 * survive in `raw`; bindings that are not env vars ride as the
 * `ext.cloudflare.attachments` typed list, each preserving its binding
 * object verbatim (capability spec §7.4).
 */

import {
  type AccountId,
  type ConnectorId,
  type Resource,
  ValidationError,
  makeUrn,
} from "@trusplex/kernel";
import {
  DEPLOYMENT_RESOURCE,
  SERVICE_DEPLOYMENT,
  releaseCoreSchema,
  workloadCoreSchema,
  type EnvVar,
  type ReleaseCore,
  type WorkloadCore,
  type WorkloadKind,
} from "@trusplex/capability-service-deployment";
import { EXT_ATTACHMENTS, EXT_COMPATIBILITY_DATE } from "./extensions.js";

export interface CloudflareWorkerScript {
  id: string;
  created_on?: string;
  modified_on?: string;
  /** Which entrypoints the bundle exports — `fetch`, `scheduled`, `queue`… */
  handlers?: string[];
  [key: string]: unknown;
}

export interface CloudflareWorkerBinding {
  type: string;
  name: string;
  text?: string;
  namespace_id?: string;
  bucket_name?: string;
  id?: string;
  class_name?: string;
  service?: string;
  queue_name?: string;
  [key: string]: unknown;
}

export interface CloudflareContainerConfig {
  class_name: string;
  image?: string;
  max_instances?: number;
  instance_type?: string;
  [key: string]: unknown;
}

export interface CloudflareWorkerSettings {
  bindings?: CloudflareWorkerBinding[];
  compatibility_date?: string;
  /**
   * Cloudflare Containers ship as part of the Worker deploy (`[[containers]]`).
   * Image, instance type and max_instances are workload config — readable
   * and diffable here; `getByName(...)` instance selection is application
   * code and is NOT modelled (capability spec §5.2).
   */
  containers?: CloudflareContainerConfig[];
  [key: string]: unknown;
}

export interface CloudflareWorkerVersion {
  id: string;
  number: number;
  metadata?: { created_on?: string; author_email?: string; source?: string };
  annotations?: Record<string, string>;
  resources?: { bindings?: CloudflareWorkerBinding[] };
  /** Durable Object class lifecycle changes carried by this version. */
  migrations?: Record<string, unknown> | null;
  [key: string]: unknown;
}

export interface CloudflareWorkerDeployment {
  id: string;
  strategy: string;
  versions: Array<{ version_id: string; percentage: number }>;
  created_on?: string;
  author_email?: string;
  annotations?: Record<string, string>;
  [key: string]: unknown;
}

export interface CloudflareWorkerDomain {
  id: string;
  hostname: string;
  service: string;
  environment?: string;
  zone_id?: string;
  [key: string]: unknown;
}

export interface DeploymentMappingContext {
  accountId: AccountId;
  connectorId: ConnectorId;
  fetchedAt: string;
}

/** Env-shaped binding types; everything else is an attachment. */
const ENV_BINDING_TYPES = new Set(["plain_text", "secret_text"]);

export const isEnvBinding = (binding: CloudflareWorkerBinding): boolean =>
  ENV_BINDING_TYPES.has(binding.type);

/**
 * `kind` answers: is this routable, and does it terminate? A bundle
 * exporting `fetch` is routable; one exporting only `scheduled` is cron;
 * anything else (queue consumers…) is a worker.
 */
export function kindOf(script: CloudflareWorkerScript): WorkloadKind {
  const handlers = script.handlers ?? [];
  if (handlers.includes("fetch")) return "web";
  if (handlers.includes("scheduled")) return "scheduled";
  return "worker";
}

export function envOf(bindings: CloudflareWorkerBinding[]): EnvVar[] {
  const env: EnvVar[] = [];
  for (const binding of bindings) {
    if (binding.type === "plain_text") {
      env.push({
        key: binding.name,
        value: { kind: "literal", value: binding.text ?? "" },
      });
    } else if (binding.type === "secret_text") {
      // Settable, never readable — the API strips the text on read.
      env.push({ key: binding.name, value: { kind: "write_only" } });
    }
  }
  return env;
}

/** The referent a binding points at, by type — for the attachments list. */
function attachmentTarget(binding: CloudflareWorkerBinding): string | null {
  switch (binding.type) {
    case "kv_namespace":
      return binding.namespace_id ?? null;
    case "r2_bucket":
      return binding.bucket_name ?? null;
    case "d1":
      return binding.id ?? null;
    case "durable_object_namespace":
      return binding.class_name ?? null;
    case "service":
      return binding.service ?? null;
    case "queue":
      return binding.queue_name ?? null;
    default:
      return null;
  }
}

export interface CloudflareAttachment {
  type: string;
  name: string;
  target: string | null;
  /** The provider object, verbatim — authoritative on any write (§7.4). */
  binding: Record<string, unknown>;
}

export function attachmentsOf(
  settings: CloudflareWorkerSettings,
): CloudflareAttachment[] {
  const attachments: CloudflareAttachment[] = [];
  for (const binding of settings.bindings ?? []) {
    if (isEnvBinding(binding)) continue;
    attachments.push({
      type: binding.type,
      name: binding.name,
      target: attachmentTarget(binding),
      binding: binding as Record<string, unknown>,
    });
  }
  for (const container of settings.containers ?? []) {
    attachments.push({
      type: "container",
      name: container.class_name,
      target: container.image ?? null,
      binding: container as Record<string, unknown>,
    });
  }
  return attachments;
}

export function scriptToWorkload(
  script: CloudflareWorkerScript,
  settings: CloudflareWorkerSettings,
  domains: CloudflareWorkerDomain[],
  ctx: DeploymentMappingContext,
): Resource<WorkloadCore> {
  const core = workloadCoreSchema.parse({
    name: script.id,
    kind: kindOf(script),
    runtimeContract: "handler",
    source: { type: "worker_bundle", registry: null, builder: null, ref: null },
    // Isolates have no cpu/memory knobs — null is honest, not missing data.
    resources: { cpu: null, memoryMb: null, instanceClass: null },
    env: envOf(settings.bindings ?? []),
    health: { path: null, port: null, timeoutSeconds: null },
    domains: domains
      .filter((domain) => domain.service === script.id)
      .map((domain) => ({ hostname: domain.hostname, kind: "custom_domain" as const })),
  });
  return {
    urn: makeUrn({
      accountId: ctx.accountId,
      capability: SERVICE_DEPLOYMENT,
      resourceType: DEPLOYMENT_RESOURCE.workload,
      providerResourceId: script.id,
    }),
    core,
    ext: {
      [EXT_ATTACHMENTS]: attachmentsOf(settings),
      [EXT_COMPATIBILITY_DATE]: settings.compatibility_date ?? null,
    },
    raw: { script, settings, domains },
    meta: {
      accountId: ctx.accountId,
      connectorId: ctx.connectorId,
      fetchedAt: ctx.fetchedAt,
    },
  };
}

export const versionLabel = (version: CloudflareWorkerVersion): string =>
  `v${version.number}`;

/**
 * Whether this version carries Durable Object class lifecycle changes —
 * the permanent rollback boundary of capability spec §5.4.
 */
export const hasLifecycleMigrations = (
  version: CloudflareWorkerVersion,
): boolean =>
  version.migrations != null && Object.keys(version.migrations).length > 0;

export function versionToRelease(
  version: CloudflareWorkerVersion,
  scriptName: string,
  trafficPercent: number,
  ctx: DeploymentMappingContext,
): Resource<ReleaseCore> {
  const core = releaseCoreSchema.parse({
    label: versionLabel(version),
    createdAt: version.metadata?.created_on ?? null,
    author: version.metadata?.author_email ?? null,
    message: version.annotations?.["workers/message"] ?? null,
    trafficPercent,
  });
  return {
    urn: makeUrn({
      accountId: ctx.accountId,
      capability: SERVICE_DEPLOYMENT,
      resourceType: DEPLOYMENT_RESOURCE.release,
      // Versions are addressed inside a script, so the provider id is composite.
      providerResourceId: `${scriptName}/${version.id}`,
    }),
    core,
    ext: {},
    raw: version,
    meta: {
      accountId: ctx.accountId,
      connectorId: ctx.connectorId,
      fetchedAt: ctx.fetchedAt,
    },
  };
}

/** Parses a release URN's composite provider id back into script + version ids. */
export function splitReleaseProviderId(providerResourceId: string): {
  scriptName: string;
  versionId: string;
} {
  const slash = providerResourceId.indexOf("/");
  if (slash <= 0 || slash === providerResourceId.length - 1) {
    throw new ValidationError(
      `Malformed cloudflare release id: ${providerResourceId}`,
    );
  }
  return {
    scriptName: providerResourceId.slice(0, slash),
    versionId: providerResourceId.slice(slash + 1),
  };
}
