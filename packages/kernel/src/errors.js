/**
 * The error taxonomy (spec §5). Connectors map vendor errors into this set;
 * nothing above the connector layer parses vendor error strings.
 */
export class TrusplexError extends Error {
    raw;
    constructor(message, options = {}) {
        super(message, options.cause === undefined ? undefined : { cause: options.cause });
        this.name = new.target.name;
        this.raw = options.raw;
    }
}
/** Credentials rejected, expired, or missing a required scope. */
export class AuthError extends TrusplexError {
    code = "auth";
}
/** The addressed resource does not exist in this Provider Account. */
export class NotFoundError extends TrusplexError {
    code = "not_found";
}
/** The write collides with existing state (duplicate record, CAS failure). */
export class ConflictError extends TrusplexError {
    code = "conflict";
}
/** Vendor rate limit. `retryAfterMs` is advisory when the vendor supplies it. */
export class RateLimitError extends TrusplexError {
    code = "rate_limit";
    retryAfterMs;
    constructor(message, options = {}) {
        super(message, options);
        this.retryAfterMs = options.retryAfterMs;
    }
}
/**
 * The verb is not supported by this connector — or by this Provider Account
 * (plan tier and token scope narrow declarations per account, spec §8.3).
 */
export class UnsupportedError extends TrusplexError {
    code = "unsupported";
}
/** The vendor failed in a way that maps to nothing more specific. */
export class ProviderError extends TrusplexError {
    code = "provider";
}
/** Input rejected before any provider call was made. */
export class ValidationError extends TrusplexError {
    code = "validation";
}
/**
 * A natural-key operation resolved in more than one bound account (spec
 * §8.6 step 4). The engine must never pick one and must never prefer the
 * default — it lists every candidate and makes the caller choose. This
 * matters most on the agent surface, where a plausible-looking guess is a
 * write to the wrong client's zone with a clean audit trail.
 */
export class AmbiguousTargetError extends TrusplexError {
    code = "ambiguous_target";
    candidates;
    constructor(message, candidates, options = {}) {
        super(message, options);
        this.candidates = candidates;
    }
}
export const isTrusplexError = (value) => value instanceof TrusplexError;
//# sourceMappingURL=errors.js.map