/**
 * Identity provider connectors — one per preset, all built from the same
 * factory (spec §8.1). Each is a separate connector id, so "Okta — Acme"
 * and "Custom OIDC — client staging" are separate Provider Accounts with
 * separate credentials, exactly like two Cloudflare accounts.
 *
 * They live in one package because the vendor-specific surface is a table
 * of issuer shapes over one protocol; extraction (spec §11) moves the
 * package whole.
 */

import {
  type CapabilityDeclaration,
  type Capability,
  type Connector,
  type ConnectorInstance,
  type InstanceContext,
  UnsupportedError,
} from "@trusplex/kernel";
import { IDENTITY_PROVIDER } from "@trusplex/capability-identity-provider";
import { PRESETS, type IdentityProviderPreset } from "./core/presets.js";
import { OidcIdentityProvider } from "./identity-provider/index.js";
import { manifestFor } from "./manifest.js";

class OidcInstance implements ConnectorInstance {
  readonly connectorId;
  readonly accountId;
  private readonly idp: OidcIdentityProvider;

  constructor(ctx: InstanceContext, preset: IdentityProviderPreset) {
    this.connectorId = manifestFor(preset).id;
    this.accountId = ctx.accountId;
    this.idp = new OidcIdentityProvider(ctx, preset);
  }

  /**
   * The issuer is the only stable vendor-side identity a provider has —
   * and it is the right one: two connections to the same Okta org share a
   * rate-limit budget, and repointing a connection at a different issuer
   * is precisely the credential-swap event §8.4 wants confirmed.
   */
  async identify(): Promise<string | null> {
    const described = await this.idp.describe();
    return described.core.issuer;
  }

  async declare(capability: Capability): Promise<CapabilityDeclaration> {
    if (capability === IDENTITY_PROVIDER) return this.idp.declaration();
    throw new UnsupportedError(
      `${this.connectorId} does not implement capability ${capability}`,
    );
  }

  capability(capability: Capability): unknown {
    return capability === IDENTITY_PROVIDER ? this.idp : null;
  }
}

function connectorFor(preset: IdentityProviderPreset): Connector {
  const manifest = manifestFor(preset);
  return {
    id: manifest.id,
    manifest,
    create: (ctx: InstanceContext): ConnectorInstance =>
      new OidcInstance(ctx, preset),
  };
}

/** Every identity provider connector, Custom included. */
export const identityProviderConnectors: readonly Connector[] =
  PRESETS.map(connectorFor);

export default identityProviderConnectors;
export { PRESETS, presetById } from "./core/presets.js";
export { manifestFor } from "./manifest.js";
export type { IdentityProviderPreset } from "./core/presets.js";
