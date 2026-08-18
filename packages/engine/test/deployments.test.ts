import { describe, expect, it } from "vitest";
import { AuthError } from "@trusplex/kernel";
import {
  RollbackBlockedError,
  SERVICE_DEPLOYMENT,
} from "@trusplex/capability-service-deployment";
import { ROLES } from "../src/index.js";
import { makeEngine } from "./support.js";
import {
  FakeVendor,
  makeFakeWorkload,
  makeVendorAccount,
} from "./fake-connector.js";

/** Two deployment-bound accounts: one full-featured, one with a drifting env. */
async function deploySetup() {
  const vendor = new FakeVendor();
  vendor.accounts.set(
    "token-acme",
    makeVendorAccount("fp-acme", ["example.com"], {
      workloads: {
        api: makeFakeWorkload({
          releases: [
            { id: "r1", label: "v1", blocked: "v2 changed Durable Object class lifecycle after v1" },
            { id: "r2", label: "v2", irreversibleReason: "v2 changes Durable Object class lifecycle; rollback past it is permanently blocked" },
            { id: "r3", label: "v3" },
          ],
          activeReleaseId: "r3",
          env: {
            API_URL: { kind: "literal", value: "https://api.example.com" },
            API_KEY: { kind: "write_only" },
          },
        }),
      },
    }),
  );
  vendor.accounts.set(
    "token-personal",
    makeVendorAccount("fp-personal", [], {
      workloads: {
        site: makeFakeWorkload({
          releases: [{ id: "r1", label: "v1" }],
          activeReleaseId: "r1",
          envRequiresDeploy: true,
        }),
      },
    }),
  );
  const { engine } = await makeEngine({ vendor });
  const project = engine.defaultProject();
  const admin = engine.auth.users.byUsername("admin")!;
  const auth = { kind: "user", userId: admin.id } as const;

  const a = await engine.accounts.add({
    connectorId: vendor.connector().id,
    label: "Fake — Acme Corp",
    credentials: { kind: "api_token", token: "token-acme" },
  });
  const b = await engine.accounts.add({
    connectorId: vendor.connector().id,
    label: "Fake — personal",
    credentials: { kind: "api_token", token: "token-personal" },
  });
  await engine.bindings.bind({
    projectId: project.id,
    capability: SERVICE_DEPLOYMENT,
    accountId: a.account.id,
    isDefault: true,
  });
  await engine.bindings.bind({
    projectId: project.id,
    capability: SERVICE_DEPLOYMENT,
    accountId: b.account.id,
  });
  return { engine, project, auth, a: a.account, b: b.account };
}

describe("deployments: reads across accounts", () => {
  it("lists workloads across both accounts, labelled by account", async () => {
    const { engine, project, auth } = await deploySetup();
    const workloads = await engine.deployments.listWorkloads(auth, project.id);
    expect(
      workloads.map((w) => `${w.account.label}/${w.workload.core.name}`).sort(),
    ).toEqual(["Fake — Acme Corp/api", "Fake — personal/site"]);
  });

  it("workload detail carries releases, traffic, and the typed profile", async () => {
    const { engine, project, auth } = await deploySetup();
    const workloads = await engine.deployments.listWorkloads(auth, project.id);
    const api = workloads.find((w) => w.workload.core.name === "api")!;
    const detail = await engine.deployments.workloadDetail(auth, api.workload.urn);
    expect(detail.releases.map((r) => r.core.label)).toEqual(["v1", "v2", "v3"]);
    expect(
      detail.releases.find((r) => r.core.label === "v3")!.core.trafficPercent,
    ).toBe(100);
    expect(detail.profile.releaseModel).toBe("pointer");
    expect(detail.profile.deployGranularity).toBe("workload");
    expect(detail.profile.envValueKinds).toEqual(["literal", "write_only"]);
  });
});

describe("deployments: the release path", () => {
  it("applies a clean release, audits before/after traffic and irreversibility", async () => {
    const { engine, project, auth, a } = await deploySetup();
    const workloads = await engine.deployments.listWorkloads(auth, project.id);
    const api = workloads.find((w) => w.workload.core.name === "api")!;
    const detail = await engine.deployments.workloadDetail(auth, api.workload.urn);
    const v2 = detail.releases.find((r) => r.core.label === "v2")!;

    const plan = await engine.deployments.planRelease(auth, api.workload.urn, v2.urn);
    expect(plan.blockers).toEqual([]);
    expect(plan.irreversible).toBe(true);

    const applied = await engine.deployments.applyRelease(
      auth,
      project.id,
      api.workload.urn,
      v2.urn,
    );
    expect(applied.plan.kind).toBe("rollback");
    const after = await engine.deployments.workloadDetail(auth, api.workload.urn);
    expect(after.releases.find((r) => r.core.label === "v2")!.core.trafficPercent).toBe(100);

    const event = engine.audit
      .list()
      .find((row) => row.action === "deployment.release.rollback");
    expect(event).toBeDefined();
    expect(event!.accountId).toBe(a.id);
    expect(event!.capability).toBe(SERVICE_DEPLOYMENT);
    expect(event!.diff).toEqual({
      before: { v1: 0, v2: 0, v3: 100 },
      after: { v1: 0, v2: 100, v3: 0 },
    });
    expect(event!.note).toContain("IRREVERSIBLE");
  });

  it("a blocked release refuses with the blockers, and nothing is audited", async () => {
    const { engine, project, auth } = await deploySetup();
    const workloads = await engine.deployments.listWorkloads(auth, project.id);
    const api = workloads.find((w) => w.workload.core.name === "api")!;
    const detail = await engine.deployments.workloadDetail(auth, api.workload.urn);
    const v1 = detail.releases.find((r) => r.core.label === "v1")!;

    const plan = await engine.deployments.planRelease(auth, api.workload.urn, v1.urn);
    expect(plan.blockers).toHaveLength(1);
    await expect(
      engine.deployments.applyRelease(auth, project.id, api.workload.urn, v1.urn),
    ).rejects.toBeInstanceOf(RollbackBlockedError);
    expect(
      engine.audit.list().filter((row) => row.action.startsWith("deployment.release")),
    ).toHaveLength(0);
  });
});

describe("deployments: env vars", () => {
  it("edits are audited with a before/after diff; write_only stays a marker", async () => {
    const { engine, project, auth } = await deploySetup();
    const workloads = await engine.deployments.listWorkloads(auth, project.id);
    const api = workloads.find((w) => w.workload.core.name === "api")!;

    const outcome = await engine.deployments.setEnvVars(auth, project.id, api.workload.urn, [
      { op: "set", key: "FLAG", value: { kind: "literal", value: "on" } },
    ]);
    expect(outcome.deployed).toBe(true);

    const event = engine.audit.list().find((row) => row.action === "deployment.env.set")!;
    expect(event.note).toBeNull();
    const after = event.diff!.after as Array<{ key: string; value: unknown }>;
    expect(after).toContainEqual({ key: "FLAG", value: { kind: "literal", value: "on" } });
    expect(after).toContainEqual({ key: "API_KEY", value: { kind: "write_only" } });
  });

  it("a provider that needs a separate deploy surfaces the drift state (§6.1 rule 4)", async () => {
    const { engine, project, auth } = await deploySetup();
    const workloads = await engine.deployments.listWorkloads(auth, project.id);
    const site = workloads.find((w) => w.workload.core.name === "site")!;

    const outcome = await engine.deployments.setEnvVars(auth, project.id, site.workload.urn, [
      { op: "set", key: "MODE", value: { kind: "literal", value: "beta" } },
    ]);
    expect(outcome.deployed).toBe(false);
    const event = engine.audit.list().find((row) => row.action === "deployment.env.set")!;
    expect(event.note).toContain("not shipped");
  });
});

describe("deployments: permissions", () => {
  it("a viewer can read but neither release nor edit env", async () => {
    const { engine, project, auth } = await deploySetup();
    const admin = engine.auth.users.byUsername("admin")!;
    const viewer = await engine.auth.users.create({
      username: "sam",
      password: "password123",
    });
    await engine.auth.grantRole(viewer.id, ROLES.viewer, admin.id);
    const viewerCtx = { kind: "user", userId: viewer.id } as const;

    const workloads = await engine.deployments.listWorkloads(viewerCtx, project.id);
    expect(workloads.length).toBeGreaterThan(0);
    const api = workloads.find((w) => w.workload.core.name === "api")!;
    const detail = await engine.deployments.workloadDetail(auth, api.workload.urn);
    const v2 = detail.releases.find((r) => r.core.label === "v2")!;

    await expect(
      engine.deployments.applyRelease(viewerCtx, project.id, api.workload.urn, v2.urn),
    ).rejects.toBeInstanceOf(AuthError);
    await expect(
      engine.deployments.setEnvVars(viewerCtx, project.id, api.workload.urn, [
        { op: "set", key: "X", value: { kind: "literal", value: "y" } },
      ]),
    ).rejects.toBeInstanceOf(AuthError);
  });
});
