/**
 * Capability declarations (spec §5, §8.3). Declarations describe what THIS
 * ACCOUNT can do, not what the vendor can do — plan tier changes limits;
 * token scope changes supported verbs. They are resolved per instance at
 * bind time, cached with a TTL, and re-resolved on credential rotation or
 * any UnsupportedError.
 */
import type { Capability } from "./ids.js";
export interface CapabilityDeclaration {
    readonly capability: Capability;
    /** Verb and feature names this account supports, e.g. `record.create`, `wildcard`, `caa`. */
    readonly supports: readonly string[];
    /** Numeric/boolean/string limits, e.g. `{ maxRecordsPerZone: 1000 }`. */
    readonly limits: Readonly<Record<string, number | string | boolean>>;
    /** Human-readable notes surfaced in the dashboard when something is grayed out. */
    readonly notes?: readonly string[];
}
export declare const declarationSupports: (declaration: CapabilityDeclaration, feature: string) => boolean;
//# sourceMappingURL=declaration.d.ts.map