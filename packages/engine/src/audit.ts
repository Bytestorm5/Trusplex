/**
 * The audit log (spec §8.8): every write carries actor, accountId,
 * connectorId, capability, resource URN, the diff, and any linked writes
 * applied. `connectorId` alone is insufficient to reconstruct what
 * happened — the account is always named.
 */

import type {
  AccountId,
  Capability,
  ConnectorId,
  ResourceUrn,
} from "@trusplex/kernel";
import type { StateStore } from "./store/state-store.js";
import { ulid } from "./store/ulid.js";

const TABLE = "audit_events";

export interface AuditEventRow {
  id: string;
  at: string;
  /** `user:<id>`, `service:worker`, `service:mcp`. */
  actor: string;
  action: string;
  accountId: AccountId | null;
  connectorId: ConnectorId | null;
  capability: Capability | null;
  urn: ResourceUrn | null;
  /** Structured before/after; red minus / green plus in the UI. */
  diff: { before: unknown; after: unknown } | null;
  linkedWrites: Array<{ capability: Capability; urn: ResourceUrn }>;
  note: string | null;
}

export class AuditLog {
  private readonly store: StateStore;

  constructor(store: StateStore) {
    this.store = store;
  }

  async append(
    event: Omit<AuditEventRow, "id" | "at"> & Partial<Pick<AuditEventRow, "at">>,
  ): Promise<AuditEventRow> {
    const row: AuditEventRow = {
      id: `audit_${ulid()}`,
      at: event.at ?? new Date().toISOString(),
      actor: event.actor,
      action: event.action,
      accountId: event.accountId,
      connectorId: event.connectorId,
      capability: event.capability,
      urn: event.urn,
      diff: event.diff,
      linkedWrites: event.linkedWrites,
      note: event.note,
    };
    await this.store.update<AuditEventRow>(TABLE, (rows) => ({
      rows: [...rows, row],
    }));
    return row;
  }

  list(options: { limit?: number } = {}): AuditEventRow[] {
    const rows = this.store.read<AuditEventRow>(TABLE);
    const limit = options.limit ?? 200;
    return rows.slice(-limit).reverse();
  }
}
