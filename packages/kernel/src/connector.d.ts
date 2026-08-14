/**
 * The connector factory contract (spec §8.1). A connector's default export
 * is a PURE FACTORY, called once per Provider Account per process;
 * everything mutable lives on the returned instance. Module-level state,
 * `process.env`, and singleton exports are forbidden and lint-enforced.
 *
 * In-house services (`packages/services/*`) implement this same contract —
 * the registry cannot tell the difference, and that indistinguishability is
 * the load-bearing architectural claim (spec §3, §12).
 */
import type { AccountId, Capability, ConnectorId } from "./ids.js";
import type { Credentials } from "./credentials.js";
import type { CapabilityDeclaration } from "./declaration.js";
import type { PortabilityAnnotation } from "./envelope.js";
/** Injected clock — never `Date.now()` in connector code (spec §8.1). */
export interface Clock {
    /** Epoch milliseconds. */
    now(): number;
}
export interface Logger {
    debug(message: string, fields?: Record<string, unknown>): void;
    info(message: string, fields?: Record<string, unknown>): void;
    warn(message: string, fields?: Record<string, unknown>): void;
    error(message: string, fields?: Record<string, unknown>): void;
}
/**
 * The rate limiter is created by the ENGINE and injected, never created by
 * the instance: vendor limits apply to the vendor's account, so two Provider
 * Accounts sharing a fingerprint must share one limiter, keyed
 * `${connectorId}:${fingerprint ?? accountId}` (spec §8.5).
 */
export interface RateLimiter {
    /** Resolves when a slot is available; rejects with RateLimitError on shutdown. */
    acquire(cost?: number): Promise<void>;
    /** Feed vendor backoff hints (Retry-After) back into the shared budget. */
    reportRetryAfter(ms: number): void;
}
export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;
export interface InstanceContext {
    readonly accountId: AccountId;
    /** Decrypted by the engine; never persisted or logged by the connector. */
    readonly credentials: Credentials;
    /** Non-secret per-account settings. */
    readonly config?: Readonly<Record<string, unknown>>;
    readonly signal?: AbortSignal;
    /** Injected — never Date.now() in connector code. */
    readonly clock: Clock;
    readonly logger: Logger;
    /** Injected, fingerprint-keyed (spec §8.5). */
    readonly rateLimiter: RateLimiter;
    /**
     * Network egress goes through the engine-injected fetch so tests replay
     * recorded fixtures and production can add observability in one place.
     */
    readonly fetch: FetchLike;
}
/** A declared extension: JSON Schema plus portability annotation (spec §10). */
export interface ExtensionDeclaration {
    /** Fully-qualified key, e.g. `ext.cloudflare.proxied`. */
    readonly key: string;
    readonly description: string;
    /** JSON Schema for the extension value. */
    readonly schema: Readonly<Record<string, unknown>>;
    readonly portability: PortabilityAnnotation;
}
/**
 * A declared linked write (spec §7.2): cross-capability coupling expressed
 * in the manifest and resolved by the engine — never by one capability
 * directory importing a sibling. Linked writes are account-local (spec §8.7).
 */
export interface LinkedWriteDeclaration {
    /** Capability whose write triggers the linkage, e.g. `edge_proxy`. */
    readonly from: Capability;
    /** Capability whose resource is co-mutated, e.g. `dns`. */
    readonly to: Capability;
    readonly description: string;
}
export interface ConnectorManifest {
    readonly id: ConnectorId;
    readonly displayName: string;
    /** Capabilities this connector implements (vendor-wide; per-account narrowing is `declare()`). */
    readonly capabilities: readonly Capability[];
    readonly linkedWrites: readonly LinkedWriteDeclaration[];
    /** Declared extensions per capability. Every one carries a schema and portability annotation. */
    readonly extensions: Readonly<Record<string, readonly ExtensionDeclaration[]>>;
    /** Which credential kinds this connector accepts. */
    readonly credentialKinds: readonly Credentials["kind"][];
}
export interface ConnectorInstance {
    readonly connectorId: ConnectorId;
    readonly accountId: AccountId;
    /**
     * Stable vendor-side account identifier where one exists, else null
     * (spec §8.4). Used for duplicate detection, credential-swap detection,
     * and rate-limit bucketing.
     */
    identify(): Promise<string | null>;
    /** Per-account declaration (spec §8.3): token scope and plan tier narrow this. */
    declare(capability: Capability): Promise<CapabilityDeclaration>;
    /**
     * The typed implementation of one capability, or null when this connector
     * does not implement it. Callers cast to the capability package's
     * operations interface — the registry mediates so they never guess.
     */
    capability(capability: Capability): unknown;
    close?(): Promise<void>;
}
export interface Connector {
    readonly id: ConnectorId;
    readonly manifest: ConnectorManifest;
    /** Pure factory: one call per Provider Account per process (spec §8.1). */
    create(ctx: InstanceContext): ConnectorInstance;
}
//# sourceMappingURL=connector.d.ts.map