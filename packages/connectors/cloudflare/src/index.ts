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
  type StatusHistoryEntry,
  type StatusReport,
  UnsupportedError,
} from "@trusplex/kernel";
import { DNS } from "@trusplex/capability-dns";
import { DOMAIN_REGISTRATION } from "@trusplex/capability-domain-registration";
import { SERVICE_DEPLOYMENT } from "@trusplex/capability-service-deployment";
import { CloudflareClient } from "./core/client.js";
import { CloudflareStatusSource } from "./core/status.js";
import { identifyAccount } from "./core/identify.js";
import { CloudflareDns } from "./dns/index.js";
import { CloudflareDomainRegistration } from "./domain-registration/index.js";
import { CloudflareServiceDeployment } from "./service-deployment/index.js";
import { cloudflareManifest } from "./manifest.js";

class CloudflareInstance implements ConnectorInstance {
  readonly connectorId = cloudflareManifest.id;
  readonly accountId;
  private readonly dns: CloudflareDns;
  private readonly registration: CloudflareDomainRegistration;
  private readonly deployments: CloudflareServiceDeployment;
  private readonly client: CloudflareClient;
  private readonly statusSource: CloudflareStatusSource;
  private fingerprint: string | null | undefined;

  constructor(ctx: InstanceContext) {
    this.accountId = ctx.accountId;
    this.client = new CloudflareClient(ctx);
    this.statusSource = new CloudflareStatusSource(ctx);
    this.dns = new CloudflareDns(ctx, this.client, this.statusSource);
    this.registration = new CloudflareDomainRegistration(ctx, this.client);
    this.deployments = new CloudflareServiceDeployment(
      ctx,
      this.client,
      this.statusSource,
    );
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
    if (capability === SERVICE_DEPLOYMENT) return this.deployments.declaration();
    throw new UnsupportedError(
      `cloudflare does not implement capability ${capability}`,
    );
  }

  capability(capability: Capability): unknown {
    if (capability === DNS) return this.dns;
    if (capability === DOMAIN_REGISTRATION) return this.registration;
    if (capability === SERVICE_DEPLOYMENT) return this.deployments;
    return null;
  }

  /**
   * General status from www.cloudflarestatus.com's rollup. The dns
   * implementation overrides this with the DNS components (kernel fallback:
   * capability-specific → general); domain_registration has no component of
   * its own and honestly inherits this report.
   */
  status(): Promise<StatusReport> {
    return this.statusSource.overall();
  }

  statusHistory(): Promise<StatusHistoryEntry[]> {
    return this.statusSource.history();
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
