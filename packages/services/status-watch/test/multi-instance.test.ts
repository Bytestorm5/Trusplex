/**
 * Multi-instance isolation (spec §8.1). The watcher is in-house and
 * stateless, but the contract is the same as for any connector: two
 * instances, separate limiters, zero cross-talk — this is what catches
 * accidental module state later.
 */

import { describe, expect, it } from "vitest";
import { parseUrn } from "@trusplex/kernel";
import {
  SERVICE_STATUS,
  type ServiceStatusCapability,
} from "@trusplex/capability-service-status";
import statusWatchService from "../src/index.js";
import {
  CountingLimiter,
  FakeStatusSources,
  makeCtx,
} from "./fake-status-sources.js";

describe("multi-instance isolation", () => {
  it("two instances, same target, distinct URNs and limiters", async () => {
    const fake = new FakeStatusSources();
    const limiterA = new CountingLimiter();
    const limiterB = new CountingLimiter();
    const a = statusWatchService.create(
      makeCtx({ accountId: "acct_01a", fetch: fake.fetch, limiter: limiterA }),
    );
    const b = statusWatchService.create(
      makeCtx({ accountId: "acct_02b", fetch: fake.fetch, limiter: limiterB }),
    );

    const watchA = a.capability(SERVICE_STATUS) as ServiceStatusCapability;
    const watchB = b.capability(SERVICE_STATUS) as ServiceStatusCapability;

    const [statusA, statusB] = await Promise.all([
      watchA.currentStatus("downdetector:acme"),
      watchB.currentStatus("downdetector:acme"),
    ]);

    expect(statusA.core).toEqual(statusB.core);
    expect(statusA.urn).not.toBe(statusB.urn);
    expect(parseUrn(statusA.urn).accountId).toBe("acct_01a");
    expect(parseUrn(statusB.urn).accountId).toBe("acct_02b");

    expect(limiterA.acquired).toBe(1);
    expect(limiterB.acquired).toBe(1);
  });
});
