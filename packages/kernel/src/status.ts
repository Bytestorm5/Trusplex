/**
 * Connector status reporting. A connector may report the health of the
 * vendor service behind a Provider Account — as one general report for the
 * whole vendor, and optionally as a sharper per-capability report where the
 * vendor distinguishes (Cloudflare's status page has a DNS component; the
 * API being up says nothing about Registrar).
 *
 * The fallback contract, resolved by the ENGINE, never here:
 *
 *   1. capability-specific — the object returned by
 *      `instance.capability(x)` implements {@link StatusReporter}
 *   2. general — the instance itself implements `status()`
 *   3. none — the connector stays silent, and the dashboard says
 *      "unknown" rather than inventing a verdict
 *
 * Reporting is OPTIONAL at every level. A bare Git remote has no status
 * endpoint to ask, and an honest "unknown" beats a fabricated "operational"
 * — the same never-fabricate rule the trademark capability set (ADR-0009).
 */

/**
 * The closed set of health levels. `unknown` is a first-class answer:
 * a vendor that could not be asked, not a vendor that is fine.
 */
export type StatusLevel = "operational" | "degraded" | "down" | "unknown";

export const STATUS_LEVELS: readonly StatusLevel[] = [
  "operational",
  "degraded",
  "down",
  "unknown",
];

/** Order for merging: the worst report wins a rollup. */
const SEVERITY: Record<StatusLevel, number> = {
  operational: 0,
  unknown: 1,
  degraded: 2,
  down: 3,
};

/** The worse of two levels — `down` beats `degraded` beats `unknown` beats `operational`. */
export const worstStatusLevel = (
  a: StatusLevel,
  b: StatusLevel,
): StatusLevel => (SEVERITY[a] >= SEVERITY[b] ? a : b);

export interface StatusReport {
  readonly level: StatusLevel;
  /** Short operator-facing line, in the vendor's words where possible. */
  readonly summary: string | null;
  /** ISO-8601 instant from the injected clock — never `new Date()` in a connector. */
  readonly checkedAt: string;
  /** Where a human reads more: the vendor status page or incident. */
  readonly url: string | null;
}

/** One point of reported history, oldest first when returned in a list. */
export interface StatusHistoryEntry {
  readonly at: string;
  readonly level: StatusLevel;
  readonly summary: string | null;
}

/**
 * Implemented by a capability implementation that can answer for its own
 * slice of the vendor (and by instances, via the optional methods on
 * `ConnectorInstance` — same shape, different scope). `statusHistory` is
 * optional at both levels: many vendors publish a current indicator but no
 * usable past.
 */
export interface StatusReporter {
  status(): Promise<StatusReport>;
  statusHistory?(): Promise<StatusHistoryEntry[]>;
}

/** Whether a capability implementation opts into status reporting. */
export const isStatusReporter = (value: unknown): value is StatusReporter =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as StatusReporter).status === "function";
