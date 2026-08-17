/**
 * A deterministic handshake: per-hostname recorded certificates instead of
 * listening sockets. This is the "recorded cassette" layer for PR CI
 * (spec §10) — the real dial is exercised by the nightly, not here.
 */

import {
  asAccountId,
  type Clock,
  type FetchLike,
  type InstanceContext,
  type Logger,
  ProviderError,
  type RateLimiter,
} from "@trusplex/kernel";
import type { TlsProbe, TlsProbeAnswer } from "../src/index.js";

export const fixedClock: Clock = { now: () => Date.UTC(2026, 7, 17, 12, 0, 0) };

export const certificateFixture = (
  overrides: Partial<TlsProbeAnswer> = {},
): TlsProbeAnswer => ({
  subject: "acme.dev",
  issuer: "Let's Encrypt",
  altNames: ["acme.dev", "*.acme.dev"],
  notBefore: "2026-07-01T00:00:00.000Z",
  notAfter: "2026-09-29T00:00:00.000Z",
  chainTrusted: true,
  trustError: null,
  raw: { fixture: true },
  ...overrides,
});

export class FakeProbe implements TlsProbe {
  dialCount = 0;
  readonly dialled: string[] = [];
  readonly answers = new Map<string, TlsProbeAnswer>();

  serve(host: string, answer: TlsProbeAnswer): void {
    this.answers.set(host, answer);
  }

  async inspect(host: string, port: number): Promise<TlsProbeAnswer> {
    this.dialCount += 1;
    this.dialled.push(`${host}:${port}`);
    const answer = this.answers.get(host);
    if (!answer) {
      throw new ProviderError(`TLS handshake with ${host}:${port} failed: ECONNREFUSED`);
    }
    return answer;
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
  async acquire(): Promise<void> {
    this.acquired += 1;
  }
  reportRetryAfter(): void {}
}

/** No HTTP leaves this suite — the probe is the only egress. */
const noFetch: FetchLike = async () => new Response("{}", { status: 599 });

export function makeCtx(options: {
  accountId: string;
  limiter?: RateLimiter;
}): InstanceContext {
  return {
    accountId: asAccountId(options.accountId),
    credentials: { kind: "none" },
    clock: fixedClock,
    logger: noopLogger,
    rateLimiter: options.limiter ?? new CountingLimiter(),
    fetch: noFetch,
  };
}
