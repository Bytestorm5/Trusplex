import { describe, expect, it } from "vitest";
import {
  asAccountId,
  asCapability,
  makeUrn,
  parseUrn,
  isUrn,
  ValidationError,
  AmbiguousTargetError,
  RateLimitError,
  isTrusplexError,
} from "../src/index.js";

describe("resource URNs (spec §7.3)", () => {
  it("round-trips a plain provider id", () => {
    const urn = makeUrn({
      accountId: asAccountId("acct_01J9F3K2Q"),
      capability: asCapability("dns"),
      resourceType: "record",
      providerResourceId: "9f21c0b4e7",
    });
    expect(urn).toBe("trusplex:acct_01J9F3K2Q:dns:record:9f21c0b4e7");
    const parsed = parseUrn(urn);
    expect(parsed.accountId).toBe("acct_01J9F3K2Q");
    expect(parsed.capability).toBe("dns");
    expect(parsed.resourceType).toBe("record");
    expect(parsed.providerResourceId).toBe("9f21c0b4e7");
  });

  it("percent-encodes provider ids containing separators", () => {
    const urn = makeUrn({
      accountId: asAccountId("acct_1"),
      capability: asCapability("domain_registration"),
      resourceType: "domain",
      providerResourceId: "zones/example.com:443",
    });
    expect(urn.split(":")).toHaveLength(5);
    expect(parseUrn(urn).providerResourceId).toBe("zones/example.com:443");
  });

  it("rejects malformed URNs", () => {
    expect(() => parseUrn("trusplex:only:three")).toThrow(ValidationError);
    expect(() => parseUrn("nope:a:dns:record:x")).toThrow(ValidationError);
    expect(isUrn("trusplex:acct_1:dns:record:x")).toBe(true);
    expect(isUrn("garbage")).toBe(false);
  });

  it("rejects capability ids that are not lowercase snake_case", () => {
    expect(() => asCapability("Dns")).toThrow();
    expect(() => asCapability("edge-proxy")).toThrow();
    expect(asCapability("edge_proxy")).toBe("edge_proxy");
  });
});

describe("error taxonomy (spec §5)", () => {
  it("carries codes and raw payloads", () => {
    const err = new RateLimitError("slow down", {
      retryAfterMs: 1200,
      raw: { code: 10000 },
    });
    expect(err.code).toBe("rate_limit");
    expect(err.retryAfterMs).toBe(1200);
    expect(err.raw).toEqual({ code: 10000 });
    expect(isTrusplexError(err)).toBe(true);
  });

  it("AmbiguousTargetError lists every candidate account (spec §8.6)", () => {
    const err = new AmbiguousTargetError("example.com resolves in 2 accounts", [
      { accountId: "acct_1", connectorId: "cloudflare", label: "Cloudflare — Acme Corp" },
      { accountId: "acct_2", connectorId: "cloudflare", label: "Cloudflare — personal" },
    ]);
    expect(err.code).toBe("ambiguous_target");
    expect(err.candidates).toHaveLength(2);
  });
});
