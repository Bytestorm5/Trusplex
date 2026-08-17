/**
 * Monitoring: what a project depends on, and what the operator watches.
 *
 * Two kinds of row on the monitoring page, one goal — when something
 * breaks, say in one glance which layer of the stack it is:
 *
 * - DEPENDENCIES are derived from the project's capability bindings: every
 *   Provider Account serving the project, with the vendor's own reported
 *   status per capability. Resolution is the kernel fallback — a
 *   capability implementation that reports (Cloudflare's dns) beats the
 *   instance's general report (the vendor rollup) beats silence, which is
 *   shown as `unknown`, never invented.
 *
 * - WATCHED SERVICES are added by hand: third parties the project relies on
 *   without a Connection, or the operator's own product, answered through
 *   any service_status source — the in-house keyless watcher (public status
 *   pages, Downdetector) or a bound Connection.
 *
 * Sampling rides `engine.jobs.tick()` (ADR-0008): at-least-once, interval-
 * guarded per subject, and a duplicate run merely re-confirms the current
 * level. Level changes append to per-subject history; steady state only
 * bumps `checkedAt`, so history is transitions, not noise.
 */

import {
  type AccountId,
  type Capability,
  type ConnectorId,
  ConflictError,
  NotFoundError,
  ValidationError,
  isStatusReporter,
  worstStatusLevel,
  type StatusLevel,
  type ConnectorInstance,
} from "@trusplex/kernel";
import {
  SERVICE_STATUS,
  type ServiceStatusCapability,
} from "@trusplex/capability-service-status";
import type { ProjectId } from "@trusplex/kernel";
import type { AccountService, ProviderAccountRow } from "./accounts.js";
import type { InstancePool, AccountRuntimeInfo } from "./instances.js";
import type { BindingService } from "./bindings.js";
import type { AuditLog } from "./audit.js";
import type { StateStore } from "./store/state-store.js";
import { ulid } from "./store/ulid.js";
import { type AuthContext, type Authorizer, actorOf } from "./types.js";

const SNAPSHOTS = "status_snapshots";
const MONITORS = "watched_services";
const NOTES = "monitoring_notes";

/** How often a subject is re-asked by the background sampler. */
const SAMPLE_INTERVAL_MS = 5 * 60 * 1000;
/** Level transitions kept per subject. */
const HISTORY_LIMIT = 50;
const NOTE_MAX = 2000;

/** Where an effective report came from — the fallback, made visible. */
export type StatusSource = "capability" | "general" | "external" | "none" | "error";

export interface StatusSnapshotRow {
  id: string;
  /** `account:<id>` (general), `account:<id>:<capability>`, or `monitor:<id>`. */
  subject: string;
  level: StatusLevel;
  summary: string | null;
  url: string | null;
  source: StatusSource;
  /** When this level/summary started — a new row is a transition. */
  firstSeenAt: string;
  /** Last confirmation of it. */
  checkedAt: string;
}

export interface WatchedServiceRow {
  id: string;
  projectId: ProjectId;
  /** The service_status source that answers for this watch. */
  connectorId: ConnectorId;
  /** null = an in-house source (no Provider Account exists, ADR-0009). */
  accountId: AccountId | null;
  /** Source-side service id, passed back verbatim (`statuspage:…`, `downdetector:…`). */
  service: string;
  name: string;
  url: string | null;
  createdAt: string;
  createdBy: string;
}

export interface MonitoringNoteRow {
  id: string;
  projectId: ProjectId;
  /** `account:<id>` or `monitor:<id>`. */
  target: string;
  note: string;
  updatedAt: string;
  updatedBy: string;
}

export interface EffectiveStatus {
  level: StatusLevel;
  summary: string | null;
  url: string | null;
  source: StatusSource;
  checkedAt: string | null;
}

export interface DependencyCapabilityStatus extends EffectiveStatus {
  capability: Capability;
}

export interface HistoryPoint {
  at: string;
  level: StatusLevel;
  summary: string | null;
  /** null for the general report; set for capability-specific entries. */
  capability: Capability | null;
}

export interface ProjectDependency {
  accountId: AccountId;
  connectorId: ConnectorId;
  label: string;
  slug: string;
  description: string;
  /** OUR credential state for the connection — distinct from the vendor's health. */
  connectionStatus: ProviderAccountRow["status"];
  capabilities: DependencyCapabilityStatus[];
  /** Worst effective level across the bound capabilities. */
  overall: StatusLevel;
  note: string | null;
  history: HistoryPoint[];
  lastCheckedAt: string | null;
}

export interface WatchedServiceView {
  monitor: WatchedServiceRow;
  /** What answers for this watch — a connection label, or the in-house watcher. */
  sourceLabel: string;
  status: EffectiveStatus;
  note: string | null;
  history: HistoryPoint[];
}

export interface MonitoringReport {
  dependencies: ProjectDependency[];
  watched: WatchedServiceView[];
}

export interface WatchCandidate {
  service: string;
  name: string;
  url: string | null;
}

export interface WatchSourceResult {
  connectorId: ConnectorId;
  accountId: AccountId | null;
  sourceLabel: string;
  candidates: WatchCandidate[];
  error: string | null;
}

/** An in-house service_status source, instantiated by createEngine. */
export interface InHouseWatcher {
  connectorId: ConnectorId;
  displayName: string;
  instance: ConnectorInstance;
  impl: ServiceStatusCapability;
}

export class MonitoringService {
  private readonly accounts: AccountService;
  private readonly pool: InstancePool;
  private readonly bindings: BindingService;
  private readonly audit: AuditLog;
  private readonly store: StateStore;
  private readonly authorizer: Authorizer;
  private readonly watchers: InHouseWatcher[];

  constructor(options: {
    accounts: AccountService;
    pool: InstancePool;
    bindings: BindingService;
    audit: AuditLog;
    store: StateStore;
    authorizer: Authorizer;
    watchers: InHouseWatcher[];
  }) {
    this.accounts = options.accounts;
    this.pool = options.pool;
    this.bindings = options.bindings;
    this.audit = options.audit;
    this.store = options.store;
    this.authorizer = options.authorizer;
    this.watchers = options.watchers;
  }

  // ── read ───────────────────────────────────────────────────────────

  async projectMonitoring(
    auth: AuthContext,
    projectId: ProjectId,
  ): Promise<MonitoringReport> {
    await this.authorizer.require(
      auth,
      "trusplex.monitoring.read",
      `trusplex.project:${projectId}`,
    );
    this.bindings.getProject(projectId);

    const snapshots = this.store.read<StatusSnapshotRow>(SNAPSHOTS);
    const notes = this.store
      .read<MonitoringNoteRow>(NOTES)
      .filter((row) => row.projectId === projectId);
    const noteOf = (target: string): string | null =>
      notes.find((row) => row.target === target)?.note ?? null;

    const dependencies = this.dependencyAccounts(projectId).map(
      ({ account, capabilities }) => {
        const general = latestFor(snapshots, `account:${account.id}`);
        const perCapability: DependencyCapabilityStatus[] = capabilities.map(
          (capability) => {
            const specific = latestFor(
              snapshots,
              `account:${account.id}:${capability}`,
            );
            const chosen = specific ?? general;
            return {
              capability,
              level: chosen?.level ?? "unknown",
              summary: chosen?.summary ?? null,
              url: chosen?.url ?? null,
              source: chosen?.source ?? "none",
              checkedAt: chosen?.checkedAt ?? null,
            };
          },
        );
        const history = historyFor(snapshots, `account:${account.id}`);
        return {
          accountId: account.id,
          connectorId: account.connectorId,
          label: account.label,
          slug: account.slug,
          description: account.description,
          connectionStatus: account.status,
          capabilities: perCapability,
          overall:
            perCapability.length === 0
              ? ("unknown" as StatusLevel)
              : perCapability.reduce<StatusLevel>(
                  (level, entry) => worstStatusLevel(level, entry.level),
                  "operational",
                ),
          note: noteOf(`account:${account.id}`),
          history,
          lastCheckedAt: lastCheckedFor(snapshots, `account:${account.id}`),
        };
      },
    );

    const watched = this.monitorsFor(projectId).map((monitor) => {
      const snapshot = latestFor(snapshots, `monitor:${monitor.id}`);
      return {
        monitor,
        sourceLabel: this.sourceLabelOf(monitor),
        status: {
          level: snapshot?.level ?? "unknown",
          summary: snapshot?.summary ?? null,
          url: snapshot?.url ?? monitor.url,
          source: snapshot?.source ?? "none",
          checkedAt: snapshot?.checkedAt ?? null,
        },
        note: noteOf(`monitor:${monitor.id}`),
        history: historyFor(snapshots, `monitor:${monitor.id}`),
      };
    });

    return { dependencies, watched };
  }

  /**
   * Resolve a free-form term against every available service_status source
   * — the in-house watcher plus any bound Connection. Every source answers
   * separately and is named in its results: when two sources can watch the
   * same thing, the operator picks one explicitly (spec §8.6's spirit).
   */
  async searchWatchable(
    auth: AuthContext,
    projectId: ProjectId,
    term: string,
  ): Promise<WatchSourceResult[]> {
    await this.authorizer.require(
      auth,
      "trusplex.monitoring.read",
      `trusplex.project:${projectId}`,
    );
    const results: WatchSourceResult[] = [];
    for (const source of this.watchSources(projectId)) {
      try {
        const candidates = await source.impl.searchServices(term);
        results.push({
          connectorId: source.connectorId,
          accountId: source.accountId,
          sourceLabel: source.sourceLabel,
          candidates: candidates.map((candidate) => ({
            service: candidate.core.service,
            name: candidate.core.name,
            url: candidate.core.url,
          })),
          error: null,
        });
      } catch (error) {
        results.push({
          connectorId: source.connectorId,
          accountId: source.accountId,
          sourceLabel: source.sourceLabel,
          candidates: [],
          error: String(error instanceof Error ? error.message : error),
        });
      }
    }
    return results;
  }

  // ── writes ─────────────────────────────────────────────────────────

  /** Free-form operator note on a dependency or a watched service. */
  async setNote(
    auth: AuthContext,
    projectId: ProjectId,
    target: string,
    note: string,
  ): Promise<void> {
    await this.authorizer.require(
      auth,
      "trusplex.monitoring.write",
      `trusplex.project:${projectId}`,
    );
    this.bindings.getProject(projectId);
    const trimmed = note.trim();
    if (trimmed.length > NOTE_MAX) {
      throw new ValidationError(
        `A monitoring note is at most ${NOTE_MAX} characters.`,
      );
    }
    const accountId = this.assertNoteTarget(projectId, target);

    const before = await this.store.update<MonitoringNoteRow, string | null>(
      NOTES,
      (rows) => {
        const existing = rows.find(
          (row) => row.projectId === projectId && row.target === target,
        );
        const kept = rows.filter(
          (row) => !(row.projectId === projectId && row.target === target),
        );
        return {
          rows:
            trimmed === ""
              ? kept
              : [
                  ...kept,
                  {
                    id: existing?.id ?? `note_${ulid()}`,
                    projectId,
                    target,
                    note: trimmed,
                    updatedAt: new Date().toISOString(),
                    updatedBy: actorOf(auth),
                  },
                ],
          result: existing?.note ?? null,
        };
      },
    );

    const account = accountId ? this.accounts.get(accountId) : null;
    await this.audit.append({
      actor: actorOf(auth),
      action: "monitoring.note",
      accountId: account?.id ?? null,
      connectorId: account?.connectorId ?? null,
      capability: null,
      urn: null,
      diff: { before, after: trimmed === "" ? null : trimmed },
      linkedWrites: [],
      note: target,
    });
  }

  /**
   * Watch a service. The candidate comes from `searchWatchable`, and the
   * source is named explicitly; the engine re-asks it before persisting so
   * a watch row is never created for a target nothing answered for.
   */
  async watch(
    auth: AuthContext,
    projectId: ProjectId,
    input: {
      connectorId: ConnectorId;
      accountId: AccountId | null;
      service: string;
      name?: string;
    },
  ): Promise<WatchedServiceRow> {
    await this.authorizer.require(
      auth,
      "trusplex.monitoring.write",
      `trusplex.project:${projectId}`,
    );
    this.bindings.getProject(projectId);
    const source = this.watchSources(projectId).find(
      (candidate) =>
        candidate.connectorId === input.connectorId &&
        candidate.accountId === input.accountId,
    );
    if (!source) {
      throw new NotFoundError(
        `No service_status source ${input.connectorId}${input.accountId ? ` (account ${input.accountId})` : ""} is available to this project`,
      );
    }
    const duplicate = this.monitorsFor(projectId).find(
      (row) =>
        row.connectorId === input.connectorId &&
        row.accountId === input.accountId &&
        row.service === input.service,
    );
    if (duplicate) {
      throw new ConflictError(
        `${duplicate.name} is already watched in this project.`,
      );
    }

    // The source must answer NOW — a watch that starts dead is a typo.
    const status = await source.impl.currentStatus(input.service);

    const monitor: WatchedServiceRow = {
      id: `mon_${ulid()}`,
      projectId,
      connectorId: input.connectorId,
      accountId: input.accountId,
      service: input.service,
      name: input.name?.trim() || status.core.name,
      url: status.core.url,
      createdAt: new Date().toISOString(),
      createdBy: actorOf(auth),
    };
    await this.store.update<WatchedServiceRow>(MONITORS, (rows) => ({
      rows: [...rows, monitor],
    }));
    await this.record(`monitor:${monitor.id}`, {
      level: status.core.level,
      summary: status.core.summary,
      url: status.core.url,
      source: "external",
      checkedAt: status.core.checkedAt,
    });
    await this.audit.append({
      actor: actorOf(auth),
      action: "monitoring.watch",
      accountId: input.accountId,
      connectorId: input.connectorId,
      capability: SERVICE_STATUS,
      urn: status.urn,
      diff: { before: null, after: { service: monitor.service, name: monitor.name } },
      linkedWrites: [],
      note: null,
    });
    return monitor;
  }

  async unwatch(
    auth: AuthContext,
    projectId: ProjectId,
    monitorId: string,
  ): Promise<void> {
    await this.authorizer.require(
      auth,
      "trusplex.monitoring.write",
      `trusplex.project:${projectId}`,
    );
    const monitor = this.monitorsFor(projectId).find((row) => row.id === monitorId);
    if (!monitor) throw new NotFoundError(`No watched service ${monitorId}`);

    await this.store.update<WatchedServiceRow>(MONITORS, (rows) => ({
      rows: rows.filter((row) => row.id !== monitorId),
    }));
    await this.store.update<StatusSnapshotRow>(SNAPSHOTS, (rows) => ({
      rows: rows.filter((row) => row.subject !== `monitor:${monitorId}`),
    }));
    await this.store.update<MonitoringNoteRow>(NOTES, (rows) => ({
      rows: rows.filter(
        (row) =>
          !(row.projectId === projectId && row.target === `monitor:${monitorId}`),
      ),
    }));
    await this.audit.append({
      actor: actorOf(auth),
      action: "monitoring.unwatch",
      accountId: monitor.accountId,
      connectorId: monitor.connectorId,
      capability: SERVICE_STATUS,
      urn: null,
      diff: { before: { service: monitor.service, name: monitor.name }, after: null },
      linkedWrites: [],
      note: null,
    });
  }

  /** The "check now" button: sample this project's subjects, ignoring the interval guard. */
  async refresh(
    auth: AuthContext,
    projectId: ProjectId,
  ): Promise<{ checked: number }> {
    await this.authorizer.require(
      auth,
      "trusplex.monitoring.read",
      `trusplex.project:${projectId}`,
    );
    this.bindings.getProject(projectId);
    const checked = await this.sampleProject(projectId, new Date(), true);
    return { checked };
  }

  // ── sampling (driven by jobs.tick, ADR-0008) ───────────────────────

  /**
   * One at-least-once pass over every monitored subject in every project.
   * Interval-guarded per subject, so a hammering heartbeat re-asks nobody;
   * a duplicate cross-process run re-confirms a fresh snapshot and moves on.
   */
  async sample(now: Date): Promise<number> {
    let checked = 0;
    for (const project of this.bindings.listProjects()) {
      checked += await this.sampleProject(project.id, now, false);
    }
    return checked;
  }

  private async sampleProject(
    projectId: ProjectId,
    now: Date,
    force: boolean,
  ): Promise<number> {
    let checked = 0;
    const due = (subject: string): boolean => {
      if (force) return true;
      const last = lastCheckedFor(this.store.read<StatusSnapshotRow>(SNAPSHOTS), subject);
      return !last || now.getTime() - new Date(last).getTime() >= SAMPLE_INTERVAL_MS;
    };

    for (const { account, capabilities } of this.dependencyAccounts(projectId)) {
      if (account.status === "disabled") continue;
      if (!due(`account:${account.id}`)) continue;
      await this.sampleDependency(account, capabilities, now);
      checked += 1;
    }

    for (const monitor of this.monitorsFor(projectId)) {
      if (!due(`monitor:${monitor.id}`)) continue;
      await this.sampleMonitor(monitor, now);
      checked += 1;
    }
    return checked;
  }

  /**
   * The fallback, resolved: every bound capability whose implementation
   * reports for itself gets its own snapshot; the instance's general report
   * covers the rest; a connector that stays silent is recorded as exactly
   * that.
   */
  private async sampleDependency(
    account: ProviderAccountRow,
    capabilities: Capability[],
    now: Date,
  ): Promise<void> {
    const at = now.toISOString();
    let instance: ConnectorInstance;
    try {
      instance = this.pool.instanceFor(this.runtimeInfo(account));
    } catch (error) {
      await this.record(`account:${account.id}`, {
        level: "unknown",
        summary: `Status check failed: ${message(error)}`,
        url: null,
        source: "error",
        checkedAt: at,
      });
      return;
    }

    for (const capability of capabilities) {
      const impl = instance.capability(capability);
      if (!impl || !isStatusReporter(impl)) continue; // general report covers it
      try {
        const report = await impl.status();
        await this.record(`account:${account.id}:${capability}`, {
          level: report.level,
          summary: report.summary,
          url: report.url,
          source: "capability",
          checkedAt: report.checkedAt,
        });
      } catch (error) {
        await this.record(`account:${account.id}:${capability}`, {
          level: "unknown",
          summary: `Status check failed: ${message(error)}`,
          url: null,
          source: "error",
          checkedAt: at,
        });
      }
    }

    if (typeof instance.status !== "function") {
      await this.record(`account:${account.id}`, {
        level: "unknown",
        summary: null,
        url: null,
        source: "none",
        checkedAt: at,
      });
      return;
    }
    try {
      const report = await instance.status();
      await this.record(`account:${account.id}`, {
        level: report.level,
        summary: report.summary,
        url: report.url,
        source: "general",
        checkedAt: report.checkedAt,
      });
    } catch (error) {
      await this.record(`account:${account.id}`, {
        level: "unknown",
        summary: `Status check failed: ${message(error)}`,
        url: null,
        source: "error",
        checkedAt: at,
      });
    }
  }

  private async sampleMonitor(
    monitor: WatchedServiceRow,
    now: Date,
  ): Promise<void> {
    const at = now.toISOString();
    try {
      const source = this.watchSources(monitor.projectId).find(
        (candidate) =>
          candidate.connectorId === monitor.connectorId &&
          candidate.accountId === monitor.accountId,
      );
      if (!source) {
        await this.record(`monitor:${monitor.id}`, {
          level: "unknown",
          summary: "The status source behind this watch is gone.",
          url: monitor.url,
          source: "error",
          checkedAt: at,
        });
        return;
      }
      const status = await source.impl.currentStatus(monitor.service);
      await this.record(`monitor:${monitor.id}`, {
        level: status.core.level,
        summary: status.core.summary,
        url: status.core.url,
        source: "external",
        checkedAt: status.core.checkedAt,
      });
    } catch (error) {
      await this.record(`monitor:${monitor.id}`, {
        level: "unknown",
        summary: `Status check failed: ${message(error)}`,
        url: monitor.url,
        source: "error",
        checkedAt: at,
      });
    }
  }

  /**
   * Level transitions append; steady state re-confirms in place. History
   * is therefore "what changed, when", which is the question the page is
   * for — and a bounded one (last HISTORY_LIMIT transitions per subject).
   */
  private async record(
    subject: string,
    report: {
      level: StatusLevel;
      summary: string | null;
      url: string | null;
      source: StatusSource;
      checkedAt: string;
    },
  ): Promise<void> {
    await this.store.update<StatusSnapshotRow>(SNAPSHOTS, (rows) => {
      const latest = latestFor(rows, subject);
      if (
        latest &&
        latest.level === report.level &&
        latest.summary === report.summary &&
        latest.source === report.source
      ) {
        return {
          rows: rows.map((row) =>
            row.id === latest.id
              ? { ...row, checkedAt: report.checkedAt, url: report.url }
              : row,
          ),
        };
      }
      const appended: StatusSnapshotRow = {
        id: `snap_${ulid()}`,
        subject,
        level: report.level,
        summary: report.summary,
        url: report.url,
        source: report.source,
        firstSeenAt: report.checkedAt,
        checkedAt: report.checkedAt,
      };
      const ofSubject = rows.filter((row) => row.subject === subject);
      const overflow = ofSubject.length + 1 - HISTORY_LIMIT;
      const dropped = new Set(
        overflow > 0 ? ofSubject.slice(0, overflow).map((row) => row.id) : [],
      );
      return {
        rows: [...rows.filter((row) => !dropped.has(row.id)), appended],
      };
    });
  }

  // ── shared lookups ─────────────────────────────────────────────────

  /** Every account the project's bindings depend on, with its bound capabilities. */
  private dependencyAccounts(
    projectId: ProjectId,
  ): Array<{ account: ProviderAccountRow; capabilities: Capability[] }> {
    const byAccount = new Map<AccountId, Capability[]>();
    for (const binding of this.bindings.bindingsFor(projectId)) {
      const list = byAccount.get(binding.accountId) ?? [];
      if (!list.includes(binding.capability)) list.push(binding.capability);
      byAccount.set(binding.accountId, list);
    }
    const accounts = new Map(
      this.accounts.list().map((account) => [account.id, account]),
    );
    const result: Array<{
      account: ProviderAccountRow;
      capabilities: Capability[];
    }> = [];
    for (const [accountId, capabilities] of byAccount) {
      const account = accounts.get(accountId);
      if (!account) continue; // binding outlived its connection
      result.push({
        account,
        capabilities: capabilities.filter((capability) =>
          account.enabledCapabilities.includes(capability),
        ),
      });
    }
    return result;
  }

  private monitorsFor(projectId: ProjectId): WatchedServiceRow[] {
    return this.store
      .read<WatchedServiceRow>(MONITORS)
      .filter((row) => row.projectId === projectId);
  }

  /**
   * The service_status sources a project can watch through: in-house
   * watchers always; Connections when bound to the project for
   * service_status and active.
   */
  private watchSources(projectId: ProjectId): Array<{
    connectorId: ConnectorId;
    accountId: AccountId | null;
    sourceLabel: string;
    impl: ServiceStatusCapability;
  }> {
    const sources: Array<{
      connectorId: ConnectorId;
      accountId: AccountId | null;
      sourceLabel: string;
      impl: ServiceStatusCapability;
    }> = this.watchers.map((watcher) => ({
      connectorId: watcher.connectorId,
      accountId: null,
      sourceLabel: watcher.displayName,
      impl: watcher.impl,
    }));

    const bound = new Set(
      this.bindings
        .bindingsFor(projectId)
        .filter((binding) => binding.capability === SERVICE_STATUS)
        .map((binding) => binding.accountId),
    );
    for (const account of this.accounts.list()) {
      if (
        !bound.has(account.id) ||
        account.status !== "active" ||
        !account.enabledCapabilities.includes(SERVICE_STATUS)
      ) {
        continue;
      }
      sources.push({
        connectorId: account.connectorId,
        accountId: account.id,
        sourceLabel: `${account.slug} — ${account.label}`,
        impl: this.pool.capabilityFor<ServiceStatusCapability>(
          this.runtimeInfo(account),
          SERVICE_STATUS,
        ),
      });
    }
    return sources;
  }

  private sourceLabelOf(monitor: WatchedServiceRow): string {
    if (monitor.accountId === null) {
      return (
        this.watchers.find((watcher) => watcher.connectorId === monitor.connectorId)
          ?.displayName ?? monitor.connectorId
      );
    }
    try {
      const account = this.accounts.get(monitor.accountId);
      return `${account.slug} — ${account.label}`;
    } catch {
      return `${monitor.connectorId} (connection removed)`;
    }
  }

  /** A note targets a dependency of THIS project or a watch in it. */
  private assertNoteTarget(
    projectId: ProjectId,
    target: string,
  ): AccountId | null {
    if (target.startsWith("account:")) {
      const accountId = target.slice("account:".length) as AccountId;
      const isDependency = this.dependencyAccounts(projectId).some(
        (entry) => entry.account.id === accountId,
      );
      if (!isDependency) {
        throw new NotFoundError(
          `Account ${accountId} is not a dependency of project ${projectId}`,
        );
      }
      return accountId;
    }
    if (target.startsWith("monitor:")) {
      const monitorId = target.slice("monitor:".length);
      if (!this.monitorsFor(projectId).some((row) => row.id === monitorId)) {
        throw new NotFoundError(`No watched service ${monitorId} in project ${projectId}`);
      }
      return null;
    }
    throw new ValidationError(
      `Not a note target: ${JSON.stringify(target)} — expected account:<id> or monitor:<id>`,
    );
  }

  private runtimeInfo(account: ProviderAccountRow): AccountRuntimeInfo {
    return {
      accountId: account.id,
      connectorId: account.connectorId,
      credentials: this.accounts.credentialsOf(account),
      config: account.config,
      fingerprint: account.fingerprint,
    };
  }
}

// ── snapshot helpers ─────────────────────────────────────────────────

function latestFor(
  rows: StatusSnapshotRow[],
  subject: string,
): StatusSnapshotRow | null {
  let latest: StatusSnapshotRow | null = null;
  for (const row of rows) {
    if (row.subject !== subject) continue;
    if (!latest || row.firstSeenAt >= latest.firstSeenAt) latest = row;
  }
  return latest;
}

function lastCheckedFor(rows: StatusSnapshotRow[], subject: string): string | null {
  let last: string | null = null;
  for (const row of rows) {
    if (row.subject !== subject && !row.subject.startsWith(`${subject}:`)) continue;
    if (!last || row.checkedAt > last) last = row.checkedAt;
  }
  return last;
}

/** Recent transitions for a subject and its capability sub-subjects, newest first. */
function historyFor(rows: StatusSnapshotRow[], subject: string): HistoryPoint[] {
  return rows
    .filter(
      (row) => row.subject === subject || row.subject.startsWith(`${subject}:`),
    )
    .map((row) => ({
      at: row.firstSeenAt,
      level: row.level,
      summary: row.summary,
      capability:
        row.subject === subject
          ? null
          : (row.subject.slice(subject.length + 1) as Capability),
    }))
    .sort((a, b) => (a.at < b.at ? 1 : -1))
    .slice(0, 10);
}

const message = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);
