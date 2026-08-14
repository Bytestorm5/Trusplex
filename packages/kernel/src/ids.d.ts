/**
 * Branded identifier types (spec §2). These are compile-time brands over
 * strings — the kernel assigns no ids; the engine does. The brand exists so
 * that a vendor's account identifier can never be passed where our opaque
 * AccountId is expected: almost every multi-account bug reduces to code that
 * conflated a Connector with a Provider Account.
 */
declare const brand: unique symbol;
type Brand<T, B extends string> = T & {
    readonly [brand]: B;
};
/** Opaque ULID for a Provider Account record. Ours, never the vendor's. */
export type AccountId = Brand<string, "AccountId">;
/** Stable connector slug: `cloudflare`, `porkbun`, `trusplex` (in-house). */
export type ConnectorId = Brand<string, "ConnectorId">;
/** Opaque ULID for a project. */
export type ProjectId = Brand<string, "ProjectId">;
/**
 * A capability identifier: lowercase snake_case, e.g. `dns`,
 * `domain_registration`, `domain_search`. Deviation in identifiers is a
 * review blocker (spec §2).
 */
export type Capability = Brand<string, "Capability">;
export declare const asAccountId: (value: string) => AccountId;
export declare const asConnectorId: (value: string) => ConnectorId;
export declare const asProjectId: (value: string) => ProjectId;
/** Capabilities are lowercase snake_case by decree; this throws on drift. */
export declare const asCapability: (value: string) => Capability;
export {};
//# sourceMappingURL=ids.d.ts.map