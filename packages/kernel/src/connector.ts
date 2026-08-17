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
import type { StatusHistoryEntry, StatusReport } from "./status.js";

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

export type FetchLike = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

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

/**
 * Catalog metadata: what the "new connection" grid renders per service.
 *
 * The grid shows a mark, a name, capability tags, and a button — nothing
 * else. `description` survives for the setup page and for agent surfaces
 * that have no logos to render; it is deliberately not browse-time content.
 */
export interface CatalogEntry {
  /** One-sentence description of the service, in the product voice. */
  readonly description: string;
  /** The vendor's home page. */
  readonly vendorUrl?: string;
  /** Where credentials/docs live. */
  readonly docsUrl?: string;
  /**
   * Id of a mark shipped by the design system (`github`, `cloudflare`,
   * `google`…). Preferred over `iconUrl`: it is offline, themeable, and
   * cannot leak a page view to the vendor.
   */
  readonly icon?: string;
  /** Remote or data: URI, when no shipped mark fits. */
  readonly iconUrl?: string;
  /** True for in-house services provisioned automatically — hidden from the grid. */
  readonly builtIn?: boolean;
}

/**
 * A non-secret per-account setting the connector needs, declared so the
 * setup form renders it generically. Before this existed the dashboard
 * special-cased connector ids by hand, which put vendor knowledge in the
 * app layer — exactly the direction the layering forbids.
 */
export interface ConnectorConfigField {
  /** Key under `InstanceContext.config`. */
  readonly key: string;
  readonly label: string;
  readonly kind: "text" | "url" | "mono" | "multiline_list";
  readonly required?: boolean;
  readonly placeholder?: string;
  readonly hint?: string;
  /** Prefill for a new connection. */
  readonly defaultValue?: string;
}

/**
 * What to call the credential parts for this vendor. `key_pair` is
 * `clientId`/`clientSecret` at an OIDC provider and `apikey`/`secretapikey`
 * at Porkbun; the form should say what the vendor says.
 */
export interface CredentialLabels {
  readonly apiToken?: string;
  readonly keyId?: string;
  readonly secret?: string;
  readonly email?: string;
}

/**
 * Smart credential setup (vendor-permitting). Some vendors accept deep
 * links that open their credential-creation UI pre-scoped — Cloudflare's
 * dashboard takes a `permissionGroupKeys` querystring, for example. When a
 * vendor offers nothing, the guide degrades to plain instructions; the UI
 * must never promise more than the manifest can build.
 */
export interface CredentialSetupLink {
  readonly url: string;
  /** Whether the vendor page arrives pre-scoped, or is just the right page. */
  readonly prefilled: boolean;
  /** Anything the user still has to do by hand ("add Registrar permissions"). */
  readonly note?: string;
}

export interface CredentialSetupGuide {
  /** Human steps rendered beside the credential form. */
  readonly instructions?: readonly string[];
  /**
   * Deep link to create (or re-scope) a credential covering the selected
   * capabilities. Return null when no useful link can be built — the UI
   * then shows instructions only. Pure function of its input.
   */
  createCredentialUrl?(
    capabilities: readonly Capability[],
    options?: { tokenName?: string },
  ): CredentialSetupLink | null;
}

export interface ConnectorManifest {
  readonly id: ConnectorId;
  readonly displayName: string;
  /** Capabilities this connector implements (vendor-wide; per-account narrowing is `declare()`). */
  readonly capabilities: readonly Capability[];
  readonly linkedWrites: readonly LinkedWriteDeclaration[];
  /** Declared extensions per capability. Every one carries a schema and portability annotation. */
  readonly extensions: Readonly<Record<string, readonly ExtensionDeclaration[]>>;
  /**
   * Which credential kinds this connector accepts. Including `"none"`
   * alongside others means the credential is OPTIONAL (a public Git remote
   * needs no key); `["none"]` alone means the connector is in-house
   * infrastructure and never a Connection at all (ADR-0009).
   */
  readonly credentialKinds: readonly Credentials["kind"][];
  /** Vendor wording for the credential fields. */
  readonly credentialLabels?: CredentialLabels;
  /** Non-secret per-account settings the setup form should collect. */
  readonly configFields?: readonly ConnectorConfigField[];
  /** Catalog card content for the connections grid. */
  readonly catalog?: CatalogEntry;
  /** Vendor-permitting smart setup; absent = manual credentials only. */
  readonly credentialSetup?: CredentialSetupGuide;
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
  /**
   * GENERAL status of the vendor behind this account (status.ts). Optional:
   * a connector with nothing to ask stays silent and the engine reports
   * "unknown". A capability implementation that also implements
   * StatusReporter overrides this for its own slice — the engine resolves
   * capability-specific → general → none, in that order.
   */
  status?(): Promise<StatusReport>;
  /** Reported history behind the general report — optional at every level. */
  statusHistory?(): Promise<StatusHistoryEntry[]>;
  close?(): Promise<void>;
}

export interface Connector {
  readonly id: ConnectorId;
  readonly manifest: ConnectorManifest;
  /** Pure factory: one call per Provider Account per process (spec §8.1). */
  create(ctx: InstanceContext): ConnectorInstance;
}
