/**
 * The service_deployment conformance suite (repo spec §6). A connector
 * either satisfies the contract or it does not, and CI says which.
 *
 * The suite leans hardest on the two safety rules the capability exists
 * for: env writes must preserve what they could not read (§6.1), and a
 * blocked release must be blocked in the PLAN, before anything is written
 * (§5.4) — not discovered at rollback time.
 *
 * The harness supplies instances backed by recorded fixtures (PR CI) or by
 * live credentials (nightly). The suite itself never talks to a network.
 */

import { describe, expect, it } from "vitest";
import {
  ConflictError,
  type ConnectorInstance,
  NotFoundError,
  type Resource,
  type ResourceUrn,
  ValidationError,
  asAccountId,
  makeUrn,
  parseUrn,
} from "@trusplex/kernel";
import {
  DEPLOYMENT_RESOURCE,
  SERVICE_DEPLOYMENT,
  type ServiceDeploymentCapability,
} from "../operations.js";
import {
  DEPLOYMENT_FEATURES,
  KNOWN_DEPLOYMENT_FEATURES,
  deploymentProfileOf,
} from "../declaration.js";
import {
  releaseCoreSchema,
  releasePlanSchema,
  workloadCoreSchema,
  type WorkloadCore,
} from "../schema.js";

export interface DeploymentConformanceContext {
  readonly instance: ConnectorInstance;
  /** A workload name the fixture account is guaranteed to hold. */
  readonly workloadName: string;
  /**
   * A workload safe for env writes. Its fixture env must already hold at
   * least one value the account cannot read back (write_only or
   * provider_ref) — that is what the preservation test bites on.
   */
  readonly envWorkloadName: string;
  /** A release label on `workloadName` that is safe to point traffic at. */
  readonly cleanReleaseLabel: string;
  /**
   * Optional: a release label whose plan must carry blockers and whose
   * apply must refuse. Omit only when the provider genuinely has no
   * blocked-release condition to record.
   */
  readonly blockedReleaseLabel?: string;
  /**
   * A well-formed workload URN — in this connector's own provider-id
   * format — that points at a workload that does not exist.
   */
  readonly ghostWorkloadUrn: ResourceUrn;
}

export interface DeploymentConformanceHarness {
  /** Fresh instance per call; instances must not share state. */
  make(): Promise<DeploymentConformanceContext>;
}

const deploymentsOf = (
  instance: ConnectorInstance,
): ServiceDeploymentCapability => {
  const impl = instance.capability(SERVICE_DEPLOYMENT);
  expect(
    impl,
    "connector claims service_deployment but capability() returned null",
  ).not.toBeNull();
  return impl as ServiceDeploymentCapability;
};

const findWorkload = async (
  impl: ServiceDeploymentCapability,
  name: string,
): Promise<Resource<WorkloadCore>> => {
  const workloads = await impl.listWorkloads();
  const match = workloads.find((w) => w.core.name === name);
  expect(match, `fixture workload ${name} missing from listWorkloads`).toBeDefined();
  return match!;
};

const releaseByLabel = async (
  impl: ServiceDeploymentCapability,
  workload: ResourceUrn,
  label: string,
) => {
  const releases = await impl.listReleases(workload);
  const match = releases.find((r) => r.core.label === label);
  expect(match, `fixture release ${label} missing from listReleases`).toBeDefined();
  return match!;
};

export function runServiceDeploymentConformance(
  name: string,
  harness: DeploymentConformanceHarness,
): void {
  describe(`service_deployment conformance — ${name}`, () => {
    it("declares recognised features and parseable declaration axes", async () => {
      const { instance } = await harness.make();
      const declaration = await instance.declare(SERVICE_DEPLOYMENT);
      expect(declaration.capability).toBe(SERVICE_DEPLOYMENT);
      expect(declaration.supports.length).toBeGreaterThan(0);
      for (const feature of declaration.supports) {
        expect(
          KNOWN_DEPLOYMENT_FEATURES,
          `undeclared feature name: ${feature}`,
        ).toContain(feature);
      }
      // The seven declarations are gray-outs, so junk values are worse than
      // absent ones: everything present must parse into the typed profile.
      const profile = deploymentProfileOf(declaration);
      for (const key of [
        "deployGranularity",
        "releaseModel",
        "scaleToZero",
        "scaleDimension",
        "scaleFloorScope",
        "regionsModel",
        "registryScope",
      ] as const) {
        if (declaration.limits[key] !== undefined) {
          const parsed =
            key === "deployGranularity"
              ? profile.deployGranularity
              : key === "releaseModel"
                ? profile.releaseModel
                : key === "scaleToZero"
                  ? profile.scale.toZero
                  : key === "scaleDimension"
                    ? profile.scale.dimension
                    : key === "scaleFloorScope"
                      ? profile.scale.floorScope
                      : key === "regionsModel"
                        ? profile.regions.model
                        : profile.registryScope;
          expect(parsed, `limits.${key} holds an unrecognised value`).not.toBeNull();
        }
      }
    });

    it("lists workloads as well-formed envelopes (Core + raw + meta)", async () => {
      const { instance, workloadName } = await harness.make();
      const impl = deploymentsOf(instance);
      const workloads = await impl.listWorkloads();
      expect(workloads.length).toBeGreaterThan(0);
      for (const workload of workloads) {
        workloadCoreSchema.parse(workload.core);
        expect(workload.raw, "raw is never optional (repo spec §5)").toBeDefined();
        expect(workload.meta.accountId).toBe(instance.accountId);
        expect(workload.meta.connectorId).toBe(instance.connectorId);
        const parsed = parseUrn(workload.urn);
        expect(parsed.accountId).toBe(instance.accountId);
        expect(parsed.capability).toBe(SERVICE_DEPLOYMENT);
        expect(parsed.resourceType).toBe(DEPLOYMENT_RESOURCE.workload);
      }
      expect(workloads.some((w) => w.core.name === workloadName)).toBe(true);
    });

    it("getWorkload round-trips and a missing workload is NotFoundError", async () => {
      const { instance, workloadName, ghostWorkloadUrn } = await harness.make();
      const impl = deploymentsOf(instance);
      const listed = await findWorkload(impl, workloadName);
      const fetched = await impl.getWorkload(listed.urn);
      expect(fetched.core.name).toBe(workloadName);
      expect(fetched.urn).toBe(listed.urn);
      await expect(impl.getWorkload(ghostWorkloadUrn)).rejects.toBeInstanceOf(
        NotFoundError,
      );
    });

    it("lists releases with unique labels and a coherent traffic table", async () => {
      const { instance, workloadName } = await harness.make();
      const impl = deploymentsOf(instance);
      const workload = await findWorkload(impl, workloadName);
      const releases = await impl.listReleases(workload.urn);
      expect(releases.length).toBeGreaterThan(0);
      const labels = new Set<string>();
      let serving = 0;
      for (const release of releases) {
        releaseCoreSchema.parse(release.core);
        expect(release.raw).toBeDefined();
        expect(labels.has(release.core.label), "duplicate release label").toBe(false);
        labels.add(release.core.label);
        expect(parseUrn(release.urn).resourceType).toBe(DEPLOYMENT_RESOURCE.release);
        serving += release.core.trafficPercent ?? 0;
      }
      // A provider that reports percentages must account for all traffic.
      if (releases.every((r) => r.core.trafficPercent !== null)) {
        expect(serving).toBe(100);
      }
    });

    it("plans before applying: a clean target applies and takes 100% of traffic", async () => {
      const { instance, workloadName, cleanReleaseLabel } = await harness.make();
      const impl = deploymentsOf(instance);
      const declaration = await instance.declare(SERVICE_DEPLOYMENT);
      if (!declaration.supports.includes(DEPLOYMENT_FEATURES.releaseApply)) return;

      const workload = await findWorkload(impl, workloadName);
      const target = await releaseByLabel(impl, workload.urn, cleanReleaseLabel);

      const plan = releasePlanSchema.parse(
        await impl.planRelease(workload.urn, target.urn),
      );
      expect(plan.targetLabel).toBe(cleanReleaseLabel);
      expect(plan.blockers).toEqual([]);
      expect(plan.summary.length).toBeGreaterThan(0);

      await impl.applyRelease(workload.urn, target.urn);
      const after = await releaseByLabel(impl, workload.urn, cleanReleaseLabel);
      expect(after.core.trafficPercent).toBe(100);
    });

    it("a blocked target is blocked in the plan, and apply refuses (§5.4)", async () => {
      const ctx = await harness.make();
      if (!ctx.blockedReleaseLabel) return;
      const impl = deploymentsOf(ctx.instance);
      const workload = await findWorkload(impl, ctx.workloadName);
      const target = await releaseByLabel(impl, workload.urn, ctx.blockedReleaseLabel);

      const plan = releasePlanSchema.parse(
        await impl.planRelease(workload.urn, target.urn),
      );
      expect(plan.blockers.length).toBeGreaterThan(0);
      await expect(
        impl.applyRelease(workload.urn, target.urn),
      ).rejects.toBeInstanceOf(ConflictError);
    });

    it("env writes preserve every value they could not read, byte-for-byte (§6.1)", async () => {
      const { instance, envWorkloadName } = await harness.make();
      const impl = deploymentsOf(instance);
      const declaration = await instance.declare(SERVICE_DEPLOYMENT);
      if (!declaration.supports.includes(DEPLOYMENT_FEATURES.envWrite)) return;

      const before = await findWorkload(impl, envWorkloadName);
      const unreadable = before.core.env.filter((v) => v.value.kind !== "literal");
      expect(
        unreadable.length,
        "fixture env workload must hold at least one unreadable value",
      ).toBeGreaterThan(0);

      const key = "TRUSPLEX_CONFORMANCE";
      const result = await impl.setEnvVars(before.urn, [
        { op: "set", key, value: { kind: "literal", value: "round-trip" } },
      ]);
      expect(typeof result.deployed).toBe("boolean");

      const after = await impl.getWorkload(before.urn);
      const written = after.core.env.find((v) => v.key === key);
      expect(written?.value).toEqual({ kind: "literal", value: "round-trip" });
      // Every pre-existing key survives with a deep-equal value — refs and
      // write-only markers included. This is the never-replace rule.
      for (const entry of before.core.env) {
        const survived = after.core.env.find((v) => v.key === entry.key);
        expect(survived, `env key ${entry.key} vanished on write`).toBeDefined();
        expect(survived!.value).toEqual(entry.value);
      }

      // Editing a key whose value could not be read is refused in v1.
      const unreadableKey = unreadable[0]!.key;
      await expect(
        impl.setEnvVars(after.urn, [
          { op: "set", key: unreadableKey, value: { kind: "literal", value: "x" } },
        ]),
      ).rejects.toBeInstanceOf(ValidationError);
      await expect(
        impl.setEnvVars(after.urn, [{ op: "remove", key: unreadableKey }]),
      ).rejects.toBeInstanceOf(ValidationError);

      // Leave the fixture as found.
      await impl.setEnvVars(after.urn, [{ op: "remove", key }]);
    });

    it("rejects URNs minted for a different account (repo spec §7.3)", async () => {
      const { instance } = await harness.make();
      const impl = deploymentsOf(instance);
      const foreign = makeUrn({
        accountId: asAccountId("acct_someone_else"),
        capability: SERVICE_DEPLOYMENT,
        resourceType: DEPLOYMENT_RESOURCE.workload,
        providerResourceId: "w1",
      });
      await expect(impl.getWorkload(foreign)).rejects.toBeInstanceOf(
        ValidationError,
      );
      await expect(impl.listReleases(foreign)).rejects.toBeInstanceOf(
        ValidationError,
      );
    });
  });
}
