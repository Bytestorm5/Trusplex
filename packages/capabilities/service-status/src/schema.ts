/**
 * Core schemas for service_status: the observed health of a named service —
 * a vendor the project depends on, or the operator's own product. Answers
 * come from a status source that was actually asked (a status page, a
 * crowd-report aggregator, a keyed enterprise API); `unknown` is a
 * first-class answer and silence is never dressed up as `operational`.
 */

import { z } from "zod";
import { STATUS_LEVELS, type StatusLevel } from "@trusplex/kernel";

/** The kernel's closed level set, as a zod enum for Core validation. */
export const statusLevelSchema = z.enum(
  STATUS_LEVELS as [StatusLevel, ...StatusLevel[]],
);

/**
 * A service a source can answer for. `service` is the SOURCE-side
 * identifier and is only meaningful to the implementation that returned it
 * — pass it back verbatim to `currentStatus`.
 */
export const monitoredServiceCoreSchema = z.object({
  /** Source-side id, e.g. `statuspage:https://status.example.com` or `downdetector:example`. */
  service: z.string().min(1),
  /** What to call it in a dashboard row. */
  name: z.string().min(1),
  /** Where a human reads more; null when the source has no page to offer. */
  url: z.string().nullable(),
});
export type MonitoredServiceCore = z.infer<typeof monitoredServiceCoreSchema>;

export const serviceStatusCoreSchema = z.object({
  service: z.string().min(1),
  name: z.string().min(1),
  level: statusLevelSchema,
  /** Short line in the source's words ("Elevated API error rates"); null when it offers none. */
  summary: z.string().nullable(),
  /** ISO-8601 instant the source was asked, from the injected clock. */
  checkedAt: z.string().min(1),
  url: z.string().nullable(),
});
export type ServiceStatusCore = z.infer<typeof serviceStatusCoreSchema>;
