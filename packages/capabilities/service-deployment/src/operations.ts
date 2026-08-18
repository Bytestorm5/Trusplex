/**
 * Verb signatures every service_deployment implementation must satisfy
 * (capability spec §3, §5.4, §6.1).
 *
 * Addressing: workloads and releases are always addressed by URN above the
 * connector layer (repo spec §7.3). An implementation must reject — with
 * ValidationError — any URN whose accountId is not its own.
 */

import {
  type Capability,
  type Resource,
  type ResourceUrn,
  asCapability,
} from "@trusplex/kernel";
import type {
  ApplicationCore,
  EnvVarEdit,
  ReleaseCore,
  ReleasePlan,
  WorkloadCore,
} from "./schema.js";

export const SERVICE_DEPLOYMENT: Capability = asCapability("service_deployment");

/** URN resource types used by this capability. */
export const DEPLOYMENT_RESOURCE = {
  application: "application",
  workload: "workload",
  release: "release",
} as const;

export interface EnvWriteResult {
  workload: Resource<WorkloadCore>;
  /**
   * §6.1 rule 4: env var writes are not deploys. False means the change is
   * saved at the provider but NOT yet serving — a drift state the UI must
   * surface, not a completed write.
   */
  deployed: boolean;
}

export interface ServiceDeploymentCapability {
  listWorkloads(): Promise<Resource<WorkloadCore>[]>;
  getWorkload(workload: ResourceUrn): Promise<Resource<WorkloadCore>>;
  listReleases(workload: ResourceUrn): Promise<Resource<ReleaseCore>[]>;

  /**
   * The pre-apply diff (§5.4), computed BEFORE anything is written:
   * blockers (apply will refuse), irreversibility with reasons, and
   * persistent side effects on future deploys.
   */
  planRelease(workload: ResourceUrn, target: ResourceUrn): Promise<ReleasePlan>;

  /**
   * Point traffic at the target release. Promotion and rollback are both
   * this verb — the plan's `kind` says which direction. MUST throw
   * RollbackBlockedError when the plan has blockers.
   */
  applyRelease(
    workload: ResourceUrn,
    target: ResourceUrn,
  ): Promise<Resource<WorkloadCore>>;

  /**
   * §6.1 write rules, non-negotiable:
   * 1. Never replace a value that could not be read — a write that touches
   *    one key preserves every other key byte-for-byte, refs and
   *    write-only values included (read-modify-write, emitting preserved
   *    provider syntax verbatim, §7.4).
   * 2. Editing or removing a key whose current value is unreadable
   *    (write_only / provider_ref) is refused with ValidationError in v1 —
   *    "set it in the provider dashboard" is the honest answer.
   */
  setEnvVars(
    workload: ResourceUrn,
    edits: EnvVarEdit[],
  ): Promise<EnvWriteResult>;

  /**
   * Optional: the grouping/atomic-deploy boundary, for providers with
   * `deploy_granularity: application`. Undeclared connectors omit it.
   */
  listApplications?(): Promise<Resource<ApplicationCore>[]>;
}
