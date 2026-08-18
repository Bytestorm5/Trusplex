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
import {
  DEPLOYMENT_DECLARATIONS,
  DEPLOYMENT_FEATURES,
  RollbackBlockedError,
  SERVICE_DEPLOYMENT,
  envValueKindFeature,
  kindFeature,
  runtimeContractFeature,
  sourceInputFeature,
  type EnvVarEdit,
  type EnvVarValue,
  type EnvWriteResult,
  type ReleaseCore,
  type ReleasePlan,
  type ServiceDeploymentCapability,
  type WorkloadCore,
} from "@trusplex/capability-service-deployment";

export interface FakeRelease {
  id: string;
  label: string;
  /** Non-null → planRelease reports this blocker and apply refuses. */
  blocked: string | null;
  /** Non-null → the plan flags irreversibility with this reason. */
  irreversibleReason: string | null;
}

export interface FakeWorkload {
  releases: FakeRelease[];
  activeReleaseId: string;
  env: Map<string, EnvVarValue>;
  /** §6.1 rule 4: env writes save but do not ship until a separate deploy. */
  envRequiresDeploy: boolean;
}

export function makeFakeWorkload(options: {
  releases: Array<Partial<FakeRelease> & { id: string; label: string }>;
  activeReleaseId: string;
  env?: Record<string, EnvVarValue>;
  envRequiresDeploy?: boolean;
}): FakeWorkload {
  return {
    releases: options.releases.map((release) => ({
      blocked: null,
      irreversibleReason: null,
      ...release,
    })),
    activeReleaseId: options.activeReleaseId,
    env: new Map(Object.entries(options.env ?? {})),
    envRequiresDeploy: options.envRequiresDeploy ?? false,
  };
}

export interface FakeVendorAccount {
  fingerprint: string;
  zones: Map<string, { id: string; records: Map<string, DnsRecordCore> }>;
  /** Domains available for registration at this vendor. */
  availableDomains: Set<string>;
  registered: Map<string, RegisteredDomainCore>;
  supportsRegistration: boolean;
  /** Terms this vendor's trademark register reports hits for; null = no trademark capability. */
  trademarkHits: Set<string> | null;
  /** Deployable workloads by name; empty map = no deployments to show. */
  workloads: Map<string, FakeWorkload>;
}

export function makeVendorAccount(
  fingerprint: string,
  zoneNames: string[],
  options: {
    supportsRegistration?: boolean;
    trademarkHits?: string[];
    workloads?: Record<string, FakeWorkload>;
  } = {},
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
    workloads: new Map(Object.entries(options.workloads ?? {})),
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
      capabilities: [DNS, DOMAIN_REGISTRATION, TRADEMARK_SEARCH, SERVICE_DEPLOYMENT],
      linkedWrites: [],
      extensions: {
        [DNS]: [],
        [DOMAIN_REGISTRATION]: [],
        [TRADEMARK_SEARCH]: [],
        [SERVICE_DEPLOYMENT]: [],
      },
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
    TrademarkSearchCapability,
    ServiceDeploymentCapability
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
    if (capability === SERVICE_DEPLOYMENT) {
      return {
        capability: SERVICE_DEPLOYMENT,
        supports: [
          DEPLOYMENT_FEATURES.workloadList,
          DEPLOYMENT_FEATURES.workloadGet,
          DEPLOYMENT_FEATURES.releaseList,
          DEPLOYMENT_FEATURES.releasePlan,
          DEPLOYMENT_FEATURES.releaseApply,
          DEPLOYMENT_FEATURES.envRead,
          DEPLOYMENT_FEATURES.envWrite,
          kindFeature("web"),
          runtimeContractFeature("http_server"),
          sourceInputFeature("dockerfile"),
          envValueKindFeature("literal"),
          envValueKindFeature("write_only"),
        ],
        limits: {
          [DEPLOYMENT_DECLARATIONS.deployGranularity]: "workload",
          [DEPLOYMENT_DECLARATIONS.releaseModel]: "pointer",
          [DEPLOYMENT_DECLARATIONS.regionsModel]: "single",
        },
      };
    }
    throw new UnsupportedError(`no ${capability}`);
  }

  capability(capability: Capability): unknown {
    if (capability === TRADEMARK_SEARCH) {
      return this.data.trademarkHits !== null ? this : null;
    }
    return capability === DNS ||
      capability === DOMAIN_REGISTRATION ||
      capability === SERVICE_DEPLOYMENT
      ? this
      : null;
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

  // ── service_deployment ────────────────────────────────────────────

  async listWorkloads(): Promise<Resource<WorkloadCore>[]> {
    return [...this.data.workloads.keys()].map((name) =>
      this.workloadResource(name),
    );
  }

  async getWorkload(workload: ResourceUrn): Promise<Resource<WorkloadCore>> {
    return this.workloadResource(this.workloadNameOf(workload));
  }

  async listReleases(workload: ResourceUrn): Promise<Resource<ReleaseCore>[]> {
    const name = this.workloadNameOf(workload);
    const data = this.data.workloads.get(name)!;
    return data.releases.map((release) => ({
      urn: makeUrn({
        accountId: this.ctx.accountId,
        capability: SERVICE_DEPLOYMENT,
        resourceType: "release",
        providerResourceId: `${name}/${release.id}`,
      }),
      core: {
        label: release.label,
        createdAt: null,
        author: null,
        message: null,
        trafficPercent: release.id === data.activeReleaseId ? 100 : 0,
      },
      ext: {},
      raw: { fake: true },
      meta: this.meta(),
    }));
  }

  async planRelease(
    workload: ResourceUrn,
    target: ResourceUrn,
  ): Promise<ReleasePlan> {
    const { data, release, active } = this.releaseOf(workload, target);
    return {
      kind:
        data.releases.indexOf(release) >= data.releases.indexOf(active)
          ? "promote"
          : "rollback",
      targetLabel: release.label,
      summary: [`traffic: ${active.label} 100% → ${release.label} 100%`],
      irreversible: release.irreversibleReason !== null,
      irreversibleReasons:
        release.irreversibleReason !== null ? [release.irreversibleReason] : [],
      blockers: release.blocked !== null ? [release.blocked] : [],
      sideEffects: [],
    };
  }

  async applyRelease(
    workload: ResourceUrn,
    target: ResourceUrn,
  ): Promise<Resource<WorkloadCore>> {
    const { data, release } = this.releaseOf(workload, target);
    if (release.blocked !== null) {
      throw new RollbackBlockedError(release.blocked, [release.blocked]);
    }
    data.activeReleaseId = release.id;
    return this.getWorkload(workload);
  }

  async setEnvVars(
    workload: ResourceUrn,
    edits: EnvVarEdit[],
  ): Promise<EnvWriteResult> {
    const name = this.workloadNameOf(workload);
    const data = this.data.workloads.get(name)!;
    for (const edit of edits) {
      const existing = data.env.get(edit.key);
      if (existing && existing.kind !== "literal") {
        throw new ValidationError(`${edit.key} is not readable — not touching it`);
      }
      if (edit.op === "set") {
        data.env.set(edit.key, edit.value);
      } else {
        if (!data.env.delete(edit.key)) {
          throw new NotFoundError(`no env var ${edit.key}`);
        }
      }
    }
    return {
      workload: await this.getWorkload(workload),
      deployed: !data.envRequiresDeploy,
    };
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

  private workloadResource(name: string): Resource<WorkloadCore> {
    const data = this.data.workloads.get(name);
    if (!data) throw new NotFoundError(`no workload ${name}`);
    return {
      urn: makeUrn({
        accountId: this.ctx.accountId,
        capability: SERVICE_DEPLOYMENT,
        resourceType: "workload",
        providerResourceId: name,
      }),
      core: {
        name,
        kind: "web",
        runtimeContract: "http_server",
        source: { type: "dockerfile", registry: null, builder: null, ref: null },
        resources: { cpu: null, memoryMb: null, instanceClass: null },
        env: [...data.env.entries()].map(([key, value]) => ({ key, value })),
        health: { path: null, port: null, timeoutSeconds: null },
        domains: [],
      },
      ext: {},
      raw: { fake: true },
      meta: this.meta(),
    };
  }

  private workloadNameOf(urn: ResourceUrn): string {
    const parsed = this.parseOwn(urn);
    if (!this.data.workloads.has(parsed.providerResourceId)) {
      throw new NotFoundError(`no workload ${parsed.providerResourceId}`);
    }
    return parsed.providerResourceId;
  }

  private releaseOf(workloadUrn: ResourceUrn, targetUrn: ResourceUrn) {
    const name = this.workloadNameOf(workloadUrn);
    const data = this.data.workloads.get(name)!;
    const parsed = this.parseOwn(targetUrn);
    const releaseId = parsed.providerResourceId.slice(name.length + 1);
    const release = data.releases.find((r) => r.id === releaseId);
    if (!release) throw new NotFoundError(`no release ${releaseId}`);
    const active = data.releases.find((r) => r.id === data.activeReleaseId)!;
    return { data, release, active };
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
