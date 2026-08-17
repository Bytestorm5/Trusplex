/**
 * Recorded public status sources: two Statuspage-shaped pages and two
 * Downdetector company pages, one healthy and one disrupted of each. This
 * is the "recorded cassette" layer for PR CI (spec §10).
 */

import { readFileSync } from "node:fs";
import {
  asAccountId,
  type Clock,
  type FetchLike,
  type InstanceContext,
  type Logger,
  type RateLimiter,
} from "@trusplex/kernel";

const fixture = (name: string): string =>
  readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

const json = (body: string) =>
  new Response(body, {
    status: 200,
    headers: { "content-type": "application/json" },
  });
const html = (body: string) =>
  new Response(body, { status: 200, headers: { "content-type": "text/html" } });
const notFound = () =>
  new Response("<html><body>Not found</body></html>", { status: 404 });

export class FakeStatusSources {
  requestCount = 0;
  readonly requestedUrls: string[] = [];

  readonly fetch: FetchLike = async (input) => {
    this.requestCount += 1;
    const url = new URL(
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url,
    );
    this.requestedUrls.push(url.href);

    if (url.host === "status.acme.dev" && url.pathname === "/api/v2/summary.json") {
      return json(fixture("statuspage-acme.json"));
    }
    if (
      url.host === "status.umbrella.example" &&
      url.pathname === "/api/v2/summary.json"
    ) {
      return json(fixture("statuspage-umbrella.json"));
    }
    // A page that only exposes the rollup: summary 404s, status.json answers.
    if (url.host === "status.rollup.example") {
      if (url.pathname === "/api/v2/summary.json") return notFound();
      if (url.pathname === "/api/v2/status.json") {
        return json(
          JSON.stringify({
            page: { name: "Rollup Only", url: "https://status.rollup.example" },
            status: { indicator: "minor", description: "Degraded Performance" },
          }),
        );
      }
    }
    if (url.host === "downdetector.com") {
      if (url.pathname === "/status/acme/") return html(fixture("downdetector-acme.html"));
      if (url.pathname === "/status/umbrella/") {
        return html(fixture("downdetector-umbrella.html"));
      }
      return notFound();
    }
    return notFound();
  };
}

export const fixedClock: Clock = { now: () => Date.UTC(2026, 7, 14, 12, 0, 0) };

export const noopLogger: Logger = {
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
};

export class CountingLimiter implements RateLimiter {
  acquired = 0;
  async acquire(): Promise<void> {
    this.acquired += 1;
  }
  reportRetryAfter(): void {}
}

export function makeCtx(options: {
  accountId: string;
  fetch: FetchLike;
  limiter?: RateLimiter;
}): InstanceContext {
  return {
    accountId: asAccountId(options.accountId),
    credentials: { kind: "none" },
    clock: fixedClock,
    logger: noopLogger,
    rateLimiter: options.limiter ?? new CountingLimiter(),
    fetch: options.fetch,
  };
}
