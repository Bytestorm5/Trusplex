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
  type FetchLike,
  type Logger,
} from "@trusplex/kernel";
import { ConnectorRegistry } from "@trusplex/registry";
import { DOMAIN_SEARCH } from "@trusplex/capability-domain-search";
import cloudflare from "@trusplex/connector-cloudflare";
import domainSearchService, {
  domainSearchManifest,
} from "@trusplex/service-domain-search";
import { JsonStore } from "./store/json-store.js";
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

export interface EngineOptions {
  /** Where the JSON store and key material live. */
  dataDir: string;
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
  }

  /** The default project — the first slice is single-project. */
  defaultProject(): ProjectRow {
    return this.bindings.listProjects()[0]!;
  }
}

export async function createEngine(
  options: EngineOptions,
): Promise<TrusplexEngine> {
  mkdirSync(options.dataDir, { recursive: true });
  const store = new JsonStore(options.dataDir);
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
  const search = new SearchService({
    accounts,
    pool,
    bindings,
    audit,
    authorizer: auth,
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
  });

  await auth.seed();
  const project = await bindings.ensureDefaultProject();

  // The in-house domain_search service exists as a Provider Account from
  // first boot — searches work before any vendor connection is added, and
  // the registry (deliberately) cannot tell it from a vendor connector.
  if (
    registry.has(domainSearchManifest.id) &&
    !accounts.list().some((a) => a.connectorId === domainSearchManifest.id)
  ) {
    const { account } = await accounts.add({
      connectorId: domainSearchManifest.id,
      label: "Trusplex search (in-house)",
      credentials: { kind: "none" },
    });
    await bindings.bind({
      projectId: project.id,
      capability: DOMAIN_SEARCH,
      accountId: account.id,
      isDefault: true,
    });
  }

  return engine;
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
