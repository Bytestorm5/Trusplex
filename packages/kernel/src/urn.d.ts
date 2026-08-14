/**
 * Resource addressing (spec §7.3). Resource identifiers are unique within a
 * Provider Account only, so every resource is addressed by URN:
 *
 *   trusplex:{accountId}:{capability}:{resourceType}:{providerResourceId}
 *
 * `accountId` is our opaque ULID, never the vendor's identifier. A bare
 * provider resource ID must never cross a package boundary above the
 * connector layer.
 */
import { type AccountId, type Capability } from "./ids.js";
declare const urnBrand: unique symbol;
export type ResourceUrn = string & {
    readonly [urnBrand]: "ResourceUrn";
};
export interface ParsedUrn {
    readonly accountId: AccountId;
    readonly capability: Capability;
    readonly resourceType: string;
    /** The vendor-side id, percent-decoded. */
    readonly providerResourceId: string;
}
/**
 * Provider resource ids may contain arbitrary characters (some vendors use
 * `/` or `:`); the final URN segment is therefore percent-encoded.
 */
export declare function makeUrn(parts: {
    accountId: AccountId;
    capability: Capability;
    resourceType: string;
    providerResourceId: string;
}): ResourceUrn;
export declare function parseUrn(value: string): ParsedUrn;
export declare const isUrn: (value: string) => value is ResourceUrn;
export {};
//# sourceMappingURL=urn.d.ts.map