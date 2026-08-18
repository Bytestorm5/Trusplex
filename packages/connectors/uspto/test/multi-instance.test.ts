/**
 * Multi-instance isolation (spec §8.1): two USPTO connections — a studio
 * screening for two clients, each on their own USPTO.gov key so each
 * client's throttle budget is their own — exercised together with zero
 * cross-talk. Same register, same term, different datasets, different
 * answers.
 */

import { describe, expect, it } from "vitest";
import {
  TRADEMARK_SEARCH,
  type TrademarkSearchCapability,
} from "@trusplex/capability-trademark-search";
import { parseUrn } from "@trusplex/kernel";
import uspto from "../src/index.js";
import { FakeUspto, mark } from "./fake-uspto.js";
import { CountingLimiter, makeCtx } from "./support.js";

describe("multi-instance isolation", () => {
  it("two connections, same term, no cross-talk", async () => {
    const fake = new FakeUspto();
    fake.addKey("key-client-a", { marks: [mark("NIMBUS")] });
    fake.addKey("key-client-b", { marks: [mark("HARBOR")] });

    const limiterA = new CountingLimiter();
    const limiterB = new CountingLimiter();
    const a = uspto.create(
      makeCtx({
        accountId: "acct_01clienta",
        token: "key-client-a",
        fetch: fake.fetch,
        limiter: limiterA,
      }),
    );
    const b = uspto.create(
      makeCtx({
        accountId: "acct_02clientb",
        token: "key-client-b",
        fetch: fake.fetch,
        limiter: limiterB,
      }),
    );

    // A USPTO key names no account: both fingerprints are honestly null
    // (spec §8.4) — after a real keyed round-trip each.
    const [fingerprintA, fingerprintB] = await Promise.all([
      a.identify(),
      b.identify(),
    ]);
    expect(fingerprintA).toBeNull();
    expect(fingerprintB).toBeNull();

    const screenA = a.capability(TRADEMARK_SEARCH) as TrademarkSearchCapability;
    const screenB = b.capability(TRADEMARK_SEARCH) as TrademarkSearchCapability;

    const [nimbusA, nimbusB] = await Promise.all([
      screenA.screen({ term: "nimbus", niceClasses: [] }),
      screenB.screen({ term: "nimbus", niceClasses: [] }),
    ]);

    // Same question, different Provider Accounts, different answers — and
    // the URN names whose answer each one is.
    expect(nimbusA.core.status).toBe("hits");
    expect(nimbusB.core.status).toBe("clear");
    expect(nimbusA.urn).not.toBe(nimbusB.urn);
    expect(parseUrn(nimbusA.urn).accountId).toBe("acct_01clienta");
    expect(parseUrn(nimbusB.urn).accountId).toBe("acct_02clientb");

    // Limiters are per instance; neither drew on the other's budget.
    expect(limiterA.acquired).toBeGreaterThan(0);
    expect(limiterB.acquired).toBeGreaterThan(0);
  });

  it("Nice classes narrow the screen per account", async () => {
    const fake = new FakeUspto();
    fake.addKey("key", {
      marks: [
        mark("ORBIT", { internationalClasses: ["009", "042"] }),
        mark("ORBIT FOODS", { internationalClasses: ["030"] }),
      ],
    });
    const instance = uspto.create(
      makeCtx({ accountId: "acct_x", token: "key", fetch: fake.fetch }),
    );
    const search = instance.capability(
      TRADEMARK_SEARCH,
    ) as TrademarkSearchCapability;

    const software = await search.screen({ term: "orbit", niceClasses: [9] });
    expect(software.core.registries[0]!.hits).toBe(1);

    const everywhere = await search.screen({ term: "orbit", niceClasses: [] });
    expect(everywhere.core.registries[0]!.hits).toBe(2);

    // The class filter is part of the question, so it is part of the URN.
    expect(software.urn).not.toBe(everywhere.urn);
  });
});
