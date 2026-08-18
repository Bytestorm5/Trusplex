/**
 * The EUIPO connector factory (spec §8.1). A pure factory: called once per
 * Provider Account per process; the OAuth token cache, HTTP client and
 * capability implementation live on the returned instance. No module
 * state, no singletons, no process.env — lint-enforced.
 *
 * Sandbox and production are the normal two-account case: the same
 * operator holds one app in each realm, and the two instances — different
 * gateways, different token endpoints, different data — share nothing.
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
import { EuipoAuth } from "./core/auth.js";
import { EuipoClient } from "./core/client.js";
import { identifyAccount } from "./core/identify.js";
import { EuipoTrademarkSearch } from "./trademark-search/index.js";
import { euipoManifest } from "./manifest.js";

class EuipoInstance implements ConnectorInstance {
  readonly connectorId = euipoManifest.id;
  readonly accountId;
  private readonly auth: EuipoAuth;
  private readonly client: EuipoClient;
  private readonly trademarks: EuipoTrademarkSearch;
  private fingerprint: string | null | undefined;

  constructor(ctx: InstanceContext) {
    this.accountId = ctx.accountId;
    this.auth = new EuipoAuth(ctx);
    this.client = new EuipoClient(ctx, this.auth);
    this.trademarks = new EuipoTrademarkSearch(ctx, this.client);
  }

  async identify(): Promise<string | null> {
    if (this.fingerprint === undefined) {
      this.fingerprint = await identifyAccount(this.auth, this.client);
    }
    return this.fingerprint;
  }

  async declare(capability: Capability): Promise<CapabilityDeclaration> {
    if (capability === TRADEMARK_SEARCH) return this.trademarks.declaration();
    throw new UnsupportedError(
      `euipo does not implement capability ${capability}`,
    );
  }

  capability(capability: Capability): unknown {
    return capability === TRADEMARK_SEARCH ? this.trademarks : null;
  }

  // No status(): the developer portal's status page has no machine-readable
  // feed this connector could honestly relay, and the engine's fallback for
  // silence is "unknown" (ADR-0011).
}

export const euipo: Connector = {
  id: euipoManifest.id,
  manifest: euipoManifest,
  create: (ctx: InstanceContext): ConnectorInstance => new EuipoInstance(ctx),
};

export default euipo;
export { euipoManifest } from "./manifest.js";
