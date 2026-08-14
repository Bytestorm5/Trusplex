/**
 * Cloudflare Registrar shape ↔ Core mapping. Cloudflare's registrar API
 * manages domains already in the account (list, get, auto-renew, locks);
 * it takes no new registrations and answers no availability queries —
 * the declaration says so (spec §8.3) and the engine composes RDAP or
 * another registrar connection for those.
 */

import {
  type AccountId,
  type ConnectorId,
  type Resource,
  makeUrn,
} from "@trusplex/kernel";
import {
  DOMAIN_REGISTRATION,
  DOMAIN_REGISTRATION_RESOURCE,
  registeredDomainCoreSchema,
  type RegisteredDomainCore,
} from "@trusplex/capability-domain-registration";

export interface CloudflareRegistrarDomain {
  id?: string;
  name: string;
  expires_at?: string;
  auto_renew?: boolean;
  locked?: boolean;
  current_registrar?: string;
  status?: string;
  name_servers?: string[];
  [key: string]: unknown;
}

export interface RegistrarMappingContext {
  accountId: AccountId;
  connectorId: ConnectorId;
  fetchedAt: string;
}

function mapStatus(status: string | undefined): RegisteredDomainCore["status"] {
  switch ((status ?? "").toLowerCase()) {
    case "active":
    case "registered":
      return "active";
    case "expiring":
    case "expired":
      return "expiring";
    case "transferring":
    case "pending transfer":
    case "pending_transfer":
      return "transferring";
    case "suspended":
    case "hold":
      return "suspended";
    default:
      return "unknown";
  }
}

export function registrarDomainToResource(
  domain: CloudflareRegistrarDomain,
  ctx: RegistrarMappingContext,
): Resource<RegisteredDomainCore> {
  const core = registeredDomainCoreSchema.parse({
    domain: domain.name,
    status: mapStatus(domain.status),
    expiresAt: domain.expires_at ?? null,
    autoRenew: domain.auto_renew ?? null,
    locked: domain.locked ?? null,
    nameservers: domain.name_servers ?? [],
  });
  return {
    urn: makeUrn({
      accountId: ctx.accountId,
      capability: DOMAIN_REGISTRATION,
      resourceType: DOMAIN_REGISTRATION_RESOURCE.domain,
      providerResourceId: domain.name.toLowerCase(),
    }),
    core,
    ext: {},
    raw: domain,
    meta: {
      accountId: ctx.accountId,
      connectorId: ctx.connectorId,
      fetchedAt: ctx.fetchedAt,
    },
  };
}
