/**
 * Provider shape ↔ Core mapping for dns. The full Cloudflare payload always
 * survives in `raw`; Core carries only what is portable; everything else
 * rides in declared `ext.cloudflare.*` keys.
 */

import {
  type AccountId,
  type ConnectorId,
  type Resource,
  ValidationError,
  makeUrn,
} from "@trusplex/kernel";
import {
  DNS,
  DNS_RESOURCE,
  dnsRecordCoreSchema,
  dnsZoneCoreSchema,
  type DnsRecordCore,
  type DnsRecordInput,
  type DnsRecordPatch,
  type DnsZoneCore,
} from "@trusplex/capability-dns";
import {
  EXT_COMMENT,
  EXT_PROXIABLE,
  EXT_PROXIED,
  EXT_TAGS,
  WRITABLE_EXT_KEYS,
} from "./extensions.js";

export interface CloudflareZone {
  id: string;
  name: string;
  status: string;
  name_servers?: string[];
  [key: string]: unknown;
}

export interface CloudflareDnsRecord {
  id: string;
  name: string;
  type: string;
  content: string;
  ttl: number;
  priority?: number;
  proxied?: boolean;
  proxiable?: boolean;
  comment?: string | null;
  tags?: string[];
  [key: string]: unknown;
}

export interface MappingContext {
  accountId: AccountId;
  connectorId: ConnectorId;
  fetchedAt: string;
}

/** Cloudflare's `ttl: 1` sentinel means "automatic"; Core says null. */
const CF_TTL_AUTO = 1;

export function zoneToResource(
  zone: CloudflareZone,
  ctx: MappingContext,
): Resource<DnsZoneCore> {
  const core = dnsZoneCoreSchema.parse({
    name: zone.name,
    status:
      zone.status === "active"
        ? "active"
        : zone.status === "pending" || zone.status === "initializing"
          ? "pending"
          : "unknown",
    nameservers: zone.name_servers ?? [],
  });
  return {
    urn: makeUrn({
      accountId: ctx.accountId,
      capability: DNS,
      resourceType: DNS_RESOURCE.zone,
      providerResourceId: zone.id,
    }),
    core,
    ext: {},
    raw: zone,
    meta: {
      accountId: ctx.accountId,
      connectorId: ctx.connectorId,
      fetchedAt: ctx.fetchedAt,
    },
  };
}

export function recordToResource(
  record: CloudflareDnsRecord,
  zoneId: string,
  ctx: MappingContext,
): Resource<DnsRecordCore> {
  const core = dnsRecordCoreSchema.parse({
    name: record.name,
    type: record.type,
    content: record.content,
    ttl: record.ttl === CF_TTL_AUTO ? null : record.ttl,
    priority: record.priority ?? null,
  });
  const ext: Record<string, unknown> = {};
  if (record.proxied !== undefined) ext[EXT_PROXIED] = record.proxied;
  if (record.proxiable !== undefined) ext[EXT_PROXIABLE] = record.proxiable;
  if (record.comment !== undefined) ext[EXT_COMMENT] = record.comment;
  if (record.tags !== undefined) ext[EXT_TAGS] = record.tags;

  return {
    urn: makeUrn({
      accountId: ctx.accountId,
      capability: DNS,
      resourceType: DNS_RESOURCE.record,
      // Cloudflare addresses records inside a zone, so the provider id is composite.
      providerResourceId: `${zoneId}/${record.id}`,
    }),
    core,
    ext,
    raw: record,
    meta: {
      accountId: ctx.accountId,
      connectorId: ctx.connectorId,
      fetchedAt: ctx.fetchedAt,
    },
  };
}

/** Core input (+ declared ext) → Cloudflare write payload. */
export function inputToPayload(
  input: DnsRecordInput | DnsRecordPatch,
): Record<string, unknown> {
  if (input.type === "SRV") {
    throw new ValidationError(
      "SRV writes need Cloudflare's structured `data` object — not supported in this slice",
    );
  }
  const payload: Record<string, unknown> = {};
  if (input.name !== undefined) payload["name"] = input.name;
  if (input.type !== undefined) payload["type"] = input.type;
  if (input.content !== undefined) payload["content"] = input.content;
  if (input.ttl !== undefined) payload["ttl"] = input.ttl ?? CF_TTL_AUTO;
  if (input.priority !== undefined && input.priority !== null)
    payload["priority"] = input.priority;

  for (const [key, value] of Object.entries(input.ext ?? {})) {
    if (!WRITABLE_EXT_KEYS.has(key)) {
      throw new ValidationError(
        `Undeclared or read-only extension key for cloudflare dns: ${key}`,
      );
    }
    if (key === EXT_PROXIED) payload["proxied"] = value;
    if (key === EXT_COMMENT) payload["comment"] = value;
    if (key === EXT_TAGS) payload["tags"] = value;
  }
  return payload;
}

/** Parses a record URN's composite provider id back into zone + record ids. */
export function splitRecordProviderId(providerResourceId: string): {
  zoneId: string;
  recordId: string;
} {
  const slash = providerResourceId.indexOf("/");
  if (slash <= 0 || slash === providerResourceId.length - 1) {
    throw new ValidationError(
      `Malformed cloudflare dns record id: ${providerResourceId}`,
    );
  }
  return {
    zoneId: providerResourceId.slice(0, slash),
    recordId: providerResourceId.slice(slash + 1),
  };
}
