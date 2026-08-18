/**
 * Multi-instance isolation (spec §8.1): two instances with different
 * credentials, exercised together, with zero cross-talk. This catches
 * accidental module state that a single-instance conformance run cannot.
 * Both accounts hold a zone for example.com — the §12 acceptance case.
 */

import { describe, expect, it } from "vitest";
import { DNS, type DnsCapability } from "@trusplex/capability-dns";
import {
  SERVICE_DEPLOYMENT,
  type ServiceDeploymentCapability,
} from "@trusplex/capability-service-deployment";
import { parseUrn } from "@trusplex/kernel";
import cloudflare from "../src/index.js";
import { FakeCloudflare, loadDataset } from "./fake-cloudflare.js";
import { CountingLimiter, makeCtx } from "./support.js";

describe("multi-instance isolation", () => {
  it("two accounts, same apex zone, no cross-talk", async () => {
    const fake = new FakeCloudflare();
    fake.addToken("token-acme", loadDataset("acme"));
    fake.addToken("token-personal", loadDataset("personal"));

    const limiterA = new CountingLimiter();
    const limiterB = new CountingLimiter();
    const a = cloudflare.create(
      makeCtx({
        accountId: "acct_01acme",
        token: "token-acme",
        fetch: fake.fetch,
        limiter: limiterA,
      }),
    );
    const b = cloudflare.create(
      makeCtx({
        accountId: "acct_02personal",
        token: "token-personal",
        fetch: fake.fetch,
        limiter: limiterB,
      }),
    );

    // Different vendor-side identities (spec §8.4).
    const [fpA, fpB] = await Promise.all([a.identify(), b.identify()]);
    expect(fpA).toBe("023e105f4ecef8ad9ca31a8372d0c353");
    expect(fpB).toBe("8f9c7b6a5d4e3f2a1b0c9d8e7f6a5b4c");
    expect(fpA).not.toBe(fpB);

    const dnsA = a.capability(DNS) as DnsCapability;
    const dnsB = b.capability(DNS) as DnsCapability;

    // Both hold example.com; the zones are distinct resources in distinct accounts.
    const [zoneA, zoneB] = await Promise.all([
      dnsA.findZone("example.com"),
      dnsB.findZone("example.com"),
    ]);
    expect(zoneA).not.toBeNull();
    expect(zoneB).not.toBeNull();
    expect(zoneA!.urn).not.toBe(zoneB!.urn);
    expect(parseUrn(zoneA!.urn).accountId).toBe("acct_01acme");
    expect(parseUrn(zoneB!.urn).accountId).toBe("acct_02personal");

    // Interleaved writes: create in A, then read both. B must be untouched.
    const before = (await dnsB.listRecords(zoneB!.urn)).length;
    await dnsA.createRecord(zoneA!.urn, {
      name: "isolated.example.com",
      type: "TXT",
      content: "written-via-A",
    });
    const afterA = await dnsA.listRecords(zoneA!.urn);
    const afterB = await dnsB.listRecords(zoneB!.urn);
    expect(afterA.some((r) => r.core.content === "written-via-A")).toBe(true);
    expect(afterB.length).toBe(before);
    expect(afterB.some((r) => r.core.content === "written-via-A")).toBe(false);

    // A cannot execute a URN minted for B (spec §7.3).
    await expect(dnsA.listRecords(zoneB!.urn)).rejects.toThrow(
      /refusing cross-account execution/,
    );

    // Deployments isolate the same way: each account sees only its own
    // Workers, and a workload URN minted for B cannot execute against A.
    const deployA = a.capability(SERVICE_DEPLOYMENT) as ServiceDeploymentCapability;
    const deployB = b.capability(SERVICE_DEPLOYMENT) as ServiceDeploymentCapability;
    const [workloadsA, workloadsB] = await Promise.all([
      deployA.listWorkloads(),
      deployB.listWorkloads(),
    ]);
    expect(workloadsA.map((w) => w.core.name).sort()).toEqual([
      "api-worker",
      "queue-worker",
    ]);
    expect(workloadsB.map((w) => w.core.name)).toEqual(["hobby-worker"]);
    await expect(deployA.getWorkload(workloadsB[0]!.urn)).rejects.toThrow(
      /refusing cross-account execution/,
    );

    // Each instance drew from its own injected limiter (spec §8.5 wiring).
    expect(limiterA.acquired).toBeGreaterThan(0);
    expect(limiterB.acquired).toBeGreaterThan(0);
  });
});
