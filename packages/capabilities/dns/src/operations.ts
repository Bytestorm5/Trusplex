/**
 * Verb signatures every dns implementation must satisfy (spec §6).
 *
 * Addressing: zones and records are always addressed by URN above the
 * connector layer (spec §7.3). An implementation must reject — with
 * ValidationError — any URN whose accountId is not its own: a URN minted by
 * account A must never be executed against account B.
 */

import {
  type Capability,
  type Resource,
  type ResourceUrn,
  asCapability,
} from "@trusplex/kernel";
import type {
  DnsRecordCore,
  DnsRecordInput,
  DnsRecordPatch,
  DnsZoneCore,
} from "./schema.js";

export const DNS: Capability = asCapability("dns");

/** URN resource types used by this capability. */
export const DNS_RESOURCE = {
  zone: "zone",
  record: "record",
} as const;

export interface DnsCapability {
  listZones(): Promise<Resource<DnsZoneCore>[]>;
  /** Resolve a zone by apex name; null when this account does not hold it. */
  findZone(name: string): Promise<Resource<DnsZoneCore> | null>;
  listRecords(zone: ResourceUrn): Promise<Resource<DnsRecordCore>[]>;
  getRecord(record: ResourceUrn): Promise<Resource<DnsRecordCore>>;
  createRecord(
    zone: ResourceUrn,
    input: DnsRecordInput,
  ): Promise<Resource<DnsRecordCore>>;
  updateRecord(
    record: ResourceUrn,
    patch: DnsRecordPatch,
  ): Promise<Resource<DnsRecordCore>>;
  deleteRecord(record: ResourceUrn): Promise<void>;
}
