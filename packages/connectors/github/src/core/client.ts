/**
 * GitHub HTTP client: REST with Link-header pagination, plus raw fetches
 * for the Git wire protocol (which is not JSON and not REST, and must not
 * be forced through a JSON envelope).
 *
 * One client per instance — never at module scope (spec §8.1). All egress
 * goes through the engine-injected fetch, and every request passes the
 * fingerprint-keyed rate limiter first (spec §8.5).
 */

import {
  ProviderError,
  type InstanceContext,
} from "@trusplex/kernel";
import { gitHeaders, restHeaders } from "./auth.js";
import { mapGitHubError, type GitHubErrorBody } from "./errors.js";

export const GITHUB_API_BASE = "https://api.github.com";
export const GITHUB_WEB_BASE = "https://github.com";

const RETRY_BASE_DELAY_MS = 250;
const PER_PAGE = 100;
/** A runaway `Link: rel="next"` chain is a vendor bug, not a reason to hang. */
const MAX_PAGES = 100;

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  query?: Record<string, string | number | undefined>;
  body?: unknown;
  retries?: number;
}

export class GitHubClient {
  private readonly ctx: InstanceContext;
  /** `https://api.github.com`, or `https://ghe.example.com/api/v3`. */
  readonly apiBaseUrl: string;
  /** `https://github.com`, or the GHES web host — where clone URLs live. */
  readonly webBaseUrl: string;

  constructor(ctx: InstanceContext) {
    this.ctx = ctx;
    this.apiBaseUrl = trimSlash(
      readString(ctx.config?.["apiBaseUrl"]) ?? GITHUB_API_BASE,
    );
    this.webBaseUrl = trimSlash(
      readString(ctx.config?.["webBaseUrl"]) ?? GITHUB_WEB_BASE,
    );
  }

  /** The host used for fingerprints and for telling two GHES instances apart. */
  host(): string {
    return new URL(this.apiBaseUrl).host;
  }

  async request<T>(
    path: string,
    options: RequestOptions = {},
  ): Promise<{ body: T; response: Response }> {
    const { method = "GET", query, body, retries = 3 } = options;
    const url = new URL(
      path.startsWith("http") ? path : `${this.apiBaseUrl}${path}`,
    );
    if (query) {
      for (const [key, value] of Object.entries(query)) {
        if (value !== undefined) url.searchParams.set(key, String(value));
      }
    }

    let attempt = 0;
    // Retries cover network failures and 5xx for idempotent methods only: a
    // POST that died mid-flight may have landed, and a duplicate write is
    // worse than a surfaced error.
    const idempotent = method === "GET";
    for (;;) {
      await this.ctx.rateLimiter.acquire();
      let response: Response;
      try {
        response = await this.ctx.fetch(url, {
          method,
          headers: {
            ...restHeaders(this.ctx.credentials),
            ...(body === undefined ? {} : { "content-type": "application/json" }),
          },
          body: body === undefined ? null : JSON.stringify(body),
          ...(this.ctx.signal ? { signal: this.ctx.signal } : {}),
        });
      } catch (cause) {
        if (!idempotent || attempt >= retries) {
          throw new ProviderError(`GitHub unreachable: ${method} ${path}`, {
            cause,
          });
        }
        await this.backoff(attempt++);
        continue;
      }

      if (response.ok) {
        const parsed =
          response.status === 204
            ? (undefined as T)
            : ((await response.json().catch(() => undefined)) as T);
        return { body: parsed, response };
      }

      const retryAfter = Number(response.headers.get("retry-after"));
      if (Number.isFinite(retryAfter) && retryAfter >= 0) {
        this.ctx.rateLimiter.reportRetryAfter(Math.round(retryAfter * 1000));
      }
      if (response.status >= 500 && idempotent && attempt < retries) {
        await this.backoff(attempt++);
        continue;
      }

      const errorBody = (await response.json().catch(() => undefined)) as
        | GitHubErrorBody
        | undefined;
      throw mapGitHubError(
        response.status,
        response.headers,
        errorBody,
        `${method} ${path}`,
      );
    }
  }

  /** Walks `Link: rel="next"` and concatenates pages. */
  async paginate<T>(
    path: string,
    query: Record<string, string | number | undefined> = {},
  ): Promise<{ results: T[]; raws: T[][] }> {
    const results: T[] = [];
    const raws: T[][] = [];
    let next: string | null = `${this.apiBaseUrl}${path}`;
    let pages = 0;
    while (next && pages < MAX_PAGES) {
      const { body, response }: { body: T[]; response: Response } =
        await this.request<T[]>(next, {
          query: pages === 0 ? { ...query, per_page: PER_PAGE } : {},
        });
      const page = Array.isArray(body) ? body : [];
      results.push(...page);
      raws.push(page);
      next = nextLink(response.headers.get("link"));
      pages += 1;
    }
    return { results, raws };
  }

  /**
   * A raw GET against the Git wire protocol. Not REST: the body is
   * pkt-line framed text, and forcing it through the JSON path would
   * silently produce an empty ref list.
   */
  async gitFetch(url: string): Promise<string> {
    await this.ctx.rateLimiter.acquire();
    let response: Response;
    try {
      response = await this.ctx.fetch(url, {
        headers: {
          ...this.gitHeaders(),
          accept: "application/x-git-upload-pack-advertisement",
        },
        ...(this.ctx.signal ? { signal: this.ctx.signal } : {}),
      });
    } catch (cause) {
      throw new ProviderError(`Git remote unreachable: ${url}`, { cause });
    }
    if (!response.ok) {
      throw mapGitHubError(
        response.status,
        response.headers,
        { message: "git-upload-pack refused" },
        `GET ${url}`,
      );
    }
    return response.text();
  }

  gitHeaders(): Record<string, string> {
    return gitHeaders(this.ctx.credentials);
  }

  private backoff(attempt: number): Promise<void> {
    // Deterministic exponential backoff — no jitter, so recorded-fixture
    // tests replay identically (and lint bans Math.random here anyway).
    const delay = RETRY_BASE_DELAY_MS * 2 ** attempt;
    return new Promise((resolve) => setTimeout(resolve, delay));
  }
}

function nextLink(header: string | null): string | null {
  if (!header) return null;
  for (const part of header.split(",")) {
    const match = /<([^>]+)>\s*;\s*rel="next"/.exec(part.trim());
    if (match?.[1]) return match[1];
  }
  return null;
}

const trimSlash = (value: string): string => value.replace(/\/+$/, "");

const readString = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
