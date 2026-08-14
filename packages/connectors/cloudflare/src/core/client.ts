/**
 * Cloudflare v4 HTTP client: retries, pagination, rate-limit cooperation.
 * One client per instance — never at module scope (spec §8.1). All egress
 * goes through the engine-injected fetch.
 */

import {
  ProviderError,
  RateLimitError,
  type InstanceContext,
} from "@trusplex/kernel";
import { authHeaders } from "./auth.js";
import { mapCloudflareError } from "./errors.js";

export const CLOUDFLARE_API_BASE = "https://api.cloudflare.com/client/v4";

export interface CloudflareEnvelope<T> {
  success: boolean;
  errors: Array<{ code?: number; message?: string }>;
  result: T;
  result_info?: {
    page: number;
    per_page: number;
    total_pages: number;
    total_count: number;
  };
}

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  query?: Record<string, string | number | undefined>;
  body?: unknown;
  /** Retry budget for 5xx/429/network failures. */
  retries?: number;
}

const RETRY_BASE_DELAY_MS = 250;

export class CloudflareClient {
  private readonly ctx: InstanceContext;
  private readonly baseUrl: string;

  constructor(ctx: InstanceContext) {
    this.ctx = ctx;
    const override = ctx.config?.["apiBaseUrl"];
    this.baseUrl =
      typeof override === "string" && override.length > 0
        ? override
        : CLOUDFLARE_API_BASE;
  }

  async request<T>(path: string, options: RequestOptions = {}): Promise<CloudflareEnvelope<T>> {
    const { method = "GET", query, body, retries = 3 } = options;
    const url = new URL(`${this.baseUrl}${path}`);
    if (query) {
      for (const [key, value] of Object.entries(query)) {
        if (value !== undefined) url.searchParams.set(key, String(value));
      }
    }

    let attempt = 0;
    // Retry loop: 429 honours Retry-After through the shared limiter (safe
    // for every method — a throttled request was not processed); network
    // failures and 5xx back off exponentially for idempotent methods ONLY.
    // A POST that died mid-flight may have landed: retrying it can create a
    // duplicate record, so it surfaces as ProviderError instead.
    const idempotent = method !== "POST";
    for (;;) {
      await this.ctx.rateLimiter.acquire();
      let response: Response;
      try {
        response = await this.ctx.fetch(url, {
          method,
          headers: {
            "content-type": "application/json",
            ...authHeaders(this.ctx.credentials),
          },
          body: body === undefined ? null : JSON.stringify(body),
          ...(this.ctx.signal ? { signal: this.ctx.signal } : {}),
        });
      } catch (cause) {
        if (!idempotent || attempt >= retries) {
          throw new ProviderError(`Cloudflare unreachable: ${method} ${path}`, {
            cause,
          });
        }
        await this.backoff(attempt++);
        continue;
      }

      const payload = (await response
        .json()
        .catch(() => undefined)) as CloudflareEnvelope<T> | undefined;

      if (response.ok && payload?.success) {
        return payload;
      }

      if (response.status === 429) {
        const retryAfterMs = parseRetryAfter(response.headers.get("retry-after"));
        if (retryAfterMs !== undefined) {
          this.ctx.rateLimiter.reportRetryAfter(retryAfterMs);
        }
        if (attempt < retries) {
          await this.backoff(attempt++);
          continue;
        }
        throw new RateLimitError(`Cloudflare rate limit: ${method} ${path}`, {
          raw: payload,
          ...(retryAfterMs !== undefined ? { retryAfterMs } : {}),
        });
      }

      if (response.status >= 500 && idempotent && attempt < retries) {
        await this.backoff(attempt++);
        continue;
      }

      throw mapCloudflareError(response.status, payload, `${method} ${path}`);
    }
  }

  /** Walks `result_info` pagination and concatenates results. */
  async paginate<T>(
    path: string,
    query: Record<string, string | number | undefined> = {},
  ): Promise<{ results: T[]; raws: CloudflareEnvelope<T[]>[] }> {
    const results: T[] = [];
    const raws: CloudflareEnvelope<T[]>[] = [];
    let page = 1;
    for (;;) {
      const envelope = await this.request<T[]>(path, {
        query: { ...query, page, per_page: 100 },
      });
      results.push(...envelope.result);
      raws.push(envelope);
      const info = envelope.result_info;
      if (!info || page >= info.total_pages) break;
      page += 1;
    }
    return { results, raws };
  }

  private backoff(attempt: number): Promise<void> {
    // Deterministic exponential backoff — no jitter, so recorded-fixture
    // tests replay identically (and lint bans Math.random here anyway).
    const delay = RETRY_BASE_DELAY_MS * 2 ** attempt;
    return new Promise((resolve) => setTimeout(resolve, delay));
  }
}

function parseRetryAfter(header: string | null): number | undefined {
  if (!header) return undefined;
  const seconds = Number(header);
  return Number.isFinite(seconds) && seconds >= 0
    ? Math.round(seconds * 1000)
    : undefined;
}
