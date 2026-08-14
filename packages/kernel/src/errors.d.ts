/**
 * The error taxonomy (spec §5). Connectors map vendor errors into this set;
 * nothing above the connector layer parses vendor error strings.
 */
export type TrusplexErrorCode = "auth" | "not_found" | "conflict" | "rate_limit" | "unsupported" | "provider" | "validation" | "ambiguous_target";
export interface TrusplexErrorOptions {
    /** Untouched vendor payload for debugging; never parsed above the connector. */
    readonly raw?: unknown;
    readonly cause?: unknown;
}
export declare abstract class TrusplexError extends Error {
    abstract readonly code: TrusplexErrorCode;
    readonly raw: unknown;
    constructor(message: string, options?: TrusplexErrorOptions);
}
/** Credentials rejected, expired, or missing a required scope. */
export declare class AuthError extends TrusplexError {
    readonly code: "auth";
}
/** The addressed resource does not exist in this Provider Account. */
export declare class NotFoundError extends TrusplexError {
    readonly code: "not_found";
}
/** The write collides with existing state (duplicate record, CAS failure). */
export declare class ConflictError extends TrusplexError {
    readonly code: "conflict";
}
/** Vendor rate limit. `retryAfterMs` is advisory when the vendor supplies it. */
export declare class RateLimitError extends TrusplexError {
    readonly code: "rate_limit";
    readonly retryAfterMs: number | undefined;
    constructor(message: string, options?: TrusplexErrorOptions & {
        retryAfterMs?: number;
    });
}
/**
 * The verb is not supported by this connector — or by this Provider Account
 * (plan tier and token scope narrow declarations per account, spec §8.3).
 */
export declare class UnsupportedError extends TrusplexError {
    readonly code: "unsupported";
}
/** The vendor failed in a way that maps to nothing more specific. */
export declare class ProviderError extends TrusplexError {
    readonly code: "provider";
}
/** Input rejected before any provider call was made. */
export declare class ValidationError extends TrusplexError {
    readonly code: "validation";
}
/**
 * A natural-key operation resolved in more than one bound account (spec
 * §8.6 step 4). The engine must never pick one and must never prefer the
 * default — it lists every candidate and makes the caller choose. This
 * matters most on the agent surface, where a plausible-looking guess is a
 * write to the wrong client's zone with a clean audit trail.
 */
export declare class AmbiguousTargetError extends TrusplexError {
    readonly code: "ambiguous_target";
    readonly candidates: readonly AmbiguousCandidate[];
    constructor(message: string, candidates: readonly AmbiguousCandidate[], options?: TrusplexErrorOptions);
}
export interface AmbiguousCandidate {
    readonly accountId: string;
    readonly connectorId: string;
    readonly label: string;
}
export declare const isTrusplexError: (value: unknown) => value is TrusplexError;
//# sourceMappingURL=errors.d.ts.map