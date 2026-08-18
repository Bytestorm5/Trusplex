/**
 * Capability-specific error refinements. These stay inside the kernel
 * taxonomy — a refinement is a subclass with structured fields, not a new
 * code.
 */

import { ConflictError, type TrusplexErrorOptions } from "@trusplex/kernel";

/**
 * The requested release cannot be applied because a hard blocker stands in
 * the way — a Durable Object lifecycle boundary, a deleted resource the
 * target still references (§5.4). The blockers list is the same one the
 * pre-apply plan carries, so a caller that skipped planning still learns
 * everything the plan would have said.
 */
export class RollbackBlockedError extends ConflictError {
  readonly blockers: readonly string[];

  constructor(
    message: string,
    blockers: readonly string[],
    options: TrusplexErrorOptions = {},
  ) {
    super(message, options);
    this.blockers = blockers;
  }
}
