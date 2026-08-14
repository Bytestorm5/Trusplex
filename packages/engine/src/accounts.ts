/**
 * Provider Account records (spec §8.2) and the account lifecycle:
 * verification + fingerprinting on add, duplicate detection (warn, never
 * block), credential-swap detection on rotation (halt writes, require
 * explicit confirmation).
 */

import {
  type AccountId,
  type Capability,
  ConflictError,
  type ConnectorId,
  type Credentials,
  NotFoundError,
  ValidationError,
  asAccountId,
} from "@trusplex/kernel";
import type { StateStore } from "./store/state-store.js";
import { ulid } from "./store/ulid.js";
import type { CredentialVault } from "./credentials.js";
import type { InstancePool } from "./instances.js";

const TABLE = "provider_accounts";

export interface ProviderAccountRow {
  id: AccountId;
  connectorId: ConnectorId;
  label: string;
  credentialRef: string;
  config: Record<string, unknown>;
  fingerprint: string | null;
  enabledCapabilities: Capability[];
  status: "active" | "degraded" | "auth_failed" | "disabled";
  createdAt: string;
}

export interface AddAccountResult {
  account: ProviderAccountRow;
  /** Fingerprint matches an existing account — legitimate, but say so (spec §8.4). */
  duplicateOf: ProviderAccountRow[];
}

export class AccountService {
  private readonly store: StateStore;
  private readonly vault: CredentialVault;
  private readonly pool: InstancePool;

  constructor(store: StateStore, vault: CredentialVault, pool: InstancePool) {
    this.store = store;
    this.vault = vault;
    this.pool = pool;
  }

  list(): ProviderAccountRow[] {
    return this.store.read<ProviderAccountRow>(TABLE);
  }

  get(accountId: AccountId): ProviderAccountRow {
    const account = this.list().find((row) => row.id === accountId);
    if (!account) throw new NotFoundError(`No provider account ${accountId}`);
    return account;
  }

  async add(input: {
    connectorId: ConnectorId;
    label: string;
    credentials: Credentials;
    config?: Record<string, unknown>;
    enabledCapabilities?: Capability[];
  }): Promise<AddAccountResult> {
    const connector = this.pool.connector(input.connectorId);
    if (!connector.manifest.credentialKinds.includes(input.credentials.kind)) {
      throw new ValidationError(
        `${input.connectorId} does not accept ${input.credentials.kind} credentials`,
      );
    }

    const accountId = asAccountId(`acct_${ulid()}`);
    // Verify the credentials and capture the vendor-side identity before
    // persisting anything.
    const fingerprint = await this.pool.probeIdentify(
      input.connectorId,
      accountId,
      input.credentials,
      input.config ?? {},
    );

    const credentialRef = await this.vault.put(input.credentials);
    const account: ProviderAccountRow = {
      id: accountId,
      connectorId: input.connectorId,
      label: input.label,
      credentialRef,
      config: input.config ?? {},
      fingerprint,
      enabledCapabilities:
        input.enabledCapabilities ?? [...connector.manifest.capabilities],
      status: "active",
      createdAt: new Date().toISOString(),
    };

    const duplicateOf = this.list().filter(
      (row) =>
        row.connectorId === input.connectorId &&
        row.fingerprint !== null &&
        row.fingerprint === fingerprint,
    );

    await this.store.update<ProviderAccountRow>(TABLE, (rows) => ({
      rows: [...rows, account],
    }));
    return { account, duplicateOf };
  }

  /**
   * Credential rotation with swap detection (spec §8.4). A rotated
   * credential that fingerprints differently points somewhere else:
   * halt writes (status degraded) and require confirmSwap.
   */
  async rotateCredentials(
    accountId: AccountId,
    credentials: Credentials,
    options: { confirmSwap?: boolean } = {},
  ): Promise<ProviderAccountRow> {
    const account = this.get(accountId);
    const fingerprint = await this.pool.probeIdentify(
      account.connectorId,
      accountId,
      credentials,
      account.config,
    );

    if (
      account.fingerprint !== null &&
      fingerprint !== account.fingerprint &&
      !options.confirmSwap
    ) {
      await this.setStatus(accountId, "degraded");
      throw new ConflictError(
        `Rotated credential for ${account.label} fingerprints as ${fingerprint ?? "unknown"}, not ${account.fingerprint} — the account now points somewhere else. Writes halted; pass confirmSwap to accept.`,
      );
    }

    const credentialRef = await this.vault.put(credentials);
    const old = account.credentialRef;
    const updated = await this.store.update<ProviderAccountRow, ProviderAccountRow>(
      TABLE,
      (rows) => {
        const next = rows.map((row) =>
          row.id === accountId
            ? { ...row, credentialRef, fingerprint, status: "active" as const }
            : row,
        );
        return { rows: next, result: next.find((r) => r.id === accountId)! };
      },
    );
    await this.vault.destroy(old);
    this.pool.evict(accountId);
    return updated;
  }

  async setStatus(
    accountId: AccountId,
    status: ProviderAccountRow["status"],
  ): Promise<void> {
    this.get(accountId);
    await this.store.update<ProviderAccountRow>(TABLE, (rows) => ({
      rows: rows.map((row) => (row.id === accountId ? { ...row, status } : row)),
    }));
    if (status !== "active") this.pool.evict(accountId);
  }

  async remove(accountId: AccountId): Promise<void> {
    const account = this.get(accountId);
    await this.store.update<ProviderAccountRow>(TABLE, (rows) => ({
      rows: rows.filter((row) => row.id !== accountId),
    }));
    await this.vault.destroy(account.credentialRef);
    this.pool.evict(accountId);
  }

  credentialsOf(account: ProviderAccountRow): Credentials {
    return this.vault.reveal(account.credentialRef);
  }
}
