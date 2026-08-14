import { describe, expect, it } from "vitest";
import {
  AuthError,
  ConflictError,
  NotFoundError,
  ProviderError,
  RateLimitError,
  ValidationError,
} from "@trusplex/kernel";
import { DNS, type DnsCapability } from "@trusplex/capability-dns";
import { mapCloudflareError } from "../src/core/errors.js";
import cloudflare from "../src/index.js";
import { FakeCloudflare, loadDataset } from "./fake-cloudflare.js";
import { CountingLimiter, makeCtx } from "./support.js";

describe("vendor → kernel error mapping", () => {
  it("maps by Cloudflare error code first, then HTTP status", () => {
    expect(
      mapCloudflareError(400, { errors: [{ code: 10000, message: "auth" }] }, "x"),
    ).toBeInstanceOf(AuthError);
    expect(
      mapCloudflareError(400, { errors: [{ code: 81044, message: "gone" }] }, "x"),
    ).toBeInstanceOf(NotFoundError);
    expect(
      mapCloudflareError(400, { errors: [{ code: 81057, message: "dupe" }] }, "x"),
    ).toBeInstanceOf(ConflictError);
    expect(mapCloudflareError(401, {}, "x")).toBeInstanceOf(AuthError);
    expect(mapCloudflareError(404, {}, "x")).toBeInstanceOf(NotFoundError);
    expect(mapCloudflareError(422, {}, "x")).toBeInstanceOf(ValidationError);
    expect(mapCloudflareError(500, {}, "x")).toBeInstanceOf(ProviderError);
  });

  it("keeps the untouched vendor payload in raw", () => {
    const body = { success: false, errors: [{ code: 81044, message: "Record does not exist." }] };
    const mapped = mapCloudflareError(404, body, "GET /zones/z/dns_records/r");
    expect(mapped.raw).toEqual(body);
    expect(mapped.message).toContain("Record does not exist.");
  });

  it("bad credentials surface as AuthError through the client", async () => {
    const fake = new FakeCloudflare();
    fake.addToken("good-token", loadDataset("acme"));
    const instance = cloudflare.create(
      makeCtx({ accountId: "acct_x", token: "wrong-token", fetch: fake.fetch }),
    );
    const dns = instance.capability(DNS) as DnsCapability;
    await expect(dns.listZones()).rejects.toBeInstanceOf(AuthError);
  });

  it("429s feed Retry-After into the shared limiter, then map to RateLimitError", async () => {
    const fake = new FakeCloudflare();
    fake.addToken("throttled", loadDataset("acme"));
    fake.throttledTokens.add("throttled");
    const limiter = new CountingLimiter();
    const instance = cloudflare.create(
      makeCtx({
        accountId: "acct_x",
        token: "throttled",
        fetch: fake.fetch,
        limiter,
      }),
    );
    const dns = instance.capability(DNS) as DnsCapability;
    await expect(dns.listZones()).rejects.toBeInstanceOf(RateLimitError);
    // Vendor said Retry-After: 2 — the shared, fingerprint-keyed budget heard it.
    expect(limiter.retryAfterReports).toContain(2000);
  }, 15_000);
});
