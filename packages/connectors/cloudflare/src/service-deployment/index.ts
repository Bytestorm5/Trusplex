/**
 * Cloudflare implementation of service_deployment — Workers at the
 * control-plane level (capability spec §5.1): immutable versions, weighted
 * deployments, promote/rollback as percentage moves, env vars and secrets,
 * bindings as the attachments extension. Deploys keep shipping from
 * Wrangler/CI — `deploy.create` is undeclared, and the declaration says so.
 *
 * The two Cloudflare-specific rollback rules (capability spec §9 cases
 * 3–4) live in `planRelease`, BEFORE anything is written: Durable Object
 * lifecycle boundaries block rollback permanently, and a target version
 * whose KV/D1 referents were deleted is blocked by the binding-stability
 * pre-check.
 */

import {
  type CapabilityDeclaration,
  type InstanceContext,
  NotFoundError,
  type Resource,
  type ResourceUrn,
  type StatusReport,
  type StatusReporter,
  ValidationError,
  asConnectorId,
  parseUrn,
} from "@trusplex/kernel";
import {
  DEPLOYMENT_DECLARATIONS,
  DEPLOYMENT_FEATURES,
  DEPLOYMENT_RESOURCE,
  RollbackBlockedError,
  SERVICE_DEPLOYMENT,
  envValueKindFeature,
  envVarEditSchema,
  kindFeature,
  releasePlanSchema,
  runtimeContractFeature,
  sourceInputFeature,
  type EnvVarEdit,
  type EnvWriteResult,
  type ReleaseCore,
  type ReleasePlan,
  type ServiceDeploymentCapability,
  type WorkloadCore,
} from "@trusplex/capability-service-deployment";
import type { CloudflareClient } from "../core/client.js";
import type { CloudflareStatusSource } from "../core/status.js";
import { resolveCfAccountId } from "../core/account.js";
import {
  type CloudflareWorkerBinding,
  type CloudflareWorkerDeployment,
  type CloudflareWorkerDomain,
  type CloudflareWorkerScript,
  type CloudflareWorkerSettings,
  type CloudflareWorkerVersion,
  type DeploymentMappingContext,
  hasLifecycleMigrations,
  isEnvBinding,
  scriptToWorkload,
  splitReleaseProviderId,
  versionLabel,
  versionToRelease,
} from "./mapping.js";

const CLOUDFLARE_ID = asConnectorId("cloudflare");

interface KvNamespaceRef {
  id: string;
  title?: string;
}

interface D1DatabaseRef {
  uuid: string;
  name?: string;
}

export class CloudflareServiceDeployment
  implements ServiceDeploymentCapability, StatusReporter
{
  private readonly ctx: InstanceContext;
  private readonly client: CloudflareClient;
  private readonly statusSource: CloudflareStatusSource;
  private cfAccountId: string | null = null;

  constructor(
    ctx: InstanceContext,
    client: CloudflareClient,
    statusSource: CloudflareStatusSource,
  ) {
    this.ctx = ctx;
    this.client = client;
    this.statusSource = statusSource;
  }

  /** The Workers components of Cloudflare's status page, not the vendor rollup. */
  status(): Promise<StatusReport> {
    return this.statusSource.componentStatus(/\bWorkers\b/i, "Workers");
  }

  declaration(): CapabilityDeclaration {
    return {
      capability: SERVICE_DEPLOYMENT,
      supports: [
        DEPLOYMENT_FEATURES.workloadList,
        DEPLOYMENT_FEATURES.workloadGet,
        DEPLOYMENT_FEATURES.releaseList,
        DEPLOYMENT_FEATURES.releasePlan,
        DEPLOYMENT_FEATURES.releaseApply,
        DEPLOYMENT_FEATURES.envRead,
        DEPLOYMENT_FEATURES.envWrite,
        kindFeature("web"),
        kindFeature("scheduled"),
        kindFeature("worker"),
        runtimeContractFeature("handler"),
        sourceInputFeature("worker_bundle"),
        envValueKindFeature("literal"),
        envValueKindFeature("write_only"),
      ],
      limits: {
        [DEPLOYMENT_DECLARATIONS.deployGranularity]: "workload",
        [DEPLOYMENT_DECLARATIONS.releaseModel]: "weighted",
        // Scale-to-zero is the model, not a knob — no operator control.
        [DEPLOYMENT_DECLARATIONS.scaleToZero]: "none",
        [DEPLOYMENT_DECLARATIONS.scaleToZeroOperatorControlled]: false,
        [DEPLOYMENT_DECLARATIONS.scaleDimension]: "requests",
        [DEPLOYMENT_DECLARATIONS.scaleFloorScope]: "global",
        [DEPLOYMENT_DECLARATIONS.regionsModel]: "global",
        [DEPLOYMENT_DECLARATIONS.placementHints]: false,
      },
      notes: [
        "Deploys ship from Wrangler/CI — Trusplex reads, promotes, rolls back, and edits vars. deploy.create is undeclared.",
        "Traffic splits are per-request probabilistic; rollback replaces a split with a single version at 100%.",
        "Secrets read back as write-only values; set or rotate them in the Cloudflare dashboard.",
      ],
    };
  }

  async listWorkloads(): Promise<Resource<WorkloadCore>[]> {
    const account = await this.account();
    const [{ results: scripts }, domains] = await Promise.all([
      this.client.paginate<CloudflareWorkerScript>(
        `/accounts/${account}/workers/scripts`,
      ),
      this.listDomains(account),
    ]);
    const ctx = this.mappingContext();
    return Promise.all(
      scripts.map(async (script) => {
        const settings = await this.settingsOf(account, script.id);
        return scriptToWorkload(script, settings, domains, ctx);
      }),
    );
  }

  async getWorkload(workload: ResourceUrn): Promise<Resource<WorkloadCore>> {
    const scriptName = this.scriptNameOf(workload);
    const account = await this.account();
    const [{ results: scripts }, domains] = await Promise.all([
      this.client.paginate<CloudflareWorkerScript>(
        `/accounts/${account}/workers/scripts`,
      ),
      this.listDomains(account),
    ]);
    const script = scripts.find((entry) => entry.id === scriptName);
    if (!script) {
      throw new NotFoundError(`No Worker script named ${scriptName}`);
    }
    const settings = await this.settingsOf(account, scriptName);
    return scriptToWorkload(script, settings, domains, this.mappingContext());
  }

  async listReleases(workload: ResourceUrn): Promise<Resource<ReleaseCore>[]> {
    const scriptName = this.scriptNameOf(workload);
    const account = await this.account();
    const [versions, deployments] = await Promise.all([
      this.versionsOf(account, scriptName),
      this.deploymentsOf(account, scriptName),
    ]);
    const traffic = trafficTableOf(deployments);
    const ctx = this.mappingContext();
    return versions
      .slice()
      .sort((a, b) => b.number - a.number)
      .map((version) =>
        versionToRelease(version, scriptName, traffic.get(version.id) ?? 0, ctx),
      );
  }

  async planRelease(
    workload: ResourceUrn,
    target: ResourceUrn,
  ): Promise<ReleasePlan> {
    const scriptName = this.scriptNameOf(workload);
    const targetIds = this.releaseIdsOf(target);
    if (targetIds.scriptName !== scriptName) {
      throw new ValidationError(
        `Release ${target} belongs to workload ${targetIds.scriptName}, not ${scriptName}`,
      );
    }
    const account = await this.account();
    const [versions, deployments] = await Promise.all([
      this.versionsOf(account, scriptName),
      this.deploymentsOf(account, scriptName),
    ]);
    const targetVersion = versions.find((v) => v.id === targetIds.versionId);
    if (!targetVersion) {
      throw new NotFoundError(
        `No version ${targetIds.versionId} on Worker ${scriptName}`,
      );
    }

    const traffic = trafficTableOf(deployments);
    const byId = new Map(versions.map((v) => [v.id, v]));
    const servingNumbers = [...traffic.keys()]
      .map((id) => byId.get(id)?.number)
      .filter((n): n is number => n !== undefined);
    const currentMax = servingNumbers.length > 0 ? Math.max(...servingNumbers) : 0;
    const kind: ReleasePlan["kind"] =
      targetVersion.number >= currentMax ? "promote" : "rollback";

    const summary: string[] = [];
    const currentLine =
      [...traffic.entries()]
        .map(([id, pct]) => {
          const version = byId.get(id);
          return `${version ? versionLabel(version) : id} ${pct}%`;
        })
        .join(" + ") || "nothing serving";
    summary.push(
      `traffic: ${currentLine} → ${versionLabel(targetVersion)} 100%`,
    );
    if (targetVersion.metadata?.created_on || targetVersion.metadata?.author_email) {
      summary.push(
        `target ${versionLabel(targetVersion)} — uploaded ${
          targetVersion.metadata?.created_on ?? "unknown"
        }${targetVersion.metadata?.author_email ? `, by ${targetVersion.metadata.author_email}` : ""}`,
      );
    }

    const blockers: string[] = [];
    // §9 case 3: a deployed version with Durable Object lifecycle changes is
    // a permanent rollback boundary — no earlier version can ever serve again.
    const deployedIds = new Set(
      deployments.flatMap((d) => d.versions.map((v) => v.version_id)),
    );
    for (const version of versions) {
      if (
        version.number > targetVersion.number &&
        deployedIds.has(version.id) &&
        hasLifecycleMigrations(version)
      ) {
        blockers.push(
          `${versionLabel(version)} changed Durable Object class lifecycle after ${versionLabel(targetVersion)}; Cloudflare permanently blocks rollback across it`,
        );
      }
    }
    // §9 case 4: the binding-stability pre-check — a rollback whose target
    // references deleted KV/D1 resources will fail; say so before applying.
    const targetBindings = targetVersion.resources?.bindings ?? [];
    await this.checkBindingStability(account, targetBindings, blockers, summary);

    const irreversibleReasons: string[] = [];
    if (hasLifecycleMigrations(targetVersion)) {
      irreversibleReasons.push(
        `${versionLabel(targetVersion)} changes Durable Object class lifecycle; once it serves traffic, rollback to any earlier version is permanently blocked. Cloudflare's guidance: deploy lifecycle changes on their own.`,
      );
    }

    const sideEffects: string[] = [];
    if (traffic.size > 1) {
      sideEffects.push(
        `the current percentage split (${currentLine}) is replaced by a single version at 100%`,
      );
    }

    return releasePlanSchema.parse({
      kind,
      targetLabel: versionLabel(targetVersion),
      summary,
      irreversible: irreversibleReasons.length > 0,
      irreversibleReasons,
      blockers,
      sideEffects,
    });
  }

  async applyRelease(
    workload: ResourceUrn,
    target: ResourceUrn,
  ): Promise<Resource<WorkloadCore>> {
    const plan = await this.planRelease(workload, target);
    if (plan.blockers.length > 0) {
      throw new RollbackBlockedError(
        `Cannot point ${this.scriptNameOf(workload)} at ${plan.targetLabel}: ${plan.blockers.join("; ")}`,
        plan.blockers,
      );
    }
    const scriptName = this.scriptNameOf(workload);
    const { versionId } = this.releaseIdsOf(target);
    const account = await this.account();
    await this.client.request<CloudflareWorkerDeployment>(
      `/accounts/${account}/workers/scripts/${scriptName}/deployments`,
      {
        method: "POST",
        body: {
          strategy: "percentage",
          versions: [{ version_id: versionId, percentage: 100 }],
        },
      },
    );
    return this.getWorkload(workload);
  }

  async setEnvVars(
    workload: ResourceUrn,
    edits: EnvVarEdit[],
  ): Promise<EnvWriteResult> {
    const parsed = edits.map((edit) => envVarEditSchema.parse(edit));
    const scriptName = this.scriptNameOf(workload);
    const account = await this.account();
    const settings = await this.settingsOf(account, scriptName);

    // Read-modify-write over the FULL bindings list (§6.1 rule 1): every
    // binding this account cannot express as a literal — secrets,
    // attachments — is sent back verbatim from the read, never rebuilt.
    const bindings = (settings.bindings ?? []).map((b) => ({ ...b }));
    const byName = new Map(bindings.map((b) => [b.name, b]));

    for (const edit of parsed) {
      const existing = byName.get(edit.key);
      if (existing && !isEnvBinding(existing)) {
        throw new ValidationError(
          `${edit.key} is a ${existing.type} binding, not an env var — manage it in the Cloudflare dashboard`,
        );
      }
      if (existing && existing.type === "secret_text") {
        // v1 is plaintext-only, and a write never replaces a value that
        // could not be read: rotate secrets in the provider dashboard.
        throw new ValidationError(
          `${edit.key} is a secret; Trusplex cannot read it back, so it will not overwrite or remove it — set it in the Cloudflare dashboard`,
        );
      }
      if (edit.op === "set") {
        if (existing) {
          existing.text = edit.value.value;
        } else {
          const created: CloudflareWorkerBinding = {
            type: "plain_text",
            name: edit.key,
            text: edit.value.value,
          };
          bindings.push(created);
          byName.set(edit.key, created);
        }
      } else {
        if (!existing) {
          throw new NotFoundError(`No env var ${edit.key} on ${scriptName}`);
        }
        bindings.splice(bindings.indexOf(existing), 1);
        byName.delete(edit.key);
      }
    }

    await this.client.request<CloudflareWorkerSettings>(
      `/accounts/${account}/workers/scripts/${scriptName}/settings`,
      { method: "PATCH", body: { bindings } },
    );
    // Settings changes apply to the live deployment — no separate deploy call.
    return { workload: await this.getWorkload(workload), deployed: true };
  }

  // ── helpers ────────────────────────────────────────────────────────

  private async checkBindingStability(
    account: string,
    bindings: CloudflareWorkerBinding[],
    blockers: string[],
    summary: string[],
  ): Promise<void> {
    const kvBindings = bindings.filter((b) => b.type === "kv_namespace");
    const d1Bindings = bindings.filter((b) => b.type === "d1");
    if (kvBindings.length > 0) {
      try {
        const { results } = await this.client.paginate<KvNamespaceRef>(
          `/accounts/${account}/storage/kv/namespaces`,
        );
        const alive = new Set(results.map((ns) => ns.id));
        for (const binding of kvBindings) {
          if (binding.namespace_id && !alive.has(binding.namespace_id)) {
            blockers.push(
              `binding ${binding.name} points at KV namespace ${binding.namespace_id}, which no longer exists — this version cannot serve`,
            );
          }
        }
      } catch {
        summary.push(
          "KV binding stability could not be verified (token cannot list KV namespaces)",
        );
      }
    }
    if (d1Bindings.length > 0) {
      try {
        const { results } = await this.client.paginate<D1DatabaseRef>(
          `/accounts/${account}/d1/database`,
        );
        const alive = new Set(results.map((db) => db.uuid));
        for (const binding of d1Bindings) {
          if (binding.id && !alive.has(binding.id)) {
            blockers.push(
              `binding ${binding.name} points at D1 database ${binding.id}, which no longer exists — this version cannot serve`,
            );
          }
        }
      } catch {
        summary.push(
          "D1 binding stability could not be verified (token cannot list D1 databases)",
        );
      }
    }
  }

  private async account(): Promise<string> {
    if (this.cfAccountId) return this.cfAccountId;
    this.cfAccountId = await resolveCfAccountId(this.client, this.ctx.config);
    return this.cfAccountId;
  }

  private async listDomains(account: string): Promise<CloudflareWorkerDomain[]> {
    const { results } = await this.client.paginate<CloudflareWorkerDomain>(
      `/accounts/${account}/workers/domains`,
    );
    return results;
  }

  private async settingsOf(
    account: string,
    scriptName: string,
  ): Promise<CloudflareWorkerSettings> {
    const envelope = await this.client.request<CloudflareWorkerSettings>(
      `/accounts/${account}/workers/scripts/${scriptName}/settings`,
    );
    return envelope.result;
  }

  private async versionsOf(
    account: string,
    scriptName: string,
  ): Promise<CloudflareWorkerVersion[]> {
    const envelope = await this.client.request<{
      items: CloudflareWorkerVersion[];
    }>(`/accounts/${account}/workers/scripts/${scriptName}/versions`);
    return envelope.result.items;
  }

  private async deploymentsOf(
    account: string,
    scriptName: string,
  ): Promise<CloudflareWorkerDeployment[]> {
    const envelope = await this.client.request<{
      deployments: CloudflareWorkerDeployment[];
    }>(`/accounts/${account}/workers/scripts/${scriptName}/deployments`);
    return envelope.result.deployments;
  }

  private mappingContext(): DeploymentMappingContext {
    return {
      accountId: this.ctx.accountId,
      connectorId: CLOUDFLARE_ID,
      fetchedAt: new Date(this.ctx.clock.now()).toISOString(),
    };
  }

  /** Parses and OWNERSHIP-CHECKS a urn (repo spec §7.3). */
  private parseOwned(urn: ResourceUrn, resourceType: string) {
    const parsed = parseUrn(urn);
    if (parsed.accountId !== this.ctx.accountId) {
      throw new ValidationError(
        `URN ${urn} belongs to account ${parsed.accountId}, not ${this.ctx.accountId} — refusing cross-account execution`,
      );
    }
    if (
      parsed.capability !== SERVICE_DEPLOYMENT ||
      parsed.resourceType !== resourceType
    ) {
      throw new ValidationError(
        `URN ${urn} is not a service_deployment ${resourceType} resource`,
      );
    }
    return parsed;
  }

  private scriptNameOf(workload: ResourceUrn): string {
    return this.parseOwned(workload, DEPLOYMENT_RESOURCE.workload)
      .providerResourceId;
  }

  private releaseIdsOf(release: ResourceUrn): {
    scriptName: string;
    versionId: string;
  } {
    return splitReleaseProviderId(
      this.parseOwned(release, DEPLOYMENT_RESOURCE.release).providerResourceId,
    );
  }
}

/** The active deployment's version_id → percentage table. */
function trafficTableOf(
  deployments: CloudflareWorkerDeployment[],
): Map<string, number> {
  const active = deployments[0];
  const table = new Map<string, number>();
  for (const entry of active?.versions ?? []) {
    table.set(entry.version_id, entry.percentage);
  }
  return table;
}
