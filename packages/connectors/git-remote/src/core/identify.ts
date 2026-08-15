/**
 * Fingerprinting a bare remote (spec §8.4).
 *
 * There is no vendor-side account to name, so the fingerprint is the host
 * the configured remotes live on. That is the right rate-limit bucket
 * (§8.5 — one server, one budget) and it makes the swap check meaningful:
 * repointing a connection at a different host is exactly the "this now
 * points somewhere else" event the check exists for. Configure remotes on
 * several hosts and the fingerprint is the sorted join of all of them.
 */

import type { GitRemoteClient } from "./client.js";
import type { ConfiguredRemote } from "./remotes.js";
import { refAdvertisementUrl } from "@trusplex/capability-git-transport";

export async function identifyRemotes(
  client: GitRemoteClient,
  remotes: readonly ConfiguredRemote[],
): Promise<string | null> {
  if (remotes.length === 0) return null;
  // Probe the first remote so a bad URL or a rejected credential fails at
  // setup rather than at first use.
  await client.advertise(refAdvertisementUrl(remotes[0]!.url));
  const hosts = [...new Set(remotes.map((remote) => new URL(remote.url).host))];
  return hosts.sort().join(",");
}
