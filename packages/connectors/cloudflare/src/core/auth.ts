/**
 * Credential → header mapping. Cloudflare accepts scoped API tokens
 * (preferred) and the legacy email + global key pair. The connector never
 * persists or logs either — credentials arrive decrypted from the engine
 * and live only on the instance (spec §8.1).
 */

import { AuthError, type Credentials } from "@trusplex/kernel";

export function authHeaders(credentials: Credentials): Record<string, string> {
  switch (credentials.kind) {
    case "api_token":
      return { authorization: `Bearer ${credentials.token}` };
    case "email_key":
      return {
        "x-auth-email": credentials.email,
        "x-auth-key": credentials.key,
      };
    default:
      throw new AuthError(
        `Cloudflare does not accept ${credentials.kind} credentials — use an API token or email+key`,
      );
  }
}
