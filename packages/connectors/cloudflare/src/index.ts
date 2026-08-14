/**
 * The Cloudflare connector factory (spec §8.1). A pure factory: called once
 * per Provider Account per process; the HTTP client, capability
 * implementations, and caches live on the returned instance. No module
 * state, no singletons, no process.env — lint-enforced.
 */

import {
  type CapabilityDeclaration,
  type Capability,
  type Connector,
  type ConnectorInstance,
  type InstanceContext,
  UnsupportedError,
} from "@trusplex/kernel";
import { DNS } from "@trusplex/capability-dns";
import { DOMAIN_REGISTRATION } from "@trusplex/capability-domain-registration";
import { CloudflareClient } from "./core/client.js";
import { identifyAccount } from "./core/identify.js";
import { CloudflareDns } from "./dns/index.js";
import { CloudflareDomainRegistration } from "./domain-registration/index.js";
import { cloudflareManifest } from "./manifest.js";

class CloudflareInstance implements ConnectorInstance {
  readonly connectorId = cloudflareManifest.id;
  readonly accountId;
  private readonly dns: CloudflareDns;
  private readonly registration: CloudflareDomainRegistration;
  private readonly client: CloudflareClient;
  private fingerprint: string | null | undefined;

  constructor(ctx: InstanceContext) {
    this.accountId = ctx.accountId;
    this.client = new CloudflareClient(ctx);
    this.dns = new CloudflareDns(ctx, this.client);
    this.registration = new CloudflareDomainRegistration(ctx, this.client);
  }

  async identify(): Promise<string | null> {
    if (this.fingerprint === undefined) {
      this.fingerprint = await identifyAccount(this.client);
    }
    return this.fingerprint;
  }

  async declare(capability: Capability): Promise<CapabilityDeclaration> {
    if (capability === DNS) return this.dns.declaration();
    if (capability === DOMAIN_REGISTRATION)
      return this.registration.declaration();
    throw new UnsupportedError(
      `cloudflare does not implement capability ${capability}`,
    );
  }

  capability(capability: Capability): unknown {
    if (capability === DNS) return this.dns;
    if (capability === DOMAIN_REGISTRATION) return this.registration;
    return null;
  }
}

export const cloudflare: Connector = {
  id: cloudflareManifest.id,
  manifest: cloudflareManifest,
  create: (ctx: InstanceContext): ConnectorInstance =>
    new CloudflareInstance(ctx),
};

export default cloudflare;
export { cloudflareManifest } from "./manifest.js";
