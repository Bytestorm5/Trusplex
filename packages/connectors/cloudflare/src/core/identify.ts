/**
 * Account fingerprinting (spec §8.4): a stable vendor-side identifier used
 * for duplicate detection, credential-swap detection, and rate-limit
 * bucketing. For Cloudflare that is the account id the token can see.
 *
 * A token scoped to several Cloudflare accounts fingerprints as the sorted
 * join — the set changing is exactly the "this credential now points
 * somewhere else" signal §8.4 wants to catch.
 */

import type { CloudflareClient } from "./client.js";

interface CloudflareAccount {
  id: string;
  name?: string;
}

export async function identifyAccount(
  client: CloudflareClient,
): Promise<string | null> {
  const { results } = await client.paginate<CloudflareAccount>("/accounts");
  if (results.length === 0) return null;
  return results
    .map((account) => account.id)
    .sort()
    .join(",");
}
