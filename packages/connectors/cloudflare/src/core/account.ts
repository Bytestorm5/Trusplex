/**
 * Cloudflare account-id resolution for account-scoped API paths
 * (`/accounts/{id}/registrar/…`, `/accounts/{id}/workers/…`). A token that
 * sees several accounts is ambiguous; `config.cloudflareAccountId` (a
 * declared manifest config field) settles it, otherwise the lowest id wins
 * deterministically.
 */

import { ValidationError } from "@trusplex/kernel";
import type { CloudflareClient } from "./client.js";

interface CloudflareAccountRef {
  id: string;
}

export async function resolveCfAccountId(
  client: CloudflareClient,
  config: Readonly<Record<string, unknown>> | undefined,
): Promise<string> {
  const configured = config?.["cloudflareAccountId"];
  if (typeof configured === "string" && configured.length > 0) {
    return configured;
  }
  const { results } = await client.paginate<CloudflareAccountRef>("/accounts");
  const first = results.map((account) => account.id).sort()[0];
  if (!first) {
    throw new ValidationError(
      "This token sees no Cloudflare accounts — set config.cloudflareAccountId or use a token with account scope",
    );
  }
  return first;
}
