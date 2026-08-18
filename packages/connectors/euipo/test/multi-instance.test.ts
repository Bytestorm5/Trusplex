/**
 * Multi-instance isolation (spec §8.1): two EUIPO applications — say one
 * production app and one sandbox app, or two clients' apps — exercised
 * together with zero cross-talk: separate token caches, separate
 * fingerprints, separate answers to the same question.
 */

import { describe, expect, it } from "vitest";
import {
  TRADEMARK_SEARCH,
  type TrademarkSearchCapability,
} from "@trusplex/capability-trademark-search";
import { parseUrn } from "@trusplex/kernel";
import euipo from "../src/index.js";
import { FakeEuipo, trademark } from "./fake-euipo.js";
import { CountingLimiter, makeCtx } from "./support.js";

describe("multi-instance isolation", () => {
  it("two applications, same term, no cross-talk", async () => {
    const fake = new FakeEuipo();
    fake.addApp("app-client-a", {
      secret: "secret-a",
      trademarks: [trademark("NIMBUS")],
    });
    fake.addApp("app-client-b", {
      secret: "secret-b",
      trademarks: [trademark("HARBOR")],
    });

    const limiterA = new CountingLimiter();
    const limiterB = new CountingLimiter();
    const a = euipo.create(
      makeCtx({
        accountId: "acct_01clienta",
        clientId: "app-client-a",
        secret: "secret-a",
        fetch: fake.fetch,
        limiter: limiterA,
      }),
    );
    const b = euipo.create(
      makeCtx({
        accountId: "acct_02clientb",
        clientId: "app-client-b",
        secret: "secret-b",
        fetch: fake.fetch,
        limiter: limiterB,
      }),
    );

    // Different vendor-side identities (spec §8.4): host + Client ID.
    const [fingerprintA, fingerprintB] = await Promise.all([
      a.identify(),
      b.identify(),
    ]);
    expect(fingerprintA).toBe("api.euipo.europa.eu/app#app-client-a");
    expect(fingerprintB).toBe("api.euipo.europa.eu/app#app-client-b");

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

    // Each app minted its own token, and neither drew on the other's
    // limiter budget.
    expect(fake.tokenRequests).toBe(2);
    expect(limiterA.acquired).toBeGreaterThan(0);
    expect(limiterB.acquired).toBeGreaterThan(0);
  });

  it("Nice classes narrow the screen", async () => {
    const fake = new FakeEuipo();
    fake.addApp("app", {
      secret: "s",
      trademarks: [
        trademark("ORBIT", { niceClasses: [9, 42] }),
        trademark("ORBIT FOODS", { niceClasses: [30] }),
      ],
    });
    const instance = euipo.create(
      makeCtx({
        accountId: "acct_x",
        clientId: "app",
        secret: "s",
        fetch: fake.fetch,
      }),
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
