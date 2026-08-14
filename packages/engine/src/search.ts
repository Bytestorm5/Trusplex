/**
 * The domain-search orchestrator. Search is mostly in-house: candidates,
 * RDAP availability (direct ICANN lookup), and web presence come from the
 * domain_search service. Registrar-priced availability comes from every
 * bound domain_registration account whose per-account declaration supports
 * it (spec §8.3 — the rest gray out), and trademark screening comes from a
 * bound trademark_search Connection — anything needing a registry API key
 * is a Connection, and the report says honestly when none exists.
 * Registration then goes through the ONE connection the user names.
 */

import {
  type AccountId,
  type Capability,
  NotFoundError,
  type ProjectId,
  type Resource,
  UnsupportedError,
} from "@trusplex/kernel";
import {
  DOMAIN_SEARCH,
  type AvailabilitySignal,
  type DomainSearchCapability,
  type NameCandidate,
  type SearchQuery,
  type WebPresenceSignal,
} from "@trusplex/capability-domain-search";
import {
  TRADEMARK_SEARCH,
  type TrademarkScreenCore,
  type TrademarkSearchCapability,
} from "@trusplex/capability-trademark-search";
import {
  DOMAIN_REGISTRATION,
  DOMAIN_REGISTRATION_FEATURES,
  type DomainAvailabilityCore,
  type DomainRegistrationCapability,
  type RegisteredDomainCore,
} from "@trusplex/capability-domain-registration";
import type { AccountService, ProviderAccountRow } from "./accounts.js";
import type { InstancePool, AccountRuntimeInfo } from "./instances.js";
import type { BindingService } from "./bindings.js";
import type { AuditLog } from "./audit.js";
import { type AuthContext, type Authorizer, actorOf } from "./types.js";

export interface RegistrarAnswer {
  accountId: AccountId;
  label: string;
  connectorId: string;
  /** null when this account's declaration does not support availability.check. */
  availability: Resource<DomainAvailabilityCore> | null;
  supportsRegistration: boolean;
}

export interface CandidateReport {
  candidate: NameCandidate;
  rdap: Resource<AvailabilitySignal> | null;
  presence: Resource<WebPresenceSignal> | null;
  registrar: RegistrarAnswer[];
  /** Merged verdict: authoritative sources win; conflicts stay unknown. */
  verdict: "available" | "registered" | "unknown";
}

export interface SearchReport {
  query: SearchQuery;
  /** null when no trademark_search Connection is bound — the UI says so. */
  trademark: Resource<TrademarkScreenCore> | null;
  /** Which Connection answered the screen, when one did. */
  trademarkSource: { accountId: AccountId; label: string } | null;
  candidates: CandidateReport[];
  /** Accounts able to register, for the "register from…" picker. */
  registrarsWithRegistration: Array<{ accountId: AccountId; label: string }>;
}

const CONCURRENCY = 6;

export class SearchService {
  private readonly accounts: AccountService;
  private readonly pool: InstancePool;
  private readonly bindings: BindingService;
  private readonly audit: AuditLog;
  private readonly authorizer: Authorizer;

  constructor(options: {
    accounts: AccountService;
    pool: InstancePool;
    bindings: BindingService;
    audit: AuditLog;
    authorizer: Authorizer;
  }) {
    this.accounts = options.accounts;
    this.pool = options.pool;
    this.bindings = options.bindings;
    this.audit = options.audit;
    this.authorizer = options.authorizer;
  }

  async search(
    auth: AuthContext,
    projectId: ProjectId,
    query: SearchQuery,
  ): Promise<SearchReport> {
    await this.authorizer.require(
      auth,
      "trusplex.domains.search",
      `trusplex.project:${projectId}`,
    );

    const searcher = this.searchCapability(projectId);
    if (!searcher) {
      throw new NotFoundError(
        "No domain_search account is bound to this project",
      );
    }

    const registrars = await this.registrarCapabilities(projectId);
    const candidates = await searcher.impl.suggest(query);

    // Trademark screening needs a registry API key, so it is Connection-
    // backed: the first bound, active trademark_search account answers.
    const trademarkSource = this.trademarkCapability(projectId);
    const trademark = trademarkSource
      ? await trademarkSource.impl
          .screen({ term: query.base, niceClasses: [] })
          .catch(() => null)
      : null;

    const reports: CandidateReport[] = [];
    for (let i = 0; i < candidates.length; i += CONCURRENCY) {
      const batch = candidates.slice(i, i + CONCURRENCY);
      const settled = await Promise.all(
        batch.map((candidate) => this.evaluate(candidate, searcher.impl, registrars)),
      );
      reports.push(...settled);
    }

    await this.audit.append({
      actor: actorOf(auth),
      action: "domains.search",
      accountId: searcher.account.id,
      connectorId: searcher.account.connectorId,
      capability: DOMAIN_SEARCH as Capability,
      urn: null,
      diff: null,
      linkedWrites: [],
      note: `base=${query.base} tlds=${query.tlds.join(",") || "(default)"} candidates=${reports.length}`,
    });

    return {
      query,
      trademark,
      trademarkSource: trademarkSource
        ? {
            accountId: trademarkSource.account.id,
            label: trademarkSource.account.label,
          }
        : null,
      candidates: reports,
      registrarsWithRegistration: registrars
        .filter((r) => r.supportsRegistration)
        .map((r) => ({ accountId: r.account.id, label: r.account.label })),
    };
  }

  /**
   * Register a settled domain from the named connection. The account is
   * ALWAYS explicit here — registration is exactly the operation where a
   * plausible guess writes to the wrong client (spec §8.6).
   */
  async register(
    auth: AuthContext,
    projectId: ProjectId,
    input: { domain: string; accountId: AccountId; years?: number },
  ): Promise<Resource<RegisteredDomainCore>> {
    await this.authorizer.require(
      auth,
      "trusplex.domains.register",
      `trusplex.project:${projectId}`,
    );
    const registrars = await this.registrarCapabilities(projectId);
    const target = registrars.find((r) => r.account.id === input.accountId);
    if (!target) {
      throw new NotFoundError(
        `Account ${input.accountId} is not bound for domain_registration in this project`,
      );
    }
    if (!target.supportsRegistration) {
      throw new UnsupportedError(
        `${target.account.label} cannot register domains (declaration omits ${DOMAIN_REGISTRATION_FEATURES.register})`,
      );
    }
    const registered = await target.impl.register({
      domain: input.domain,
      years: input.years ?? 1,
      autoRenew: true,
    });
    await this.audit.append({
      actor: actorOf(auth),
      action: "domains.register",
      accountId: target.account.id,
      connectorId: target.account.connectorId,
      capability: DOMAIN_REGISTRATION as Capability,
      urn: registered.urn,
      diff: { before: null, after: registered.core },
      linkedWrites: [],
      note: null,
    });
    return registered;
  }

  private async evaluate(
    candidate: NameCandidate,
    searcher: DomainSearchCapability,
    registrars: Array<{
      account: ProviderAccountRow;
      impl: DomainRegistrationCapability;
      supportsAvailability: boolean;
      supportsRegistration: boolean;
    }>,
  ): Promise<CandidateReport> {
    const [rdap, presence] = await Promise.all([
      searcher.checkAvailability(candidate.domain).catch(() => null),
      searcher.webPresence(candidate.domain).catch(() => null),
    ]);

    const registrarAnswers: RegistrarAnswer[] = await Promise.all(
      registrars.map(async (registrar) => ({
        accountId: registrar.account.id,
        label: registrar.account.label,
        connectorId: registrar.account.connectorId as string,
        availability: registrar.supportsAvailability
          ? await registrar.impl
              .checkAvailability(candidate.domain)
              .catch(() => null)
          : null,
        supportsRegistration: registrar.supportsRegistration,
      })),
    );

    return {
      candidate,
      rdap,
      presence,
      registrar: registrarAnswers,
      verdict: mergeVerdict(rdap, presence, registrarAnswers),
    };
  }

  private trademarkCapability(projectId: ProjectId): {
    account: ProviderAccountRow;
    impl: TrademarkSearchCapability;
  } | null {
    const bound = new Set(
      this.bindings
        .bindingsFor(projectId)
        .filter((b) => b.capability === TRADEMARK_SEARCH)
        .map((b) => b.accountId),
    );
    const account = this.accounts
      .list()
      .find(
        (row) =>
          bound.has(row.id) &&
          row.status === "active" &&
          row.enabledCapabilities.includes(TRADEMARK_SEARCH),
      );
    if (!account) return null;
    return {
      account,
      impl: this.capabilityOf<TrademarkSearchCapability>(account, TRADEMARK_SEARCH),
    };
  }

  private searchCapability(projectId: ProjectId): {
    account: ProviderAccountRow;
    impl: DomainSearchCapability;
  } | null {
    const bound = new Set(
      this.bindings
        .bindingsFor(projectId)
        .filter((b) => b.capability === DOMAIN_SEARCH)
        .map((b) => b.accountId),
    );
    const account = this.accounts
      .list()
      .find((row) => bound.has(row.id) && row.status === "active");
    if (!account) return null;
    return { account, impl: this.capabilityOf<DomainSearchCapability>(account, DOMAIN_SEARCH) };
  }

  private async registrarCapabilities(projectId: ProjectId) {
    const bound = new Set(
      this.bindings
        .bindingsFor(projectId)
        .filter((b) => b.capability === DOMAIN_REGISTRATION)
        .map((b) => b.accountId),
    );
    const accounts = this.accounts
      .list()
      .filter(
        (row) =>
          bound.has(row.id) &&
          row.status === "active" &&
          row.enabledCapabilities.includes(DOMAIN_REGISTRATION),
      );
    return Promise.all(
      accounts.map(async (account) => {
        const info = this.runtimeInfo(account);
        const declaration = await this.pool.declarationFor(
          info,
          DOMAIN_REGISTRATION,
        );
        return {
          account,
          impl: this.capabilityOf<DomainRegistrationCapability>(
            account,
            DOMAIN_REGISTRATION,
          ),
          supportsAvailability: declaration.supports.includes(
            DOMAIN_REGISTRATION_FEATURES.availabilityCheck,
          ),
          supportsRegistration: declaration.supports.includes(
            DOMAIN_REGISTRATION_FEATURES.register,
          ),
        };
      }),
    );
  }

  private capabilityOf<T>(account: ProviderAccountRow, capability: Capability): T {
    return this.pool.capabilityFor<T>(this.runtimeInfo(account), capability);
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

function mergeVerdict(
  rdap: Resource<AvailabilitySignal> | null,
  presence: Resource<WebPresenceSignal> | null,
  registrar: RegistrarAnswer[],
): CandidateReport["verdict"] {
  // Authoritative registry answer wins outright.
  if (rdap?.core.confidence === "authoritative") {
    return rdap.core.verdict === "unknown" ? "unknown" : rdap.core.verdict;
  }
  // A registrar that answered is next best.
  const answered = registrar.find((r) => r.availability?.core.available !== null && r.availability !== null);
  if (answered?.availability) {
    return answered.availability.core.available ? "available" : "registered";
  }
  // Heuristics only: live DNS is strong evidence of registration.
  if (presence?.core.hasPresence) return "registered";
  return rdap?.core.verdict ?? "unknown";
}
