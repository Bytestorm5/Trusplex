/**
 * The Core DnsRecord (spec §6). Core is the portable, guaranteed layer of
 * the envelope; anything provider-specific (Cloudflare's `proxied`, tags,
 * comments) lives in `ext.<connector>.*`, declared by JSON Schema in the
 * connector manifest.
 *
 * Versioning: this schema is a public contract from the moment a second
 * connector implements it. Additive changes are minor; any change to an
 * existing field is major and requires a coordinated connector bump.
 */

import { z } from "zod";

export const dnsRecordTypeSchema = z.enum([
  "A",
  "AAAA",
  "CNAME",
  "TXT",
  "MX",
  "NS",
  "SRV",
  "CAA",
  "PTR",
  "ALIAS",
  "HTTPS",
  "SVCB",
  "NAPTR",
  "SSHFP",
  "TLSA",
  "SMIMEA",
  "CERT",
  "DNSKEY",
  "DS",
  "LOC",
  "URI",
  "SPF",
]);
export type DnsRecordType = z.infer<typeof dnsRecordTypeSchema>;

/** RFC 1035 owner name, fully qualified, no trailing dot. */
const fqdn = z
  .string()
  .min(1)
  .max(253)
  .regex(
    /^(?:\*\.)?(?:[a-zA-Z0-9_](?:[a-zA-Z0-9_-]{0,61}[a-zA-Z0-9_])?\.)*[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/,
    "not a valid DNS name",
  );

export const dnsRecordCoreSchema = z.object({
  /** Fully-qualified owner name (`www.example.com`, `*.example.com`). */
  name: fqdn,
  type: dnsRecordTypeSchema,
  /** Record data in canonical presentation format. */
  content: z.string().min(1),
  /**
   * Seconds, or null when the provider manages the TTL ("auto"). A provider
   * sentinel like Cloudflare's `ttl: 1` maps to null here; the sentinel
   * survives untouched in `raw`.
   */
  ttl: z.number().int().positive().nullable(),
  /** MX/SRV/URI priority; null for types that have none. */
  priority: z.number().int().nonnegative().nullable(),
});
export type DnsRecordCore = z.infer<typeof dnsRecordCoreSchema>;

export const dnsZoneCoreSchema = z.object({
  /** Apex name, no trailing dot. */
  name: fqdn,
  status: z.enum(["active", "pending", "unknown"]),
  nameservers: z.array(z.string()),
});
export type DnsZoneCore = z.infer<typeof dnsZoneCoreSchema>;

/**
 * Write input. `ext` carries namespaced extension values for the target
 * connector (e.g. `{ "ext.cloudflare.proxied": true }`); a connector must
 * reject — with ValidationError — extension keys it does not declare.
 */
export const dnsRecordInputSchema = z.object({
  name: fqdn,
  type: dnsRecordTypeSchema,
  content: z.string().min(1),
  ttl: z.number().int().positive().nullable().optional(),
  priority: z.number().int().nonnegative().nullable().optional(),
  ext: z.record(z.string(), z.unknown()).optional(),
});
export type DnsRecordInput = z.infer<typeof dnsRecordInputSchema>;

export const dnsRecordPatchSchema = dnsRecordInputSchema.partial();
export type DnsRecordPatch = z.infer<typeof dnsRecordPatchSchema>;
