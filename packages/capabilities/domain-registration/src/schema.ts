/**
 * Core schemas for domain_registration. RDAP-versus-registrar-API
 * divergence is deliberate first-slice territory (spec §12): the same Core
 * must be reachable from both.
 */

import { z } from "zod";

const domainName = z
  .string()
  .min(3)
  .max(253)
  .regex(
    /^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}$/,
    "not a valid domain name",
  )
  .transform((value) => value.toLowerCase());

export const registeredDomainCoreSchema = z.object({
  /** Lowercased FQDN, no trailing dot. */
  domain: domainName,
  status: z.enum(["active", "expiring", "transferring", "suspended", "unknown"]),
  /** ISO-8601, or null when the registrar does not disclose it. */
  expiresAt: z.string().nullable(),
  /** null = registrar does not expose the toggle over this token. */
  autoRenew: z.boolean().nullable(),
  /** Registrar transfer lock. null = not exposed. */
  locked: z.boolean().nullable(),
  nameservers: z.array(z.string()),
});
export type RegisteredDomainCore = z.infer<typeof registeredDomainCoreSchema>;

export const domainAvailabilityCoreSchema = z.object({
  domain: domainName,
  /** null = the registrar could not answer (throttled, unsupported TLD…). */
  available: z.boolean().nullable(),
  /** Premium-priced name, when the registrar flags it. */
  premium: z.boolean().nullable(),
  /** Registration price in `currency`, when disclosed. */
  price: z.number().nullable(),
  currency: z.string().nullable(),
});
export type DomainAvailabilityCore = z.infer<typeof domainAvailabilityCoreSchema>;

export const registrationRequestSchema = z.object({
  domain: domainName,
  years: z.number().int().min(1).max(10).default(1),
  autoRenew: z.boolean().default(true),
  /**
   * Registrant contact reference. Registrars differ wildly here; the first
   * slice keeps it opaque — a connector maps it or rejects with
   * ValidationError naming what it needs.
   */
  contact: z.record(z.string(), z.unknown()).optional(),
});
export type RegistrationRequest = z.infer<typeof registrationRequestSchema>;
