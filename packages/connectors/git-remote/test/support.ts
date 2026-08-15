/** Shared instance-context fakes for connector tests. */

import {
  asAccountId,
  type Clock,
  type FetchLike,
  type InstanceContext,
  type Logger,
  type RateLimiter,
} from "@trusplex/kernel";

export const fixedClock: Clock = { now: () => Date.UTC(2026, 7, 14, 12, 0, 0) };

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
  /** Omitted entirely for a public remote — the credential is optional. */
  token?: string;
  fetch: FetchLike;
  config?: Record<string, unknown>;
  limiter?: RateLimiter;
}): InstanceContext {
  return {
    accountId: asAccountId(options.accountId),
    credentials:
      options.token === undefined
        ? { kind: "none" }
        : { kind: "api_token", token: options.token },
    ...(options.config ? { config: options.config } : {}),
    clock: fixedClock,
    logger: noopLogger,
    rateLimiter: options.limiter ?? new CountingLimiter(),
    fetch: options.fetch,
  };
}
