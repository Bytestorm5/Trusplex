/**
 * The DNS feature service: practically a passthrough (spec: display records
 * for a domain, route to the relevant connector automatically, pass edits
 * through) plus the two developer-ergonomics features — propagation
 * tracking and a programmatic edit API (`requestEdit`) other parts of the
 * codebase call directly.
 */

import {
  type AccountId,
  AmbiguousTargetError,
  type Capability,
  NotFoundError,
  type ProjectId,
  type Resource,
  type ResourceUrn,
  parseUrn,
} from "@trusplex/kernel";
import {
  DNS,
  type DnsCapability,
  type DnsRecordCore,
  type DnsRecordInput,
  type DnsRecordPatch,
  type DnsZoneCore,
} from "@trusplex/capability-dns";
import { resolveAccount } from "@trusplex/registry";
import type { AccountService, ProviderAccountRow } from "./accounts.js";
import type { InstancePool, AccountRuntimeInfo } from "./instances.js";
import type { BindingService } from "./bindings.js";
import type { AuditLog } from "./audit.js";
import type { StateStore } from "./store/state-store.js";
import { ulid } from "./store/ulid.js";
import { type AuthContext, type Authorizer, actorOf } from "./types.js";
import type { ExpectedState } from "./propagation.js";

const CHANGES = "dns_changes";

export type DnsEdit =
  | { kind: "create"; zone: ResourceUrn; input: DnsRecordInput }
  | { kind: "update"; record: ResourceUrn; patch: DnsRecordPatch }
  | { kind: "delete"; record: ResourceUrn };

export interface DnsChangeRow {
  id: string;
  projectId: ProjectId;
  accountId: AccountId;
  urn: ResourceUrn | null;
  action: "create" | "update" | "delete";
  expected: ExpectedState;
  status: "propagating" | "confirmed" | "timed_out";
  attempts: number;
  maxAttempts: number;
  nextCheckAt: string;
  observations: string[];
  createdAt: string;
  confirmedAt: string | null;
  actor: string;
}

export interface ZoneWithAccount {
  account: { id: AccountId; label: string; connectorId: string };
  zone: Resource<DnsZoneCore>;
}

const CHECK_INTERVAL_MS = 30_000;
const MAX_ATTEMPTS = 40; // ~20 minutes at 30s

export class DnsService {
  private readonly accounts: AccountService;
  private readonly pool: InstancePool;
  private readonly bindings: BindingService;
  private readonly audit: AuditLog;
  private readonly store: StateStore;
  private readonly authorizer: Authorizer;

  constructor(options: {
    accounts: AccountService;
    pool: InstancePool;
    bindings: BindingService;
    audit: AuditLog;
    store: StateStore;
    authorizer: Authorizer;
  }) {
    this.accounts = options.accounts;
    this.pool = options.pool;
    this.bindings = options.bindings;
    this.audit = options.audit;
    this.store = options.store;
    this.authorizer = options.authorizer;
  }

  /** Every zone across every dns-bound account of the project. */
  async listZones(
    auth: AuthContext,
    projectId: ProjectId,
  ): Promise<ZoneWithAccount[]> {
    await this.authorizer.require(auth, "trusplex.dns.read", `trusplex.project:${projectId}`);
    const accounts = this.dnsAccounts(projectId);
    const results = await Promise.all(
      accounts.map(async (account) => {
        try {
          const dns = this.dnsOf(account);
          const zones = await dns.listZones();
          return zones.map((zone) => ({
            account: {
              id: account.id,
              label: account.label,
              connectorId: account.connectorId as string,
            },
            zone,
          }));
        } catch {
          return [] as ZoneWithAccount[];
        }
      }),
    );
    return results.flat();
  }

  /**
   * Resolve a zone by natural key (apex name) across the project's bound
   * accounts. More than one holder → AmbiguousTargetError listing every
   * candidate (spec §8.6 step 4) — never a guess.
   */
  async findZone(
    auth: AuthContext,
    projectId: ProjectId,
    zoneName: string,
    explicitAccountId?: AccountId,
  ): Promise<ZoneWithAccount> {
    await this.authorizer.require(auth, "trusplex.dns.read", `trusplex.project:${projectId}`);
    const accounts = this.dnsAccounts(projectId);

    const holders: Array<{ account: ProviderAccountRow; zone: Resource<DnsZoneCore> }> = [];
    for (const account of accounts) {
      if (explicitAccountId && account.id !== explicitAccountId) continue;
      try {
        const zone = await this.dnsOf(account).findZone(zoneName);
        if (zone) holders.push({ account, zone });
      } catch {
        // an unreachable account is not a holder
      }
    }

    const resolved = resolveAccount(
      {
        capability: DNS,
        ...(explicitAccountId ? { explicitAccountId } : {}),
        matchingAccountIds: holders.map((h) => h.account.id),
      },
      {
        projectId,
        bindings: this.bindings.bindingsFor(projectId),
        accounts: new Map(
          this.accounts.list().map((row) => [
            row.id,
            { accountId: row.id, connectorId: row.connectorId, label: row.label },
          ]),
        ),
      },
    );

    const match = holders.find((h) => h.account.id === resolved);
    if (!match) {
      throw new NotFoundError(
        `No bound account holds a zone for ${zoneName} in project ${projectId}`,
      );
    }
    return {
      account: {
        id: match.account.id,
        label: match.account.label,
        connectorId: match.account.connectorId as string,
      },
      zone: match.zone,
    };
  }

  async listRecords(
    auth: AuthContext,
    zone: ResourceUrn,
  ): Promise<Resource<DnsRecordCore>[]> {
    await this.authorizer.require(auth, "trusplex.dns.read");
    const account = this.accountOfUrn(zone);
    return this.dnsOf(account).listRecords(zone);
  }

  /**
   * THE programmatic write path. Everything — dashboard forms, MCP tools,
   * future features that need a record — funnels through here: authorize,
   * pass the edit through the owning connector, audit with a diff, then
   * track propagation until public resolvers agree.
   */
  async requestEdit(
    auth: AuthContext,
    projectId: ProjectId,
    edit: DnsEdit,
  ): Promise<{ resource: Resource<DnsRecordCore> | null; change: DnsChangeRow }> {
    const urn = edit.kind === "create" ? edit.zone : edit.record;
    const permission =
      edit.kind === "delete" ? "trusplex.dns.delete" : "trusplex.dns.write";
    await this.authorizer.require(auth, permission, `trusplex.project:${projectId}`);

    const account = this.accountOfUrn(urn);
    this.assertBound(projectId, account.id);
    const dns = this.dnsOf(account);

    let before: DnsRecordCore | null = null;
    let after: Resource<DnsRecordCore> | null = null;
    let expected: ExpectedState;
    let action: DnsChangeRow["action"];

    switch (edit.kind) {
      case "create": {
        action = "create";
        after = await dns.createRecord(edit.zone, edit.input);
        expected = {
          name: after.core.name,
          type: after.core.type,
          content: after.core.content,
        };
        break;
      }
      case "update": {
        action = "update";
        before = (await dns.getRecord(edit.record)).core;
        after = await dns.updateRecord(edit.record, edit.patch);
        expected = {
          name: after.core.name,
          type: after.core.type,
          content: after.core.content,
        };
        break;
      }
      case "delete": {
        action = "delete";
        before = (await dns.getRecord(edit.record)).core;
        await dns.deleteRecord(edit.record);
        expected = { name: before.name, type: before.type, content: null };
        break;
      }
    }

    await this.audit.append({
      actor: actorOf(auth),
      action: `dns.record.${action}`,
      accountId: account.id,
      connectorId: account.connectorId,
      capability: DNS as Capability,
      urn: after?.urn ?? urn,
      diff: { before, after: after?.core ?? null },
      linkedWrites: [],
      note: null,
    });

    const change: DnsChangeRow = {
      id: `chg_${ulid()}`,
      projectId,
      accountId: account.id,
      urn: after?.urn ?? urn,
      action,
      expected,
      status: "propagating",
      attempts: 0,
      maxAttempts: MAX_ATTEMPTS,
      nextCheckAt: new Date(Date.now() + 5_000).toISOString(),
      observations: [],
      createdAt: new Date().toISOString(),
      confirmedAt: null,
      actor: actorOf(auth),
    };
    await this.store.update<DnsChangeRow>(CHANGES, (rows) => ({
      rows: [...rows, change],
    }));

    return { resource: after, change };
  }

  changes(options: { projectId?: ProjectId; pendingOnly?: boolean } = {}): DnsChangeRow[] {
    return this.store
      .read<DnsChangeRow>(CHANGES)
      .filter((row) => !options.projectId || row.projectId === options.projectId)
      .filter((row) => !options.pendingOnly || row.status === "propagating");
  }

  getChange(changeId: string): DnsChangeRow {
    const change = this.store
      .read<DnsChangeRow>(CHANGES)
      .find((row) => row.id === changeId);
    if (!change) throw new NotFoundError(`No DNS change ${changeId}`);
    return change;
  }

  /** Called by the job runner after a propagation check. */
  async recordCheck(
    changeId: string,
    outcome: { propagated: boolean; observations: string[] },
  ): Promise<DnsChangeRow> {
    return this.store.update<DnsChangeRow, DnsChangeRow>(CHANGES, (rows) => {
      const next = rows.map((row) => {
        if (row.id !== changeId) return row;
        const attempts = row.attempts + 1;
        const status: DnsChangeRow["status"] = outcome.propagated
          ? "confirmed"
          : attempts >= row.maxAttempts
            ? "timed_out"
            : "propagating";
        return {
          ...row,
          attempts,
          status,
          observations: outcome.observations.slice(-10),
          confirmedAt:
            status === "confirmed" ? new Date().toISOString() : row.confirmedAt,
          nextCheckAt: new Date(Date.now() + CHECK_INTERVAL_MS).toISOString(),
        };
      });
      return { rows: next, result: next.find((r) => r.id === changeId)! };
    });
  }

  private dnsAccounts(projectId: ProjectId): ProviderAccountRow[] {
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

  private assertBound(projectId: ProjectId, accountId: AccountId): void {
    const bound = this.bindings
      .bindingsFor(projectId)
      .some((b) => b.capability === DNS && b.accountId === accountId);
    if (!bound) {
      throw new NotFoundError(
        `Account ${accountId} is not bound to project ${projectId} for dns`,
      );
    }
  }

  private accountOfUrn(urn: ResourceUrn): ProviderAccountRow {
    const { accountId } = parseUrn(urn);
    return this.accounts.get(accountId);
  }

  private dnsOf(account: ProviderAccountRow): DnsCapability {
    const info: AccountRuntimeInfo = {
      accountId: account.id,
      connectorId: account.connectorId,
      credentials: this.accounts.credentialsOf(account),
      config: account.config,
      fingerprint: account.fingerprint,
    };
    return this.pool.capabilityFor<DnsCapability>(info, DNS);
  }
}

export { AmbiguousTargetError };
