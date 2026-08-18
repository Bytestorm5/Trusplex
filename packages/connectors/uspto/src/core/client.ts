/**
 * USPTO HTTP client. Two bases, one register:
 *
 * - The enterprise gateway (tsdrapi.uspto.gov) is where the USPTO.gov API
 *   key is enforced — it serves case status by serial number and is the
 *   only endpoint that can say "this key works" (identify.ts uses it).
 * - The search system (tmsearch.uspto.gov) is the register's own term
 *   index — the same backend the official Trademark Search UI queries. Its
 *   query surface is POST-shaped but strictly read-only, so retries are
 *   as safe as any GET.
 *
 * One client per instance — never at module scope (spec §8.1). All egress
 * goes through the engine-injected fetch, and every request passes the
 * fingerprint-keyed rate limiter first (spec §8.5).
 */

import { ProviderError, type InstanceContext } from "@trusplex/kernel";
import { apiKeyHeaders } from "./auth.js";
import { mapUsptoError, type UsptoErrorBody } from "./errors.js";

export const USPTO_GATEWAY_BASE = "https://tsdrapi.uspto.gov";
export const USPTO_SEARCH_BASE = "https://tmsearch.uspto.gov";

const RETRY_BASE_DELAY_MS = 250;

interface RequestOptions {
  method?: "GET" | "POST";
  body?: unknown;
  retries?: number;
}

export class UsptoClient {
  private readonly ctx: InstanceContext;
  /** The keyed enterprise gateway — `https://tsdrapi.uspto.gov`. */
  readonly gatewayBaseUrl: string;
  /** The register's search system — `https://tmsearch.uspto.gov`. */
  readonly searchBaseUrl: string;

  constructor(ctx: InstanceContext) {
    this.ctx = ctx;
    this.gatewayBaseUrl = trimSlash(
      readString(ctx.config?.["gatewayBaseUrl"]) ?? USPTO_GATEWAY_BASE,
    );
    this.searchBaseUrl = trimSlash(
      readString(ctx.config?.["searchBaseUrl"]) ?? USPTO_SEARCH_BASE,
    );
  }

  /** A keyed GET against the enterprise gateway. */
  gatewayGet<T>(path: string): Promise<T> {
    return this.request<T>(`${this.gatewayBaseUrl}${path}`, {});
  }

  /**
   * A query against the register's search system. POST is the verb its API
   * takes, but the operation is a pure read — no state changes vendor-side
   * — so network failures and 5xx retry exactly like a GET.
   */
  search<T>(path: string, query: unknown): Promise<T> {
    return this.request<T>(`${this.searchBaseUrl}${path}`, {
      method: "POST",
      body: query,
    });
  }

  private async request<T>(url: string, options: RequestOptions): Promise<T> {
    const { method = "GET", body, retries = 3 } = options;
    let attempt = 0;
    for (;;) {
      await this.ctx.rateLimiter.acquire();
      let response: Response;
      try {
        response = await this.ctx.fetch(url, {
          method,
          headers: {
            ...apiKeyHeaders(this.ctx.credentials),
            ...(body === undefined
              ? {}
              : { "content-type": "application/json" }),
          },
          body: body === undefined ? null : JSON.stringify(body),
          ...(this.ctx.signal ? { signal: this.ctx.signal } : {}),
        });
      } catch (cause) {
        if (attempt >= retries) {
          throw new ProviderError(`USPTO unreachable: ${method} ${url}`, {
            cause,
          });
        }
        await this.backoff(attempt++);
        continue;
      }

      if (response.ok) {
        return (await response.json().catch(() => undefined)) as T;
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

      const errorBody = (await response.json().catch(() => undefined)) as
        | UsptoErrorBody
        | undefined;
      throw mapUsptoError(
        response.status,
        response.headers,
        errorBody,
        `${method} ${url}`,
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
