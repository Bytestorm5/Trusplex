/**
 * The deployments feature service: every workload across every
 * service_deployment-bound account, releases with their traffic table, the
 * pre-apply plan (capability spec §5.4 — blockers and irreversibility are
 * computed and shown BEFORE anything is written), release moves, and
 * plaintext env var edits under the §6.1 preservation rules.
 *
 * Like dns, this is the single write path: dashboard forms and MCP tools
 * both funnel through here — authorize, plan, pass through the owning
 * connector, audit with a diff that carries the irreversibility flags.
 */

import {
  type AccountId,
  type CapabilityDeclaration,
  NotFoundError,
  type ProjectId,
  type Resource,
  type ResourceUrn,
  parseUrn,
} from "@trusplex/kernel";
import {
  SERVICE_DEPLOYMENT,
  deploymentProfileOf,
  type DeploymentProfile,
  type EnvVarEdit,
  type ReleaseCore,
  type ReleasePlan,
  type ServiceDeploymentCapability,
  type WorkloadCore,
} from "@trusplex/capability-service-deployment";
import type { AccountService, ProviderAccountRow } from "./accounts.js";
import type { InstancePool, AccountRuntimeInfo } from "./instances.js";
import type { BindingService } from "./bindings.js";
import type { AuditLog } from "./audit.js";
import { type AuthContext, type Authorizer, actorOf } from "./types.js";

export interface DeploymentAccountSummary {
  id: AccountId;
  label: string;
  connectorId: string;
}

export interface WorkloadWithAccount {
  account: DeploymentAccountSummary;
  workload: Resource<WorkloadCore>;
}

export interface WorkloadDetail {
  account: DeploymentAccountSummary;
  workload: Resource<WorkloadCore>;
  releases: Resource<ReleaseCore>[];
  declaration: CapabilityDeclaration;
  /** The seven §4 declarations, typed — drives the UI gray-outs. */
  profile: DeploymentProfile;
}

export interface ReleaseApplied {
  workload: Resource<WorkloadCore>;
  plan: ReleasePlan;
}

export interface EnvEditOutcome {
  workload: Resource<WorkloadCore>;
  /**
   * §6.1 rule 4: false means the provider saved the change but is NOT
   * serving it yet — a drift state the caller must surface.
   */
  deployed: boolean;
}

/** label → percent-of-traffic; the before/after shape audit diffs carry. */
const trafficTableOf = (
  releases: Resource<ReleaseCore>[],
): Record<string, number | null> =>
  Object.fromEntries(
    releases.map((release) => [release.core.label, release.core.trafficPercent]),
  );

export class DeploymentsService {
  private readonly accounts: AccountService;
  private readonly pool: InstancePool;
  private readonly bindings: BindingService;
  private readonly audit: AuditLog;
  private readonly authorizer: Authorizer;

  constructor(options: {
    accounts: AccountService;
    pool: InstancePool;
    bindings: BindingService;
    audit: AuditLog;
    authorizer: Authorizer;
  }) {
    this.accounts = options.accounts;
    this.pool = options.pool;
    this.bindings = options.bindings;
    this.audit = options.audit;
    this.authorizer = options.authorizer;
  }

  /** Every workload across every deployment-bound account of the project. */
  async listWorkloads(
    auth: AuthContext,
    projectId: ProjectId,
  ): Promise<WorkloadWithAccount[]> {
    await this.authorizer.require(
      auth,
      "trusplex.deployments.read",
      `trusplex.project:${projectId}`,
    );
    const accounts = this.deploymentAccounts(projectId);
    const results = await Promise.all(
      accounts.map(async (account) => {
        try {
          const workloads = await this.implOf(account).listWorkloads();
          return workloads.map((workload) => ({
            account: summaryOf(account),
            workload,
          }));
        } catch {
          // An unreachable account holds nothing we can show.
          return [] as WorkloadWithAccount[];
        }
      }),
    );
    return results.flat();
  }

  /** Workload + releases + the per-account declaration behind the gray-outs. */
  async workloadDetail(
    auth: AuthContext,
    workload: ResourceUrn,
  ): Promise<WorkloadDetail> {
    await this.authorizer.require(auth, "trusplex.deployments.read");
    const account = this.accountOfUrn(workload);
    const impl = this.implOf(account);
    const [resource, releases, declaration] = await Promise.all([
      impl.getWorkload(workload),
      impl.listReleases(workload),
      this.pool.declarationFor(this.runtimeInfoOf(account), SERVICE_DEPLOYMENT),
    ]);
    return {
      account: summaryOf(account),
      workload: resource,
      releases,
      declaration,
      profile: deploymentProfileOf(declaration),
    };
  }

  /**
   * The pre-apply diff. Read-only — rendering it is how an operator (or an
   * agent) learns a release is blocked or irreversible BEFORE committing.
   */
  async planRelease(
    auth: AuthContext,
    workload: ResourceUrn,
    target: ResourceUrn,
  ): Promise<ReleasePlan> {
    await this.authorizer.require(auth, "trusplex.deployments.read");
    const account = this.accountOfUrn(workload);
    return this.implOf(account).planRelease(workload, target);
  }

  /**
   * Point traffic at a release. The connector refuses blocked plans; the
   * audit event carries the before/after traffic table plus the plan's
   * irreversibility reasons, so "why can't we roll back?" has an answer
   * with a timestamp on it.
   */
  async applyRelease(
    auth: AuthContext,
    projectId: ProjectId,
    workload: ResourceUrn,
    target: ResourceUrn,
  ): Promise<ReleaseApplied> {
    await this.authorizer.require(
      auth,
      "trusplex.deployments.release",
      `trusplex.project:${projectId}`,
    );
    const account = this.accountOfUrn(workload);
    this.assertBound(projectId, account.id);
    const impl = this.implOf(account);

    const before = trafficTableOf(await impl.listReleases(workload));
    const plan = await impl.planRelease(workload, target);
    const resource = await impl.applyRelease(workload, target);
    const after = trafficTableOf(await impl.listReleases(workload));

    const notes: string[] = [];
    if (plan.irreversible) {
      notes.push(`IRREVERSIBLE: ${plan.irreversibleReasons.join("; ")}`);
    }
    notes.push(...plan.sideEffects);
    await this.audit.append({
      actor: actorOf(auth),
      action: `deployment.release.${plan.kind}`,
      accountId: account.id,
      connectorId: account.connectorId,
      capability: SERVICE_DEPLOYMENT,
      urn: workload,
      diff: { before, after },
      linkedWrites: [],
      note: notes.length > 0 ? notes.join(" · ") : null,
    });
    return { workload: resource, plan };
  }

  /** Plaintext env edits, §6.1 rules enforced in the connector. */
  async setEnvVars(
    auth: AuthContext,
    projectId: ProjectId,
    workload: ResourceUrn,
    edits: EnvVarEdit[],
  ): Promise<EnvEditOutcome> {
    await this.authorizer.require(
      auth,
      "trusplex.deployments.write",
      `trusplex.project:${projectId}`,
    );
    const account = this.accountOfUrn(workload);
    this.assertBound(projectId, account.id);
    const impl = this.implOf(account);

    const before = (await impl.getWorkload(workload)).core.env;
    const result = await impl.setEnvVars(workload, edits);

    await this.audit.append({
      actor: actorOf(auth),
      action: "deployment.env.set",
      accountId: account.id,
      connectorId: account.connectorId,
      capability: SERVICE_DEPLOYMENT,
      urn: workload,
      // write_only values appear as their markers — the literal was never
      // readable, so the diff cannot leak what the provider would not show.
      diff: { before, after: result.workload.core.env },
      linkedWrites: [],
      note: result.deployed
        ? null
        : "changed but not shipped — this provider needs a separate deploy before the new values serve",
    });
    return result;
  }

  // ── helpers ────────────────────────────────────────────────────────

  private deploymentAccounts(projectId: ProjectId): ProviderAccountRow[] {
    const bound = new Set(
      this.bindings
        .bindingsFor(projectId)
        .filter((binding) => binding.capability === SERVICE_DEPLOYMENT)
        .map((binding) => binding.accountId),
    );
    return this.accounts
      .list()
      .filter(
        (account) =>
          bound.has(account.id) &&
          account.status === "active" &&
          account.enabledCapabilities.includes(SERVICE_DEPLOYMENT),
      );
  }

  private assertBound(projectId: ProjectId, accountId: AccountId): void {
    const bound = this.bindings
      .bindingsFor(projectId)
      .some(
        (b) => b.capability === SERVICE_DEPLOYMENT && b.accountId === accountId,
      );
    if (!bound) {
      throw new NotFoundError(
        `Account ${accountId} is not bound to project ${projectId} for service_deployment`,
      );
    }
  }

  private accountOfUrn(urn: ResourceUrn): ProviderAccountRow {
    const { accountId } = parseUrn(urn);
    return this.accounts.get(accountId);
  }

  private runtimeInfoOf(account: ProviderAccountRow): AccountRuntimeInfo {
    return {
      accountId: account.id,
      connectorId: account.connectorId,
      credentials: this.accounts.credentialsOf(account),
      config: account.config,
      fingerprint: account.fingerprint,
    };
  }

  private implOf(account: ProviderAccountRow): ServiceDeploymentCapability {
    return this.pool.capabilityFor<ServiceDeploymentCapability>(
      this.runtimeInfoOf(account),
      SERVICE_DEPLOYMENT,
    );
  }
}

const summaryOf = (account: ProviderAccountRow): DeploymentAccountSummary => ({
  id: account.id,
  label: account.label,
  connectorId: account.connectorId as string,
});
