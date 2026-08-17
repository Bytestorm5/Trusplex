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
 * - TLS CERTIFICATES are derived like dependencies, from DNS: when a
 *   project has dns bound, every hostname its zones point somewhere
 *   (A/AAAA/CNAME/ALIAS/HTTPS records) is expected to serve TLS, and the
 *   in-house handshake watcher reports what certificate it actually
 *   serves — expiry first, chain trust beside it (ADR-0012).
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
import { DNS, type DnsCapability } from "@trusplex/capability-dns";
import {
  type TlsCertificateCapability,
  type TlsCertificateCore,
} from "@trusplex/capability-tls-certificate";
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
const TLS_HOSTS = "tls_hosts";
const TLS_DISCOVERY = "tls_discovery";

/** How often a subject is re-asked by the background sampler. */
const SAMPLE_INTERVAL_MS = 5 * 60 * 1000;
/** Certificates change rarely; a hostname is re-dialled at most this often. */
const TLS_SAMPLE_INTERVAL_MS = 6 * 60 * 60 * 1000;
/** Hostname discovery re-reads zones (vendor API calls) on the same cadence. */
const TLS_DISCOVERY_INTERVAL_MS = 6 * 60 * 60 * 1000;
/** Days-to-expiry at which a certificate stops being `operational`. */
const TLS_EXPIRY_WARN_DAYS = 30;
/** Auto-discovered hostnames tracked per project — apex and short names first. */
const TLS_HOST_LIMIT = 50;
/** Record types that put a hostname behind an address, and so plausibly TLS. */
const TLS_DNS_TYPES = new Set<string>(["A", "AAAA", "CNAME", "ALIAS", "HTTPS"]);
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

/** A hostname the project's DNS points somewhere, tracked for its certificate. */
export interface TlsHostRow {
  id: string;
  projectId: ProjectId;
  hostname: string;
  /** Zone apex the hostname was discovered under. */
  zoneName: string;
  /** The dns-bound account whose zone named the hostname. */
  accountId: AccountId;
  firstSeenAt: string;
  /** Last discovery pass that still saw the hostname in DNS. */
  lastSeenAt: string;
  /** Latest observation; null until the first successful handshake. */
  certificate: TlsHostCertificate | null;
  /** Last time a check was attempted (success or not). */
  checkedAt: string | null;
}

export interface TlsHostCertificate {
  subject: string | null;
  issuer: string | null;
  notBefore: string;
  notAfter: string;
  chainTrusted: boolean | null;
  trustError: string | null;
}

export interface TlsCertificateView {
  host: TlsHostRow;
  status: EffectiveStatus;
  /** Whole days until `notAfter`; negative = expired, null = never observed. */
  daysRemaining: number | null;
  note: string | null;
  history: HistoryPoint[];
}

export interface MonitoringReport {
  dependencies: ProjectDependency[];
  watched: WatchedServiceView[];
  /** Empty when the project has no dns binding — there is nothing to derive from. */
  certificates: TlsCertificateView[];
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

/** An in-house tls_certificate source, instantiated by createEngine. */
export interface InHouseCertificateWatcher {
  connectorId: ConnectorId;
  displayName: string;
  instance: ConnectorInstance;
  impl: TlsCertificateCapability;
}

export class MonitoringService {
  private readonly accounts: AccountService;
  private readonly pool: InstancePool;
  private readonly bindings: BindingService;
  private readonly audit: AuditLog;
  private readonly store: StateStore;
  private readonly authorizer: Authorizer;
  private readonly watchers: InHouseWatcher[];
  private readonly certificateWatchers: InHouseCertificateWatcher[];

  constructor(options: {
    accounts: AccountService;
    pool: InstancePool;
    bindings: BindingService;
    audit: AuditLog;
    store: StateStore;
    authorizer: Authorizer;
    watchers: InHouseWatcher[];
    certificateWatchers: InHouseCertificateWatcher[];
  }) {
    this.accounts = options.accounts;
    this.pool = options.pool;
    this.bindings = options.bindings;
    this.audit = options.audit;
    this.store = options.store;
    this.authorizer = options.authorizer;
    this.watchers = options.watchers;
    this.certificateWatchers = options.certificateWatchers;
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

    const now = new Date();
    const certificates = this.tlsHostsFor(projectId).map((host) => {
      const snapshot = latestFor(snapshots, `tls:${host.id}`);
      return {
        host,
        status: {
          level: snapshot?.level ?? "unknown",
          summary: snapshot?.summary ?? null,
          url: snapshot?.url ?? null,
          source: snapshot?.source ?? "none",
          checkedAt: snapshot?.checkedAt ?? null,
        },
        daysRemaining: daysUntil(host.certificate?.notAfter ?? null, now),
        note: noteOf(`tls:${host.id}`),
        history: historyFor(snapshots, `tls:${host.id}`),
      };
    });

    return { dependencies, watched, certificates };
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
    const now = new Date();
    const checked = await this.sampleProject(projectId, now, true);
    const certificates = await this.sampleTls(projectId, now, true);
    return { checked: checked + certificates };
  }

  // ── sampling (driven by jobs.tick, ADR-0008) ───────────────────────

  /**
   * One at-least-once pass over every monitored subject in every project.
   * Interval-guarded per subject, so a hammering heartbeat re-asks nobody;
   * a duplicate cross-process run re-confirms a fresh snapshot and moves on.
   */
  async sample(
    now: Date,
  ): Promise<{ statusChecks: number; tlsChecks: number }> {
    let statusChecks = 0;
    let tlsChecks = 0;
    for (const project of this.bindings.listProjects()) {
      statusChecks += await this.sampleProject(project.id, now, false);
      tlsChecks += await this.sampleTls(project.id, now, false);
    }
    return { statusChecks, tlsChecks };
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

  // ── TLS certificates, derived from DNS (ADR-0012) ──────────────────

  /**
   * One TLS pass for a project: refresh the derived hostname list when the
   * discovery interval is up, then re-dial every due hostname. A project
   * without a dns binding derives nothing; without an in-house handshake
   * watcher there is no source, and silence is never dressed up as a
   * verdict.
   */
  private async sampleTls(
    projectId: ProjectId,
    now: Date,
    force: boolean,
  ): Promise<number> {
    if (this.certificateWatchers.length === 0) return 0;
    await this.discoverTlsHosts(projectId, now, force);
    let checked = 0;
    for (const host of this.tlsHostsFor(projectId)) {
      const due =
        force ||
        !host.checkedAt ||
        now.getTime() - new Date(host.checkedAt).getTime() >=
          TLS_SAMPLE_INTERVAL_MS;
      if (!due) continue;
      await this.sampleTlsHost(host, now);
      checked += 1;
    }
    return checked;
  }

  /**
   * Re-derive the project's hostnames from its dns-bound zones: every
   * non-wildcard name an A/AAAA/CNAME/ALIAS/HTTPS record points somewhere.
   * A hostname that leaves DNS leaves the list (and takes its history with
   * it) — derived state follows its source. An account that cannot be read
   * keeps its previously discovered hostnames: unreachable is not gone.
   */
  private async discoverTlsHosts(
    projectId: ProjectId,
    now: Date,
    force: boolean,
  ): Promise<void> {
    const marker = this.store
      .read<{ id: string; projectId: ProjectId; checkedAt: string }>(TLS_DISCOVERY)
      .find((row) => row.projectId === projectId);
    if (
      !force &&
      marker &&
      now.getTime() - new Date(marker.checkedAt).getTime() <
        TLS_DISCOVERY_INTERVAL_MS
    ) {
      return;
    }

    const found = new Map<string, { zoneName: string; accountId: AccountId }>();
    const readable = new Set<AccountId>();
    for (const account of this.tlsDnsAccounts(projectId)) {
      try {
        const dns = this.pool.capabilityFor<DnsCapability>(
          this.runtimeInfo(account),
          DNS,
        );
        for (const zone of await dns.listZones()) {
          for (const record of await dns.listRecords(zone.urn)) {
            if (!TLS_DNS_TYPES.has(record.core.type)) continue;
            const hostname = record.core.name.toLowerCase();
            if (hostname.startsWith("*.")) continue; // a wildcard cannot be dialled
            if (!found.has(hostname)) {
              found.set(hostname, {
                zoneName: zone.core.name,
                accountId: account.id,
              });
            }
          }
        }
        readable.add(account.id);
      } catch {
        // an unreachable account is not evidence its hostnames are gone
      }
    }

    // Apex and short names first, then the cap — a 300-record zone should
    // not drown the certificate list in machine-generated subdomains.
    const kept = new Map(
      [...found.entries()]
        .sort((a, b) => {
          const apexA = a[0] === a[1].zoneName ? 0 : 1;
          const apexB = b[0] === b[1].zoneName ? 0 : 1;
          return (
            apexA - apexB || a[0].length - b[0].length || a[0].localeCompare(b[0])
          );
        })
        .slice(0, TLS_HOST_LIMIT),
    );

    const at = now.toISOString();
    const removed = await this.store.update<TlsHostRow, string[]>(
      TLS_HOSTS,
      (rows) => {
        const next: TlsHostRow[] = rows.filter(
          (row) => row.projectId !== projectId,
        );
        const removedIds: string[] = [];
        for (const row of rows) {
          if (row.projectId !== projectId) continue;
          const hit = kept.get(row.hostname);
          if (hit) {
            next.push({
              ...row,
              zoneName: hit.zoneName,
              accountId: hit.accountId,
              lastSeenAt: at,
            });
            kept.delete(row.hostname);
          } else if (!readable.has(row.accountId)) {
            next.push(row);
          } else {
            removedIds.push(row.id);
          }
        }
        for (const [hostname, info] of kept) {
          next.push({
            id: `tlsh_${ulid()}`,
            projectId,
            hostname,
            zoneName: info.zoneName,
            accountId: info.accountId,
            firstSeenAt: at,
            lastSeenAt: at,
            certificate: null,
            checkedAt: null,
          });
        }
        return { rows: next, result: removedIds };
      },
    );
    if (removed.length > 0) {
      const gone = new Set(removed.map((id) => `tls:${id}`));
      await this.store.update<StatusSnapshotRow>(SNAPSHOTS, (rows) => ({
        rows: rows.filter((row) => !gone.has(row.subject)),
      }));
      await this.store.update<MonitoringNoteRow>(NOTES, (rows) => ({
        rows: rows.filter(
          (row) => !(row.projectId === projectId && gone.has(row.target)),
        ),
      }));
    }

    await this.store.update<{
      id: string;
      projectId: ProjectId;
      checkedAt: string;
    }>(TLS_DISCOVERY, (rows) => ({
      rows: [
        ...rows.filter((row) => row.projectId !== projectId),
        { id: marker?.id ?? `tlsd_${ulid()}`, projectId, checkedAt: at },
      ],
    }));
  }

  /** Dial one hostname and record what it serves — or that it would not answer. */
  private async sampleTlsHost(host: TlsHostRow, now: Date): Promise<void> {
    const at = now.toISOString();
    const watcher = this.certificateWatchers[0]!;
    try {
      const observed = await watcher.impl.checkCertificate(host.hostname);
      const verdict = tlsVerdict(observed.core, now);
      await this.store.update<TlsHostRow>(TLS_HOSTS, (rows) => ({
        rows: rows.map((row) =>
          row.id === host.id
            ? {
                ...row,
                certificate: {
                  subject: observed.core.subject,
                  issuer: observed.core.issuer,
                  notBefore: observed.core.notBefore,
                  notAfter: observed.core.notAfter,
                  chainTrusted: observed.core.chainTrusted,
                  trustError: observed.core.trustError,
                },
                checkedAt: observed.core.checkedAt,
              }
            : row,
        ),
      }));
      await this.record(`tls:${host.id}`, {
        level: verdict.level,
        summary: verdict.summary,
        url: null,
        source: "external",
        checkedAt: observed.core.checkedAt,
      });
    } catch (error) {
      // The last observed certificate stays — an unreachable host is not
      // an expired one, and the page says which is which.
      await this.store.update<TlsHostRow>(TLS_HOSTS, (rows) => ({
        rows: rows.map((row) =>
          row.id === host.id ? { ...row, checkedAt: at } : row,
        ),
      }));
      await this.record(`tls:${host.id}`, {
        level: "unknown",
        summary: `Certificate check failed: ${message(error)}`,
        url: null,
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

  private tlsHostsFor(projectId: ProjectId): TlsHostRow[] {
    return this.store
      .read<TlsHostRow>(TLS_HOSTS)
      .filter((row) => row.projectId === projectId)
      .sort((a, b) => a.hostname.localeCompare(b.hostname));
  }

  /** The project's dns-bound, active accounts — what TLS hostnames derive from. */
  private tlsDnsAccounts(projectId: ProjectId): ProviderAccountRow[] {
    const bound = new Set(
      this.bindings
        .bindingsFor(projectId)
        .filter((binding) => binding.capability === DNS)
        .map((binding) => binding.accountId),
    );
    return this.accounts
      .list()
      .filter(
        (account) =>
          bound.has(account.id) &&
          account.status === "active" &&
          account.enabledCapabilities.includes(DNS),
      );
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
    if (target.startsWith("tls:")) {
      const hostId = target.slice("tls:".length);
      if (!this.tlsHostsFor(projectId).some((row) => row.id === hostId)) {
        throw new NotFoundError(
          `No tracked TLS hostname ${hostId} in project ${projectId}`,
        );
      }
      return null;
    }
    throw new ValidationError(
      `Not a note target: ${JSON.stringify(target)} — expected account:<id>, monitor:<id>, or tls:<id>`,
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

// ── certificate verdict helpers ──────────────────────────────────────

const DAY_MS = 24 * 60 * 60 * 1000;

function daysUntil(notAfter: string | null, now: Date): number | null {
  if (!notAfter) return null;
  const expiry = new Date(notAfter).getTime();
  if (Number.isNaN(expiry)) return null;
  return Math.floor((expiry - now.getTime()) / DAY_MS);
}

const dateOnly = (iso: string): string => iso.slice(0, 10);

/**
 * The closed level set, applied to an observed certificate: expired is an
 * outage, expiring or untrusted is degraded, anything else is operational.
 * `unknown` never appears here — an observation exists, so silence rules
 * do not apply.
 */
export function tlsVerdict(
  core: Pick<
    TlsCertificateCore,
    "notAfter" | "issuer" | "chainTrusted" | "trustError"
  >,
  now: Date,
): { level: StatusLevel; summary: string } {
  const days = daysUntil(core.notAfter, now) ?? 0;
  const issuer = core.issuer ? ` — ${core.issuer}` : "";
  if (days < 0) {
    const ago = Math.abs(days);
    return {
      level: "down",
      summary: `Certificate expired ${ago === 0 ? "today" : `${ago} day${ago === 1 ? "" : "s"} ago`} (${dateOnly(core.notAfter)})${issuer}`,
    };
  }
  if (days <= TLS_EXPIRY_WARN_DAYS) {
    return {
      level: "degraded",
      summary: `Certificate expires ${days === 0 ? "today" : `in ${days} day${days === 1 ? "" : "s"}`} (${dateOnly(core.notAfter)})${issuer}`,
    };
  }
  if (core.chainTrusted === false) {
    return {
      level: "degraded",
      summary: `Certificate chain not trusted: ${core.trustError ?? "unverified"} — expires ${dateOnly(core.notAfter)}`,
    };
  }
  return {
    level: "operational",
    summary: `Certificate valid until ${dateOnly(core.notAfter)} (${days} days)${issuer}`,
  };
}
