/**
 * Token-bucket rate limiter, created by the engine's instance pool and
 * injected into connector instances. Keyed `${connectorId}:${fingerprint ??
 * accountId}` — vendor limits apply to the vendor's account, so two
 * Provider Accounts sharing a fingerprint share one budget (spec §8.5).
 */

import type { RateLimiter } from "@trusplex/kernel";

export class TokenBucketLimiter implements RateLimiter {
  private tokens: number;
  private readonly capacity: number;
  private readonly refillPerSecond: number;
  private lastRefill: number;
  /** Vendor-imposed pause (Retry-After) — no tokens until this instant. */
  private pausedUntil = 0;

  constructor(capacity = 20, refillPerSecond = 4) {
    this.capacity = capacity;
    this.refillPerSecond = refillPerSecond;
    this.tokens = capacity;
    this.lastRefill = Date.now();
  }

  async acquire(cost = 1): Promise<void> {
    for (;;) {
      this.refill();
      const now = Date.now();
      if (now >= this.pausedUntil && this.tokens >= cost) {
        this.tokens -= cost;
        return;
      }
      const waitForPause = Math.max(0, this.pausedUntil - now);
      const deficit = Math.max(0, cost - this.tokens);
      const waitForTokens = (deficit / this.refillPerSecond) * 1000;
      await sleep(Math.max(waitForPause, waitForTokens, 10));
    }
  }

  reportRetryAfter(ms: number): void {
    this.pausedUntil = Math.max(this.pausedUntil, Date.now() + ms);
  }

  private refill(): void {
    const now = Date.now();
    const elapsed = (now - this.lastRefill) / 1000;
    if (elapsed > 0) {
      this.tokens = Math.min(
        this.capacity,
        this.tokens + elapsed * this.refillPerSecond,
      );
      this.lastRefill = now;
    }
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
