/**
 * Vendor → kernel error mapping. Everything USPTO-specific about failure
 * dies here: nothing above the connector layer knows that the enterprise
 * gateway answers 401 for a bad key, or that its documented budget is 60
 * requests per key per minute delivered as a 429.
 */

import {
  AuthError,
  NotFoundError,
  ProviderError,
  RateLimitError,
  UnsupportedError,
  ValidationError,
} from "@trusplex/kernel";

/**
 * USPTO error bodies are not one shape — the gateway speaks terse JSON,
 * the search system speaks Elasticsearch-flavoured JSON, and both fall
 * back to HTML error pages — so only the common optional fields are read.
 */
export interface UsptoErrorBody {
  message?: string;
  error?: string;
}

const describe = (body: UsptoErrorBody | undefined, context: string): string => {
  const detail = body?.message ?? body?.error;
  return detail ? `${context}: ${detail}` : context;
};

export function mapUsptoError(
  status: number,
  headers: Headers,
  body: UsptoErrorBody | undefined,
  context: string,
): Error {
  const options = { raw: body } as const;
  const message = describe(body, context);

  if (status === 401) return new AuthError(message, options);
  if (status === 403 || status === 429) {
    // The gateway uses 429 for a spent budget, but a fronting proxy can
    // degrade that to 403 — Retry-After is the honest discriminator
    // between "throttled" and "this key was refused". (An absent header
    // must stay NaN: Number(null) is 0, which would read as throttled.)
    const header = headers.get("retry-after");
    const retryAfter = header === null ? Number.NaN : Number(header);
    if (status === 429 || Number.isFinite(retryAfter)) {
      return new RateLimitError(message, {
        ...options,
        ...(Number.isFinite(retryAfter) && retryAfter >= 0
          ? { retryAfterMs: Math.round(retryAfter * 1000) }
          : {}),
      });
    }
    return new AuthError(`${message} — the API key was refused`, options);
  }
  if (status === 404) return new NotFoundError(message, options);
  if (status === 400) return new ValidationError(message, options);
  if (status === 415 || status === 501) {
    return new UnsupportedError(message, options);
  }
  return new ProviderError(`${message} (HTTP ${status})`, options);
}
