/**
 * Vendor → kernel error mapping, and the screen's honesty under failure:
 * a refused key propagates as AuthError (a broken Connection must surface),
 * while a throttled or unavailable register degrades to `unknown` — never
 * to a fabricated `clear` (capability schema).
 */

import { describe, expect, it } from "vitest";
import {
  AuthError,
  NotFoundError,
  ProviderError,
  RateLimitError,
  ValidationError,
} from "@trusplex/kernel";
import {
  TRADEMARK_SEARCH,
  type TrademarkSearchCapability,
} from "@trusplex/capability-trademark-search";
import { mapUsptoError } from "../src/core/errors.js";
import uspto from "../src/index.js";
import { FakeUspto, mark } from "./fake-uspto.js";
import { CountingLimiter, makeCtx } from "./support.js";

const emptyHeaders = new Headers();

describe("vendor → kernel error mapping", () => {
  it("maps HTTP status into the kernel taxonomy", () => {
    expect(mapUsptoError(401, emptyHeaders, {}, "x")).toBeInstanceOf(AuthError);
    expect(mapUsptoError(400, emptyHeaders, {}, "x")).toBeInstanceOf(
      ValidationError,
    );
    expect(mapUsptoError(404, emptyHeaders, {}, "x")).toBeInstanceOf(
      NotFoundError,
    );
    expect(mapUsptoError(429, emptyHeaders, {}, "x")).toBeInstanceOf(
      RateLimitError,
    );
    expect(mapUsptoError(500, emptyHeaders, {}, "x")).toBeInstanceOf(
      ProviderError,
    );
  });

  it("tells a throttling 403 from a refused-key 403 by Retry-After", () => {
    const throttled = mapUsptoError(
      403,
      new Headers({ "retry-after": "9" }),
      {},
      "x",
    );
    expect(throttled).toBeInstanceOf(RateLimitError);
    expect((throttled as RateLimitError).retryAfterMs).toBe(9000);
    expect(mapUsptoError(403, emptyHeaders, {}, "x")).toBeInstanceOf(AuthError);
  });

  it("keeps the untouched vendor payload in raw", () => {
    const body = { message: "Invalid API key" };
    const mapped = mapUsptoError(401, emptyHeaders, body, "GET /probe");
    expect((mapped as AuthError).raw).toEqual(body);
    expect(mapped.message).toContain("Invalid API key");
  });

  it("a refused key fails identify — at connect time, not first screen", async () => {
    const fake = new FakeUspto();
    fake.addKey("good-key", { marks: [] });
    const instance = uspto.create(
      makeCtx({ accountId: "acct_x", token: "wrong-key", fetch: fake.fetch }),
    );
    await expect(instance.identify()).rejects.toBeInstanceOf(AuthError);
  });

  it("a refused key propagates through screen — a broken Connection surfaces", async () => {
    const fake = new FakeUspto();
    const instance = uspto.create(
      makeCtx({ accountId: "acct_x", token: "wrong-key", fetch: fake.fetch }),
    );
    const search = instance.capability(
      TRADEMARK_SEARCH,
    ) as TrademarkSearchCapability;
    await expect(
      search.screen({ term: "acme", niceClasses: [] }),
    ).rejects.toBeInstanceOf(AuthError);
  });

  it("throttling degrades to unknown, feeding Retry-After into the limiter", async () => {
    const fake = new FakeUspto();
    fake.addKey("throttled", { marks: [mark("ACME")] });
    fake.throttledKeys.add("throttled");
    const limiter = new CountingLimiter();
    const instance = uspto.create(
      makeCtx({
        accountId: "acct_x",
        token: "throttled",
        fetch: fake.fetch,
        limiter,
      }),
    );
    const search = instance.capability(
      TRADEMARK_SEARCH,
    ) as TrademarkSearchCapability;
    const screen = await search.screen({ term: "acme", niceClasses: [] });
    // Throttled is "the register could not answer" — never `clear`.
    expect(screen.core.status).toBe("unknown");
    expect(screen.core.registries[0]!.hits).toBeNull();
    expect(screen.core.note).toMatch(/did not answer/);
    expect(limiter.retryAfterReports).toContain(7000);
  });

  it("a register outage degrades to unknown after retries", async () => {
    const fake = new FakeUspto();
    fake.addKey("key", { marks: [mark("ACME")] });
    fake.searchDown = true;
    const instance = uspto.create(
      makeCtx({ accountId: "acct_x", token: "key", fetch: fake.fetch }),
    );
    const search = instance.capability(
      TRADEMARK_SEARCH,
    ) as TrademarkSearchCapability;
    const screen = await search.screen({ term: "acme", niceClasses: [] });
    expect(screen.core.status).toBe("unknown");
    expect(screen.core.registries[0]!.hits).toBeNull();
    // The deep link survives the outage — a human can still go look.
    expect(screen.core.registries[0]!.url).toContain("search-results");
  });

  it("rejects an unscreenable query before any provider call", async () => {
    const fake = new FakeUspto();
    fake.addKey("key", { marks: [] });
    const instance = uspto.create(
      makeCtx({ accountId: "acct_x", token: "key", fetch: fake.fetch }),
    );
    const search = instance.capability(
      TRADEMARK_SEARCH,
    ) as TrademarkSearchCapability;
    await expect(
      search.screen({ term: "", niceClasses: [] }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(fake.requests).toHaveLength(0);
  });
});
