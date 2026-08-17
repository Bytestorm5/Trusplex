/**
 * Cloudflare implementation of the dns capability. Everything mutable lives
 * on this object, which lives on the instance — never at module scope.
 */

import {
  type CapabilityDeclaration,
  type InstanceContext,
  type Resource,
  type ResourceUrn,
  type StatusReport,
  type StatusReporter,
  ValidationError,
  asConnectorId,
  parseUrn,
} from "@trusplex/kernel";
import {
  DNS,
  DNS_FEATURES,
  DNS_LIMITS,
  DNS_RESOURCE,
  dnsRecordInputSchema,
  dnsRecordPatchSchema,
  type DnsCapability,
  type DnsRecordCore,
  type DnsRecordInput,
  type DnsRecordPatch,
  type DnsZoneCore,
} from "@trusplex/capability-dns";
import type { CloudflareClient } from "../core/client.js";
import type { CloudflareStatusSource } from "../core/status.js";
import {
  type CloudflareDnsRecord,
  type CloudflareZone,
  type MappingContext,
  inputToPayload,
  recordToResource,
  splitRecordProviderId,
  zoneToResource,
} from "./mapping.js";

export const CLOUDFLARE_ID = asConnectorId("cloudflare");

export class CloudflareDns implements DnsCapability, StatusReporter {
  private readonly ctx: InstanceContext;
  private readonly client: CloudflareClient;
  private readonly statusSource: CloudflareStatusSource;

  constructor(
    ctx: InstanceContext,
    client: CloudflareClient,
    statusSource: CloudflareStatusSource,
  ) {
    this.ctx = ctx;
    this.client = client;
    this.statusSource = statusSource;
  }

  /**
   * Capability-specific status (kernel StatusReporter): the DNS components
   * of Cloudflare's status page, not the whole vendor — a Workers incident
   * is not a DNS incident. The engine prefers this over the instance's
   * general report.
   */
  status(): Promise<StatusReport> {
    return this.statusSource.componentStatus(/\bDNS\b/i, "DNS");
  }

  declaration(): CapabilityDeclaration {
    return {
      capability: DNS,
      supports: [
        DNS_FEATURES.zoneList,
        DNS_FEATURES.recordList,
        DNS_FEATURES.recordCreate,
        DNS_FEATURES.recordUpdate,
        DNS_FEATURES.recordDelete,
        DNS_FEATURES.wildcard,
        DNS_FEATURES.caa,
      ],
      limits: {
        [DNS_LIMITS.minTtlSeconds]: 60,
      },
      notes: [
        "SRV writes need Cloudflare's structured data object — deferred to the next slice.",
        "ext.cloudflare.proxied toggles the edge proxy; it becomes an edge_proxy linked write later.",
      ],
    };
  }

  async listZones(): Promise<Resource<DnsZoneCore>[]> {
    const { results } = await this.client.paginate<CloudflareZone>("/zones");
    const ctx = this.mappingContext();
    return results.map((zone) => zoneToResource(zone, ctx));
  }

  async findZone(name: string): Promise<Resource<DnsZoneCore> | null> {
    const { results } = await this.client.paginate<CloudflareZone>("/zones", {
      name: name.toLowerCase(),
    });
    const zone = results[0];
    return zone ? zoneToResource(zone, this.mappingContext()) : null;
  }

  async listRecords(zone: ResourceUrn): Promise<Resource<DnsRecordCore>[]> {
    const zoneId = this.zoneIdOf(zone);
    const { results } = await this.client.paginate<CloudflareDnsRecord>(
      `/zones/${zoneId}/dns_records`,
    );
    const ctx = this.mappingContext();
    return results.map((record) => recordToResource(record, zoneId, ctx));
  }

  async getRecord(record: ResourceUrn): Promise<Resource<DnsRecordCore>> {
    const { zoneId, recordId } = this.recordIdsOf(record);
    const envelope = await this.client.request<CloudflareDnsRecord>(
      `/zones/${zoneId}/dns_records/${recordId}`,
    );
    return recordToResource(envelope.result, zoneId, this.mappingContext());
  }

  async createRecord(
    zone: ResourceUrn,
    input: DnsRecordInput,
  ): Promise<Resource<DnsRecordCore>> {
    const zoneId = this.zoneIdOf(zone);
    const parsed = dnsRecordInputSchema.parse(input);
    const envelope = await this.client.request<CloudflareDnsRecord>(
      `/zones/${zoneId}/dns_records`,
      { method: "POST", body: inputToPayload(parsed) },
    );
    return recordToResource(envelope.result, zoneId, this.mappingContext());
  }

  async updateRecord(
    record: ResourceUrn,
    patch: DnsRecordPatch,
  ): Promise<Resource<DnsRecordCore>> {
    const { zoneId, recordId } = this.recordIdsOf(record);
    const parsed = dnsRecordPatchSchema.parse(patch);
    const envelope = await this.client.request<CloudflareDnsRecord>(
      `/zones/${zoneId}/dns_records/${recordId}`,
      { method: "PATCH", body: inputToPayload(parsed) },
    );
    return recordToResource(envelope.result, zoneId, this.mappingContext());
  }

  async deleteRecord(record: ResourceUrn): Promise<void> {
    const { zoneId, recordId } = this.recordIdsOf(record);
    await this.client.request<{ id: string }>(
      `/zones/${zoneId}/dns_records/${recordId}`,
      { method: "DELETE" },
    );
  }

  private mappingContext(): MappingContext {
    return {
      accountId: this.ctx.accountId,
      connectorId: CLOUDFLARE_ID,
      fetchedAt: new Date(this.ctx.clock.now()).toISOString(),
    };
  }

  /** Parses and OWNERSHIP-CHECKS a urn (spec §7.3): foreign accounts are rejected. */
  private parseOwned(urn: ResourceUrn, resourceType: string) {
    const parsed = parseUrn(urn);
    if (parsed.accountId !== this.ctx.accountId) {
      throw new ValidationError(
        `URN ${urn} belongs to account ${parsed.accountId}, not ${this.ctx.accountId} — refusing cross-account execution`,
      );
    }
    if (parsed.capability !== DNS || parsed.resourceType !== resourceType) {
      throw new ValidationError(
        `URN ${urn} is not a dns ${resourceType} resource`,
      );
    }
    return parsed;
  }

  private zoneIdOf(zone: ResourceUrn): string {
    return this.parseOwned(zone, DNS_RESOURCE.zone).providerResourceId;
  }

  private recordIdsOf(record: ResourceUrn): {
    zoneId: string;
    recordId: string;
  } {
    return splitRecordProviderId(
      this.parseOwned(record, DNS_RESOURCE.record).providerResourceId,
    );
  }
}
