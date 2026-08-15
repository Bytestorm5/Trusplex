/**
 * Vendor → kernel error mapping. Everything vendor-specific about failure
 * dies here: nothing above the connector layer parses a GitHub error
 * string, and nothing above it knows what `x-ratelimit-remaining` means.
 */

import {
  AuthError,
  ConflictError,
  NotFoundError,
  ProviderError,
  RateLimitError,
  UnsupportedError,
  ValidationError,
} from "@trusplex/kernel";

export interface GitHubErrorBody {
  message?: string;
  errors?: Array<{ resource?: string; field?: string; code?: string }>;
  documentation_url?: string;
}

const describe = (body: GitHubErrorBody | undefined, context: string): string =>
  body?.message ? `${context}: ${body.message}` : context;

export function mapGitHubError(
  status: number,
  headers: Headers,
  body: GitHubErrorBody | undefined,
  context: string,
): Error {
  const options = { raw: body } as const;
  const message = describe(body, context);

  if (status === 401) return new AuthError(message, options);
  if (status === 403 || status === 429) {
    // 403 is GitHub's overloaded "no" — a spent rate limit, a secondary
    // limit, or a token that simply lacks the scope. The headers are the
    // only honest way to tell them apart.
    const remaining = headers.get("x-ratelimit-remaining");
    const retryAfter = Number(headers.get("retry-after"));
    const throttled =
      status === 429 || remaining === "0" || Number.isFinite(retryAfter);
    if (throttled) {
      // `x-ratelimit-reset` is an absolute epoch second, and turning it into
      // a delay needs a clock this pure mapper has no business holding — so
      // only the relative hint is passed on.
      return new RateLimitError(message, {
        ...options,
        ...(Number.isFinite(retryAfter) && retryAfter >= 0
          ? { retryAfterMs: Math.round(retryAfter * 1000) }
          : {}),
      });
    }
    return new AuthError(
      `${message} — the token is missing a scope this operation needs`,
      options,
    );
  }
  if (status === 404) return new NotFoundError(message, options);
  if (status === 409) return new ConflictError(message, options);
  if (status === 415 || status === 501) {
    return new UnsupportedError(message, options);
  }
  if (status === 422) return new ValidationError(message, options);
  return new ProviderError(`${message} (HTTP ${status})`, options);
}
