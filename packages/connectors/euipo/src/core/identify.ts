/**
 * Account fingerprinting (spec §8.4): a stable vendor-side identifier used
 * for duplicate detection, credential-swap detection, and rate-limit
 * bucketing.
 *
 * For EUIPO that is the gateway host plus the application's Client ID —
 * the Client ID names the developer-portal application the way a GitHub
 * numeric id names a user, and the host tells production apart from
 * sandbox, so the same app registered against both is honestly two
 * identities. Verification is real: the fingerprint is only returned
 * after the credentials survive a token exchange, so a bad secret fails
 * at connect time, not at the first screen.
 */

import type { EuipoAuth } from "./auth.js";
import type { EuipoClient } from "./client.js";

export async function identifyAccount(
  auth: EuipoAuth,
  client: EuipoClient,
): Promise<string | null> {
  await auth.bearer();
  return `${client.host()}/app#${auth.clientId()}`;
}
