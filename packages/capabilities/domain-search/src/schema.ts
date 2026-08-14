/**
 * Core schemas for domain_search. Search is mostly in-house functionality:
 * candidates are generated locally; availability comes from RDAP (ICANN's
 * registry protocol), presence from DNS, name-collision risk from web
 * search and trademark registries. Registrar-priced availability lives in
 * domain_registration — the engine composes both.
 */

import { z } from "zod";

const label = z
  .string()
  .min(1)
  .max(63)
  .regex(/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/, "not a valid DNS label");

const tld = z
  .string()
  .min(2)
  .max(63)
  .regex(/^[a-z][a-z0-9-]*$/, "not a valid TLD");

const domainName = z
  .string()
  .regex(
    /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/,
    "not a valid domain name",
  );

export const searchQuerySchema = z.object({
  /** The working name, e.g. `trusplex`. Normalised to a DNS label. */
  base: label,
  /** TLDs the user favours. Empty = a sensible default set. */
  tlds: z.array(tld).default([]),
  /** Also generate variants (prefixes/suffixes/hyphenation). */
  variants: z.boolean().default(true),
  limit: z.number().int().min(1).max(100).default(24),
});
export type SearchQuery = z.infer<typeof searchQuerySchema>;

export const nameCandidateSchema = z.object({
  domain: domainName,
  label,
  tld,
  source: z.enum(["exact", "variant"]),
});
export type NameCandidate = z.infer<typeof nameCandidateSchema>;

export const availabilitySignalSchema = z.object({
  domain: domainName,
  verdict: z.enum(["available", "registered", "unknown"]),
  /**
   * `authoritative` = the TLD registry's RDAP answered.
   * `heuristic` = inferred (DNS presence, bootstrap gap…).
   */
  confidence: z.enum(["authoritative", "heuristic"]),
  /** e.g. which RDAP server answered, or why the verdict is unknown. */
  detail: z.string().nullable(),
  /** Current registration's expiry when the registry discloses it. */
  expiresAt: z.string().nullable(),
});
export type AvailabilitySignal = z.infer<typeof availabilitySignalSchema>;

export const webPresenceSignalSchema = z.object({
  domain: domainName,
  /** null = could not determine. */
  hasPresence: z.boolean().nullable(),
  /** Human-readable observations: "NS delegation exists", "resolves to 203.0.113.7"… */
  observations: z.array(z.string()),
});
export type WebPresenceSignal = z.infer<typeof webPresenceSignalSchema>;

export const trademarkSignalSchema = z.object({
  term: z.string().min(1),
  status: z.enum(["hits", "clear", "unchecked"]),
  registries: z.array(
    z.object({
      registry: z.string(),
      hits: z.number().int().nonnegative().nullable(),
      /** Deep link for a human to review the register. */
      url: z.string().nullable(),
    }),
  ),
  note: z.string().nullable(),
});
export type TrademarkSignal = z.infer<typeof trademarkSignalSchema>;
