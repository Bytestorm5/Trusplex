/** Shared instance-context fakes for connector tests. */

import {
  asAccountId,
  type Clock,
  type FetchLike,
  type InstanceContext,
  type Logger,
  type RateLimiter,
} from "@trusplex/kernel";

/** A clock tests can move — token expiry is time arithmetic, so it needs one. */
export class TickingClock implements Clock {
  private at = Date.UTC(2026, 7, 14, 12, 0, 0);
  now(): number {
    return this.at;
  }
  advance(ms: number): void {
    this.at += ms;
  }
}

export const noopLogger: Logger = {
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
};

export class CountingLimiter implements RateLimiter {
  acquired = 0;
  retryAfterReports: number[] = [];
  async acquire(): Promise<void> {
    this.acquired += 1;
  }
  reportRetryAfter(ms: number): void {
    this.retryAfterReports.push(ms);
  }
}

export function makeCtx(options: {
  accountId: string;
  clientId: string;
  secret: string;
  fetch: FetchLike;
  config?: Record<string, unknown>;
  limiter?: RateLimiter;
  clock?: Clock;
}): InstanceContext {
  return {
    accountId: asAccountId(options.accountId),
    credentials: {
      kind: "key_pair",
      keyId: options.clientId,
      secret: options.secret,
    },
    ...(options.config ? { config: options.config } : {}),
    clock: options.clock ?? new TickingClock(),
    logger: noopLogger,
    rateLimiter: options.limiter ?? new CountingLimiter(),
    fetch: options.fetch,
  };
}
