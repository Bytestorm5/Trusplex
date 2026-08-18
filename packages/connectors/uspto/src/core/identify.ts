/**
 * Credential verification and fingerprinting (spec §8.4). A USPTO.gov API
 * key names no account — the gateway accepts it or rejects it, and nothing
 * in any response identifies whose key it was. So verification is real
 * (a bad key must fail at connect time, not at the first screen) and the
 * fingerprint is honestly null, exactly like a GitHub App installation
 * token: null is a documented answer, an invented identity is not.
 */

import type { UsptoClient } from "./client.js";

/**
 * The serial number USPTO's own API key guide uses in its examples —
 * a stable, public, decades-old case that exists in every environment,
 * which makes it the cheapest keyed probe the gateway offers.
 */
const PROBE_PATH = "/ts/cd/casestatus/sn78787878/info.json";

export async function verifyCredential(client: UsptoClient): Promise<null> {
  // Throws AuthError on a refused key; the body itself is irrelevant.
  await client.gatewayGet<unknown>(PROBE_PATH);
  return null;
}
