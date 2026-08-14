/**
 * The three-layer object envelope (spec §5): Core, Extensions, Raw.
 *
 * `raw` being always present is not a convenience — it is the specific
 * architectural answer to the lowest-common-denominator failure that killed
 * libcloud and jclouds. It is never optional, never stripped in production,
 * never omitted "to save space."
 */
import type { AccountId, ConnectorId } from "./ids.js";
import type { ResourceUrn } from "./urn.js";
export interface ResourceMeta {
    /** Which Provider Account this came from. */
    readonly accountId: AccountId;
    readonly connectorId: ConnectorId;
    /** ISO-8601 instant supplied by the injected clock. */
    readonly fetchedAt: string;
}
export interface Resource<TCore, TExt = Record<string, unknown>> {
    readonly urn: ResourceUrn;
    /** Typed, portable, guaranteed. */
    readonly core: TCore;
    /** Namespaced `ext.<connector>.*`, declared by JSON Schema in the manifest. */
    readonly ext: TExt;
    /** Untouched provider response. Read-only. Always present. */
    readonly raw: unknown;
    readonly meta: ResourceMeta;
}
/** Portability annotation for a declared extension (spec §5). */
export type PortabilityAnnotation = "standard" | "common" | "proprietary";
//# sourceMappingURL=envelope.d.ts.map