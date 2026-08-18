/**
 * Vendor → kernel error mapping, the OAuth token lifecycle, and the
 * screen's honesty under failure: rejected credentials propagate as
 * AuthError (a broken Connection must surface), while a throttled or
 * unavailable register degrades to `unknown` — never to a fabricated
 * `clear` (capability schema).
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
import { mapEuipoError } from "../src/core/errors.js";
import euipo from "../src/index.js";
import { FakeEuipo, trademark } from "./fake-euipo.js";
import { CountingLimiter, TickingClock, makeCtx } from "./support.js";

const emptyHeaders = new Headers();

const searchOf = (fake: FakeEuipo, accountId: string, clock?: TickingClock) => {
  const instance = euipo.create(
    makeCtx({
      accountId,
      clientId: "app",
      secret: "s",
      fetch: fake.fetch,
      ...(clock ? { clock } : {}),
    }),
  );
  return instance.capability(TRADEMARK_SEARCH) as TrademarkSearchCapability;
};

describe("vendor → kernel error mapping", () => {
  it("maps HTTP status into the kernel taxonomy", () => {
    expect(mapEuipoError(401, emptyHeaders, {}, "x")).toBeInstanceOf(AuthError);
    expect(mapEuipoError(400, emptyHeaders, {}, "x")).toBeInstanceOf(
      ValidationError,
    );
    expect(mapEuipoError(404, emptyHeaders, {}, "x")).toBeInstanceOf(
      NotFoundError,
    );
    expect(mapEuipoError(429, emptyHeaders, {}, "x")).toBeInstanceOf(
      RateLimitError,
    );
    expect(mapEuipoError(500, emptyHeaders, {}, "x")).toBeInstanceOf(
      ProviderError,
    );
  });

  it("tells a throttling 403 from an unsubscribed 403 by Retry-After", () => {
    const throttled = mapEuipoError(
      403,
      new Headers({ "retry-after": "9" }),
      {},
      "x",
    );
    expect(throttled).toBeInstanceOf(RateLimitError);
    expect((throttled as RateLimitError).retryAfterMs).toBe(9000);
    const unsubscribed = mapEuipoError(403, emptyHeaders, {}, "x");
    expect(unsubscribed).toBeInstanceOf(AuthError);
    expect(unsubscribed.message).toMatch(/subscri/);
  });

  it("reads both gateway and RFC 7807 error dialects, keeping raw", () => {
    const gateway = { httpMessage: "Unauthorized" };
    expect(mapEuipoError(401, emptyHeaders, gateway, "x").message).toContain(
      "Unauthorized",
    );
    const problem = { title: "Bad query", detail: "unparsable RSQL" };
    const mapped = mapEuipoError(400, emptyHeaders, problem, "x");
    expect(mapped.message).toContain("unparsable RSQL");
    expect((mapped as ValidationError).raw).toEqual(problem);
  });
});

describe("token lifecycle", () => {
  it("one token serves many screens", async () => {
    const fake = new FakeEuipo();
    fake.addApp("app", { secret: "s", trademarks: [trademark("ACME")] });
    const search = searchOf(fake, "acct_x");
    await search.screen({ term: "acme", niceClasses: [] });
    await search.screen({ term: "harbor", niceClasses: [] });
    expect(fake.tokenRequests).toBe(1);
  });

  it("a token revoked vendor-side is replaced once, transparently", async () => {
    const fake = new FakeEuipo();
    fake.addApp("app", { secret: "s", trademarks: [trademark("ACME")] });
    const search = searchOf(fake, "acct_x");
    await search.screen({ term: "acme", niceClasses: [] });
    fake.expireAllTokens();
    const screen = await search.screen({ term: "acme", niceClasses: [] });
    expect(screen.core.status).toBe("hits");
    expect(fake.tokenRequests).toBe(2);
  });

  it("a token near expiry is refreshed by the clock, not by a 401", async () => {
    const fake = new FakeEuipo();
    fake.addApp("app", { secret: "s", trademarks: [trademark("ACME")] });
    const clock = new TickingClock();
    const search = searchOf(fake, "acct_x", clock);
    await search.screen({ term: "acme", niceClasses: [] });
    // The fake issues 3600s tokens; the connector refreshes 30s early.
    clock.advance(3_595_000);
    await search.screen({ term: "acme", niceClasses: [] });
    expect(fake.tokenRequests).toBe(2);
  });

  it("rejected client credentials fail identify — at connect time", async () => {
    const fake = new FakeEuipo();
    fake.addApp("app", { secret: "right", trademarks: [] });
    const instance = euipo.create(
      makeCtx({
        accountId: "acct_x",
        clientId: "app",
        secret: "wrong",
        fetch: fake.fetch,
      }),
    );
    await expect(instance.identify()).rejects.toBeInstanceOf(AuthError);
  });

  it("rejected client credentials propagate through screen", async () => {
    const fake = new FakeEuipo();
    const search = searchOf(fake, "acct_x");
    await expect(
      search.screen({ term: "acme", niceClasses: [] }),
    ).rejects.toBeInstanceOf(AuthError);
  });
});

describe("screen honesty under failure", () => {
  it("throttling degrades to unknown, feeding Retry-After into the limiter", async () => {
    const fake = new FakeEuipo();
    fake.addApp("app", { secret: "s", trademarks: [trademark("ACME")] });
    fake.throttledClients.add("app");
    const limiter = new CountingLimiter();
    const instance = euipo.create(
      makeCtx({
        accountId: "acct_x",
        clientId: "app",
        secret: "s",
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
    expect(limiter.retryAfterReports).toContain(11_000);
  });

  it("a register outage degrades to unknown after retries", async () => {
    const fake = new FakeEuipo();
    fake.addApp("app", { secret: "s", trademarks: [trademark("ACME")] });
    fake.apiDown = true;
    const search = searchOf(fake, "acct_x");
    const screen = await search.screen({ term: "acme", niceClasses: [] });
    expect(screen.core.status).toBe("unknown");
    expect(screen.core.registries[0]!.hits).toBeNull();
    // The deep link survives the outage — a human can still go look.
    expect(screen.core.registries[0]!.url).toContain("eSearch");
  });

  it("rejects an unscreenable query before any provider call", async () => {
    const fake = new FakeEuipo();
    fake.addApp("app", { secret: "s", trademarks: [] });
    const search = searchOf(fake, "acct_x");
    await expect(
      search.screen({ term: "", niceClasses: [] }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(fake.requests).toHaveLength(0);
  });
});
