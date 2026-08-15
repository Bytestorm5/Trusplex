/**
 * Wire-protocol failures → kernel taxonomy. A bare Git server answers with
 * HTTP status codes and (sometimes) a pkt-line `ERR` payload; neither
 * shape escapes this file.
 */

import {
  AuthError,
  NotFoundError,
  ProviderError,
  RateLimitError,
} from "@trusplex/kernel";

export function mapGitHttpError(
  status: number,
  headers: Headers,
  context: string,
): Error {
  if (status === 401) {
    return new AuthError(
      `${context}: the remote asked for credentials this connection does not have`,
    );
  }
  if (status === 403) {
    return new AuthError(`${context}: the remote refused these credentials`);
  }
  if (status === 404) {
    return new NotFoundError(`${context}: no repository at that remote`);
  }
  if (status === 429) {
    const retryAfter = Number(headers.get("retry-after"));
    return new RateLimitError(`${context}: the remote is throttling`, {
      ...(Number.isFinite(retryAfter) && retryAfter >= 0
        ? { retryAfterMs: Math.round(retryAfter * 1000) }
        : {}),
    });
  }
  return new ProviderError(`${context}: HTTP ${status}`);
}
