/**
 * Engine assembly. Apps construct exactly one engine and call nothing
 * below it (spec §9.1): route handlers, the worker loop, and MCP tools are
 * all thin shells over this object. Configuration arrives through options
 * — packages never read process.env (spec §10); apps do.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import {
  type Clock,
  type Connector,
  type ConnectorInstance,
  type FetchLike,
  type Logger,
  asAccountId,
  asConnectorId,
} from "@trusplex/kernel";
import { ConnectorRegistry } from "@trusplex/registry";
import {
  DOMAIN_SEARCH,
  type DomainSearchCapability,
} from "@trusplex/capability-domain-search";
import {
  SERVICE_STATUS,
  type ServiceStatusCapability,
} from "@trusplex/capability-service-status";
import {
  TLS_CERTIFICATE,
  type TlsCertificateCapability,
} from "@trusplex/capability-tls-certificate";
import { IDENTITY_PROVIDER } from "@trusplex/capability-identity-provider";
import cloudflare from "@trusplex/connector-cloudflare";
import euipo from "@trusplex/connector-euipo";
import github from "@trusplex/connector-github";
import gitRemote from "@trusplex/connector-git-remote";
import identityProviderConnectors from "@trusplex/connector-oidc";
import uspto from "@trusplex/connector-uspto";
import domainSearchService from "@trusplex/service-domain-search";
import statusWatchService from "@trusplex/service-status-watch";
import tlsWatchService from "@trusplex/service-tls-watch";
import { TokenBucketLimiter } from "./ratelimit.js";
import { type StateStore } from "./store/state-store.js";
import { JsonStore } from "./store/json-store.js";
import { SqliteStore } from "./store/sqlite-store.js";
import { PostgresStore } from "./store/postgres-store.js";
import { importLegacyJson, legacyJsonTables } from "./store/migrate.js";
import { CredentialVault } from "./credentials.js";
import { InstancePool } from "./instances.js";
import { AccountService } from "./accounts.js";
import { BindingService, type ProjectRow } from "./bindings.js";
import { AuditLog } from "./audit.js";
import { DnsService } from "./dns.js";
import { DeploymentsService } from "./deployments.js";
import { WizardService } from "./wizards.js";
import { GitService } from "./git.js";
import {
  MonitoringService,
  type InHouseWatcher,
  type InHouseCertificateWatcher,
} from "./monitoring.js";
import { SearchService } from "./search.js";
import { PropagationChecker } from "./propagation.js";
import { JobRunner } from "./jobs.js";
import { AuthService } from "./auth/index.js";

/**
 * Where state lives (ADR-0007):
 * - `sqlite` (default): a single local file, `<dataDir>/trusplex.db` unless
 *   `file` overrides it. Transactional, safe for co-located web + worker.
 * - `postgres`: a remote database for multi-node deployments.
 * - `json`: the original file-per-table store; tests and zero-dep fallback.
 */
export type DatabaseConfig =
  | { kind: "sqlite"; file?: string }
  | { kind: "postgres"; url: string }
  | { kind: "json" };

/**
 * Maps an app-supplied TRUSPLEX_DATABASE_URL value to a DatabaseConfig.
 * Pure — the engine never reads the environment (spec §10); apps call this
 * with whatever they read. Undefined/empty → the SQLite default.
 */
export function databaseConfigFrom(value: string | undefined): DatabaseConfig {
  const raw = value?.trim() ?? "";
  if (raw === "" || raw === "sqlite") return { kind: "sqlite" };
  if (raw === "json") return { kind: "json" };
  if (raw.startsWith("postgres://") || raw.startsWith("postgresql://")) {
    return { kind: "postgres", url: raw };
  }
  if (raw.startsWith("sqlite://")) {
    return { kind: "sqlite", file: raw.slice("sqlite://".length) };
  }
  // Anything else is a SQLite file path.
  return { kind: "sqlite", file: raw };
}

export interface EngineOptions {
  /** Key material, the default SQLite file, and legacy JSON tables live here. */
  dataDir: string;
  /** Storage backend. Default: local SQLite at `<dataDir>/trusplex.db`. */
  database?: DatabaseConfig;
  /**
   * 32-byte master key, hex-encoded. Omitted = a key is generated into
   * `<dataDir>/master.key` (development convenience; production supplies
   * TRUSPLEX_MASTER_KEY through the app).
   */
  masterKeyHex?: string;
  fetch?: FetchLike;
  clock?: Clock;
  logger?: Logger;
  /** Default: every shipped connector plus the in-house services. */
  connectors?: Connector[];
  /** Extra resolvers for propagation checks. */
  dohResolvers?: string[];
}

const consoleLogger: Logger = {
  debug: (m, f) => console.debug(m, f ?? ""),
  info: (m, f) => console.info(m, f ?? ""),
  warn: (m, f) => console.warn(m, f ?? ""),
  error: (m, f) => console.error(m, f ?? ""),
};

export class TrusplexEngine {
  readonly accounts: AccountService;
  readonly bindings: BindingService;
  readonly audit: AuditLog;
  readonly dns: DnsService;
  readonly deployments: DeploymentsService;
  readonly wizards: WizardService;
  readonly git: GitService;
  readonly search: SearchService;
  readonly monitoring: MonitoringService;
  readonly jobs: JobRunner;
  readonly auth: AuthService;
  readonly registry: ConnectorRegistry;
  readonly pool: InstancePool;
  private readonly store: StateStore;

  constructor(options: {
    accounts: AccountService;
    bindings: BindingService;
    audit: AuditLog;
    dns: DnsService;
    deployments: DeploymentsService;
    wizards: WizardService;
    git: GitService;
    search: SearchService;
    monitoring: MonitoringService;
    jobs: JobRunner;
    auth: AuthService;
    registry: ConnectorRegistry;
    pool: InstancePool;
    store: StateStore;
  }) {
    this.accounts = options.accounts;
    this.bindings = options.bindings;
    this.audit = options.audit;
    this.dns = options.dns;
    this.deployments = options.deployments;
    this.wizards = options.wizards;
    this.git = options.git;
    this.search = options.search;
    this.monitoring = options.monitoring;
    this.jobs = options.jobs;
    this.auth = options.auth;
    this.registry = options.registry;
    this.pool = options.pool;
    this.store = options.store;
  }

  /**
   * The workspace project — the sourceless one every capability binding
   * hangs off. Repository-backed projects are created beside it (ADR-0010);
   * feature services still resolve bindings here until per-project binding
   * lands.
   */
  defaultProject(): ProjectRow {
    const projects = this.bindings.listProjects();
    return projects.find((project) => project.source === null) ?? projects[0]!;
  }

  /** Release database connections/handles. Call on graceful shutdown. */
  async close(): Promise<void> {
    await this.store.close();
  }
}

export async function createEngine(
  options: EngineOptions,
): Promise<TrusplexEngine> {
  mkdirSync(options.dataDir, { recursive: true });
  const store = await openStore(options);
  const masterKey = loadMasterKey(options);
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const clock = options.clock ?? { now: () => Date.now() };
  const logger = options.logger ?? consoleLogger;

  const registry = new ConnectorRegistry();
  for (const connector of options.connectors ?? [
    cloudflare,
    github,
    gitRemote,
    uspto,
    euipo,
    ...identityProviderConnectors,
    domainSearchService,
    statusWatchService,
    tlsWatchService,
  ]) {
    registry.register(connector);
  }

  const pool = new InstancePool({ registry, fetch: fetchImpl, clock, logger });
  const vault = new CredentialVault(store, masterKey);
  const accounts = new AccountService(store, vault, pool);
  const bindings = new BindingService(store);
  const audit = new AuditLog(store);
  const auth = new AuthService({ store, masterKey, accounts, pool });

  const git = new GitService({
    accounts,
    pool,
    bindings,
    audit,
    authorizer: auth,
  });

  const dns = new DnsService({
    accounts,
    pool,
    bindings,
    audit,
    store,
    authorizer: auth,
  });

  const deployments = new DeploymentsService({
    accounts,
    pool,
    bindings,
    audit,
    authorizer: auth,
  });

  // Wizards plan against the zone and write only through dns.requestEdit —
  // they add recipes, never a second write path.
  const wizards = new WizardService({
    dns,
    accounts,
    bindings,
    audit,
    authorizer: auth,
  });

  // In-house services (ADR-0009 reverse rule): anything declaring only
  // `none` credentials needs no key, so it is NOT a Connection — no
  // Provider Account row, nothing in the Connections UI. The engine
  // instantiates one instance per in-house connector at boot; the factory
  // contract and conformance suites still apply unchanged.
  const inHouse = new Map<string, ConnectorInstance>();
  for (const connector of registry.all()) {
    const kinds = connector.manifest.credentialKinds;
    if (kinds.length === 1 && kinds[0] === "none") {
      inHouse.set(
        connector.id,
        connector.create({
          accountId: asAccountId(`acct_inhouse_${connector.id}`),
          credentials: { kind: "none" },
          clock,
          logger,
          rateLimiter: new TokenBucketLimiter(),
          fetch: fetchImpl,
        }),
      );
    }
  }
  const searcher = (() => {
    for (const [connectorId, instance] of inHouse) {
      const impl = instance.capability(DOMAIN_SEARCH);
      if (impl) {
        return {
          impl: impl as DomainSearchCapability,
          connectorId: asConnectorId(connectorId),
        };
      }
    }
    return null;
  })();

  // Every in-house service_status implementation is a watch source the
  // monitoring page can add targets through — keyless status consumption
  // is engine infrastructure, never a Connection (ADR-0009 reverse rule).
  const watchers: InHouseWatcher[] = [];
  for (const [connectorId, instance] of inHouse) {
    const impl = instance.capability(SERVICE_STATUS);
    if (impl) {
      watchers.push({
        connectorId: asConnectorId(connectorId),
        displayName: registry.get(asConnectorId(connectorId)).manifest.displayName,
        instance,
        impl: impl as ServiceStatusCapability,
      });
    }
  }

  // Same collection for in-house tls_certificate sources: the handshake
  // watcher is keyless (ADR-0009 reverse rule), so certificate expiry
  // monitoring is available the moment a project has dns bound (ADR-0012).
  const certificateWatchers: InHouseCertificateWatcher[] = [];
  for (const [connectorId, instance] of inHouse) {
    const impl = instance.capability(TLS_CERTIFICATE);
    if (impl) {
      certificateWatchers.push({
        connectorId: asConnectorId(connectorId),
        displayName: registry.get(asConnectorId(connectorId)).manifest.displayName,
        instance,
        impl: impl as TlsCertificateCapability,
      });
    }
  }

  const search = new SearchService({
    accounts,
    pool,
    bindings,
    audit,
    authorizer: auth,
    searcher,
  });
  const monitoring = new MonitoringService({
    accounts,
    pool,
    bindings,
    audit,
    store,
    authorizer: auth,
    watchers,
    certificateWatchers,
  });
  const checker = new PropagationChecker(fetchImpl, options.dohResolvers);
  const jobs = new JobRunner({ dns, checker, monitoring, logger });

  const engine = new TrusplexEngine({
    accounts,
    bindings,
    audit,
    dns,
    deployments,
    wizards,
    git,
    search,
    monitoring,
    jobs,
    auth,
    registry,
    pool,
    store,
  });

  await auth.seed();
  await bindings.ensureDefaultProject();
  await bindings.backfillProjectKeys();
  await backfillAccountSlugs(accounts, logger);
  await migrateLegacyOidcProviders({ store, accounts, vault, logger });

  // Migration: earlier slices provisioned in-house services as Provider
  // Accounts. The reverse rule retired that — clean up any stale rows so
  // the Connections list holds only real, key-backed Connections.
  for (const account of accounts.list()) {
    if (inHouse.has(account.connectorId)) {
      await bindings.unbindAccountEverywhere(account.id);
      await accounts.remove(account.id);
      logger.info("retired legacy in-house provider account", {
        connectorId: account.connectorId,
      });
    }
  }

  return engine;
}

async function openStore(options: EngineOptions): Promise<StateStore> {
  const config = options.database ?? { kind: "sqlite" as const };
  switch (config.kind) {
    case "json":
      return new JsonStore(options.dataDir);
    case "postgres": {
      const store = new PostgresStore(config.url);
      await store.init();
      await migrateIfEmpty(store, options, () => store.read("users").length === 0);
      return store;
    }
    case "sqlite": {
      const file = config.file ?? join(options.dataDir, "trusplex.db");
      const store = new SqliteStore(file);
      await migrateIfEmpty(store, options, () => store.isEmpty());
      return store;
    }
  }
}

/**
 * One-time legacy import (ADR-0007): a deployment that started on the JSON
 * file store boots against a database and finds its data there. Only runs
 * when the target is empty; the JSON files stay untouched.
 */
async function migrateIfEmpty(
  store: StateStore,
  options: EngineOptions,
  isEmpty: () => boolean,
): Promise<void> {
  if (!isEmpty()) return;
  if (legacyJsonTables(options.dataDir).length === 0) return;
  const imported = await importLegacyJson(store, options.dataDir);
  if (imported.length > 0) {
    (options.logger ?? consoleLogger).info(
      "migrated legacy JSON tables into the database",
      { tables: imported },
    );
  }
}

function loadMasterKey(options: EngineOptions): Buffer {
  if (options.masterKeyHex) {
    const key = Buffer.from(options.masterKeyHex, "hex");
    if (key.length !== 32) {
      throw new Error("masterKeyHex must decode to 32 bytes");
    }
    return key;
  }
  const keyFile = join(options.dataDir, "master.key");
  if (existsSync(keyFile)) {
    return Buffer.from(readFileSync(keyFile, "utf8").trim(), "hex");
  }
  const key = randomBytes(32);
  writeFileSync(keyFile, key.toString("hex"), { mode: 0o600 });
  return key;
}

/**
 * Backfill for deployments that predate connection keys (ADR-0010).
 * Projects imported from repositories are named after their connection, so
 * every connection needs one — assigned in creation order, so the first
 * GitHub connection is `GitHub1` however long it has existed.
 */
async function backfillAccountSlugs(
  accounts: AccountService,
  logger: Logger,
): Promise<void> {
  const missing = accounts.list().filter((account) => !account.slug);
  for (const account of missing) {
    await accounts.update(account.id, {
      slug: accounts.nextSlug(account.connectorId),
    });
  }
  if (missing.length > 0) {
    logger.info("assigned keys to existing connections", {
      count: missing.length,
    });
  }
}

/** The pre-ADR-0010 bespoke OIDC provider row. */
interface LegacyOidcProviderRow {
  id: string;
  name: string;
  issuer: string;
  clientId: string;
  clientSecretRef: string | null;
  scopes: string;
  enabled: boolean;
  createdAt: string;
}

/**
 * Migration: identity providers used to live in their own table with their
 * own half of a credential model. They are Connections now — a client id
 * and secret is a credential, and the key rule (ADR-0009) does not make
 * exceptions for the login page.
 *
 * Each legacy row becomes a Provider Account of the `oidc` (Custom)
 * connector; users federated through it keep working because their
 * `source` is rewritten to the new account id. Discovery is NOT probed:
 * boot must not fail because someone's IdP is having a bad morning.
 */
async function migrateLegacyOidcProviders(options: {
  store: StateStore;
  accounts: AccountService;
  vault: CredentialVault;
  logger: Logger;
}): Promise<void> {
  const legacy = options.store.read<LegacyOidcProviderRow>("oidc_providers");
  if (legacy.length === 0) return;

  for (const row of legacy) {
    let clientSecret = "";
    if (row.clientSecretRef) {
      try {
        const revealed = options.vault.reveal(row.clientSecretRef);
        if (revealed.kind === "api_token") clientSecret = revealed.token;
      } catch {
        // An unreadable secret must not strand the provider: the connection
        // is created without one and the operator rotates it in.
        options.logger.warn("could not read legacy OIDC client secret", {
          provider: row.name,
        });
      }
    }

    const { account } = await options.accounts.add({
      connectorId: asConnectorId("oidc"),
      label: row.name,
      description: "Migrated from the legacy SSO settings.",
      credentials: {
        kind: "key_pair",
        keyId: row.clientId,
        secret: clientSecret,
      },
      config: { issuer: row.issuer, scopes: row.scopes },
      enabledCapabilities: [IDENTITY_PROVIDER],
      probe: false,
    });
    if (!row.enabled) {
      await options.accounts.setStatus(account.id, "disabled");
    }

    // Federated users are linked by `oidc:<providerId>`; repoint them at
    // the new account or every SSO user silently becomes a stranger.
    await options.store.update<{ id: string; source: string }>(
      "users",
      (rows) => ({
        rows: rows.map((user) =>
          user.source === `oidc:${row.id}`
            ? { ...user, source: `oidc:${account.id}` }
            : user,
        ),
      }),
    );
    if (row.clientSecretRef) {
      await options.vault.destroy(row.clientSecretRef);
    }
    options.logger.info("migrated legacy SSO provider into a Connection", {
      provider: row.name,
      accountId: account.id,
    });
  }

  await options.store.update<LegacyOidcProviderRow>("oidc_providers", () => ({
    rows: [],
  }));
}
