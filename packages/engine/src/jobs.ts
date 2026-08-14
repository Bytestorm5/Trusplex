/**
 * The job runner. The worker app owns the loop (spec §9.2); the engine
 * owns the work. One job type exists in this slice: DNS propagation
 * checks. `tick()` is idempotent and safe to call from tests, the worker
 * interval, or an ad-hoc "check now" button.
 */

import type { Logger } from "@trusplex/kernel";
import type { DnsService } from "./dns.js";
import type { PropagationChecker } from "./propagation.js";

export class JobRunner {
  private readonly dns: DnsService;
  private readonly checker: PropagationChecker;
  private readonly logger: Logger;

  constructor(options: {
    dns: DnsService;
    checker: PropagationChecker;
    logger: Logger;
  }) {
    this.dns = options.dns;
    this.checker = options.checker;
    this.logger = options.logger;
  }

  /** Runs every due propagation check once. Returns how many were checked. */
  async tick(now: Date = new Date()): Promise<number> {
    const due = this.dns
      .changes({ pendingOnly: true })
      .filter((change) => new Date(change.nextCheckAt) <= now);

    for (const change of due) {
      try {
        const outcome = await this.checker.check(change.expected);
        const updated = await this.dns.recordCheck(change.id, outcome);
        this.logger.info("propagation check", {
          change: change.id,
          status: updated.status,
          attempts: updated.attempts,
        });
      } catch (error) {
        this.logger.warn("propagation check failed", {
          change: change.id,
          error: String(error),
        });
      }
    }
    return due.length;
  }
}
