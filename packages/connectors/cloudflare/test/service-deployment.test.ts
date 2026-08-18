/**
 * Cloudflare-specific service_deployment behaviour, beyond what the
 * capability-shipped conformance suite covers: the two rollback rules of
 * capability spec §9 (Durable Object lifecycle boundaries, KV/D1 binding
 * stability), the irreversibility flag on a lifecycle-carrying target,
 * split-replacement side effects, bindings as the attachments extension
 * with Containers as an attachment (§5.2), and the env write path's
 * verbatim preservation through the settings API.
 */

import { describe, expect, it } from "vitest";
import {
  RollbackBlockedError,
  SERVICE_DEPLOYMENT,
  deploymentProfileOf,
  type ServiceDeploymentCapability,
} from "@trusplex/capability-service-deployment";
import cloudflare from "../src/index.js";
import { EXT_ATTACHMENTS } from "../src/service-deployment/extensions.js";
import { FakeCloudflare, loadDataset } from "./fake-cloudflare.js";
import { makeCtx } from "./support.js";

const TOKEN = "acme-token";

function makeDeployments() {
  const fake = new FakeCloudflare();
  fake.addToken(TOKEN, loadDataset("acme"));
  const instance = cloudflare.create(
    makeCtx({ accountId: "acct_01acme", token: TOKEN, fetch: fake.fetch }),
  );
  return {
    fake,
    instance,
    impl: instance.capability(SERVICE_DEPLOYMENT) as ServiceDeploymentCapability,
  };
}

async function workloadByName(impl: ServiceDeploymentCapability, name: string) {
  const workloads = await impl.listWorkloads();
  const workload = workloads.find((w) => w.core.name === name);
  expect(workload).toBeDefined();
  return workload!;
}

async function releaseByLabel(
  impl: ServiceDeploymentCapability,
  workloadUrn: Parameters<ServiceDeploymentCapability["listReleases"]>[0],
  label: string,
) {
  const releases = await impl.listReleases(workloadUrn);
  const release = releases.find((r) => r.core.label === label);
  expect(release).toBeDefined();
  return release!;
}

describe("cloudflare service_deployment", () => {
  it("declares the weighted, handler-shaped, workload-granular profile", async () => {
    const { instance } = makeDeployments();
    const profile = deploymentProfileOf(await instance.declare(SERVICE_DEPLOYMENT));
    expect(profile.deployGranularity).toBe("workload");
    expect(profile.releaseModel).toBe("weighted");
    expect(profile.runtimeContracts).toEqual(["handler"]);
    expect(profile.sourceInputs).toEqual(["worker_bundle"]);
    expect(profile.envValueKinds).toEqual(["literal", "write_only"]);
    // Scale-to-zero is the model, not a knob.
    expect(profile.scale.toZero).toBe("none");
    expect(profile.scale.operatorControlled).toBe(false);
  });

  it("maps a Worker as a handler workload: env union, domains, attachments ext", async () => {
    const { impl } = makeDeployments();
    const workload = await workloadByName(impl, "api-worker");

    expect(workload.core.kind).toBe("web");
    expect(workload.core.runtimeContract).toBe("handler");
    expect(workload.core.source.type).toBe("worker_bundle");
    expect(workload.core.health).toEqual({ path: null, port: null, timeoutSeconds: null });
    expect(workload.core.domains).toEqual([
      { hostname: "api.example.com", kind: "custom_domain" },
    ]);

    // Env values are a discriminated union: plaintext reads back, the
    // secret reads as write_only — never a fabricated string.
    expect(workload.core.env).toContainEqual({
      key: "API_URL",
      value: { kind: "literal", value: "https://api.example.com" },
    });
    expect(workload.core.env).toContainEqual({
      key: "API_KEY",
      value: { kind: "write_only" },
    });

    // Bindings ride as the ext-namespaced attachments list (§7 staging),
    // and the Container is an attachment, not a peer workload (§5.2).
    const attachments = workload.ext[EXT_ATTACHMENTS] as Array<{
      type: string;
      name: string;
      target: string | null;
      binding: Record<string, unknown>;
    }>;
    const byName = new Map(attachments.map((a) => [a.name, a]));
    expect(byName.get("CACHE")).toMatchObject({
      type: "kv_namespace",
      target: "kv_cache_alpha",
    });
    expect(byName.get("DB")).toMatchObject({ type: "d1", target: "d1_app_alpha" });
    expect(byName.get("SESSIONS")).toMatchObject({
      type: "durable_object_namespace",
      target: "SessionStore",
    });
    expect(byName.get("RenderJob")).toMatchObject({
      type: "container",
      target: "registry.cloudflare.com/acme/render-job:v3",
    });
    // Raw is authoritative: the verbatim binding object rides along.
    expect(byName.get("CACHE")!.binding).toEqual({
      type: "kv_namespace",
      name: "CACHE",
      namespace_id: "kv_cache_alpha",
    });
    // Env-shaped bindings are env, not attachments.
    expect(byName.has("API_URL")).toBe(false);
    expect(byName.has("API_KEY")).toBe(false);
  });

  it("a scheduled-only Worker is kind: scheduled", async () => {
    const { impl } = makeDeployments();
    const workload = await workloadByName(impl, "queue-worker");
    expect(workload.core.kind).toBe("scheduled");
  });

  it("reads the weighted traffic table off the active deployment", async () => {
    const { impl } = makeDeployments();
    const workload = await workloadByName(impl, "api-worker");
    const releases = await impl.listReleases(workload.urn);
    const traffic = new Map(releases.map((r) => [r.core.label, r.core.trafficPercent]));
    expect(traffic.get("v3")).toBe(90);
    expect(traffic.get("v2")).toBe(10);
    expect(traffic.get("v1")).toBe(0);
  });

  it("plans a rollback across a Durable Object lifecycle change as BLOCKED (§9 case 3)", async () => {
    const { impl } = makeDeployments();
    const workload = await workloadByName(impl, "queue-worker");
    const v1 = await releaseByLabel(impl, workload.urn, "v1");

    const plan = await impl.planRelease(workload.urn, v1.urn);
    expect(plan.kind).toBe("rollback");
    expect(plan.blockers.some((b) => /Durable Object/i.test(b))).toBe(true);
    await expect(impl.applyRelease(workload.urn, v1.urn)).rejects.toBeInstanceOf(
      RollbackBlockedError,
    );
  });

  it("flags a lifecycle-carrying target as irreversible, with the reason (§5.4)", async () => {
    const { impl } = makeDeployments();
    const workload = await workloadByName(impl, "queue-worker");
    const v2 = await releaseByLabel(impl, workload.urn, "v2");

    const plan = await impl.planRelease(workload.urn, v2.urn);
    expect(plan.blockers).toEqual([]);
    expect(plan.irreversible).toBe(true);
    expect(plan.irreversibleReasons.join(" ")).toMatch(/permanently blocked/i);
  });

  it("blocks a rollback whose target references a deleted KV namespace (§9 case 4)", async () => {
    const { impl } = makeDeployments();
    const workload = await workloadByName(impl, "api-worker");
    const v1 = await releaseByLabel(impl, workload.urn, "v1");

    const plan = await impl.planRelease(workload.urn, v1.urn);
    expect(plan.blockers.some((b) => /kv_ghost_deleted/.test(b))).toBe(true);
    await expect(impl.applyRelease(workload.urn, v1.urn)).rejects.toBeInstanceOf(
      RollbackBlockedError,
    );
  });

  it("says a split is replaced at 100% before applying, then applies it", async () => {
    const { impl } = makeDeployments();
    const workload = await workloadByName(impl, "api-worker");
    const v2 = await releaseByLabel(impl, workload.urn, "v2");

    const plan = await impl.planRelease(workload.urn, v2.urn);
    expect(plan.kind).toBe("rollback");
    expect(plan.summary[0]).toContain("v3 90% + v2 10% → v2 100%");
    expect(plan.sideEffects.some((s) => /split/.test(s))).toBe(true);
    expect(plan.irreversible).toBe(false);

    await impl.applyRelease(workload.urn, v2.urn);
    const after = await releaseByLabel(impl, workload.urn, "v2");
    expect(after.core.trafficPercent).toBe(100);
  });

  it("env writes go through the settings API preserving secrets and attachments verbatim", async () => {
    const { impl, fake } = makeDeployments();
    const workload = await workloadByName(impl, "api-worker");

    const result = await impl.setEnvVars(workload.urn, [
      { op: "set", key: "API_URL", value: { kind: "literal", value: "https://api2.example.com" } },
      { op: "set", key: "FEATURE_FLAG", value: { kind: "literal", value: "on" } },
    ]);
    // Cloudflare settings changes serve immediately — no drift state.
    expect(result.deployed).toBe(true);
    expect(result.workload.core.env).toContainEqual({
      key: "API_URL",
      value: { kind: "literal", value: "https://api2.example.com" },
    });
    expect(result.workload.core.env).toContainEqual({
      key: "FEATURE_FLAG",
      value: { kind: "literal", value: "on" },
    });
    expect(result.workload.core.env).toContainEqual({
      key: "API_KEY",
      value: { kind: "write_only" },
    });
    // The fake inherits secret values only when the binding is sent back;
    // requestCount > 0 proves the write really went through the API, and
    // the attachments below prove nothing non-env was dropped.
    expect(fake.requestCount).toBeGreaterThan(0);
    const attachments = result.workload.ext[EXT_ATTACHMENTS] as Array<{ name: string }>;
    expect(attachments.map((a) => a.name).sort()).toEqual([
      "CACHE",
      "DB",
      "RenderJob",
      "SESSIONS",
    ]);
  });

  it("refuses to touch a key that is a secret or an attachment binding", async () => {
    const { impl } = makeDeployments();
    const workload = await workloadByName(impl, "api-worker");
    await expect(
      impl.setEnvVars(workload.urn, [
        { op: "set", key: "API_KEY", value: { kind: "literal", value: "leak" } },
      ]),
    ).rejects.toThrow(/dashboard/);
    await expect(
      impl.setEnvVars(workload.urn, [
        { op: "set", key: "CACHE", value: { kind: "literal", value: "x" } },
      ]),
    ).rejects.toThrow(/kv_namespace binding/);
  });
});
