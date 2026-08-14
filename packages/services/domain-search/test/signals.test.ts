import { describe, expect, it } from "vitest";
import {
  asAccountId,
  type Clock,
  type Logger,
  type RateLimiter,
} from "@trusplex/kernel";
import {
  DOMAIN_SEARCH,
  type DomainSearchCapability,
} from "@trusplex/capability-domain-search";
import domainSearchService from "../src/index.js";
import { makeFakeRegistryFetch, type FakeWorld } from "./fake-registries.js";

const clock: Clock = { now: () => Date.UTC(2026, 7, 14, 12, 0, 0) };
const logger: Logger = { debug() {}, info() {}, warn() {}, error() {} };
const limiter: RateLimiter = { acquire: async () => {}, reportRetryAfter() {} };

function make(world: FakeWorld, config?: Record<string, unknown>) {
  const instance = domainSearchService.create({
    accountId: asAccountId("acct_search"),
    credentials: { kind: "none" },
    ...(config ? { config } : {}),
    clock,
    logger,
    rateLimiter: limiter,
    fetch: makeFakeRegistryFetch(world),
  });
  return instance.capability(DOMAIN_SEARCH) as DomainSearchCapability;
}

describe("rdap availability", () => {
  it("carries the registry expiry for registered names", async () => {
    const search = make({
      registered: new Map([["example.com", { expiresAt: "2027-01-14T00:00:00Z" }]]),
      delegated: new Set(),
    });
    const signal = await search.checkAvailability("Example.COM");
    expect(signal.core.verdict).toBe("registered");
    expect(signal.core.confidence).toBe("authoritative");
    expect(signal.core.expiresAt).toBe("2027-01-14T00:00:00Z");
  });

  it("answers unknown for TLDs missing from the bootstrap", async () => {
    const search = make({ registered: new Map(), delegated: new Set() });
    const signal = await search.checkAvailability("some-name.xyz");
    expect(signal.core.verdict).toBe("unknown");
    expect(signal.core.detail).toContain("no RDAP service");
  });
});

describe("web presence", () => {
  it("reports delegation and resolution observations", async () => {
    const search = make({
      registered: new Map(),
      delegated: new Set(["example.com"]),
    });
    const presence = await search.webPresence("example.com");
    expect(presence.core.hasPresence).toBe(true);
    expect(presence.core.observations.join(" ")).toContain("NS delegation");
  });
});

describe("trademark screening", () => {
  it("is honest about having no data source", async () => {
    const search = make({ registered: new Map(), delegated: new Set() });
    const tm = await search.trademark("trusplex");
    expect(tm.core.status).toBe("unchecked");
    expect(tm.core.registries.length).toBeGreaterThan(0);
    expect(tm.core.registries.every((r) => r.url)).toBe(true);
  });

  it("uses a configured source and reports hits", async () => {
    const config = { trademarkApiUrl: "https://trademarks.internal.test/search" };
    const search = make({ registered: new Map(), delegated: new Set() }, config);
    const clear = await search.trademark("trusplex");
    expect(clear.core.status).toBe("clear");
    const hits = await search.trademark("encumbered");
    expect(hits.core.status).toBe("hits");
  });
});

describe("suggest", () => {
  it("respects user TLD order and the limit", async () => {
    const search = make({ registered: new Map(), delegated: new Set() });
    const candidates = await search.suggest({
      base: "trusplex",
      tlds: ["dev", "com"],
      variants: true,
      limit: 5,
    });
    expect(candidates).toHaveLength(5);
    expect(candidates[0]!.domain).toBe("trusplex.dev");
    expect(candidates[1]!.domain).toBe("trusplex.com");
    expect(candidates.every((c, i, all) => all.findIndex((x) => x.domain === c.domain) === i)).toBe(true);
  });
});
