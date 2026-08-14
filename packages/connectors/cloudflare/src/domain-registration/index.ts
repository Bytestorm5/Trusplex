/**
 * Cloudflare implementation of domain_registration. The gaps are the
 * point: `availability.check` and `domain.register` are ABSENT from the
 * declaration and throw UnsupportedError — the dashboard grays them out
 * per account, the agent surface learns the same truth, and the
 * conformance suite holds the two consistent.
 */

import {
  type CapabilityDeclaration,
  type InstanceContext,
  NotFoundError,
  type Resource,
  type ResourceUrn,
  UnsupportedError,
  ValidationError,
  asConnectorId,
  parseUrn,
} from "@trusplex/kernel";
import {
  DOMAIN_REGISTRATION,
  DOMAIN_REGISTRATION_FEATURES,
  DOMAIN_REGISTRATION_RESOURCE,
  type DomainAvailabilityCore,
  type DomainRegistrationCapability,
  type RegisteredDomainCore,
  type RegistrationRequest,
} from "@trusplex/capability-domain-registration";
import type { CloudflareClient } from "../core/client.js";
import {
  type CloudflareRegistrarDomain,
  type RegistrarMappingContext,
  registrarDomainToResource,
} from "./mapping.js";

const CLOUDFLARE_ID = asConnectorId("cloudflare");

interface CloudflareAccountRef {
  id: string;
}

export class CloudflareDomainRegistration
  implements DomainRegistrationCapability
{
  private readonly ctx: InstanceContext;
  private readonly client: CloudflareClient;
  /** Cloudflare account id for registrar paths — resolved once per instance. */
  private cfAccountId: string | null = null;

  constructor(ctx: InstanceContext, client: CloudflareClient) {
    this.ctx = ctx;
    this.client = client;
  }

  declaration(): CapabilityDeclaration {
    return {
      capability: DOMAIN_REGISTRATION,
      supports: [
        DOMAIN_REGISTRATION_FEATURES.domainList,
        DOMAIN_REGISTRATION_FEATURES.domainGet,
        DOMAIN_REGISTRATION_FEATURES.autoRenew,
      ],
      limits: {},
      notes: [
        "Cloudflare Registrar takes no new registrations by API and answers no availability queries — register through another connection or use RDAP for availability.",
      ],
    };
  }

  async listDomains(): Promise<Resource<RegisteredDomainCore>[]> {
    const accountId = await this.resolveCfAccountId();
    const { results } = await this.client.paginate<CloudflareRegistrarDomain>(
      `/accounts/${accountId}/registrar/domains`,
    );
    const ctx = this.mappingContext();
    return results.map((domain) => registrarDomainToResource(domain, ctx));
  }

  async getDomain(
    domain: string,
  ): Promise<Resource<RegisteredDomainCore> | null> {
    const accountId = await this.resolveCfAccountId();
    try {
      const envelope = await this.client.request<CloudflareRegistrarDomain>(
        `/accounts/${accountId}/registrar/domains/${domain.toLowerCase()}`,
      );
      return registrarDomainToResource(envelope.result, this.mappingContext());
    } catch (error) {
      if (error instanceof NotFoundError) return null;
      throw error;
    }
  }

  async checkAvailability(
    _domain: string,
  ): Promise<Resource<DomainAvailabilityCore>> {
    throw new UnsupportedError(
      "Cloudflare Registrar has no availability API — undeclared verb (see declare())",
    );
  }

  async register(
    _request: RegistrationRequest,
  ): Promise<Resource<RegisteredDomainCore>> {
    throw new UnsupportedError(
      "Cloudflare Registrar takes no new registrations by API — undeclared verb (see declare())",
    );
  }

  async setAutoRenew(
    domain: ResourceUrn,
    autoRenew: boolean,
  ): Promise<Resource<RegisteredDomainCore>> {
    const parsed = parseUrn(domain);
    if (parsed.accountId !== this.ctx.accountId) {
      throw new ValidationError(
        `URN ${domain} belongs to account ${parsed.accountId}, not ${this.ctx.accountId} — refusing cross-account execution`,
      );
    }
    if (
      parsed.capability !== DOMAIN_REGISTRATION ||
      parsed.resourceType !== DOMAIN_REGISTRATION_RESOURCE.domain
    ) {
      throw new ValidationError(`URN ${domain} is not a registrar domain`);
    }
    const accountId = await this.resolveCfAccountId();
    const envelope = await this.client.request<CloudflareRegistrarDomain>(
      `/accounts/${accountId}/registrar/domains/${parsed.providerResourceId}`,
      { method: "PUT", body: { auto_renew: autoRenew } },
    );
    return registrarDomainToResource(envelope.result, this.mappingContext());
  }

  private async resolveCfAccountId(): Promise<string> {
    if (this.cfAccountId) return this.cfAccountId;
    const configured = this.ctx.config?.["cloudflareAccountId"];
    if (typeof configured === "string" && configured.length > 0) {
      this.cfAccountId = configured;
      return configured;
    }
    const { results } = await this.client.paginate<CloudflareAccountRef>(
      "/accounts",
    );
    const first = results
      .map((account) => account.id)
      .sort()[0];
    if (!first) {
      throw new ValidationError(
        "This token sees no Cloudflare accounts — set config.cloudflareAccountId or use a token with account scope",
      );
    }
    this.cfAccountId = first;
    return first;
  }

  private mappingContext(): RegistrarMappingContext {
    return {
      accountId: this.ctx.accountId,
      connectorId: CLOUDFLARE_ID,
      fetchedAt: new Date(this.ctx.clock.now()).toISOString(),
    };
  }
}
