/**
 * An in-memory vendor connector for engine tests: implements dns and
 * domain_registration against per-token datasets, with a controllable
 * fingerprint — enough to exercise multi-account routing, ambiguity,
 * rotation swap detection, and the search orchestrator without HTTP.
 */

import {
  type CapabilityDeclaration,
  type Capability,
  type Connector,
  type ConnectorInstance,
  type InstanceContext,
  NotFoundError,
  type Resource,
  type ResourceUrn,
  UnsupportedError,
  ValidationError,
  asConnectorId,
  makeUrn,
  parseUrn,
} from "@trusplex/kernel";
import {
  DNS,
  DNS_FEATURES,
  type DnsCapability,
  type DnsRecordCore,
  type DnsRecordInput,
  type DnsRecordPatch,
  type DnsZoneCore,
} from "@trusplex/capability-dns";
import {
  DOMAIN_REGISTRATION,
  DOMAIN_REGISTRATION_FEATURES,
  type DomainAvailabilityCore,
  type DomainRegistrationCapability,
  type RegisteredDomainCore,
  type RegistrationRequest,
} from "@trusplex/capability-domain-registration";
import {
  TRADEMARK_SEARCH,
  TRADEMARK_SEARCH_FEATURES,
  type TrademarkQuery,
  type TrademarkScreenCore,
  type TrademarkSearchCapability,
} from "@trusplex/capability-trademark-search";

export interface FakeVendorAccount {
  fingerprint: string;
  zones: Map<string, { id: string; records: Map<string, DnsRecordCore> }>;
  /** Domains available for registration at this vendor. */
  availableDomains: Set<string>;
  registered: Map<string, RegisteredDomainCore>;
  supportsRegistration: boolean;
  /** Terms this vendor's trademark register reports hits for; null = no trademark capability. */
  trademarkHits: Set<string> | null;
}

export function makeVendorAccount(
  fingerprint: string,
  zoneNames: string[],
  options: { supportsRegistration?: boolean; trademarkHits?: string[] } = {},
): FakeVendorAccount {
  return {
    fingerprint,
    zones: new Map(
      zoneNames.map((name, i) => [
        name,
        { id: `z${i}-${fingerprint}`, records: new Map() },
      ]),
    ),
    availableDomains: new Set(),
    registered: new Map(),
    supportsRegistration: options.supportsRegistration ?? false,
    trademarkHits: options.trademarkHits ? new Set(options.trademarkHits) : null,
  };
}

/** token → vendor-side account. Shared by all instances of the connector. */
export class FakeVendor {
  readonly accounts = new Map<string, FakeVendorAccount>();

  connector(id = "fakevendor"): Connector {
    const accounts = this.accounts;
    const connectorId = asConnectorId(id);
    const manifest = {
      id: connectorId,
      displayName: "Fake Vendor",
      capabilities: [DNS, DOMAIN_REGISTRATION, TRADEMARK_SEARCH],
      linkedWrites: [],
      extensions: { [DNS]: [], [DOMAIN_REGISTRATION]: [], [TRADEMARK_SEARCH]: [] },
      credentialKinds: ["api_token" as const],
    };

    return {
      id: connectorId,
      manifest,
      create(ctx: InstanceContext): ConnectorInstance {
        if (ctx.credentials.kind !== "api_token") {
          throw new ValidationError("fakevendor wants api_token");
        }
        const data = accounts.get(ctx.credentials.token);
        if (!data) throw new NotFoundError("bad token");
        return new FakeInstance(ctx, connectorId, data);
      },
    };
  }
}

class FakeInstance
  implements
    ConnectorInstance,
    DnsCapability,
    DomainRegistrationCapability,
    TrademarkSearchCapability
{
  readonly connectorId;
  readonly accountId;
  private readonly ctx: InstanceContext;
  private readonly data: FakeVendorAccount;
  private recordSeq = 0;

  constructor(
    ctx: InstanceContext,
    connectorId: ReturnType<typeof asConnectorId>,
    data: FakeVendorAccount,
  ) {
    this.ctx = ctx;
    this.connectorId = connectorId;
    this.accountId = ctx.accountId;
    this.data = data;
  }

  async identify() {
    return this.data.fingerprint;
  }

  async declare(capability: Capability): Promise<CapabilityDeclaration> {
    if (capability === DNS) {
      return {
        capability: DNS,
        supports: Object.values(DNS_FEATURES),
        limits: {},
      };
    }
    if (capability === DOMAIN_REGISTRATION) {
      return {
        capability: DOMAIN_REGISTRATION,
        supports: [
          DOMAIN_REGISTRATION_FEATURES.domainList,
          DOMAIN_REGISTRATION_FEATURES.availabilityCheck,
          ...(this.data.supportsRegistration
            ? [DOMAIN_REGISTRATION_FEATURES.register]
            : []),
        ],
        limits: {},
      };
    }
    if (capability === TRADEMARK_SEARCH && this.data.trademarkHits !== null) {
      return {
        capability: TRADEMARK_SEARCH,
        supports: [TRADEMARK_SEARCH_FEATURES.screen],
        limits: {},
      };
    }
    throw new UnsupportedError(`no ${capability}`);
  }

  capability(capability: Capability): unknown {
    if (capability === TRADEMARK_SEARCH) {
      return this.data.trademarkHits !== null ? this : null;
    }
    return capability === DNS || capability === DOMAIN_REGISTRATION ? this : null;
  }

  // ── dns ───────────────────────────────────────────────────────────

  async listZones(): Promise<Resource<DnsZoneCore>[]> {
    return [...this.data.zones.keys()].map((name) => this.zoneResource(name));
  }

  async findZone(name: string): Promise<Resource<DnsZoneCore> | null> {
    return this.data.zones.has(name) ? this.zoneResource(name) : null;
  }

  async listRecords(zone: ResourceUrn): Promise<Resource<DnsRecordCore>[]> {
    const z = this.zoneOf(zone);
    return [...z.records.entries()].map(([id, core]) =>
      this.recordResource(z.id, id, core),
    );
  }

  async getRecord(record: ResourceUrn): Promise<Resource<DnsRecordCore>> {
    const { zone, id } = this.recordOf(record);
    const core = zone.records.get(id);
    if (!core) throw new NotFoundError(`no record ${id}`);
    return this.recordResource(zone.id, id, core);
  }

  async createRecord(
    zoneUrn: ResourceUrn,
    input: DnsRecordInput,
  ): Promise<Resource<DnsRecordCore>> {
    const zone = this.zoneOf(zoneUrn);
    const id = `r${this.recordSeq++}`;
    const core: DnsRecordCore = {
      name: input.name,
      type: input.type,
      content: input.content,
      ttl: input.ttl ?? null,
      priority: input.priority ?? null,
    };
    zone.records.set(id, core);
    return this.recordResource(zone.id, id, core);
  }

  async updateRecord(
    recordUrn: ResourceUrn,
    patch: DnsRecordPatch,
  ): Promise<Resource<DnsRecordCore>> {
    const { zone, id } = this.recordOf(recordUrn);
    const existing = zone.records.get(id);
    if (!existing) throw new NotFoundError(`no record ${id}`);
    const core: DnsRecordCore = {
      name: patch.name ?? existing.name,
      type: patch.type ?? existing.type,
      content: patch.content ?? existing.content,
      ttl: patch.ttl !== undefined ? patch.ttl : existing.ttl,
      priority: patch.priority !== undefined ? patch.priority : existing.priority,
    };
    zone.records.set(id, core);
    return this.recordResource(zone.id, id, core);
  }

  async deleteRecord(recordUrn: ResourceUrn): Promise<void> {
    const { zone, id } = this.recordOf(recordUrn);
    if (!zone.records.delete(id)) throw new NotFoundError(`no record ${id}`);
  }

  // ── domain_registration ───────────────────────────────────────────

  async listDomains(): Promise<Resource<RegisteredDomainCore>[]> {
    return [...this.data.registered.values()].map((core) =>
      this.domainResource(core),
    );
  }

  async getDomain(domain: string): Promise<Resource<RegisteredDomainCore> | null> {
    const core = this.data.registered.get(domain.toLowerCase());
    return core ? this.domainResource(core) : null;
  }

  async checkAvailability(
    domain: string,
  ): Promise<Resource<DomainAvailabilityCore>> {
    const name = domain.toLowerCase();
    const available = this.data.availableDomains.has(name)
      ? true
      : this.data.registered.has(name)
        ? false
        : null;
    const core: DomainAvailabilityCore = {
      domain: name,
      available,
      premium: null,
      price: available ? 9.5 : null,
      currency: available ? "USD" : null,
    };
    return {
      urn: makeUrn({
        accountId: this.ctx.accountId,
        capability: DOMAIN_REGISTRATION,
        resourceType: "availability",
        providerResourceId: name,
      }),
      core,
      ext: {},
      raw: { fake: true },
      meta: this.meta(),
    };
  }

  async register(
    request: RegistrationRequest,
  ): Promise<Resource<RegisteredDomainCore>> {
    if (!this.data.supportsRegistration) {
      throw new UnsupportedError("fakevendor account cannot register");
    }
    const name = request.domain.toLowerCase();
    if (!this.data.availableDomains.has(name)) {
      throw new ValidationError(`${name} is not available here`);
    }
    this.data.availableDomains.delete(name);
    const core: RegisteredDomainCore = {
      domain: name,
      status: "active",
      expiresAt: "2027-08-14T00:00:00Z",
      autoRenew: request.autoRenew,
      locked: false,
      nameservers: [],
    };
    this.data.registered.set(name, core);
    return this.domainResource(core);
  }

  async setAutoRenew(
    domain: ResourceUrn,
    autoRenew: boolean,
  ): Promise<Resource<RegisteredDomainCore>> {
    const { providerResourceId } = this.parseOwn(domain);
    const core = this.data.registered.get(providerResourceId);
    if (!core) throw new NotFoundError("not held");
    const next = { ...core, autoRenew };
    this.data.registered.set(providerResourceId, next);
    return this.domainResource(next);
  }

  // ── trademark_search ──────────────────────────────────────────────

  async screen(query: TrademarkQuery): Promise<Resource<TrademarkScreenCore>> {
    if (this.data.trademarkHits === null) {
      throw new UnsupportedError("this fake account has no trademark register");
    }
    const hits = this.data.trademarkHits.has(query.term.toLowerCase()) ? 2 : 0;
    const core: TrademarkScreenCore = {
      term: query.term,
      status: hits > 0 ? "hits" : "clear",
      registries: [
        { registry: "Fake Register", hits, url: "https://register.fake.test" },
      ],
      note: null,
    };
    return {
      urn: makeUrn({
        accountId: this.ctx.accountId,
        capability: TRADEMARK_SEARCH,
        resourceType: "screen",
        providerResourceId: query.term.toLowerCase(),
      }),
      core,
      ext: {},
      raw: { fake: true },
      meta: this.meta(),
    };
  }

  // ── helpers ───────────────────────────────────────────────────────

  private meta() {
    return {
      accountId: this.ctx.accountId,
      connectorId: this.connectorId,
      fetchedAt: new Date(this.ctx.clock.now()).toISOString(),
    };
  }

  private parseOwn(urn: ResourceUrn) {
    const parsed = parseUrn(urn);
    if (parsed.accountId !== this.ctx.accountId) {
      throw new ValidationError("refusing cross-account execution");
    }
    return parsed;
  }

  private zoneResource(name: string): Resource<DnsZoneCore> {
    const zone = this.data.zones.get(name)!;
    return {
      urn: makeUrn({
        accountId: this.ctx.accountId,
        capability: DNS,
        resourceType: "zone",
        providerResourceId: zone.id,
      }),
      core: { name, status: "active", nameservers: [] },
      ext: {},
      raw: { fake: true },
      meta: this.meta(),
    };
  }

  private recordResource(
    zoneId: string,
    recordId: string,
    core: DnsRecordCore,
  ): Resource<DnsRecordCore> {
    return {
      urn: makeUrn({
        accountId: this.ctx.accountId,
        capability: DNS,
        resourceType: "record",
        providerResourceId: `${zoneId}/${recordId}`,
      }),
      core,
      ext: {},
      raw: { fake: true },
      meta: this.meta(),
    };
  }

  private domainResource(core: RegisteredDomainCore): Resource<RegisteredDomainCore> {
    return {
      urn: makeUrn({
        accountId: this.ctx.accountId,
        capability: DOMAIN_REGISTRATION,
        resourceType: "domain",
        providerResourceId: core.domain,
      }),
      core,
      ext: {},
      raw: { fake: true },
      meta: this.meta(),
    };
  }

  private zoneOf(urn: ResourceUrn) {
    const parsed = this.parseOwn(urn);
    const zone = [...this.data.zones.values()].find(
      (z) => z.id === parsed.providerResourceId,
    );
    if (!zone) throw new NotFoundError("no zone");
    return zone;
  }

  private recordOf(urn: ResourceUrn) {
    const parsed = this.parseOwn(urn);
    const slash = parsed.providerResourceId.indexOf("/");
    const zoneId = parsed.providerResourceId.slice(0, slash);
    const id = parsed.providerResourceId.slice(slash + 1);
    const zone = [...this.data.zones.values()].find((z) => z.id === zoneId);
    if (!zone) throw new NotFoundError("no zone");
    return { zone, id };
  }
}
