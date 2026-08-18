/**
 * EUIPO HTTP client: JSON over the IBM API Connect gateway at
 * api.euipo.europa.eu. Every call carries the Client ID header and a
 * bearer token from auth.ts; a 401 against a cached token is retried
 * exactly once with a fresh token, because "the token aged out" and "the
 * credentials are wrong" are different failures and only the second one
 * should surface.
 *
 * One client per instance — never at module scope (spec §8.1). All egress
 * goes through the engine-injected fetch, and every request passes the
 * fingerprint-keyed rate limiter first (spec §8.5).
 */

import { ProviderError, type InstanceContext } from "@trusplex/kernel";
import type { EuipoAuth } from "./auth.js";
import { mapEuipoError, type EuipoErrorBody } from "./errors.js";

export const EUIPO_API_BASE = "https://api.euipo.europa.eu";

const RETRY_BASE_DELAY_MS = 250;

export class EuipoClient {
  private readonly ctx: InstanceContext;
  private readonly auth: EuipoAuth;
  /** `https://api.euipo.europa.eu`, or the sandbox gateway. */
  readonly apiBaseUrl: string;

  constructor(ctx: InstanceContext, auth: EuipoAuth) {
    this.ctx = ctx;
    this.auth = auth;
    this.apiBaseUrl = trimSlash(
      readString(ctx.config?.["apiBaseUrl"]) ?? EUIPO_API_BASE,
    );
  }

  /** The gateway host — what tells production apart from sandbox in fingerprints. */
  host(): string {
    return new URL(this.apiBaseUrl).host;
  }

  async get<T>(
    path: string,
    query: Record<string, string | number | undefined> = {},
  ): Promise<T> {
    const url = new URL(`${this.apiBaseUrl}${path}`);
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }

    const retries = 3;
    let attempt = 0;
    let refreshed = false;
    for (;;) {
      const bearer = await this.auth.bearer();
      await this.ctx.rateLimiter.acquire();
      let response: Response;
      try {
        response = await this.ctx.fetch(url, {
          headers: {
            accept: "application/json",
            "x-ibm-client-id": this.auth.clientId(),
            authorization: `Bearer ${bearer}`,
          },
          ...(this.ctx.signal ? { signal: this.ctx.signal } : {}),
        });
      } catch (cause) {
        if (attempt >= retries) {
          throw new ProviderError(`EUIPO unreachable: GET ${url}`, { cause });
        }
        await this.backoff(attempt++);
        continue;
      }

      if (response.ok) {
        return (await response.json().catch(() => undefined)) as T;
      }

      if (response.status === 401 && !refreshed) {
        // A cached token can outlive its welcome; one fresh token settles
        // whether this is expiry or genuinely bad credentials.
        refreshed = true;
        this.auth.invalidate();
        continue;
      }

      const retryHeader = response.headers.get("retry-after");
      const retryAfter = retryHeader === null ? Number.NaN : Number(retryHeader);
      if (Number.isFinite(retryAfter) && retryAfter >= 0) {
        this.ctx.rateLimiter.reportRetryAfter(Math.round(retryAfter * 1000));
      }
      if (response.status >= 500 && attempt < retries) {
        await this.backoff(attempt++);
        continue;
      }

      const body = (await response.json().catch(() => undefined)) as
        | EuipoErrorBody
        | undefined;
      throw mapEuipoError(
        response.status,
        response.headers,
        body,
        `GET ${url.pathname}`,
      );
    }
  }

  private backoff(attempt: number): Promise<void> {
    // Deterministic exponential backoff — no jitter, so recorded-fixture
    // tests replay identically (and lint bans Math.random here anyway).
    const delay = RETRY_BASE_DELAY_MS * 2 ** attempt;
    return new Promise((resolve) => setTimeout(resolve, delay));
  }
}

const trimSlash = (value: string): string => value.replace(/\/+$/, "");

const readString = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : undefined;
