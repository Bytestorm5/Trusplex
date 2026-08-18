/**
 * Vendor → kernel error mapping. Everything EUIPO-specific about failure
 * dies here: nothing above the connector layer knows that the gateway is
 * IBM API Connect, that a production subscription can sit unapproved, or
 * what an RFC 7807 problem document looks like.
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
 * Two dialects share one seam: the IBM gateway speaks
 * `{httpCode, httpMessage, moreInformation}` and the service itself speaks
 * RFC 7807 `{title, detail}` — so only optional fields are read.
 */
export interface EuipoErrorBody {
  httpMessage?: string;
  moreInformation?: string;
  title?: string;
  detail?: string;
  message?: string;
}

const describe = (body: EuipoErrorBody | undefined, context: string): string => {
  const detail =
    body?.detail ??
    body?.moreInformation ??
    body?.title ??
    body?.httpMessage ??
    body?.message;
  return detail ? `${context}: ${detail}` : context;
};

export function mapEuipoError(
  status: number,
  headers: Headers,
  body: EuipoErrorBody | undefined,
  context: string,
): Error {
  const options = { raw: body } as const;
  const message = describe(body, context);

  if (status === 401) return new AuthError(message, options);
  if (status === 403 || status === 429) {
    // 403 is the gateway's overloaded "no": a spent plan quota, or a
    // subscription that is not (yet) active on this API product.
    // Retry-After is the honest discriminator. (An absent header must
    // stay NaN: Number(null) is 0, which would read as throttled.)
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
    return new AuthError(
      `${message} — the application is not subscribed to this API product, or the production subscription is still awaiting EUIPO approval`,
      options,
    );
  }
  if (status === 404) return new NotFoundError(message, options);
  if (status === 400) return new ValidationError(message, options);
  if (status === 415 || status === 501) {
    return new UnsupportedError(message, options);
  }
  return new ProviderError(`${message} (HTTP ${status})`, options);
}
