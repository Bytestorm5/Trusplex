/**
 * Vendor → kernel error mapping (spec §5). Everything Cloudflare-specific
 * about a failure dies here; nothing above the connector layer parses
 * vendor error strings. The untouched body always rides along in `raw`.
 */

import {
  AuthError,
  ConflictError,
  NotFoundError,
  ProviderError,
  RateLimitError,
  type TrusplexError,
  ValidationError,
} from "@trusplex/kernel";

interface CloudflareApiError {
  code?: number;
  message?: string;
}

interface CloudflareEnvelopeShape {
  success?: boolean;
  errors?: CloudflareApiError[];
}

/** Cloudflare v4 error codes that mean "credentials are the problem". */
const AUTH_CODES = new Set([9103, 9106, 9109, 10000, 10001, 6003]);
/** Codes that mean "no such thing". */
const NOT_FOUND_CODES = new Set([1001, 7000, 7003, 81044, 81045]);
/** Codes that mean "write collides with existing state". */
const CONFLICT_CODES = new Set([81053, 81057, 1061]);
/** Codes that mean "input rejected before doing anything". */
const VALIDATION_CODES = new Set([1004, 9005, 9020, 81058, 9106]);

export function mapCloudflareError(
  status: number,
  body: unknown,
  context: string,
): TrusplexError {
  const envelope = (body ?? {}) as CloudflareEnvelopeShape;
  const first = envelope.errors?.[0];
  const detail = first?.message ?? `HTTP ${status}`;
  const message = `${context}: ${detail}`;
  const options = { raw: body };

  if (status === 429) {
    return new RateLimitError(message, options);
  }
  if (first?.code !== undefined) {
    if (AUTH_CODES.has(first.code)) return new AuthError(message, options);
    if (NOT_FOUND_CODES.has(first.code))
      return new NotFoundError(message, options);
    if (CONFLICT_CODES.has(first.code))
      return new ConflictError(message, options);
    if (VALIDATION_CODES.has(first.code))
      return new ValidationError(message, options);
  }
  if (status === 401 || status === 403) return new AuthError(message, options);
  if (status === 404) return new NotFoundError(message, options);
  if (status === 409) return new ConflictError(message, options);
  if (status === 400 || status === 422)
    return new ValidationError(message, options);
  return new ProviderError(message, options);
}
