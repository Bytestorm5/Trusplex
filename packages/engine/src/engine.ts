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
import cloudflare from "@trusplex/connector-cloudflare";
import domainSearchService from "@trusplex/service-domain-search";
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
  /** Default: cloudflare + the in-house domain-search service. */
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
  readonly search: SearchService;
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
    search: SearchService;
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
    this.search = options.search;
    this.jobs = options.jobs;
    this.auth = options.auth;
    this.registry = options.registry;
    this.pool = options.pool;
    this.store = options.store;
  }

  /** The default project — the first slice is single-project. */
  defaultProject(): ProjectRow {
    return this.bindings.listProjects()[0]!;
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
    domainSearchService,
  ]) {
    registry.register(connector);
  }

  const pool = new InstancePool({ registry, fetch: fetchImpl, clock, logger });
  const vault = new CredentialVault(store, masterKey);
  const accounts = new AccountService(store, vault, pool);
  const bindings = new BindingService(store);
  const audit = new AuditLog(store);
  const auth = new AuthService({ store, vault, masterKey, fetch: fetchImpl });

  const dns = new DnsService({
    accounts,
    pool,
    bindings,
    audit,
    store,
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

  const search = new SearchService({
    accounts,
    pool,
    bindings,
    audit,
    authorizer: auth,
    searcher,
  });
  const checker = new PropagationChecker(fetchImpl, options.dohResolvers);
  const jobs = new JobRunner({ dns, checker, logger });

  const engine = new TrusplexEngine({
    accounts,
    bindings,
    audit,
    dns,
    search,
    jobs,
    auth,
    registry,
    pool,
    store,
  });

  await auth.seed();
  await bindings.ensureDefaultProject();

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
