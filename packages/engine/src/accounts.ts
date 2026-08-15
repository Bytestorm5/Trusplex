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

const SLUG_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
const SLUG_MAX = 24;

/**
 * The ADR-0009 reverse rule: `["none"]` and nothing else means the
 * connector needs no key, so it is engine infrastructure and never a
 * Connection. Listing `none` ALONGSIDE real kinds is a different claim —
 * "the credential is optional" — which a public Git remote legitimately
 * makes.
 */
export const isInHouseManifest = (
  credentialKinds: readonly string[],
): boolean => credentialKinds.length === 1 && credentialKinds[0] === "none";

/** `Custom Git remote` → `CustomGitRemote`; the ordinal is added by the caller. */
export const slugBaseOf = (displayName: string): string => {
  const compact = displayName
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((word) => word[0]!.toUpperCase() + word.slice(1))
    .join("")
    .slice(0, SLUG_MAX);
  return compact.length > 0 ? compact : "Connection";
};

export interface ProviderAccountRow {
  id: AccountId;
  connectorId: ConnectorId;
  label: string;
  /**
   * Short, stable, operator-visible key for this connection — `GitHub1`,
   * `Cloudflare2`. It exists because things derived from a connection have
   * to name it: a project imported from a repository is
   * `GitHub1/Bytestorm5/Trusplex`, and `Bytestorm5/Trusplex` alone would
   * collide the moment a second host serves the same path.
   */
  slug: string;
  /** Free-form operator notes: whose account, what it's for. */
  description: string;
  credentialRef: string;
  config: Record<string, unknown>;
  fingerprint: string | null;
  /**
   * The capabilities THIS deployment wants the connection to serve — a
   * user choice, always a subset of the connector's manifest. A connection
   * may be able to do things its operator does not want it doing here.
   */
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

  /**
   * The next free slug for a connector — what the setup form prefills.
   * `GitHub`, `GitHub2`, `GitHub3`: the first one carries no ordinal only
   * if nothing has claimed the bare name, so the sequence reads naturally
   * however many accounts exist.
   */
  nextSlug(connectorId: ConnectorId): string {
    const base = slugBaseOf(this.pool.connector(connectorId).manifest.displayName);
    const taken = new Set(this.list().map((row) => row.slug.toLowerCase()));
    for (let ordinal = 1; ordinal < 1000; ordinal += 1) {
      const candidate = `${base}${ordinal}`;
      if (!taken.has(candidate.toLowerCase())) return candidate;
    }
    return `${base}${ulid()}`;
  }

  async add(input: {
    connectorId: ConnectorId;
    label: string;
    slug?: string;
    description?: string;
    credentials: Credentials;
    config?: Record<string, unknown>;
    enabledCapabilities?: Capability[];
    /**
     * Migration escape hatch ONLY: skip the vendor round-trip. Boot must
     * not fail because someone's identity provider is having a bad morning.
     */
    probe?: boolean;
  }): Promise<AddAccountResult> {
    const connector = this.pool.connector(input.connectorId);
    if (isInHouseManifest(connector.manifest.credentialKinds)) {
      throw new ValidationError(
        `${input.connectorId} is an in-house service — provisioned automatically, never a Connection (ADR-0009)`,
      );
    }
    if (!connector.manifest.credentialKinds.includes(input.credentials.kind)) {
      throw new ValidationError(
        `${input.connectorId} does not accept ${input.credentials.kind} credentials`,
      );
    }
    if (input.enabledCapabilities) {
      this.assertSubsetOfManifest(input.enabledCapabilities, connector.manifest.capabilities, input.connectorId);
    }
    const slug = this.assertFreeSlug(
      input.slug ?? this.nextSlug(input.connectorId),
      null,
    );

    const accountId = asAccountId(`acct_${ulid()}`);
    // Verify the credentials and capture the vendor-side identity before
    // persisting anything.
    const fingerprint =
      input.probe === false
        ? null
        : await this.pool.probeIdentify(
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
      slug,
      description: input.description ?? "",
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

  /**
   * Operator-editable fields: name, description, and which capabilities
   * this connection should serve here. Narrowing capabilities evicts the
   * pooled instance so feature services re-filter immediately.
   */
  async update(
    accountId: AccountId,
    patch: {
      label?: string;
      slug?: string;
      description?: string;
      config?: Record<string, unknown>;
      enabledCapabilities?: Capability[];
    },
  ): Promise<ProviderAccountRow> {
    const account = this.get(accountId);
    if (patch.label !== undefined && patch.label.trim() === "") {
      throw new ValidationError("A connection needs a name.");
    }
    if (patch.enabledCapabilities) {
      const connector = this.pool.connector(account.connectorId);
      this.assertSubsetOfManifest(
        patch.enabledCapabilities,
        connector.manifest.capabilities,
        account.connectorId,
      );
    }
    const slug =
      patch.slug === undefined || patch.slug === account.slug
        ? undefined
        : this.assertFreeSlug(patch.slug, accountId);
    const updated = await this.store.update<ProviderAccountRow, ProviderAccountRow>(
      TABLE,
      (rows) => {
        const next = rows.map((row) =>
          row.id === accountId
            ? {
                ...row,
                ...(patch.label !== undefined ? { label: patch.label } : {}),
                ...(slug !== undefined ? { slug } : {}),
                ...(patch.description !== undefined
                  ? { description: patch.description }
                  : {}),
                ...(patch.config !== undefined ? { config: patch.config } : {}),
                ...(patch.enabledCapabilities
                  ? { enabledCapabilities: patch.enabledCapabilities }
                  : {}),
              }
            : row,
        );
        return { rows: next, result: next.find((r) => r.id === accountId)! };
      },
    );
    // Capability narrowing changes what feature services may call; a config
    // change changes what the instance IS. Either way the pooled instance
    // is stale.
    if (patch.enabledCapabilities || patch.config) this.pool.evict(accountId);
    return updated;
  }

  /** Slugs are the human key for a connection — one owner, no collisions. */
  private assertFreeSlug(slug: string, self: AccountId | null): string {
    const trimmed = slug.trim();
    if (!SLUG_PATTERN.test(trimmed) || trimmed.length > SLUG_MAX) {
      throw new ValidationError(
        `Connection key ${JSON.stringify(slug)} must be ${SLUG_MAX} characters or fewer of letters, digits, - and _, starting with a letter or digit.`,
      );
    }
    const clash = this.list().find(
      (row) =>
        row.id !== self && row.slug.toLowerCase() === trimmed.toLowerCase(),
    );
    if (clash) {
      throw new ValidationError(
        `Connection key ${trimmed} is already used by ${clash.label}.`,
      );
    }
    return trimmed;
  }

  private assertSubsetOfManifest(
    selected: readonly Capability[],
    manifest: readonly Capability[],
    connectorId: ConnectorId,
  ): void {
    for (const capability of selected) {
      if (!manifest.includes(capability)) {
        throw new ValidationError(
          `${connectorId} does not implement ${capability}`,
        );
      }
    }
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
