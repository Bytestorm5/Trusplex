/**
 * Core schemas for trademark_search. A screen is an answer from a real
 * register (USPTO TSDR, EUIPO, WIPO Global Brand DB…) reached through a
 * Connection holding that register's API credentials — never a fabricated
 * "clear" and never a keyless scrape dressed up as one.
 */

import { z } from "zod";

export const trademarkQuerySchema = z.object({
  /** The term to screen, e.g. the working name of a domain search. */
  term: z.string().min(1).max(200),
  /** Optional Nice classes to narrow the screen; empty = all. */
  niceClasses: z.array(z.number().int().min(1).max(45)).default([]),
});
export type TrademarkQuery = z.infer<typeof trademarkQuerySchema>;

export const trademarkScreenCoreSchema = z.object({
  term: z.string().min(1),
  /**
   * `hits` = live or pending marks matched; `clear` = the register answered
   * and nothing matched; `unknown` = the register could not answer
   * (throttled, partial outage) — never fabricate `clear` from silence.
   */
  status: z.enum(["hits", "clear", "unknown"]),
  registries: z.array(
    z.object({
      registry: z.string(),
      hits: z.number().int().nonnegative().nullable(),
      /** Deep link for a human to review the matches. */
      url: z.string().nullable(),
    }),
  ),
  note: z.string().nullable(),
});
export type TrademarkScreenCore = z.infer<typeof trademarkScreenCoreSchema>;
