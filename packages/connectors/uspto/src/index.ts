/**
 * The USPTO connector factory (spec §8.1). A pure factory: called once per
 * Provider Account per process; the HTTP client and capability
 * implementation live on the returned instance. No module state, no
 * singletons, no process.env — lint-enforced.
 *
 * "Multiple accounts at one register" is less exotic than it sounds: a
 * studio screening names for two clients holds two USPTO.gov keys so each
 * client's throttle budget is their own — and two instances of this
 * connector share nothing.
 */

import {
  type CapabilityDeclaration,
  type Capability,
  type Connector,
  type ConnectorInstance,
  type InstanceContext,
  UnsupportedError,
} from "@trusplex/kernel";
import { TRADEMARK_SEARCH } from "@trusplex/capability-trademark-search";
import { UsptoClient } from "./core/client.js";
import { verifyCredential } from "./core/identify.js";
import { UsptoTrademarkSearch } from "./trademark-search/index.js";
import { usptoManifest } from "./manifest.js";

class UsptoInstance implements ConnectorInstance {
  readonly connectorId = usptoManifest.id;
  readonly accountId;
  private readonly client: UsptoClient;
  private readonly trademarks: UsptoTrademarkSearch;
  private verified = false;

  constructor(ctx: InstanceContext) {
    this.accountId = ctx.accountId;
    this.client = new UsptoClient(ctx);
    this.trademarks = new UsptoTrademarkSearch(ctx, this.client);
  }

  /**
   * Always null after a successful probe — a USPTO key names no account
   * (spec §8.4 documents null; identify.ts documents why). Success is
   * cached — one gateway round-trip per instance — but a failed probe is
   * not, so a rotated-in good key gets a fresh answer.
   */
  async identify(): Promise<string | null> {
    if (!this.verified) {
      await verifyCredential(this.client);
      this.verified = true;
    }
    return null;
  }

  async declare(capability: Capability): Promise<CapabilityDeclaration> {
    if (capability === TRADEMARK_SEARCH) return this.trademarks.declaration();
    throw new UnsupportedError(
      `uspto does not implement capability ${capability}`,
    );
  }

  capability(capability: Capability): unknown {
    return capability === TRADEMARK_SEARCH ? this.trademarks : null;
  }

  // No status(): USPTO publishes no machine-readable status feed for these
  // systems, and the engine's honest fallback for silence is "unknown"
  // (ADR-0011) — better than inventing one from an HTML systems page.
}

export const uspto: Connector = {
  id: usptoManifest.id,
  manifest: usptoManifest,
  create: (ctx: InstanceContext): ConnectorInstance => new UsptoInstance(ctx),
};

export default uspto;
export { usptoManifest } from "./manifest.js";
