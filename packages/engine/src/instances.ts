/**
 * The instance pool: one Connector Instance per Provider Account per
 * process, with rate limiters keyed `${connectorId}:${fingerprint ??
 * accountId}` so accounts sharing a vendor-side identity share one budget
 * (spec §8.5). Declarations are cached per account with a TTL and
 * re-resolved on eviction (credential rotation) — spec §8.3.
 */

import {
  type AccountId,
  type Capability,
  type CapabilityDeclaration,
  type Clock,
  type Connector,
  type ConnectorId,
  type ConnectorInstance,
  type Credentials,
  type FetchLike,
  type Logger,
  NotFoundError,
  ValidationError,
} from "@trusplex/kernel";
import { type ConnectorRegistry } from "@trusplex/registry";
import { TokenBucketLimiter } from "./ratelimit.js";

const DECLARATION_TTL_MS = 5 * 60 * 1000;

interface PoolEntry {
  instance: ConnectorInstance;
  declarations: Map<Capability, { declaration: CapabilityDeclaration; at: number }>;
}

export interface AccountRuntimeInfo {
  accountId: AccountId;
  connectorId: ConnectorId;
  credentials: Credentials;
  config: Record<string, unknown>;
  fingerprint: string | null;
}

export class InstancePool {
  private readonly registry: ConnectorRegistry;
  private readonly limiters = new Map<string, TokenBucketLimiter>();
  private readonly entries = new Map<AccountId, PoolEntry>();
  private readonly fetchImpl: FetchLike;
  private readonly clock: Clock;
  private readonly logger: Logger;

  constructor(options: {
    registry: ConnectorRegistry;
    fetch: FetchLike;
    clock: Clock;
    logger: Logger;
  }) {
    this.registry = options.registry;
    this.fetchImpl = options.fetch;
    this.clock = options.clock;
    this.logger = options.logger;
  }

  connector(connectorId: ConnectorId): Connector {
    return this.registry.get(connectorId);
  }

  connectors(): Connector[] {
    return this.registry.all();
  }

  /**
   * One-shot identify with throwaway instance — used before an account row
   * exists (verification) and on rotation (swap detection). The limiter is
   * keyed by accountId until a fingerprint is known.
   */
  async probeIdentify(
    connectorId: ConnectorId,
    accountId: AccountId,
    credentials: Credentials,
    config: Record<string, unknown>,
  ): Promise<string | null> {
    const connector = this.registry.get(connectorId);
    const instance = connector.create({
      accountId,
      credentials,
      config,
      clock: this.clock,
      logger: this.logger,
      rateLimiter: this.limiterFor(connectorId, null, accountId),
      fetch: this.fetchImpl,
    });
    try {
      return await instance.identify();
    } finally {
      await instance.close?.();
    }
  }

  /** The pooled instance for an account, creating it on first use. */
  instanceFor(info: AccountRuntimeInfo): ConnectorInstance {
    const existing = this.entries.get(info.accountId);
    if (existing) return existing.instance;

    const connector = this.registry.get(info.connectorId);
    const instance = connector.create({
      accountId: info.accountId,
      credentials: info.credentials,
      config: info.config,
      clock: this.clock,
      logger: this.logger,
      rateLimiter: this.limiterFor(
        info.connectorId,
        info.fingerprint,
        info.accountId,
      ),
      fetch: this.fetchImpl,
    });
    this.entries.set(info.accountId, { instance, declarations: new Map() });
    return instance;
  }

  /** Typed capability implementation off the pooled instance. */
  capabilityFor<T>(info: AccountRuntimeInfo, capability: Capability): T {
    const instance = this.instanceFor(info);
    const impl = instance.capability(capability);
    if (impl === null) {
      throw new NotFoundError(
        `${info.connectorId} does not implement ${capability}`,
      );
    }
    return impl as T;
  }

  /** Per-account declaration with TTL cache (spec §8.3). */
  async declarationFor(
    info: AccountRuntimeInfo,
    capability: Capability,
  ): Promise<CapabilityDeclaration> {
    const instance = this.instanceFor(info);
    const entry = this.entries.get(info.accountId);
    if (!entry) throw new ValidationError("instance pool entry vanished");
    const cached = entry.declarations.get(capability);
    const now = this.clock.now();
    if (cached && now - cached.at < DECLARATION_TTL_MS) {
      return cached.declaration;
    }
    const declaration = await instance.declare(capability);
    entry.declarations.set(capability, { declaration, at: now });
    return declaration;
  }

  /** Drop the pooled instance (credential rotation, status change). */
  evict(accountId: AccountId): void {
    const entry = this.entries.get(accountId);
    if (entry) {
      void entry.instance.close?.();
      this.entries.delete(accountId);
    }
  }

  private limiterFor(
    connectorId: ConnectorId,
    fingerprint: string | null,
    accountId: AccountId,
  ): TokenBucketLimiter {
    const key = `${connectorId}:${fingerprint ?? accountId}`;
    let limiter = this.limiters.get(key);
    if (!limiter) {
      limiter = new TokenBucketLimiter();
      this.limiters.set(key, limiter);
    }
    return limiter;
  }
}
