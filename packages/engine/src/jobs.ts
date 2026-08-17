/**
 * The job runner (ADR-0008). The ENGINE owns the work; nothing owns the
 * loop. `tick()` is the single idempotent unit of background work — DNS
 * propagation checks and monitoring status samples in this slice — and
 * every scheduler drives the same method:
 *
 *   - hosted: a platform cron hits the web app's /api/heartbeat
 *   - local:  the optional worker calls it on an interval
 *   - tests / "check now" buttons: call it directly
 *
 * Overlapping invocations in one process coalesce into the single in-flight
 * run; a cross-process double-tick merely re-reads a due change (attempts
 * advance, state stays correct) — the design assumption is at-least-once
 * scheduling, never exactly-once.
 */

import type { Logger } from "@trusplex/kernel";
import type { DnsService } from "./dns.js";
import type { MonitoringService } from "./monitoring.js";
import type { PropagationChecker } from "./propagation.js";

export interface TickResult {
  /** Due changes processed by this run. */
  checked: number;
  /** Changes still propagating after this run. */
  pending: number;
  /** Monitoring subjects (dependencies + watched services) sampled by this run. */
  statusChecks: number;
  /** TLS hostnames whose certificates were re-checked by this run. */
  tlsChecks: number;
}

export class JobRunner {
  private readonly dns: DnsService;
  private readonly checker: PropagationChecker;
  private readonly monitoring: MonitoringService;
  private readonly logger: Logger;
  /** Coalesces overlapping heartbeats into one run per process. */
  private inFlight: Promise<TickResult> | null = null;

  constructor(options: {
    dns: DnsService;
    checker: PropagationChecker;
    monitoring: MonitoringService;
    logger: Logger;
  }) {
    this.dns = options.dns;
    this.checker = options.checker;
    this.monitoring = options.monitoring;
    this.logger = options.logger;
  }

  /**
   * Runs every due propagation check once. Concurrent callers share the
   * in-flight run — hammering the heartbeat cannot multiply work.
   */
  tick(now: Date = new Date()): Promise<TickResult> {
    if (this.inFlight) return this.inFlight;
    this.inFlight = this.run(now).finally(() => {
      this.inFlight = null;
    });
    return this.inFlight;
  }

  private async run(now: Date): Promise<TickResult> {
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
    // Status sampling is interval-guarded per subject inside the service,
    // so a fast heartbeat re-asks nobody (at-least-once, never a stampede).
    let statusChecks = 0;
    let tlsChecks = 0;
    try {
      const sampled = await this.monitoring.sample(now);
      statusChecks = sampled.statusChecks;
      tlsChecks = sampled.tlsChecks;
      if (statusChecks + tlsChecks > 0) {
        this.logger.info("monitoring sample", {
          subjects: statusChecks,
          certificates: tlsChecks,
        });
      }
    } catch (error) {
      this.logger.warn("monitoring sample failed", { error: String(error) });
    }

    return {
      checked: due.length,
      pending: this.dns.changes({ pendingOnly: true }).length,
      statusChecks,
      tlsChecks,
    };
  }
}
