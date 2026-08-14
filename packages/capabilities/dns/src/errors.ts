/**
 * Capability-specific error refinements (spec §6). These stay inside the
 * kernel taxonomy — a refinement is a subclass with structured fields, not
 * a new code.
 */

import { ConflictError, type TrusplexErrorOptions } from "@trusplex/kernel";

/**
 * The zone already holds a record that conflicts with the write — e.g. a
 * CNAME at a name that has other data, or an exact duplicate.
 */
export class DnsRecordConflictError extends ConflictError {
  readonly conflictingName: string;

  constructor(
    message: string,
    conflictingName: string,
    options: TrusplexErrorOptions = {},
  ) {
    super(message, options);
    this.conflictingName = conflictingName;
  }
}
