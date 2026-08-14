/**
 * The in-house domain_search service, packaged as a connector factory
 * (spec §3): the registry cannot tell this T4 service from a vendor
 * connector, and that indistinguishability is the point.
 */

import {
  type CapabilityDeclaration,
  type Capability,
  type Connector,
  type ConnectorInstance,
  type ConnectorManifest,
  type InstanceContext,
  type Resource,
  UnsupportedError,
  asConnectorId,
  makeUrn,
} from "@trusplex/kernel";
import {
  DOMAIN_SEARCH,
  DOMAIN_SEARCH_FEATURES,
  DOMAIN_SEARCH_RESOURCE,
  searchQuerySchema,
  type AvailabilitySignal,
  type DomainSearchCapability,
  type NameCandidate,
  type SearchQuery,
  type WebPresenceSignal,
} from "@trusplex/capability-domain-search";
import { generateCandidates } from "./suggest.js";
import { RdapResolver } from "./rdap.js";
import { DohProber } from "./doh.js";

export const domainSearchManifest: ConnectorManifest = {
  id: asConnectorId("trusplex-search"),
  displayName: "Trusplex domain search (in-house)",
  capabilities: [DOMAIN_SEARCH],
  linkedWrites: [],
  extensions: { [DOMAIN_SEARCH]: [] },
  credentialKinds: ["none"],
  catalog: {
    description:
      "Candidate generation, direct ICANN RDAP availability, and DNS presence probing. Provisioned automatically — no credentials to manage.",
    builtIn: true,
  },
};

class DomainSearchInstance implements ConnectorInstance, DomainSearchCapability {
  readonly connectorId = domainSearchManifest.id;
  readonly accountId;
  private readonly ctx: InstanceContext;
  private readonly rdap: RdapResolver;
  private readonly doh: DohProber;

  constructor(ctx: InstanceContext) {
    this.ctx = ctx;
    this.accountId = ctx.accountId;
    const bootstrapUrl = ctx.config?.["rdapBootstrapUrl"];
    const dohEndpoint = ctx.config?.["dohEndpoint"];
    this.rdap = new RdapResolver(
      ctx.fetch,
      typeof bootstrapUrl === "string" ? bootstrapUrl : undefined,
    );
    this.doh = new DohProber(
      ctx.fetch,
      typeof dohEndpoint === "string" ? dohEndpoint : undefined,
    );
  }

  async identify(): Promise<string | null> {
    return null; // in-house — no vendor-side account exists (spec §8.4)
  }

  async declare(capability: Capability): Promise<CapabilityDeclaration> {
    if (capability !== DOMAIN_SEARCH) {
      throw new UnsupportedError(
        `trusplex-search does not implement capability ${capability}`,
      );
    }
    return {
      capability: DOMAIN_SEARCH,
      supports: [
        DOMAIN_SEARCH_FEATURES.suggest,
        DOMAIN_SEARCH_FEATURES.rdapAvailability,
        DOMAIN_SEARCH_FEATURES.webPresence,
      ],
      limits: {},
    };
  }

  capability(capability: Capability): unknown {
    return capability === DOMAIN_SEARCH ? this : null;
  }

  async suggest(query: SearchQuery): Promise<NameCandidate[]> {
    return generateCandidates(searchQuerySchema.parse(query));
  }

  async checkAvailability(
    domain: string,
  ): Promise<Resource<AvailabilitySignal>> {
    const { signal, raw } = await this.rdap.availability(domain);
    return this.envelope(DOMAIN_SEARCH_RESOURCE.availability, signal.domain, signal, raw);
  }

  async webPresence(domain: string): Promise<Resource<WebPresenceSignal>> {
    const { signal, raw } = await this.doh.presence(domain);
    return this.envelope(DOMAIN_SEARCH_RESOURCE.webPresence, signal.domain, signal, raw);
  }

  private envelope<T>(
    resourceType: string,
    id: string,
    core: T,
    raw: unknown,
  ): Resource<T> {
    return {
      urn: makeUrn({
        accountId: this.ctx.accountId,
        capability: DOMAIN_SEARCH,
        resourceType,
        providerResourceId: id,
      }),
      core,
      ext: {},
      raw,
      meta: {
        accountId: this.ctx.accountId,
        connectorId: this.connectorId,
        fetchedAt: new Date(this.ctx.clock.now()).toISOString(),
      },
    };
  }
}

export const domainSearchService: Connector = {
  id: domainSearchManifest.id,
  manifest: domainSearchManifest,
  create: (ctx: InstanceContext): ConnectorInstance =>
    new DomainSearchInstance(ctx),
};

export default domainSearchService;
