/**
 * USPTO authentication. One shape only: the USPTO.gov API key, generated in
 * the account.uspto.gov API key manager and sent as the `USPTO-API-KEY`
 * header on every request. The header name is exact — USPTO's own guide
 * says so — and there are no scopes: one key covers everything the
 * enterprise gateway serves.
 */

import { type Credentials, ValidationError } from "@trusplex/kernel";

export function apiKeyHeaders(credentials: Credentials): Record<string, string> {
  if (credentials.kind !== "api_token") {
    throw new ValidationError(
      `uspto does not accept ${credentials.kind} credentials`,
    );
  }
  return {
    accept: "application/json",
    "USPTO-API-KEY": credentials.token,
  };
}
